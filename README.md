# Lexis — 离线英语学习 App

更新日期：2026-10-09；Android 版本：0.3.0-model-routing（versionCode 3）。

手机安装 APK 后可以独立完成词汇回忆、反馈与新句重建、阅读复述、错题记录和学习数据备份。关闭网络、电脑和 FastAPI 服务后仍可学习，记录保存在手机本机。打包源码时才需要电脑。

当前内置 **12 个演示词和 1 篇阅读文章**。词库来源仍为 `legacy_seed_unverified`，不是完整雅思课程。手机版本提供可选联网 AI：按 Agent 路由到不同模型，专用/轻量模型失败时自动转主模型。支持五种 API 格式；默认关闭，不影响本地学习。录音、通知和自动同步尚未实现。

## 安装与交付

安装包位于 `dist/Lexis-0.3.0-model-routing-debug.apk`，4,152,278 字节，SHA256：

```text
a7ce95f8079fa46c830c3757e3147292145f69274df7934f1260710141c8db06
```

最低 Android 7.0，建议更新 Android System WebView。本次交付使用 Android Debug 签名，适合直接安装验证；正式发布还需固定发布签名。安装、覆盖升级和备份步骤见 [安装说明](docs/INSTALL_ANDROID.md)。

## 学习与数据流

```text
React 页面 → api.ts 本地适配 → local-runtime.ts
                              ├─ 内置词库 / 阅读 / 确定性评分
                              ├─ 按技能目标调度（evidence-v1）
                              └─ IndexedDB：Attempt + progress 同事务保存
Android LearningFiles → 系统文件选择器 → JSON 备份 / 明确确认后恢复
手动 AI 任务 → 按 Agent 模型路由 → 专用模型失败 → 主模型
Android ModelGateway → 加密配置 / 手机直接请求云端（可选）
```

答案揭示时冻结回忆文本和信心；评分后需写新句再继续。词形召回、意义召回和搭配目标分别保存进度。新句重建标记为 `reconstruction`，不计入检索正确次数；阅读复述保存所选原文并保持正确性 `unknown`。

调度是版本化启发式，尚未经真实学习实验校准。轻量词形匹配与目标词出现检查不能证明句法、搭配质量或掌握。

## 目录

- `web/`：Next.js 16.4.0 + React 19.2.6，静态导出和本机学习运行时。
- `android/offline/`：当前轻量原生工程，Capacitor Android/Core 8.5.3，原生备份插件。
- `backend/`：保留的独立 FastAPI 内容/研究服务，手机 App 不调用它。
- `data/wordlists/ielts_seed.json`：旧演示词库；Web 内置副本由测试核对一致。
- `data/runtime/`：电脑后端 JSON 数据，与手机 IndexedDB 独立，不自动迁移或同步。
- `dist/`：本地 APK 和校验文件，不提交 Git。

浏览器版本也用 IndexedDB，但首次访问或刷新需要加载静态站点；未实现 Service Worker 离线缓存。手机 APK 自带所有静态资源。

## 开发与验证

使用 npm 和锁文件安装。Node.js 需满足当前 Next.js 要求；本机 Node 为 26.7.0。

```powershell
npm.cmd ci --prefix web
npm.cmd run dev --prefix web
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
npm.cmd run test:browser --prefix web
```

`lint` 包含 TypeScript 和 12 项离线运行时测试与 8 项模型路由测试；浏览器测试默认使用本机 Edge，可设置 `LEXIS_BROWSER_EXE`。打包需 JDK 21、Android SDK platform 36 和 Build Tools，按 [Android 工程说明](android/README.md) 配置后运行：

```powershell
npm.cmd run build:android --prefix web
```

可选后端开发：`uv run --project backend uvicorn --app-dir backend app.main:app --reload`。手机功能不要求启动该服务。

## 交接文档

- [MODEL_ROUTING](docs/MODEL_ROUTING.md)：五 API 格式、模型设置、自动回退和密钥保存。
- [ARCHITECTURE](docs/ARCHITECTURE.md)：当前模块、数据格式和运行时边界。
- [VERIFICATION](docs/VERIFICATION.md)：测试结果、APK 签名和验证边界。
- [METHODOLOGY](docs/METHODOLOGY.md)：学习方法与证据解释。
- [ROADMAP](docs/ROADMAP.md)：已实现功能与后续优先级。
- [FRONTIER_REDESIGN_PROPOSAL](docs/FRONTIER_REDESIGN_PROPOSAL.md)：研究依据及完整目标提案；尚未全部实现。
