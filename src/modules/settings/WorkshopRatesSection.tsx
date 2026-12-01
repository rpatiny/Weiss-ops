import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { saveSettings } from '@/data/db';
import { useWorkshopSettings } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { APP_CONFIG } from '@/lib/config';

/** Taxas da oficina: usadas pelo montador de cotação (mão de obra, margem) e pela sugestão de duração na agenda (horas/dia). */
export function WorkshopRatesSection() {
  const { t } = useI18n();
  const toast = useToast();
  const s = useWorkshopSettings();
  const [d, setD] = useState({ labourRate: String(s.labourRate), marginPct: String(s.marginPct), hoursPerDay: String(s.hoursPerDay) });
  useEffect(() => setD({ labourRate: String(s.labourRate), marginPct: String(s.marginPct), hoursPerDay: String(s.hoursPerDay) }), [s]);
  const num = (v: string) => Number(v.replace(',', '.'));
  const valid = num(d.labourRate) >= 0 && num(d.marginPct) >= 0 && num(d.hoursPerDay) > 0 && num(d.hoursPerDay) <= 24;
  return (
    <section className="card p-5">
      <h2 className="mb-1 font-semibold text-slate-900 dark:text-white">{t('settings.rates.title')}</h2>
      <p className="mb-4 text-sm text-slate-500">{t('settings.rates.hint')}</p>
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          saveSettings({ labourRate: num(d.labourRate), marginPct: num(d.marginPct), hoursPerDay: num(d.hoursPerDay) });
          toast.success(t('settings.rates.saved'));
        }}
      >
        <Field label={t('settings.rates.labourRate', { currency: APP_CONFIG.currency })}>
          {(id) => <Input id={id} name="labourRate" type="number" min={0} step="0.5" className="text-right tabular-nums" value={d.labourRate} onChange={(e) => setD({ ...d, labourRate: e.target.value })} />}
        </Field>
        <Field label={t('settings.rates.margin')}>
          {(id) => <Input id={id} name="marginPct" type="number" min={0} step="1" className="text-right tabular-nums" value={d.marginPct} onChange={(e) => setD({ ...d, marginPct: e.target.value })} />}
        </Field>
        <Field label={t('settings.rates.hoursPerDay')}>
          {(id) => <Input id={id} name="hoursPerDay" type="number" min={1} max={24} step="0.5" className="text-right tabular-nums" value={d.hoursPerDay} onChange={(e) => setD({ ...d, hoursPerDay: e.target.value })} />}
        </Field>
        <div className="sm:col-span-3 flex justify-end">
          <Button type="submit" variant="primary" icon={Save} disabled={!valid}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </section>
  );
}
