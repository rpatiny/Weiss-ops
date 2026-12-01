/**
 * Etapa 3 — Montador de cotação: a partir da desmontagem (peças do projeto + horas previstas por fase) monta o valor da
 * cotação: peças a preço de custo (cotação válida do catálogo, senão último valor pago) + margem, mais mão de obra
 * (horas previstas × taxa). "Usar como cotação" grava o valor, o nº (QUO-AAMM-NNN) e um resumo do cálculo.
 */
import { assertCan } from '@/app/session';
import { repos } from '@/data/db';
import { todayISO } from '@/lib/dates';
import type { CatalogMaterial, Project, PurchaseOrder, QuoteHistoryEntry, WorkPhase } from '@/types/models';
import { isQuoteValid, lastPurchase, normPN } from './purchasing';
import { activePhases } from './timeTracking';

export interface QuotePartLine {
  materialId: string;
  partNumber: string;
  description: string;
  quantity: number;
  unitCost: number;
  cost: number;
  sell: number;
  source: 'quote' | 'last_paid' | 'none';
}
export interface QuoteLabourLine {
  phaseId: string;
  phase: string;
  hours: number;
  rate: number;
  total: number;
}
export interface QuoteBuild {
  parts: QuotePartLine[];
  labour: QuoteLabourLine[];
  partsCost: number;
  partsSell: number;
  labourHours: number;
  labourCost: number;
  total: number;
  labourRate: number;
  marginPct: number;
  /** Peças sem preço conhecido (custo 0 no cálculo). */
  missingPrices: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Custo unitário de referência: menor cotação válida do catálogo, senão último valor pago. */
export function partUnitCost(pn: string, catalog: readonly CatalogMaterial[], pos: readonly PurchaseOrder[], today = todayISO()): { cost: number; source: QuotePartLine['source'] } {
  const m = pn.trim() ? catalog.find((c) => normPN(c.partNumber) === normPN(pn)) : undefined;
  const valid = (m?.offers ?? []).filter((o) => isQuoteValid(o, today) && o.quotedPrice !== undefined).map((o) => o.quotedPrice!);
  if (valid.length) return { cost: Math.min(...valid), source: 'quote' };
  const last = pn.trim() ? lastPurchase(pn, pos) : undefined;
  if (last) return { cost: last.price, source: 'last_paid' };
  return { cost: 0, source: 'none' };
}

export function buildQuote(
  project: Project,
  ctx: { catalog: readonly CatalogMaterial[]; purchaseOrders: readonly PurchaseOrder[]; phases: readonly WorkPhase[]; today?: string },
  labourRate: number,
  marginPct: number,
): QuoteBuild {
  const parts: QuotePartLine[] = project.materials.map((m) => {
    const { cost, source } = partUnitCost(m.partNumber, ctx.catalog, ctx.purchaseOrders, ctx.today);
    const total = cost * (m.quantity || 0);
    return { materialId: m.id, partNumber: m.partNumber, description: m.description, quantity: m.quantity, unitCost: round2(cost), cost: round2(total), sell: round2(total * (1 + marginPct / 100)), source };
  });
  const labour: QuoteLabourLine[] = activePhases(ctx.phases)
    .map((ph) => ({ phaseId: ph.id, phase: ph.name, hours: project.phaseForecast?.[ph.id] ?? 0, rate: labourRate, total: 0 }))
    .filter((l) => l.hours > 0)
    .map((l) => ({ ...l, total: round2(l.hours * l.rate) }));
  const partsCost = round2(parts.reduce((s, p) => s + p.cost, 0));
  const partsSell = round2(parts.reduce((s, p) => s + p.sell, 0));
  const labourHours = labour.reduce((s, l) => s + l.hours, 0);
  const labourCost = round2(labour.reduce((s, l) => s + l.total, 0));
  return { parts, labour, partsCost, partsSell, labourHours, labourCost, total: round2(partsSell + labourCost), labourRate, marginPct, missingPrices: parts.filter((p) => p.source === 'none').length };
}

/** Próximo nº de cotação no formato QUO-AAMM-NNN (sequência do mês). */
export function nextQuoteNumber(projects: readonly Project[], today = todayISO()): string {
  const prefix = `QUO-${today.slice(2, 4)}${today.slice(5, 7)}-`;
  const max = projects
    .map((p) => p.quoteRef?.trim() ?? '')
    .filter((r) => r.startsWith(prefix))
    .map((r) => Number(r.slice(prefix.length)) || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

/** Entrada de histórico quando nº, valor ou situação da cotação mudam. */
export function quoteHistoryFor(prev: Project | undefined, next: Pick<Project, 'quoteRef' | 'quoteValue' | 'quoteStatus'>, userId: string, note?: string): QuoteHistoryEntry | undefined {
  const changed = (prev?.quoteRef ?? '') !== (next.quoteRef ?? '') || (prev?.quoteValue ?? null) !== (next.quoteValue ?? null) || (prev?.quoteStatus ?? null) !== (next.quoteStatus ?? null);
  if (!changed || !next.quoteRef?.trim()) return undefined;
  return { at: new Date().toISOString(), by: userId, ref: next.quoteRef.trim(), value: next.quoteValue, status: next.quoteStatus, note };
}

export const quoteService = {
  /** Usa o valor montado como cotação do projeto (gera nº se não houver; situação começa "Pending"). */
  apply(projectId: string, build: QuoteBuild): Project | undefined {
    const user = assertCan('schedule.edit');
    const p = repos.projects.getById(projectId);
    if (!p) return undefined;
    const patch: Partial<Project> = {
      quoteRef: p.quoteRef?.trim() || nextQuoteNumber(repos.projects.getAll()),
      quoteDate: p.quoteDate || todayISO(),
      quoteValue: build.total,
      quoteStatus: p.quoteStatus ?? 'pending',
      quoteBuild: { at: new Date().toISOString(), by: user.id, labourRate: build.labourRate, marginPct: build.marginPct, partsCost: build.partsCost, partsSell: build.partsSell, labourHours: build.labourHours, labourCost: build.labourCost, total: build.total },
    };
    const h = quoteHistoryFor(p, { quoteRef: patch.quoteRef, quoteValue: patch.quoteValue, quoteStatus: patch.quoteStatus }, user.id, 'built');
    return repos.projects.update(projectId, { ...patch, quoteHistory: h ? [...(p.quoteHistory ?? []), h] : p.quoteHistory });
  },
};
