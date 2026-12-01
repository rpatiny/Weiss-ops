import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, Check, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { useCollection, useWorkshopSettings } from '@/data/hooks';
import { deliveryAddressOf, formatAddress } from '@/domain/clients';
import { buildQuote, nextQuoteNumber, quoteService, type QuoteBuild } from '@/domain/quotes';
import { useI18n } from '@/i18n';
import type { TranslationKey } from '@/i18n/types';
import { APP_CONFIG } from '@/lib/config';
import { addDays, todayISO } from '@/lib/dates';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Project } from '@/types/models';

/**
 * Montador de cotação: peças do projeto (custo de referência + margem) + horas previstas por fase × taxa.
 * "Use as quote" grava o valor; "Print quote" abre o documento para imprimir / salvar em PDF.
 */
export function QuoteBuilderDrawer({ project, open, onClose, onApplied }: { project?: Project; open: boolean; onClose: () => void; onApplied: (p: Project) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const settings = useWorkshopSettings();
  const catalog = useCollection('materials');
  const purchaseOrders = useCollection('purchaseOrders');
  const phases = useCollection('workPhases');
  const projects = useCollection('projects');
  const clients = useCollection('clients');
  const spindles = useCollection('spindles');
  const [rate, setRate] = useState(String(settings.labourRate));
  const [margin, setMargin] = useState(String(settings.marginPct));
  useEffect(() => {
    if (open) {
      setRate(String(project?.quoteBuild?.labourRate ?? settings.labourRate));
      setMargin(String(project?.quoteBuild?.marginPct ?? settings.marginPct));
    }
  }, [open, project?.id]);

  const build = useMemo<QuoteBuild | undefined>(
    () => (project ? buildQuote(project, { catalog, purchaseOrders, phases }, Number(rate) || 0, Number(margin) || 0) : undefined),
    [project, catalog, purchaseOrders, phases, rate, margin],
  );
  if (!project || !build) return null;

  const print = () => {
    const client = clients.find((c) => c.id === project.clientId);
    const spindle = spindles.find((s) => s.id === project.spindleId);
    const ref = project.quoteRef?.trim() || nextQuoteNumber(projects);
    const date = project.quoteDate || todayISO();
    // Imprime o que está montado; o ajuste só aparece quando o valor veio do montador e depois foi mudado à mão.
    const value = project.quoteBuild && Math.abs(project.quoteBuild.total - build.total) < 0.005 && project.quoteValue !== undefined ? project.quoteValue : build.total;
    printQuote({ t, project, ref, date, build, total: value, customerAddress: client ? formatAddress(deliveryAddressOf(client), '<br>') : '', spindle: spindle ? `${spindle.manufacturer} ${spindle.model} · S/N ${spindle.serialNumber}` : project.spindleRef ?? '' });
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="xl"
      title={
        <span className="flex items-center gap-2">
          <Calculator className="size-5" /> {t('quoteBuilder.title', { number: project.projectNumber })}
        </span>
      }
      subtitle={project.customer}
      footer={
        <>
          <Button icon={Printer} onClick={print} className="mr-auto">
            {t('quoteBuilder.print')}
          </Button>
          <Button onClick={onClose}>{t('common.close')}</Button>
          <Button
            variant="primary"
            icon={Check}
            disabled={build.total <= 0}
            onClick={() => {
              const p = quoteService.apply(project.id, build);
              if (p) onApplied(p);
              toast.success(t('quoteBuilder.applied', { value: formatCurrency(build.total) }));
              onClose();
            }}
          >
            {t('quoteBuilder.apply', { value: formatCurrency(build.total) })}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-600 dark:text-slate-300">
            {t('settings.rates.labourRate', { currency: APP_CONFIG.currency })}
            <Input type="number" min={0} step="0.5" className="text-right tabular-nums" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
          <label className="text-sm text-slate-600 dark:text-slate-300">
            {t('settings.rates.margin')}
            <Input type="number" min={0} step="1" className="text-right tabular-nums" value={margin} onChange={(e) => setMargin(e.target.value)} />
          </label>
        </div>

        <section>
          <h3 className="mb-2 font-semibold">{t('quoteBuilder.parts')}</h3>
          {build.parts.length === 0 ? (
            <p className="text-sm text-slate-500">{t('quoteBuilder.noParts')}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50">
                  <tr>
                    <th className="th">{t('quoteBuilder.part')}</th>
                    <th className="th text-right">{t('quoteBuilder.qty')}</th>
                    <th className="th text-right">{t('quoteBuilder.unitCost')}</th>
                    <th className="th text-right">{t('quoteBuilder.sell')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {build.parts.map((p) => (
                    <tr key={p.materialId}>
                      <td className="td">
                        <p className="font-medium">{p.description}</p>
                        <p className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-500">
                          {p.partNumber || '—'}
                          <Badge tone={p.source === 'quote' ? 'green' : p.source === 'last_paid' ? 'blue' : 'red'}>{t(`quoteBuilder.source.${p.source}` as TranslationKey)}</Badge>
                        </p>
                      </td>
                      <td className="td text-right tabular-nums">{p.quantity}</td>
                      <td className="td text-right tabular-nums">{formatCurrency(p.unitCost)}</td>
                      <td className="td text-right font-medium tabular-nums">{formatCurrency(p.sell)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {build.missingPrices > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-red-600">
              <AlertTriangle className="size-4" /> {t('quoteBuilder.missingPrices', { count: build.missingPrices })}
            </p>
          )}
        </section>

        <section>
          <h3 className="mb-2 font-semibold">{t('quoteBuilder.labour')}</h3>
          {build.labour.length === 0 ? (
            <p className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-4" /> {t('quoteBuilder.noHours')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm dark:divide-slate-800 dark:border-slate-800">
              {build.labour.map((l) => (
                <li key={l.phaseId} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex-1">{l.phase}</span>
                  <span className="text-slate-500 tabular-nums">
                    {l.hours} h × {formatCurrency(l.rate)}
                  </span>
                  <span className="w-24 text-right font-medium tabular-nums">{formatCurrency(l.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <dl className="space-y-1 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
          <Row label={t('quoteBuilder.partsCost')} value={formatCurrency(build.partsCost)} />
          <Row label={t('quoteBuilder.partsSell', { pct: build.marginPct })} value={formatCurrency(build.partsSell)} />
          <Row label={t('quoteBuilder.labourTotal', { h: build.labourHours })} value={formatCurrency(build.labourCost)} />
          <div className="mt-2 flex items-baseline justify-between border-t border-slate-200 pt-2 dark:border-slate-700">
            <dt className="font-semibold">{t('quoteBuilder.total')}</dt>
            <dd className="text-2xl font-bold tabular-nums">{formatCurrency(build.total)}</dd>
          </div>
          {project.quoteValue !== undefined && project.quoteValue !== build.total && (
            <p className="text-xs text-slate-500">{t('quoteBuilder.current', { value: formatCurrency(project.quoteValue) })}</p>
          )}
        </dl>
      </div>
    </Drawer>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Documento da cotação (abre numa janela para imprimir / salvar em PDF). Peças com margem já embutida no preço. */
function printQuote(o: { t: (k: TranslationKey, v?: Record<string, string | number>) => string; project: Project; ref: string; date: string; build: QuoteBuild; total: number; customerAddress: string; spindle: string }) {
  const { t, project, build } = o;
  const w = window.open('', '_blank');
  if (!w) return;
  const rows = [
    ...build.parts.map((p) => `<tr><td>${esc(p.description)}<br><small>${esc(p.partNumber)}</small></td><td class="n">${p.quantity}</td><td class="n">${esc(formatCurrency(p.quantity ? p.sell / p.quantity : 0))}</td><td class="n">${esc(formatCurrency(p.sell))}</td></tr>`),
    ...build.labour.map((l) => `<tr><td>${esc(t('quoteBuilder.doc.labourLine', { phase: l.phase }))}</td><td class="n">${l.hours} h</td><td class="n">${esc(formatCurrency(l.rate))}</td><td class="n">${esc(formatCurrency(l.total))}</td></tr>`),
  ].join('');
  const adjusted = Math.abs(o.total - build.total) > 0.005;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.ref)}</title>
<style>body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;margin:40px;font-size:13px}h1{font-size:26px;margin:0}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #e40e0e;padding-bottom:14px;margin-bottom:18px}
.brand{font-size:28px;font-weight:800;letter-spacing:.2em}.brand span{color:#e40e0e}.meta td{padding:2px 10px 2px 0}.box{display:flex;gap:40px;margin-bottom:18px}
table.l{width:100%;border-collapse:collapse;margin-top:8px}table.l th{text-align:left;border-bottom:2px solid #111;padding:6px}table.l td{border-bottom:1px solid #ddd;padding:6px;vertical-align:top}
.n{text-align:right;white-space:nowrap}small{color:#666}.tot td{font-weight:700;font-size:15px;border-top:2px solid #111}.foot{margin-top:28px;color:#444;font-size:12px}</style></head>
<body><div class="top"><div class="brand">W<span>E</span>ISS <small style="font-size:12px;letter-spacing:0">UK</small></div><div style="text-align:right"><h1>${esc(t('quoteBuilder.doc.title'))}</h1><table class="meta"><tr><td>${esc(t('quoteBuilder.doc.number'))}</td><td><b>${esc(o.ref)}</b></td></tr><tr><td>${esc(t('quoteBuilder.doc.date'))}</td><td>${esc(formatDate(o.date))}</td></tr><tr><td>${esc(t('quoteBuilder.doc.validUntil'))}</td><td>${esc(formatDate(addDays(o.date, 30)))}</td></tr><tr><td>${esc(t('quoteBuilder.doc.job'))}</td><td>${esc(project.projectNumber)}</td></tr></table></div></div>
<div class="box"><div><b>${esc(t('quoteBuilder.doc.customer'))}</b><br>${esc(project.customer)}<br>${o.customerAddress}</div><div><b>${esc(t('quoteBuilder.doc.unit'))}</b><br>${esc(o.spindle || '—')}<br>${esc(project.serviceType)}</div></div>
${project.description ? `<p>${esc(project.description)}</p>` : ''}
<table class="l"><thead><tr><th>${esc(t('quoteBuilder.doc.item'))}</th><th class="n">${esc(t('quoteBuilder.qty'))}</th><th class="n">${esc(t('quoteBuilder.doc.unitPrice'))}</th><th class="n">${esc(t('quoteBuilder.doc.amount'))}</th></tr></thead><tbody>${rows}
${adjusted ? `<tr><td colspan="3">${esc(t('quoteBuilder.doc.adjustment'))}</td><td class="n">${esc(formatCurrency(o.total - build.total))}</td></tr>` : ''}
<tr class="tot"><td colspan="3">${esc(t('quoteBuilder.doc.total', { currency: APP_CONFIG.currency }))}</td><td class="n">${esc(formatCurrency(o.total))}</td></tr></tbody></table>
<p class="foot">${esc(t('quoteBuilder.doc.terms'))}</p>
<script>window.onload=()=>{window.print()}</script></body></html>`);
  w.document.close();
}
