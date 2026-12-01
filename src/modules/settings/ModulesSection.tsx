import { Power } from 'lucide-react';
import { MODULES, setModule, useModules } from '@/app/modules';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';

/** Liga/desliga módulos opcionais (só Master). Desligar não apaga dados. */
export function ModulesSection() {
  const { t } = useI18n();
  const toast = useToast();
  const on = useModules();
  return (
    <section className="card p-5 lg:col-span-2" id="modules" data-testid="modules-section">
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
        <Power className="size-4" /> {t('modules.title')}
      </h2>
      <p className="text-sm text-slate-500">{t('modules.hint')}</p>
      <p className="mt-1 mb-4 text-xs text-slate-500">{t('modules.core')}</p>
      <ul className="grid gap-2 md:grid-cols-2">
        {MODULES.map((m) => {
          const enabled = on(m.id);
          const Icon = m.icon;
          const name = t(m.labelKey);
          return (
            <li key={m.id} className={cn('flex items-center gap-3 rounded-lg border p-3', enabled ? 'border-green-300 bg-green-50/50 dark:border-green-900 dark:bg-green-950/20' : 'border-slate-200 dark:border-slate-800')}>
              <Icon className={cn('size-5 shrink-0', enabled ? 'text-green-600' : 'text-slate-400')} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{name}</p>
                <p className="text-xs text-slate-500">{t(m.hintKey)}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={name}
                onClick={() => {
                  setModule(m.id, !enabled);
                  toast.success(t(enabled ? 'modules.toastOff' : 'modules.toastOn', { name }));
                }}
                className="flex shrink-0 items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                <span className="w-14 text-right">{enabled ? t('modules.on') : t('modules.off')}</span>
                <span className={cn('relative h-6 w-11 rounded-full transition-colors', enabled ? 'bg-green-600' : 'bg-slate-300 dark:bg-slate-600')}>
                  <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', enabled ? 'left-[22px]' : 'left-0.5')} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
