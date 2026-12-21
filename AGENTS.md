# AGENTS.md — FisioFlow

> Contexto para agentes de IA. Escopo: **esta pasta**.

## O que é

PWA de gestão clínica para fisioterapeutas: pacientes, prontuários CREFITO,
agenda/check-in, evoluções com sinais vitais, financeiro com recibos e PDFs.

**Este é o produto que será disponibilizado para terceiros** (arquitetura
multi-tenant). Ele **não** é a versão da Scarlet — essa é `../matheus-app-fisioterapia`.
As duas pastas são parecidas e evoluem em paralelo **de propósito**: não unifique.

## Stack

- PWA em HTML/CSS/vanilla JS (SPA), mobile-first.
- Backend: Google Apps Script (`Code.gs`) + Google Sheets, **multi-tenant**.
- Sem frameworks e sem build.

## Rodar localmente

```powershell
python -m http.server 8000   # e abrir http://localhost:8000
```

## Testes

```powershell
node --test test/*.test.js   # suíte completa (helpers, pós-ações, provisionamento e segurança)
```

## Deploy

- **Produção (GitHub Pages, subcaminho do repositório):** <https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/>
- **App Android (TWA/Play Store):** projeto em `android-twa/`; checklist em `PLAY_STORE_CHECKLIST.md`.
- CI em `.github/workflows/ci.yml`: roda a suíte de testes em todo push/PR.

## Arquivos-chave

| Arquivo | Papel |
|---|---|
| `atendimentos.html` | SPA completa do aplicativo (4 abas: Agenda, Pacientes, Evoluções e Financeiro) |
| `index.html` | Página de entrada/redirecionamento PWA para `atendimentos.html` |
| `Code.gs` | Backend Apps Script multi-tenant (metadados de conta, autenticação anti-IDOR + PIN, migração de contas legadas) |
| `sw.js` | Service Worker (`fisioflow-vN`) |
| `privacidade.html` | Política de Privacidade/LGPD e instruções de exclusão de conta |
| `PLAY_STORE_CHECKLIST.md` | Checklist de publicação, Data Safety e Play Billing |
| `android-twa/` | Projeto Android TWA com Play Billing |
| `MEMORY.md` | Histórico e decisões do projeto |
| `plans/` | Planos de implementação e auditoria |

## Regras críticas

1. **Nunca commitar segredos reais** (keystore, senhas, `FISIOFLOW_BILLING_SECRET`, service account,
   tokens de compra/OAuth). A URL `/exec` do backend central multi-tenant é pública por design do PWA;
   por isso toda ação que acessa dados do tenant deve validar o token opaco `usuarioId` (e PIN quando
   aplicável). Não remova a URL central sem substituir o mecanismo de descoberta do backend.
2. **Isolamento multi-tenant, anti-IDOR e PIN:** leituras (`doGet` / `calendar_feed`), escritas e ações externas (rotas/agenda) aceitam apenas o token opaco `usuarioId` (nunca consulta por e-mail); somente `POST register_user` (sob `ScriptLock`) faz lookup por e-mail. Contas atuais (`storageMode: 'user_drive'`) guardam dados na planilha do próprio usuário via OAuth `drive.file` e NÃO criam planilha no Drive do desenvolvedor; contas legadas podem ser provisionadas/migradas com validação do PIN (hash SHA-256 em `_Usuarios.PinHash`). Após a migração, a planilha legada é enviada para a Lixeira.
3. **Regra do check-in:** ao confirmar um atendimento, o agendamento é marcado como realizado e lançado no financeiro sem duplicidade.
4. **Sinais vitais (SpO2) e observações nunca podem ser sobrescritos** por uma resposta da
   planilha com campos vazios — há cache persistente dedicado para isso.
5. Ao subir assets, **incrementar a versão do `CACHE_VERSION`** no `sw.js`.
6. Dados de pacientes são dados sensíveis de saúde: não use dados reais em testes,
   fixtures ou screenshots.

## Vizinhança (ecossistema)

- `../matheus-app-fisioterapia` — versão privada da Scarlet (código irmão, **não** duplicar
  correções automaticamente; avalie caso a caso).
- `../matrix` — consome o faturamento clínico via `satellite-connectors.js`.
