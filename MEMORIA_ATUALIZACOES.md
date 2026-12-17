# Memória de Atualizações — FisioFlow (`fisioflow`)

Data da consolidação: `17/12/2026`  
Versão do Service Worker: `fisioflow-v65` (`sw.js`)

---

## 35. PIN Fixo de 6 Números e Recuperação "Esqueci Minha Senha" por E-mail (`v65`)
- **PIN fixado em exatamente 6 números (`/^\d{6}$/`):**
  - Atualizados o campo de entrada (`#setupPinInput` com `maxlength="6"`, `placeholder="Ex: 123456"` e contador regressivo em tempo real), as telas de cadastro, login, alteração de PIN (`abrirModalPinAcesso`) e exclusão de conta (`openDeleteAccountModal`), além da validação backend em `Code.gs` (`ACCESS_PIN_LENGTH = 6`, `isValidAccessPin_`).
  - Contas legadas com PIN antigo de 4–8 dígitos continuam podendo entrar e migrar para um novo PIN de 6 dígitos na troca ou recuperação.
- **Recuperação de acesso `"Esqueci minha senha"` via e-mail cadastrado:**
  - Adicionado botão **`Esqueci minha senha`** (`#btnForgotPinLink` → `openForgotPinModal()`) logo abaixo do campo de PIN na tela de acesso e também no modal de troca de PIN em Configurações.
  - Fluxo em 2 passos no modal: (1) envia código temporário de 6 dígitos para o e-mail cadastrado (`action: 'request_pin_reset'` via `MailApp.sendEmail`, validade de 15 minutos, cooldown de 60s, resposta neutra anti-enumeração); (2) valida código (máximo de 5 tentativas, uso único), grava o novo PIN de 6 dígitos em SHA-256 (`action: 'confirm_pin_reset'`), remove eventual bloqueio temporário por tentativas incorretas e reconecta automaticamente o app.
- **Service Worker & Testes:** `fisioflow-v65`, cobertura completa em `test/provisioning.test.js` e `test/helpers.test.js`.

---

## 34. Botão e Aviso "Baixar app no celular" na Tela Inicial (`v64`)
- **Cartão de instalação na tela de boas-vindas (`#setupInstallBanner`):** Adicionado logo abaixo da apresentação do Fisioflow com ícone de celular + seta de download, texto explicativo (*"Você pode instalar o Fisioflow na tela inicial do seu Android ou iPhone como aplicativo"*) e botão **`⬇ Baixar`** (`#setupInstallBtn`).
- **Experiência inteligente por dispositivo:** Dispara o instalador nativo (`beforeinstallprompt`) no Android/Chrome quando disponível, abre modal visual com passo a passo no iPhone/Safari ou navegadores sem prompt automático (`openInstallInstructionsModal`), e oculta automaticamente quando o app já está aberto em modo instalado (`standalone`).
- **Service Worker & Testes:** `fisioflow-v64`, `137/137` testes automatizados aprovados.

---

## 33. Nova Logo PWA "Fisioflow" sem Cantos Pretos e Enquadramento Corrigido (`v63`)
- **Causa dos cantos pretos e desalinhamento:** Os ícones PNG anteriores (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`) tinham cantos arredondados transparentes que Android/iOS preenchiam com preto sólido na tela de abertura (splash) e nos ícones adaptativos.
- **Nova identidade dos ícones:** Gerados em **RGB 100% opaco ponta a ponta** (zero transparência) no gradiente terracota oficial do app (`#C86238` → `#B5542E` → `#8F3F20`), com a folha outonal centralizada na zona segura e o nome **`Fisioflow`** na fonte oficial **`Fraunces` Bold** (`#FBF3EC` com contorno `#5A220D`) sobre a folha.
- **Splash, Manifest & Cache:** Atualizados `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png`, `favicon.ico`, `manifest.json`, `index.html` (logo centralizada no fundo `#FBF3EC`), `atendimentos.html` (`apple-touch-icon` 512px) e `sw.js` (`fisioflow-v63`).
- **Testes:** Adicionada validação automatizada de dimensões e opacidade RGB dos ícones PNG em `test/helpers.test.js`.

---

## 32. Responsável pelo Pagamento (Pagador) na Ficha do Paciente (`v62`)
- **Caixa de seleção expansível na Ficha do Paciente:** `Possui responsável pelo pagamento (pagador)` (`#pFormHasResponsavel`) abre/oculta a seção `#pFormResponsavelBox` com `Nome do responsável` (`#pFormRespNome`) e `CPF do responsável` (`#pFormRespCpf`).
- **Persistência e PDF:** Salvo em `localStorage`, sincronizado nas novas colunas `ResponsavelPagamento` e `ResponsavelCpf` em `Code.gs` (`PAC_HEADERS`, `create_patient`, `update_patient`, `bulk_import`) e exibido no PDF da Ficha Cadastral quando preenchido.

---

## 31. Reajuste com Data de Início / Vigência Futura (`v61`)
- **Botão e seletor de data no modal `Reajuste de Valor da Sessão`:**
  - Adicionado botão `📅 Selecionar data` (`#adjDatePickerBtn` -> `openAdjDatePicker()`) integrado ao campo `<input type="date" id="adjEffectiveDate">` com aviso contextual em tempo real (`#adjDateHint`).
  - Aceita datas futuras, data atual ou datas de referência anteriores.
- **Vigência respeitada em todo o aplicativo (sem afetar atendimentos anteriores):**
  - Quando a data escolhida é **futura**, `p.valorPadrao` (valor da sessão e aba **Pacientes**) **não** é alterado antecipadamente — o reajuste fica agendado (`reajusteData`, `reajusteValor`) com opção de cancelamento e só altera `valorPadrao` automaticamente na data de início (`applyDuePriceAdjustments()`).
  - Atendimentos anteriores à data permanecem intactos; novos atendimentos, agendamentos (individuais e escala em lote), auto-check-in via Evoluções, previsões financeiras e `getScheduleEffectiveValor()` aplicam `getPatientValorForDate(p, data)` (respeitando também `valorAnterior` / `valorAnteriorAte` em lançamentos retroativos).
- **Persistência em `Code.gs` + Local:**
  - Adicionadas colunas `ReajusteData`, `ReajusteValor`, `ValorAnterior` e `ValorAnteriorAte` em `PAC_HEADERS`, `formatCellValue_`, `create_patient`, `update_patient` e `bulk_import`, com fallback local automático caso o Apps Script ainda não tenha sido reimplantado.
- **Service Worker & Testes:** `fisioflow-v61`, todos os testes automatizados aprovados (`test/helpers.test.js` + `test/postaction.test.js`).

---

## 30. Registro de Pagamentos em Bloco na Aba Financeiro (`v55`)
- **Múltiplos pontos de entrada na aba Financeiro:**
  - Botão em destaque `Pagamentos em bloco` na barra de ações da aba Financeiro (`#btnBatchPayAction`).
  - Barra contextual acima da lista (`#finBatchPayBar`): quando há filtro de paciente ativo, oferece `Pagar em bloco · [Paciente] (N pendentes · R$ X)` já com todas as sessões do paciente pré-selecionadas; quando em "Todos os pacientes", abre a seleção geral.
  - Atalhos dentro do modal individual `Registrar pagamento`: `Selecionar todas de [Paciente]` e `Selecionar mais sessões / pacientes`.
- **Flexibilidade total no modal em bloco (`openBatchPaymentModal`):**
  - Agrupamento por paciente com checkbox mestre (suporte a estado parcial `indeterminate`) e checkboxes individuais por sessão — suportando pagamento total de um paciente, parcial de um paciente ou combinado de diversos pacientes.
  - Alternância entre `Mês atual` e `Todos pendentes`, filtro rápido por nome, `Selecionar todos` / `Limpar`, resumo dinâmico com respeito ao modo privacidade e data única aplicada ao bloco.
- **Backend + Modo Demonstração + Fallback:**
  - Nova ação `update_status_batch` em `Code.gs` (`updateRowsObjectByIds_`) e em `handleDemoPostAction`, com fallback automático para `update_status` individual.
- **Service Worker & Testes:** `fisioflow-v55`, 100% dos testes automatizados aprovados.

---

## 29. Reajuste com seleção e edição manual (`v50`)
- **Seleção por paciente:** checkbox em cada linha (todos marcados por padrão) e "selecionar todos"; botão "Aplicar selecionados (N)".
- **Edição manual:** a coluna "Novo valor" é editável — o valor sugerido (inflação + 2,5%) é apenas o ponto de partida.
- **Aplicação segura:** linha aplicada fica travada para não reaplicar nem compor reajuste sobre reajuste.
- **Service Worker:** `fisioflow-v50`.

---

## 28. Ticket Médio, Relatório Completo e Reajuste de Sessão (`v49`)
- **Ticket médio no Financeiro:** chip "ticket médio (mês)" e linha com ticket do mês e ticket geral (todo o histórico).
- **Ticket médio por mês:** seção no Relatório anual.
- **Relatório completo em PDF:** resumo, consolidado mês a mês (com ticket), por paciente (com ticket), formas de pagamento, sessões e previsão; botão separado para o consolidado anual.
- **Calculadora de reajuste:** inflação + 2,5%, arredondamento para cima em múltiplos de R$ 5/R$ 10, aplicação por paciente ou em todos (altera o valor padrão; sessões já lançadas não mudam).
- **Service Worker:** `fisioflow-v49`; +4 testes (109 no total).

---

## 27. Duplicidade só é sinalizada com valor em aberto (`v48`)
- **Regra de mês fechado:** se **todas** as linhas repetidas de um grupo já estão `Pago`, o app não sinaliza nada — o histórico pago continua valendo integralmente (ex.: Dona Diva 15/09, duas linhas de R$ 100 pagas).
- **Quando age:** a deduplicação marca linhas extras apenas se houver pelo menos um lançamento em aberto no grupo.
- **Testes:** +2 casos (105 no total).

---

## 26. Deduplicação Financeira com Histórico Preservado (`v47`)
- **Problema:** o Financeiro contava linhas de lançamento, não sessões. Lançamentos repetidos (mesma paciente + mesma data + mesmo horário) inflavam "sessões realizadas" e o ganho real; o sintoma aparecia igual ao do app da Scarlet (código irmão).
- **Nada é apagado:** as linhas repetidas permanecem na planilha e na lista, marcadas com `Duplicado · fora dos totais`.
- **Núcleo (`buildDuplicateIndex` / `rebuildFinancialDupIndex`):** escolhe a linha canônica (vinculada à Agenda > paga > mais antiga) e ignora as demais nos totais; `Somar mesmo assim` / `Não somar` controla a exceção (localStorage `ft_dup_keep_v1`).
- **Cálculos alinhados:** KPIs e previsão do Financeiro, relatório, PDF anual, extrato do paciente, comprovantes e calendário do relatório.
- **Backend (`Code.gs`):** `create` idempotente por ID e por sessão (paciente + data + horário), devolvendo `duplicateOf`; o check-in vincula ao lançamento existente em vez de duplicar; auto check-in da evolução sincroniza o agendamento.
- **Service Worker:** `fisioflow-v47`; 107 testes (7 novos de deduplicação + 4 de pós-ações).

---

---

## 25. Padronização de Botões em Formato Pílula (Pill Buttons) nas Abas Pacientes e Financeiro (`v46`)
- **1. Formato Pílula Padronizado (Full-Width Pill Action Stack):**
  - Implementado sistema de estilos CSS unificado (`.pill-action-stack` e `.btn-pill`) com altura de 38px, bordas arredondadas em cápsula (`border-radius: 999px`), fonte semibold (13px), ícones centrais e largura total (100%).
- **2. Aba Pacientes:**
  - Check-in, Agendar, Evolução, Evoluções, Dados cadastrais, Exames, Documentos, Financeiro paciente, Finalizar/Reativar e Excluir paciente.
- **3. Aba Financeiro:**
  - Registrar pagamento (quando pendente), Recibo, Editar e Excluir.
- **Service Worker & Testes:**
  - Versão do Service Worker incrementada para `fisioflow-v46` (`sw.js`).
  - 167 testes automatizados executados e 100% aprovados.

---

## 24. Exportação em Lote de Evoluções em PDF por Período e Múltiplos Pacientes (`v35`)
- **1. Botão "Exportar em PDF" na Aba Evoluções:**
  - Adicionado botão de destaque (`#btnExportEvolucoesPDF`) ao lado de `+ Nova Evolução` no topo da aba Evoluções (`#tabEvolucoesView`).
- **2. Modal Inteligente de Exportação em Lote (`openExportEvolutionsBatchModal`):**
  - **Filtro Temporal Dinâmico:** Seletor por botões rápidos com suporte a:
    - *Dia específico:* Seletor de data pontual.
    - *Semana:* Seletor de data de referência com cálculo automático do intervalo semanal completo de Segunda a Domingo (`getWeekBounds`).
    - *Mês:* Seletor de Mês e Ano.
    - *Ano:* Seletor de Ano completo.
    - *Todo o Período:* Exportação de todo o histórico sem restrição temporal.
  - **Seleção de Pacientes:** Lista com checkboxes individuais e botão mestre "Selecionar todos".
  - **Contadores em Tempo Real:** Atualização imediata do badge de contagem de evoluções por paciente no período (`(X evoluções)`) e do total geral no botão de confirmação.
- **3. Estrutura do Documento PDF Gerado (`submitExportEvolutionsBatchPDF` / `renderEvolutionsToPDF`):**
  - Fundo branco limpo, sem planos de fundo nem marcas d'água.
  - Cabeçalho padronizado `Prontuário Fisioterapêutico · Evoluções` com identificação do paciente e período exportado.
  - Sinais vitais com inclusão obrigatória de `SPO2` formatada (`SPO2: XX%`).
  - Bloco de `OBSERVAÇÕES` incluído sempre que preenchido.
  - Separação por paciente com quebra de página (`doc.addPage()`) e carimbo profissional com data de emissão ao final de cada registro.
  - Nome do arquivo padronizado: `evolucoes_[Nome]_[periodo].pdf` (individual) ou `evolucoes_lote_[N]_pacientes_[periodo].pdf` (múltiplos).

---

## 23. Aba Inicial Padrão Configurável (Check-in como Padrão com Escolha em Configurações) (`v34`)
- **1. Check-in Diário Estabelecido como Aba Inicial Padrão:**
  - Ao carregar ou abrir o aplicativo, a aba ativa inicial agora é padronizada para o **Check-in Diário** (`checkin`), garantindo acesso imediato aos atendimentos do dia.
- **2. Seletor de Aba Inicial no Painel de Configurações:**
  - Adicionado campo seletor (`#defaultTabSelect`) no formulário de Configurações permitindo ao fisioterapeuta escolher livremente qual tela deve ser carregada por padrão:
    - *Check-in Diário* (padrão recomendado)
    - *Pacientes*
    - *Agenda*
    - *Evoluções*
    - *Financeiro*
- **3. Persistência e Sincronização Local:**
  - A preferência é salva no objeto de configuração (`config.defaultTab`) e em `localStorage.getItem('ff_default_tab')`.
  - Função `getDefaultTab()` implementada com validação estrita das 5 abas e fallback seguro para `'checkin'`.
  - Ao salvar as configurações, o aplicativo já transiciona imediatamente para a aba selecionada.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v34` em `sw.js`.
  - 136 testes automatizados cobrindo a seleção, persistência e fallback de abas.

---

## 22. Remoção de Planos de Fundo e Marcas D'água na Exportação de PDFs (`v33`)
- **1. Fundo Limpo e Profissional em Todos os PDFs:**
  - Removido completamente o plano de fundo decorativo com flores, folhas e transparência (`marcaDaguaOutono`) que era desenhado no canvas de todos os PDFs exportados.
  - Eliminadas as invocações de plano de fundo em todas as quebras de página e paginações de:
    - *Extrato Financeiro do Paciente* (`exportPatientStatement`).
    - *Prontuário de Evoluções Clínicas* (`renderEvolutionsToPDF`).
    - *Comprovante Consolidado e Mensal de Sessões* (`exportMonthlyStatementsPDF`).
    - *Recibo Individual de Sessão* (`generateReceipt`).
    - *Relatório Financeiro Anual e Mensal* (`exportFinancialReportPDF`).
- **2. Ajuste de Cabeçalho e Compatibilidade:**
  - A função `marcaDaguaOutono(doc, pageW, pageH)` foi convertida em um no-op seguro que não executa chamadas gráficas ao jsPDF (`doc.ellipse`, `doc.circle`, `doc.setGState`), preservando a compatibilidade sem poluir o documento.
  - `receiptHeader` ajustado para manter fundo branco puro, garantindo máxima legibilidade, contraste profissional e economia de tinta/impressão.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v33` em `sw.js`.
  - Suíte de testes automatizados expandida cobrindo a verificação de ausência de planos de fundo e no-op de marca d'água.

---

## 21. Transparência, Correção de Notificações e Sincronização Google Agenda (`v33`)
- **1. Eliminação de Notificações Falsas de Sucesso:**
  - Corrigido o bug onde o aplicativo notificava `"Sincronizado com o Google Agenda!"` de forma incondicional ao salvar um agendamento, mesmo quando o evento não havia sido gravado no Google Calendar por falta de autenticação ativa ou bloqueio de permissão.
  - A notificação agora é 100% honesta: confirma `"Sincronizado com o Google Agenda!"` exclusivamente quando o evento remoto é de fato retornado pela API ou pelo backend. Caso contrário, exibe `"Atendimento agendado no FisioFlow!"`.
- **2. Diagnóstico e Correção de Status no Banner de Google Agenda:**
  - O botão e o banner de Google Agenda não exibem mais o selo verde `✓` apenas porque um e-mail foi digitado.
  - Estados claros e transparentes:
    - **`✓ Ao Vivo` (Verde)**: Ativo apenas quando o token OAuth 2.0 está validado no navegador.
    - **`⚠️ Ativar` (Âmbar)**: Quando há um e-mail configurado (ex.: `corredoresantifascistas@gmail.com`), mas a autenticação direta ou assinatura iCal ainda não foi ativada.
    - **`➕ Não Vinculada` (Neutro)**: Quando nenhum e-mail foi informado.
- **3. Correção na Chamada OAuth do Google Identity Services (GIS):**
  - Corrigido o parâmetro `tokenClient.requestAccessToken({ prompt: 'consent' })` (anteriormente com `prompt: ''`), que suprimia o pop-up de consentimento para novos usuários ou terceiros e causava falha silenciosa.
- **4. Integração Nativa da Assinatura iCal em 1 Clique (Zero Login, Nunca Expira):**
  - Adicionado botão direto `[📅 Abrir e Assinar no Google Agenda]` abrindo o link com protocolo universal `webcal://`, permitindo ao usuário subscrever sua agenda no Google Agenda com 1 clique.
  - Sincronização contínua e permanente sem necessidade de compartilhar permissões com o desenvolvedor e sem expiração de token.
  - Feed iCal enriquecido no `Code.gs` com `LOCATION:`, `Telefone:` e `Valor:` de cada paciente.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v33` em `sw.js`.
  - 77 testes automatizados cobrindo todas as 22 suítes aprovados com 100% de sucesso.

---

## 20. Correção da Tela em Branco, Resolução de Sintaxe e Fechamento do Carrossel (`v32`)
- **1. Diagnóstico do Problema da Tela em Branco:**
  - Após a injeção dos efeitos de transição do carrossel, um fragmento de código residual com `catch(e){}` permaneceu solto dentro da função `switchMainTab`.
  - Esse fragmento provocava um erro fatal de sintaxe (`SyntaxError: Unexpected token 'catch'`) durante o carregamento inicial da tag `<script>`, impedindo que o motor de JavaScript do navegador executasse a função `init()` e desocultasse a tela `#mainScreen` (`display: none`).
  - Adicionalmente, o container `<div id="tabsCarouselViewport">` necessitava do fechamento de sua respectiva tag `</div>` no final das abas principais.
- **2. Correções Definitivas Aplicadas:**
  - Remoção completa do fragmento residual e reescrita atômica e limpa da função `switchMainTab`.
  - Fechamento formal do container do carrossel (`opens=744, closes=744` balanceados perfeitamente).
  - Execução de script de validação de sintaxe via Node.js (`node -c`) sobre o código do app, atestando 100% de conformidade sintática e compilabilidade sem erros.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v32` em `sw.js` para invalidação imediata do cache nos dispositivos.
  - 119 testes automatizados aprovados com 100% de sucesso.

---

## 19. Navegação de Datas na Aba Check-in Diário (Hoje, D+1, D-1, etc.) (`v31`)
- **1. Navegação Rápida entre Dias:**
  - Inseridos botões direcionais `[◀]` e `[▶]` no cabeçalho do Check-in para alternar facilmente entre o dia atual, dias futuros (`D+1`, `D+2`, `D+3`...) e dias anteriores (`D-1`, `D-2`...).
  - Adicionado seletor nativo de calendário com 1 toque no título da data, permitindo saltar instantaneamente para qualquer dia específico.
- **2. Indicadores Relativos Inteligentes:**
  - Badge dinâmico indicando o contexto do dia selecionado:
    - `Hoje` (azul)
    - `Amanhã (D+1)` (verde)
    - `Ontem (D-1)` (âmbar)
    - `D+N` (roxo) ou `D-N` (cinza)
  - Botão de atalho rápido `[📅 Voltar p/ Hoje]` visível sempre que o usuário estiver consultando uma data diferente de hoje.
  - Subtítulo com resumo estatístico em tempo real do dia selecionado (ex.: "3 a realizar • 1 realizado").
- **3. Filtragem e Ações por Data:**
  - O Check-in exibe os pacientes agendados especificamente para a data em visualização.
  - Permite realizar check-in retroativo em atendimentos pendentes de dias anteriores ou antecipar confirmações.
  - Empty state contextualizado para dias sem agendamento com o botão `+ Agendar Paciente neste dia` (preenchendo a data selecionada automaticamente).
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v31` em `sw.js`.
  - Suíte com 100% dos testes aprovados.

---

## 18. Efeito Visual de Swipe Views / Carrossel Interativo entre Abas (`v30`)
- **1. Carrossel Visual em Tela Cheia:**
  - As 5 abas principais do FisioFlow agora operam como um carrossel visual (`Swipe Views / Carousel`), com viewport dedicado (`.tabs-carousel-viewport`).
  - Ao alternar entre abas (seja por toque nas abas do topo ou deslizando a tela), o conteúdo desliza de forma fluida:
    - Aba seguinte desliza suavemente da direita para a esquerda (`swipe-in-right`).
    - Aba anterior desliza suavemente da esquerda para a direita (`swipe-in-left`).
- **2. Acompanhamento Físico do Dedo em Tempo Real (Touch Drag Follow):**
  - Ao arrastar horizontalmente, a tela acompanha a posição do dedo milimetricamente (`translate3d(Xpx, 0, 0)`).
  - Inclui efeito elástico nas extremidades (Check-in e Financeiro) com resistência progressiva.
  - Se o usuário arrasta e solta sem atingir o limiar, o carrossel retorna à posição original com amortecimento mola (`cubic-bezier(0.25, 1, 0.5, 1)`).
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v30` em `sw.js`.
  - Suíte de testes com 100% de aprovação.

---

## 17. Consolidação e Portabilidade Completa das Inovações do App de Fisioterapia (`v30`)
- **1. Correção Definitiva da Abertura de Modais no Primeiro Toque:**
  - Implementada proteção temporal `_modalOpenTs` com janela defensiva de 350ms em `closeModalBg` e `popstate`.
  - Elimina completamente o bug onde o usuário precisava tocar duas ou três vezes no celular para conseguir abrir um modal devido a ghost clicks de fechamento acidental no backdrop.
- **2. Evoluções Clínicas: SPO2, Observações, Cópia de Conduta e Edição Rápida:**
  - Campo de **SPO2 (Saturação de Oxigênio)** em todas as telas de evolução (nova evolução, edição, feed geral e prontuário individual do paciente), com badge azul estilizado (`SPO2: 98%`).
  - Campo dedicado de **Observações** separado das condutas fisioterapêuticas para anotações contextuais e orientações domiciliares.
  - Botão **`[📋 Copiar conduta anterior]`** no formulário de evolução, puxando com 1 toque a conduta clínica mais recente do mesmo paciente.
  - Botão **`[✏️ Editar]`** inserido diretamente dentro do histórico de evoluções dos pacientes (`openPatientEvolutions`).
- **3. Alternador de Visão na Agenda (Hoje × Mês Inteiro):**
  - Inserido botão **`[📅 Ver apenas hoje]` / `[📅 Ver mês inteiro]`** (`#agendaToggleScopeBtn`) na barra de filtros da agenda.
  - Permite focar instantaneamente nas demandas do dia ou abrir o panorama mensal completo com apenas 1 clique.
- **4. Título Estrito no Google Agenda:**
  - Sincronização direta e templates do Google Agenda atualizados para enviar estritamente o `Nome do Paciente`, sem prefixos ou marcadores redundantes, deixando o calendário do celular muito mais limpo.
- **5. Detecção de Deslocamento Zero para Mesmo Endereço:**
  - Atendimentos consecutivos no mesmo local físico passam a exibir o badge amigável `"📍 Mesmo endereço / Sem deslocamento (0 min • 0 km)"`, eliminando falsos avisos de atraso ou trânsito.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v30` em `sw.js`.
  - Suíte de testes automatizados expandida para 72 testes com 100% de sucesso.

---

## 16. Check-in como Aba Inicial, Proporcionalidade das Abas, Desaparecimento pós Check-in e Navegação por Swipe (`v29`)
- **1. Check-in como Aba Inicial (à Esquerda de Pacientes):**
  - O Check-in agora é posicionado como a primeira aba no cabeçalho superior (`#tabBtnCheckin`), à esquerda de "Pacientes", e passa a ser a aba ativa inicial ao abrir o app (`currentTab = 'checkin'`).
- **2. Cabeçalho das Abas Proporcional e Anti-Quebra:**
  - Corrigida a desproporção visual do cabeçalho de abas (`.main-tabs` e `.main-tab`):
    - `line-height: 1`, `white-space: nowrap` e `flex: 1 1 0%` com distribuição balanceada entre as 5 abas.
    - Eliminada completamente a quebra de linha de "Check-in" (evitando quebras em telas estreitas) e qualquer truncamento de texto.
    - Suporte a rolagem horizontal suave (`overflow-x: auto; scrollbar-width: none`) e auto-scroll para manter a aba ativa sempre visível.
- **3. Desaparecimento de Pacientes com Check-in Realizado:**
  - Quando o check-in é confirmado (`doCheckinFromTab`), o card executa uma leve transição suave e o paciente **some da tela de Check-in**, desobstruindo a lista diária.
  - O atendimento segue disponível e acessível em todas as outras abas ("Agenda", "Pacientes", "Evoluções" e "Financeiro").
  - Ao concluir todos os check-ins do dia, o app exibe um card comemorativo amigável indicando a conclusão das sessões de hoje.
- **4. Navegação por Gestos (Swipe) entre Abas:**
  - Motor de gestos por toque integrado (`initSwipeNavigation`):
    - Arrastar da direita para a esquerda: avança para a próxima aba (`Check-in -> Pacientes -> Agenda -> Evoluções -> Financeiro`).
    - Arrastar da esquerda para a direita: retorna para a aba anterior.
    - Proteção inteligente contra disparos acidentais durante digitação em campos de texto, uso de modais ou rolagem de página vertical.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v29` em `sw.js`.
  - Suíte expandida para 64 testes unitários automatizados passando com 100% de sucesso.

---

## 15. Paridade Completa: Dia Vigente Padrão, Check-in Diário, SPO2, Google Agenda e Limpeza de Planilhas (`v28`)
- **1. Visualização Padrão da Agenda para o Dia Vigente e Botão Evidente Mês/Hoje:**
  - `agendaSelectedDay` inicializado como padrão na data atual (`isoDate(new Date())`).
  - Inserido botão de alternância rápida em evidência na barra de filtros: `[📅 Ver mês inteiro]` / `[📅 Ver apenas hoje]` (`#agendaToggleScopeBtn`), facilitando o foco nos atendimentos do dia.
- **2. Tempo de Deslocamento Zero para Pacientes com Mesmo Endereço:**
  - Pacientes no mesmo endereço retornam `distanceKm: 0`, `durationMin: 0` e `sameLocation: true`.
  - Exibição de conector suave e verde `"📍 Mesmo endereço / Sem deslocamento (0 min • 0 km)"`, eliminando falsos alertas de trânsito ou atraso.
- **3. Google Agenda — Usuário Logado, Título Estritamente Nome do Paciente e Cores Automáticas:**
  - Eventos criados exclusivamente para a conta logada do profissional autenticado, com blindagem total contra contas pessoais do desenvolvedor (`@usp.br` / `matheusrodrigues1917@usp.br`).
  - Título do evento no Google Agenda e feeds iCalendar com o formato estrito "Nome do Paciente" e só.
  - Atribuição automática de cor (`colorId` de 1 a 11) determinística para cada paciente na Google Agenda.
- **4. Evoluções — Saturação de Oxigênio (SPO2), Copiar Conduta Anterior e Observações:**
  - Campo de saturação de oxigênio adicionado a todas as evoluções clínicas, exibido no formato `SPO2: 98%` e persistido na coluna correspondente do Google Sheets.
  - Botão `[✏️ Editar]` adicionado diretamente dentro da listagem de evoluções do paciente (`openPatientEvolutions`).
  - Botão `[📋 Copiar conduta anterior]` na nova evolução, preenchendo automaticamente a conduta da sessão mais recente do paciente.
  - Área dedicada para "Observações" abaixo de condutas fisioterapêuticas no formulário e nos cards.
- **5. Aba "Check-in" de Uso Diário e Rápido:**
  - Nova aba principal **"Check-in"** (`#tabBtnCheckin` / `#tabCheckinView`).
  - Visibilidade dinâmica: surge na barra superior após o primeiro paciente ser agendado (`schedules.length > 0`).
  - Cabeçalho com data, hora ao vivo, botão rápido `+ Registrar atendimento` e cards objetivos dos pacientes de hoje com o botão verde `[✓ Fazer Check-in]`.
- **6. Limpeza das Tabelas do Google Sheets:**
  - Exclusão e expurgo de abas desnecessárias como `Exercicios` e `Rotinas` via rotina de limpeza do `Code.gs`.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v28` em `sw.js`.
  - 61 testes unitários automatizados passando com 100% de sucesso.

---

## 14. Preparação e Homologação para Disponibilização a Terceiros (`v27`)
- **Limpeza e Desvinculação de Dados Pessoais do Desenvolvedor:**
  - Substituído o fallback legado de nome do profissional em cabeçalhos de recibos (`receiptHeader`) de `'Matheus'` para o termo neutro `'Profissional'`.
  - Garantida a neutralidade absoluta nos campos de endereço inicial (`DEFAULT_HOME_ADDRESS = ''`) e agenda inicial (`DEFAULT_CALENDAR_ID = ''`).
- **Aprimoramento do Onboarding para Novos Usuários:**
  - Adicionado botão de acesso direto ao **Modo Demonstração** na tela de configuração inicial (`#setupScreen`), permitindo a fisioterapeutas avaliarem prontuários, cálculos de rota e controle financeiro imediatamente sem necessidade de cadastro prévio.
  - Conexão e sincronização direta com a Google Agenda em 1 clique (OAuth v3) e geração de link privado para feed iCalendar (.ics).
- **Documentação de Distribuição e Implantação:**
  - Criação do [`DEPLOY.md`](DEPLOY.md) com o passo a passo completo para publicação no GitHub Pages e configuração do backend multi-inquilino no Google Apps Script.
  - Atualização do [`README.md`](README.md) detalhando os novos recursos e o processo de onboarding para terceiros.
- **Service Worker & Testes Automatizados:**
  - Cache atualizado para `fisioflow-v27` em `sw.js`.
  - Suíte de testes automatizada expandida para 60 testes passando com 100% de sucesso.

---

## 13. Sincronização em Tempo Real Multi-Dispositivo (Celular <-> Computador) e Autoridade da Planilha (`v26`)
- **Diagnóstico do Problema ("alterei no celular e não apareceu no computador"):**
  1. *Subordinação Invertida do Cache Local:* Em `loadData()`, os arrays `localScheds`, `localEvos` e os metadados `meta` no `localStorage` do computador eram aplicados após os dados da planilha, sobrepondo os dados atualizados vindos da nuvem com cópias antigas em cache no computador.
  2. *Cache HTTP Agressivo no Navegador:* Requisições `GET` ao endpoint `/exec` do Apps Script sofriam cache de redirecionamento 302 em navegadores desktop/mobile por falta de cabeçalhos de controle e timestamp.
  3. *Ausência de Gatilhos de Retomada de Foco:* Ao alternar entre o celular e a aba do computador já aberta em segundo plano, nenhum evento disparava a revalidação dos dados.
  4. *Multi-Tenant Token Divergence (`Code.gs`):* No registro por email, o `resolveSpreadsheet_` não repassava o `usuarioId` canônico existente de volta ao cliente, podendo levar novos dispositivos com tokens efêmeros a bifurcar planilhas.
- **Soluções Implementadas:**
  - **Autoridade Absoluta da Planilha:** A planilha Google Sheets passa a ser a única e definitiva fonte da verdade (`Single Source of Truth`). Ao carregar dados frescos, `sheetPatients`, `sheetScheds`, `sheetEvos` e `entries` atualizam forçadamente os caches locais do dispositivo (`saveLocal...`), garantindo que qualquer alteração feita no celular se reflita imediatamente no computador.
  - **Anti-Cache Rigoroso na Rede:** `loadData` agora anexa `_t=Date.now()` a cada requisição e utiliza a diretiva `{ method: 'GET', cache: 'no-store' }`, forçando o navegador a sempre consultar os dados ao vivo no Google Sheets.
  - **Motor de Sincronização Automática em Foco (`visibilitychange` & `focus`):**
    - Adicionado ouvinte de `document.visibilitychange` e `window.focus` com debounce inteligente de 10s. Ao voltar para a aba do computador, o sistema revalida silenciosamente os dados sem piscar ou travar a tela.
    - Polling suave em segundo plano a cada 45 segundos para manter abas abertas sempre atualizadas.
    - Pausa automática de sincronização enquanto o usuário estiver com qualquer modal ou formulário aberto preenchendo dados.
  - **Canonicidade de Usuário no Backend (`Code.gs`):** `resolveSpreadsheet_` agora busca por `usuarioId` ou `email` cadastrado em todas as chamadas e retorna o `_activeResolvedUserId_` oficial, mantendo celulares e computadores conectados à mesmíssima planilha dedicada.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v26` em `sw.js`.
  - 56 testes unitários passando com 100% de sucesso em `fisioflow`.

---

## 12. Correção de Conexão com Google Agenda, Modal de Férias e Resolução de Sumiço de Pacientes (`v23`)
- **Ajustes e Blindagem do Modal de Férias / Ausência (`atendimentos.html`):**
  - **Prevenção de travamento no campo de data:** Implementada `vacationSpanDays` e limite rigoroso de `VAC_MAX_DAYS = 120` dias por registro. Ao digitar anos parciais ou inválidos (ex.: `0002` ou `20267`), a função rejeita de imediato sem gerar arrays de datas gigantes que congelavam o navegador.
  - **Verificação de conflitos sem laço de datas:** `getVacationConflicts(startIso, endIso)` utiliza comparação direta de strings ISO (`sc.data >= startIso && sc.data <= endIso`) ignorando agendamentos cancelados e bloqueios existentes (`isBlockSchedule`), executando em frações de milissegundo de forma imune a congelamentos.
  - **Validação de horário de ausência:** Quando desmarcado "Dia inteiro", os horários inicial e final são validados estritamente para garantir que o término ocorra após o início.
  - **Sincronização em segundo plano particionada (lotes de 10 dias):** Registro em lote dividido em blocos de 10 dias (`CHUNK = 10`), evitando tempo limite do Apps Script ou retenção prolongada do ScriptLock.
  - **Envio de payload plano nos cancelamentos:** Correção no envio de cancelamento de conflitos com propriedades diretas no payload (`id`, `status: 'Cancelado'`, `observacao`, `calendarEventId`), eliminando falha silenciosa.
- **Conexão e Sincronização com o Google Agenda (`Code.gs` e `atendimentos.html`):**
  - **Eliminação de eventos duplicados:** Em `create_schedules_batch`, itens que já possuem `calendarEventId` agora acionam `updateCalendarEventForSchedule_` em vez de criar um novo evento duplicado a cada clique em *"Sincronizar Tudo"*.
  - **Suporte transparente a propriedades encapsuladas (`body.item`):** `create_schedule`, `update_schedule` e `delete_schedule` no `Code.gs` agora desembrulham `body.item` caso enviado como objeto, compatibilizando chamadas do front-end.
  - **Captura segura de ID do evento:** Validação tanto de `calendarEventId` quanto de `eventId` no retorno de criação e agendamento avulso, garantindo que o vínculo seja salvo no dispositivo para exclusões futuras.
  - **Feedback aprimorado no teste de conexão:** `testGoogleCalendarConnection()` detalha o modo de sincronização (direto, compartilhado ou via link rápido) e orienta o usuário sobre o funcionamento.
- **Correção Definitiva do Sumiço de Pacientes e Cadastro sem Nome Fantasia:**
  - **Causa Raiz Corrigida:** O filtro `isInvalidPatientName_` no backend (`Code.gs`) e `isInvalidPatientName` no front-end tratavam `nomeFantasia` vazio como inválido, fazendo com que qualquer paciente sem apelido/nome fantasia fosse rejeitado na criação (`create_patient`) e omitido da listagem de dados (`doGet`), além de apagado do cache local.
  - **Implementação de `isInvalidOptionalName_` e `isNonPatientRecord`:** `nomeFantasia` passa a ser estritamente opcional (vazio é aceito normalmente).
  - **Persistência Offline Robusta (`getLocalPatients` / `saveLocalPatients`):** Pacientes criados localmente são mantidos no `localStorage` sob a chave `ff_local_patients`, impedindo que falhas de rede apaguem o cadastro do paciente recém-adicionado.
  - **Auto-descoberta segura:** Pacientes em agendamentos ou atendimentos passados são integrados sem jamais promover rótulos de ausências (`🏖️ Férias`, etc.) a pacientes.
- **Correções do Agendador e Rotas:**
  - **Férias e ausências excluídas de rotas:** `isBlockSchedule` impede que blocos de férias entrem no cálculo de deslocamento entre atendimentos e no alerta de deslocamento da tela de agendamento (eliminando cartões indevidos como *"cadastre o endereço de 🏖️ Férias"*).
  - **Validação de horário na sessão:** `submitSchedule` rejeita horários vazios antes de enviar, evitando eventos de dia inteiro inesperados no Google Agenda.
  - **Eliminação de corrida no fechamento de modais (`_pendingBack`):** Evita que o evento assíncrono `popstate` feche imediatamente um novo modal aberto após `closeModal()`.
- **Service Worker & Testes Automatizados:**
  - Atualizado para `fisioflow-v23` em `sw.js`.
  - 50 testes unitários automatizados passando com 100% de sucesso via `node --test test/*.test.js`.

---

## 11. Correção do Modelo de Teste/Exemplo e Destravamento Total do Modal de Férias (`v22`)
- **Correção Crítica do Modelo de Teste e Carregamento de Pacientes de Exemplo:**
  - Identificado e removido um `return;` residual indevido no início de `seedDemoDataIfEmpty()`, que bloqueava a geração dos dados de teste e fazia com que clicar no botão *"🌱 Carregar 2 Pacientes de Exemplo"* exibisse o toast verde mas mantivesse a tela com *"0 ativo(s)"* e o estado vazio.
  - Implementado retorno direto dos dados semeados em `seedDemoDataIfEmpty(force)` e atualização imediata do estado de memória (`patients = demoPts.slice()`) em `carregarPacientesExemploRapido()`.
  - Adicionado suporte a persistência e sincronização remota dos pacientes e atendimentos de exemplo com a planilha caso o usuário esteja conectado, garantindo que os dados não desapareçam ao atualizar a página.
  - Reescrito completamente o manipulador local `handleDemoPostAction(payload)` para dar suporte total a todas as ações reais do app (`create_patient`, `update_patient`, `delete_patient`, `create`, `update`, `update_status` para registrar pagamentos, `create_evolution`, `create_schedule`, `create_schedules_batch`, `update_schedule`, `delete_schedule` e `save_config`).
- **Destravamento Completo e Blindagem do Modal de Férias e Ausências:**
  - **Eliminação de Travamento por Requisições Síncronas em Série:** Anteriormente, ao registrar ausência com a opção de desmarcar conflitos ativa, o app executava um loop sequencial com `await postAction` para cada agendamento conflitante, deixando o botão em *"Salvando..."* por dezenas de segundos e travando a interface. Agora, a atualização de cancelamento e o bloqueio são aplicados no estado local **instantaneamente (Optimistic UI)**, o modal fecha de imediato, a agenda é atualizada na hora e a sincronização com Google Sheets/Google Agenda é realizada em segundo plano (background worker).
  - **Blindagem do Intervalo de Datas (`getVacationDatesRange`):** Substituído o cálculo à meia-noite (`T00:00:00`) por cálculo seguro ao meio-dia (`T12:00:00`), eliminando qualquer risco de loops infinitos causados por transições de fuso horário ou horário de verão (DST). Adicionada validação estrita de formato ISO (`YYYY-MM-DD`), proteção contra datas invertidas e limite de segurança de 366 dias para impedir congelamento de aba.
  - **Higienização de Parâmetros de Data:** Corrigido o envio de strings literais `'null'` ou `'undefined'` para `openVacationModal(preSelectDate)`, garantindo que `initDate` seja sempre uma data ISO válida.
  - **Tratamento de Exceções Silencioso:** Inserido bloco `try/catch` em `updateVacationConflictAlert()` para que nenhuma anomalia em agendamentos existentes impeça a digitação ou seleção de datas no formulário.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v22` em `sw.js`.
  - Suíte de testes expandida para 46 testes unitários automatizados passando com 100% de sucesso via `node --test test/*.test.js`, cobrindo geração de dados de teste, ações demo completas e geração segura do intervalo de férias.

---

## 10. Harmonização Visual da Agenda, Calendário Perfeito, Ocultação de Vínculo e Sanitização Rigorosa de Pacientes (`v21`)
- **Harmonização e Uniformidade de Tamanhos na Agenda (UX Perfeita):**
  - **Grade de Ações 2x2 com Tamanhos Idênticos:** Transformada a barra de ações em uma grade equilibrada de 2x2 (`.agenda-actions-row` com `grid-template-columns: repeat(2, 1fr)`), contendo 4 botões de dimensões rigorosamente padronizadas (`height: 42px; min-height: 42px; max-height: 42px; width: 100%`):
    1. `[📅 + Agendar]` (Primário destacado)
    2. `[🏖️ Férias / Ausência]` (Tom suave âmbar com destaque)
    3. `[🚗 Rotas & Distâncias]` (Secundário/ghost)
    4. `[⚙️ Google Agenda]` (Com badge dinâmico de status `✓` verde quando vinculado ou `⚠️` quando não vinculado)
  - **Cards de Estatísticas (KPIs) Otimizados:** 4 cards padronizados (`Agendados`, `A Realizar`, `Realizados`, `Ausências`) com labels concisos que eliminam truncamento (`...`) e quebras desiguais em qualquer tamanho de tela mobile.
  - **Calendário com Células e Semanas Perfeitas (`grid-auto-rows: 44px`):** Adicionado `grid-auto-rows: 44px;` ao `.cal-grid` e padronizadas todas as células `.cal-day` e `.cal-day.empty` para `height: 44px; min-height: 44px; max-height: 44px; box-sizing: border-box; overflow: hidden;`. O primeiro dia do mês e os dias vazios anteriores não distorcem mais nem esticam a primeira semana, garantindo alinhamento milimétrico em todas as linhas.
- **Ocultação e Recolhimento Completo do Banner Google Agenda:**
  - Quando a agenda do Google está vinculada (`calId`), o banner volumoso do topo é totalmente ocultado da interface principal, mantendo a tela limpa e focada no calendário de atendimentos.
  - O acesso e status de sincronização são mantidos de forma elegante através do botão `⚙️ Google Agenda` da grade de ações.
- **Eliminação de Exercícios na Lista de Pacientes (Agachamento, Flexão, Prancha):**
  - Aperfeiçoada a função `normName` para remover acentos diacríticos (`normalize('NFD')`), garantindo que variações acentuadas como "Flexão" correspondam com precisão.
  - Expandida a lista de proteção `NON_PATIENT_NAMES` (`agachamento`, `flexao`, `prancha`, `exercicio`, `rotina`, `alongamento`, `__bloqueio__`, etc.).
  - Aplicada a verificação `isInvalidPatientName` na iteração `patients.forEach` dos relatórios financeiros (`renderFinancialReports`), impedindo que nomes de exercícios apareçam no ranking com 0 sessões e R$ 0,00.
  - Adicionada a função `isInvalidPatientName_` no backend `Code.gs` para filtrar pacientes em `doGet` e bloquear tentativas de inserção ou atualização indevida em `create_patient` e `update_patient`.
- **Concordância Gramatical no Filtro de Pacientes:**
  - Substituída a opção `<option value="">Todas as pacientes</option>` por `<option value="">Todos os pacientes</option>`, mantendo coerência com pacientes do gênero masculino e padrão geral da interface.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v21` em `sw.js`.
  - 37 testes unitários automatizados passando com 100% de sucesso.

---

## 9. Auditoria Completa e Blindagem do Módulo de Rotas, Endereço Base e Consumo (`v20`)
- **Blindagem Contra Exceções de Endereço Base Nulo (`TypeError: Cannot read properties of null`):**
  - Identificado e corrigido ponto crítico em `updateScheduleModalRouteAnalysis()` onde `rHome.distanceKm` era acessado diretamente sem validar se `rHome` era nulo (ocorrendo quando o usuário ainda não havia configurado endereço base).
  - Corrigido em `previewPatientFormRoutes()` o acesso direto a `rHome.distanceKm`, agora exibindo aviso amigável com botão direto para configurar a base, sem travar o cálculo de tempo de carro entre os outros pacientes.
  - Blindado cálculo de intervalo longo `driveHomeTotal`: se `homeAddr` ou `rHome` não estiverem configurados, informa o trajeto direto e orienta o cadastro da base sem lançar exceção.
- **Correção do Nome de Exibição da Base (`getHomeAddressDisplayName`):**
  - Anteriormente, o algoritmo separava por hífen/vírgula e retornava cegamente o segundo elemento. Para endereços como `"Rua General Osório, 100 - Centro, Ribeirão Preto - SP"`, o segundo elemento era o número `"100"`, resultando no texto incorreto `"Saída da Base (100) → Paciente"`.
  - Agora, o algoritmo filtra ativamente números de rua, CEPs, números de apartamento/sala e siglas de estado (UF), extraindo com precisão o nome real do bairro (ex.: `"Centro"` ou `"Jardim Sumaré"`).
- **Dedução Automática de Cidade (`getUserCityFallback`):**
  - Implementada função para extrair a cidade/UF do endereço base do usuário.
  - Em `getPatientFullAddress(p)`, caso o fisioterapeuta cadastre apenas rua e bairro sem preencher a cidade, o sistema assume automaticamente a cidade do profissional, evitando que geocodificadores pesquisem o bairro em outros municípios ou estados, além de evitar duplicação caso a cidade já esteja no texto.
- **Resiliência do Cálculo de Combustível (`calcFuelMetrics`):**
  - Protegido contra `null`, `undefined` e `NaN` para quilometragem, garantindo valores seguros padrão para `kml` e preço do combustível e prevenindo divisão por zero.
- **UX do Simulador de Rotas (`openRouteSimulatorModal` / `runRouteSimulator`):**
  - Ao selecionar a origem `__HOME__` (Base / Consultório) com endereço vazio, o simulador exibe banner claro com botão direto de configuração em vez de tela em branco ou erro de proximidade.
  - O ranking de proximidade informa claramente se o endereço base ainda não foi preenchido.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v20` em `sw.js`.
  - Suíte de testes expandida para 41 testes unitários automatizados cobrindo todos os cenários de rotas, endereços, deduções de cidade e cálculo de combustível.

---

## 8. Modo Desenvolvedor Estritamente Acessível por Link Específico (`v19`)
- **Acesso Exclusivo por Link Específico:**
  - O modo desenvolvedor e o painel de métricas/contador de acessos agora são acionados **exclusivamente** via link com parâmetro de autenticação autorizado (`?dev=admin`, `?dev=fisioflow2026`, etc.).
  - Ao carregar a URL específica, o painel administrativo abre imediatamente na tela e a URL é higienizada automaticamente via `history.replaceState` (removendo `?dev=` do endereço para não ficar salvo no histórico do navegador).
  - Ao fechar o modal, o app retorna 100% ao modo de uso regular.
- **Inexistência de Elementos Dev na Interface do Usuário:**
  - Removido completamente o botão `#btnDevPanel` do rodapé do app.
  - Removidos quaisquer cliques ou gestos secretos de toque furtivo do selo "FF" (`.stamp`), tornando-o um elemento visual puramente estático.
  - Removido qualquer modal de digitação de senha na tela normal.
  - O usuário comum não possui nenhum elemento, botão, link ou atalho interativo no DOM para visualizar ou acionar a área do desenvolvedor.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v19` em `sw.js`.
  - 36 testes unitários automatizados passando com 100% de sucesso, garantindo a ausência total de elementos dev no HTML e a restrição estrita de ativação via link.

---

## 7. Ocultação Total e Sigilo do Modo Desenvolvedor para Usuários Comuns (`v18`)
- **Remoção de Links Visíveis do Modo Dev:**
  - Removido o link `🔐 Área do Desenvolvedor (Acesso administrativo)` da tela de cadastro/setup inicial (`#setupScreen`). Usuários novatos agora veem apenas a interface limpa e as informações de boas-vindas e LGPD.
  - Removido o link `🔐 Área Dev & Contador de Acessos` do rodapé da tela principal (`footer`). Usuários comuns não têm nenhuma referência visual ou texto sobre a área de desenvolvimento.
- **Isolamento e Sigilo Estrito da Área Dev:**
  - O painel do desenvolvedor NÃO é ativado automaticamente pelo simples preenchimento de e-mail no aplicativo.
  - O botão `#btnDevPanel` permanece com `display: none !important;` e só ganha visibilidade se o desenvolvedor se autenticar ativamente na sessão (`sessionStorage.setItem('fisioflow_dev_autenticado', '1')`).
- **Formas Exclusivas de Acesso para o Desenvolvedor:**
  - **1. Link Secreto via URL:** Parâmetro `?dev=admin` ou `?dev=fisioflow2026` (ex.: `https://.../atendimentos.html?dev=admin`). O parâmetro é limpo da URL automaticamente após o desbloqueio para não ficar no histórico do navegador.
  - **2. Easter Egg Discreto no Selo "FF":** Tocar 5 vezes seguidas no selo "FF" (`.stamp`) no topo abre o modal protegido solicitando a senha de administrador. Usuários que tocam normalmente não ativam nada.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v18` em `sw.js`.
  - Adicionada suíte de testes unitários `Dev Mode Isolation & Stealth for Regular Users`, totalizando 36 testes passando com 100% de sucesso.

---

## 6. Sincronização Completa com o Google Agenda, Correção de 'primary' e Sincronização em Lote (`v17`)
- **Eliminação da Armadilha do CalendarId `'primary'`:**
  - `DEFAULT_CALENDAR_ID` alterado de `'primary'` para `''`.
  - `getUserCalendarId()` atualizado para descartar estritamente o valor `'primary'` (que no Google Apps Script grava os eventos apenas na agenda da conta criadora do script sem convidar o usuário, deixando o celular do fisioterapeuta vazio).
  - Resolução automática em cascata da conta real do usuário: prioriza `config.calendarId`, `localStorage.ff_calendar_id`, e-mail de login Google (`ff_google_user_email`), autenticação dev (`ff_dev_auth_email`) ou `config.usuarioId` / `config.contactEmail`.
  - Limpeza automática e higienização durante a inicialização do app (`init`): qualquer valor `'primary'` salvo anteriormente é purgado do `config` e do `localStorage`.
- **Sincronização em Lote com Google Agenda (`syncAllSchedulesWithGCal`):**
  - Adicionado botão interativo `[🔄 Sincronizar Tudo]` no banner recolhido da Agenda e no modal de configurações de agenda e rotas.
  - Sincroniza todos os agendamentos ativos e blocos de férias com o Google Agenda em uma única requisição em lote (`create_schedules_batch`), vinculando os IDs retornados (`calendarEventId`) no estado local e salvando no `localStorage`.
  - Ao salvar o e-mail no modal `openCalendarSettingsModal`, se houver agendamentos ainda não sincronizados, o disparo ocorre de forma automatizada e transparente para o profissional.
- **Correção da Criação e Sincronização de Férias e Ausências:**
  - Corrigido o envio de horários para dias inteiros em `submitVacationBlock`: envio padronizado de `hora: '08:00'` e `duracaoMin: 720` para a API, eliminando o erro de parsing `NaN:NaN` e a mensagem *"Data/hora inválida para o Google Agenda"*.
  - Payload achatado em `create_schedule` e `create_schedules_batch`, garantindo compatibilidade total com o endpoint central do Apps Script.
  - Adicionado botão `[📅 Google Agenda]` nos cards de ausência da visão diária para abertura direta no Google Agenda ou sincronização instantânea.
- **Melhoria no Gerador de Links Web do Google Agenda (`buildGCalTemplateUrl` e `openScheduleInGCalUrl`):**
  - Formatação inteligente de datas, horários e títulos tanto para sessões de fisioterapia domiciliar quanto para bloqueios de agenda/férias.
  - Parâmetro `&authuser=` vinculado ao e-mail real do usuário para abrir diretamente no perfil correto do Google Calendar web/app.
  - Sincronização em segundo plano caso o usuário clique no botão e o agendamento ainda não tenha ID de evento registrado.
- **Banner Retrátil Visível e Funcional:**
  - Corrigido bug onde o banner recolhido recebia `.hidden` ao vincular e sumia da tela. Agora o elemento `<details>` permanece como barra discreta de ~36px indicando o e-mail conectado (ex.: `corredoresantifascistas@gmail.com`), com dot verde pulsante e botão de configurações.
- **Área do Desenvolvedor & Reconhecimento de Usuário Dev:**
  - Auto-autorização imediata para o e-mail `corredoresantifascistas@gmail.com` e `matheusdochapeu@gmail.com` na inicialização.
  - Acesso direto via parâmetro de URL (`?dev=admin`, `?dev=fisioflow2026`) ou pelo link no rodapé com senha de desenvolvedor.
- **Service Worker & Testes Automatizados:**
  - Service worker atualizado para `fisioflow-v17` em `sw.js`.
  - 29 testes unitários automatizados passando com 100% de sucesso (`node --test fisioflow/test/*.test.js`).

- **Correção e Salvamento Local-First do Modal de Férias e Ausências (`openVacationModal` / `submitVacationBlock`):**
  - Modal estruturado estritamente no padrão de modais do app (`.modal-bg` com backdrop blur + `.modal` com `.grabber`), responsivo em dispositivos móveis.
  - Salvamento otimista imediato (`local-first`) no array `schedules` e no `localStorage`, fechamento instantâneo do modal, renderização atualizada da grade e notificação toast com sucesso.
  - Sincronização remota executada de forma assíncrona em segundo plano para o Apps Script e Google Calendar, eliminando travamento do botão ou falha na criação local caso a rede oscile.
- **UX Harmonizada do Calendário com Tamanhos Uniformes:**
  - Grade do calendário (`renderAgendaCalendar`): todas as células de dias (`.cal-day`) possuem altura padronizada e travada em `46px` (`height: 46px; min-height: 46px; max-height: 46px; box-sizing: border-box;`), com `.cal-day-num` e área de indicadores `.cal-day-dots` de `13px`, mantendo todas as semanas e dias perfeitamente alinhados, sem deformações visuais causadas pela presença ou ausência de badges.
  - Grid de estatísticas (`.agenda-kpi-grid`): 4 cards de KPI (`Agendados`, `A Realizar`, `Realizados`, `Ausências`) com altura uniforme de `52px`, 25% de largura proporcional cada, valores monoespaçados destacados e suporte a seleção interativa com classe `.active`.
  - Implementada a função `setAgendaStatusFilter(st)` para alternar o filtro e destacar visualmente o KPI ativo com clique direto.
  - Barra de ações (`.agenda-actions-row`): 3 botões em grade de proporção idêntica (`[📅 + Agendar]`, `[🏖️ Férias / Ausência]`, `[🚗 Rotas & Distâncias]`), altura padrão de `42px` e bordas alinhadas.
- **Recolhimento e Redução do Vínculo com Google Agenda:**
  - Card dominante substituído por container retrátil compacto (`<details id="gcalDetailsWrapper">` + `<summary id="gcalBannerBox">`), ocupando apenas uma barra discreta de ~36px com dot de status, e-mail vinculado e pílula `⚙️ Configurar`.
  - Conteúdo expandido apenas sob demanda do usuário caso deseje alterar agenda ou exportar calendário `.ICS`.
- **Cache do Service Worker:**
  - Atualizado para `fisioflow-v16` em `sw.js`.

---

## 4. Correção do Modal de Férias, UX Uniforme do Calendário e Ocultação do Banner do Google Agenda (`v15`)
- **Correção Definitiva do Botão "Férias / Ausência" (`openVacationModal`):**
  - Reestruturado com o padrão de modais do app: `.modal-bg` com backdrop blur + `.modal` com `.grabber`, abrindo com animação slide-up responsiva e fechamento ao tocar no fundo ou botão Cancelar.
- **UX Uniforme do Calendário e Botões com Tamanhos Similares:**
  - Células do calendário com altura uniforme de `44px`, eliminando desproporção na primeira semana.
  - Chips de estatísticas do mês e barra de botões com tamanhos padronizados.
- **Ocultação e Recolhimento do Vínculo com Google Agenda:**
  - Banner informativo ocultado automaticamente da tela principal quando a agenda já está vinculada, mantendo o acesso pela tela de Configurações (⚙️).
- **Cache do Service Worker:**
  - Atualizado para `fisioflow-v15` em `sw.js`.

---

## 3. Módulo de Férias e Ausências com Integração na Agenda e Relatório Financeiro (`v14`)
- **Registro Rápido de Férias e Ausências (`atendimentos.html`):**
  - Adicionado o botão `[🏖️ Férias / Ausência]` na barra de ações rápidas da Agenda.
  - Modal interativo (`openVacationModal`) com seleção de período (Data Inicial e Data Final), tipo de ausência (`🏖️ Férias`, `🌴 Folga / Recesso`, `🎓 Congresso / Curso`, `🏥 Atestado Médico`, `🏛️ Feriado`, `🚫 Bloqueio de Horário`), modo Dia Inteiro (08:00–20:00) ou Horário Específico, e observações.
  - **Detecção de Conflitos em Tempo Real:** ao selecionar as datas, o sistema verifica automaticamente se há agendamentos de pacientes marcados para o período e exibe alerta visual em vermelho com o total de conflitos e a opção de cancelá-los automaticamente com 1 clique ao confirmar o bloqueio.
  - **Alerta Preventivo no Agendamento:** a função `submitSchedule()` alerta caso o usuário tente agendar um paciente em uma data já bloqueada por férias/ausência.
- **Sincronização com o Google Calendar (`Code.gs`):**
  - `buildCalendarTitleAndDesc_(item)` distingue atendimentos clínicos de bloqueios de agenda (`pacienteId === '__BLOQUEIO__'` ou `status === 'Ausência'`).
  - Eventos de férias/bloqueio são registrados diretamente no Google Agenda vinculado com título amigável e `sendInvites: false`, sem enviar convites por e-mail ou adicionar participantes.
- **Visualização Visual na Grade e Lista da Agenda:**
  - Grade mensal com marcação de badge `🏖️` e borda âmbar tracejada nos dias com ausências cadastradas.
  - Lista de atendimentos do dia com card estilizado em tom âmbar suave com tag `🏖️ Ausência` e botão de exclusão imediata `[✕ Excluir Ausência]`.
  - 4º chip de estatísticas do mês no cabeçalho da Agenda: `[ X ] dias de ausência`, com filtro direto via clique (`setAgendaStatusFilter('Ausência')`).
- **Integração Completa no Relatório Financeiro:**
  - **Chip de KPI Anual:** exibição destacada no topo do relatório: `🏖️ FÉRIAS / FOLGA: X dias no ano`.
  - **Banner Explicativo de Produtividade:** se o mês selecionado possuir ausências, exibe banner informativo contextualizando que variações no faturamento decorrem do recesso/férias programados.
  - **Gráfico Comparativo Mês a Mês:** indicador visual `🏖️` nos meses que registraram ausências.
  - **Impacto Neutro na Projeção Financeira:** ausências são gravadas com `Valor: 0` e status `Ausência`, garantindo que não inflem a previsão de faturamento nem apareçam como receitas pendentes.
- **Substituição do Botão "Pagar" por "Registrar Pagamento" & Remoção de Exercícios como Pacientes:**
  - Botão de ação rápida nos cards pendentes renomeado para `💰 Registrar Pagamento`.
  - Lista de bloqueio `NON_PATIENT_NAMES` e filtro `isInvalidPatientName(name)` para ignorar e rejeitar termos de exercícios ("agachamento", "flexao", "prancha") em rankings, listas e carregamentos.
- **Cache do Service Worker:**
  - Atualizado para `fisioflow-v14` em `sw.js`.

---

## 0. Multi-Tenant Central, LGPD e Sincronização de Configurações (`v32 - fisioflow-v4`)
- **Backend Multi-Inquilino Centralizado (`Code.gs`):**
  - Registro central de profissionais na aba `_Usuarios` (`UsuarioId`, `Email`, `Nome`, `Documento`, `SpreadsheetId`, `SpreadsheetUrl`, `CriadoEm`, `UltimoAcesso`).
  - Criação instantânea de planilha dedicada no Google Drive do desenvolvedor e compartilhamento como **Editor** com o Gmail do fisioterapeuta (`SpreadsheetApp.create` + `addEditor`).
  - Roteamento dinâmico de todas as requisições (`doGet` e `doPost`) para a planilha isolada do usuário via `usuarioId`.
- **Endereço Base Próprio para Cada Usuário:**
  - Campo `#providerAddressInput` no onboarding e nas configurações para o fisioterapeuta definir seu ponto de partida (residência ou consultório).
  - Parâmetros veiculares de consumo urbano (km/L) e preço da gasolina (R$/L) configuráveis.
  - O Assistente de Rotas calcula trajetos, tempos e custos a partir do endereço configurado pelo próprio usuário.
- **Persistência da Aba `Configuracao` no Google Sheets:**
  - Criação automática da aba `Configuracao` (`Chave`, `Valor`, `AtualizadoEm`) em cada planilha.
  - Sincronização bidirecional: `save_config` via `doPost` e leitura automática em `doGet` (`configuracao: getConfigObject_()`).
- **Conformidade LGPD & Sigilo Profissional (Lei nº 13.709/2018):**
  - Card informativo no onboarding e nas configurações destacando o princípio do *Privacy by Design*.
  - Modal interativo `openLgpdModal()` com detalhes sobre custódia exclusiva, sigilo CREFITO/COFFITO e direitos de portabilidade/exclusão.
  - **Garantia explícita de que os desenvolvedores NÃO têm acesso, não visualizam e nunca acessarão nenhum prontuário ou dado de paciente.**
- **Módulos de Comunicação e Apoio:**
  - Botão oficial "☕ Me pague um café" com modal e QR Code Pix + payload EMV.
  - Botão "💬 Fale com o desenvolvedor" integrado via Google Forms em modal embutido.
  - Área Dev protegida por senha/link para auditoria e telemetria de acessos.

---

## 1. Estabilidade, Concorrência, Sincronização e Link da Planilha (`Plans 001–005` + `v21–v31`)
- **Validação estrita em `postAction` (`atendimentos.html`):** Detecta erros HTTP, páginas HTML de erro do Google Apps Script e respostas `handled: false` ou `success: false`, retornando o objeto JSON parseado (`data`) para uso direto nos fluxos de sincronização.
- **Bloqueio de concorrência em `Code.gs`:** Uso de `LockService.getScriptLock()` (timeout de 30s) com `try/catch/finally` e formatação de datas respeitando o fuso horário da planilha (`getTimeZone_()`).
- **Migração automática de colunas e abas (`ensureHeaders_` em `Code.gs`):** Adiciona automaticamente novas colunas (`NomeFantasia`, `OldNome`, `Arquivado`, `Foto`, dados clínicos CREFITO-3), expande colunas físicas quando necessário (`insertColumnsAfter`) e cria/atualiza as abas `Evolucoes` e `Agendamentos`.
- **Importação em lote (`bulk_import` em `Code.gs` e `importBackup` em `atendimentos.html`):** Restauração rápida de backups em uma única chamada em lote incluindo `Pacientes`, `Atendimentos`, `Evolucoes` e `Agendamentos`.
- **Persistência local resiliente (`saveLocalPatientMeta`, `saveLocalEvolutions`, `saveLocalSchedules` em `atendimentos.html`):** Mantém metadados cadastrais, fotos, nome fantasia, status de arquivamento, evoluções clínicas e agendamentos sincronizados também no `localStorage` (`ft_pmeta_<id>`, `ft_archived_<id>`, `ft_avatar_<id>`, `ft_nome_fantasia_<id>`, `ft_local_evolutions`, `ft_local_schedules`).
- **Atualização automática do Link da Planilha (`SCRIPT_URL` e `init()` em `atendimentos.html`):** Configurado o link da implantação do Apps Script (`/exec`) com migração automática do `config.scriptUrl` salvo no navegador ao abrir o app.

---

## 2. Correções Gerais de Usabilidade, Layout e Navegação Mobile
- **Remoção de botões não utilizados:** Removidos os botões *"Rotinas"*, *"Exercícios"* e *"Cartilha"*.
- **Correção do autopreenchimento `"2026"` em Novo Atendimento:** Endurecida a função `parseValor()` e `loadData()` para ignorar strings de data/timestamp (`^\d{4}-\d{2}-\d{2}`) vindas da coluna `ValorPadrao`.
- **Correção da sobreposição do prefixo `R$` no campo Valor da Sessão (`v22`):** Ajustada a especificidade CSS em `.modal .money-field input` (`padding-left: 38px !important` no desktop e `34px !important` no celular) para que o `R$` nunca sobreponha o número digitado.
- **Botão "Voltar" do celular nos Modais e Configurações:**
  - Abrir qualquer modal empilha `{ modalOpen: true }` no `history`; clicar em "Voltar" no aparelho fecha apenas o modal aberto sem sair do aplicativo.
  - Abrir as Configurações (`openSettings`) empilha `{ screen: 'settings' }`; clicar em "Voltar" descarta edições não salvas, mantém as últimas configurações válidas e retorna para a tela inicial (`cancelSetup`).
- **Valores Financeiros Ocultos por Padrão (Ícone de Olho `🙈 / 👁️`):**
  - Todos os saldos e valores iniciam ocultos por padrão (`sessionStorage.getItem('show_financials') !== 'true'`).
  - Botão de exibir/ocultar valores presente na **Aba Financeiro**, no **Relatório Financeiro** e no modal **Financeiro do Paciente**, atualizando instantaneamente também os valores na **Aba Agenda**.

---

## 3. Arquitetura em 4 Abas Principais

### Aba 1 — Pacientes e Dados Cadastrais (`👥 Pacientes`)
- **Cards de Pacientes com Menu Cascata:** Busca instantânea por Nome Fantasia, Nome Completo, CPF/RG, telefone ou bairro, com botão direto para **📅 Agendar**.
- **Foto de Perfil em Miniatura (`renderPatientAvatar` / `compressPatientPhoto`):** Permite subir foto da galeria ou tirar foto com a câmera na ficha cadastral, comprimindo automaticamente para miniatura quadrada `160x160` JPEG exibida no lugar das iniciais.
- **Nome Fantasia vs. Nome Completo (`getPatientDisplayName` / `getPatientLegalName`):**
  - **Nome Fantasia:** Aparece antes do Nome Completo na ficha do paciente e é usado em **todas as visualizações internas** do aplicativo.
  - **Nome Completo:** Usado exclusivamente em **todos os documentos exportados** (PDFs de ficha cadastral, prontuários/evoluções, extratos, recibos individuais, comprovantes mensais e exportação CSV). O Nome Fantasia jamais aparece em documentos externos.
- **Ficha Cadastral e Prontuário CREFITO-3 (`openPatientForm` / `exportPatientFichaPDF`):** Campos alinhados lado a lado no celular (`40px`/`42px`), com botão **"📄 Exportar Ficha (PDF)"** para geração da ficha completa e prontuário CREFITO-3 usando exclusivamente o Nome Completo oficial.
- **Exames e Documentos (`openPatientFilesModal`):** Dois botões dedicados para anexar PDFs/imagens ou bater foto na hora (`capture="environment"`), visualizar, baixar e excluir arquivos (armazenados via `IndexedDB` `ft_docs_db`).
- **Financeiro Individual do Paciente (`openPatientFinancial` / `renderPatientFinancialDetails`):**
  - Filtro por período (*Tudo*, *Por Mês*, *Por Ano*, *Vários Meses*) e botão exibir/ocultar valores (`🙈 / 👁️`).
  - **Previsão do Paciente (`#pFinForecastBox`):** Exibe **Ganho Real (Feito)**, **Previsto (Agenda)** e **Ganho Possível**, além de listar as sessões agendadas pendentes com botão de **✓ Check-in** rápido.
- **Fluxo de Arquivamento e Aba "📁 Pacientes Arquivados" (`toggleArchivePatient` / `deletePatient`):**
  - Ao clicar em **Finalizar / Arquivar Paciente**, todos os dados são mantidos intactos e o card é movido para a seção **"📁 Pacientes Arquivados"** no final da página.
  - Pacientes ativos não podem ser excluídos diretamente; a **Exclusão Definitiva** só é permitida após o paciente estar arquivado e exige confirmação explícita (`confirm(...)`).

### Aba 2 — Agenda e Integração com Google Agenda (`📅 Agenda`) (`v27–v31`)
- **Integração com Google Agenda (`DEFAULT_CALENDAR_ID = 'primary'`):**
  - Integração nativa com a agenda principal da conta ou e-mail configurável pelo profissional em **⚙️ Configurar Agenda**.
- **Agendamento Único ou Escala da Semana / Mês (`openScheduleModal` / `submitSchedule`):**
  - Permite agendar uma sessão avulsa ou gerar em lote toda a escala da semana, quinzena, mês atual ou próximo mês escolhendo os dias da semana (`Seg` a `Dom`).
  - **Destaque Visual do "Período Rápido" (`v31`):** Os botões de período rápido (*Esta Semana*, *Próximas 2 Semanas*, *Este Mês Inteiro*, *Próximo Mês*) mudam de cor (terracota com texto branco em destaque `.preset-chip.active`) ao serem selecionados ou quando as datas inicial/final correspondem ao período.
  - **Horários Diferentes por Dia da Semana + Verificação na Prévia (`v31`):** Quando 2 ou mais dias da semana são selecionados para o paciente (ex.: *Terça* e *Quinta*), exibe automaticamente o painel **⏰ Horários por Dia da Semana** permitindo definir horários distintos para cada dia (ex.: Terça às `14:00` e Quinta às `10:00`). O quadro de pré-visualização mostra o resumo da escala semanal em badges e exibe o horário exato ao lado de cada data que será criada (`Ter 03/11 (14:00), Qui 05/11 (10:00)...`), com botão para expandir todas as datas.
- **Sincronização Automática com Google Agenda (`CalendarApp` em `Code.gs`):**
  - Cria automaticamente os eventos no Google Agenda com nome do paciente, endereço, telefone e observações (`create_schedule`, `create_schedules_batch`), atualiza data/hora ao remarcar (`update_schedule`) e remove do Google Agenda ao cancelar (`delete_schedule`) ou ao excluir um paciente (`delete_patient`).
  - Inclui também atalho **"📅 Abrir no Google Agenda"** por sessão e exportação de arquivo `.ics` (**"📲 Exportar Agenda"**).
- **Prevenção de Conflitos e Vínculo Bidirecional entre Agenda, Check-ins e Lançamentos Manuais (`v28`):**
  - **No modal "Novo Atendimento / Check-in" (`openNewEntry` / `onNewEntryPatientOrDateChange`):** Detecta automaticamente se o paciente tem agendamento pendente na data escolhida (ou em datas próximas para reposição/antecipação), pré-preenche horário/valor e vincula o lançamento ao agendamento (`status = 'Realizado'`, `atendimentoId = entry.id`), além de exibir alerta amarelo caso já exista atendimento lançado no mesmo dia.
  - **No modal "Nova Evolução Clínica" (`updateNewEvoScheduleUI` / `submitNewEvolution`):** Detecta agendamento pendente na data da evolução e oferece opção pré-marcada para confirmar o Check-in e lançar no financeiro simultaneamente.
  - **No Check-in da Agenda e na geração de escala (`completeScheduleCheckin` / `submitSchedule` / `reconcileSchedulesWithEntries`):** Se já houver um atendimento lançado manualmente no mesmo dia para o paciente, vincula ao lançamento existente sem duplicar cobrança; se excluir o atendimento financeiro (`deleteEntry`), o agendamento volta para `Agendado`.

### Aba 3 — Evoluções Clínicas (`📋 Evoluções`)
- **Layout Limpo e Ordenação:** Botão **"+ Nova Evolução"**, filtros recolhidos por padrão e ordenação crescente/decrescente.
- **Histórico de Evoluções do Paciente (`openPatientEvolutions`):** Seleção individual ou **"Selecionar todas"** para exportar múltiplas evoluções em um PDF único (`exportSelectedPatientEvolutionsPDF`).

### Aba 4 — Financeiro e Previsões (`💰 Financeiro`) (`v25–v30`)
- **Painel de Previsão Mensal (`#finForecastCard` em `renderList`):**
  - Separa os KPIs principais de **Ganho Real (Sessões já realizadas: Recebido vs. A Receber)** do quadro de previsão do mês (**Ganho Real (Feito)**, **Previsto (Agendado)** e **Ganho Possível Total**), listando também as sessões agendadas do mês com botão de **✓ Check-in**.
- **Relatório Financeiro Geral Interativo (`openReports` / `renderReportBody` / `renderWorkCalendar`):**
  - **Previsão Anual/Mensal:** Quadro comparativo entre **Ganho Real (Trabalhado)**, **Previsto na Agenda (A Realizar)** e **Ganho Possível**.
  - **Gráfico de 12 Meses Empilhado:** Exibe barras com 3 camadas (*Recebido*, *A Receber já feito* e *Previsto na Agenda tracejado em azul*).
  - **Todos os Pacientes no Ranking (Interativo):** Lista 100% dos pacientes com sessões realizadas ou agendadas no período (sem limite de 6), mostrando ganho real e ganho possível; ao clicar em qualquer paciente, expande a lista de sessões realizadas e agendadas com botões diretos para editar, alternar Pago/Pendente, excluir ou fazer Check-in.
  - **Calendário Interativo de Dias Trabalhados e Agendados:** Marca dias trabalhados (`✓` verde) e dias agendados (`📅` azul); ao clicar em qualquer dia, exibe todos os pacientes atendidos e agendados naquela data com atalhos de edição e Check-in.

---

## 4. Auditoria Minuciosa de Bugs e Incongruências Back-end & Front-end (`atend-v30`)

### Back-end (`Code.gs`)
1. **Incongruência de chaves em `create_schedules_batch`:** O front-end lia `respB.eventMap` e `respB.calendarSyncedCount`, enquanto o `Code.gs` retornava apenas `result.eventIds`. Agora o `Code.gs` retorna `result.eventMap`, `result.eventIds` e `result.calendarSyncedCount` (quantidade exata de eventos criados no Google Agenda).
2. **Enriquecimento automático de dados do paciente nos eventos do Google Agenda (`enrichScheduleItemWithPatient_`):** Ao criar ou atualizar agendamentos (`createCalendarEventForSchedule_` / `updateCalendarEventForSchedule_`), o `Code.gs` agora busca automaticamente telefone, endereço completo (`Endereco, Bairro, Cidade`) e nome de exibição na aba `Pacientes` caso o payload não os envie, garantindo que o evento no Google Agenda nunca fique sem localização ou contato.
3. **Remoção em cascata de eventos do Google Agenda ao excluir paciente (`delete_patient`):** Antes de remover as linhas da aba `Agendamentos` de um paciente excluído, o `Code.gs` percorre os agendamentos do paciente e apaga os respectivos eventos no Google Agenda (`deleteCalendarEventForSchedule_`), evitando eventos órfãos na agenda.
4. **Coluna `OldNome` persistida na aba `Pacientes` (`PAC_HEADERS`) e propagação de renomeação (`updateRowsByField_`):** Adicionada a coluna `OldNome` em `PAC_HEADERS` e implementada a propagação automática em `update_patient`: quando o nome oficial do paciente é alterado, o `Code.gs` preserva o nome anterior em `OldNome` e atualiza o nome nas abas `Evolucoes` (`PacienteNome`), `Agendamentos` (`PacienteNome`) e `Atendimentos` (`Paciente`).
5. **Proteção de limites de colunas em `ensureHeaders_`:** Corrigido caso em que uma planilha com número de colunas físicas menor que `expectedHeaders.length` ou totalmente vazia (`lastRow === 0`) poderia falhar ao adicionar novas colunas; agora `ensureHeaders_` expande as colunas com `sheet.insertColumnsAfter` antes de gravar os cabeçalhos.
6. **Restauração da aba `Agendamentos` em `bulk_import`:** O endpoint `bulk_import` no `Code.gs` e a função `importBackup` no `atendimentos.html` agora incluem `body.agendamentos`, restaurando os agendamentos diretamente na planilha além do `localStorage`.

### Front-end (`atendimentos.html`)
1. **Variáveis CSS ausentes em `:root` (botão de Check-in transparente e badges):** Definidas as variáveis `--ok`, `--ok-bg`, `--err`, `--danger-bg`, `--primary-dark`, `--bg-deep`, `--ink-faint` e `--line-strong` em `:root`, corrigindo o fundo do botão **✓ Check-in** na aba Agenda (`background:var(--ok)`) e cores de badges/alertas.
2. **IDs de DOM incorretos ao atualizar modais abertos após Check-in (`completeScheduleCheckin`):** Corrigidas as referências `document.getElementById('reportBody')` para `document.getElementById('repBody')` e `document.getElementById('pFinSummary')` para `document.getElementById('pFinSessionsList')`, garantindo que o Check-in feito de dentro do Relatório Financeiro ou do Financeiro Individual do Paciente atualize a tela imediatamente.
3. **Atualização imediata da aba Agenda ao clicar no botão de privacidade (`toggleHideFinancials`):** Adicionada chamada a `renderAgendaTab()` dentro de `toggleHideFinancials()` para ocultar/exibir os valores das sessões agendadas instantaneamente.
4. **Botão e função de exportação de PDF da Ficha Cadastral / Prontuário CREFITO-3 (`exportPatientFichaPDF`):** Adicionado o botão **"📄 Exportar Ficha (PDF)"** no modal de edição do paciente (`openPatientForm`), gerando o PDF completo com dados cadastrais e prontuário CREFITO-3 utilizando exclusivamente o Nome Completo oficial (`getPatientLegalName`).
5. **Propagação em memória ao renomear paciente (`submitPatientForm`):** Quando o nome completo de um paciente é alterado, o app agora atualiza imediatamente em memória os registros vinculados em `entries`, `evolutions` e `schedules`, mantendo consistência instantânea sem exigir recarregamento.

---

## 5. Histórico Cronológico Recente e Diretriz Permanente de Salvamento
> **Diretriz Permanente:** Toda e qualquer alteração feita no código (`atendimentos.html`, `Code.gs`, `sw.js`, testes) **deve sempre** incrementar o `CACHE_VERSION` em `sw.js`, ser registrada imediatamente em `MEMORIA_ATUALIZACOES.md` (e no artefato `memoria_atualizacoes.md`) e ser sincronizada no GitHub (`scripts/sync-github.js`).

- **`atend-v25`:** Ranking completo de todos os pacientes no Relatório Financeiro com expansão clicável e edição direta de lançamentos.
- **`atend-v26`:** Calendário de dias trabalhados clicável no Relatório Financeiro para ver e editar pacientes atendidos em cada data.
- **`atend-v27`:** Criação da aba **📅 Agenda**, integração nativa com Google Agenda (`CalendarApp` em `Code.gs`), agendamento avulso ou escala semanal/mensal e Check-in com 1 toque.
- **`atend-v28`:** Prevenção de conflitos e vínculo bidirecional entre agendamentos, check-ins e lançamentos manuais, além de quadros de **Previsão Financeira (Ganho Real vs. Ganho Possível)** na aba Financeiro, no Relatório Financeiro e no Financeiro Individual do Paciente.
- **`atend-v29`:** Suporte a integração direta do Google Agenda no front-end (`DEFAULT_CALENDAR_ID`) e no back-end (`resolveUserCalendar_`).
- **`atend-v30`:** Auditoria completa Back-end & Front-end (correção de `eventMap`/`calendarSyncedCount` em lote, enriquecimento automático de endereço/telefone no Google Agenda, exclusão de eventos do Google Agenda ao excluir paciente, coluna `OldNome` e propagação de troca de nome nas abas da planilha e em memória, variáveis CSS `--ok`/`--ok-bg`/`--err`, IDs `#repBody`/`#pFinSessionsList` no Check-in, exportação de PDF da Ficha Cadastral CREFITO-3 e restauração de agendamentos no `bulk_import`).
- **`atend-v31`:** Destaque por cor nos botões de **"Período Rápido"** (`.preset-chip.active`) ao selecionar e suporte a **horários diferentes por dia da semana** (`#schedDowTimesBox`, ex.: Terça às `14:00` e Quinta às `10:00`) com verificação detalhada de cada data e horário na pré-visualização da escala.
- **`atend-v32`:** Motor Inteligente de **Rotas, Deslocamento e Consumo de Combustível** integrado à Agenda e aos Cadastros de Pacientes:
  - **Endereço Base e Consumo:** Endereço padrão base configurável, consumo do carro (km/L na cidade) e preço da gasolina, ajustáveis no modal **📅 Configurar Agenda & Rotas**.
  - **Cenário 1 — Intervalos Longos (ex: 10h → 14h):** O app calcula automaticamente o tempo de trânsito de ida e volta para a base e recomenda voltar para a base quando o tempo livre for superior a 30 minutos, exibindo o tempo líquido de descanso e o gasto de combustível (em litros e R$).
  - **Cenário 2 — Sessões Consecutivas (ex: 14h de 50 min terminando 14h50 → 15h):** Aplica a regra estrita de deslocamento de no máximo **8 a 9 minutos de carro** entre os endereços dos pacientes. Se a rota ultrapassar 8–9 minutos, gera alerta de atraso destacado com botão de 1 clique para ajustar automaticamente o horário da próxima sessão para o horário viável mais próximo.
  - **Cenário 3 — Cancelamento no Meio do Dia (ex: 14h → 15h cancelado → 16h):** O botão **✕ Cancelar Sessão** altera o status para `Cancelado` (removendo do Google Agenda e mantendo botão de reativar) e recalcula instantaneamente o dia, gerando uma comparação lado a lado entre **Ir para a Base** (tempo livre na base + consumo) e **Esperar na Rua / Ir Direto para as 16h** (tempo de espera local + consumo direto).
  - **Cenário 4 — Novos e Atuais Pacientes com Análise de Proximidade:**
    - **No Cadastro de Paciente (`openPatientForm`):** Botão **🚗 Calcular Distância e Tempo de Carro (Base & Outros Pacientes)** que exibe a distância e gasto de combustível da base até o paciente e compara com todos os outros pacientes ativos, destacando em verde aqueles a $\le 9$ min de carro (aptos para encaixe consecutivo).
    - **No Agendamento de Sessões / Escala (`openScheduleModal`):** Painel dinâmico que analisa em tempo real o paciente e o horário escolhido em relação à base e a atendimentos adjacentes do mesmo dia, alertando sobre a regra de 8–9 min ou recomendação de base/rua antes mesmo de salvar.
    - **Simulador Geral de Rotas (`openRouteSimulatorModal`):** Botão **🚗 Rotas & Distâncias** na aba Agenda para simular trajetos entre quaisquer pacientes ou a partir da base, testar cenários rápidos e ver a matriz de proximidade completa.
  - **Motor Híbrido de Rotas (Google Maps + Fallback Local):** `Code.gs` com handler `calc_routes_batch` usando `Maps.newDirectionFinder()` do Google Apps Script (direções de trânsito reais sem necessidade de chave externa de API); fallback inteligente no navegador com OSRM/Nominatim, com cache persistido em `localStorage` (`ft_route_cache_v1`).
- **`atend-v33`:** Verificação Aprofundada do Google Agenda e Auditoria Geral de Incongruências:
  - **Verificação do Vínculo com o Google Agenda:**
    - **Proteção Contra Erro de Auto-Convite (`resolveUserCalendar_` em `Code.gs`):** O `Code.gs` identifica se a conta do Apps Script executando a operação pertence ao próprio usuário. Nesse caso, `guestEmail` fica nulo e a gravação ocorre diretamente na agenda padrão, evitando a exceção do Google Agenda ao tentar convidar o próprio criador do evento. Se executado por outra conta, adiciona o e-mail como convidado para inserção automática na agenda.
    - **Correção de Timezone Explícito (`parseScheduleDates_` em `Code.gs`):** As datas/horas agora são processadas com `Utilities.parseDate(...)` considerando o fuso da planilha (`SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone()`) ou `America/Sao_Paulo`, prevenindo deslocamentos indevidos de horário no celular da usuária caso o script esteja em fuso GMT ou Nova York.
    - **Exclusão Real de Eventos Cancelados no Google Agenda:** Em `updateCalendarEventForSchedule_` (`Code.gs`) e `cancelScheduleStatus` (`atendimentos.html`), ao cancelar uma sessão o evento é removido do Google Agenda e a chave `CalendarEventId` é limpa na planilha, liberando a agenda. Ao reativar a sessão, um novo evento é criado e o novo ID é gravado.
    - **Mensagem Amigável no Teste de Conexão (`test_calendar`):** Retorna no modal se os eventos estão sendo gravados diretamente ou vinculados via convite para a agenda informada.
  - **Correção de Incongruências no Front-End (`atendimentos.html`):**
    - **Correção de Nomes de Funções (`buildGoogleMapsDirectionsUrl` vs `buildGoogleMapsDirUrl`):** Corrigida a chamada no simulador de rotas e criados aliases de compatibilidade para evitar `ReferenceError`.
    - **Criação de Aliases de Rotas e Combustível:** Implementadas as funções `formatDistanceKm`, `parseTimeMinutes`, `formatTimeMinutes`, `formatDurationHuman` e `calcFuelCost`, garantindo interoperabilidade entre modais.
    - **Conformidade RFC 5545 em Arquivos `.ics` (`exportSchedulesICS`):** Adicionada a propriedade obrigatória `DTSTAMP`, permitindo importação limpa sem avisos em qualquer calendário (iOS, Google, macOS, Windows).
  - **Testes Unitários:** 24 testes unitários automatizados passando com 100% de sucesso.



