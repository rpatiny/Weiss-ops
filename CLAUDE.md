# SpindleOps — Gestão Operacional & Financeira (Reparo de Spindles e Motores)

SPA React para uma empresa de reparo de spindles e motores industriais: equipe, agenda/rotas de campo,
ordens de compra (POs) e hub financeiro (spindles, cotações, forecast). Dados persistidos localmente
(`localStorage`) através de uma camada de repositório desacoplada.

- **Versão na tela** (`BuildInfo` em `Disclaimer.tsx`): etiqueta fixa no canto inferior direito (login, CloudGate e todo o Layout;
  celular e desktop) com `v<package.json>` · commit (`__APP_VERSION__`, `VERCEL_GIT_COMMIT_SHA` ou `git rev-parse`) · data/hora do build
  (`__APP_BUILD_TIME__`) · modo. Serve para conferir se o deploy é o do último commit.
- Aviso de plataforma de teste: `StartupDisclaimer` (ao abrir, 1x por sessão) e `DisclaimerStrip` (faixa fixa no topo e no login), em `components/layout/Disclaimer.tsx`.

## Comandos

| Comando             | O que faz                                         |
| ------------------- | ------------------------------------------------- |
| `npm run dev`       | Servidor de desenvolvimento Vite                  |
| `npm run typecheck` | `tsc --noEmit` (TypeScript estrito)               |
| `npm run build`     | Typecheck + build de produção em `dist/`          |
| `npm run preview`   | Serve o build de produção                         |
| `npm test`          | Testes das regras de negócio (Vitest, `src/domain/__tests__`) |
| `npm run build:artifact` | Build + versão de arquivo único em `dist-artifact/spindleops.html` (para publicar como página hospedada) |

**Regra:** ao final de cada fase/alteração relevante, `npm run build` e `npm test` devem passar sem erros.
**CI** (`.github/workflows/ci.yml`): a cada push/PR roda `npm ci` → typecheck → `npm test` → build. `.npmrc` tem `legacy-peer-deps=true`
(o npm 10 trava resolvendo os peers opcionais do Vitest); por isso `react-is` (peer do Recharts) está declarado explicitamente.
Etapa 5 do roadmap (go-live): o que depende das contas da empresa está em `docs/GO-LIVE.md`.

## Stack

- React 18 + TypeScript (strict, `noUncheckedIndexedAccess`) + Vite
- Tailwind CSS v4 (`@tailwindcss/vite`), dark mode por classe `.dark` em `<html>` (`@custom-variant dark`)
- `lucide-react` (ícones), `recharts` (gráficos), `xlsx` (exportação Excel)
- Drag-and-drop do cronograma com **pointer events nativos** (mover/redimensionar exige geometria por pixel; sem lib)
- Sem router externo: roteador por hash em `src/app/router.ts` (`#/rota?open=<id>` para deep-link)

> `xlsx` vem do registro npm (0.18.5) porque o CDN oficial do SheetJS está bloqueado neste ambiente.
> É usado **apenas para escrita** (exportação), o que evita as vulnerabilidades conhecidas de parsing.

## Estrutura

```
src/
├─ main.tsx                 # bootstrap: db.ensureInitialized() + providers
├─ App.tsx                  # switch de páginas pela rota
├─ index.css                # Tailwind, tokens (brand = amber), classes .card/.input/.th/.td
├─ app/
│  ├─ router.ts             # useRoute(), navigate(path, params), clearParams()
│  ├─ theme.tsx             # ThemeProvider/useTheme (persistido em spindleops:theme)
│  └─ session.ts            # login por PIN, usuário atual, perfis e permissões (can / assertCan / useCan)
├─ i18n/                    # Internacionalização (pt-BR, en-US, de-DE)
│  ├─ pt.ts                 # dicionário BASE — fonte da verdade das chaves
│  ├─ en.ts / de.ts         # tipados como `Dictionary` (chave faltando = erro de TS)
│  ├─ types.ts              # Dictionary, TranslationKey (união de chaves pontuadas), Locale
│  └─ index.tsx             # I18nProvider, useI18n() → { t, locale, setLocale }, LOCALES
├─ types/models.ts          # TODOS os modelos de domínio + AppDatabase
├─ data/                    # Camada de persistência (nenhum componente importa localStorage)
│  ├─ storage.ts            # StorageDriver (localStorage c/ fallback em memória)
│  ├─ repository.ts         # Repository<T> + StoredRepository (cache + subscribe)
│  ├─ db.ts                 # repos por coleção + db.snapshot/load/resetToDemo/clearAll
│  ├─ hooks.ts              # useCollection(name) via useSyncExternalStore
│  ├─ cloud/                # MODO NUVEM (Supabase)
│  │  ├─ backend.ts         # contrato CloudBackend (auth, perfis, registros, tempo real)
│  │  ├─ supabaseBackend.ts # implementação real (carregada sob demanda)
│  │  ├─ devBackend.ts      # SÓ TESTES: fala com servidor simulado (VITE_FAKE_CLOUD_URL)
│  │  ├─ runtime.ts         # CLOUD (env), backend, syncQueue
│  │  ├─ syncQueue.ts       # fila de gravação: lote, última versão vence, retry com backoff, status
│  │  ├─ remoteRepository.ts# Repository síncrono c/ cache + escrita otimista + applyRemote
│  │  ├─ profilesRepository.ts # users = tabela profiles
│  │  └─ connect.ts         # carga inicial + assinatura do tempo real
│  └─ seed.ts               # buildSeed(today): dados demo com datas RELATIVAS a hoje
├─ domain/                  # Regras de negócio puras + serviços (comandos)
│  ├─ labels.ts             # tons de badge por enum + enumLabel/enumOptions (rótulos vêm do i18n)
│  ├─ employees.ts          # validação, selectors e employeeService
│  ├─ schedule.ts           # cronograma: período, raias, conflitos, férias, arraste, materiais ↔ POs
│  ├─ purchasing.ts         # POs (totais, atrasos, status), último valor, cotações, demanda, prontidão
│  ├─ requisitions.ts       # requisição → PO do SAP → GR (processo de compras)
│  ├─ extensions.ts         # pedidos de extensão de material no SAP (planta origem → HOME_PLANT)
│  ├─ financial.ts          # KPIs do mês, carteira, taxa de aprovação, série Realizado×Forecast, ranking
│  └─ dataExchange.ts       # exportação Excel multi-abas, backup/restore JSON com validação
├─ lib/                     # utilitários (dates, format, id, cn, config)
├─ components/
│  ├─ layout/               # Layout (sidebar fixa + topbar mobile), nav, BrandLogo, Disclaimer
│  └─ ui/                   # Button, Badge/StatusBadge, Field/Input/Select, Drawer, Modal/ConfirmDialog, Toast, Popover, misc
└─ modules/                 # Uma pasta por módulo/página
   ├─ calendar/             # SchedulePage, GanttChart (arraste por pointer events), ProjectDrawer (abas),
   │                        # MaterialsTab, PurchaseDrawer (gera PO), AbsenceDrawer
   ├─ auth/                 # LoginScreen
   ├─ financial/            # FinancialPage (abas), ActualForecastChart (recharts), SpindleDrawer, ForecastDrawer
   ├─ extensions/           # ExtensionsPage (tela própria, visual índigo), ExtensionFormDrawer, PlantBadge
   ├─ purchasing/process/   # RequisitionsTab, RequisitionDrawer, NewRequisitionDrawer, RequisitionWizardDrawer, RegisterPODrawer,
   │                        # ReceivingTab, GRDrawer
   ├─ purchasing/           # PurchaseOrdersPage (abas), PODrawer, CatalogTab/CatalogDrawer, ReadinessTab,
   │                        # SuppliersTab, usePurchasingData (lookups compartilhados com o cronograma)
   ├─ employees/            # EmployeesPage, EmployeeFormDrawer
   └─ settings/             # SettingsPage, DataIOSection (Excel/backup/restore), UsersSection
```

## Arquitetura de dados

```
UI (modules/*) ──useCollection()──► Repository<T> ──► StorageDriver ──► localStorage
        │                                ▲
        └──► domain/*Service (comandos) ─┘   (validação e regras de negócio)
```

- **Leitura**: componentes usam `useCollection('employees')`, que retorna um snapshot imutável e
  re-renderiza somente quando a coleção muda.
- **Escrita**: sempre por um serviço de domínio (`employeeService.create(...)`) — nunca chame
  `repos.*` diretamente de componentes quando houver regra de negócio envolvida.
- Chaves no storage: `spindleops:<coleção>` + `spindleops:meta` (`schemaVersion`, `source`, data).
- Trocar o backend (ex.: API REST) = nova implementação de `StorageDriver`/`Repository`.

## Modelos (resumo — fonte da verdade: `src/types/models.ts`)

| Entidade            | Campos-chave                                                                                   | Relações                                   |
| ------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `User`              | name, email, role `master\|logistics\|office`, pinHash, active                                   | autor de requisições, eventos e GRs        |
| `PurchaseRequisition` | number (RC-xxxxx), projectId, requestedBy, neededBy, status, items[] (materialId, PN, qtd), history[] | 1 Projeto; N POs via materiais       |
| `Employee`          | name, role, phone, email, color (hex), status `active\|inactive`                                | 1—N Assignment, 1—N Absence                |
| `Project`           | projectNumber, customer, address, serviceType, description, status, color, **customerPoRef, spindleRef (texto livre)**, materials[] | `poId`/`spindleId` derivados do texto (nº igual a PO/nº de série cadastrado); 1—N Assignment |
| `ProjectMaterial`   | partNumber, description, quantity, status `to_buy\|ordered\|received`, neededBy                 | opc. `poId` + `poLineId` (PO de compra)    |
| `ProjectAssignment` | projectId, employeeId, startDate, endDate (sempre dias úteis) — a "barra" do cronograma          | N—1 Project, N—1 Employee                  |
| `Absence`           | employeeId, type `vacation\|leave\|training`, startDate, endDate, note — bloqueia a linha       | N—1 Employee                               |
| `Supplier`          | name, contactName, email, phone, notes                                                          | 1—N Offer, 1—N PO de compra                |
| `CatalogMaterial`   | partNumber (chave), description, unit, offers[] (`SupplierOffer`: supplierId, quoteStatus, quotedPrice, validUntil, leadTimeDays) | liga-se a materiais de projeto e linhas de PO **pelo part number** |
| `PurchaseOrder`     | poNumber, **kind `sales\|purchase`**, supplierId?, customerOrVendor, orderDate, requester, paymentTerms, status, notes, attachments[], lines[] | 1—N Project (cliente), 1—N Material (compra) |
| `POLineItem`        | lineNumber, partNumber, description, quantity, unitPrice, expected/actualDeliveryDate, status, receipts[] (GR: grNumber SAP, data, qtd, usuário) | embutido na PO |
| `SpindleUnit`       | serialNumber, model, manufacturer, customer, quote*, status, deliveryDate, invoicedValue, **poRef (texto livre)** | `poId` derivado de `poRef` (`spindlePoRef` p/ exibir); 1—N Project |
| `ForecastItem`      | customer, spindleModel, estimatedValue, expectedDate, probability (0–100)                       | —                                          |

> `APP_CONFIG.schemaVersion = 5` (v5: extensões de material e `CatalogMaterial.plants`). Antes: v4 (v3: fornecedores, catálogo, `PurchaseOrder.kind`; v4: usuários, requisições, GR, material `requested`).
> O modelo original `CalendarActivity` (atividades diárias com horário/rota) foi substituído na v2 pelo
> cronograma de projetos multi-dia. `APP_CONFIG.schemaVersion = 2`: bases v1 são recriadas com a demo.

**Relações bidirecionais**: só o lado "N" guarda a FK (`project.poId`, `project.spindleId`, `material.poId/poLineId`,
`spindle.poId`). O lado inverso é resolvido por selectors (ex.: projetos de uma PO = filtro por `poId`).

**Valores derivados nunca são persistidos**: total da linha (`quantity × unitPrice`), total da PO,
valor ponderado do forecast (`estimatedValue × probability/100`), taxa de aprovação, atrasos, conflitos.

## Convenções

- **Datas** como string `YYYY-MM-DD` em horário local; use `src/lib/dates.ts` (nunca `new Date('YYYY-MM-DD')`, que é UTC).
- **Horas** `HH:mm`; comparar via `timeToMinutes`.
- **IDs**: `newId('emp' | 'prj' | 'asg' | 'abs' | 'mat' | 'po' | 'pol' | 'att' | 'sp' | 'fc')`.
- **Moeda/locale**: `APP_CONFIG` em `src/lib/config.ts` (padrão `en-GB` / `GBP` (libra esterlina)); formate com `src/lib/format.ts`.
- **Nenhum texto de UI hard-coded**: use `const { t } = useI18n()` e `t('modulo.chave', { var })`.
  Ao criar uma chave, adicione-a em `pt.ts` e o TypeScript exigirá a tradução em `en.ts` e `de.ts`.
- **Erros de validação** no domínio retornam `TranslationKey` (não strings), e a UI traduz.
- **Enums** permanecem em inglês no código; rótulo via `enumLabel(t, 'serviceType', v)` / `enumOptions(t, kind)`.
- **Status visuais**: sempre `<StatusBadge kind="activityStatus" value={...} />`.
- **Datas/números** usam o idioma ativo (`setFormatLocale` é chamado pelo I18nProvider); a moeda é fixa (`APP_CONFIG.currency`).
- **Preferências de UI** (visão do calendário, filtros) via `usePersistentState` (`spindleops:ui:*`).
- **Dados-chave travados** (`components/ui/ProtectedInput.tsx`): em registros já salvos, nº do projeto, cliente, spindle/motor do
  projeto, nº de série e cliente do spindle e cliente da PO de venda ficam travados (cadeado); botão **Edit** → confirmação
  "Are you sure?" → libera. Em registros novos o campo é livre. Volta a travar ao reabrir (`resetKey`).
- **Criação/edição**: `Drawer` lateral; **confirmações destrutivas**: `ConfirmDialog`; **feedback**: `useToast()`.
- **Deep-link** para registros: `navigate('/purchase-orders', { open: poId })`; a página lê `params.get('open')`.
- Componentes de página ficam em `modules/<módulo>/`; regras em `domain/<módulo>.ts`.
- **Identidade Weiss:** logo em `src/assets/weiss-logo.png` (letras pretas) e `weiss-logo-white.png` (letras brancas, para
  fundo escuro), via `components/layout/BrandLogo.tsx`; favicon `public/favicon.png` (W vermelho). Tokens `brand-*` = vermelho
  Weiss (#E40E0E) para destaques (menu ativo, hoje, abas, links, foco); **botão principal = preto do logo** (branco no tema
  escuro), para não confundir com botões de excluir (vermelho). Cores de status (verde/amarelo/vermelho) não mudam.
- **Menu por perfil** (`index.css`, `[data-role-theme]` no menu lateral, no topo do celular e no menu do celular): redefine a paleta
  `slate` só ali — Office = preto do logo; Logistics = preto avermelhado (parecido, mas distinguível); Master = vermelho Weiss
  (chamativo; destaques `brand` viram branco e o logo vai numa placa branca com letras pretas para o W não sumir).
- Tailwind: sempre prever variantes `dark:`.
- **Zoom bloqueado no celular**: viewport `maximum-scale=1, user-scalable=no` (`index.html`), campos com 16px abaixo de `sm`
  (o iOS amplia ao focar fonte < 16px), `touch-action: manipulation` (toque duplo) e `gesture*`/pinça bloqueados em `main.tsx`.
- **Celular** (`lib/useMediaQuery.ts` → `useIsMobile()` = abaixo de `sm`): topo só com a logo; `StatCard` compacto
  (ícone em cima, textos menores); cronograma com coluna de nomes de 108 px (avatar + nome) e dias mais estreitos
  (`GEOMETRY_MOBILE`), **sem arraste** (o toque abre o projeto e o dedo rola a grade; `touch-action: auto`);
  `fieldset { min-width: 0 }` global (tabelas largas em formulários não esticam a tela); grids com filhos `min-w-0`.
  Conferido sem rolagem lateral em iPhone SE (375 px) e iPhone 13 (390 px) em todas as telas.
- **Ver deitado com o celular em pé** (`app/landscape.ts`, botão no topo do celular, lembrado em `ui:landscape`): tenta
  tela cheia + `screen.orientation.lock('landscape')` (Android/Chrome — layout de tela larga de verdade); sem suporte
  (iPhone) a classe `html.force-landscape` gira o app 90° por CSS (`index.css`: body fixo girado = "tela", `#root` rola,
  portais acompanham). Só dentro do Layout (login, ponto e TV não giram).

## Internacionalização

- Idiomas: 🇬🇧 `en-GB` (**padrão — o app é em inglês**, datas dd/mm/aaaa), 🇧🇷 `pt-BR`, 🇩🇪 `de-DE`. Seletor no rodapé da sidebar;
  persistido em `spindleops:locale.v2` (sem escolha salva ⇒ en-GB). `pt.ts` continua sendo o dicionário-base dos tipos.
  O texto em inglês segue a grafia britânica (cancelled, catalogue, colour, annual leave).
- Dados digitados pelo usuário (clientes, descrições, cargos) **não** são traduzidos.

## Regras de negócio implementadas

- **Colaboradores**: nome e cargo obrigatórios (cargo padrão `DEFAULT_EMPLOYEE_ROLE = 'Engineer'` em `lib/config.ts` — todos os técnicos
  das rotas são engenheiros; vem preenchido no cadastro e na demo; cargos da demo antiga viram "Engineer" se não editados); e-mail válido e único; telefone com DDD (máscara BR);
  cor `#RRGGBB` (telefone livre, formato UK — a máscara BR foi removida). Inativos não aparecem para novos agendamentos (`selectActiveEmployees`), mas mantêm histórico.
  Exclusão só é permitida sem atividades vinculadas — caso contrário o sistema oferece **inativar**.
  Ao inativar alguém com atividades futuras, um aviso pede reatribuição na Agenda.
- **Agenda & Rotas = Cronograma de projetos** (`domain/schedule.ts`):
  - Grade estilo Gantt: colaboradores nas linhas × dias nas colunas; visões Semana / Quinzena / Mês.
  - **Fins de semana não são dias de trabalho**: colunas estreitas e acinzentadas; alocações sempre começam/terminam
    em dia útil (`snapForward`/`snapBackward`) e a duração é contada em dias úteis (`businessDaysBetween`).
  - **Arraste** (pointer events): corpo da barra = mover (mantém a duração em dias úteis; também entre linhas = trocar
    colaborador); bordas = redimensionar. Projetos `completed`/`canceled` ficam travados. Prévia em tempo real;
    soltar sobre férias/ausência ou colaborador inativo é **bloqueado** (barra tracejada vermelha + toast).
    Durante o arraste as linhas não encolhem (evita "pulo" sob o ponteiro).
  - **Etapa 1 do roadmap — ciclo do serviço (01/12/2026):** etapa DERIVADA (nunca gravada) `jobStage(project, phases, entries)` em
    `domain/timeTracking.ts`: Received → Assessment → To quote → Quoted → (Quote declined) → Approved — awaiting PO → Approved — ready to
    schedule → In production → Workshop done (+ Cancelled). `WorkPhase.assessment` marca as fases de AVALIAÇÃO (padrão: a 1ª fase ativa,
    Disassembly; checkbox em Workshop hours → Settings → Phases). **Trava:** `phaseGate` — fase de produção só inicia com cotação aprovada
    + PO do cliente (`isApprovedForProduction`); projetos que já tinham horas de produção continuam liberados. O ponto mostra "waiting for
    the customer" no lugar do Start. Horas de avaliação **não** põem o projeto In progress; `syncSpindleStage` faz o spindle seguir a etapa
    (under_evaluation → quoted/declined → approved → in_repair → testing; só avança) e roda também ao salvar o projeto. **Receive unit**
    (`domain/intake.ts` + `projects/ReceiveUnitDrawer.tsx`, botão principal em Projects): cliente cadastrado, nº de série (único), marca,
    modelo, data, tipo de serviço, estado/defeito, ref. do cliente, fotos → cria o spindle + o projeto ligado e abre a ficha na aba Team para
    agendar a desmontagem; fotos viram atualização pendente do relatório do cliente. Projects: chips por etapa com contagem (filtro
    `ui:projects.stage`), selo da etapa no card e no título da ficha; KPI "In production now" = etapa; aviso laranja ao aprovar sem PO; dica
    da barra no Gantt mostra a etapa. Bloco "Production" do card renomeado para a agenda (Scheduled / On the schedule now…).
  - **Projeto existente → engenheiro (01/12/2026):** faixa **Projects** acima da grade (`ProjectTray` em `SchedulePage`, só desktop e
    `schedule.edit`; busca; "Not scheduled" = sem ninguém daqui pra frente, aparecem primeiro) — arrastar o chip (HTML5 DnD,
    `PROJECT_DND_TYPE`) até a linha do engenheiro no dia de início (`onDropProject` no `GanttChart`, destaque tracejado no dia) cria a
    alocação (`assignExisting`: até 5 dias úteis, encurta se bater em férias/outro projeto/outra pessoa; se nem 1 dia cabe, toast com o
    motivo). **Clique num dia vazio** abre `AssignChooser`: escolher projeto existente (também no celular) ou "New project".
  - **Férias/ausências** (`Absence`): faixa hachurada com cadeado "Férias · até dd/mm" na linha; impede alocações.
    Cadastrar férias por cima de alocações existentes é permitido com aviso (viram conflito).
  - **Exclusividade (18/11/2026) — um projeto tem UMA pessoa por vez e uma pessoa está em UM projeto por vez** (evita horas em
    dobro): `checkPlacement(…, ctx)` / `placementClash` bloqueiam na ficha do projeto, no arraste do Gantt (prévia vermelha + toast
    com quem/qual projeto) e no serviço (`assertExclusive` em `addAssignment`/`updateAssignment`). No ponto: `projectBusyBy` recusa
    iniciar se outra pessoa está com o relógio ligado no projeto (o projeto aparece desabilitado na lista); horas manuais:
    `entryOverlap` recusa sobrepor outra pessoa no mesmo projeto ou a mesma pessoa em outro apontamento.
  - **Conflito** = dados antigos que ferem a exclusividade (mesmo colaborador em dois projetos ou duas pessoas no mesmo projeto ao
    mesmo tempo) → borda vermelha, banner, KPI que filtra. Demo: `alignDemoHours` também desfaz alocações automáticas que a ferem.
  - Sobreposições na mesma linha são empilhadas em raias (`computeLanes`).
  - Ocupação por colaborador (dias alocados / dias úteis disponíveis − ausências) exibida na coluna de nomes.
  - **Materiais do projeto**: status efetivo derivado da linha de PO vinculada (entregue → `received`; aberta → `ordered`;
    sem PO → campo manual). Indicador no retângulo (🛒 a comprar / atrasado / 🚚 aguardando / ✓ OK) abre a aba Materiais.
    "Pode atrasar o projeto" quando a previsão de chegada é posterior a `neededBy` (padrão: início do projeto).
  - **Gerar pedido de compra**: cria uma PO de fornecedor (`PC-xxxxx`) com os materiais selecionados (preço sugerido =
    última compra do mesmo part number) e vincula cada material à sua linha. "Confirmar recebimento" marca a LINHA da PO
    como entregue (data real = hoje) e recalcula o status da PO.
  - **PO do cliente e Spindle/Motor são texto livre** (`customerPoRef`/`spindleRef`, com sugestões por datalist). Ao salvar,
    `normalizeProjectDraft` liga `poId`/`spindleId` se o texto for igual a um nº de PO / nº de série cadastrado (botão de link
    aparece); senão fica só o texto. Exibição via `projectPoRef`/`projectSpindleRef` (bases antigas só têm o vínculo).
  - **Ficha do projeto (20/11/2026):** **tipo de serviço = texto livre obrigatório** (`calendar.validation.serviceTypeRequired`, sugestões
    por datalist; códigos antigos `bench_repair`… viram o texto em inglês na migração de `ensureDefaults` e `serviceTypeLabel` exibe
    qualquer código restante). **Endereço em campos**: `address` (rua) + `postcode` + `city` + `country` (preenchidos pelo endereço de
    ENTREGA do cliente); **sem link do Maps** na ficha. Excel: colunas Postcode/City/Country/Forecast hours.
  - **Cotação DO PROJETO (01/12/2026)** — cada projeto tem a sua (não vem do spindle): `Project.quoteRef/quoteDate/quoteValue/quoteStatus`,
    seção "Quotation" na ficha (nº e valor travados depois de salvos — editar com confirmação). `projectQuote(project)` alimenta o card de
    Projects, a linha do tempo, a busca e o Excel (Schedule: Quote no./date/value/status). Migração única: a cotação do spindle é copiada
    para o projeto ligado se o spindle tiver UM projeto só (`quoteMigrated`). ⚠️ O Hub Financeiro (taxa de aprovação, carteira) ainda
    usava as cotações dos spindles — desde a etapa 3 lê as dos projetos (`financeUnits`).
  - **Horas previstas por fase** (`Project.phaseForecast`, horas por id de fase; campo numérico por fase ativa na ficha, opcional, com
    total). `forecastLevel` (até 75% ok · 75–90% âmbar · 90–100% laranja · >100% vermelho) + `ForecastMeter` ("3h20 / 4h00", barra,
    "faltam"/"+x acima") em Workshop hours → By project (cada fase e o total) e no card de Projects (chips coloridos por fase + total).
  - Deep-link: `#/calendar?open=<projectId>`. Links para `#/purchase-orders?open=<poId>` e `#/financial?open=<spindleId>`
    (telas de destino nas Fases 3/4). Google Maps: link de busca pelo endereço do projeto.

- **Ordens de Compra & Compras** (`domain/purchasing.ts`):
  - POs de **cliente** (`sales`) e de **compra** (`purchase`, com fornecedor cadastrado). Total da linha e da PO calculados;
    linha atrasada = previsão < hoje e não entregue/cancelada (vermelho). Ao salvar, o status é derivado das linhas
    (`derivePOStatus`), exceto `invoiced`/`canceled`, que são decisões manuais. Excluir uma PO desfaz vínculos.
  - **Último valor pago** = linha mais recente de PO de compra (não cancelada) com o mesmo part number — por fornecedor
    ou geral (`purchaseHistory`/`lastPurchase`). Nunca é armazenado.
  - **Cotação**: cada material do catálogo tem várias ofertas de fornecedores (status não solicitada/solicitada/recebida,
    preço, validade, prazo). Situação do material: `quoted` (alguma cotação válida) > `requested` > `not_quoted`.
    Preço de referência = cotação válida, senão último pago àquele fornecedor; "melhor" = menor preço, desempate por prazo.
    **Data possível de entrega** = hoje + prazo do fornecedor mais rápido.
  - **Material compartilhado**: mesmo part number em 2+ projetos ativos → aviso "Também em PRJ-…" (projeto, checklist, catálogo).
  - **Prontidão ("checklist para iniciar")** por projeto ativo, comparada ao início no cronograma (ou `neededBy`):
    recebido = ok; comprado com previsão ≤ necessidade = aguardando; atrasado ou chega depois = risco;
    a comprar cujo prazo mais rápido não atende = risco; senão a comprar. Projeto: `at_risk` > `to_buy` > `awaiting` > `ready`.
  - Gerar PO pelo projeto usa fornecedor cadastrado (sugere os do catálogo), preço de referência e prazo.
- **Deep-links**: cada página só consome `?open=` quando `useRoute().path` é a dela (evita uma página desmontando
  "roubar" o parâmetro destinado a outra durante a navegação).

- **Usuários e perfis** (`app/session.ts`): login com PIN (SHA-256 com sal por usuário; fallback em JS puro sem `crypto.subtle`).
  - `master`: tudo + usuários + manutenção de dados. **Escondido na tela de login**: aparece com o link `#/admin` (já vem
    selecionado; após entrar vai para a Agenda) ou com 5 cliques na logo da tela de login.
  - Contas da demonstração: "Logística" (2222) e "Office" (3333); colaboradores Emma, Dave, Nigel, Rupert, Owen, Jaimie.
    `db.ensureDefaults()` renomeia os nomes antigos da demo (`LEGACY_RENAMES`) só se ainda forem idênticos.
  - **Demo antiga em pt-BR → inglês** (`data/legacyDemo.ts`, `LEGACY_DEMO_VALUES`, gerado comparando o seed antigo com o atual):
    `[id, caminho, valor antigo, valor novo]` por coleção (cargos, clientes, endereços, descrições, materiais, fornecedores,
    notas, forecast, nº de cotação COT-→QUO- etc.). `migrateLegacyDemoValues()` em `ensureDefaults` troca só valores ainda
    idênticos ao original (edições do usuário ficam). Caminho: `campo`, `lista[id]` ou `lista[índice]`.
  - `office` (orçamento): cronograma/projetos, colaboradores, materiais dos projetos, criar/cancelar requisições.
  - `logistics`: processar requisições (cotação, registrar PO do SAP, rejeitar), POs, GR, catálogo/cotações, fornecedores.
  - **Dono do dado:** material em requisição/PO (`isMaterialInPurchasing`) é da Logística — Office não edita/exclui
    (cadeado na aba Materiais; `upsertMaterial`/`removeMaterial` lançam `auth.lockedByLogistics`); requisição com item já em PO
    não pode ser cancelada pelo Office. Master pode tudo. Logística não tem permissão de edição sobre dados do Office.
  - A UI esconde/desabilita (fieldset `disabled`) e os **serviços de domínio chamam `assertCan`** — a regra vale mesmo se a UI falhar.
  - **Sessão com validade** (`session.ts`, chave `spindleops:session.v2` = `{ userId, startedAt, lastActive }`): expira após
    30 min sem uso (`SESSION_IDLE_MS`) ou 12 h do login (`SESSION_MAX_MS`); confere a cada 30 s, ao voltar para a aba e entre
    abas (sair numa aba sai em todas). A chave antiga `spindleops:session` (sem prazo) é apagada ⇒ pede login.
  - ⚠️ Com localStorage, o PIN só separa perfis no mesmo navegador; uso multiusuário real exige backend compartilhado
    (implementar um `StorageDriver`/repositório remoto e mover a autenticação para ele).
- **Processo de compras** (`domain/requisitions.ts`):
  1. Office seleciona materiais "A comprar" → **requisição** RC-xxxxx (materiais ficam `requested`).
  2. Logística: "Iniciar cotação" → registra cotações no catálogo → cria a PO no SAP → **"Registrar PO do SAP"**
     (nº SAP, fornecedor, preços, previsão; itens podem ir para POs/fornecedores diferentes; nº existente do mesmo
     fornecedor acrescenta linhas). Materiais → `ordered`.
  3. GR no SAP → **"Registrar GR"** aqui (nº do documento SAP, data, quantidades; parcial permitido). Linha fica
     `partial`/`delivered` pela soma dos GRs; materiais e prontidão dos projetos atualizam na hora.
  - Status da requisição: `rejected`/`canceled` manuais; demais derivados dos materiais (enviada → em cotação →
    parcialmente pedida → pedida → parcialmente recebida → recebida). Rejeitar/cancelar devolve materiais sem PO para "A comprar".
  - Cada passo grava `history` (quem, quando, o quê); comentários livres de office e logística.
  - Badge no menu "Ordens de Compra" = requisições pendentes + linhas de compra vencidas sem GR (perfis master/logística).
  - **Número verde para quem pediu** (`useRequesterUpdates`): requisições do usuário com evento `po_registered` mais novo
    que `requesterSeenAt`. Abrir a requisição (`markSeenByRequester`) apaga a novidade. Essas requisições aparecem no topo
    da lista com a etiqueta "PO criada", mesmo se já encerradas.
  - **Número amarelo para quem pediu** quando a requisição é **recusada** (`unseenRejection`), etiqueta "Recusada"; idem nas
    extensões (`unseenExtensionRejected`). Abrir o pedido apaga a novidade (mesmo `requesterSeenAt`).

- **Extensão de material (SAP)** (`domain/extensions.ts`, tela `#/extensions`):
  - Material existe numa planta (ex.: `DE01`, fornecedor alemão) mas não em `HOME_PLANT` (`UK01`, em `lib/config.ts`
    junto com `SAP_PLANTS`). Sem extensão não há PO no SAP.
  - `CatalogMaterial.plants` lista as plantas em que o material existe. `plantState()` → `ok` / `pending` (pedido aberto) /
    `missing` / `unknown` (sem dados → sem alerta).
  - Fluxo: qualquer perfil com `extension.request` pede (EXT-xxxxx) → logística/master (`extension.process`) inicia e conclui
    com referência SAP → a planta destino é adicionada ao catálogo (cria o material se não existir). Histórico e comentários.
  - **Número verde para quem pediu** (`useRequesterExtensionUpdates`): pedidos do usuário concluídos (`extended`) com evento
    mais novo que `requesterSeenAt`; abrir o pedido apaga a novidade. Aparecem no topo da lista com a etiqueta "Concluída".
  - `PlantBadge` mostra "Não estendido para UK01" + "Pedir extensão" (ou "EXT-… em andamento") em materiais do projeto,
    itens de requisição, catálogo e no assistente. No "Registrar PO do SAP" itens sem extensão vêm desmarcados com aviso.
- **Pedido de compra redesenhado (17/11/2026)** — etapas ① Pedido → ② Cotação → ③ Fornecedor escolhido → ④ PO no SAP → ⑤ GR
  (`STAGES`/`stageOf` em `domain/requisitions.ts`; status `quoted` = todos os itens com fornecedor escolhido e preço):
  - **Formulário único** (`RequisitionWizardDrawer`, também aberto pela aba Materiais via `NewRequisitionDrawer`): projeto → itens →
    **fornecedor obrigatório por item** (`ItemSuppliersPicker`: busca no cadastro ou fornecedor novo com nome + e-mail → `ensureSupplier`;
    sugestão = ofertas do catálogo) e opção **"Já tenho cotação"** (Office informa preço/prazo/ref. ⇒ vira o escolhido; a Logística só faz a PO).
  - **Tela inteira do pedido** (`process/RequisitionPage.tsx`, `#/purchase-orders?req=<id>`, botão "All requests"): etapas, "Próximo passo",
    **Fornecedores & RFQ** (um `mailto:` por fornecedor com todos os itens — `rfqMailto`; clicar grava `rfqSentAt`), **cotações por item**
    (status RFQ, preço/un., total, prazo, validade, ref.; "Melhor preço"; "Escolher"; lançar/editar cotação; adicionar fornecedor), botões
    **"Registrar PO do SAP — <fornecedor>"** (abre `RegisterPODrawer` já com fornecedor escolhido e preços cotados), Entregas (GR), recusar/
    cancelar, histórico + comentários. Cotações vão também para o catálogo (`mirrorQuote`/`mirrorRequested`). Logística edita; Office só lê.
  - **Lista** (`RequisitionsTab` em `ProcessTabs.tsx`): por **data do pedido** (mais novos/mais antigos, `ui:purchasing.reqSort`), chips por
    etapa com contagem, filtros solicitante/projeto/fornecedor/período + busca; mini-barra de etapas por linha.
  - Página de Compras: só **3 KPIs** (Aguardando cotação · Aguardando PO · Aguardando entrega); "Purchase requisitions" é a aba principal e as
    demais ficam menores após "More". Migração `migrateRequisitionSuppliers` preenche fornecedores de pedidos antigos pelo catálogo/PO.
- **Nova requisição pela tela de Compras** (`RequisitionWizardDrawer`): projeto → materiais "A comprar" (ou adicionar novos,
  com descrição sugerida pelo catálogo) → necessário até/observações → enviar.
- **Drawer/Modal isolam eventos** (`submit`, `click`, `pointerdown`) do portal: no React, eventos de portais sobem pela árvore
  de componentes — sem isso, enviar um formulário aberto a partir de outro formulário enviava os dois.
- **i18n — plural**: textos `"singular || plural"` escolhidos pela variável `count` (ou `days`/`qty`/`late`). Não use "(s)".

- **Nº do projeto:** `1000` + 4 caracteres; em teste os 4 são **letras** (`1000BKXA`…). `nextProjectNumber` = maior existente + 1
  em base 26 (`PROJECT_NUMBER_RE`). Demo: `DEMO_PROJECT_NUMBERS`; números antigos `PRJ-AAMM-NNN` da demo são migrados.
- **Dados de demonstração em inglês (UK):** clientes PCS, Gestamp, BAE Systems, CNC Speedwell + GKN Aerospace, JCB, Rolls-Royce,
  Renishaw (endereço "United Kingdom" — preencher os reais); fornecedores UK fictícios; fases Disassembly → Inspection / Diagnosis → Cleaning → Reassembly → Testing → Packaging & Delivery (sem Balancing; ids fixos `ph_1..4`, `ph_6`, `ph_7`);
  cotações `QUO-`; telefones de exemplo (07700 900xxx / 01632 960xxx).
- **Projetos** (`domain/projects.ts`, tela `#/projects`): ficha por projeto montada só com dados derivados (`buildDossier`):
  cotação do spindle (nº, `quoteDate`, valor, status), PO do cliente, produção (fase, período, equipe pelas alocações),
  materiais (recebidos/total + pendentes com requisição → PO → previsão/atraso) e histórico em linha do tempo
  (recebimento, cotação, PO do cliente, requisições, POs de compra, GRs, início/fim, entrega). Ordem: em produção →
  programados → sem data → concluídos. Busca por nº, cliente, PO, RC, spindle, colaborador ou PN.
- **Quem está online** (modo nuvem, `data/cloud/presence.ts` + `OnlineButton` ao lado do indicador de sincronização):
  cada aba logada anuncia usuário/perfil/página via Realtime Presence; lista agrupada por usuário (nº de abas).
- **Horas da oficina** (`domain/timeTracking.ts`):
  - **Ponto por QR code** (`#/clock`, `modules/clock/ClockPage.tsx`): um QR na entrada abre a tela; nome → PIN do ponto
    (`Employee.clockPinHash`, sal = id, `lib/sha256.ts`). Não usa o login do app; a sessão fecha sozinha 6 s após
    registrar (ou 90 s sem uso) e exige ler o QR de novo.
  - **Um serviço por vez, fases em ordem obrigatória** (`jobProgress`, `currentJobOf`): quem inicia um projeto fica preso
    a ele (`currentJobOf` = projeto do último apontamento, enquanto houver fase ativa pendente e sem `released`).
    A fase não é escolhida: é sempre a próxima pendente do projeto (progresso compartilhado entre técnicos).
    "Concluir fase" (toque duplo) grava `completesPhase` e libera a próxima; "Pausar" só para o relógio.
    Última fase concluída ⇒ "Serviço concluído!" e o técnico fica livre. Lista para escolher: iniciados primeiro,
    depois por data de início no cronograma. `clockService.start/stop` validam a regra (não só a UI).
  - **Só marca horas quem está na agenda (18/11/2026):** o ponto lista apenas os projetos com alocação do colaborador HOJE em
    Agenda & Rotas (`isScheduledOn`); `clockService.start` recusa iniciar/retomar fora da agenda (`clock.errors.notScheduled`), também
    projeto arquivado. Pausar/concluir a fase aberta continua permitido. Sem projeto na agenda ⇒ aviso "peça ao escritório para incluir
    você". Apontamentos fora da agenda (antigos ou lançados à mão) ganham etiqueta vermelha **Off schedule** (`isOffSchedule`) em
    By project e Timesheet. Demo: `alignDemoHours` (seed e `ensureDefaults`, só ids `te_<n>`) passa a hora para quem está escalado
    naquele dia ou cria a alocação daquele dia.
  - **QR do chão de fábrica visível no topo de Workshop hours** (`QrPoster compact`: QR pequeno + Print / Download / Open), sem abrir
    Settings (que continua com o cartaz grande).
  - **"Is this your project?" (01/12/2026):** no ponto, o projeto agendado hoje aparece em destaque ("Your project today", nº grande,
    cliente, descrição, spindle) com "Start <fase>"; antes de ligar o relógio abre a confirmação "Is this your project?" (Sim, é meu /
    Não, voltar). Outros projetos do dia ficam atrás de "Not this one? Choose another project".
  - Supervisão pode **Liberar** um técnico de um serviço parado (aba Serviços; grava `released` no último apontamento,
    encerra a fase aberta como pausa) e corrigir "Fase concluída" no apontamento.
  - Aberto desde um dia anterior ou > 12 h ⇒ **para revisar** (nunca fechado com hora inventada); fora dos totais.
  - **Tela `#/timesheet` reorganizada POR PROJETO** (o engenheiro muda entre fases, o projeto fica): 3 abas por pergunta —
    **By project** (padrão, `ByProjectTab.tsx`: projeto → barra de fases + flag + engenheiros com horas de cada um (azul =
    trabalhando agora) + total; abre → fases com horas, engenheiros (horas por pessoa), início, conclusão → cada entrada/saída
    com corrigir; no celular, fases em blocos; filtros Abertos / Em trabalho / Aguardando alguém / Concluídos / Todos; busca;
    "Export all (by project)" e relatório por projeto quando concluído; "Liberar <técnico>" quando parado), **Live** (equipe
    agora; esqueceu de bater a saída aparece como "Forgot to clock out" + Corrigir, nunca como "em andamento") e **Timesheet**
    (apontamentos + exportar por funcionário). **Settings** (botão no topo, Drawer): Equipe & PINs, Fases, QR code.
    KPIs: Working now · Waiting for someone (abre By project filtrado) · Hours this week · To fix. Apontamento "para revisar"
    fica fora de todos os totais (`counted`). Abas antigas (Now/Jobs/Report/…) e `ReportTab.tsx` foram removidas.
  - Detalhes (mesmas regras de antes): Agora, Apontamentos (filtros,
    horas por fase, lançar/corrigir → `source: 'manual'` + `editedBy`), Serviços (fases ✓/em andamento/próxima, Liberar), Equipe & PINs, Fases (editáveis, ordem, ativa; **lixeira remove de vez** com confirmação — se houver apontamentos,
    eles também são apagados e o aviso diz quantos; `savePhases` remove as fases fora da lista e seus apontamentos),
    QR code (imprimir cartaz / baixar PNG; URL = origem do site + `#/clock`). Card do projeto mostra horas por fase.
  - **Relatório de horas por projeto** (`domain/hoursReport.ts`, botão `HoursReportButton`, `time.manage`): Excel com abas
    Resumo, Por_Fase, Por_Colaborador (colaborador × fase) e Apontamentos. **Só existe com o serviço concluído**
    (`reportCheck`: todas as fases ativas concluídas e nenhum apontamento aberto) — aparece em Serviços → Concluídos e no
    card do projeto. Não há relatório parcial: em andamento, conferir na tela. A aba `Horas_Oficina` da exportação geral
    também só traz serviços concluídos (o backup JSON continua completo).
  - **Status (flags)** (`jobFlag`/`workerStatus`, componente `FlowFlag`): serviço = Em andamento (alguém numa fase agora) /
    Aguardando próxima fase (iniciado, ninguém nele — mostra qual fase) / Pronto (todas as fases) / Não iniciado; técnico =
    Em andamento / Aguardando / Pronto (último serviço concluído — linha verde) / Sem serviço. Aba Agora lista a equipe
    com o flag na linha do nome; KPI "Aguardando próximo passo" abre Serviços filtrado; Serviços filtra por status.
  - **Aba Relatório** (`modules/timesheet/ReportTab.tsx`): projeto expansível → fases (duração, início, conclusão, técnicos) →
    cada entrada/saída. Filtros Concluídos / Em andamento / Todos; em andamento só confere na tela (sem exportação).
  - **Topo de Horas da oficina** (`ExportHoursActions`): "Exportar todos (por projeto)" = `exportAllProjectsReport`
    (Resumo projeto × fase + Apontamentos agrupados por projeto) e "Exportar horas por funcionário" (um ou todos,
    `exportEmployeeHoursReport`: Resumo, Por_Projeto, Apontamentos). Todos só com projetos concluídos.
  - Coleções `workPhases` e `timeEntries` são opcionais em backups antigos; `db.ensureDefaults()` cria as fases padrão.
    `ensureDefaults` renomeia `ph_7` Packing/Delivery → "Packaging & Delivery" e remove `ph_5` "Balancing" se só tiver apontamentos
    da demo (ids `te_<n>`). Excel: aba `Horas_Oficina`. Demo: PIN do ponto 1111 para todos.
- **Pedidos de compra do shop floor** (`domain/shopfloor.ts`, coleção `shopfloorRequests`, SF-xxxxx):
  - QR code no shop floor → `#/shop-request` (`modules/shopfloor/ShopRequestPage.tsx`), celular, sem login e sem aviso modal:
    **foto** (câmera; `lib/image.ts` reduz p/ JPEG ≤1024 px) → descrição → quantidade → fornecedor (sugestões do cadastro) →
    código do fornecedor — **todos obrigatórios** (`validateShopfloorField`) → revisão → nome + **PIN do ponto** (reusa `WhoStep`/
    `PinStep` do ponto) → "Request sent". Rascunho some após 3 min sem uso.
  - Logística/Master (`requisition.process`): página **Shop floor requests** (`#/shopfloor`, item próprio no menu, `ShopfloorPage` → `ShopfloorTab`): foto (ampliar), item,
    fornecedor/código, quem pediu; "Marcar como pedido" (nº da PO) / "Recusar" (motivo) / "Reabrir". QR/cartaz via
    `components/ui/QrPoster.tsx` (também usado no QR do ponto). Contador próprio no menu (`usePendingShopfloor`, só Logística/Master).
  - **Aging** (`shopfloorAge` em dias úteis sem ação, `agingBucket`): Novo 0–1 · Aguardando 2–3 · Virando prioridade 4–6 ·
    Urgente 7+; cards com cor/anel por faixa, contadores por faixa, pendentes ordenados do mais velho para o mais novo.
  - Excel: aba `Shopfloor_Requests` (sem foto). Backup: coleção opcional (backups antigos ok).
- **Portal do cliente / relatório do cliente** (`domain/portal.ts`, coleções `customers` e `projectUpdates`):
  - **Contas de cliente** (`#/customers`, rodapé do menu, `customers.manage` = Office/Master): nome do cliente (igual ao dos
    projetos — `normName`), usuário (minúsculas, único) e **senha de 6 dígitos gerada pelo sistema** (`portalPinHash`, sal = id),
    mostrada UMA vez (copiar), "Nova senha" invalida a anterior. Uma conta vê todos os projetos com o mesmo nome de cliente.
  - **Link por projeto**: `Project.portalToken` aleatório → `#/portal?p=<token>`; aba **Customer report** no projeto
    (`portal.review` = Office/Master): criar/copiar/desligar link, "Copiar mensagem para o cliente", abrir, **Ver como o
    cliente**, contas com acesso (aviso se não houver).
  - **Atualizações** (`ProjectUpdate`): `assessment`/`note` (Office, com fotos) e `phase` — **toda conclusão de fase no ponto**
    gera uma (horas da fase + fotos/nota opcionais pedidas no 2º toque de "Concluir fase", `PhotoPicker`). **Nascem `pending`;
    nada vai ao cliente sem "Approve & publish"**. Office edita texto/fotos, liga/desliga "mostrar horas", recusa (motivo
    interno), despublica. Contadores: aba (pendentes), item Projects no menu (`usePendingCustomerUpdates`), card do projeto.
  - **Portal** (`modules/portal/CustomerPortalPage.tsx`, sem login interno, sem aviso modal): usuário + senha de 6 dígitos;
    só entra se a conta estiver ativa e for do mesmo cliente do projeto; 5 erros ⇒ bloqueio de 15 min; sessão na aba, expira
    após 30 min parado. Mostra `buildPortalView` (só aprovadas: andamento = fases com atualização aprovada, linha do tempo
    com fotos ampliáveis, horas liberadas) e "Imprimir / salvar PDF". A mesma `CustomerReportView` é a pré-visualização do Office.
  - ⚠️ **Para clientes reais**: (1) precisa do modo nuvem (local = só no mesmo navegador); (2) no modo PIN da nuvem a chave anon
    lê toda a tabela `records` — antes de dar acesso a clientes, usar login por e-mail para a equipe e servir o portal por uma
    função do servidor (RPC `security definer`/Edge Function) que confere usuário+senha+token e devolve **só** `buildPortalView`
    (tabela própria de visões publicadas, sem acesso direto do anon), com bloqueio de tentativas no servidor; (3) fotos em
    base64 pesam no localStorage (~100–200 KB cada) — na nuvem, mover para o Supabase Storage.
- **Tela da TV** (`#/tv`, `#/tv?view=biweekly`, `modules/tv/TvBoard.tsx`): rota da equipe só leitura para a TV da oficina,
  sem login, sem aviso modal; dias (fim de semana estreito e acinzentado) × colaboradores ativos, hoje destacado, férias hachuradas, barra com anel verde
  + "● fase" quando o técnico está marcando horas naquele projeto; rodapé "Agora na oficina" (flags). Tudo em vh/vw
  (cabe numa TV 1080p sem rolagem); relógio a cada 20 s; recarrega sozinha a cada 6 h. Botão "Tela da TV" em Agenda & Rotas.
  **Modo quiosque** (`modules/tv/useKioskMode.ts`): 1º clique/tecla entra em tela cheia (navegadores exigem um gesto; aviso
  na tela até entrar), F alterna, cursor some após 3 s parado, Wake Lock mantém a tela acesa. `index.html` injeta
  `public/tv.webmanifest` (display fullscreen, landscape) em `#/tv` — instalar a página como app abre sem barra; demais
  rotas usam `public/app.webmanifest` (standalone).
- **Etapa 2 do roadmap — Embalagem e despacho (01/12/2026)** (`domain/dispatch.ts`, tela `#/dispatch` = **Dispatch** no grupo Purchasing,
  contador no menu = prontos para despacho, `dispatch.manage` = Logística/Master; Office só vê). A fase "Packaging & Delivery" saiu das fases
  com horas (migração única `packing-off` em `meta.migrations`; quem reativar, fica). Concluir a última fase da oficina **não arquiva** mais:
  o serviço fica `workshop_done` ("Workshop done — ready to dispatch"). `Project.dispatch` (`DispatchInfo`): Delivery Note, transportador,
  nº e link de rastreio (`trackingLink` monta para DHL/UPS/FedEx/DPD/Royal Mail/Parcelforce/TNT), data, embalado por, notas → etapa
  `dispatched`; **Mark delivered** (data + recebido por) → `delivered`, projeto arquivado, spindle `delivered` com data e valor faturado
  inicial = valor da cotação; "Undo delivered" desfaz. Card de Projects mostra o bloco Dispatch com "Track"; Excel ganhou a aba `Dispatch`.
  Concluir à mão (Office) não arquiva projeto com spindle (passa pelo Despacho); migração `archive-completed` agora roda uma vez só.
  Filtro "Active" de Projects = serviços abertos (inclui prontos/em trânsito). Meta ganhou `settings` (labour rate, margem, horas/dia —
  `getSettings`/`saveSettings`) e `migrations` (`once(id, fn)`).
- **Etapa 3 do roadmap — Montador de cotação (01/12/2026)** (`domain/quotes.ts`, `calendar/QuoteBuilderDrawer.tsx`, botão "Build quote from
  parts & hours" na seção Quotation da ficha): peças do projeto a custo de referência (`partUnitCost`: menor cotação válida do catálogo, senão
  último valor pago; sem preço = £0 com aviso) + margem; mão de obra = horas previstas por fase ativa × taxa. Taxa/margem/horas por dia em
  **Settings → Workshop rates** (`useWorkshopSettings`, padrão £85/h, 25%, 7,5 h; ajustáveis por cotação). "Use £X as the quote" grava valor,
  nº `QUO-AAMM-NNN` (`nextQuoteNumber`) se não houver, data e `quoteBuild` (resumo). **Print quote / PDF** abre o documento Weiss (itens,
  mão de obra por fase, total sem VAT, validade 30 dias). **Versões**: `quoteHistory` ganha uma entrada a cada mudança de nº/valor/situação
  (montador ou ficha; lista "Quote versions" na ficha). **Hub Financeiro lê a cotação do projeto** (`financeUnits`: spindle recebe a cotação do
  seu projeto; projetos com cotação e sem spindle entram como unidades "virtuais" que abrem o projeto). `updateProject` preserva do banco os
  campos cuidados por outras telas (dispatch, quoteBuild, quoteHistory, portalToken, archived) — a ficha pode estar aberta com cópia antiga.
- **Etapa 4 do roadmap — Ajuda no planejamento (01/12/2026)** (`domain/planning.ts`): `remainingForecastHours` (horas previstas das fases
  não concluídas; só avaliação enquanto não houver aprovação) ÷ horas por dia (Settings → Workshop rates) = `suggestedDays`; `partsEta` =
  previsão mais tarde das linhas de PO em aberto (+ peças ainda sem PO); `earliestStart` = hoje ou ETA das peças, em dia útil. Aba **Team**
  da ficha: caixa "Planning help" com horas → dias, ETA das peças, aviso vermelho se a produção está agendada antes das peças e
  **Use suggestion** (preenche início/fim). Arrastar um projeto na agenda usa a duração sugerida (sem previsão: 5 dias) e avisa (toast) se a
  produção começa antes da ETA. Workshop hours ganhou a aba **Forecast vs actual** (`forecastVsActual`/`phaseAccuracy`): por serviço
  (previsto, real, variação; em andamento = % usado) e precisão média por fase nos concluídos (inclui arquivados).
- **Tour guiado / Help (01/12/2026)** (`components/tour/Tour.tsx`): interruptor **Help** no topo de todas as telas (`HelpToggle`,
  também "Guided tour" no rodapé do menu) liga/desliga 12 cartões flutuantes que seguem o fluxo (chegada → etapas → card → agenda →
  ponto/QR → cotação/aprovação → compras → logística → produção). Cada passo navega para a tela e destaca `[data-tour="…"]` (recorte
  escuro + anel); sem o elemento (perfil/celular) o cartão fica no centro com o mesmo texto. Celular: cartão como folha embaixo. Setas ←/→,
  Esc fecha. Textos em `tour.steps.*` (en/pt/de). Para um novo passo: `data-tour` no elemento + entrada em `STEPS` + textos.
- **Ficha do projeto: um botão para destravar** (`ProtectedGroup` / `ProtectedUnlockButton` em `ProtectedInput.tsx`): dentro do grupo os
  campos travados não têm botão próprio; "Edit locked fields" no rodapé pede UMA confirmação e libera todos (nº, cliente, spindle, PO do
  cliente, cotação); "Lock again" trava de novo. Outras telas (spindle, cliente) seguem com o botão por campo.
- **Módulos liga/desliga (01/12/2026)** (`app/modules.ts`, `settings/ModulesSection.tsx`, só Master em Data & Backup → **Modules**;
  guardado em `meta.settings.modules`, compartilhado no modo nuvem). Núcleo sempre ligado: Schedule & Routes, Projects, Employees,
  Settings e TV. Opcionais (**padrão = desligados**, foco atual só na agenda): `timesheet` (Workshop hours + `#/clock` + horas
  previstas/Planning help + PIN do ponto), `purchasing` (POs + aba Materiais + indicador de materiais no Gantt + KPIs de materiais),
  `shopfloor` (`#/shopfloor`, `#/shop-request`), `extensions`, `dispatch`, `financial` (Hub, Quotation/PO do cliente/spindle na ficha,
  Receive unit, etapas), `customers` (desligado ⇒ cliente do projeto em texto livre, sem exigir cadastro), `portal`. Desligado = some do
  menu (`navSections(role, on)`/`footerItems`), a rota mostra `ModuleOff` (públicas: "não está em uso"), as seções somem das fichas,
  o tour pula os passos (`module` em `ALL_STEPS`). `#/shop` vale se ponto OU pedido de material estiver ligado. **Nada é apagado.**
  Ao criar algo novo ligado a um módulo: use `useModules()` (UI) / `isModuleOn()` (domínio).
- **Navegação** (`components/layout/nav.ts`): menu em seções por prioridade do perfil (`navSections`) — **Operations**
  (Schedule & Routes, Projects, Workshop hours) · **Purchasing** (Purchase Orders, Shop floor requests, Extensions) ·
  **Finance** (Financial Hub). Logística vê Purchasing primeiro e entra em `/purchase-orders` (`homeRoute`, aplicado no login
  quando não há deep-link); Office/Master veem Operations primeiro e entram na Agenda. Colaboradores fica no rodapé, junto de
  Dados & Backup e Tema escuro.

- **Hub Financeiro** (`domain/financial.ts`, permissão `financial.edit` = Master e Office; Logística só lê):
  - Valor faturado de uma unidade entregue = `invoicedValue`, senão `quotedValue` (avisado na aba Entregas).
  - "Em aberto / pendente" = valor cotado de unidades aprovadas e ainda não entregues (approved/in_repair/testing);
    o hint soma as cotações enviadas aguardando decisão.
  - Taxa de aprovação = aprovadas ÷ (aprovadas + recusadas) — pendentes/enviadas não entram.
  - Forecast ponderado = valor estimado × probabilidade; KPI soma itens com data prevista entre hoje e +3 meses.
  - Gráfico: barras agrupadas por mês (−5 a +6), uma única escala (moeda). Realizado = faturado pelo mês de entrega;
    forecast = ponderado pelo mês previsto. Cores `--series-actual`/`--series-forecast` (validadas p/ CVD e contraste
    nos dois temas), legenda + tooltip + alternativa em tabela.
  - Ranking: por faturado, desempate por nº de unidades; mostra carteira em aberto e forecast ponderado do cliente.
  - Formulário: cotação aprovada sugere status "Aprovado"; recusada → "Recusado"; status "Entregue" preenche data e valor faturado.

- **Exportação Excel** (`domain/dataExchange.ts`, todos os perfis): abas `Colaboradores`, `Agenda_Rotas`, `Ordens_Compra`,
  `Itens_PO`, `Spindles`, `Forecast` + `Materiais_Projeto`, `Requisicoes`, `Extensoes`, `Fornecedores`, `Catalogo`,
  `Ferias_Ausencias`. Abas e cabeçalhos **em inglês** (Employees, Schedule, Purchase_Orders, PO_Lines, … Workshop_Hours; independem do idioma da tela); datas como datas do Excel (testado
  em fusos BR/UK/DE); inclui derivados (totais, ponderado, dias úteis, qtd. recebida). `xlsx` é carregado sob demanda
  (import dinâmico); no build de arquivo único (`SINGLE_FILE=1`) o import é embutido.
- **Backup/Restore JSON** (somente Master): `{ app, schemaVersion, exportedAt, data }`. `checkBackup` valida JSON, app,
  versão do schema (precisa ser igual), presença de todas as coleções, campos obrigatórios por coleção, IDs únicos,
  referências (alocações, ausências, requisições, PO/spindle) e existência de Master ativo; mostra prévia com contagens
  antes de substituir tudo. Se o usuário logado não existir no backup, a sessão é encerrada.

## Modo nuvem (Supabase) — Fase 6

- **Login na nuvem (`EMAIL_AUTH` em `cloud/runtime.ts`):** padrão = **PIN** (usuários na coleção `users` de `records`,
  acesso ao banco pela chave anon — exige `supabase/team-pin-mode.sql`; `db.ensureUsers()` cria Master/Logística/Office
  no 1º acesso). `VITE_AUTH_MODE=email` = Supabase Auth + `profiles` (descrito abaixo).
- **Ativação:** `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` ⇒ `CLOUD = true`. Sem elas, modo local (localStorage + PIN),
  usado também na página de demonstração.
- **Esquema** (`supabase/schema.sql`): `profiles` (1 por conta do Auth; trigger cria; primeira conta = master, demais
  `pending`) e `records(collection, id, data jsonb)` — um documento por entidade, espelhando os repositórios.
  RLS: `my_role()` (perfil ativo e não pendente) é exigido para ler/gravar `records`; só master altera `profiles`.
  Realtime publicado para as duas tabelas.
- **Sincronização:** os repositórios continuam **síncronos** para o domínio/UI. `RemoteRepository` mantém cache,
  aplica escrita otimista e envia via `SyncQueue` (agrupa por coleção; a última versão de cada id vence; falha ⇒
  devolve à fila e tenta de novo com backoff 1s→30s; evento `online` força envio). Eventos remotos de ids com
  gravação pendente são ignorados (a versão local mais nova prevalece). Conflito entre usuários: último a gravar vence
  por registro. `replaceAll` envia só a diferença. Comparação com JSON de chaves ordenadas (jsonb reordena chaves).
- **Nada se perde no celular / telas sempre atualizadas (18/11/2026):** a fila de envio fica **guardada no aparelho**
  (`spindleops:cloud-pending`, inclui o lote em envio); se a página fechar ou o celular bloquear antes de enviar, ela é retomada na
  próxima abertura (`syncQueue.resume()` após conectar) e reaplicada por cima da carga da nuvem (`hydrate(items, pendentes)`).
  Ao sair da tela (`pagehide`/`visibilitychange`) tenta enviar na hora. **Ressincronização** (`resyncCloud` em `connect.ts`): o tempo
  real não entrega o que aconteceu com a conexão caída, então recarrega tudo ao reconectar o tempo real, ao voltar para a aba
  (> 5 s fora), no evento `online` e a cada 2 min com a tela visível (TV/PC do escritório). O ponto mostra no "registrado" se foi
  **salvo no sistema**, **enviando** ou **sem conexão (guardado no celular)** e espera até 30 s enquanto envia.
- **Boot:** `CloudGate` → sessão do Supabase → perfil (pendente/inativo ⇒ tela "Aguardando liberação") → `connectCloud()`
  (carga de tudo + tempo real) → `setSessionUser`. Logout encerra a sessão no Supabase e recarrega.
- **Usuários na nuvem:** sem PIN; contas criadas por "Criar conta"; Master define perfil/ativo. Backups não substituem
  contas (`ProfilesRepository.replaceAll` é no-op) e a checagem "Master ativo" do backup não se aplica.
- **Base vazia:** `EmptyCloudBanner` oferece "Restaurar backup" ou "Carregar demonstração" (autorias da demo passam para
  o usuário atual). Metadados em `records` coleção `_meta`.
- **Indicador:** `SyncIndicator` (Sincronizado / Salvando / Sem conexão / Erro: tentando de novo / Reconectando).
  Status do tempo real via `useSyncExternalStore` (evita perder o "conectado" entre render e efeito).
- **Testes:** com `VITE_FAKE_CLOUD_URL` o app usa `devBackend.ts` contra um servidor simulado que imita Auth + RLS +
  Realtime (SSE) — validado: cadastro/pendente/liberação, tempo real entre 2 usuários, falha de rede e reenvio.

## Plano de fases

- [x] **Fase 1** — Setup, CLAUDE.md, layout/navegação, tema claro/escuro, modelos TS, persistência + seed, módulo Colaboradores.
- [x] **Fase 1.5** — Internacionalização pt-BR / en-US / de-DE.
- [x] **Fase 2.1** — Cronograma de projetos (Gantt) com dias úteis, férias bloqueando a linha, arrastar/redimensionar,
      materiais por projeto com geração de PO de compra e confirmação de recebimento (substitui a agenda diária).
- [x] **Fase 2** — Agenda & Rotas: visões Semanal / Quinzenal / Mensal / Grade Colaborador×Dias; filtros (colaboradores, status);
      drag-and-drop (entre dias e entre colaboradores na grade); ordem de paradas; link Google Maps multi-paradas;
      detecção/destaque de conflitos de horário em tempo real.
- [x] **Fase 3** — Ordens de Compra (+ fornecedores, catálogo com cotações e último valor, demanda compartilhada,
      checklist de prontidão dos projetos): cabeçalho, line items dinâmicos, totais automáticos, linhas atrasadas em vermelho,
      anexos (PDF da PO / invoice / outros), mini-dashboard (POs abertas, entregas em 7 dias, linhas atrasadas).
- [x] **Fase 3.1** — Processo de compras (requisição → PO do SAP → GR), usuários com perfis Master/Logística/Office.
- [x] **Fase 3.2** — Botão/assistente de nova requisição, extensões de material SAP (tela própria), revisão do inglês e plurais.
- [x] **Fase 4** — Hub Financeiro: spindles/motores, cotações + taxa de aprovação, entregues no mês (filtro mês/ano),
      forecast ponderado, KPIs, gráfico Realizado vs. Forecast, ranking de clientes.
- [x] **Fase 6** — Modo nuvem (Supabase): login e-mail/senha, perfis com liberação pelo Master, dados compartilhados,
      tempo real, fila offline com reenvio, RLS.
- [x] **Fase 5** — Navegação cruzada Agenda↔PO↔Spindle, exportação Excel multi-abas
      (`Colaboradores`, `Agenda_Rotas`, `Ordens_Compra`, `Itens_PO`, `Spindles`, `Forecast`), backup/restore JSON
      com validação, revisão final de UX e build de produção.

> **Walkthrough das telas** (conexões, redundâncias e ajustes priorizados): `docs/WALKTHROUGH.md` (17/11/2026).
> Ajustes do walkthrough FEITOS em 17/11/2026 (ver seção "Ajustes do walkthrough" abaixo).

## Ajustes do walkthrough (17/11/2026)

- **Cadastro único de clientes** (`domain/clients.ts`, coleção `clients`, tela `#/customers` = **Customers**, rodapé, todos os perfis
  veem; Office/Master editam): nome (único), nº da conta, razão social, VAT, contato/e-mail/telefone, **endereço de cobrança** e
  **endereço de ENTREGA** (pode ser igual; se diferente: endereço + contato + telefone + instruções). Tudo obrigatório
  (`validateClient`). Cliente salvo fica travado — "Edit customer data" → confirmação. `DeliverTo` (bloco âmbar "Deliver to")
  aparece no card de Customers, na ficha do projeto e no card de Projects (é o que a Logística usa). Projetos/spindles/forecast/
  contas do portal guardam `clientId` + nome copiado (`propagateName` ao renomear). Projeto e spindle **exigem cliente
  cadastrado** (`clients.validation.notRegistered`); forecast só sugere (prospecção). Aba "Portal access" no cliente (logins).
  Migração (`migrateClientsAndCustomerPOs` em `ensureDefaults`): cria clientes dos nomes existentes (demo = `demoClients`, dados
  **TBC** porque são clientes reais — nada inventado; marcados `incomplete`) e liga `clientId`. Excel: aba `Customers`.
- **PO do cliente = uma por projeto** (`Project.customerPoRef/customerPoDate/customerPoValue`, os três `ProtectedInput`). POs de
  venda (`kind: 'sales'`) saíram de Purchase Orders (lista/novas só `purchase`; PO de venda antiga abre com aviso "legacy");
  migração copia nº/data/valor da PO de venda ligada para o projeto. Spindle mostra a PO do projeto (só leitura). Dossiê usa os
  campos do projeto.
- **Horas manuais** (`TypeToConfirm`, estilo GitHub): lançar/corrigir/excluir apontamento exige **motivo** + digitar
  `nome/nº-do-projeto` (ex.: `dave/1000BKXA`). Aviso no formulário: horas devem vir dos engenheiros pelo ponto.
- **Histórico de mudanças por projeto — só Master** (`data/audit.ts`, coleção `auditLog`, permissão `audit.view`): proxy nos
  repositórios de `clients, projects, assignments, timeEntries, projectUpdates, requisitions, shopfloorRequests, purchaseOrders,
  spindles` grava data/hora, quem (usuário; no ponto/QR = engenheiro "(time clock)"; automático = System), ação e
  "campo: antes → depois" (listas com id: + / − / alterado; fotos só contagem). Liga ao projeto por `projectId`, materiais→PO,
  `spindleId`, `clientId`. Fora: carga de backup/demo e migrações (`withoutAudit`). Máx. 5000 entradas. Aba **History** na ficha
  do projeto (busca, copiar texto, baixar .txt) e botão no card de Projects.
- **Status automático pelas fases** (`syncWorkflowStatus` após start/stop/save do ponto): 1º apontamento ⇒ projeto In progress e
  spindle In repair; fase de teste ⇒ spindle Testing; todas as fases ⇒ projeto Completed. Só para frente; entrega/fatura = Office.
- **Agenda mostra o real**: barra com "● fase" (verde pulsando = alguém agora; contorno = aguardando próxima fase).
- **Shop floor → PO de verdade**: pedido ganha passo 6 "Para qual serviço?" (projeto ou uso geral/estoque); "Mark as ordered"
  abre formulário (fornecedor cadastrado, nº PO SAP, preço, previsão) e cria/completa a PO de compra; com projeto, o item vira
  material do projeto ligado à linha (prontidão, GR, último valor pago).
- **QR único do chão de fábrica** `#/shop` (`ShopHubPage`): "Log my hours" (`#/clock`) / "Request material" (`#/shop-request`);
  os cartazes de QR (Workshop hours → Settings e Shop floor requests) apontam para ele.
- **Arquivo de projetos** (`Project.archived/archivedAt`, `isArchived`): concluído (pelo Office ou pelas fases do ponto) ⇒
  arquivado automaticamente; some da Agenda, TV e Workshop hours (By project) e vai para a seção **Archive** no fim de Projects
  (exportar horas, abrir a ficha). **Restore** = `TypeToConfirm` digitando o nº do projeto → `archived: false` (não volta a arquivar
  sozinho; "archive" manual em `scheduleService.archiveProject`). Migração: concluídos existentes vão para o arquivo uma vez.
- **Projects**: "New project" e "Edit project" abrem a mesma ficha da Agenda na própria tela. **Employees**: PIN do ponto na ficha.
  Telefone sem máscara BR. **Office** vê em Purchase Orders só *Requisitions* e *Readiness*.

## Ideias para o futuro

> Lista combinada com o usuário (17/11/2026), em ordem de prioridade sugerida. A nº 3 virou o **Portal do cliente** (feito — ver "Portal do cliente").

1. **Nuvem de verdade (Supabase)** — sem ela os dados ficam no navegador de cada aparelho (shop floor, Office × Logística,
   horas e portal do cliente não funcionam entre pessoas). Código pronto; falta projeto Supabase + variáveis na Vercel.
2. **Avisos automáticos** (e-mail / Teams / push): novo pedido do shop floor ou requisição → Logística; pedido "Urgent" no
   aging → Master; PO criada/recusada → quem pediu; material que vai atrasar o projeto → Office.
3. **Relatório de inspeção / portal do cliente** (ver seção própria quando implementado).
4. **Custo real e margem por serviço**: horas × taxa + materiais vs faturado; horas cotadas × gastas.
5. **Histórico por nº de série**: retornos, peças trocadas, garantia (alerta de retorno dentro da garantia).
6. **Cotação montada no app** (catálogo + horas estimadas por fase → PDF; aprovada ⇒ projeto + requisições prontos).
7. **Estoque de bancada** com mínimo → sugere requisição; GR alimenta entrada.
8. **Painel "Hoje" por perfil** como tela inicial.
9. **Histórico de alterações dos dados-chave** (quem mudou nº de série/cliente/nº do projeto, quando, valor anterior).
10. **Fotos e documentos no projeto** (chegada, desmontagem, entrega, laudo, certificado).
11. **Página de acompanhamento para o cliente** (fase atual do reparo) — coberta pelo portal do cliente.
12. **Backup automático diário** + **offline-first** (abaixo).
13. **Secondary work** (pedido em 18/11/2026, para depois): atividade secundária na agenda para quando alguém precisa fazer outra
    coisa, já que um projeto só aceita uma pessoa por vez e cada pessoa um projeto por vez.

- **Servidor próprio (on-premise):** Supabase self-hosted (Docker) numa VM Linux da empresa (4 vCPU / 8 GB / 100 GB SSD),
  HTTPS com certificado interno, porta 443 + WebSocket liberados, VPN para acesso externo, backup diário fora do servidor.
  O app não muda: só `VITE_SUPABASE_URL` aponta para o endereço interno. Entregável sugerido: pacote `deploy/onprem/`
  (compose com Supabase + app + HTTPS, script que gera segredos, script de backup, guia PT/EN para a TI).
- **Offline-first (PWA):** app instalável, cópia local em IndexedDB, fila de alterações persistida no aparelho,
  aviso de alterações pendentes e de conflitos.
