/**
 * Horas da oficina (ponto por QR code): check-in/check-out por fase de cada projeto.
 *
 * Regras:
 * - **Um serviço por vez:** quem inicia um projeto fica com ele até concluir todas as fases ativas, na ordem.
 *   Só então pode escolher outro (ou se a supervisão o liberar — `released`).
 * - **Ordem obrigatória:** a fase não é escolhida; é sempre a próxima pendente do projeto (progresso compartilhado
 *   entre os técnicos do mesmo projeto). "Pausar" para o relógio sem concluir; "Concluir fase" libera a próxima.
 * - O técnico se identifica pelo PIN do ponto (`Employee.clockPinHash`), sem login no app.
 * - Apontamento aberto de um dia anterior (ou com mais de 12 h) vai para revisão da supervisão — nunca é
 *   fechado sozinho com uma hora inventada.
 * - Correções/lançamentos manuais exigem `time.manage` e ficam marcados (`source: 'manual'`, `editedBy`).
 */
import { assertCan } from '@/app/session';
import { isProjectActive } from './purchasing';
import { repos } from '@/data/db';
import { toISODate } from '@/lib/dates';
import { newId } from '@/lib/id';
import { clockPinHash } from '@/lib/sha256';
import type { Employee, JobStage, Project, ProjectAssignment, SpindleStatus, TimeEntry, WorkPhase } from '@/types/models';
import type { TranslationKey } from '@/i18n/types';

export const REVIEW_AFTER_HOURS = 12;

/** Data local (YYYY-MM-DD) de um instante ISO. */
export const localDay = (iso: string) => toISODate(new Date(iso));

/** O colaborador está na agenda (Schedule & Routes) deste projeto neste dia? Só assim pode marcar horas pelo ponto. */
export const isScheduledOn = (employeeId: string, projectId: string, day: string, assignments: readonly ProjectAssignment[]) =>
  assignments.some((a) => a.employeeId === employeeId && a.projectId === projectId && a.startDate <= day && a.endDate >= day);

/** Apontamento fora da agenda (feito antes da regra, ou lançado à mão pela supervisão). */
export const isOffSchedule = (e: TimeEntry, assignments: readonly ProjectAssignment[]) => !isScheduledOn(e.employeeId, e.projectId, localDay(e.start), assignments);

/** Duração em minutos (até agora, se em andamento). */
export function entryMinutes(e: Pick<TimeEntry, 'start' | 'end'>, now = Date.now()): number {
  const end = e.end ? Date.parse(e.end) : now;
  return Math.max(0, Math.round((end - Date.parse(e.start)) / 60000));
}

/** Aberto há mais de 12 h ou desde um dia anterior: precisa de revisão. */
export function needsReview(e: TimeEntry, now = Date.now()): boolean {
  if (e.end) return false;
  return localDay(e.start) < toISODate(new Date(now)) || entryMinutes(e, now) > REVIEW_AFTER_HOURS * 60;
}

export const openEntryOf = (employeeId: string, entries: readonly TimeEntry[]) =>
  entries.filter((e) => e.employeeId === employeeId && !e.end).sort((a, b) => b.start.localeCompare(a.start))[0];

/** `125` → `2h05` */
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
}

export const formatHoursDecimal = (min: number) => Math.round((min / 60) * 10) / 10;

export const activePhases = (phases: readonly WorkPhase[]) => phases.filter((p) => p.active).sort((a, b) => a.order - b.order);

/** Minutos por fase de um projeto (somente apontamentos dele). */
export function minutesByPhase(projectId: string, entries: readonly TimeEntry[], now = Date.now()): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) if (e.projectId === projectId) out.set(e.phaseId, (out.get(e.phaseId) ?? 0) + entryMinutes(e, now));
  return out;
}

/**
 * Horas reais × previstas (por fase ou total do projeto). Faixas: até 75% normal · 75–90% atenção · 90–100% no limite ·
 * acima de 100% estourou.
 */
export type ForecastLevel = 'none' | 'ok' | 'near' | 'limit' | 'over';
export function forecastLevel(minutes: number, forecastHours: number | undefined): ForecastLevel {
  if (!forecastHours || forecastHours <= 0) return 'none';
  const r = minutes / (forecastHours * 60);
  return r > 1 ? 'over' : r >= 0.9 ? 'limit' : r >= 0.75 ? 'near' : 'ok';
}
export const totalForecastHours = (p: Pick<Project, 'phaseForecast'>, phaseIds?: readonly string[]) =>
  Object.entries(p.phaseForecast ?? {}).reduce((s, [id, h]) => s + (!phaseIds || phaseIds.includes(id) ? h || 0 : 0), 0);

// ───────────── Etapas do serviço (avaliação → cotação → aprovação → produção) ─────────────

/** Fases de avaliação: as marcadas; sem nenhuma marcada, a primeira fase ativa (desmontagem). */
export function assessmentPhaseIds(phases: readonly WorkPhase[]): Set<string> {
  const act = activePhases(phases);
  const marked = act.filter((p) => p.assessment);
  return new Set((marked.length ? marked : act.slice(0, 1)).map((p) => p.id));
}

/** Cotação aprovada e PO do cliente informada ⇒ a produção pode começar. */
export const isApprovedForProduction = (p: Pick<Project, 'quoteStatus' | 'customerPoRef'>) => p.quoteStatus === 'approved' && !!p.customerPoRef?.trim();

/** Já houve horas em fase de PRODUÇÃO (projetos antigos que começaram antes desta regra continuam liberados). */
export function productionStarted(projectId: string, phases: readonly WorkPhase[], entries: readonly TimeEntry[]): boolean {
  const assess = assessmentPhaseIds(phases);
  return entries.some((e) => e.projectId === projectId && !assess.has(e.phaseId));
}

/** Pode iniciar esta fase? Avaliação sempre; produção só aprovada + PO (ou se a produção já tinha começado). */
export function phaseGate(project: Project, phaseId: string, phases: readonly WorkPhase[], entries: readonly TimeEntry[]): 'ok' | 'awaiting_approval' {
  if (assessmentPhaseIds(phases).has(phaseId)) return 'ok';
  if (isApprovedForProduction(project) || productionStarted(project.id, phases, entries)) return 'ok';
  return 'awaiting_approval';
}

/** Etapa do serviço, derivada dos dados (horas do ponto, cotação, PO). */
export function jobStage(project: Project, phases: readonly WorkPhase[], entries: readonly TimeEntry[]): JobStage {
  if (project.status === 'canceled') return 'canceled';
  if (project.dispatch?.deliveredDate) return 'delivered';
  if (project.dispatch?.dispatchDate) return 'dispatched';
  const mine = entries.filter((e) => e.projectId === project.id);
  const progress = jobProgress(project.id, phases, entries);
  if (mine.length && progress.complete) return 'workshop_done';
  if (productionStarted(project.id, phases, entries)) return 'in_production';
  if (project.status === 'completed') return 'workshop_done';
  if (project.quoteRef?.trim()) {
    if (project.quoteStatus === 'approved') return project.customerPoRef?.trim() ? 'approved' : 'awaiting_po';
    if (project.quoteStatus === 'declined') return 'declined';
    if (project.quoteStatus === 'sent') return 'quoted';
    return 'quoting';
  }
  const assess = assessmentPhaseIds(phases);
  if (mine.some((e) => assess.has(e.phaseId))) {
    const done = progress.phases.filter((x) => assess.has(x.phase.id)).every((x) => x.state === 'done');
    return done ? 'quoting' : 'assessment';
  }
  return 'received';
}
export const JOB_STAGES: JobStage[] = ['received', 'assessment', 'quoting', 'quoted', 'awaiting_po', 'approved', 'in_production', 'workshop_done', 'dispatched'];

export const canClock = (e: Employee) => e.status === 'active' && !!e.clockPinHash;

// ───────────── Progresso do serviço pelas fases ─────────────

export type PhaseState = 'done' | 'active' | 'next' | 'pending';

export interface JobProgress {
  projectId: string;
  phases: { phase: WorkPhase; state: PhaseState; minutes: number; doneAt?: string; workers: string[] }[];
  done: number;
  total: number;
  /** Todas as fases ativas concluídas. */
  complete: boolean;
  /** Próxima fase a fazer (a ativa, se houver alguém nela). */
  next?: WorkPhase;
  started: boolean;
}

export function jobProgress(projectId: string, phases: readonly WorkPhase[], entries: readonly TimeEntry[], now = Date.now()): JobProgress {
  const list = activePhases(phases);
  const mine = entries.filter((e) => e.projectId === projectId);
  const doneAt = new Map<string, string>();
  for (const e of mine) if (e.completesPhase && e.end && (!doneAt.has(e.phaseId) || e.end > doneAt.get(e.phaseId)!)) doneAt.set(e.phaseId, e.end);
  const next = list.find((p) => !doneAt.has(p.id));
  const rows = list.map((phase) => {
    const es = mine.filter((e) => e.phaseId === phase.id);
    const open = es.some((e) => !e.end);
    const state: PhaseState = doneAt.has(phase.id) ? 'done' : open ? 'active' : phase.id === next?.id ? 'next' : 'pending';
    return { phase, state, minutes: es.reduce((s, e) => s + entryMinutes(e, now), 0), doneAt: doneAt.get(phase.id), workers: [...new Set(es.map((e) => e.employeeId))] };
  });
  const done = rows.filter((r) => r.state === 'done').length;
  return { projectId, phases: rows, done, total: rows.length, complete: rows.length > 0 && done === rows.length, next, started: mine.length > 0 };
}

/** Serviço que prende o colaborador: projeto do último apontamento, enquanto houver fase pendente e não liberado. */
export function currentJobOf(employeeId: string, entries: readonly TimeEntry[], phases: readonly WorkPhase[], projectsById: ReadonlyMap<string, Project>): string | undefined {
  const latest = entries.filter((e) => e.employeeId === employeeId).sort((a, b) => b.start.localeCompare(a.start))[0];
  if (!latest || latest.released) return undefined;
  const project = projectsById.get(latest.projectId);
  if (!project || !isProjectActive(project)) return undefined;
  return jobProgress(latest.projectId, phases, entries).complete ? undefined : latest.projectId;
}

// ───────────── Ponto (técnico, sem login no app) ─────────────

export type ClockResult = { ok: true; entry: TimeEntry; jobComplete?: boolean } | { ok: false; error: TranslationKey; vars?: Record<string, string> };

export function verifyClockPin(employeeId: string, pin: string): boolean {
  const emp = repos.employees.getById(employeeId);
  return !!emp?.clockPinHash && canClock(emp) && clockPinHash(employeeId, pin) === emp.clockPinHash;
}

const projectsMap = () => new Map(repos.projects.getAll().map((p) => [p.id, p]));

// ───────────── Status do projeto e do spindle acompanham a oficina ─────────────


/**
 * Depois de cada marcação, o status do projeto e do spindle seguem o que a oficina fez (só para frente; nunca mexe em
 * cancelado/recusado/entregue — a entrega e a fatura continuam decisão do Office):
 * - 1º apontamento ⇒ projeto "In progress" e spindle "In repair";
 * - fase de teste iniciada ⇒ spindle "Testing";
 * - todas as fases concluídas ⇒ projeto "Completed" (spindle fica em Testing até o Office marcar a entrega).
 */
export function syncWorkflowStatus(projectId: string): void {
  const project = repos.projects.getById(projectId);
  if (!project || project.status === 'canceled') return;
  const all = repos.timeEntries.getAll();
  const phases = repos.workPhases.getAll();
  const entries = all.filter((e) => e.projectId === projectId);
  if (entries.length) {
    const progress = jobProgress(projectId, phases, all);
    // Horas só de AVALIAÇÃO não colocam o projeto "em andamento" — isso é a produção (depois da aprovação).
    const nextStatus = progress.complete ? 'completed' : productionStarted(projectId, phases, all) ? 'in_progress' : undefined;
    if (nextStatus && (project.status === 'planned' || (project.status === 'in_progress' && nextStatus === 'completed')))
      // Todas as fases concluídas ⇒ oficina pronta: vai para a Logística (Dispatch). Só vai para o ARQUIVO quando for entregue.
      repos.projects.update(projectId, { status: nextStatus });
  }
  syncSpindleStage(projectId);
}

/** Ordem do spindle no fluxo: só avança (recusado só antes do reparo; entregue é decisão do Office). */
const SPINDLE_RANK: Record<SpindleStatus, number> = { received: 0, under_evaluation: 1, quoted: 2, declined: 2, approved: 3, in_repair: 4, testing: 5, delivered: 6 };

/** O status do spindle segue a etapa do projeto: avaliação → cotado → aprovado → em reparo → teste. */
export function syncSpindleStage(projectId: string): void {
  const project = repos.projects.getById(projectId);
  const spindle = project?.spindleId ? repos.spindles.getById(project.spindleId) : undefined;
  if (!project || !spindle) return;
  const phases = repos.workPhases.getAll();
  const all = repos.timeEntries.getAll();
  const stage = jobStage(project, phases, all);
  const phaseName = (id: string) => repos.workPhases.getById(id)?.name ?? '';
  const testing = all.some((e) => e.projectId === projectId && /test/i.test(phaseName(e.phaseId)));
  const target: SpindleStatus | undefined =
    stage === 'workshop_done' || (stage === 'in_production' && testing)
      ? 'testing'
      : stage === 'in_production'
        ? 'in_repair'
        : stage === 'approved' || stage === 'awaiting_po'
          ? 'approved'
          : stage === 'quoted'
            ? 'quoted'
            : stage === 'declined'
              ? 'declined'
              : stage === 'assessment' || stage === 'quoting'
                ? 'under_evaluation'
                : undefined;
  if (!target || target === spindle.status) return;
  const forward = SPINDLE_RANK[target] > SPINDLE_RANK[spindle.status];
  const decline = target === 'declined' && SPINDLE_RANK[spindle.status] < SPINDLE_RANK.in_repair;
  if ((forward && spindle.status !== 'declined') || decline || (spindle.status === 'declined' && target !== 'declined' && SPINDLE_RANK[target] >= 2)) repos.spindles.update(spindle.id, { status: target });
}

export const clockService = {
  /**
   * Inicia (ou retoma) a próxima fase pendente do projeto. Recusa outro projeto enquanto o atual não terminar.
   */
  start(employeeId: string, pin: string, projectId: string, now = new Date()): ClockResult {
    if (!verifyClockPin(employeeId, pin)) return { ok: false, error: 'clock.errors.pin' };
    const projects = projectsMap();
    const project = projects.get(projectId);
    if (!project || !isProjectActive(project) || project.archived) return { ok: false, error: 'clock.errors.project' };
    const entries = repos.timeEntries.getAll();
    const phases = repos.workPhases.getAll();
    const current = currentJobOf(employeeId, entries, phases, projects);
    if (current && current !== projectId) return { ok: false, error: 'clock.errors.locked', vars: { project: projects.get(current)?.projectNumber ?? '' } };
    const open = openEntryOf(employeeId, entries);
    if (open) return { ok: true, entry: open };
    // Uma pessoa por projeto: se outro engenheiro está com o relógio ligado neste projeto, não inicia (evita horas em dobro).
    const busy = projectBusyBy(projectId, employeeId, entries, now.getTime());
    if (busy) return { ok: false, error: 'clock.errors.projectBusy', vars: { project: project.projectNumber, name: repos.employees.getById(busy.employeeId)?.name ?? '' } };
    // Só marca horas no que a agenda manda: alocação deste colaborador neste projeto hoje.
    if (!isScheduledOn(employeeId, projectId, toISODate(now), repos.assignments.getAll())) return { ok: false, error: 'clock.errors.notScheduled', vars: { project: project.projectNumber } };
    const progress = jobProgress(projectId, phases, entries);
    if (progress.complete || !progress.next) return { ok: false, error: 'clock.errors.projectDone' };
    // Produção só com cotação aprovada + PO do cliente (avaliação/desmontagem pode antes).
    if (phaseGate(project, progress.next.id, phases, entries) !== 'ok') return { ok: false, error: 'clock.errors.awaitingApproval', vars: { project: project.projectNumber } };
    const entry: TimeEntry = { id: newId('te'), employeeId, projectId, phaseId: progress.next.id, start: now.toISOString(), source: 'qr', note: '' };
    repos.timeEntries.upsert(entry);
    syncWorkflowStatus(projectId);
    return { ok: true, entry };
  },

  /** Check-out. `complete` = "Concluir fase" (libera a próxima); senão é uma pausa. */
  stop(employeeId: string, pin: string, complete: boolean, now = new Date()): ClockResult {
    if (!verifyClockPin(employeeId, pin)) return { ok: false, error: 'clock.errors.pin' };
    const open = openEntryOf(employeeId, repos.timeEntries.getAll());
    if (!open) return { ok: false, error: 'clock.errors.nothingOpen' };
    const entry: TimeEntry = { ...open, end: now.toISOString(), ...(complete ? { completesPhase: true } : {}) };
    repos.timeEntries.upsert(entry);
    const jobComplete = complete && jobProgress(open.projectId, repos.workPhases.getAll(), repos.timeEntries.getAll()).complete;
    syncWorkflowStatus(open.projectId);
    return { ok: true, entry, jobComplete };
  },
};

// ───────────── Supervisão ─────────────

export type EntryDraft = Pick<TimeEntry, 'employeeId' | 'projectId' | 'phaseId' | 'start' | 'note'> & { end?: string; completesPhase?: boolean };

export function validateEntry(d: EntryDraft): TranslationKey | undefined {
  if (!d.employeeId) return 'timesheet.errors.employee';
  if (!d.projectId) return 'timesheet.errors.project';
  if (!d.phaseId) return 'timesheet.errors.phase';
  if (!d.start || Number.isNaN(Date.parse(d.start))) return 'timesheet.errors.start';
  if (d.end && (Number.isNaN(Date.parse(d.end)) || d.end <= d.start)) return 'timesheet.errors.end';
  return undefined;
}

/** Outro colaborador com o relógio ligado neste projeto agora (apontamento aberto que não está "para revisar"). */
export function projectBusyBy(projectId: string, employeeId: string, entries: readonly TimeEntry[], now = Date.now()): TimeEntry | undefined {
  return entries.find((e) => e.projectId === projectId && e.employeeId !== employeeId && !e.end && !needsReview(e, now));
}

/**
 * Horas lançadas à mão não podem sobrepor: outra pessoa no mesmo projeto (horas em dobro) nem a mesma pessoa em outro
 * apontamento (dois projetos ao mesmo tempo). Aberto = até agora.
 */
export function entryOverlap(d: EntryDraft, id: string | undefined, entries: readonly TimeEntry[], now = Date.now()): TranslationKey | undefined {
  const s = Date.parse(d.start);
  const e = d.end ? Date.parse(d.end) : now;
  for (const x of entries) {
    if (x.id === id) continue;
    if (x.employeeId !== d.employeeId && x.projectId !== d.projectId) continue;
    const xs = Date.parse(x.start);
    const xe = x.end ? Date.parse(x.end) : needsReview(x, now) ? xs : now;
    if (xs < e && s < xe) return x.employeeId === d.employeeId ? 'timesheet.errors.employeeOverlap' : 'timesheet.errors.projectOverlap';
  }
  return undefined;
}

export const timesheetService = {
  save(d: EntryDraft, id?: string): TimeEntry {
    const user = assertCan('time.manage');
    const clash = entryOverlap(d, id, repos.timeEntries.getAll());
    if (clash) throw new Error(clash);
    const prev = id ? repos.timeEntries.getById(id) : undefined;
    const entry: TimeEntry = { ...(prev ?? { autoClosed: undefined }), ...d, id: id ?? newId('te'), source: 'manual', editedBy: user.id };
    if (!entry.end) delete entry.end;
    if (!entry.end || !entry.completesPhase) delete entry.completesPhase;
    repos.timeEntries.upsert(entry);
    syncWorkflowStatus(entry.projectId);
    return entry;
  },
  /** Libera o colaborador do serviço atual sem concluir as fases (encerra a fase aberta como pausa). */
  release(employeeId: string, note: string, now = new Date()): void {
    const user = assertCan('time.manage');
    const all = repos.timeEntries.getAll().filter((e) => e.employeeId === employeeId);
    const latest = [...all].sort((a, b) => b.start.localeCompare(a.start))[0];
    if (!latest) return;
    repos.timeEntries.upsert({ ...latest, end: latest.end ?? now.toISOString(), released: { by: user.id, at: now.toISOString(), note } });
  },
  remove(id: string): void {
    assertCan('time.manage');
    repos.timeEntries.remove(id);
  },
  setClockPin(employeeId: string, pin: string | null): void {
    assertCan('time.manage');
    const emp = repos.employees.getById(employeeId);
    if (!emp) return;
    const next = { ...emp };
    if (pin) next.clockPinHash = clockPinHash(employeeId, pin);
    else delete next.clockPinHash;
    repos.employees.upsert(next);
  },
  /**
   * Salva a lista (ordem = posição). Fases fora da lista são removidas; os apontamentos delas também
   * (a tela pede confirmação mostrando quantos). Fases restantes são renumeradas.
   */
  savePhases(phases: WorkPhase[]): void {
    assertCan('time.manage');
    const keep = new Set(phases.map((p) => p.id));
    const removed = new Set(repos.workPhases.getAll().filter((p) => !keep.has(p.id)).map((p) => p.id));
    if (removed.size) repos.timeEntries.replaceAll(repos.timeEntries.getAll().filter((e) => !removed.has(e.phaseId)));
    repos.workPhases.replaceAll(phases.map((p, i) => ({ ...p, order: i + 1 })));
  },
};

// ───────────── Status (flags) para a supervisão ─────────────

/** Serviço: alguém na fase agora / começado mas parado esperando a próxima fase / todas as fases prontas. */
export type JobFlag = 'working' | 'waiting' | 'ready' | 'not_started';

export function jobFlag(projectId: string, phases: readonly WorkPhase[], entries: readonly TimeEntry[]): { flag: JobFlag; progress: JobProgress } {
  const progress = jobProgress(projectId, phases, entries);
  if (progress.complete) return { flag: 'ready', progress };
  if (entries.some((e) => e.projectId === projectId && !e.end)) return { flag: 'working', progress };
  return { flag: progress.started ? 'waiting' : 'not_started', progress };
}

/** Técnico: trabalhando / com serviço aguardando a próxima fase / último serviço pronto / sem serviço. */
export type WorkerFlag = 'working' | 'waiting' | 'ready' | 'idle';

export interface WorkerStatus {
  flag: WorkerFlag;
  projectId?: string;
  open?: TimeEntry;
  progress?: JobProgress;
  /** Quando o último serviço ficou pronto (flag `ready`). */
  readyAt?: string;
}

export function workerStatus(employeeId: string, entries: readonly TimeEntry[], phases: readonly WorkPhase[], projectsById: ReadonlyMap<string, Project>): WorkerStatus {
  const open = openEntryOf(employeeId, entries);
  if (open) return { flag: 'working', projectId: open.projectId, open, progress: jobProgress(open.projectId, phases, entries) };
  const job = currentJobOf(employeeId, entries, phases, projectsById);
  if (job) return { flag: 'waiting', projectId: job, progress: jobProgress(job, phases, entries) };
  const latest = entries.filter((e) => e.employeeId === employeeId).sort((a, b) => b.start.localeCompare(a.start))[0];
  if (latest && !latest.released) {
    const progress = jobProgress(latest.projectId, phases, entries);
    if (progress.complete) {
      const readyAt = progress.phases.reduce<string | undefined>((m, r) => (r.doneAt && (!m || r.doneAt > m) ? r.doneAt : m), undefined);
      return { flag: 'ready', projectId: latest.projectId, progress, readyAt };
    }
  }
  return { flag: 'idle' };
}
