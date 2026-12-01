/**
 * Etapa 4 — Ajuda no planejamento: quantos dias o serviço precisa (horas previstas restantes ÷ horas por dia), quando as
 * peças chegam (previsão mais tarde das linhas de PO em aberto) e o início mais cedo que faz sentido para a produção.
 * Também compara horas previstas × reais por serviço e por fase (para melhorar as próximas cotações).
 */
import { snapForward, todayISO } from '@/lib/dates';
import type { Project, PurchaseOrder, TimeEntry, WorkPhase } from '@/types/models';
import { materialViews } from './schedule';
import { activePhases, assessmentPhaseIds, entryMinutes, isApprovedForProduction, jobProgress, needsReview, productionStarted } from './timeTracking';

/** Horas previstas das fases ainda não concluídas (só avaliação enquanto não houver aprovação). */
export function remainingForecastHours(project: Project, phases: readonly WorkPhase[], entries: readonly TimeEntry[]): { hours: number; scope: 'assessment' | 'production' } {
  const progress = jobProgress(project.id, phases, entries);
  const assess = assessmentPhaseIds(phases);
  const production = isApprovedForProduction(project) || productionStarted(project.id, phases, entries);
  const pending = progress.phases.filter((x) => x.state !== 'done' && (production || assess.has(x.phase.id)));
  return { hours: pending.reduce((s, x) => s + (project.phaseForecast?.[x.phase.id] ?? 0), 0), scope: production ? 'production' : 'assessment' };
}

/** Dias úteis sugeridos para as horas (mínimo 1). */
export const suggestedDays = (hours: number, hoursPerDay: number) => Math.max(1, Math.ceil(hours / Math.max(0.5, hoursPerDay)));

/** Previsão de chegada das peças: a mais tarde entre as linhas de PO em aberto; peças ainda sem PO contadas à parte. */
export function partsEta(project: Project, poById: ReadonlyMap<string, PurchaseOrder>): { eta?: string; unordered: number; late: boolean } {
  const views = materialViews(project, poById).filter((v) => v.status !== 'received');
  const dates = views.filter((v) => v.status === 'ordered' && v.expectedDate).map((v) => v.expectedDate!);
  return { eta: dates.sort().at(-1), unordered: views.filter((v) => v.status === 'to_buy' || v.status === 'requested').length, late: views.some((v) => v.late) };
}

/** Início mais cedo da produção: hoje ou a chegada das peças (o que vier depois), sempre num dia útil. */
export function earliestStart(project: Project, poById: ReadonlyMap<string, PurchaseOrder>, today = todayISO()): string {
  const { eta } = partsEta(project, poById);
  return snapForward(eta && eta > today ? eta : today);
}

// ───── Previsto × real ─────
export interface ForecastActualRow {
  phaseId: string;
  phase: string;
  forecastH: number;
  actualH: number;
}
export interface ForecastActual {
  project: Project;
  rows: ForecastActualRow[];
  forecastH: number;
  actualH: number;
  /** (real − previsto) ÷ previsto, em %; undefined sem previsão. */
  variancePct?: number;
  complete: boolean;
}

const hoursOf = (list: readonly TimeEntry[], now: number) => list.filter((e) => !needsReview(e, now)).reduce((s, e) => s + entryMinutes(e, now), 0) / 60;

export function forecastVsActual(project: Project, phases: readonly WorkPhase[], entries: readonly TimeEntry[], now = Date.now()): ForecastActual {
  const mine = entries.filter((e) => e.projectId === project.id);
  const rows = activePhases(phases)
    .map((ph) => ({ phaseId: ph.id, phase: ph.name, forecastH: project.phaseForecast?.[ph.id] ?? 0, actualH: Math.round(hoursOf(mine.filter((e) => e.phaseId === ph.id), now) * 10) / 10 }))
    .filter((r) => r.forecastH > 0 || r.actualH > 0);
  const forecastH = rows.reduce((s, r) => s + r.forecastH, 0);
  const actualH = Math.round(rows.reduce((s, r) => s + r.actualH, 0) * 10) / 10;
  return { project, rows, forecastH, actualH, variancePct: forecastH > 0 ? ((actualH - forecastH) / forecastH) * 100 : undefined, complete: jobProgress(project.id, phases, entries).complete };
}

/** Média por fase entre serviços concluídos com previsão: quanto o real costuma passar/ficar abaixo do previsto. */
export function phaseAccuracy(items: readonly ForecastActual[]): { phase: string; jobs: number; forecastH: number; actualH: number; variancePct: number }[] {
  const map = new Map<string, { phase: string; jobs: number; forecastH: number; actualH: number }>();
  for (const it of items.filter((x) => x.complete))
    for (const r of it.rows.filter((x) => x.forecastH > 0)) {
      const cur = map.get(r.phaseId) ?? { phase: r.phase, jobs: 0, forecastH: 0, actualH: 0 };
      cur.jobs++;
      cur.forecastH += r.forecastH;
      cur.actualH += r.actualH;
      map.set(r.phaseId, cur);
    }
  return [...map.values()].map((x) => ({ ...x, variancePct: ((x.actualH - x.forecastH) / x.forecastH) * 100 }));
}
