import { useEffect, useState, type FormEvent } from 'react';
import { PackageOpen } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { PhotoPicker } from '@/components/ui/PhotoPicker';
import { useToast } from '@/components/ui/Toast';
import { useCollection } from '@/data/hooks';
import { intakeService, validateIntake, type IntakeDraft, type IntakeErrors } from '@/domain/intake';
import { useI18n } from '@/i18n';
import type { TranslationKey } from '@/i18n/types';
import { todayISO } from '@/lib/dates';
import { DeliverTo } from '@/modules/customers/CustomersPage';
import { findClientByName } from '@/domain/clients';

const blank = (): IntakeDraft => ({ customer: '', serialNumber: '', manufacturer: '', model: '', receivedDate: todayISO(), serviceType: 'Repair', condition: '', customerRef: '', photos: [] });

/**
 * "Receive unit": o spindle/motor chegou. Um formulário cadastra a unidade e abre o projeto (etapa Recebido);
 * depois a ficha abre na aba Equipe para agendar a desmontagem (avaliação).
 */
export function ReceiveUnitDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (projectId: string) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const clients = useCollection('clients');
  const spindles = useCollection('spindles');
  const [d, setD] = useState<IntakeDraft>(blank);
  const [errors, setErrors] = useState<IntakeErrors>({});
  useEffect(() => {
    if (open) {
      setD(blank());
      setErrors({});
    }
  }, [open]);

  const set = <K extends keyof IntakeDraft>(k: K, v: IntakeDraft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const err = (k: keyof IntakeDraft) => (errors[k] ? t(errors[k] as TranslationKey) : undefined);
  const client = findClientByName(d.customer, clients);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = validateIntake(d);
    setErrors(v);
    if (Object.keys(v).length) return;
    const { project } = intakeService.receiveUnit(d);
    toast.success(t('intake.done', { number: project.projectNumber }));
    onCreated(project.id);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="lg"
      title={
        <span className="flex items-center gap-2">
          <PackageOpen className="size-5" /> {t('intake.title')}
        </span>
      }
      subtitle={t('intake.subtitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={PackageOpen} type="submit" form="intake-form">
            {t('intake.submit')}
          </Button>
        </>
      }
    >
      <form id="intake-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('calendar.project.customer')} required error={err('customer')}>
          {(id) => <Input id={id} name="intakeCustomer" list="intake-customers" value={d.customer} onChange={(e) => set('customer', e.target.value)} invalid={!!errors.customer} autoFocus />}
        </Field>
        <datalist id="intake-customers">
          {clients.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
        {client && <DeliverTo client={client} compact />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('financial.spindleForm.serialNumber')} required error={err('serialNumber')}>
            {(id) => <Input id={id} name="intakeSerial" className="font-mono" autoComplete="off" value={d.serialNumber} onChange={(e) => set('serialNumber', e.target.value)} invalid={!!errors.serialNumber} />}
          </Field>
          <Field label={t('financial.spindleForm.receivedDate')} required error={err('receivedDate')}>
            {(id) => <Input id={id} type="date" value={d.receivedDate} onChange={(e) => set('receivedDate', e.target.value)} invalid={!!errors.receivedDate} />}
          </Field>
          <Field label={t('financial.spindleForm.manufacturer')}>
            {(id) => <Input id={id} name="intakeMake" list="intake-makes" value={d.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} />}
          </Field>
          <Field label={t('financial.spindleForm.model')} required error={err('model')}>
            {(id) => <Input id={id} name="intakeModel" value={d.model} onChange={(e) => set('model', e.target.value)} invalid={!!errors.model} />}
          </Field>
        </div>
        <datalist id="intake-makes">
          {[...new Set(spindles.map((s) => s.manufacturer).filter(Boolean))].sort().map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('calendar.project.serviceType')} required error={err('serviceType')}>
            {(id) => <Input id={id} name="intakeService" value={d.serviceType} onChange={(e) => set('serviceType', e.target.value)} invalid={!!errors.serviceType} />}
          </Field>
          <Field label={t('intake.customerRef')}>
            {(id) => <Input id={id} name="intakeRef" value={d.customerRef} onChange={(e) => set('customerRef', e.target.value)} />}
          </Field>
        </div>
        <Field label={t('intake.condition')} hint={t('intake.conditionHint')}>
          {(id) => <Textarea id={id} rows={3} value={d.condition} onChange={(e) => set('condition', e.target.value)} />}
        </Field>
        <Field label={t('intake.photos')} hint={t('intake.photosHint')}>
          {() => <PhotoPicker value={d.photos} onChange={(v) => set('photos', v)} max={6} />}
        </Field>
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">{t('intake.next')}</p>
      </form>
    </Drawer>
  );
}
