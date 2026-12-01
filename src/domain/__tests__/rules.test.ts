import { describe, expect, it } from 'vitest';
import { addBusinessDays, businessDaysBetween } from '@/lib/dates';
import type { CatalogMaterial, ProjectAssignment, PurchaseOrder } from '@/types/models';
import { trackingLink, validateDispatch } from '../dispatch';
import { partsEta, remainingForecastHours, suggestedDays } from '../planning';
import { buildQuote, nextQuoteNumber, quoteHistoryFor } from '../quotes';
import { placementClash } from '../schedule';
import { entry, PHASES, project } from './fixtures';

const asg = (id: string, projectId: string, employeeId: string, startDate: string, endDate: string): ProjectAssignment => ({ id, projectId, employeeId, startDate, endDate });

describe('working days', () => {
  it('skips weekends', () => {
    expect(addBusinessDays('2026-11-13', 1)).toBe('2026-11-16'); // Fri → Mon
    expect(businessDaysBetween('2026-11-16', '2026-11-20')).toBe(5);
  });
});

describe('schedule exclusivity', () => {
  const list = [asg('a1', 'p1', 'dave', '2026-11-16', '2026-11-20')];
  it('one person per project', () => {
    expect(placementClash('emma', '2026-11-18', '2026-11-19', { projectId: 'p1', assignments: list })?.kind).toBe('projectTaken');
  });
  it('one project per person', () => {
    expect(placementClash('dave', '2026-11-18', '2026-11-18', { projectId: 'p2', assignments: list })?.kind).toBe('employeeBusy');
  });
  it('allows the same person to extend their own bar and non-overlapping periods', () => {
    expect(placementClash('dave', '2026-11-16', '2026-11-25', { projectId: 'p1', assignments: list, selfId: 'a1' })).toBeNull();
    expect(placementClash('emma', '2026-11-23', '2026-11-24', { projectId: 'p1', assignments: list })).toBeNull();
  });
});

describe('dispatch', () => {
  it('builds tracking links for known carriers and keeps a pasted link', () => {
    expect(trackingLink({ carrier: 'dpd', trackingNumber: '155 01' })).toBe('https://track.dpd.co.uk/parcels/155%2001');
    expect(trackingLink({ carrier: 'Local courier', trackingNumber: '1' })).toBeUndefined();
    expect(trackingLink({ carrier: 'DPD', trackingNumber: '1', trackingUrl: 'https://x.test/1' })).toBe('https://x.test/1');
  });
  it('requires delivery note, carrier, date and a valid link', () => {
    const e = validateDispatch({ deliveryNote: '', carrier: '', dispatchDate: '', trackingUrl: 'not a link' });
    expect(Object.keys(e).sort()).toEqual(['carrier', 'deliveryNote', 'dispatchDate', 'trackingUrl']);
  });
});

describe('quote builder', () => {
  const catalog: CatalogMaterial[] = [
    { id: 'm1', partNumber: 'BRG-1', description: 'Bearing', unit: 'pc', offers: [{ supplierId: 's1', quoteStatus: 'received', quotedPrice: 100, validUntil: '2099-01-01', leadTimeDays: 5 }] },
  ];
  const pos: PurchaseOrder[] = [
    {
      id: 'po1', poNumber: '4500', kind: 'purchase', supplierId: 's2', customerOrVendor: 'X', orderDate: '2026-10-01', requester: '', paymentTerms: '', status: 'delivered', notes: '', attachments: [],
      lines: [{ id: 'l1', lineNumber: 1, partNumber: 'SEAL-1', description: 'Seal', quantity: 1, unitPrice: 40, expectedDeliveryDate: '2026-10-10', status: 'delivered' }],
    } as PurchaseOrder,
  ];
  const p = project({
    materials: [
      { id: 'a', partNumber: 'BRG-1', description: 'Bearing', quantity: 2, status: 'to_buy' },
      { id: 'b', partNumber: 'SEAL-1', description: 'Seal', quantity: 1, status: 'to_buy' },
      { id: 'c', partNumber: '', description: 'Unknown part', quantity: 1, status: 'to_buy' },
    ],
    phaseForecast: { ph_1: 2, ph_2: 3, ph_7: 9 },
  });
  it('prices parts (valid quote, else last paid), adds margin and labour of active phases', () => {
    const q = buildQuote(p, { catalog, purchaseOrders: pos, phases: PHASES, today: '2026-11-20' }, 90, 25);
    expect(q.parts.map((x) => x.source)).toEqual(['quote', 'last_paid', 'none']);
    expect(q.partsCost).toBe(240); // 2×100 + 40
    expect(q.partsSell).toBe(300); // +25 %
    expect(q.labourHours).toBe(5); // ph_7 is inactive (packing has no hours)
    expect(q.labourCost).toBe(450);
    expect(q.total).toBe(750);
    expect(q.missingPrices).toBe(1);
  });
  it('numbers quotes per month and records versions only when something changes', () => {
    expect(nextQuoteNumber([project({ quoteRef: 'QUO-2611-004' }), project({ quoteRef: 'QUO-2610-090' })], '2026-11-30')).toBe('QUO-2611-005');
    const prev = project({ quoteRef: 'Q1', quoteValue: 10, quoteStatus: 'sent' });
    expect(quoteHistoryFor(prev, { quoteRef: 'Q1', quoteValue: 10, quoteStatus: 'sent' }, 'u')).toBeUndefined();
    expect(quoteHistoryFor(prev, { quoteRef: 'Q1', quoteValue: 10, quoteStatus: 'approved' }, 'u')?.status).toBe('approved');
  });
});

describe('planning help', () => {
  it('suggests working days from the remaining forecast', () => {
    expect(suggestedDays(12, 7.5)).toBe(2);
    expect(suggestedDays(0, 7.5)).toBe(1);
    const approved = project({ quoteStatus: 'approved', customerPoRef: 'PO', phaseForecast: { ph_1: 3, ph_2: 4, ph_3: 5 } });
    expect(remainingForecastHours(approved, PHASES, [entry('ph_1', { done: true })])).toEqual({ hours: 9, scope: 'production' });
    expect(remainingForecastHours(project({ phaseForecast: { ph_1: 3, ph_2: 4 } }), PHASES, [])).toEqual({ hours: 3, scope: 'assessment' });
  });
  it('takes the latest open PO line as the parts ETA', () => {
    const po = {
      id: 'po1', poNumber: '1', kind: 'purchase', customerOrVendor: '', orderDate: '', requester: '', paymentTerms: '', status: 'open', notes: '', attachments: [],
      lines: [
        { id: 'l1', lineNumber: 1, partNumber: 'A', description: 'A', quantity: 1, unitPrice: 1, expectedDeliveryDate: '2026-12-04', status: 'open' },
        { id: 'l2', lineNumber: 2, partNumber: 'B', description: 'B', quantity: 1, unitPrice: 1, expectedDeliveryDate: '2026-12-09', status: 'open' },
      ],
    } as PurchaseOrder;
    const p = project({
      materials: [
        { id: 'a', partNumber: 'A', description: 'A', quantity: 1, status: 'ordered', poId: 'po1', poLineId: 'l1' },
        { id: 'b', partNumber: 'B', description: 'B', quantity: 1, status: 'ordered', poId: 'po1', poLineId: 'l2' },
        { id: 'c', partNumber: 'C', description: 'C', quantity: 1, status: 'to_buy' },
      ],
    });
    const r = partsEta(p, new Map([['po1', po]]));
    expect(r.eta).toBe('2026-12-09');
    expect(r.unordered).toBe(1);
  });
});
