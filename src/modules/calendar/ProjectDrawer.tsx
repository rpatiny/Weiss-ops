import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Calculator, Lightbulb, Check, ExternalLink, Lock, Plus, Save, Trash2, UserPlus } from 'lucide-react';
import { navigate } from '@/app/router';
import { useCan } from '@/app/session';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { ConfirmDialog } from '@/components/ui/Modal';
import { ProtectedGroup, ProtectedInput, ProtectedUnlockButton } from '@/components/ui/ProtectedInput';
import { deliveryAddressOf, findClientByName, formatAddress } from '@/domain/clients';
import { DeliverTo } from '@/modules/customers/CustomersPage';
import { APP_CONFIG } from '@/lib/config';
import { Avatar } from '@/components/ui/misc';
import { useToast } from '@/components/ui/Toast';
import { useCollection, useWorkshopSettings } from '@/data/hooks';
import { earliestStart, partsEta, remainingForecastHours, suggestedDays } from '@/domain/planning';
import { enumLabel, enumOptions, serviceTypeLabel } from '@/domain/labels';
import { QuoteBuilderDrawer } from './QuoteBuilderDrawer';
import { formatCurrency } from '@/lib/format';
import { StatusBadge } from '@/components/ui/Badge';
import { jobStage } from '@/domain/timeTracking';
import {
  checkPlacement,
  findConflicts,
  findSpindleByRef,
  nextProjectColor,
  nextProjectNumber,
  PROJECT_COLORS,
  projectPoRef,
  projectSpindleRef,
  scheduleService,
  validateProject,
  type Errors,
  type ProjectDraft,
} from '@/domain/schedule';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { addBusinessDays, businessDaysBetween, snapBackward, snapForward, todayISO } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import type { ProjectAssignment } from '@/types/models';
import { MaterialsTab } from './MaterialsTab';
import { useModules } from '@/app/modules';
import { CustomerReportTab } from '@/modules/portal/CustomerReportTab';
import { ProjectHistoryTab } from './ProjectHistoryTab';

export type ProjectTab = 'details' | 'team' | 'materials' | 'report' | 'history';

interface Props {
  open: boolean;
  projectId?: string;
  initialTab?: ProjectTab;
  /** Para criação: colaborador/data clicados no cronograma. */
  defaults?: { employeeId?: string; date?: string };
  onClose: () => void;
}

const emptyDraft = (): ProjectDraft => ({
  projectNumber: '',
  customer: '',
  address: '',
  postcode: '',
  city: '',
  country: '',
  serviceType: '',
  description: '',
  status: 'planned',
  color: PROJECT_COLORS[0]!,
});

export function ProjectDrawer({ open, projectId: initialId, initialTab = 'details', defaults, onClose }: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const allowedTo = useCan();
  const readOnly = !allowedTo('schedule.edit');
  const on = useModules();
  const canReviewPortal = allowedTo('portal.review') && on('portal');
  const showStage = on('timesheet') || on('financial');
  const projectUpdates = useCollection('projectUpdates');
  const pendingReport = projectUpdates.filter((u) => u.projectId === initialId && u.status === 'pending').length;
  const projects = useCollection('projects');
  const assignments = useCollection('assignments');
  const employees = useCollection('employees');
  const absences = useCollection('absences');
  const purchaseOrders = useCollection('purchaseOrders');
  const spindles = useCollection('spindles');

  const [projectId, setProjectId] = useState<string | undefined>(initialId);
  const [tab, setTab] = useState<ProjectTab>(initialTab);
  const [draft, setDraft] = useState<ProjectDraft>(emptyDraft());
  const [errors, setErrors] = useState<Errors<ProjectDraft>>({});
  const [first, setFirst] = useState({ employeeId: '', startDate: '', endDate: '' });
  const [firstError, setFirstError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const project = projects.find((p) => p.id === projectId);

  useEffect(() => {
    if (!open) return;
    setProjectId(initialId);
    setTab(initialId ? initialTab : 'details');
    setErrors({});
    setFirstError(undefined);
    const p = projects.find((x) => x.id === initialId);
    if (p) {
      const { id: _id, materials: _m, ...rest } = p;
      setDraft({
        ...rest,
        // Bases antigas: código (bench_repair…) vira o texto, que agora é livre.
        serviceType: serviceTypeLabel(t, p.serviceType),
        customerPoRef: p.customerPoRef ?? projectPoRef(p, new Map(purchaseOrders.map((x) => [x.id, x]))),
        spindleRef: projectSpindleRef(p, new Map(spindles.map((x) => [x.id, x]))),
      });
    } else {
      setDraft({ ...emptyDraft(), projectNumber: nextProjectNumber(projects), color: nextProjectColor(projects) });
      const start = snapForward(defaults?.date ?? todayISO());
      setFirst({ employeeId: defaults?.employeeId ?? '', startDate: start, endDate: addBusinessDays(start, 4) });
    }
  }, [open, initialId, initialTab]);

  const projAssignments = useMemo(
    () => assignments.filter((a) => a.projectId === projectId).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [assignments, projectId],
  );
  const projectStart = projAssignments[0]?.startDate;
  const conflicts = useMemo(() => findConflicts(assignments, new Map(projects.map((p) => [p.id, p]))), [assignments, projects]);

  // Cliente vem do cadastro único; endereço do serviço sugerido = endereço de ENTREGA do cliente.
  const clients = useCollection('clients');
  const knownCustomers = useMemo(() => new Map(clients.map((c) => [c.name, formatAddress(deliveryAddressOf(c))])), [clients]);
  // Endereço do serviço sugerido = endereço de ENTREGA do cliente (rua, postcode, cidade e país em campos separados).
  const addressOf = (name: string) => {
    const c = clients.find((x) => x.name === name);
    if (!c) return undefined;
    const a = deliveryAddressOf(c);
    return { address: [a.line1, a.line2].filter(Boolean).join(', '), postcode: a.postcode, city: a.city, country: a.country };
  };
  const workPhases = useCollection('workPhases');
  const timeEntries = useCollection('timeEntries');
  const users = useCollection('users');
  const [building, setBuilding] = useState(false);
  const forecastPhases = useMemo(() => [...workPhases].filter((p) => p.active).sort((a, b) => a.order - b.order), [workPhases]);
  // Sugestões para o tipo de serviço (texto livre): os já usados + os nomes antigos.
  const serviceTypeSuggestions = useMemo(
    () => [...new Set([...projects.map((p) => serviceTypeLabel(t, p.serviceType)), ...enumOptions(t, 'serviceType').map((o) => o.label)].filter(Boolean))].sort(),
    [projects, t],
  );
  const client = findClientByName(draft.customer, clients);

  const set = <K extends keyof ProjectDraft>(k: K, v: ProjectDraft[K]) => {
    const next = { ...draft, [k]: v };
    const fillAddress = (name: string) => {
      if (draft.address.trim()) return;
      const a = addressOf(name);
      if (a) Object.assign(next, a);
    };
    if (k === 'customer') fillAddress(String(v));
    if (k === 'spindleRef') {
      const sp = findSpindleByRef(String(v ?? ''), spindles);
      if (sp && !draft.customer.trim()) {
        next.customer = sp.customer;
        fillAddress(sp.customer);
      }
    }
    setDraft(next);
    if (errors[k as keyof typeof errors]) setErrors({ ...errors, [k]: undefined });
  };

  const linkedSpindle = findSpindleByRef(draft.spindleRef, spindles);

  const activeEmployees = employees.filter((e) => e.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
  const empOptions = [{ value: '', label: t('calendar.project.selectEmployee') }, ...activeEmployees.map((e) => ({ value: e.id, label: e.name }))];

  const placementMsg = (err: ReturnType<typeof checkPlacement>) =>
    err === 'absence'
      ? t('calendar.validation.blockedAbsence')
      : err === 'inactive'
        ? t('calendar.validation.employeeInactive')
        : err === 'order'
          ? t('calendar.validation.dateOrder')
          : err === 'projectTaken'
            ? t('calendar.validation.projectTaken')
            : err === 'employeeBusy'
              ? t('calendar.validation.employeeBusy')
              : undefined;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validateProject(draft, projects, projectId);
    if (on('customers') && !errs.customer && !findClientByName(draft.customer, clients)) errs.customer = 'clients.validation.notRegistered';
    setErrors(errs);
    if (Object.keys(errs).length) {
      setTab('details');
      return;
    }
    if (project) {
      scheduleService.updateProject(project.id, draft);
      toast.success(t('calendar.toast.updated'));
      onClose();
      return;
    }
    // Criação: primeira alocação opcional, mas se informada deve ser válida.
    let firstAssignment;
    if (first.employeeId) {
      const s = snapForward(first.startDate);
      const en = snapBackward(first.endDate);
      const err = checkPlacement(employees.find((x) => x.id === first.employeeId), s, en, absences, undefined, { projectId: '__new__', assignments });
      if (err) {
        setFirstError(placementMsg(err));
        return;
      }
      firstAssignment = { employeeId: first.employeeId, startDate: s, endDate: en };
    }
    const created = scheduleService.createProject(draft, firstAssignment);
    toast.success(t('calendar.toast.created'));
    // Mantém o drawer aberto para cadastrar materiais/equipe.
    setProjectId(created.id);
    setTab(on('purchasing') ? 'materials' : 'team');
  };

  const remove = () => {
    if (!project) return;
    scheduleService.removeProject(project.id);
    toast.success(t('calendar.toast.deleted'));
    setConfirmDelete(false);
    onClose();
  };

  const tabs: { id: ProjectTab; label: string; disabled?: boolean; count?: number }[] = [
    { id: 'details', label: t('calendar.project.tabs.details') },
    { id: 'team', label: t('calendar.project.tabs.team'), disabled: !project, count: projAssignments.length },
    ...(on('purchasing') ? [{ id: 'materials' as const, label: t('calendar.project.tabs.materials'), disabled: !project, count: project?.materials.length }] : []),
    // Relatório do cliente (Office/Master revisam e aprovam o que o cliente vê).
    ...(canReviewPortal ? [{ id: 'report' as const, label: t('portal.tab'), disabled: !project, count: pendingReport || undefined }] : []),
    // Histórico de mudanças: só Master.
    ...(allowedTo('audit.view') ? [{ id: 'history' as const, label: t('audit.tab'), disabled: !project }] : []),
  ];

  return (
    <ProtectedGroup resetKey={`${project?.id ?? 'new'}-${open}`}>
      <Drawer
        open={open}
        onClose={onClose}
        width="lg"
        title={
          project ? (
            <span className="flex items-center gap-2">
              <span className="size-3 rounded-full" style={{ backgroundColor: draft.color }} />
              {t('calendar.project.editTitle', { number: project.projectNumber })}
              {showStage && <StatusBadge kind="jobStage" value={jobStage(project, workPhases, timeEntries)} />}
            </span>
          ) : (
            t('calendar.project.newTitle')
          )
        }
        subtitle={project ? project.customer : undefined}
        footer={
          tab === 'details' && !readOnly ? (
            <>
              {project && (
                <Button variant="ghost" icon={Trash2} className="mr-auto text-red-600" onClick={() => setConfirmDelete(true)}>
                  {t('common.delete')}
                </Button>
              )}
              {/* Um botão só para destravar todos os dados-chave (nº, cliente, spindle, PO, cotação). */}
              {project && <ProtectedUnlockButton />}
              <Button onClick={onClose}>{t('common.cancel')}</Button>
              <Button variant="primary" icon={Save} type="submit" form="project-form">
                {project ? t('calendar.project.submitSave') : t('calendar.project.submitCreate')}
              </Button>
            </>
          ) : (
            <Button onClick={onClose}>{t('common.close')}</Button>
          )
        }
      >
        {/* Abas */}
        <div className="-mt-1 mb-5 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800" role="tablist">
          {tabs.map((x) => (
            <button
              key={x.id}
              role="tab"
              aria-selected={tab === x.id}
              disabled={x.disabled}
              title={x.disabled ? t('calendar.project.saveFirst') : undefined}
              onClick={() => setTab(x.id)}
              className={cn(
                '-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                tab === x.id ? 'border-brand-500 text-slate-900 dark:text-white' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              {x.label}
              {x.count !== undefined && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] dark:bg-slate-800">{x.count}</span>}
            </button>
          ))}
        </div>

        {tab === 'details' && (
          <form id="project-form" onSubmit={submit} className="space-y-5" noValidate>
            <fieldset disabled={readOnly} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('calendar.project.number')} required error={errors.projectNumber && t(errors.projectNumber)}>
                {(id) => <ProtectedInput protect={!!project} resetKey={project?.id} fieldLabel={t('calendar.project.number')} id={id} name="projectNumber" value={draft.projectNumber} onChange={(e) => set('projectNumber', e.target.value)} className="font-mono" invalid={!!errors.projectNumber} />}
              </Field>
              <Field label={t('calendar.project.customer')} required error={errors.customer && t(errors.customer)}>
                {(id) => <ProtectedInput protect={!!project} resetKey={project?.id} fieldLabel={t('calendar.project.customer')} id={id} name="customer" value={draft.customer} onChange={(e) => set('customer', e.target.value)} list="project-customers" placeholder={t('calendar.project.customerPlaceholder')} invalid={!!errors.customer} autoFocus={!project} />}
              </Field>
            </div>
            {on('customers') && client && <DeliverTo client={client} compact />}
            <datalist id="project-customers">
              {[...new Set([...knownCustomers.keys(), ...(on('customers') ? [] : projects.map((p) => p.customer))])].filter(Boolean).sort().map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <Field label={t('calendar.project.address')}>
              {(id) => <Input id={id} name="address" autoComplete="street-address" value={draft.address} onChange={(e) => set('address', e.target.value)} placeholder={t('calendar.project.addressPlaceholder')} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('calendar.project.postcode')}>
                {(id) => <Input id={id} name="postcode" autoComplete="postal-code" className="uppercase" value={draft.postcode ?? ''} onChange={(e) => set('postcode', e.target.value)} />}
              </Field>
              <Field label={t('calendar.project.city')}>
                {(id) => <Input id={id} name="city" autoComplete="address-level2" value={draft.city ?? ''} onChange={(e) => set('city', e.target.value)} />}
              </Field>
              <Field label={t('calendar.project.country')}>
                {(id) => <Input id={id} name="country" autoComplete="country-name" value={draft.country ?? ''} onChange={(e) => set('country', e.target.value)} />}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('calendar.project.serviceType')} required error={errors.serviceType && t(errors.serviceType)}>
                {(id) => (
                  <>
                    <Input id={id} name="serviceType" list="project-service-types" value={draft.serviceType} onChange={(e) => set('serviceType', e.target.value)} placeholder={t('calendar.project.serviceTypePlaceholder')} invalid={!!errors.serviceType} />
                    <datalist id="project-service-types">
                      {serviceTypeSuggestions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>
              <Field label={t('common.status')}>
                {(id) => <Select id={id} value={draft.status} onChange={(v) => set('status', v)} options={enumOptions(t, 'projectStatus')} />}
              </Field>
            </div>
            <Field label={t('calendar.project.description')}>
              {(id) => <Textarea id={id} rows={2} value={draft.description} onChange={(e) => set('description', e.target.value)} />}
            </Field>
            <Field label={t('calendar.project.color')}>
              {() => (
                <div className="flex flex-wrap gap-2">
                  {PROJECT_COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => set('color', c)} className={cn('flex size-7 items-center justify-center rounded-md ring-offset-2 dark:ring-offset-slate-900', draft.color === c && 'ring-2 ring-slate-900 dark:ring-white')} style={{ backgroundColor: c }} aria-label={c} aria-pressed={draft.color === c}>
                      {draft.color === c && <Check className="size-4 text-white" strokeWidth={3} />}
                    </button>
                  ))}
                </div>
              )}
            </Field>
            {/* Horas previstas por fase: comparadas com as horas do ponto (a cor muda perto/acima do previsto). */}
            {on('timesheet') && (
            <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('calendar.project.forecastTitle')}</legend>
              <p className="-mt-1 text-xs text-slate-500">{t('calendar.project.forecastHint')}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {forecastPhases.map((ph, i) => (
                  <Field key={ph.id} label={`${i + 1}. ${ph.name}`}>
                    {(id) => (
                      <Input
                        id={id}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.5"
                        className="text-right tabular-nums"
                        placeholder="h"
                        value={draft.phaseForecast?.[ph.id] ?? ''}
                        onChange={(e) => {
                          const next = { ...(draft.phaseForecast ?? {}) };
                          const n = Number(e.target.value);
                          if (e.target.value === '' || !(n > 0)) delete next[ph.id];
                          else next[ph.id] = n;
                          set('phaseForecast', Object.keys(next).length ? next : undefined);
                        }}
                      />
                    )}
                  </Field>
                ))}
              </div>
              <p className="text-right text-sm text-slate-600 dark:text-slate-300">
                {t('calendar.project.forecastTotal', { h: forecastPhases.reduce((s, ph) => s + (draft.phaseForecast?.[ph.id] ?? 0), 0) })}
              </p>
            </fieldset>
            )}
            {/* Cotação, PO do cliente e spindle: módulo Financeiro. */}
            {on('financial') && (<>
            {/* Cotação DO PROJETO (cada projeto tem a sua). Salva fica travada (editar = confirmação). */}
            <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('calendar.project.quoteTitle')}</legend>
              <div className="-mt-1 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">{t('calendar.project.quoteHint')}</p>
                {project && (
                  <Button size="sm" icon={Calculator} onClick={() => setBuilding(true)}>
                    {t('quoteBuilder.open')}
                  </Button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label={t('calendar.project.quoteNumber')}>
                  {(id) => <ProtectedInput protect={!!project?.quoteRef} resetKey={project?.id} fieldLabel={t('calendar.project.quoteNumber')} id={id} name="quoteRef" className="font-mono" autoComplete="off" placeholder="QUO-…" value={draft.quoteRef ?? ''} onChange={(e) => set('quoteRef', e.target.value)} />}
                </Field>
                <Field label={t('calendar.project.quoteDate')}>
                  {(id) => <Input id={id} type="date" value={draft.quoteDate ?? ''} onChange={(e) => set('quoteDate', e.target.value || undefined)} />}
                </Field>
                <Field label={t('calendar.project.quoteValue', { currency: APP_CONFIG.currency })}>
                  {(id) => (
                    <ProtectedInput
                      protect={project?.quoteValue !== undefined}
                      resetKey={project?.id}
                      fieldLabel={t('calendar.project.quoteValue', { currency: APP_CONFIG.currency })}
                      id={id}
                      type="number"
                      min={0}
                      step="0.01"
                      className="text-right tabular-nums"
                      value={draft.quoteValue ?? ''}
                      onChange={(e) => set('quoteValue', e.target.value === '' ? undefined : Number(e.target.value))}
                    />
                  )}
                </Field>
                <Field label={t('calendar.project.quoteStatus')}>
                  {(id) => (
                    <Select
                      id={id}
                      value={draft.quoteStatus ?? ''}
                      onChange={(v) => set('quoteStatus', (v || undefined) as ProjectDraft['quoteStatus'])}
                      options={[{ value: '', label: '—' }, ...enumOptions(t, 'quoteStatus')]}
                    />
                  )}
                </Field>
              </div>
              {!!project?.quoteHistory?.length && (
                <details className="text-xs text-slate-500">
                  <summary className="cursor-pointer select-none">{t('quoteBuilder.history', { count: project.quoteHistory.length })}</summary>
                  <ol className="mt-2 space-y-1">
                    {[...project.quoteHistory].reverse().map((h, i) => (
                      <li key={i} className="flex flex-wrap gap-x-2 tabular-nums">
                        <span>{new Date(h.at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</span>
                        <span className="font-mono">{h.ref}</span>
                        {h.value !== undefined && <span>{formatCurrency(h.value)}</span>}
                        {h.status && <span>{enumLabel(t, 'quoteStatus', h.status)}</span>}
                        {h.note === 'built' && <span className="text-slate-400">({t('quoteBuilder.builtTag')})</span>}
                        <span className="text-slate-400">{users.find((u) => u.id === h.by)?.name ?? ''}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </fieldset>
            {draft.quoteStatus === 'approved' && !draft.customerPoRef?.trim() && (
              <p role="status" className="flex items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200">
                <AlertTriangle className="size-4 shrink-0" /> {t('calendar.project.poNeeded')}
              </p>
            )}
            {/* PO do cliente: UMA por projeto. Número, data e valor travados — editar exige confirmação. */}
            <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <legend className="px-1 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('calendar.project.customerPoTitle')}</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t('calendar.project.customerPoNumber')}>
                  {(id) => <ProtectedInput protect={!!project?.customerPoRef} resetKey={project?.id} fieldLabel={t('calendar.project.customerPoNumber')} id={id} name="customerPoRef" className="font-mono" autoComplete="off" value={draft.customerPoRef ?? ''} onChange={(e) => set('customerPoRef', e.target.value)} />}
                </Field>
                <Field label={t('calendar.project.customerPoDate')}>
                  {(id) => <ProtectedInput protect={!!project?.customerPoDate} resetKey={project?.id} fieldLabel={t('calendar.project.customerPoDate')} id={id} type="date" value={draft.customerPoDate ?? ''} onChange={(e) => set('customerPoDate', e.target.value || undefined)} />}
                </Field>
                <Field label={t('calendar.project.customerPoValue', { currency: APP_CONFIG.currency })}>
                  {(id) => (
                    <ProtectedInput
                      protect={project?.customerPoValue !== undefined}
                      resetKey={project?.id}
                      fieldLabel={t('calendar.project.customerPoValue', { currency: APP_CONFIG.currency })}
                      id={id}
                      type="number"
                      min={0}
                      step="0.01"
                      className="text-right tabular-nums"
                      value={draft.customerPoValue ?? ''}
                      onChange={(e) => set('customerPoValue', e.target.value === '' ? undefined : Number(e.target.value))}
                    />
                  )}
                </Field>
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('calendar.project.linkSpindle')}>
                {(id) => (
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1"><ProtectedInput protect={!!project && !!(project.spindleRef?.trim() || project.spindleId)} resetKey={project?.id} fieldLabel={t('calendar.project.linkSpindle')} id={id} name="spindleRef" value={draft.spindleRef ?? ''} onChange={(e) => set('spindleRef', e.target.value)} list="project-spindle-refs" autoComplete="off" /></div>
                    {linkedSpindle && <Button icon={ExternalLink} onClick={() => navigate('/financial', { open: linkedSpindle.id })} aria-label="Spindle" />}
                  </div>
                )}
              </Field>
              <datalist id="project-spindle-refs">
                {spindles.map((s) => (
                  <option key={s.id} value={s.serialNumber}>{`${s.manufacturer} ${s.model} — ${s.customer}`}</option>
                ))}
              </datalist>
            </div>
            </>)}

            {!project && (
              <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <legend className="px-1 text-sm font-semibold">{t('calendar.project.firstAssignment')}</legend>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label={t('calendar.project.employee')}>
                    {(id) => <Select id={id} name="firstEmployee" value={first.employeeId} onChange={(v) => setFirst({ ...first, employeeId: v })} options={empOptions} />}
                  </Field>
                  <Field label={t('calendar.project.startDate')}>
                    {(id) => <Input id={id} name="firstStart" type="date" value={first.startDate} onChange={(e) => setFirst({ ...first, startDate: e.target.value })} />}
                  </Field>
                  <Field label={t('calendar.project.endDate')}>
                    {(id) => <Input id={id} name="firstEnd" type="date" value={first.endDate} onChange={(e) => setFirst({ ...first, endDate: e.target.value })} />}
                  </Field>
                </div>
                <p className="text-xs text-slate-500">{first.startDate && first.endDate && t('calendar.businessDays', { count: businessDaysBetween(snapForward(first.startDate), snapBackward(first.endDate)) })}</p>
                {firstError && (
                  <p role="alert" className="flex items-center gap-1.5 text-sm text-red-600">
                    <Lock className="size-4" /> {firstError}
                  </p>
                )}
              </fieldset>
            )}
            </fieldset>
          </form>
        )}

        {tab === 'team' && project && (
          <fieldset disabled={readOnly}>
            <TeamTab projectId={project.id} items={projAssignments} conflicts={conflicts} placementMsg={placementMsg} />
          </fieldset>
        )}

        {tab === 'materials' && project && <MaterialsTab project={project} projectStart={projectStart} />}
        {tab === 'report' && project && canReviewPortal && <CustomerReportTab project={project} />}
        {tab === 'history' && project && allowedTo('audit.view') && <ProjectHistoryTab project={project} />}
      </Drawer>

      <QuoteBuilderDrawer
        open={building}
        project={project}
        onClose={() => setBuilding(false)}
        onApplied={(p) => setDraft((d) => ({ ...d, quoteRef: p.quoteRef, quoteDate: p.quoteDate, quoteValue: p.quoteValue, quoteStatus: p.quoteStatus }))}
      />
      <ConfirmDialog
        open={confirmDelete}
        title={t('calendar.project.deleteTitle')}
        message={t('calendar.project.deleteMessage', { number: project?.projectNumber ?? '' })}
        confirmLabel={t('common.delete')}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </ProtectedGroup>
  );
}

function TeamTab({
  projectId,
  items,
  conflicts,
  placementMsg,
}: {
  projectId: string;
  items: ProjectAssignment[];
  conflicts: ReadonlyMap<string, string[]>;
  placementMsg: (err: ReturnType<typeof checkPlacement>) => string | undefined;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const employees = useCollection('employees');
  const absences = useCollection('absences');
  const allAssignments = useCollection('assignments');
  const on = useModules();
  const empById = new Map(employees.map((e) => [e.id, e]));
  const start0 = snapForward(items.at(-1)?.endDate ?? todayISO());
  const [add, setAdd] = useState({ employeeId: '', startDate: start0, endDate: addBusinessDays(start0, 2) });
  const [error, setError] = useState<string>();
  const [rowError, setRowError] = useState<Record<string, string>>({});

  const update = (a: ProjectAssignment, patch: Partial<ProjectAssignment>) => {
    const next = { ...a, ...patch };
    const s = snapForward(next.startDate);
    const e = snapBackward(next.endDate);
    const err = checkPlacement(empById.get(next.employeeId), s, e, absences, a.employeeId, { projectId, assignments: allAssignments, selfId: a.id });
    if (err) {
      setRowError({ ...rowError, [a.id]: placementMsg(err) ?? '' });
      return;
    }
    setRowError({ ...rowError, [a.id]: '' });
    scheduleService.updateAssignment(a.id, { employeeId: next.employeeId, startDate: s, endDate: e });
  };

  const addAssignment = () => {
    if (!add.employeeId) {
      setError(t('calendar.validation.employeeRequired'));
      return;
    }
    const s = snapForward(add.startDate);
    const e = snapBackward(add.endDate);
    const err = checkPlacement(empById.get(add.employeeId), s, e, absences, undefined, { projectId, assignments: allAssignments });
    if (err) {
      setError(placementMsg(err));
      return;
    }
    scheduleService.addAssignment(projectId, { employeeId: add.employeeId, startDate: s, endDate: e });
    toast.success(t('calendar.toast.assignmentAdded'));
    setError(undefined);
    setAdd({ ...add, employeeId: '' });
  };

  const active = employees.filter((e) => e.status === 'active').sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">{t('calendar.project.noAssignments')}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((a) => {
            const emp = empById.get(a.employeeId);
            const conflict = conflicts.has(a.id);
            return (
              <li key={a.id} className={cn('rounded-lg border p-3', conflict ? 'border-red-400 bg-red-50/50 dark:border-red-800 dark:bg-red-950/20' : 'border-slate-200 dark:border-slate-800')}>
                {/* 1) avatar + colaborador + excluir · 2) início | fim · 3) resumo — mesma grade no celular e no desktop */}
                <div className="flex items-center gap-3">
                  {emp && <Avatar name={emp.name} color={emp.color} size="sm" muted={emp.status === 'inactive'} />}
                  <Select
                    className="min-w-0 flex-1"
                    value={a.employeeId}
                    onChange={(v) => update(a, { employeeId: v })}
                    options={[...active, ...(emp && emp.status === 'inactive' ? [emp] : [])].map((e) => ({ value: e.id, label: e.status === 'inactive' ? `${e.name} ${t('calendar.project.inactiveSuffix')}` : e.name }))}
                    aria-label={t('calendar.project.employee')}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    className="shrink-0 text-red-600"
                    onClick={() => {
                      scheduleService.removeAssignment(a.id);
                      toast.success(t('calendar.toast.assignmentRemoved'));
                    }}
                    aria-label={t('common.delete')}
                  />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Input type="date" className="min-w-0" value={a.startDate} onChange={(e) => e.target.value && update(a, { startDate: e.target.value })} aria-label={t('calendar.project.startDate')} />
                  <Input type="date" className="min-w-0" value={a.endDate} onChange={(e) => e.target.value && update(a, { endDate: e.target.value })} aria-label={t('calendar.project.endDate')} />
                </div>
                {conflict && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <AlertTriangle className="size-3.5" /> {t('calendar.conflict')}
                  </p>
                )}
                {rowError[a.id] && (
                  <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600">
                    <Lock className="size-3.5" /> {rowError[a.id]}
                  </p>
                )}
                <p className="mt-2 text-xs text-slate-500">
                  {t('calendar.businessDays', { count: businessDaysBetween(a.startDate, a.endDate) })} · {formatDate(a.startDate)} – {formatDate(a.endDate)}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {on('timesheet') && <PlanningHint projectId={projectId} onUse={(startDate, endDate) => setAdd((a) => ({ ...a, startDate, endDate }))} />}
      <div className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <UserPlus className="size-4 text-slate-400" /> {t('calendar.project.addAssignment')}
        </p>
        <Select value={add.employeeId} onChange={(v) => setAdd({ ...add, employeeId: v })} options={[{ value: '', label: t('calendar.project.selectEmployee') }, ...active.map((e) => ({ value: e.id, label: e.name }))]} aria-label={t('calendar.project.employee')} />
        <div className="grid grid-cols-2 gap-3">
          <Input type="date" className="min-w-0" value={add.startDate} onChange={(e) => setAdd({ ...add, startDate: e.target.value })} aria-label={t('calendar.project.startDate')} />
          <Input type="date" className="min-w-0" value={add.endDate} onChange={(e) => setAdd({ ...add, endDate: e.target.value })} aria-label={t('calendar.project.endDate')} />
        </div>
        <div className="flex justify-end">
          <Button variant="primary" icon={Plus} onClick={addAssignment} className="w-full sm:w-auto">
            {t('calendar.project.addAssignment')}
          </Button>
        </div>
        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-sm text-red-600">
            <Lock className="size-4" /> {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** Etapa 4: quantos dias o serviço precisa (horas previstas ÷ horas/dia) e quando pode começar (chegada das peças). */
function PlanningHint({ projectId, onUse }: { projectId: string; onUse: (start: string, end: string) => void }) {
  const { t } = useI18n();
  const settings = useWorkshopSettings();
  const project = useCollection('projects').find((p) => p.id === projectId);
  const phases = useCollection('workPhases');
  const entries = useCollection('timeEntries');
  const pos = useCollection('purchaseOrders');
  const assignments = useCollection('assignments');
  if (!project) return null;
  const poById = new Map(pos.map((p) => [p.id, p]));
  const { hours, scope } = remainingForecastHours(project, phases, entries);
  const parts = partsEta(project, poById);
  const start = scope === 'production' ? earliestStart(project, poById) : snapForward(todayISO());
  const days = suggestedDays(hours, settings.hoursPerDay);
  const end = addBusinessDays(start, days - 1);
  const early = scope === 'production' && parts.eta ? assignments.filter((a) => a.projectId === projectId && a.endDate >= todayISO() && a.startDate < parts.eta!) : [];
  return (
    <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/20">
      <p className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-200">
        <Lightbulb className="size-4" /> {t('planning.title')}
      </p>
      {hours > 0 ? (
        <p>{t(scope === 'production' ? 'planning.hoursProduction' : 'planning.hoursAssessment', { h: hours, days, perDay: settings.hoursPerDay })}</p>
      ) : (
        <p className="text-slate-500">{t('planning.noForecast')}</p>
      )}
      {scope === 'production' && (
        <p>
          {parts.eta ? t('planning.eta', { date: formatDate(parts.eta) }) : t('planning.noEta')}
          {parts.unordered > 0 && <span className="text-amber-700 dark:text-amber-400"> · {t('planning.unordered', { count: parts.unordered })}</span>}
        </p>
      )}
      {early.length > 0 && (
        <p className="flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
          <AlertTriangle className="size-4 shrink-0" /> {t('planning.startsBeforeParts', { date: formatDate(parts.eta!) })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-600 dark:text-slate-300">{t('planning.suggestion', { start: formatDate(start), end: formatDate(end), days })}</span>
        <Button size="sm" onClick={() => onUse(start, end)}>
          {t('planning.use')}
        </Button>
      </div>
    </div>
  );
}
