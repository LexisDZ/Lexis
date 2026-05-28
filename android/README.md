# Lexis Android

Android 端使用 Capacitor 包裹 `web/` 的静态导出产物。

## 开发流程

```bash
cd ../web
pnpm install
pnpm build
npx cap add android
npx cap sync android
npx cap open android
```

`web/capacitor.config.ts` 中的 `webDir` 指向 `build`，与 Next.js `output: 'export'` 保持一致。

MVP 阶段 Android 与 PC/PWA 共用 React 界面；后续可通过 Capacitor 插件加入离线缓存、通知提醒、语音录音和本地文件导入。
