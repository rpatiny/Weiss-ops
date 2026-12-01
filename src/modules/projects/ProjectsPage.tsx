import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  FileImage,
  History,
  Pencil,
  Plus,
  AlertTriangle,
  Check,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Cog,
  FileText,
  FolderKanban,
  Hammer,
  PackageCheck,
  Search,
  Timer,
  Truck,
  type LucideIcon,
  PackageOpen,
  ExternalLink,
} from 'lucide-react';
import { enumLabel } from '@/domain/labels';
import { trackingLink } from '@/domain/dispatch';
import { navigate } from '@/app/router';
import { useCan } from '@/app/session';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ProjectDrawer, type ProjectTab } from '@/modules/calendar/ProjectDrawer';
import { DeliverTo } from '@/modules/customers/CustomersPage';
import { Avatar, EmptyState, PageHeader, StatCard } from '@/components/ui/misc';
import { useCollection } from '@/data/hooks';
import { buildDossier, dossierSearchText, type MaterialTrail, type ProjectDossier, type TimelineKind } from '@/domain/projects';
import { isProjectActive } from '@/domain/purchasing';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import { usePersistentState } from '@/lib/usePersistentState';
import { usePurchasingData } from '@/modules/purchasing/usePurchasingData';
import type { ProjectAssignment } from '@/types/models';
import { forecastLevel, formatHoursDecimal, formatMinutes, jobProgress, jobStage, JOB_STAGES, totalForecastHours, type JobProgress } from '@/domain/timeTracking';
import { ReceiveUnitDrawer } from './ReceiveUnitDrawer';
import type { JobStage, Project } from '@/types/models';
import { ForecastMeter } from '@/components/ui/ForecastMeter';
import { HoursReportButton } from '@/modules/timesheet/HoursReportButton';
import { TypeToConfirm } from '@/components/ui/TypeToConfirm';
import { useToast } from '@/components/ui/Toast';
import { scheduleService } from '@/domain/schedule';
import { useModules } from '@/app/modules';

type Filter = 'active' | 'finished' | 'all';
const FILTERS: Filter[] = ['active', 'finished', 'all'];
const isFilter = (v: unknown): v is Filter => FILTERS.includes(v as Filter);

/** Ficha de cada projeto: cotação, PO do cliente, produção/equipe, materiais pendentes e histórico. */
export function ProjectsPage() {
  const { t } = useI18n();
  const employees = useCollection('employees');
  const spindles = useCollection('spindles');
  const assignments = useCollection('assignments');
  const requisitions = useCollection('requisitions');
  const timeEntries = useCollection('timeEntries');
  const workPhases = useCollection('workPhases');
  const { projects, poById, readinessOf, today } = usePurchasingData();
  const [filter, setFilter] = usePersistentState<Filter>('projects.filter', 'active', isFilter);
  const [query, setQuery] = useState('');
  // Criar/editar o projeto aqui mesmo (mesma ficha da Agenda), sem pular de tela.
  const canEditProjects = useCan()('schedule.edit');
  const [drawer, setDrawer] = useState<{ id?: string; tab?: ProjectTab } | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [stageFilterRaw, setStageFilter] = usePersistentState<JobStage | 'all'>('projects.stage', 'all');
  // Etapas do serviço só fazem sentido com horas (ponto) ou cotação (financeiro) ligados.
  const on = useModules();
  const showStages = on('timesheet') || on('financial');
  const stageFilter = showStages ? stageFilterRaw : 'all';

  const dossiers = useMemo(() => {
    const byProject = new Map<string, ProjectAssignment[]>();
    for (const a of assignments) byProject.set(a.projectId, [...(byProject.get(a.projectId) ?? []), a]);
    const ctx = {
      employeesById: new Map(employees.map((e) => [e.id, e])),
      spindlesById: new Map(spindles.map((s) => [s.id, s])),
      poById,
      requisitions,
      assignmentsByProject: byProject,
      readinessOf,
    };
    // Em produção primeiro; depois os programados (mais próximos antes), sem data e concluídos (mais recentes antes).
    const rank = { in_production: 0, scheduled: 1, unscheduled: 2, finished: 3 } as const;
    return projects
      .map((p) => buildDossier(p, ctx, today))
      .sort(
        (a, b) =>
          rank[a.phase] - rank[b.phase] ||
          (a.phase === 'finished' ? (b.end ?? '').localeCompare(a.end ?? '') : (a.start ?? '').localeCompare(b.start ?? '')) ||
          a.project.projectNumber.localeCompare(b.project.projectNumber),
      );
  }, [projects, assignments, employees, spindles, requisitions, poById, readinessOf, today]);

  const active = dossiers.filter((d) => isProjectActive(d.project));
  const kpis = {
    active: active.length,
    // Em produção = etapa do serviço (horas em fase de produção), não só o período na agenda.
    inProduction: active.filter((d) => (showStages ? jobStage(d.project, workPhases, timeEntries) === 'in_production' : d.phase === 'in_production')).length,
    waiting: active.filter((d) => d.pending.length > 0).length,
    atRisk: active.filter((d) => d.readiness.status === 'at_risk').length,
  };

  const q = query.trim().toLowerCase();
  // Arquivados (concluídos) só aparecem no Arquivo, no fim da página.
  const archived = dossiers.filter((d) => d.project.archived && (!q || dossierSearchText(d).includes(q)));
  const stageOf = useMemo(() => new Map(dossiers.map((d) => [d.project.id, jobStage(d.project, workPhases, timeEntries)])), [dossiers, workPhases, timeEntries]);
  const stageCounts = useMemo(() => {
    const c = new Map<JobStage, number>();
    for (const d of dossiers) if (!d.project.archived && isOpenJob(d.project)) c.set(stageOf.get(d.project.id)!, (c.get(stageOf.get(d.project.id)!) ?? 0) + 1);
    return c;
  }, [dossiers, stageOf]);
  const visible = dossiers.filter((d) => {
    if (d.project.archived) return false;
    if (stageFilter !== 'all' && stageOf.get(d.project.id) !== stageFilter) return false;
    if (filter === 'active' && !isOpenJob(d.project)) return false;
    if (filter === 'finished' && isOpenJob(d.project)) return false;
    return !q || dossierSearchText(d).includes(q);
  });

  return (
    <>
      <PageHeader
        icon={FolderKanban}
        title={t('projects.title')}
        description={t('projects.description')}
        actions={
          canEditProjects && (
            <>
              <Button icon={Plus} onClick={() => setDrawer({})}>
                {t('calendar.newProject')}
              </Button>
              {on('financial') && (
                <Button variant="primary" icon={PackageOpen} onClick={() => setReceiving(true)} data-tour="receive-unit">
                  {t('intake.title')}
                </Button>
              )}
            </>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={FolderKanban} label={t('projects.kpis.active')} value={kpis.active} />
        <StatCard icon={Hammer} tone="info" label={t('projects.kpis.inProduction')} value={kpis.inProduction} />
        {on('purchasing') && <StatCard icon={Truck} tone="warning" label={t('projects.kpis.waiting')} value={kpis.waiting} />}
        {on('purchasing') && <StatCard icon={AlertTriangle} tone={kpis.atRisk ? 'danger' : 'default'} label={t('projects.kpis.atRisk')} value={kpis.atRisk} />}
      </div>

      <div className="card mb-6 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('projects.search')} aria-label={t('projects.search')} />
        </label>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                filter === f ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              {t(`projects.filters.${f}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Etapas do serviço: onde cada unidade está (clique filtra). */}
      {showStages && (
      <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t('projects.stages')} data-tour="stage-chips">
        {(['all', ...JOB_STAGES, 'declined'] as const).map((s) => {
          const count = s === 'all' ? [...stageCounts.values()].reduce((a, b) => a + b, 0) : (stageCounts.get(s) ?? 0);
          if (s === 'declined' && !count) return null;
          return (
            <button
              key={s}
              onClick={() => setStageFilter(s)}
              aria-pressed={stageFilter === s}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap',
                stageFilter === s ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800',
              )}
            >
              {s === 'all' ? t('projects.allStages') : enumLabel(t, 'jobStage', s)}
              <span className={cn('rounded-full px-1.5 text-[10px] tabular-nums', stageFilter === s ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800')}>{count}</span>
            </button>
          );
        })}
      </div>
      )}

      {visible.length === 0 ? (
        <EmptyState icon={FolderKanban} title={t('projects.empty')} description={t('projects.emptyHint')} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {visible.map((d) => (
            <ProjectCard key={d.project.id} d={d} stage={stageOf.get(d.project.id)!} job={jobProgress(d.project.id, workPhases, timeEntries)} onOpen={(tab) => setDrawer({ id: d.project.id, tab })} />
          ))}
        </div>
      )}
      <ArchiveSection items={archived} canEdit={canEditProjects} onOpen={(id) => setDrawer({ id })} />
      <ReceiveUnitDrawer
        open={receiving}
        onClose={() => setReceiving(false)}
        onCreated={(id) => {
          setReceiving(false);
          setStageFilter('all');
          // Próximo passo: agendar a desmontagem (avaliação).
          setDrawer({ id, tab: 'team' });
        }}
      />
      <ProjectDrawer open={!!drawer} projectId={drawer?.id} initialTab={drawer?.tab} onClose={() => setDrawer(null)} />
    </>
  );
}

/** Serviço aberto: não cancelado e ainda não entregue (inclui "pronto para despacho" e "em trânsito"). */
const isOpenJob = (p: Project) => p.status !== 'canceled' && !p.dispatch?.deliveredDate && (isProjectActive(p) || p.status === 'completed');

const PHASE_TONE = { unscheduled: 'slate', scheduled: 'cyan', in_production: 'blue', finished: 'green' } as const;

function ProjectCard({ d, job, stage, onOpen }: { d: ProjectDossier; job: JobProgress; stage: JobStage; onOpen: (tab?: ProjectTab) => void }) {
  const { t } = useI18n();
  const [showHistory, setShowHistory] = useState(false);
  const can = useCan();
  const on = useModules();
  const canReviewPortal = can('portal.review') && on('portal');
  const client = useCollection('clients').find((c) => c.id === d.project.clientId);
  const canSeeHistory = can('audit.view');
  const pendingReport = useCollection('projectUpdates').filter((u) => u.projectId === d.project.id && u.status === 'pending').length;
  const { project, spindle, customerPO } = d;
  const received = d.materials.length - d.pending.length;
  const MAX_PENDING = 4;

  return (
    <article className="card flex flex-col overflow-hidden" data-tour="project-card">
      <div className="h-1.5" style={{ backgroundColor: project.color }} aria-hidden />
      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* Cabeçalho */}
        {/* Selos sempre abaixo do título (antes iam para a direita ou quebravam linha conforme o tamanho do texto). */}
        <header className="min-w-0 space-y-1.5">
          <div className="min-w-0">
            <p className="font-mono text-xs font-semibold text-slate-500">{project.projectNumber}</p>
            <h2 className="truncate text-lg font-semibold text-slate-900 dark:text-white">{project.customer}</h2>
            {project.description && <p className="line-clamp-1 text-sm text-slate-500">{project.description}</p>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(on('timesheet') || on('financial')) && <StatusBadge kind="jobStage" value={stage} />}
            {on('purchasing') && isProjectActive(project) && d.materials.length > 0 && <StatusBadge kind="readiness" value={d.readiness.status} />}
          </div>
        </header>

        {/* Entrega (Logística) */}
        {on('customers') && client && <DeliverTo client={client} compact />}

        {/* Fatos principais */}
        <dl className="grid gap-3 sm:grid-cols-2">
          {on('financial') && (<>
          <Fact icon={FileText} label={t('projects.quote')}>
            {d.quote ? (
              <>
                <span className="font-mono">{d.quote.number}</span>
                {d.quote.date && <> · {formatDate(d.quote.date)}</>}
                {!!d.quote.value && <> · <span className="font-semibold tabular-nums">{formatCurrency(d.quote.value)}</span></>}
                {d.quote.status && (
                  <div className="mt-1">
                    <StatusBadge kind="quoteStatus" value={d.quote.status} />
                  </div>
                )}
              </>
            ) : (
              <Muted>{t('projects.noQuote')}</Muted>
            )}
          </Fact>
          <Fact icon={ClipboardList} label={t('projects.customerPO')}>
            {customerPO ? (
              <>
                <span className="font-mono">{customerPO.number}</span>
                {customerPO.date && <> · {formatDate(customerPO.date)}</>}
                {customerPO.value ? <> · <span className="font-semibold tabular-nums">{formatCurrency(customerPO.value)}</span></> : null}
              </>
            ) : (
              <Muted>{t('projects.noCustomerPO')}</Muted>
            )}
          </Fact>
          </>)}
          {on('dispatch') && project.dispatch && (
            <Fact icon={Truck} label={t('dispatch.card.title')} className="sm:col-span-2">
              <span className="font-mono">{project.dispatch.deliveryNote}</span> · {project.dispatch.carrier} · {formatDate(project.dispatch.dispatchDate)}
              {project.dispatch.deliveredDate && <> · ✓ {formatDate(project.dispatch.deliveredDate)}</>}
              {trackingLink(project.dispatch) && (
                <a href={trackingLink(project.dispatch)} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-400">
                  {t('dispatch.track')} <ExternalLink className="size-3.5" />
                </a>
              )}
            </Fact>
          )}
          <Fact icon={Hammer} label={t('projects.production')} className="sm:col-span-2">
            {d.start && d.end ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Badge tone={PHASE_TONE[d.phase]} dot>
                  {t(`projects.phase.${d.phase}`)}
                </Badge>
                <span className="tabular-nums">
                  {formatDate(d.start)} → {formatDate(d.end)}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {d.team.map((e) => (
                    <span key={e.id} className="inline-flex items-center gap-1.5">
                      <Avatar name={e.name} color={e.color} size="sm" />
                      <span className="text-slate-700 dark:text-slate-200">{e.name}</span>
                    </span>
                  ))}
                </span>
              </div>
            ) : (
              <Muted>{t('projects.notScheduled')}</Muted>
            )}
          </Fact>
          {on('timesheet') && (
          <Fact icon={Timer} label={t('projects.hours')} className="sm:col-span-2">
            {!job.started ? (
              <Muted>{t('projects.noHours')}</Muted>
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge tone={job.complete ? 'green' : 'blue'}>{t('projects.phasesProgress', { done: job.done, total: job.total })}</Badge>
                  {totalForecastHours(d.project) > 0 ? (
                    <ForecastMeter minutes={job.phases.reduce((a, r) => a + r.minutes, 0)} hours={totalForecastHours(d.project, job.phases.map((x) => x.phase.id))} compact />
                  ) : (
                    <span className="font-semibold tabular-nums">{t('projects.hoursTotal', { h: formatHoursDecimal(job.phases.reduce((a, r) => a + r.minutes, 0)) })}</span>
                  )}
                  {job.complete && <HoursReportButton projectId={d.project.id} />}
                  <LinkBtn className="ml-auto font-sans text-xs" onClick={() => navigate('/timesheet')}>
                    {t('timesheet.title')} →
                  </LinkBtn>
                </div>
                <ol className="flex flex-wrap gap-1.5">
                  {job.phases.map(({ phase, state, minutes }) => (
                    <li
                      key={phase.id}
                      title={t(`timesheet.state.${state}`)}
                      className={cn(
                        'flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium',
                        state === 'done' && 'border-green-500 bg-green-50 text-green-800 dark:bg-green-500/10 dark:text-green-300',
                        state === 'active' && 'border-blue-600 bg-blue-600 text-white',
                        state === 'next' && 'border-blue-500 text-blue-700 dark:text-blue-300',
                        state === 'pending' && 'border-slate-200 text-slate-400 dark:border-slate-700',
                      )}
                    >
                      {state === 'done' && <Check className="size-3" strokeWidth={3} />}
                      {phase.name}
                      {(() => {
                        const fh = d.project.phaseForecast?.[phase.id];
                        const lv = forecastLevel(minutes, fh);
                        if (lv === 'none') return minutes > 0 ? <span className="tabular-nums opacity-80">· {formatMinutes(minutes)}</span> : null;
                        return (
                          <span
                            title={t(`timesheet.forecast.level.${lv}`)}
                            className={cn(
                              'rounded-full px-1.5 tabular-nums',
                              lv === 'ok' && 'bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-300',
                              lv === 'near' && 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300',
                              lv === 'limit' && 'bg-orange-200 text-orange-900 dark:bg-orange-500/25 dark:text-orange-200',
                              lv === 'over' && 'bg-red-600 text-white',
                            )}
                          >
                            {formatMinutes(minutes)}/{formatMinutes(fh! * 60)}
                          </span>
                        );
                      })()}
                    </li>
                  ))}
                </ol>
              </>
            )}
          </Fact>
          )}
        </dl>

        {/* Materiais */}
        {on('purchasing') && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <PackageCheck className="size-3.5" /> {t('projects.materials')}
            </h3>
            {d.materials.length > 0 && <span className="text-xs text-slate-500 tabular-nums">{t('projects.matSummary', { received, total: d.materials.length })}</span>}
          </div>
          {d.materials.length === 0 ? (
            <Muted>{t('projects.noMaterials')}</Muted>
          ) : (
            <>
              <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuemin={0} aria-valuemax={d.materials.length} aria-valuenow={received}>
                <div className="h-full rounded-full bg-green-500" style={{ width: `${(received / d.materials.length) * 100}%` }} />
              </div>
              {d.pending.length === 0 ? (
                <p className="text-sm text-green-700 dark:text-green-400">{t('projects.allReceived')}</p>
              ) : (
                <>
                  <p className="mb-1.5 text-xs font-medium text-slate-500">{t('projects.pendingTitle')}</p>
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {d.pending.slice(0, MAX_PENDING).map((m) => (
                      <PendingMaterial key={m.material.id} m={m} />
                    ))}
                  </ul>
                  {d.pending.length > MAX_PENDING && (
                    <LinkBtn className="mt-1.5 text-xs" onClick={() => onOpen('team')}>
                      {t('projects.more', { count: d.pending.length - MAX_PENDING })}
                    </LinkBtn>
                  )}
                </>
              )}
            </>
          )}
        </section>
        )}

        {/* Histórico */}
        {d.timeline.length > 0 && (
          <section>
            <button onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory} className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-400">
              {showHistory ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              {showHistory ? t('projects.hideHistory') : t('projects.showHistory', { count: d.timeline.length })}
            </button>
            {showHistory && <Timeline d={d} />}
          </section>
        )}

        {/* Ações */}
        <footer className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <ActionBtn icon={Pencil} onClick={() => onOpen()}>
            {t('projects.open.edit')}
          </ActionBtn>
          <ActionBtn icon={CalendarRange} onClick={() => navigate('/calendar', { open: project.id })}>
            {t('projects.open.schedule')}
          </ActionBtn>
          {on('financial') && spindle && (
            <ActionBtn icon={Cog} onClick={() => navigate('/financial', { open: spindle.id })}>
              {t('projects.open.financial')}
            </ActionBtn>
          )}
          {canSeeHistory && (
            <ActionBtn icon={History} onClick={() => onOpen('history')}>
              {t('audit.tab')}
            </ActionBtn>
          )}
          {canReviewPortal && (
            <ActionBtn icon={FileImage} onClick={() => onOpen('report')}>
              {t('portal.tab')}
              {pendingReport > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-amber-950 tabular-nums">{pendingReport}</span>}
            </ActionBtn>
          )}
          {on('purchasing') && d.requisitions[0] && (
            <ActionBtn icon={Truck} onClick={() => navigate('/purchase-orders', { req: d.requisitions[d.requisitions.length - 1]!.req.id })}>
              {t('projects.open.purchasing')}
            </ActionBtn>
          )}
        </footer>
      </div>
    </article>
  );
}

function PendingMaterial({ m }: { m: MaterialTrail }) {
  const { t } = useI18n();
  const { material, requisition, po, expectedDate, late } = m;
  return (
    <li className="px-3 py-2 text-sm">
      <div className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-2">
        <p className="min-w-0">
          <span className="font-mono text-xs text-slate-500">{material.partNumber}</span>{' '}
          <span className="text-slate-800 dark:text-slate-100">{material.description}</span> <span className="text-slate-500 tabular-nums">× {material.quantity}</span>
        </p>
        <StatusBadge kind="materialStatus" value={m.status} />
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-500">
        {requisition ? (
          <span>
            {t('projects.requested', { date: formatDate(requisition.requestedAt) })} ·{' '}
            <LinkBtn onClick={() => navigate('/purchase-orders', { req: requisition.id })}>{requisition.number}</LinkBtn>
          </span>
        ) : (
          !po && <span>{t('projects.notRequested')}</span>
        )}
        {po && (
          <span>
            {requisition && '→ '}
            {t('projects.ordered', { date: formatDate(po.orderDate) })} <LinkBtn onClick={() => navigate('/purchase-orders', { open: po.id })}>{po.poNumber}</LinkBtn>
          </span>
        )}
        {expectedDate && (
          <span className={cn(late && 'font-semibold text-red-600 dark:text-red-400')}>
            · {t('projects.eta', { date: formatDate(expectedDate) })}
            {late && ` (${t('projects.late')})`}
          </span>
        )}
        {m.receivedQty > 0 && <span>· {t('projects.partial', { qty: m.receivedQty })}</span>}
      </p>
    </li>
  );
}

const EVENT_ICON: Record<TimelineKind, LucideIcon> = {
  received: Cog,
  quote: FileText,
  customer_po: ClipboardList,
  requisition: ClipboardList,
  purchase_po: Truck,
  goods_receipt: PackageCheck,
  production_start: Hammer,
  production_end: Hammer,
  delivery: Truck,
};

function Timeline({ d }: { d: ProjectDossier }) {
  const { t } = useI18n();
  return (
    <ol className="mt-3 space-y-0 border-l-2 border-slate-200 pl-4 dark:border-slate-700">
      {d.timeline.map((e, i) => {
        const Icon = EVENT_ICON[e.kind];
        return (
          <li key={i} className={cn('relative pb-3 last:pb-0', e.planned && 'opacity-70')}>
            <span
              className={cn(
                'absolute top-0.5 -left-[25px] flex size-4 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900',
                e.planned ? 'border border-dashed border-slate-400 bg-white dark:bg-slate-900' : 'bg-slate-700 text-white dark:bg-slate-300 dark:text-slate-900',
              )}
            >
              <Icon className="size-2.5" />
            </span>
            <p className="text-xs text-slate-500 tabular-nums">
              {formatDate(e.date)}
              {e.planned && ` · ${t('projects.planned')}`}
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-100">
              <span className="font-medium">{t(`projects.events.${e.kind}`)}</span>
              {e.ref && <span className="text-slate-600 dark:text-slate-300"> — {e.ref}</span>}
              {e.amount ? <span className="font-semibold tabular-nums"> · {formatCurrency(e.amount)}</span> : null}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function Fact({ icon: Icon, label, children, className }: { icon: LucideIcon; label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50', className)}>
      <dt className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
        <Icon className="size-3.5" /> {label}
      </dt>
      <dd className="text-sm text-slate-800 dark:text-slate-100">{children}</dd>
    </div>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-sm text-slate-400 dark:text-slate-500">{children}</span>;

function LinkBtn({ children, onClick, className }: { children: React.ReactNode; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn('font-mono font-medium text-brand-700 hover:underline dark:text-brand-400', className)}>
      {children}
    </button>
  );
}

function ActionBtn({ icon: Icon, children, onClick }: { icon: LucideIcon; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-brand-500/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:text-white"
    >
      <Icon className="size-3.5" /> {children}
    </button>
  );
}

/**
 * Arquivo: projetos concluídos (fora da Agenda, TV e horas). Exporta horas; "Restore" exige digitar o nº do projeto
 * (estilo GitHub) e o projeto volta para todas as telas.
 */
function ArchiveSection({ items, canEdit, onOpen }: { items: ProjectDossier[]; canEdit: boolean; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const timesheetOn = useModules()('timesheet');
  const [open, setOpen] = usePersistentState<boolean>('projects.archiveOpen', false, (v): v is boolean => typeof v === 'boolean');
  const [restoring, setRestoring] = useState<ProjectDossier>();
  return (
    <section className="mt-10 border-t border-slate-200 pt-6 dark:border-slate-800">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <Archive className="size-5 text-slate-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{t('projects.archive.title')}</h2>
        <Badge tone="slate">{items.length}</Badge>
        <span className="ml-auto text-slate-400">{open ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}</span>
      </button>
      <p className="mt-1 text-sm text-slate-500">{t('projects.archive.hint')}</p>
      {open &&
        (items.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">{t('projects.archive.empty')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {items.map((d) => (
              <li key={d.project.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: d.project.color }} />
                <button type="button" onClick={() => onOpen(d.project.id)} className="min-w-0 flex-1 text-left">
                  <span className="block font-mono text-xs text-slate-500">{d.project.projectNumber}</span>
                  <span className="block truncate font-semibold text-slate-900 dark:text-white">{d.project.customer}</span>
                  <span className="block truncate text-xs text-slate-500">{d.project.description}</span>
                </button>
                <span className="text-xs text-slate-500">{d.project.archivedAt ? t('projects.archive.archivedOn', { date: formatDate(d.project.archivedAt.slice(0, 10)) }) : ''}</span>
                {timesheetOn && <HoursReportButton projectId={d.project.id} />}
                {canEdit && (
                  <Button size="sm" icon={ArchiveRestore} onClick={() => setRestoring(d)}>
                    {t('projects.archive.restore')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ))}
      <TypeToConfirm
        open={!!restoring}
        danger={false}
        title={t('projects.archive.restoreTitle', { number: restoring?.project.projectNumber ?? '' })}
        message={t('projects.archive.restoreMessage')}
        phrase={restoring?.project.projectNumber ?? ''}
        confirmLabel={t('projects.archive.restore')}
        onCancel={() => setRestoring(undefined)}
        onConfirm={() => {
          scheduleService.restoreProject(restoring!.project.id);
          toast.success(t('projects.archive.restored', { number: restoring!.project.projectNumber }));
          setRestoring(undefined);
        }}
      />
    </section>
  );
}
