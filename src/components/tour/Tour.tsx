import { useModules, type ModuleId } from '@/app/modules';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { navigate, useRoute, type RoutePath } from '@/app/router';
import { useI18n } from '@/i18n';
import type { TranslationKey } from '@/i18n/types';
import { cn } from '@/lib/cn';
import { useIsMobile } from '@/lib/useMediaQuery';
import { Button } from '../ui/Button';

/**
 * Tour guiado (walkthrough): cartões flutuantes que seguem o fluxo do serviço — chegada da unidade → avaliação →
 * cotação/aprovação → compras → produção. Cada passo vai para a tela certa e destaca o elemento `[data-tour="…"]`;
 * se o elemento não existir (perfil sem acesso, celular), o cartão aparece no centro com o mesmo texto.
 */
interface TourStep {
  route?: RoutePath;
  /** Valor de `data-tour` do elemento destacado. */
  target?: string;
  key: string;
  /** Passo só aparece com este módulo ligado. */
  module?: ModuleId;
}

const ALL_STEPS: TourStep[] = [
  { key: 'welcome' },
  { route: '/projects', target: 'receive-unit', key: 'receive', module: 'financial' },
  { route: '/projects', target: 'stage-chips', key: 'stages', module: 'financial' },
  { route: '/projects', target: 'project-card', key: 'card' },
  { route: '/calendar', target: 'project-tray', key: 'tray' },
  { route: '/calendar', target: 'gantt', key: 'gantt' },
  { route: '/timesheet', target: 'shop-qr', key: 'clock', module: 'timesheet' },
  { route: '/projects', target: 'project-card', key: 'quote', module: 'financial' },
  { route: '/purchase-orders', target: 'new-requisition', key: 'requisition', module: 'purchasing' },
  { route: '/purchase-orders', target: 'purchasing-kpis', key: 'logistics', module: 'purchasing' },
  { route: '/timesheet', target: 'hours-by-project', key: 'production', module: 'timesheet' },
  { route: '/dispatch', target: 'dispatch-tabs', key: 'dispatch', module: 'dispatch' },
  { key: 'finish' },
];

// ───── estado global simples (um tour por vez) ─────
let state: { active: boolean; index: number } = { active: false, index: 0 };
const listeners = new Set<() => void>();
const setState = (s: typeof state) => {
  state = s;
  listeners.forEach((l) => l());
};
export const startTour = () => setState({ active: true, index: 0 });
export const stopTour = () => setState({ active: false, index: 0 });

/** Interruptor "Help" no topo da página: liga/desliga os cartões do tour (fica acima do escurecimento). */
export function HelpToggle() {
  const { t } = useI18n();
  const { active } = useTourState();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      onClick={() => (active ? stopTour() : startTour())}
      className={cn(
        // Por cima do escurecimento só durante o tour (senão ficaria por cima das fichas abertas).
        'inline-flex items-center gap-2 rounded-full border py-1 pr-1 pl-3 text-sm font-medium shadow-sm transition-colors',
        active && 'relative z-[75]',
        active ? 'border-brand-500 bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
      )}
      title={t('tour.toggleHint')}
    >
      <Compass className={cn('size-4', active && 'text-brand-500')} />
      {t('tour.help')}
      <span className={cn('relative h-5 w-9 rounded-full transition-colors', active ? 'bg-brand-500' : 'bg-slate-300 dark:bg-slate-600')}>
        <span className={cn('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', active ? 'left-[18px]' : 'left-0.5')} />
      </span>
    </button>
  );
}
const useTourState = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8;

export function TourOverlay() {
  const { t } = useI18n();
  const mobile = useIsMobile();
  const { path } = useRoute();
  const { active, index } = useTourState();
  const on = useModules();
  const STEPS = useMemo(() => ALL_STEPS.filter((x) => !x.module || on(x.module)), [on]);
  const step = STEPS[index];
  const [rect, setRect] = useState<Rect | null>(null);
  const [searching, setSearching] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ w: 360, h: 220 });

  const close = useCallback(() => setState({ active: false, index: 0 }), []);
  const go = useCallback((i: number) => setState({ active: true, index: Math.max(0, Math.min(STEPS.length - 1, i)) }), [STEPS.length]);

  // Vai para a tela do passo.
  useEffect(() => {
    if (active && step?.route && path !== step.route) navigate(step.route);
  }, [active, step, path]);

  // Procura o elemento destacado (espera a tela montar) e acompanha rolagem/redimensionamento.
  useEffect(() => {
    if (!active || !step) return;
    setRect(null);
    if (!step.target) return;
    let el: Element | null = null;
    let tries = 0;
    setSearching(true);
    const measure = () => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    const find = window.setInterval(() => {
      el = document.querySelector(`[data-tour="${step.target}"]`);
      tries++;
      if (el || tries > 25) {
        window.clearInterval(find);
        setSearching(false);
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          window.setTimeout(measure, 350);
        }
      }
    }, 80);
    const onMove = () => measure();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.clearInterval(find);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [active, step, path]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardSize({ w: cardRef.current.offsetWidth, h: cardRef.current.offsetHeight });
  }, [index, rect, active]);

  // Teclado: ← → navegam, Esc fecha.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, index, close, go]);

  if (!active || !step) return null;
  const last = index === STEPS.length - 1;
  const k = (s: string) => `tour.steps.${step.key}.${s}` as TranslationKey;

  // Posição do cartão: abaixo do destaque, senão acima, senão ao lado; centro sem destaque. Celular = folha embaixo.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let cardStyle: React.CSSProperties;
  if (mobile) cardStyle = { left: 12, right: 12, bottom: 12 };
  else if (!rect) cardStyle = { left: Math.max(16, (vw - cardSize.w) / 2), top: Math.max(16, (vh - cardSize.h) / 2) };
  else {
    const left = Math.min(Math.max(16, rect.left), vw - cardSize.w - 16);
    const below = rect.top + rect.height + PAD + 12;
    const above = rect.top - PAD - 12 - cardSize.h;
    if (below + cardSize.h < vh - 16) cardStyle = { left, top: below };
    else if (above > 16) cardStyle = { left, top: above };
    else cardStyle = { left: Math.min(rect.left + rect.width + PAD + 12, vw - cardSize.w - 16), top: Math.max(16, Math.min(rect.top, vh - cardSize.h - 16)) };
  }

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* Fundo escuro com recorte no elemento destacado */}
      {rect ? (
        <div
          className="pointer-events-none fixed rounded-xl ring-4 ring-brand-500 transition-all duration-300"
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: '0 0 0 9999px rgb(2 6 23 / 0.62)' }}
        />
      ) : (
        <div className="fixed inset-0 bg-slate-950/60" />
      )}
      {/* Bloqueia cliques na página durante o tour (o tour guia; o usuário faz depois) */}
      <div className="fixed inset-0" onClick={(e) => e.stopPropagation()} />

      <div
        ref={cardRef}
        className={cn('fixed w-auto max-w-[24rem] rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-200 transition-[top,left] duration-300 dark:bg-slate-900 dark:ring-slate-700', mobile && 'max-w-none')}
        style={cardStyle}
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-brand-600 uppercase dark:text-brand-400">
            <Compass className="size-4" /> {t(k('eyebrow'))}
          </span>
          <button onClick={close} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800" aria-label={t('tour.close')}>
            <X className="size-4" />
          </button>
        </div>
        <h2 id="tour-title" className="text-lg font-bold text-slate-900 text-balance dark:text-white">
          {t(k('title'))}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-slate-600 dark:text-slate-300">{t(k('body'))}</p>
        {step.target && !rect && !searching && <p className="mt-2 text-xs text-slate-400">{t('tour.notHere')}</p>}

        <div className="mt-4 flex items-center gap-2">
          <div className="mr-auto flex gap-1" aria-label={t('tour.progress', { n: index + 1, total: STEPS.length })}>
            {STEPS.map((_, i) => (
              <span key={i} className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-5 bg-brand-500' : i < index ? 'w-1.5 bg-brand-300 dark:bg-brand-700' : 'w-1.5 bg-slate-200 dark:bg-slate-700')} />
            ))}
          </div>
          {index > 0 && (
            <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => go(index - 1)} aria-label={t('tour.back')}>
              <span className="hidden sm:inline">{t('tour.back')}</span>
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => (last ? close() : go(index + 1))}>
            {last ? t('tour.done') : t('tour.next')} {!last && <ArrowRight className="ml-1 inline size-4" />}
          </Button>
        </div>
        <p className="mt-2 text-right text-[11px] text-slate-400 tabular-nums">{t('tour.progress', { n: index + 1, total: STEPS.length })}</p>
      </div>
    </div>
  );
}
