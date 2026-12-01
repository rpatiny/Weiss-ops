import { useEffect, useState, type ReactNode } from 'react';
import { Compass, Languages, LogOut, Menu, Moon, Sun, X, RotateCw, Smartphone } from 'lucide-react';
import { HelpToggle, startTour, TourOverlay } from '@/components/tour/Tour';
import { logout, useCurrentUser } from '@/app/session';
import { enumLabel } from '@/domain/labels';
import { usePendingCounts, usePendingExtensions, usePendingShopfloor, usePendingCustomerUpdates, usePendingDispatch, useRequesterExtensionUpdates, useRequesterRejections, useRequesterUpdates } from './usePendingCounts';
import { SyncIndicator } from './SyncIndicator';
import { OnlineButton } from './OnlineButton';
import { announcePresence } from '@/data/cloud/presence';
import { EmptyCloudBanner } from './EmptyCloudBanner';
import { LocalModeBanner } from './LocalModeBanner';
import { BuildInfo, DisclaimerStrip } from './Disclaimer';
import { navigate, useRoute } from '@/app/router';
import { useTheme } from '@/app/theme';
import { LOCALES, useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { footerItems, navSections, type NavItem } from './nav';
import { useModules } from '@/app/modules';
import { BrandLogo } from './BrandLogo';
import { enterLandscape, exitLandscape } from '@/app/landscape';
import { usePersistentState } from '@/lib/usePersistentState';

function Brand() {
  const { t } = useI18n();
  // Master tem menu vermelho: o W vermelho sumiria — logo de letras pretas numa placa branca.
  const master = useCurrentUser()?.role === 'master';
  return (
    <div>
      {master ? (
        <span className="inline-block rounded-lg bg-white px-2.5 pt-1.5 pb-1 shadow-sm">
          <BrandLogo onDark={false} className="w-32" />
        </span>
      ) : (
        <BrandLogo className="w-36" />
      )}
      <p className="mt-1 text-[11px] text-slate-400">
        <span className="font-semibold text-slate-200">Ops</span> · {t('app.tagline')}
      </p>
    </div>
  );
}

function NavLink({ item, active, onNavigate, badge, goodBadge, warnBadge }: { item: NavItem; active: boolean; onNavigate: () => void; badge?: number; goodBadge?: number; warnBadge?: number }) {
  const { t } = useI18n();
  const Icon = item.icon;
  return (
    <a
      href={`#${item.path}`}
      onClick={(e) => {
        e.preventDefault();
        navigate(item.path);
        onNavigate();
      }}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        active ? 'bg-slate-800 text-white' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100',
      )}
    >
      <Icon className={cn('size-[18px] shrink-0', active ? 'text-brand-400' : 'text-slate-500 group-hover:text-slate-300')} />
      <span className="truncate">{t(item.labelKey)}</span>
      {goodBadge ? (
        <span className="ml-auto rounded-full bg-green-500 px-1.5 text-[11px] font-bold text-white tabular-nums ring-1 ring-white/60" title={item.path === '/extensions' ? t('extensions.newDone', { count: goodBadge }) : t('process.newPOs', { count: goodBadge })}>
          {goodBadge}
        </span>
      ) : null}
      {warnBadge ? (
        <span
          className={cn('rounded-full bg-yellow-300 px-1.5 text-[11px] font-bold text-yellow-950 tabular-nums', !goodBadge && 'ml-auto')}
          title={item.path === '/extensions' ? t('extensions.newRejected', { count: warnBadge }) : t('process.newRejected', { count: warnBadge })}
        >
          {warnBadge}
        </span>
      ) : null}
      {badge ? <span className={cn('rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white tabular-nums ring-1 ring-white/60', !goodBadge && !warnBadge && 'ml-auto')}>{badge}</span> : null}
      {active && <span className={cn('h-5 w-1 rounded-full bg-brand-500', !badge && !goodBadge && !warnBadge && 'ml-auto')} />}
    </a>
  );
}

function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="px-3 py-2">
      <p className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
        <Languages className="size-3.5" /> {t('app.language')}
      </p>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-800/60 p-1" role="radiogroup" aria-label={t('app.language')}>
        {LOCALES.map((l) => (
          <button
            key={l.value}
            role="radio"
            aria-checked={locale === l.value}
            title={l.label}
            onClick={() => setLocale(l.value)}
            className={cn(
              'flex items-center justify-center gap-1 rounded-md py-1 text-xs font-semibold transition-colors',
              locale === l.value ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-slate-100',
            )}
          >
            <span aria-hidden>{l.flag}</span>
            {l.short}
          </button>
        ))}
      </div>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate: () => void }) {
  const { path } = useRoute();
  const { theme, toggle } = useTheme();
  const { t } = useI18n();
  const user = useCurrentUser();
  const pending = usePendingCounts();
  const pendingExt = usePendingExtensions();
  const pendingShopfloor = usePendingShopfloor();
  const pendingDispatch = usePendingDispatch();
  const pendingReview = usePendingCustomerUpdates();
  const myUpdates = useRequesterUpdates();
  const myExtUpdates = useRequesterExtensionUpdates();
  const myRejections = useRequesterRejections();
  const on = useModules();
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 py-5">
        <Brand />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Main">
        {navSections(user?.role, on).map((section, i) => (
          <div key={section.id} className={cn('space-y-1', i > 0 && 'pt-4')}>
            <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{t(section.labelKey)}</p>
            {section.items.map((item) => (
              <NavLink
                key={item.path}
                item={item}
                active={path === item.path}
                onNavigate={onNavigate}
                badge={item.path === '/purchase-orders' ? pending : item.path === '/extensions' ? pendingExt : item.path === '/shopfloor' ? pendingShopfloor : item.path === '/dispatch' ? pendingDispatch : item.path === '/projects' && on('portal') ? pendingReview : undefined}
                goodBadge={item.path === '/purchase-orders' ? myUpdates : item.path === '/extensions' ? myExtUpdates : undefined}
                warnBadge={item.path === '/purchase-orders' ? myRejections.requisitions : item.path === '/extensions' ? myRejections.extensions : undefined}
              />
            ))}
          </div>
        ))}
      </nav>
      <div className="space-y-1 border-t border-slate-800 px-3 py-3">
        {footerItems(on).map((item) => (
          <NavLink key={item.path} item={item} active={path === item.path} onNavigate={onNavigate} />
        ))}
        <button
          onClick={() => {
            onNavigate();
            startTour();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition-colors hover:bg-slate-800/60 hover:text-slate-100"
        >
          <Compass className="size-[18px]" />
          {t('tour.start')}
        </button>
        <button
          onClick={toggle}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition-colors hover:bg-slate-800/60 hover:text-slate-100"
        >
          {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
          {theme === 'dark' ? t('app.themeLight') : t('app.themeDark')}
        </button>
        <LanguageSwitcher />
        <div className="flex flex-wrap items-center justify-between gap-1">
          <SyncIndicator />
          <OnlineButton />
        </div>
        {user && (
          <div className="mt-2 flex items-center gap-2 rounded-lg bg-slate-800/60 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] tracking-wider text-slate-500 uppercase">{t('auth.loggedAs')}</p>
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="text-[11px] text-brand-400">{enumLabel(t, 'userRole', user.role)}</p>
            </div>
            <button onClick={logout} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-700 hover:text-white" title={t('auth.logout')} aria-label={t('auth.logout')}>
              <LogOut className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useI18n();
  const close = () => setMobileOpen(false);
  const me = useCurrentUser();
  const { path } = useRoute();
  /** Cor do menu por perfil (paletas em index.css, `[data-role-theme]`). */
  const roleTheme = me?.role ?? 'office';
  // Presença (modo nuvem): anuncia quem está nesta aba e em qual página.
  useEffect(() => {
    announcePresence(me ? { userId: me.id, name: me.name, role: me.role, page: path } : null);
  }, [me, path]);
  useEffect(() => () => announcePresence(null), []);
  // Celular: "ver deitado" (lembrado neste aparelho). Só dentro do app — login e ponto da oficina ficam em pé.
  const [landscape, setLandscape] = usePersistentState<boolean>('landscape', false, (v): v is boolean => typeof v === 'boolean');
  useEffect(() => {
    if (landscape) void enterLandscape();
    else exitLandscape();
    return () => exitLandscape();
  }, [landscape]);

  return (
    <div className="min-h-screen">
      <aside data-role-theme={roleTheme} className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-800 bg-slate-900 lg:block dark:bg-slate-950">
        <SidebarContent onNavigate={close} />
      </aside>

      <header data-role-theme={roleTheme} className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-800 bg-slate-900 px-4 lg:hidden">
        {roleTheme === 'master' ? (
          <span className="rounded-md bg-white px-1.5 py-0.5">
            <BrandLogo onDark={false} className="h-7 w-auto" />
          </span>
        ) : (
          <BrandLogo className="h-8 w-auto" />
        )}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setLandscape((v) => !v)}
            aria-pressed={landscape}
            className={cn('flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800', landscape && 'bg-slate-800 text-white')}
            aria-label={landscape ? t('app.portraitView') : t('app.landscapeView')}
            title={landscape ? t('app.portraitView') : t('app.landscapeView')}
          >
            {landscape ? <Smartphone className="size-5" /> : <RotateCw className="size-5" />}
            <span className="hidden min-[360px]:inline">{landscape ? t('app.portraitShort') : t('app.landscapeShort')}</span>
          </button>
          <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800" aria-label={t('common.openMenu')}>
            <Menu className="size-5" />
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="animate-fade-in absolute inset-0 bg-slate-950/60" onClick={close} />
          <aside data-role-theme={roleTheme} className="animate-slide-in-left absolute inset-y-0 left-0 w-72 bg-slate-900 shadow-2xl">
            <button onClick={close} className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800" aria-label={t('common.closeMenu')}>
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={close} />
          </aside>
        </div>
      )}

      <main className="lg:pl-64">
        <DisclaimerStrip />
        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
          {/* Ajuda (tour guiado): interruptor no topo de todas as telas */}
          <div className="mb-3 flex justify-end">
            <HelpToggle />
          </div>
          <LocalModeBanner />
          <EmptyCloudBanner />
          {children}
        </div>
      </main>
      <BuildInfo />
      <TourOverlay />
    </div>
  );
}
