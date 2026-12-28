# Checklist de Publicação — FisioFlow (GitHub Pages → Google Play Store)

Este guia concentra **tudo pronto para copiar e colar** no GitHub Pages, no Google Apps Script (`Code.gs`), no Google Cloud Console e no Google Play Console — **sem precisar de Netlify**.

---

## 1. Pré-requisitos antes de gerar o `.aab` (5 passos)

### 1.1 Publicar o PWA diretamente no GitHub Pages
- Faça commit e push das alterações para a branch `main` do repositório `matheusdochapeu-hub/C-pia-Fisioflow` (o arquivo `.nojekyll` já está incluído na raiz).
- No GitHub do repositório, vá em **Settings > Pages > Build and deployment**:
  - **Source:** `Deploy from a branch`
  - **Branch:** `main` / `/ (root)` → **Save**.
- Confirme que os endereços abaixo abrem com **HTTPS 200 OK**:
  - `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/atendimentos.html`
  - `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/privacidade.html`
- **Cabeçalhos de segurança:** o GitHub Pages não permite cabeçalhos HTTP customizados. O app carrega CSP e Referrer-Policy via `<meta>` e inclui frame-busting contra clickjacking; para HSTS, X-Frame-Options e Permissions-Policy completos, publique o mesmo build também via Netlify/Cloudflare (o arquivo `_headers` já está pronto para Netlify).

> **Dica de nome da URL (opcional):** se quiser uma URL mais bonita que `/C-pia-Fisioflow/` (ex.: `/fisioflow-play/`), basta renomear o repositório no GitHub e me avisar para ajustar `basePath` em `android-twa/app/build.gradle` antes de gerar o `.aab`.

### 1.2 Publicar o `Code.gs` atualizado (backend multi-tenant isolado)
- Cole o conteúdo atual de `Code.gs` no projeto Apps Script desta cópia e faça **Implantar > Gerenciar implantações > Nova versão** (mantendo a URL `/exec` já configurada em `atendimentos.html`).
- Se quiser conceder **Premium automático** aos usuários pioneiros já cadastrados anteriormente na aba `_Usuarios`, execute uma única vez no editor do Apps Script a função:
  `marcarUsuariosExistentesComoPro()`

### 1.3 Liberar o domínio GitHub Pages no Google Cloud OAuth (Google Drive do usuário)
- Projeto: `fisioflow-app` (`475058268475`)
- Client ID já configurado no app: `475058268475-dplfvik14ntar091j2mltlpc8tbbjsln.apps.googleusercontent.com`
- Em **Google Auth Platform > Clientes > FisioFlow Web > Origens JavaScript autorizadas**, adicione exatamente:
  - `https://matheusdochapeu-hub.github.io` *(sem barra e sem caminho depois do `.io`)*
- Em **Google Auth Platform > Público-alvo (Audience)**, clique em **Publicar aplicativo** (mudar de *Em teste* para **Em produção**).
- Em **Google Auth Platform > Branding**, preencha o link da política de privacidade:
  `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/privacidade.html`

### 1.4 Gerar o `.aab` (Android App Bundle) assinado no Android Studio
1. Abra a pasta **`android-twa/`** no Android Studio (**File > Open > `android-twa`**).
2. Aguarde o Gradle sincronizar (`applicationId: io.github.matheusdochapeu_hub.fisioflow`, `targetSdk 36`, `compileSdk 36`, Play Billing `1.1.0`, ícones adaptativos `mipmap-anydpi-v26`).
3. Vá em **Build > Generate Signed App Bundle / APK > Android App Bundle (.aab)**.
4. Clique em **Create new...** para criar a chave de upload (ex.: `fisioflow-upload.keystore` — **salve fora do Git e faça backup seguro**).
5. Escolha o build variant **`release`** e gere `android-twa/app/release/app-release.aab`.

> *(Opcional via terminal)* Você pode criar `android-twa/keystore.properties` (já listado no `.gitignore`) com `storeFile`, `storePassword`, `keyAlias` e `keyPassword` para assinatura automática.

### 1.5 Vincular o domínio no GitHub Pages (`assetlinks.json` — remove a barra do Chrome)
1. Suba o `app-release.aab` na faixa **Teste Interno** no Google Play Console.
2. Em **Configuração > Integridade do app > Assinatura de apps do Google Play**, copie a impressão digital **SHA-256**.
3. Substitua o placeholder em `.well-known/assetlinks.json` pelo SHA-256 copiado.
4. **Regra obrigatória do Android para GitHub Pages:** o Android sempre consulta `/.well-known/assetlinks.json` na **raiz do host** (`https://matheusdochapeu-hub.github.io/.well-known/assetlinks.json`), e não dentro do subcaminho `/C-pia-Fisioflow/`.
   - No seu GitHub, crie (ou use se já existir) o repositório público chamado exatamente **`matheusdochapeu-hub.github.io`**.
   - Adicione nele na raiz:
     1. Um arquivo vazio chamado **`.nojekyll`** *(impede o GitHub Pages de ocultar a pasta `.well-known`)*
     2. O arquivo **`.well-known/assetlinks.json`** com o SHA-256 da Play Console e `package_name: "io.github.matheusdochapeu_hub.fisioflow"`.
   - Ative o GitHub Pages desse repositório (`main` / root) e confirme abrindo:
     `https://matheusdochapeu-hub.github.io/.well-known/assetlinks.json`

---

## 2. Assinaturas no Google Play Console (Play Billing)

Em **Monetizar com o Google Play > Produtos > Assinaturas**, crie exatamente estes 2 IDs de produto (já codificados no app):

| Plano | ID do produto (SKU) | Valor | Período |
|---|---|---|---|
| **FisioFlow Premium Mensal** | `fisioflow_pro_mensal` | **R$ 29,90** | Mensal |
| **FisioFlow Premium Anual** | `fisioflow_pro_anual` | **R$ 304,98** *(15% OFF)* | Anual |

- O app já possui ativação imediata pós-compra via **Digital Goods API (`PaymentRequest`)** e restauração automática/manual de assinatura (**🔄 Já assinei · Restaurar assinatura Google Play**). O entitlement local guarda apenas o SKU; o `purchaseToken` não é persistido no aparelho. Quando o servidor está configurado (seção 2.1), a assinatura é confirmada na Google Play Developer API e reconhecida (acknowledge) pelo Apps Script.
- No ambiente TWA (`?source=playstore`), o botão Pix externo e o banner de instalação PWA são ocultados automaticamente para conformidade 100% com a política de pagamentos do Google Play.
- **Cancelamento:** excluir a conta não cancela a assinatura. O modal de exclusão e a política de privacidade orientam o usuário a gerenciar em **Play Store > Assinaturas**.

### 2.1 Verificação server-side da assinatura (anti-fraude)

O endpoint `verify_play_purchase` do `Code.gs` consulta a Google Play Developer API, reconhece a compra e registra em `_Usuarios` as colunas `PlaySku`, `PlayUntil`, `PlayTokenHash` (SHA-256 — nunca o token) e `PlayVerifiedAt`. O plano efetivo é a soma do plano-base (Pioneiro/promo) com a assinatura Google Play ativa.

1. No Google Cloud, ative a **Google Play Android Developer API** no projeto do app.
2. Crie uma **service account** e baixe a chave JSON. **Nunca commite esse JSON.**
3. No Play Console, em **Configuração > Acesso à API** (ou **Usuários e permissões**), vincule a service account ao app e conceda a permissão necessária para consultar e reconhecer assinaturas.
4. No Apps Script, em **Configurações do projeto > Propriedades do script**, adicione:
   - `FISIOFLOW_PLAY_SERVICE_ACCOUNT_JSON` = conteúdo completo do JSON da service account.
5. Publique uma nova versão do `Code.gs`.
6. Teste com uma conta de licença de teste: após comprar/restaurar, o app deve mostrar o plano ativo via Google Play e o servidor deve registrar `PlaySku`, `PlayUntil`, `PlayTokenHash` e `PlayVerifiedAt`. A verificação é limitada a 20 consultas por hora por usuário.

> O package e os SKUs usados no servidor são constantes: `io.github.matheusdochapeu_hub.fisioflow`, `fisioflow_pro_mensal` e `fisioflow_pro_anual`. O `FISIOFLOW_BILLING_SECRET` antigo continua apenas para ativação manual/legado; ele precisa ter pelo menos 32 caracteres e não é usado na verificação normal. Sem a service account configurada, o app não concede Premium localmente; configurar a variável é o que ativa a validação no servidor.

---

## 3. Gráficos prontos para upload (`playstore-assets/`)

- **Ícone do app (512 × 512 px):** `playstore-assets/icon-512x512.png`
- **Recurso gráfico / Feature Graphic (1024 × 500 px):** `playstore-assets/feature-graphic-1024x500.png`
- **Capturas de tela do celular (mínimo 2, recomendado 4–6):** tire prints no celular (ou modo responsivo 390×844 no Chrome DevTools) usando o **Modo Demonstração** (nunca use dados reais de pacientes!):
  1. Tela inicial (Login / Primeiro Acesso)
  2. Aba Agenda (Calendário + Check-in)
  3. Aba Pacientes (Prontuário CREFITO)
  4. Aba Evoluções (Gráficos de Sinais Vitais PA, FC e SpO₂)
  5. Aba Financeiro (Recibos e Previsão)

---

## 4. Textos prontos para colar na Ficha da Loja (PT-BR)

- **Nome do app (máx. 30 caracteres):**
  `FisioFlow · Fisioterapia`
- **Descrição curta (máx. 80 caracteres):**
  `Agenda, prontuário CREFITO, evoluções e financeiro para fisioterapeutas.`
- **Categoria:** `Medicina` (ou `Produtividade`)
- **Contém anúncios:** `Não`
- **Compras no app:** `Sim` (assinaturas opcionais)
- **Descrição completa:**

> O FisioFlow é o aplicativo de gestão clínica pensado para a rotina de fisioterapeutas autônomos e de atendimento domiciliar ou em consultório.
>
> **Sem anúncios em nenhum plano. Privacidade em primeiro lugar:** seus registros clínicos e prontuários ficam salvos no seu aparelho e sincronizados diretamente na planilha criada no **seu próprio Google Drive** (o desenvolvedor não acessa dados de pacientes).
>
> **Recursos incluídos no Plano Gratuito (até 10 pacientes ativos):**
> • Cadastro completo de pacientes e prontuário no padrão CREFITO (anamnese, avaliação física, objetivos, condutas e anexos)
> • Agenda mensal com check-in integrado ao financeiro, bloqueio de férias/folgas e sincronização com Google Agenda
> • Evoluções clínicas com registro de sinais vitais (PA, FC e SpO₂), atalhos rápidos, alertas de evoluções pendentes e exportação completa em PDF
> • Controle financeiro com recebimentos, recibos em PDF, previsão mensal e extrato mensal do paciente
> • Backup completo em JSON e CSV
>
> **Recursos adicionais do FisioFlow Premium (opcional — R$ 29,90/mês ou R$ 304,98/ano com 15% de desconto):**
> • Pacientes ativos ilimitados + arquivamento/reativação e alertas de aniversário
> • Agenda nas visualizações Dia, Semana e Mês + agendamento recorrente e remarcação em bloco
> • Assistente de Rotas & Combustível (tempo de deslocamento e gasto estimado entre atendimentos)
> • Gráficos clínicos de evolução de Sinais Vitais (PA, FC e SpO₂)
> • Atalhos rápidos editáveis na evolução + exportação de evoluções individuais ou selecionadas em PDF
> • Exportação de Ficha/Prontuário completo do paciente em PDF + Editor e Pré-visualização universal de PDFs
> • Baixa de pagamentos e reajuste de valores em lote + relatórios financeiros completos e consolidado anual
> • Personalização da aba inicial do aplicativo
>
> **Aviso:** o FisioFlow é uma ferramenta de organização administrativa e prontuário destinada a fisioterapeutas habilitados; não realiza diagnósticos automatizados nem substitui avaliação profissional.

---

## 5. Conformidade: Segurança de Dados, Apps de Saúde e Revisão

### 5.1 Links obrigatórios (Política de Privacidade e Exclusão de Conta)
- **URL da Política de Privacidade:** `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/privacidade.html`
- **URL de Exclusão de Conta:** `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/privacidade.html#exclusao`

### 5.2 Formulário "Segurança de dados" (Data Safety)
- **O app coleta ou compartilha dados do usuário?** `Sim` (coleta dados básicos de conta do profissional; **não compartilha com anunciantes**). Serviços operacionais usados: Google Drive/Sheets/Calendar e Google Play Billing; Google Maps (contas antigas) ou OpenStreetMap/Nominatim/OSRM (contas atuais) para rotas; ViaCEP para CEP.
- **Todos os dados são criptografados em trânsito?** `Sim` (HTTPS/TLS).
- **Os usuários podem solicitar a exclusão dos dados?** `Sim` (exclusão imediata dentro do app em *Configurações > Segurança & LGPD*, mediante confirmação do PIN). A exclusão remove os anexos locais; a planilha e a pasta de anexos do Google Drive do usuário são movidas para a Lixeira se a opção for marcada. Em contas antigas, a planilha legada é sempre enviada para a Lixeira.
- **Tipos de dados coletados:**
  - *Informações pessoais → Nome:* Coletado (finalidade: Funcionalidade do app / Gerenciamento de conta) — Não compartilhado.
  - *Informações pessoais → Endereço de e-mail:* Coletado (finalidade: Funcionalidade do app / Gerenciamento de conta) — Não compartilhado.
  - *Informações pessoais → Número de telefone / Endereço (opcionais):* Coletados localmente/no Drive do próprio usuário (finalidade: Funcionalidade do app — recibos e rotas) — enviados apenas ao serviço de rotas/CEP quando a função é usada.
  - *Localização aproximada/precisa (opcional):* Apenas quando o usuário aciona check-in com localização ou rotas (não é coletada em segundo plano; não compartilhada com anunciantes).
  - *Atividade no app (métricas agregadas anônimas):* Contagem anônima de acessos sem identificação pessoal.
  - *Exames/documentos anexados:* armazenados em cache no aparelho (IndexedDB local) e enviados para uma pasta no Google Drive do próprio profissional (escopo `drive.file`) quando conectado; metadados na aba `Anexos` da planilha; incluídos no backup JSON; removidos do Drive ao excluir o arquivo/paciente e a pasta é movida para a Lixeira na exclusão da conta (se a opção for marcada).
- **Prontuários de pacientes:** nas contas atuais ficam no dispositivo e no Google Drive pessoal do próprio profissional (`drive.file`), sob controle do profissional (Controlador LGPD). Contas da versão beta anterior podem manter planilha legada sob controle do desenvolvedor até a migração assistida; depois da migração, ela é enviada para a Lixeira.
- **Assinaturas:** processadas exclusivamente pela Google Play; a exclusão da conta não cancela a assinatura — o usuário deve gerenciar em *Play Store > Assinaturas*.

### 5.3 Declaração de Apps de Saúde (Health Apps)
- Selecione: **Gerenciamento de saúde / Serviços de saúde e gestão clínica para profissionais** (*Clinical management / Healthcare services*).
- O app **não** fornece diagnóstico automatizado, prescrição ou aconselhamento médico direto a pacientes.

### 5.4 Acesso ao app para o revisor da Google Play (App Access)
- Informe que partes do app exigem login, **mas o revisor pode testar todas as telas sem criar conta** tocando em:
  > **"Testar primeiro no Modo Demonstração (sem cadastro)"** na tela inicial.
- Se quiser também fornecer uma conta de teste fixa (recomendado pela Google Play para testar o fluxo de Login), crie uma conta fictícia (ex.: `revisor.fisioflow@gmail.com` + PIN `123456` sem dados reais de pacientes) e informe e-mail + PIN no campo **Instruções de acesso ao app**.
