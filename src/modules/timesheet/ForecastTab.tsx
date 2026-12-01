import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/misc';
import { useCollection } from '@/data/hooks';
import { forecastVsActual, phaseAccuracy } from '@/domain/planning';
import { jobStage } from '@/domain/timeTracking';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';

type Filter = 'all' | 'complete' | 'open';

/** Cor da variação: até ±10% ok; até +25% atenção; acima disso vermelho (abaixo do previsto = verde). */
const tone = (v: number | undefined) => (v === undefined ? 'text-slate-500' : v > 25 ? 'text-red-600 dark:text-red-400' : v > 10 ? 'text-amber-600 dark:text-amber-400' : 'text-green-700 dark:text-green-400');
const pct = (v: number | undefined) => (v === undefined ? '—' : `${v > 0 ? '+' : ''}${Math.round(v)}%`);

/**
 * Previsto × real (etapa 4): por serviço e, nos concluídos, a média por fase — mostra onde as cotações costumam errar.
 * Inclui serviços arquivados (histórico).
 */
export function ForecastTab() {
  const { t } = useI18n();
  const projects = useCollection('projects');
  const phases = useCollection('workPhases');
  const entries = useCollection('timeEntries');
  const [filter, setFilter] = useState<Filter>('all');
  const items = useMemo(
    () => projects.filter((p) => p.status !== 'canceled').map((p) => forecastVsActual(p, phases, entries)).filter((x) => x.forecastH > 0),
    [projects, phases, entries],
  );
  const accuracy = useMemo(() => phaseAccuracy(items), [items]);
  const rows = items
    .filter((x) => filter === 'all' || (filter === 'complete' ? x.complete : !x.complete))
    .sort((a, b) => Number(b.complete) - Number(a.complete) || (b.variancePct ?? 0) - (a.variancePct ?? 0));

  if (!items.length) return <EmptyState icon={BarChart3} title={t('planning.fva.empty')} />;
  return (
    <div className="space-y-6">
      {accuracy.length > 0 && (
        <section className="card p-4">
          <h3 className="font-semibold">{t('planning.fva.byPhase')}</h3>
          <p className="mb-3 text-sm text-slate-500">{t('planning.fva.byPhaseHint')}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 uppercase">
                  <th className="py-1.5 pr-2">{t('timesheet.rep.phase')}</th>
                  <th className="py-1.5 pr-2 text-right">{t('planning.fva.jobs')}</th>
                  <th className="py-1.5 pr-2 text-right">{t('planning.fva.forecast')}</th>
                  <th className="py-1.5 pr-2 text-right">{t('planning.fva.actual')}</th>
                  <th className="py-1.5 text-right">{t('planning.fva.variance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {accuracy.map((a) => (
                  <tr key={a.phase}>
                    <td className="py-1.5 pr-2 font-medium">{a.phase}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{a.jobs}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{a.forecastH.toFixed(1)} h</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{a.actualH.toFixed(1)} h</td>
                    <td className={cn('py-1.5 text-right font-semibold tabular-nums', tone(a.variancePct))}>{pct(a.variancePct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
          <h3 className="mr-auto font-semibold">{t('planning.fva.byJob')}</h3>
          {(['all', 'complete', 'open'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cn('rounded-full border px-3 py-1 text-xs font-medium', filter === f ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400')}
            >
              {t(`planning.fva.filters.${f}`)}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/50">
              <tr>
                <th className="th">{t('process.req.project')}</th>
                <th className="th">{t('projects.stages')}</th>
                <th className="th text-right">{t('planning.fva.forecast')}</th>
                <th className="th text-right">{t('planning.fva.actual')}</th>
                <th className="th text-right">{t('planning.fva.variance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((x) => (
                <tr key={x.project.id} title={x.rows.map((r) => `${r.phase}: ${r.actualH} / ${r.forecastH} h`).join('\n')}>
                  <td className="td">
                    <span className="font-mono text-xs text-slate-500">{x.project.projectNumber}</span>
                    <span className="block font-medium">{x.project.customer}</span>
                  </td>
                  <td className="td">
                    <StatusBadge kind="jobStage" value={jobStage(x.project, phases, entries)} />
                  </td>
                  <td className="td text-right tabular-nums">{x.forecastH.toFixed(1)} h</td>
                  <td className="td text-right tabular-nums">{x.actualH.toFixed(1)} h</td>
                  <td className={cn('td text-right font-semibold tabular-nums', tone(x.variancePct))}>{x.complete ? pct(x.variancePct) : <span className="font-normal text-slate-500">{Math.round((x.actualH / x.forecastH) * 100)}% {t('planning.fva.used')}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
