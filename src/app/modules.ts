import { Building2, Camera, ClipboardList, Globe2, Images, LineChart, Timer, Truck, type LucideIcon } from 'lucide-react';
import { getSettings, saveSettings } from '@/data/db';
import { useWorkshopSettings } from '@/data/hooks';
import type { TranslationKey } from '@/i18n/types';
import type { RoutePath } from './router';

/**
 * Módulos opcionais (liga/desliga pelo Master em Data & Backup → Modules).
 * Sempre ligados (núcleo): Schedule & Routes, Projects, Employees, Settings e a tela da TV.
 * Desligado = some do menu, a rota mostra "módulo desligado" e as seções ligadas a ele somem das fichas.
 * Os dados NÃO são apagados: religar devolve tudo como estava.
 */
export type ModuleId = 'timesheet' | 'purchasing' | 'shopfloor' | 'extensions' | 'dispatch' | 'financial' | 'customers' | 'portal';

export const MODULES: { id: ModuleId; icon: LucideIcon; labelKey: TranslationKey; hintKey: TranslationKey }[] = [
  { id: 'timesheet', icon: Timer, labelKey: 'modules.items.timesheet', hintKey: 'modules.hints.timesheet' },
  { id: 'purchasing', icon: ClipboardList, labelKey: 'modules.items.purchasing', hintKey: 'modules.hints.purchasing' },
  { id: 'shopfloor', icon: Camera, labelKey: 'modules.items.shopfloor', hintKey: 'modules.hints.shopfloor' },
  { id: 'extensions', icon: Globe2, labelKey: 'modules.items.extensions', hintKey: 'modules.hints.extensions' },
  { id: 'dispatch', icon: Truck, labelKey: 'modules.items.dispatch', hintKey: 'modules.hints.dispatch' },
  { id: 'financial', icon: LineChart, labelKey: 'modules.items.financial', hintKey: 'modules.hints.financial' },
  { id: 'customers', icon: Building2, labelKey: 'modules.items.customers', hintKey: 'modules.hints.customers' },
  { id: 'portal', icon: Images, labelKey: 'modules.items.portal', hintKey: 'modules.hints.portal' },
];

/** Rota → módulo que a controla (rotas fora daqui são do núcleo). */
const ROUTE_MODULE: Partial<Record<RoutePath, ModuleId>> = {
  '/timesheet': 'timesheet',
  '/clock': 'timesheet',
  '/purchase-orders': 'purchasing',
  '/shopfloor': 'shopfloor',
  '/shop-request': 'shopfloor',
  '/extensions': 'extensions',
  '/dispatch': 'dispatch',
  '/financial': 'financial',
  '/customers': 'customers',
  '/portal': 'portal',
};

export type ModuleCheck = (id: ModuleId) => boolean;

const check =
  (modules: Partial<Record<string, boolean>> | undefined): ModuleCheck =>
  (id) =>
    modules?.[id] === true;

/** Fora do React (serviços, testes de rota). */
export const isModuleOn: ModuleCheck = (id) => check(getSettings().modules)(id);

/** Hook: `const on = useModules(); on('purchasing')`. Atualiza na hora (e entre aparelhos no modo nuvem). */
export function useModules(): ModuleCheck {
  return check(useWorkshopSettings().modules);
}

export function routeEnabled(path: RoutePath, on: ModuleCheck): boolean {
  // QR único do chão de fábrica: vale se o ponto OU o pedido de material estiver ligado.
  if (path === '/shop') return on('timesheet') || on('shopfloor');
  const m = ROUTE_MODULE[path];
  return !m || on(m);
}

export function setModule(id: ModuleId, enabled: boolean): void {
  saveSettings({ modules: { ...(getSettings().modules ?? {}), [id]: enabled } });
}
