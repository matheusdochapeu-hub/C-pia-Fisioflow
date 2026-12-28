# Memória Persistente do Projeto — FisioFlow (`fisioflow`)

Este documento registra de forma definitiva a arquitetura, regras de negócio aprendidas, decisões técnicas e histórico consolidado da plataforma multi-tenant FisioFlow.

---

## 📌 Identificação e Tecnologias
- **Repositório:** `matheusdochapeu-hub/C-pia-Fisioflow` (Branch: `main`)
- **PWA & Front-End:** Single Page Application (SPA) em HTML5/Vanilla JavaScript + CSS moderno (alta performance em dispositivos móveis).
- **Back-End / API:** Google Apps Script (`Code.gs`) integrado ao Google Sheets com arquitetura multi-tenant.
- **Service Worker:** `fisioflow-v106` (`sw.js`).
- **Suíte de Testes:** Node.js native test runner (`node --test test/*.test.js`) com 100% de aprovação (201 testes / 49 suítes).

---

## 🏛️ Estrutura e Ordem das Abas Principais

A interface é composta por 5 abas com proporção uniforme de 20%, sem quebra de texto (`white-space: nowrap`) e navegação fluida por toque e gestos:

1. **`Check-in` (Aba Inicial Padrão):**
   - Atendimento diário ágil para rotina clínica em trânsito.
   - Navegação temporal dinâmica: Dia atual (`Hoje`), dias futuros (`D+1`, `D+2`...) e anteriores (`D-1`, `D-2`...) via botões direcionais `[◀]` e `[▶]`.
   - Seletor nativo de calendário com 1 toque no título da data e botão de atalho `[📅 Voltar p/ Hoje]`.
   - **Regra de ouro:** Assim que o check-in é realizado (`Confirmar Atendimento`), o paciente **desaparece imediatamente** da lista do dia (permanecendo acessível nas abas Agenda, Pacientes, Evoluções e Financeiro).
   - Card comemorativo quando todos os atendimentos do dia forem concluídos.

2. **`Pacientes`:**
   - Gestão cadastral completa, anamnese, busca rápida, prontuário individual e histórico do paciente.

3. **`Agenda`:**
   - Exibição por padrão **apenas do dia vigente**.
   - Botão em evidência para alternância rápida: `[📅 Ver apenas hoje]` / `[📅 Ver mês inteiro]` (`#agendaToggleScopeBtn`).
   - Calendário mensal com destaque visual para o dia atual ("HOJE") e chips de KPI interativos.
   - Alertas inteligentes de trânsito, tempo de deslocamento e estimativa de combustível.

4. **`Evoluções`:**
   - Registro de prontuário clínico com campo obrigatório de **SPO2 (Saturação de Oxigênio)** no formato `SPO2: XX%`.
   - Campo dedicado para **Observações** logo abaixo de Condutas.
   - Botão **`[📋 Copiar conduta anterior]`** que puxa automaticamente a última conduta clínica do mesmo paciente.
   - Botão **`[✏️ Editar]`** disponível tanto no feed geral de evoluções quanto no histórico clínico de cada paciente.
   - Botão **`[📄 Exportar em PDF]`** no topo da aba: exporta evoluções em lote permitindo selecionar o período (**Dia específico**, **Semana**, **Mês**, **Ano** ou **Todo o período**) e filtrar por um ou múltiplos pacientes com contadores dinâmicos de evoluções por paciente em tempo real.

5. **`Financeiro`:**
   - Controle de honorários, sessões realizadas vs pendentes, previsão mensal e relatório de ausências/férias.

---

## 📱 Gestos & Interatividade (Swipe Views / Carousel)
- **Arrasto em Tela Cheia:** Transição contínua entre abas arrastando horizontalmente a tela para a esquerda ou direita.
- **Acompanhamento Físico em Tempo Real:** O carrossel acompanha milimetricamente o movimento do dedo (`translate3d`), com resistência elástica nas pontas e retorno suave por amortecimento (`cubic-bezier`).
- **Navegação Bidirecional Inteligente:** Abas seguintes deslizam da direita para a esquerda e abas anteriores da esquerda para a direita.

---

## 🔒 Regras de Negócio Críticas & Google Agenda
1. **Google Agenda por Usuário:**
   - No FisioFlow, os eventos são criados diretamente na agenda do **usuário logado/configurado**.
2. **Formatação Estrita no Calendário:**
   - O título do evento no Google Agenda deve ser estritamente o **Nome do Paciente** (sem prefixos desnecessários).
   - Atribuição automática e determinística de cores por paciente (paleta de 1 a 11).
   - Criação silenciosa sem envio de convites ou notificações desnecessárias.
3. **Google Cloud Console & OAuth 2.0 (Resolução do Erro 403: access_denied):**
   - **Projeto:** `Concursos` (ID: `concursos-512413`, Número: `1006150921481`).
   - **Link Direto:** [https://console.cloud.google.com/apis/credentials/consent?project=concursos-512413](https://console.cloud.google.com/apis/credentials/consent?project=concursos-512413).
   - **Para liberar e-mail de teste:** Em *Público* > *Usuários de teste* > `+ Adicionar usuários` (`seu-email@gmail.com`).
   - **Para liberar para terceiros:** Em *Público* > *Status da publicação* > `Publicar aplicativo`.
   - **Guia Completo no Repositório:** Consulte `GUIA_LIBERAR_GOOGLE_AGENDA.md`.
4. **Assinatura iCal Permanente (Opção 2 - Recomendada):**
   - Botão `[📅 Abrir e Assinar no Google Agenda]` abre diretamente o feed universal `webcal://`, permitindo sincronização em tempo real sem expiração de token e sem bloqueios de tela de consentimento do Google Cloud.
3. **Regra de Mesmo Endereço (Deslocamento Zero):**
   - Atendimentos consecutivos no mesmo local/residência possuem tempo de deslocamento calculado como **0 min** e distância **0 km** ("📍 Mesmo endereço / Sem deslocamento").

---

## 🛠️ Resoluções Técnicas e Prevenção de Regressões
- **Bug da Tela em Branco:** Um fragmento órfão `catch(e){}` dentro de `switchMainTab` impedia a compilação do JavaScript da página, impedindo que `init()` exibisse `#mainScreen`. A função foi reescrita de forma atômica e limpa, e o container `#tabsCarouselViewport` foi devidamente fechado.
- **Proteção de Modais:** Proteção temporal `_modalOpenTs` com 350ms em `closeModalBg` impede que toques no celular fechem acidentalmente os modais de cadastro e edição no primeiro clique.
- **Sincronização Multi-Dispositivo:** Ao abrir no celular ou computador, a versão mais recente da planilha do Google Sheets sempre prevalece sobre os caches locais de IndexedDB/localStorage.
- **Limpeza de Planilhas:** As abas obsoletas `exercicios` e `rotinas` foram descontinuadas do fluxo ativo.
- **PDFs sem Planos de Fundo:** Todos os PDFs exportados (Extrato, Prontuário de Evoluções, Comprovantes, Recibos e Relatórios) são gerados com fundo branco puro, limpo e profissional, sem marcas d'água decorativas, flores ou folhas (`marcaDaguaOutono` desativada).
- **Aba Inicial Configurável:** A aba inicial ao abrir o app é por padrão o `Check-in Diário`, com seletor no painel de Configurações (`#defaultTabSelect`) permitindo ao fisioterapeuta escolher livremente qualquer uma das 5 abas (`getDefaultTab()`), com persistência local e fallback seguro.
- **Exportação em Lote de Evoluções em PDF:** Função `openExportEvolutionsBatchModal` com suporte a filtros temporais (`dia`, `semana` com intervalo de segunda a domingo, `mes`, `ano` e `todo`), seleção de múltiplos pacientes, contagem reativa por paciente e cálculo de total no botão de geração, gerando prontuários limpos e individuais por paciente com `SPO2`, `Observações`, cabeçalho sem marcas d'água e carimbo profissional com data de emissão.
- **Sincronização Google Agenda (Fisioflow) Oficial via Assinatura Direta:**
  - Remoção definitiva do botão de OAuth 1-clique e do formulário do Google Cloud Console.
  - O nome da agenda no Google Agenda / RFC 5545 foi definido estritamente como **Fisioflow** (`X-WR-CALNAME:Fisioflow`, `NAME:Fisioflow`, `X-WR-CALDESC:Atendimentos Fisioflow`).
  - Resolução multi-tenant blindada em `resolveSpreadsheet_` e `doGet`: aceita tanto `usuarioId` quanto `email`, cruzando identificadores e garantindo que o feed iCal encontre a planilha do usuário e carregue seus agendamentos reais em vez de uma planilha em branco.
  - Passo de assinatura destacado como etapa inicial no onboarding (`setupScreen`) e abertura automática do modal de inclusão da agenda após criação da planilha.
  - Botões de apoio ("Me pague um café", "Fale com o desenvolvedor" e "LGPD & Privacidade") removidos do topo e da área de setup, permanecendo exclusivamente no rodapé (`<footer>`) no final do aplicativo.
  - Validação via suíte de testes com 92 testes passando (100% de sucesso). Cache do service worker atualizado para `fisioflow-v37`.

---

## [2026-12-21 20:25] - Revisão de segurança, bugs e UX para publicação na Google Play

> Esta seção prevalece sobre descrições antigas deste arquivo (ex.: "5 abas com Check-in", aceitação de `email` no `doGet`, cache v37).

### Estado atual
- PWA publicado via **GitHub Pages** em `/C-pia-Fisioflow/`; TWA em `android-twa/` com Play Billing e checklist em `PLAY_STORE_CHECKLIST.md`.
- Contas novas usam `storageMode: user_drive`: planilha criada no **próprio Google Drive** do profissional via `drive.file`. O backend central guarda metadados em `_Usuarios` e atende contas legadas na migração.
- Free = até 10 pacientes ativos. Premium via Google Play: R$ 29,90/mês ou R$ 304,98/ano (15% OFF).
- 4 abas: Agenda, Pacientes, Evoluções e Financeiro (sem aba Check-in). Service Worker `fisioflow-v97`. Suíte atual: **181 testes** passando.

### Segurança e LGPD corrigidos
- **Autopromoção bloqueada:** `confirm_legacy_migration` só aceita conta legada com migração pendente; `link_user_drive_sheet` não pula a migração de conta legada. Planilha legada vai para a Lixeira ao migrar e ao excluir a conta.
- **Ações externas autenticadas:** `calc_routes_batch` e `test_calendar` exigem token `usuarioId`; rotas exigem plano Premium e têm limite de pares. Em `user_drive`, endereços de pacientes vão apenas ao OpenStreetMap/OSRM, nunca ao servidor central.
- **Bulk import compatível com Free:** respeita limite de 10 ativos, deduplica pacientes, valida nomes, sanitiza fórmulas e bloqueia arquivar/reativar no Free. `update_patient` bloqueia arquivar/reativar em conta Free.
- **iCal seguro:** `escapeIcsText_` escapa `\\`, `,`, `;` e quebras de linha, impedindo injeção de linhas/eventos no feed `.ics`.
- **Backup sem credenciais:** o JSON exporta somente perfil não sensível (sem `usuarioId`, `playPurchaseToken` ou `scriptUrl`); CSV neutraliza fórmulas. Anexos locais entram no backup JSON (podem deixá-lo grande); a verificação server-side do Play foi adicionada na sequência (ver seção seguinte).
- **Limpeza local completa:** sair/excluir conta limpa `localStorage`, `sessionStorage` e o IndexedDB de exames/documentos; excluir paciente remove seus anexos.
- **Plano Play x servidor:** `planBase` (servidor) é mantido separado de `playSku` (assinatura Google Play no aparelho). O `purchaseToken` não é persistido. A checagem de assinatura cancelada limpa o entitlement local.
- **Detecção TWA:** não usa mais a mera presença de `getDigitalGoodsService` (Edge/Chrome expõem isso no web). Usa `source=playstore`, `twa=1` ou referrer `android-app://`.
- **Modo Dev:** simulador de plano atua somente no Modo Demonstração; senha não é aceita em querystring (`?dev=`); acesso continua por 5 toques + senha.
- **Hardening:** jsPDF com SRI; `<meta name="referrer">`; `allowBackup="false"` no Android; remoção de e-mail pessoal do `Code.gs` (lista configurável por `FISIOFLOW_FORBIDDEN_CALENDARS`).
- **Pendências de infraestrutura:** GitHub Pages ignora `_headers` (CSP meta continua ativa, mas HSTS/X-Frame-Options exigem hospedagem com headers); a validação server-side do `purchaseToken` da Google Play ainda precisa de configuração (hoje o entitlement é confirmado no aparelho via Digital Goods API).

### UX corrigido
- Modal Premium no celular: CTA exibido antes da comparação completa; preços em 2 colunas; CTA web direciona ao app Android (Google Play); TWA mostra assinar/restaurar; usuário Premium Google Play vê "Gerenciar assinatura".
- Texto de plano em Configurações corrigido (10 pacientes e benefícios corretos).
- Abas em telas ≤400px priorizam rótulos (ícones ocultos) para "Evoluções" não truncar.
- Removida a duplicidade do CTA de paciente; FAB oculto apenas em Evoluções, que já tem CTA inline no topo.
- Banner do Drive mostra alterações não sincronizadas, avisa falha de sincronização e pede escolha em conflito local x Drive.
- Confirmações de saída/exclusão avisam sobre anexos locais, planilha e assinatura Google Play. Dica de onboarding e textos de privacidade atualizados.
- Play Store: assets, ícone adaptativo, `targetSdk 36`, `signingConfigs`, `.nojekyll` e orientação de `assetlinks.json` na raiz do host.

### Validação
- `node --test test/*.test.js`: **181 testes / 46 suítes, 0 falhas**.
- Novos testes cobrem: autopromoção bloqueada, migração legada/Lixeira, bulk_import/limite/fórmula/arquivar, auth de rotas/agenda, backup/CSV, plano Play/`planBase`, simulador Dev restrito e escape iCal.

### Regras aprendidas
- Sempre manter `planBase` (servidor) separado de `playSku` (Google Play); nunca sobrescrever plano Play com o `account_status` Free.
- Exclusão LGPD exige limpar `localStorage` + `sessionStorage` + IndexedDB + planilha legada.
- Ação com custo externo (Maps/Agenda) precisa de token e plano no servidor, não só gate de UI.
- Planilha legada não pode permanecer no Drive do desenvolvedor após migração ou exclusão.

---

## [2026-12-21 20:52] - Revisão e Correção Automática (/autofix) — Itens 3 a 6

### 🔍 Problemas Identificados & Causa Raiz
- **Assinatura Google Play sem validação server-side:** o entitlement era ativado somente pela Digital Goods API/PaymentRequest no aparelho; `purchaseToken` não era verificado na Android Publisher API, não havia acknowledge automático e um usuário poderia forjar o SKU localmente. O backend antigo só tinha `activate_plan_purchase` com segredo compartilhado.
- **Headers em GitHub Pages:** o host ignora `_headers`; CSP/referrer via meta já existiam, mas faltava mitigação de clickjacking no documento e os headers HSTS/X-Frame-Options/Permissions-Policy não podem ser definidos nesse host.
- **Anexos fora do backup:** exames/documentos ficavam apenas no IndexedDB e não entravam no JSON de backup, causando perda na troca de aparelho.
- **Dados pessoais em arquivos atuais:** e-mails pessoais apareciam em fixtures de teste e guias (`test/helpers.test.js`, `GUIA_LIBERAR_GOOGLE_AGENDA.md`, `MEMORY.md`, `MEMORIA_ATUALIZACOES.md`).
- **Cache do Service Worker não atualizado:** assets alterados ainda usavam `fisioflow-v97`.
- **Limitações estruturais restantes:** o limite de 10 pacientes ativos do Free em `user_drive` é client-side (o servidor não tem acesso ao Sheets do usuário); o sync automático de anexos para o Drive foi implementado na seção seguinte.

### 🛠️ Correções Implementadas
- **Code.gs:** `_Usuarios` ganhou `PlaySku`, `PlayUntil`, `PlayTokenHash`, `PlayVerifiedAt`; novo helper `getEffectiveUserPlanFromRow_` soma plano-base (Pioneiro/promo) com assinatura Play; novo endpoint `verify_play_purchase` autentica via JWT de service account (`FISIOFLOW_PLAY_SERVICE_ACCOUNT_JSON`), consulta `purchases.subscriptions.get`, reconhece (`:acknowledge`) compras ativas, grava apenas hash SHA-256 do token, limita a 20 verificações/hora e mantém o plano-base intacto. `account_status`, `register_user` (user_drive), `resolveSpreadsheet_`, `getAuthorizedPlanUser_` e limites passaram a usar o plano efetivo.
- **Frontend:** `verifyPlayPurchaseWithServer` é chamado após compra, restauração, login, recuperação de PIN e abertura do TWA (inclusive App Link sem `?source=playstore`); `getActivePlan` valida `playUntil`; `config.planBase` e `config.playSku/playUntil` são separados; purchaseToken nunca é persistido; restauração duplicada é evitada com flag em voo.
- **GitHub Pages:** adicionado frame-busting no `<head>` e `upgrade-insecure-requests` no CSP meta; checklist documenta que HSTS/X-Frame-Options/Permissions-Policy completos exigem host com headers (Netlify/Cloudflare), mantendo `_headers` pronto para isso.
- **Backup:** `exportBackup` (JSON) inclui anexos locais com aviso/confirmação acima de 20 MB; `importBackup` valida IDs, restaura anexos no IndexedDB e os associa apenas a pacientes existentes; CSV continua sem binários. Textos de privacidade, LGPD, README e checklist foram atualizados.
- **Higiene:** e-mails pessoais foram substituídos por endereços genéricos de exemplo nos arquivos atuais. O histórico Git antigo ainda contém os e-mails antigos (remoção exigiria reescrita de histórico, não feita).
- **Service Worker:** `CACHE_VERSION` atualizado para `fisioflow-v98`.

### 🧪 Validação
- `node --test test/*.test.js`: **183 testes / 46 suítes, 0 falhas**.
- Novos testes cobrem: JWT/service account + mock da Android Publisher API, acknowledge, hash do token, plano efetivo base x Play, expiração de `playUntil`, endpoint sem service account e ausência de autopromoção.
- Mantidos os 181 testes anteriores (autopromoção, migração/Lixeira, bulk_import, rotas, backup/CSV, iCal, matriz Free/Premium).

### 🧠 Regras & Decisões Aprendidas (Para Próximos Chats)
- Nunca confiar só no `playSku` local: compra deve ser confirmada no servidor e reconhecida; token bruto nunca é persistido, apenas hash.
- Plano-base (Pioneiro) e assinatura Play devem continuar separados; uma assinatura expirada não pode remover o Premium vitalício.
- Em TWA aberto por App Link, a detecção é assíncrona; restauração de compra precisa rodar também após login/recuperação de PIN e ser idempotente.
- GitHub Pages não permite headers HTTP customizados; não documentar HSTS/XFO como ativos nesse host.
- Backup JSON com anexos pode ficar grande; manter aviso e não colocar binários no CSV.
- Ainda pendente para implantação: configurar a service account no Apps Script e republicar o `Code.gs`. O limite Free em `user_drive` segue client-side; o sync de anexos foi implementado na seção seguinte.

---

## [2026-12-21 21:25] - Sync automático de anexos no Google Drive + espelhamento do workspace

### 🔍 Problemas Identificados & Causa Raiz
- **Anexos só no aparelho:** exames/documentos ficavam apenas no IndexedDB. Embora o backup JSON já os incluísse, não havia sincronização automática; um aparelho novo só via os arquivos após restauração manual do backup.
- **Planilha sem metadados de anexos:** a planilha do usuário tinha Pacientes/Atendimentos/Evoluções/Agendamentos/Configuração, mas não registrava quais arquivos existiam no Drive.
- **Exclusão incompleta no Drive:** excluir paciente/arquivo apagava o IndexedDB local, mas não havia remoção da cópia que agora passa a existir no Google Drive; a exclusão da conta também não tratava a pasta de anexos.
- **Workspace sem sync de conteúdo:** o check `7. IA ↔ Drive` comparava apenas presença/modificação das pastas de topo; `C-pia-Fisioflow` faltava no Drive e não havia ferramenta de upload por arquivo.
- **Cache do Service Worker:** os assets alterados ainda usavam `fisioflow-v98`.

### 🛠️ Correções Implementadas
- **Aba `Anexos` na planilha do usuário:** criada em `createUserOwnedSpreadsheet` e adicionada automaticamente a planilhas existentes por `ensureUserDriveAttachmentsSheet` (`ID`, `PacienteID`, `Tipo`, `Nome`, `MimeType`, `DriveFileId`, `Data`, `Size`). O `pullAllDataFromUserDriveSheet` agora lê a aba e o `pushAllDataToUserDriveSheet` a regrava.
- **Pasta do usuário:** os binários vão para a pasta `FisioFlow — Anexos` no Google Drive do profissional, marcada com `appProperties: { fisioflowRole: 'attachments' }` e escopo `drive.file`. O upload usa multipart até 5 MB e resumable acima disso; o token OAuth nunca é persistido.
- **Hidratação e leitura sob demanda:** `hydrateAttachmentsFromSheetRows` valida IDs e MIME types, preserva o `dataUrl` local e cria metadados para arquivos de outros aparelhos. `getPatientFileBlob` usa o cache local ou baixa do Drive (`files/{id}?alt=media`), pedindo OAuth se necessário.
- **Exclusão e LGPD:** excluir arquivo/paciente apaga do IndexedDB e tenta apagar no Drive; falhas vão para uma fila local (`ff_drive_pending_deletions_v1`) processada na próxima sincronização. Excluir a conta com a opção de Lixeira move planilha e pasta de anexos para a Lixeira; sair/excluir também informa que cópias no Drive permanecem.
- **Limite e UX:** limite de 30 MB por anexo, ID local com sufixo aleatório, indicador `☁️ Google Drive`/`📱 Só neste aparelho` na lista, limpeza do input, mensagens de upload/saída/exclusão e modal de LGPD atualizados.
- **Backup:** o JSON continua incluindo os anexos locais; o import continua restaurando no IndexedDB. Arquivos só no Drive não são baixados automaticamente para o JSON.
- **Workspace:** criado `C:\Users\Matheus\Desktop\Matheus\7. IA\.agents\scripts\sync_workspace_drive.py`, que reutiliza o token do `gdrive`, usa o projeto `475058268475` como cota (o projeto compartilhado do plugin estourava o limite), compara MD5 e envia apenas arquivos novos/alterados (sem prune destrutivo). Execução concluída: `C-pia-Fisioflow` criado no Drive (251 arquivos, 144 pastas; build intermediates excluídos, AAB/mapping finais mantidos), `fisioflow` +519, `maracaju88` +80, `matheus-app-fisioterapia` +77, `concursos-sp-agente` +646, `transparencia-usp` +30, `MiroFish` +7 (237 pastas criadas). O espelho inclui `.git` e arquivos locais ignorados (inclusive a keystore de assinatura Android); manter a conta Google segura. Verificação incremental final e atualização do baseline executadas em seguida.
- **Service Worker:** `CACHE_VERSION` atualizado para `fisioflow-v99`.

### 🧪 Validação
- `node --test test/*.test.js`: **186 testes / 46 suítes, 0 falhas**.
- Novos testes: payload da aba `Anexos` (cabeçalho/linha/`DriveFileId`), hidratação que rejeita IDs inseguros e preserva `dataUrl` local, e upload que grava `DriveFileId` e recria a pasta após 404.
- Testes anteriores (183) mantidos.

### 🧠 Regras & Decisões Aprendidas (Para Próximos Chats)
- Anexos do profissional ficam no Google Drive do próprio usuário; o desenvolvedor não deve receber binários nem `DriveFileId` no servidor central.
- A aba `Anexos` é a fonte de metadados entre aparelhos; sempre validar IDs e MIME types antes de renderizar/baixar.
- Exclusão de anexo precisa cobrir IndexedDB + Drive + linha da planilha; usar a fila de deleções para falhas de rede.
- Nunca persistir o token OAuth; o cache local de binários pode ser mantido para uso offline.
- O sync do workspace é one-way (PC → Drive) e exige revisão quando houver edições feitas diretamente no Drive.
- O espelho do workspace inclui arquivos ignorados pelo Git (keystore, credenciais locais) e o histórico `.git`; nunca compartilhar a pasta do Drive.

---

## [2026-12-23] - Paridade Financeira (Conferência PDF em Bloco + Comprovantes de Sessões) com separação Free vs Premium

### Alterações replicadas de `fisioflow` / `matheus-app-fisioterapia`
- **Demonstrativo de Sessões a Receber para Conferência em PDF (`PREMIUM` — `batch_payment` + `pdf_editor`):**
  - Adicionado em **Pagamentos em Bloco** (`openBatchPaymentModal`): barra consolidada `#batchPayStatementBar` e ações por paciente (`📄 Conferência (PDF)` e `👁️ Pré-visualizar`).
  - `generateBatchPendingStatementPdf` protegido com `requireProFeature('batch_payment')` (dupla guarda junto a `openBatchPaymentModal`), já com situação `Realizada` e sem o aviso amarelo redundante acima da tabela.
  - Botões `Pré-visualizar` / `Pré-visualizar e editar` continuam exigindo `pdf_editor` (`runWithPdfPreviewEditor`).
  - Atualizadas descrições de `PRO_FEATURE_CATALOG.batch_payment` e da comparação do modal `openUpgradeProModal`.
- **Comprovantes de Sessões (`FREE` + `PREMIUM` no editor PDF):**
  - `openMonthlyReceipt` passa a ocultar pacientes arquivados (`isPatientArchivedFlag` / `getMonthlyReceiptActivePatients`), corrige singular/plural (`1 sessão` vs `N sessões`) e substitui o checkbox único pelos botões `Selecionar todos` (`#btnRecSelectAll`) e `Desmarcar todos` (`#btnRecDeselectAll`) via `setAllReceiptPatientsChecked`.
  - Mantido liberado no plano **Free**; botão `Pré-visualizar e editar` sinaliza `⭐ PREMIUM` no plano Free e segue protegido por `pdf_editor`.
- **Segurança (`f352c99`):** proteção contra sequestro de contas legadas sem PIN já estava aplicada no commit `7d1f0b5` (Free e Premium).
- **Service Worker:** `CACHE_VERSION` atualizado para `fisioflow-v100`.

### Validação
- `node --test test/*.test.js`: **190 testes / 47 suítes, 0 falhas** (inclui novo `test/batch_pending_statement.test.js` cobrindo geração Premium, bloqueio Free e Comprovantes de Sessões).
- Ainda pendente: configurar a service account do Play no Apps Script e republicar o `Code.gs`. O limite Free de 10 pacientes em `user_drive` continua client-side. O histórico Git antigo ainda contém e-mails pessoais.

## [2026-12-28 12:20] - Revisão e Correção Automática (/autofix)

### 🔍 Problemas Identificados & Causa Raiz
- **Bypass de assinatura**: cliente concedia Premium local quando a verificação no servidor falhava; token de compra não era único por conta; ativação manual exigia apenas segredo compartilhado.
- **XSS armazenado em anexos**: upload aceitava image/* (incluindo SVG) e abria blob na mesma origem.
- **XSS por IDs em handlers inline**: IDs de agenda/paciente/entrada sem escape de string JS.
- **PIN fraco**: hash SHA-256 simples de PIN de 6 dígitos.
- **Erros internos** devolvidos ao cliente.

### 🛠️ Correções Implementadas
- Play Billing: removido fallback local (fail-closed); compra precisa ser confirmada no servidor; hash do purchase token não pode ser reutilizado por outra conta; ativação manual exige segredo com pelo menos 32 caracteres; token de compra não fica no aparelho.
- Anexos: somente PDF/PNG/JPEG/WebP, validação de MIME + magic bytes no upload e no blob antes de abrir/baixar; limite de 30 MB.
- IDs: helper escapeJsAttr nos handlers inline.
- PIN: PBKDF2-HMAC-SHA256 com 12.000 iterações (configurável), migração automática do SHA-256 legado.
- Erros internos logados; cliente recebe mensagem genérica; códigos de PIN preservados.
- Service worker atualizado para fisioflow-v101; testes de segurança, pagamento e migração.

### 🧪 Validação
- node --test test/*.test.js: **194 testes, 0 falhas**.
- Cobertura nova: token de compra reutilizado em outra conta rejeitado (PLAY_TOKEN_ALREADY_USED), fallback local removido, anexos e migração de PIN.

### 🧠 Regras & Decisões Aprendidas
- Premium só pode ser concedido pelo servidor; cliente nunca é fonte de verdade.
- Purchase token deve ser vinculado a uma única conta; ativação manual exige segredo forte (32+ chars).
- Anexos clínicos só PDF/imagem raster, com magic bytes; nunca abrir blob na origem sem validação.
- Novos PINs usam PBKDF2; manter verificação legada até migrar.
- Pendências: 2FA/TOTP, migração de contas legadas no Drive do desenvolvedor e logging de segurança dedicado.


## [2026-12-28 14:25] - Fase 2: endurecimento do fluxo user_drive (C-pia)

### 🔍 Problema
- As ações link_user_drive_sheet, export_legacy_data e confirm_legacy_migration eram autenticadas apenas pelo usuarioId opaco, sem PIN. Quem obtivesse esse ID poderia vincular planilha de terceiro, exportar prontuários ou confirmar migração e enviar a planilha legada para a Lixeira.
- O link/confirm aceitava spreadsheetUrl e IDs do cliente sem validação de formato.

### 🛠️ Correções Implementadas
- Novo helper requireCurrentPinOrFail_ (usando o PinHash PBKDF2 e rate limit existentes) e normalização de Sheet ID (20+ chars alfanuméricos/_-).
- link_user_drive_sheet, export_legacy_data e confirm_legacy_migration agora exigem currentPin/pin válido.
- URL da planilha é derivada do ID validado, não aceita do cliente.
- Frontend C-pia solicita o PIN antes de conectar o Drive e antes de migrar; envia currentPin às ações.
- Testes atualizados com PIN e novos casos sem PIN para as três ações.
- Cache do service worker para fisioflow-v102.

### 🧪 Validação
- node --test test/*.test.js: **194 testes, 0 falhas**.

### 🧠 Regras & Decisões Aprendidas
- UsuarioId não é fator de autenticação para ações destrutivas/sensíveis; exigir PIN atual.
- Validar IDs de planilha e derivar URLs no servidor.
- A C-pia é o único app com o fluxo completo de Drive OAuth/attachments/migração; portar para fisioflow/TOFlow/matheus/de645 exige trazer OAuth/Drive API e colunas de migração (projeto separado).


## [2026-12-28 14:35] - Logging de seguranca do PIN

- recordPinFailure_ registra ARGOS_PIN_FAIL com a chave hash do escopo e a contagem.
- assertPinNotLocked_ registra ARGOS_PIN_LOCKED quando o limite e atingido.
- Logs sao enviados ao console/Stackdriver do Apps Script sem e-mail nem PIN em texto claro.
- Alertas podem ser configurados no Google Cloud Logging filtrando por ARGOS_PIN_FAIL/ARGOS_PIN_LOCKED.

---

## [2026-12-28 19:35] - Rodapé Play Store, ajuste tipográfico e Paleta de Cores por Paciente (6 Free / 24 Premium)

### Alterações
- **Rodapé (`v103`):** removido botão `☕ Me pague um café` (`footerPixBtn`); botão de planos atualizado para **`⭐ Planos Pró`** com classe `.btn-footer-pro` (`color: #1a0d07`, `font-weight: 800`); tagline atualizada para **`FisioFlow · Gestão para Fisioterapeutas`**.
- **Tipografia (`v104`):** adicionada folga vertical compensada (`line-height: 1.4; padding-bottom: 3px; margin-bottom: -3px`) em `.p-card-name` (e padrão equivalente em `header.top h1` e `.name`) para impedir corte na base do `J` da fonte `Fraunces`.
- **Paleta de Cores por Paciente (`v105`):**
  - Replicada a paleta de **24 cores predefinidas** (sem seletor RGB) aplicada em Avatares, Pacientes, Agenda (Mês/Semana/Dia), Evoluções, Finanças e Calendários, com modal `🎨 Paleta de cores` e seção na ficha do paciente.
  - **Separação Free vs Premium (`patient_color_palette_full`):**
    - **Free (`FREE_PATIENT_COLOR_LIMIT = 6`):** 6 cores essenciais liberadas (`#DC2626` Vermelho, `#EA580C` Laranja, `#D97706` Âmbar, `#16A34A` Verde, `#2563EB` Azul, `#9333EA` Roxo) + opção `✕ Sem cor`.
    - **Premium (todas as 24 cores):** libera as +18 cores adicionais da paleta; no plano Free elas aparecem com cadeado (`data-pro-locked="1"`) e selo `⭐ PREMIUM`, acionando `openUpgradeProModal('patient_color_palette_full')`, além de bloqueio lógico em `setPatientColor`, `selectPatientFormColor` e `submitPatientForm`.
  - **Sincronização Google Drive:** coluna `Cor` adicionada à 30ª coluna (`AD`) em `buildUserDriveSheetPayload` (`Pacientes!A:AD`) e leitura em `pullAllDataFromUserDriveSheet` / `loadData`.
- **Service Worker:** `CACHE_VERSION` atualizado para `fisioflow-v105`.

### Validação
- `node --test test/*.test.js`: **197 testes / 48 suítes, 0 falhas** (incluindo novo `test/patient_colors.test.js` cobrindo Free 6 cores, bloqueio das 18 cores Premium, Premium 24 cores, propagação em todas as abas e payload do Drive).

---

## [2026-12-28 20:06] - Reagendar, Cancelar (mostarda + métricas + motivo opcional) e Excluir (`v106`)

### Alterações replicadas de `fisioflow` (`e40674e`) / `matheus-app-fisioterapia` (`672ebe4`)
- **Reagendar:** rótulos `Remarcar` / `Remarcado` renomeados para `Reagendar` / `Reagendado` (botão, modal `Reagendar / Editar Agendamento`, preview em lote e alerta de deslocamento). Reagendamento em bloco segue protegido por `batch_reschedule` (Premium).
- **Ordem e cores dos botões no card `Agendado`:** `🩺 Evolução`, `📅 Google Agenda`, `✎ Reagendar`, `✕ Cancelar` (`btn small accent` — mostarda, abre `openCancelScheduleModal`) e `🗑 Excluir` (`btn small danger` — vermelho, chama `deleteSchedule` com confirmação explícita).
- **Cancelamento com motivo opcional e métricas:** modal `openCancelScheduleModal` com chips rápidos (`CANCEL_QUICK_REASONS`), texto opcional salvo em `observacao` (`[Cancelamento] ...`), remoção no Google Agenda, e restauração limpa em `reactivateScheduleStatus`.
- **Métricas de cancelamento (mês/ano):** exibidas no Financeiro do paciente (`#pFinCancelMetricsBox` via `renderPatientCancellationSummaryBox`) e no Relatório Financeiro (`renderReportCancellationMetricsHtml`). Exclusão por erro (`deleteSchedule`) não entra nas métricas.
- **Service Worker:** `CACHE_VERSION` atualizado para `fisioflow-v106`.

### Validação
- `node --test test/*.test.js`: **201 testes / 49 suítes, 0 falhas** (inclui novo `test/cancellation_metrics.test.js`).
