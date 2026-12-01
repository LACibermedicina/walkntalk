# Walk n' Talk no celular

## 1. Como app instalável (PWA), sem loja

Funciona hoje, direto de https://walkntalk.m3d.pro:

- **Android (Chrome):** menu ⋮ › **Instalar app**, ou o botão **Instalar** em Ajustes › Interface.
- **iPhone (Safari):** Compartilhar › **Adicionar à Tela de Início**.

O app abre em tela cheia, com ícone próprio, na interface simples por padrão. Ao publicar uma versão nova, aparece **"Nova versão do Walk n' Talk disponível · Atualizar"**. O progresso fica no aparelho e, com conta, no servidor.

## 2. Nas lojas (Capacitor)

A pasta `mobile/` tem uma casca nativa que abre https://walkntalk.m3d.pro. Ela usa a mesma versão do `package.json` da raiz.

```bash
cd mobile
npm install
npm run android   # precisa do Android Studio
npm run ios       # precisa de macOS com Xcode
```

Antes de enviar às lojas:

- **Permissões:** microfone (pronúncia e voz ao vivo) e câmera (sala de vídeo). No iOS, preencha `NSMicrophoneUsageDescription` e `NSCameraUsageDescription` no `Info.plist`; no Android, `RECORD_AUDIO`, `CAMERA` e `MODIFY_AUDIO_SETTINGS` no `AndroidManifest.xml`.
- **Ícones e splash:** use `public/icons/icon-512.png` e `icon-maskable-512.png` (por exemplo com `npx @capacitor/assets generate`).
- **App Store:** a Apple costuma recusar apps que só exibem um site (diretriz 4.2). Destaque os recursos nativos (microfone, notificações) ou publique primeiro como PWA.

## 3. Versões

| Onde | Como muda |
|---|---|
| `package.json` (raiz) | a cada versão, com entrada no `CHANGELOG.md` |
| App web e PWA | automaticamente no próximo acesso (aviso de nova versão) |
| Casca nativa | `npm run sync` em `mobile/` copia a versão; só precisa ir à loja quando mudar algo nativo (permissões, ícone, plugins) |
