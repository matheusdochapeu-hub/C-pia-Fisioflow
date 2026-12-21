# Plano Consolidado — FisioFlow Play Store (Free vs Premium, Modo Dev e Google Drive do Usuário)

Documento de referência com a matriz exata **Free vs. Premium**, preços, Modo Dev, arquitetura de privacidade **100% no Google Drive do usuário** + migração de usuários pioneiros e roteiro para publicação na **Google Play Store**.

> **Estado implementado em 21/12/2026:** o Modo Dev Simulador atua somente no **Modo Demonstração** (dados fictícios). Em contas reais o plano vem do servidor ou da assinatura Google Play confirmada no aparelho. O plano-base do servidor (`planBase`) e o SKU Google Play são mantidos separados. O guia operacional atual está em [`PLAY_STORE_CHECKLIST.md`](../PLAY_STORE_CHECKLIST.md).

---

## 1. Preços & Regras Comerciais
- **Plano Free (Gratuito):** até **10 pacientes ativos**, **sem propagandas** e sem avisos abusivos (apenas botão discreto `⭐ Upgrade` no topo e convite respeitoso ao tocar em recurso exclusivo do Premium).
- **FisioFlow Premium Mensal:** **R$ 29,90 / mês** (`fisioflow_pro_mensal`).
- **FisioFlow Premium Anual:** **R$ 304,98 / ano** — **15% OFF** sobre R$ 358,80 (equivale a R$ 25,41/mês; `fisioflow_pro_anual`).
- **Usuários Pioneiros (já cadastrados no FisioFlow anterior):** recebem **Premium vitalício automático** + migração assistida em 1 toque para o seu próprio Google Drive.

---

## 2. Matriz Oficial Free vs. Premium

| # | Funcionalidade | Free | Premium |
|---|---|---|---|
| 1 | Pacientes ativos | **Até 10 ativos** | **Ilimitados** |
| 2 | Cadastro completo, prontuário CREFITO, modelos clínicos e foto | ✅ | ✅ |
| 3 | Arquivar / reativar pacientes | 🔒 | ✅ |
| 4 | Anexos de arquivos do paciente | ✅ | ✅ |
| 5 | Exportar ficha/prontuário do paciente em PDF | 🔒 | ✅ |
| 6 | Alerta e marcação de aniversários | 🔒 | ✅ |
| 7 | Agenda avulsa e check-in rápido | ✅ | ✅ |
| 8 | Agendamento em lote / recorrente | 🔒 | ✅ |
| 9 | Visualizações da Agenda (Dia, Semana, Mês + início da semana) | **Apenas Mês** | ✅ **Dia, Semana e Mês** |
| 10 | Remarcação em bloco de sessões futuras | 🔒 | ✅ |
| 11 | Registro de folgas / férias / bloqueios | ✅ | ✅ |
| 12 | Assistente de Rotas e cálculo de combustível | 🔒 | ✅ |
| 13 | Sincronização com Google Agenda (iCal / `.ics`) | ✅ | ✅ |
| 14 | Registro e edição de evoluções (PA, FC, SpO₂) | ✅ | ✅ |
| 15 | Botão "Copiar conduta anterior" | ✅ | ✅ |
| 16 | Atalhos rápidos de evolução | **Fixos (padrão)** | ✅ **Editáveis** |
| 17 | Alerta de evoluções pendentes após check-in | ✅ | ✅ |
| 18 | Gráficos Clínicos de Sinais Vitais (PA, FC e SpO₂ — escalas separadas) | 🔒 | ✅ |
| 19 | Exportar evolução individual ou selecionadas em PDF | 🔒 | ✅ |
| 20 | Exportação em lote de todas as evoluções em PDF | ✅ | ✅ |
| 21 | Lançamentos financeiros, Pago/Pendente e modo privacidade | ✅ | ✅ |
| 22 | Baixa / pagamento em lote | **Um por vez** | ✅ **Em lote** |
| 23 | Reajuste de valores em lote | **Um por vez** | ✅ **Em lote** |
| 24 | Recibo mensal e recibos individuais em PDF | ✅ | ✅ |
| 25 | Relatórios financeiros | **Simplificado (previsão e extrato mensal)** | ✅ **Completo + Anual** |
| 26 | Editor Universal e Pré-visualização de PDFs | 🔒 *(baixa direto)* | ✅ **Editor completo** |
| 27 | Backup e Restauração (JSON / CSV) | ✅ | ✅ |
| 28 | Acesso à planilha no Google Drive + Diagnóstico | ✅ | ✅ |
| 29 | Personalização da aba inicial padrão | 🔒 *(Agenda)* | ✅ |

---

## 3. Modo Desenvolvedor (Simulador Free ↔ Premium & Play Store)
- **Como acessar:** toque **5 vezes seguidas no selo `FF`** (na tela inicial, no login ou no cabeçalho do app) e digite a senha Dev (validada exclusivamente por hash FNV-64 `11a3fc9bb0acf807`, nunca em texto puro no código).
- **Barra flutuante Dev (`#devPreviewBar`):** no **Modo Demonstração**, alterna em 1 toque entre **`🆓 Free`**, **`⭐ Premium`**, **`🔄 Real`** e **`📱 Play Store: ON/OFF`**. Em conta real, os botões de plano exibem apenas um aviso e não alteram o plano (evita autopromoção).

---

## 4. Arquitetura Google Drive do Usuário (`drive.file`) & Migração de Pioneiros
1. **Zero dados clínicos no Drive do desenvolvedor:** novos cadastros gravam em `_Usuarios` apenas metadados leves (`UsuarioId`, `Email`, `Nome`, `Documento`, `PinHash`, `Plano`, `DriveStorageMode: 'user_drive'`). Nenhuma planilha é criada no Drive do desenvolvedor.
2. **Planilha privada no Drive do profissional:** ao conectar o Google Drive (`drive.file`), o app cria `FisioFlow — <Nome>` diretamente na conta Google do usuário via Google Sheets API v4 e sincroniza todas as 5 abas (`Pacientes`, `Atendimentos`, `Evolucoes`, `Agendamentos`, `Configuracao`).
3. **Migração dos usuários antigos (Pioneiros):**
   - Na planilha matriz do novo `Code.gs`, importe as linhas antigas na aba `_Usuarios` e execute pelo menu **`📊 Métricas & Admin > ⭐ Marcar Usuários Existentes como Premium (Pioneiros)`**.
   - Quando um usuário antigo fizer login, o app ativa **Premium automático**, exibe o banner **"☁️ Migrar para Meu Drive"**, transfere 100% dos dados para a nova planilha no Drive pessoal do usuário, desvincula a planilha antiga e a envia para a Lixeira (`confirm_legacy_migration`).

---

## 5. Checklist Final para Publicar na Google Play Store
1. **Atualizar `Code.gs` no Apps Script:** cole o `Code.gs` atualizado na sua nova implantação (`/exec`) e publique uma **Nova versão**.
2. **Google Cloud Console (OAuth `drive.file`):**
   - Ative **Google Sheets API** e **Google Drive API**.
   - Em *Tela de permissão OAuth*, adicione o escopo `https://www.googleapis.com/auth/drive.file`, informe a URL da política de privacidade (`https://fisioflow-app.netlify.app/privacidade.html`) e publique o app OAuth.
   - Em *Credenciais*, adicione a origem JavaScript autorizada do seu domínio de produção (`https://fisioflow-app.netlify.app`).
3. **Empacotamento Android TWA (Bubblewrap):**
   - `bubblewrap init --manifest="https://fisioflow-app.netlify.app/manifest.json"` (ativando Play Billing / Digital Goods API).
   - `bubblewrap build` → gera `.aab`.
   - Suba em **Teste Interno** no Play Console, copie o **SHA-256** de *Assinatura de apps do Google Play* e cole em `.well-known/assetlinks.json`.
4. **Play Console (Assinaturas & Políticas):**
   - Criar produtos de assinatura: `fisioflow_pro_mensal` (**R$ 29,90/mês**) e `fisioflow_pro_anual` (**R$ 304,98/ano**).
   - Preencher *Declaração de Apps de Saúde*, *Segurança dos Dados* (URL de exclusão: `https://fisioflow-app.netlify.app/privacidade.html#exclusao`) e *Instruções de acesso para revisores*.
