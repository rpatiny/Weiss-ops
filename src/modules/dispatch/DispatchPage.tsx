import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, PackageCheck, Pencil, Truck, Undo2 } from 'lucide-react';
import { useCan } from '@/app/session';
import { navigate } from '@/app/router';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, PageHeader, StatCard } from '@/components/ui/misc';
import { useToast } from '@/components/ui/Toast';
import { useCollection } from '@/data/hooks';
import { CARRIERS, dispatchService, trackingLink, validateDispatch, type DispatchDraft, type DispatchErrors } from '@/domain/dispatch';
import { jobStage } from '@/domain/timeTracking';
import { useI18n } from '@/i18n';
import type { TranslationKey } from '@/i18n/types';
import { cn } from '@/lib/cn';
import { addDays, todayISO } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { usePersistentState } from '@/lib/usePersistentState';
import { DeliverTo } from '@/modules/customers/CustomersPage';
import type { JobStage, Project } from '@/types/models';

type Tab = 'ready' | 'transit' | 'delivered';
const TABS: Tab[] = ['ready', 'transit', 'delivered'];
const isTab = (v: unknown): v is Tab => TABS.includes(v as Tab);

/** Serviços prontos para despacho, em trânsito e entregues (Logística). */
export function useDispatchLists() {
  const projects = useCollection('projects');
  const phases = useCollection('workPhases');
  const entries = useCollection('timeEntries');
  return useMemo(() => {
    const since = addDays(todayISO(), -30);
    const withStage = projects.map((p) => ({ p, stage: jobStage(p, phases, entries) as JobStage }));
    const doneAt = (id: string) =>
      entries
        .filter((e) => e.projectId === id && e.completesPhase && e.end)
        .map((e) => e.end!)
        .sort()
        .at(-1);
    return {
      ready: withStage.filter((x) => x.stage === 'workshop_done' && !x.p.archived).map((x) => ({ ...x, doneAt: doneAt(x.p.id) })),
      transit: withStage.filter((x) => x.stage === 'dispatched').map((x) => ({ ...x, doneAt: doneAt(x.p.id) })),
      delivered: withStage
        .filter((x) => x.stage === 'delivered' && (x.p.dispatch?.deliveredDate ?? '') >= since)
        .sort((a, b) => (b.p.dispatch?.deliveredDate ?? '').localeCompare(a.p.dispatch?.deliveredDate ?? ''))
        .map((x) => ({ ...x, doneAt: doneAt(x.p.id) })),
    };
  }, [projects, phases, entries]);
}

export function DispatchPage() {
  const { t } = useI18n();
  const canEdit = useCan()('dispatch.manage');
  const lists = useDispatchLists();
  const [tab, setTab] = usePersistentState<Tab>('dispatch.tab', 'ready', isTab);
  const [editing, setEditing] = useState<Project | null>(null);
  const [delivering, setDelivering] = useState<Project | null>(null);
  const items = lists[tab];

  return (
    <>
      <PageHeader icon={Truck} title={t('dispatch.title')} description={t('dispatch.description')} />
      <div className="mb-6 grid grid-cols-3 gap-2 sm:gap-3">
        <StatCard icon={PackageCheck} tone={lists.ready.length ? 'warning' : 'default'} label={t('dispatch.tabs.ready')} value={lists.ready.length} hint={t('dispatch.kpis.readyHint')} onClick={() => setTab('ready')} />
        <StatCard icon={Truck} tone="info" label={t('dispatch.tabs.transit')} value={lists.transit.length} hint={t('dispatch.kpis.transitHint')} onClick={() => setTab('transit')} />
        <StatCard icon={CheckCircle2} tone="success" label={t('dispatch.tabs.delivered')} value={lists.delivered.length} hint={t('dispatch.kpis.deliveredHint')} onClick={() => setTab('delivered')} />
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800" role="tablist" data-tour="dispatch-tabs">
        {TABS.map((x) => (
          <button
            key={x}
            role="tab"
            aria-selected={tab === x}
            onClick={() => setTab(x)}
            className={cn('-mb-px border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap', tab === x ? 'border-brand-500 text-slate-900 dark:text-white' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}
          >
            {t(`dispatch.tabs.${x}`)} <span className="ml-1 rounded-full bg-slate-100 px-1.5 text-[11px] dark:bg-slate-800">{lists[x].length}</span>
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Truck} title={t(`dispatch.empty.${tab}`)} />
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {items.map(({ p, doneAt }) => (
            <DispatchCard key={p.id} p={p} doneAt={doneAt} canEdit={canEdit} onEdit={() => setEditing(p)} onDeliver={() => setDelivering(p)} />
          ))}
        </ul>
      )}

      <DispatchDrawer project={editing} onClose={() => setEditing(null)} />
      <DeliveredModal project={delivering} onClose={() => setDelivering(null)} />
    </>
  );
}

function DispatchCard({ p, doneAt, canEdit, onEdit, onDeliver }: { p: Project; doneAt?: string; canEdit: boolean; onEdit: () => void; onDeliver: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const phases = useCollection('workPhases');
  const entries = useCollection('timeEntries');
  const client = useCollection('clients').find((c) => c.id === p.clientId);
  const spindle = useCollection('spindles').find((s) => s.id === p.spindleId);
  const d = p.dispatch;
  const link = trackingLink(d);
  return (
    <li className="card flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <button type="button" onClick={() => navigate('/calendar', { open: p.id })} className="font-mono text-xs font-semibold text-slate-500 hover:underline">
            {p.projectNumber}
          </button>
          <p className="truncate text-lg font-semibold text-slate-900 dark:text-white">{p.customer}</p>
          <p className="truncate text-sm text-slate-500">{spindle ? `${spindle.manufacturer} ${spindle.model} · S/N ${spindle.serialNumber}` : p.description}</p>
        </div>
        <StatusBadge kind="jobStage" value={jobStage(p, phases, entries)} />
      </div>
      {client && <DeliverTo client={client} compact />}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        <Info label={t('dispatch.fields.customerPo')} value={p.customerPoRef || '—'} mono />
        <Info label={t('dispatch.fields.workshopDone')} value={doneAt ? formatDate(doneAt.slice(0, 10)) : '—'} />
        {d && <Info label={t('dispatch.fields.deliveryNote')} value={d.deliveryNote} mono />}
        {d && <Info label={t('dispatch.fields.carrier')} value={d.carrier} />}
        {d && <Info label={t('dispatch.fields.dispatchDate')} value={formatDate(d.dispatchDate)} />}
        {d?.trackingNumber && <Info label={t('dispatch.fields.trackingNumber')} value={d.trackingNumber} mono />}
        {d?.packedBy && <Info label={t('dispatch.fields.packedBy')} value={d.packedBy} />}
        {d?.deliveredDate && <Info label={t('dispatch.fields.deliveredDate')} value={formatDate(d.deliveredDate)} />}
        {d?.receivedBy && <Info label={t('dispatch.fields.receivedBy')} value={d.receivedBy} />}
      </dl>
      {d?.notes && <p className="rounded-lg bg-slate-50 p-2 text-sm text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">{d.notes}</p>}
      <div className="mt-auto flex flex-wrap gap-2">
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer">
            <Button icon={ExternalLink} tabIndex={-1}>
              {t('dispatch.track')}
            </Button>
          </a>
        )}
        {canEdit && !d && (
          <Button variant="primary" icon={Truck} onClick={onEdit}>
            {t('dispatch.record')}
          </Button>
        )}
        {canEdit && d && !d.deliveredDate && (
          <>
            <Button variant="primary" icon={CheckCircle2} onClick={onDeliver}>
              {t('dispatch.markDelivered')}
            </Button>
            <Button variant="ghost" icon={Pencil} onClick={onEdit}>
              {t('dispatch.edit')}
            </Button>
          </>
        )}
        {canEdit && d?.deliveredDate && (
          <Button
            variant="ghost"
            icon={Undo2}
            onClick={() => {
              dispatchService.undoDelivered(p.id);
              toast.success(t('dispatch.undone'));
            }}
          >
            {t('dispatch.undoDelivered')}
          </Button>
        )}
      </div>
    </li>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={cn('truncate font-medium text-slate-800 dark:text-slate-100', mono && 'font-mono text-[13px]')}>{value}</dd>
    </div>
  );
}

const blank = (): DispatchDraft => ({ deliveryNote: '', carrier: '', trackingNumber: '', trackingUrl: '', dispatchDate: todayISO(), packedBy: '', notes: '' });

function DispatchDrawer({ project, onClose }: { project: Project | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [d, setD] = useState<DispatchDraft>(blank);
  const [errors, setErrors] = useState<DispatchErrors>({});
  useEffect(() => {
    if (!project) return;
    const x = project.dispatch;
    setD(x ? { deliveryNote: x.deliveryNote, carrier: x.carrier, trackingNumber: x.trackingNumber ?? '', trackingUrl: x.trackingUrl ?? '', dispatchDate: x.dispatchDate, packedBy: x.packedBy ?? '', notes: x.notes ?? '' } : blank());
    setErrors({});
  }, [project]);
  const set = <K extends keyof DispatchDraft>(k: K, v: DispatchDraft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const err = (k: keyof DispatchDraft) => (errors[k] ? t(errors[k] as TranslationKey) : undefined);
  const auto = trackingLink({ carrier: d.carrier, trackingNumber: d.trackingNumber });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    const v = validateDispatch(d);
    setErrors(v);
    if (Object.keys(v).length) return;
    dispatchService.record(project.id, d);
    toast.success(t('dispatch.saved', { number: project.projectNumber }));
    onClose();
  };
  return (
    <Drawer
      open={!!project}
      onClose={onClose}
      width="lg"
      title={t('dispatch.formTitle', { number: project?.projectNumber ?? '' })}
      subtitle={project?.customer}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={Truck} type="submit" form="dispatch-form">
            {t('dispatch.save')}
          </Button>
        </>
      }
    >
      <form id="dispatch-form" onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('dispatch.fields.deliveryNote')} required error={err('deliveryNote')}>
            {(id) => <Input id={id} name="dn" className="font-mono" autoFocus value={d.deliveryNote} onChange={(e) => set('deliveryNote', e.target.value)} invalid={!!errors.deliveryNote} />}
          </Field>
          <Field label={t('dispatch.fields.dispatchDate')} required error={err('dispatchDate')}>
            {(id) => <Input id={id} type="date" value={d.dispatchDate} onChange={(e) => set('dispatchDate', e.target.value)} invalid={!!errors.dispatchDate} />}
          </Field>
          <Field label={t('dispatch.fields.carrier')} required error={err('carrier')}>
            {(id) => <Input id={id} name="carrier" list="dispatch-carriers" value={d.carrier} onChange={(e) => set('carrier', e.target.value)} invalid={!!errors.carrier} />}
          </Field>
          <Field label={t('dispatch.fields.trackingNumber')}>
            {(id) => <Input id={id} name="tracking" className="font-mono" value={d.trackingNumber ?? ''} onChange={(e) => set('trackingNumber', e.target.value)} />}
          </Field>
        </div>
        <datalist id="dispatch-carriers">
          {Object.keys(CARRIERS).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label={t('dispatch.fields.trackingUrl')} hint={auto && !d.trackingUrl ? t('dispatch.autoLink', { url: auto }) : t('dispatch.urlHint')} error={err('trackingUrl')}>
          {(id) => <Input id={id} name="trackingUrl" type="url" placeholder="https://…" value={d.trackingUrl ?? ''} onChange={(e) => set('trackingUrl', e.target.value)} invalid={!!errors.trackingUrl} />}
        </Field>
        <Field label={t('dispatch.fields.packedBy')}>
          {(id) => <Input id={id} name="packedBy" value={d.packedBy ?? ''} onChange={(e) => set('packedBy', e.target.value)} />}
        </Field>
        <Field label={t('dispatch.fields.notes')}>
          {(id) => <Textarea id={id} rows={3} value={d.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />}
        </Field>
        {project && <Badge tone="slate">{t('dispatch.noHours')}</Badge>}
      </form>
    </Drawer>
  );
}

function DeliveredModal({ project, onClose }: { project: Project | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [who, setWho] = useState('');
  useEffect(() => {
    setDate(todayISO());
    setWho('');
  }, [project]);
  return (
    <Modal
      open={!!project}
      onClose={onClose}
      title={t('dispatch.deliveredTitle', { number: project?.projectNumber ?? '' })}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            icon={CheckCircle2}
            onClick={() => {
              if (!project) return;
              dispatchService.markDelivered(project.id, date, who);
              toast.success(t('dispatch.delivered', { number: project.projectNumber }));
              onClose();
            }}
          >
            {t('dispatch.markDelivered')}
          </Button>
        </>
      }
    >
      <p className="mb-3">{t('dispatch.deliveredHint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-500">
          {t('dispatch.fields.deliveredDate')}
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="text-xs text-slate-500">
          {t('dispatch.fields.receivedBy')}
          <Input value={who} onChange={(e) => setWho(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}
