import { Layout } from '@/components/layout/Layout';
import { useRoute, type RoutePath } from '@/app/router';
import { useCurrentUser } from '@/app/session';
import { LoginScreen } from '@/modules/auth/LoginScreen';
import { SchedulePage } from '@/modules/calendar/SchedulePage';
import { EmployeesPage } from '@/modules/employees/EmployeesPage';
import { PurchaseOrdersPage } from '@/modules/purchasing/PurchaseOrdersPage';
import { ExtensionsPage } from '@/modules/extensions/ExtensionsPage';
import { DispatchPage } from '@/modules/dispatch/DispatchPage';
import { ProjectsPage } from '@/modules/projects/ProjectsPage';
import { ClockPage } from '@/modules/clock/ClockPage';
import { TvBoard } from '@/modules/tv/TvBoard';
import { ShopRequestPage } from '@/modules/shopfloor/ShopRequestPage';
import { ShopHubPage } from '@/modules/shopfloor/ShopHubPage';
import { ShopfloorPage } from '@/modules/shopfloor/ShopfloorPage';
import { CustomersPage } from '@/modules/customers/CustomersPage';
import { CustomerPortalPage } from '@/modules/portal/CustomerPortalPage';
import { TimesheetPage } from '@/modules/timesheet/TimesheetPage';
import { lazy, Suspense } from 'react';
import { routeEnabled, useModules } from '@/app/modules';
import { ModuleOff } from '@/components/layout/ModuleOff';

// Hub Financeiro (recharts) carregado sob demanda para manter o pacote inicial leve.
const FinancialPage = lazy(() => import('@/modules/financial/FinancialPage').then((m) => ({ default: m.FinancialPage })));
import { SettingsPage } from '@/modules/settings/SettingsPage';

function Page({ path }: { path: RoutePath }) {
  switch (path) {
    case '/employees':
      return <EmployeesPage />;
    case '/settings':
      return <SettingsPage />;
    case '/calendar':
      return <SchedulePage />;
    case '/purchase-orders':
      return <PurchaseOrdersPage />;
    case '/shopfloor':
      return <ShopfloorPage />;
    case '/customers':
      return <CustomersPage />;
    case '/projects':
      return <ProjectsPage />;
    case '/timesheet':
      return <TimesheetPage />;
    case '/clock':
    case '/tv':
    case '/shop':
    case '/shop-request':
    case '/portal':
      return null;
    case '/admin':
      return <SchedulePage />;
    case '/extensions':
      return <ExtensionsPage />;
    case '/dispatch':
      return <DispatchPage />;
    case '/financial':
      return (
        <Suspense fallback={<div className="card h-64 animate-pulse" />}>
          <FinancialPage />
        </Suspense>
      );
  }
}

export default function App() {
  const { path } = useRoute();
  const user = useCurrentUser();
  const on = useModules();
  // Módulo desligado (Settings → Modules): telas públicas mostram o aviso sem login; as internas, dentro do menu.
  if (!routeEnabled(path, on)) {
    const standalone = path === '/clock' || path === '/shop' || path === '/shop-request' || path === '/portal';
    if (standalone) return <ModuleOff standalone />;
    if (!user) return <LoginScreen revealMaster={false} />;
    return (
      <Layout>
        <ModuleOff />
      </Layout>
    );
  }
  // Ponto da oficina (QR code): tela própria, sem login no app.
  if (path === '/clock') return <ClockPage />;
  // Tela da TV da oficina: só leitura, sem login.
  if (path === '/tv') return <TvBoard />;
  // Pedido de compra do shop floor (QR code): sem login no app; identifica com o PIN do ponto.
  // QR único do chão de fábrica: menu com ponto e pedido de material.
  if (path === '/shop') return <ShopHubPage />;
  if (path === '/shop-request') return <ShopRequestPage />;
  // Portal do CLIENTE (link do projeto + usuário e senha de 6 dígitos do cliente; nunca usa o login interno).
  if (path === '/portal') return <CustomerPortalPage />;
  // Master não aparece na lista do login: acesso por #/admin (ou 5 cliques na logo da tela de login).
  if (!user) return <LoginScreen revealMaster={path === '/admin'} />;
  return (
    <Layout>
      <Page key={path} path={path} />
    </Layout>
  );
}
