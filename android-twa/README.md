# FisioFlow — Projeto Android TWA (GitHub Pages → Google Play Store)

Este projeto Android encapsula o PWA **FisioFlow** publicado diretamente no **GitHub Pages** (`https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/`) via **Trusted Web Activity (TWA)** com:
- **Package ID:** `io.github.matheusdochapeu_hub.fisioflow`
- **Tela cheia sem barra de navegador** (via Digital Asset Links em `https://matheusdochapeu-hub.github.io/.well-known/assetlinks.json`)
- **Google Play Billing / Digital Goods API** (`com.google.androidbrowserhelper:billing:1.1.0`) para assinaturas **FisioFlow Premium** (`fisioflow_pro_mensal` R$ 29,90/mês e `fisioflow_pro_anual` R$ 304,98/ano)
- **URL de entrada Play Store:** `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/atendimentos.html?source=playstore`

---

## Como gerar o `.aab` (Android App Bundle) no Android Studio

1. **Faça push deste repositório para o GitHub e ative o GitHub Pages:**
   - No GitHub (`matheusdochapeu-hub/C-pia-Fisioflow`): **Settings > Pages > Source: Deploy from a branch > `main` / `/ (root)` > Save**.
   - Confirme que `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/atendimentos.html` e `https://matheusdochapeu-hub.github.io/C-pia-Fisioflow/privacidade.html` abrem normalmente.
2. **Abra esta pasta `android-twa/` no Android Studio:** **File > Open > `android-twa`**.
3. Aguarde o Gradle sincronizar (`targetSdk 36`, `compileSdk 36`, ícones adaptativos).
4. Gere o pacote assinado para a Play Store:
   - **Build > Generate Signed App Bundle / APK > Android App Bundle (.aab)**
   - Clique em **Create new...** para criar sua chave de upload (`fisioflow-upload.keystore` — **salve fora do Git e faça backup seguro!**)
   - Selecione **`release`** e gere `android-twa/app/release/app-release.aab`.
5. **Suba o `app-release.aab`** em **Teste Interno** no Google Play Console.
6. **Vincule o domínio GitHub Pages (obrigatório para remover a barra do Chrome):**
   - No Google Play Console: **Configuração > Integridade do app > Assinatura de apps do Google Play** → copie a impressão digital **SHA-256**.
   - Cole esse SHA-256 no arquivo `../.well-known/assetlinks.json`.
   - **Atenção (regra do Android para GitHub Pages):** o Android busca o `assetlinks.json` **na raiz do domínio** (`https://matheusdochapeu-hub.github.io/.well-known/assetlinks.json`), e não dentro de `/C-pia-Fisioflow/`.
   - Por isso, no GitHub, crie (ou abra) o repositório público **`matheusdochapeu-hub/matheusdochapeu-hub.github.io`**, coloque lá na raiz um arquivo vazio `.nojekyll` + o arquivo `.well-known/assetlinks.json` (com seu SHA-256) e ative o GitHub Pages dele.
   - Valide abrindo `https://matheusdochapeu-hub.github.io/.well-known/assetlinks.json` no navegador.
7. Veja o guia completo de textos, Data Safety e assinaturas em `../PLAY_STORE_CHECKLIST.md`.
