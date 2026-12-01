import { describe, expect, it } from 'vitest';
import { assessmentPhaseIds, forecastLevel, isApprovedForProduction, jobStage, phaseGate } from '../timeTracking';
import { entry, PHASES, project } from './fixtures';

describe('forecast colours', () => {
  it('uses the 75 / 90 / 100 % thresholds', () => {
    expect(forecastLevel(60, undefined)).toBe('none');
    expect(forecastLevel(60, 2)).toBe('ok'); // 50 %
    expect(forecastLevel(95, 2)).toBe('near'); // 79 %
    expect(forecastLevel(110, 2)).toBe('limit'); // 92 %
    expect(forecastLevel(130, 2)).toBe('over'); // 108 %
  });
});

describe('assessment phases', () => {
  it('uses the marked phases, or the first active phase when none is marked', () => {
    expect([...assessmentPhaseIds(PHASES)]).toEqual(['ph_1']);
    const unmarked = PHASES.map(({ assessment: _a, ...p }) => p);
    expect([...assessmentPhaseIds(unmarked)]).toEqual(['ph_1']);
  });
});

describe('job stage (derived)', () => {
  it('follows the workflow from arrival to delivery', () => {
    expect(jobStage(project(), PHASES, [])).toBe('received');
    expect(jobStage(project(), PHASES, [entry('ph_1', { open: true })])).toBe('assessment');
    const assessed = [entry('ph_1', { done: true })];
    expect(jobStage(project(), PHASES, assessed)).toBe('quoting');
    expect(jobStage(project({ quoteRef: 'QUO-1', quoteStatus: 'sent' }), PHASES, assessed)).toBe('quoted');
    expect(jobStage(project({ quoteRef: 'QUO-1', quoteStatus: 'declined' }), PHASES, assessed)).toBe('declined');
    expect(jobStage(project({ quoteRef: 'QUO-1', quoteStatus: 'approved' }), PHASES, assessed)).toBe('awaiting_po');
    const approved = project({ quoteRef: 'QUO-1', quoteStatus: 'approved', customerPoRef: 'PO-9' });
    expect(jobStage(approved, PHASES, assessed)).toBe('approved');
    expect(jobStage(approved, PHASES, [...assessed, entry('ph_2')])).toBe('in_production');
    const all = [...assessed, entry('ph_2', { done: true }), entry('ph_3', { done: true }), entry('ph_4', { done: true })];
    expect(jobStage(approved, PHASES, all)).toBe('workshop_done');
    const dispatch = { deliveryNote: 'DN1', carrier: 'DPD', dispatchDate: '2026-11-20', recordedBy: 'u', recordedAt: '' };
    expect(jobStage({ ...approved, dispatch }, PHASES, all)).toBe('dispatched');
    expect(jobStage({ ...approved, dispatch: { ...dispatch, deliveredDate: '2026-11-21' } }, PHASES, all)).toBe('delivered');
    expect(jobStage({ ...approved, status: 'canceled' }, PHASES, all)).toBe('canceled');
  });
});

describe('production gate', () => {
  it('allows assessment before approval and production only with approval + customer PO', () => {
    const p = project();
    expect(phaseGate(p, 'ph_1', PHASES, [])).toBe('ok');
    expect(phaseGate(p, 'ph_2', PHASES, [])).toBe('awaiting_approval');
    expect(phaseGate(project({ quoteStatus: 'approved' }), 'ph_2', PHASES, [])).toBe('awaiting_approval');
    expect(isApprovedForProduction(project({ quoteStatus: 'approved', customerPoRef: 'PO-1' }))).toBe(true);
    expect(phaseGate(project({ quoteStatus: 'approved', customerPoRef: 'PO-1' }), 'ph_2', PHASES, [])).toBe('ok');
  });
  it('keeps jobs that already started production unlocked (older data)', () => {
    expect(phaseGate(project(), 'ph_3', PHASES, [entry('ph_2', { done: true })])).toBe('ok');
  });
});
