import { CalendarRange, PowerOff } from 'lucide-react';
import { navigate } from '@/app/router';
import { Button } from '@/components/ui/Button';
import { useI18n } from '@/i18n';
import { BrandLogo } from './BrandLogo';

/** Tela de um módulo desligado pelo Master (Settings → Modules). Os dados continuam guardados. */
export function ModuleOff({ standalone }: { standalone?: boolean }) {
  const { t } = useI18n();
  const body = (
    <div className="card mx-auto mt-10 max-w-md p-8 text-center">
      <PowerOff className="mx-auto mb-3 size-10 text-slate-400" />
      <h1 className="text-lg font-semibold text-slate-900 dark:text-white">{t('modules.offTitle')}</h1>
      <p className="mt-2 text-sm text-slate-500">{standalone ? t('modules.offPublic') : t('modules.offHint')}</p>
      {!standalone && (
        <Button variant="primary" icon={CalendarRange} className="mt-5" onClick={() => navigate('/calendar')}>
          {t('app.nav.calendar')}
        </Button>
      )}
    </div>
  );
  if (!standalone) return body;
  return (
    <div className="min-h-dvh bg-slate-50 px-4 py-10">
      <div className="mx-auto mb-6 w-40">
        <BrandLogo onDark={false} />
      </div>
      {body}
    </div>
  );
}
