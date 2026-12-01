/**
 * Etapa 2 — Embalagem e despacho (Logística). Depois que a última fase da oficina é concluída o serviço fica "Pronto para
 * despacho"; a Logística embala, registra a Delivery Note, o transportador e o rastreio; "Entregue" fecha o serviço
 * (spindle entregue + projeto arquivado). A embalagem não tem horas de oficina.
 */
import { assertCan } from '@/app/session';
import { repos } from '@/data/db';
import type { TranslationKey } from '@/i18n/types';
import { todayISO } from '@/lib/dates';
import type { DispatchInfo, Project } from '@/types/models';

/** Transportadores conhecidos: link de rastreio montado a partir do nº ({n}). */
export const CARRIERS: Record<string, string> = {
  DHL: 'https://www.dhl.com/gb-en/home/tracking/tracking-express.html?tracking-id={n}',
  UPS: 'https://www.ups.com/track?tracknum={n}',
  FedEx: 'https://www.fedex.com/fedextrack/?trknbr={n}',
  DPD: 'https://track.dpd.co.uk/parcels/{n}',
  'Royal Mail': 'https://www.royalmail.com/track-your-item#/tracking-results/{n}',
  Parcelforce: 'https://www.parcelforce.com/track-trace?trackNumber={n}',
  TNT: 'https://www.tnt.com/express/en_gb/site/shipping-tools/tracking.html?searchType=con&cons={n}',
};

/** Link para acompanhar a entrega: o informado, senão o do transportador conhecido com o nº de rastreio. */
export function trackingLink(d: Pick<DispatchInfo, 'trackingUrl' | 'carrier' | 'trackingNumber'> | undefined): string | undefined {
  if (!d) return undefined;
  if (d.trackingUrl?.trim()) return d.trackingUrl.trim();
  const key = Object.keys(CARRIERS).find((c) => c.toLowerCase() === d.carrier.trim().toLowerCase());
  return key && d.trackingNumber?.trim() ? CARRIERS[key]!.replace('{n}', encodeURIComponent(d.trackingNumber.trim())) : undefined;
}

export type DispatchDraft = Pick<DispatchInfo, 'deliveryNote' | 'carrier' | 'trackingNumber' | 'trackingUrl' | 'dispatchDate' | 'packedBy' | 'notes'>;
export type DispatchErrors = Partial<Record<keyof DispatchDraft, TranslationKey>>;

export function validateDispatch(d: DispatchDraft): DispatchErrors {
  const e: DispatchErrors = {};
  if (!d.deliveryNote.trim()) e.deliveryNote = 'dispatch.validation.dnRequired';
  if (!d.carrier.trim()) e.carrier = 'dispatch.validation.carrierRequired';
  if (!d.dispatchDate) e.dispatchDate = 'dispatch.validation.dateRequired';
  if (d.trackingUrl?.trim() && !/^https?:\/\/\S+$/i.test(d.trackingUrl.trim())) e.trackingUrl = 'dispatch.validation.url';
  return e;
}

/** Serviço com a oficina concluída e ainda não despachado. */
export const isReadyToDispatch = (p: Project, workshopDone: boolean) => p.status !== 'canceled' && !p.dispatch && workshopDone;

export const dispatchService = {
  /** Registra (ou corrige) o despacho. */
  record(projectId: string, d: DispatchDraft): void {
    const user = assertCan('dispatch.manage');
    const errors = validateDispatch(d);
    const first = Object.values(errors)[0];
    if (first) throw new Error(first);
    const project = repos.projects.getById(projectId);
    if (!project) return;
    const prev = project.dispatch;
    const dispatch: DispatchInfo = {
      ...prev,
      deliveryNote: d.deliveryNote.trim(),
      carrier: d.carrier.trim(),
      trackingNumber: d.trackingNumber?.trim() || undefined,
      trackingUrl: d.trackingUrl?.trim() || undefined,
      dispatchDate: d.dispatchDate,
      packedBy: d.packedBy?.trim() || undefined,
      notes: d.notes?.trim() || undefined,
      recordedBy: user.id,
      recordedAt: new Date().toISOString(),
    };
    repos.projects.update(projectId, { dispatch, status: project.status === 'canceled' ? project.status : 'completed' });
  },

  /** Entregue ao cliente: spindle entregue (data + valor faturado sugerido = cotação) e serviço vai para o arquivo. */
  markDelivered(projectId: string, deliveredDate = todayISO(), receivedBy = ''): void {
    assertCan('dispatch.manage');
    const project = repos.projects.getById(projectId);
    if (!project?.dispatch) return;
    repos.projects.update(projectId, {
      dispatch: { ...project.dispatch, deliveredDate, receivedBy: receivedBy.trim() || undefined },
      status: 'completed',
      archived: true,
      archivedAt: new Date().toISOString(),
    });
    const sp = project.spindleId ? repos.spindles.getById(project.spindleId) : undefined;
    if (sp) repos.spindles.update(sp.id, { status: 'delivered', deliveryDate: deliveredDate, invoicedValue: sp.invoicedValue ?? project.quoteValue });
  },

  /** Desfaz a entrega (erro de registro): volta para "Despachado" e sai do arquivo. */
  undoDelivered(projectId: string): void {
    assertCan('dispatch.manage');
    const project = repos.projects.getById(projectId);
    if (!project?.dispatch?.deliveredDate) return;
    const { deliveredDate: _d, receivedBy: _r, ...rest } = project.dispatch;
    repos.projects.update(projectId, { dispatch: rest, archived: false });
  },
};
