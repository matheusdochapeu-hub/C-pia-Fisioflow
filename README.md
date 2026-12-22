# FisioFlow 🌿

> **Aplicativo PWA completo de gestão clínica, atendimentos domiciliares, prontuários CREFITO e controle financeiro para fisioterapeutas.**

[![Licença MIT](https://img.shields.io/badge/licença-MIT-green.svg)](LICENSE)
[![PWA Ready](https://img.shields.io/badge/PWA-Instalável%20%26%20Offline-orange.svg)](https://developer.mozilla.org/pt-BR/docs/Web/Progressive_web_apps)
[![Google Apps Script](https://img.shields.io/badge/Backend-Google%20Apps%20Script-blue.svg)](https://developers.google.com/apps-script)
[![Testes Automatizados](https://img.shields.io/badge/Testes-100%25%20Aprovados-success.svg)](test/)

---

## 💡 Sobre o FisioFlow

O **FisioFlow** é um aplicativo mobile-first (Progressive Web App - PWA) desenvolvido para solucionar os desafios da rotina de profissionais de fisioterapia (atendimento domiciliar e consultório): cadastro de pacientes, prontuários e evoluções clínicas em conformidade com o CREFITO, agendamento de sessões com cálculo inteligente de rotas e combustível, e gestão financeira completa com recibos e relatórios em PDF.

Os dados clínicos ficam armazenados de forma **gratuita, segura e privada** no aparelho do profissional e, nas contas atuais, em uma planilha criada diretamente no **Google Drive do próprio usuário** (escopo `drive.file`). O Apps Script mantém apenas metadados de conta e atende contas antigas durante a migração assistida.

---

## 💰 Planos e Google Play Store

- **Free:** até **10 pacientes ativos**, prontuário CREFITO, agenda mensal, Google Agenda, evoluções com SpO₂, recibos em PDF e backup — sem anúncios.
- **Premium:** pacientes ilimitados, agenda Dia/Semana/Mês, agendamento em lote, rotas, gráficos de sinais vitais, editor de PDFs, relatórios completos e personalização da aba inicial.
- **Preços:** R$ 29,90/mês ou R$ 304,98/ano (15% OFF), cobrados via **Google Play Billing** no app Android.
- A assinatura é confirmada no servidor Apps Script junto à Google Play Developer API; configure a service account como descrito no [`PLAY_STORE_CHECKLIST.md`](PLAY_STORE_CHECKLIST.md) (`FISIOFLOW_PLAY_SERVICE_ACCOUNT_JSON`).
- A exclusão da conta **não cancela** a assinatura; o usuário deve gerenciar em *Play Store > Assinaturas*.
- Checklist de publicação, textos da loja e assets: [`PLAY_STORE_CHECKLIST.md`](PLAY_STORE_CHECKLIST.md) e `playstore-assets/`.

---

## ✨ Principais Funcionalidades

### 1. 📋 Pacientes e Prontuários CREFITO
- **Ficha cadastral completa**:
  - Dados pessoais (Nome completo, Nome social/fantasia, CPF/RG, Nascimento).
  - Contatos de emergência e atalho com 1 toque para **WhatsApp**.
  - Condições de atendimento: valor padrão da sessão, frequência semanal, TCLE entregue e contrato assinado.
  - **Prontuário Domiciliar CREFITO**: Diagnóstico clínico (CID), Diagnóstico cinesiológico-funcional e Objetivos terapêuticos.
- **Ações Rápidas por Paciente**:
  - Check-in rápido de atendimento com valor padrão preenchido.
  - Registro de evolução clínica imediata.
  - Histórico de evoluções com exportação em PDF.
  - Extrato financeiro individual do paciente.
  - Arquivamento seguro de pacientes (sem exclusão acidental).

### 2. 📝 Evoluções Clínicas & Prontuários
- Registro estruturado: Sinais vitais (PA, FC), Estado clínico geral e Condutas fisioterapêuticas aplicadas.
- Feed cronológico com multi-filtros combináveis (por paciente, mês/ano, período de datas e busca por queixa ou conduta).
- **Exportação de Prontuários em PDF**: cabeçalho profissional, assinatura/carimbo digital e fundo limpo.
- Backup local (JSON/CSV) e restauração em lote (*bulk import*).

### 3. 🚗 Agenda Inteligente & Assistente de Rotas
- **Endereço Base Próprio para Cada Usuário**: cada profissional configura seu próprio ponto de partida (residência ou consultório), permitindo ao Assistente de Rotas traçar trajetos individualizados.
- **Parâmetros do Veículo Customizáveis**: consumo médio urbano (km/L) e preço da gasolina (R$/L) configurados pelo usuário e salvos na nuvem.
- **Escala Flexível**: agendamento de sessões avulsas ou geração automática de escalas da semana ou mês com suporte a horários diferentes por dia.
- **Sincronização com Google Agenda**: integração bidirecional (cria, atualiza e remove compromissos no calendário do celular).
- **Assistente de Rotas & Combustível**:
  - Cálculo automático de trajetos e tempos de deslocamento entre pacientes a partir da base do profissional.
  - Regra de deslocamento para atendimentos consecutivos (alerta de viabilidade e sugestão de ajuste de horário).
  - Análise inteligente em caso de cancelamentos (compara se compensa retornar à base ou aguardar no local, calculando tempo livre e custo de gasolina).
  - Simulação de rotas com consumo do veículo (km/L) e preço do combustível configuráveis.

### 4. 💰 Controle Financeiro & Recibos
- Visão mensal com saldo recebido e a receber.
- **Modo Privacidade (Ícone de Olho 👁️/🙈)**: oculte valores na tela com um toque para usar na frente de clientes.
- **Comprovantes e Recibos em PDF**: individuais ou consolidados com seleção múltipla de pacientes.
- **Relatório Anual Completo**:
  - KPIs: Faturamento anual, taxa de inadimplência, ticket médio e pacientes ativos.
  - Gráfico comparativo mensal com barras empilhadas (Recebido × Pendente).
  - Ranking de pacientes por faturamento.
  - Distribuição das receitas por forma de pagamento (Pix, Dinheiro, Cartão, Transferência).
  - Calendário interativo com marcação dos dias trabalhados.

### 5. ☕ "Me pague um café" (Pix) & 💬 "Fale com o Desenvolvedor"
- **Me pague um café**: botão no rodapé do app abrindo modal com QR Code Pix e cópia rápida da chave para apoiar o desenvolvedor. É ocultado automaticamente no app distribuído pela Google Play Store.
- **Fale com o desenvolvedor**: canal de feedback, dúvidas e sugestões via formulário oficial com modal embutido.

---

## ⚡ Ativação 100% Automática para Terceiros (Sem Código)

O FisioFlow foi desenhado para que qualquer fisioterapeuta possa começar a usar **em menos de 10 segundos**, sem precisar entender nada de programação, Google Apps Script ou APIs:

1. **Primeiro Acesso em 4 passos (ou Modo Demonstração)**:
   - O fisioterapeuta abre o link do app no celular ou computador.
   - Pode testar primeiro no **Modo Demonstração**, com dados fictícios salvos apenas no aparelho.
   - Para criar sua conta: informa **e-mail Google**, **PIN de 6 dígitos**, **Nome profissional**, **CREFITO/CPF**, **Telefone/WhatsApp** e, opcionalmente, **endereço base**.
2. **Planilha no seu próprio Google Drive**:
   - Depois de criar a conta, o app pede autorização mínima `drive.file` e cria a planilha `FisioFlow — [Nome]` diretamente na conta Google do profissional.
   - O desenvolvedor não recebe essa planilha. Contas antigas podem migrar os dados com 1 toque; ao concluir, a planilha legada é enviada para a Lixeira.
3. **Persistência de Configurações no Google Sheets**:
   - Todos os dados da aba de Configurações (dados profissionais, endereço do consultório, consumo do carro) são sincronizados em uma aba dedicada `Configuracao` da planilha.
4. **Google Agenda Integrada**:
   - **Conexão OAuth**: agendamentos, reagendamentos, cancelamentos e períodos de férias são sincronizados diretamente com o Google Calendar do profissional, sem compartilhar calendários.
   - **Feed iCal (.ics)**: disponível para contas compatíveis/legadas, com URL de assinatura privada.
   - **Abertura Direta do Dia**: o botão *"📅 Google Agenda"* no card de agendamento abre o dia correspondente no app oficial do Google Agenda.
5. **Link Direto nas Configurações**:
   - Em **Configurações ⚙️**, o profissional tem o botão **"📊 Abrir Minha Planilha no Google Drive ↗"** para auditar, imprimir ou exportar seus dados a qualquer momento.
6. **✨ Modo Demonstração**:
   - Permite testar o app na hora sem internet ou sem cadastro, salvando tudo localmente no aparelho.

---

## 🛠️ Arquitetura Multi-Tenant (Google Apps Script Central)

Para você, desenvolvedor/administrador, gerenciar o FisioFlow para centenas de profissionais:

* O arquivo [`Code.gs`](Code.gs) possui inteligência **multi-inquilino** (*multi-tenant*):
  - Mantém uma aba central chamada `_Usuarios` com metadados das contas (token opaco, e-mail, documento, hash do PIN, plano e vínculo do Drive), sem armazenar dados clínicos de contas atuais.
  - Cada fisioterapeuta possui uma planilha isolada (`Pacientes`, `Atendimentos`, `Evolucoes`, `Agendamentos` e `Configuracao`), criada e controlada na própria conta Google do profissional no modo `user_drive`.
  - O `Code.gs` é implantado **uma única vez** como App da Web (`Executar como: Eu`, `Acesso: Qualquer pessoa`), atuando como API de autenticação/metadados e compatibilidade com contas antigas.

---

## 📱 Instalação como Aplicativo no Celular (PWA)

O FisioFlow é um **Progressive Web App**:
- **No Android / Chrome**: Ao acessar o link, clique no banner ou botão **"Instalar App"** (ou no menu ⋮ do Chrome > *Adicionar à tela inicial*).
- **No iOS / Safari**: Abra a página no Safari, toque no botão de compartilhar (ícone de quadrado com seta) e escolha **"Adicionar à Tela de Início"**.
- O app funciona com ícone nativo, tela cheia sem barras de navegador e armazena os recursos estáticos em cache para inicialização ultrarrápida.

---

## 💻 Desenvolvimento Local & Testes

Para rodar os testes unitários da aplicação:

```bash
# Rodar a suíte de testes (Node.js 20+)
node --test test/*.test.js
```

### Estrutura de Arquivos

```text
├── atendimentos.html       # Interface completa do PWA (Single Page Application)
├── Code.gs                 # Backend Google Apps Script (API REST/RPC multi-tenant)
├── index.html              # Ponto de entrada e redirecionamento inicial
├── manifest.json           # Manifesto PWA com metadados e ícones
├── sw.js                   # Service Worker para cache e funcionamento offline (v97)
├── package.json            # Configurações do projeto e scripts de teste
├── icons/                  # Ícones do aplicativo e QR Code Pix oficial
├── privacidade.html        # Política de Privacidade/LGPD e exclusão de conta
├── PLAY_STORE_CHECKLIST.md # Checklist de publicação na Google Play
├── android-twa/            # Projeto Android Trusted Web Activity (Play Billing)
├── playstore-assets/       # Ícone e Feature Graphic para a ficha da loja
├── test/                   # Testes unitários automatizados
├── scripts/                # Biblioteca QR Code e scripts de build
└── MEMORIA_ATUALIZACOES.md # Histórico técnico de lançamentos e versões
```

---

## 🔒 Privacidade, Sigilo Profissional e LGPD

O FisioFlow foi desenhado sob o princípio de **Privacy by Design** e em estrita conformidade com a **Lei Geral de Proteção de Dados (Lei nº 13.709/2018)** e o **Código de Ética e Deontologia da Fisioterapia (Resoluções COFFITO/CREFITO)**:

### 1. 🛡️ Acesso aos Dados pelos Desenvolvedores
- Nas **contas atuais**, o desenvolvedor não acessa, não visualiza e não armazena cópias dos dados clínicos dos pacientes.
- **Contas criadas na versão beta anterior** podem manter uma planilha legada sob controle do desenvolvedor até concluir a migração assistida para o próprio Google Drive; depois da migração, a cópia legada é enviada para a Lixeira. A política pública detalha esse fluxo em [`privacidade.html`](privacidade.html).
- Todo prontuário, evolução, sinal vital, hipótese diagnóstica e registro financeiro pertencem ao fisioterapeuta responsável e ao paciente titular.

### 2. 📁 Armazenamento Descentralizado no Google Drive do Usuário
- Nas contas atuais, cada profissional possui sua **própria planilha isolada no Google Sheets** (`FisioFlow — [Nome]`), criada com autorização `drive.file` diretamente na conta Google dele.
- O servidor central mantém apenas metadados de conta e métricas agregadas, não fichas médicas ou dados financeiros de pacientes das contas atuais.
- Exames/documentos anexados ficam em cache no aparelho (IndexedDB local) e são enviados automaticamente para uma pasta `FisioFlow — Anexos` no Google Drive do próprio profissional (escopo `drive.file`); os metadados ficam na aba `Anexos` da planilha. Também podem ser incluídos no backup JSON exportado pelo profissional.

### 3. ⚙️ Sincronização da Aba `Configuracao` na Planilha
- Todas as preferências inseridas na aba de **Configurações** (Nome Profissional, Registro CREFITO, Contato, Endereço Base / Consultório, Consumo do Veículo Km/L e Preço da Gasolina) são gravadas automaticamente na aba `Configuracao` da planilha privada do usuário, garantindo portabilidade e sincronização entre múltiplos dispositivos.

### 4. ⚖️ Direitos do Titular (Artigos 17 e 18 da LGPD)
- **Portabilidade**: o `.json` guarda cadastros, evoluções, agendamentos e os anexos locais de exames/documentos; o `.csv` exporta os lançamentos financeiros sem anexos.
- **Direito de Revogação e Exclusão**: a conta pode ser excluída em Configurações, com confirmação do PIN. Isso remove o vínculo, os dados locais e os anexos locais; a planilha e a pasta de anexos do Drive pessoal só são movidas para a Lixeira se o usuário marcar a opção. A exclusão não cancela automaticamente assinaturas do Google Play.
- **Detalhes completos:** [`privacidade.html`](privacidade.html).

---

## 📄 Licença

Este projeto está sob a licença [MIT](LICENSE). Sinta-se à vontade para usar, modificar e distribuir.
