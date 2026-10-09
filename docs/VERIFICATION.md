# Lexis 验证与交付记录

记录日期：2026-10-09。验证对象为本轮离线 App 工作树与最终 APK，设备日志的 UTC 时间可能显示 2026-10-08（北京时间已为 10 月 9 日）。

## 通过的检查

| 检查 | 结果与范围 |
| --- | --- |
| Web TypeScript | 通过 |
| 离线运行时 | 12 项 Node tests 通过；禁止网络，使用 fake-indexeddb |
| 模型路由 | 8 项测试通过；五 API 格式、专用/主模型、失败回退、超时、禁用与配置校验 |
| Next production build | 静态导出通过 |
| Edge 移动尺寸测试 | 390×844；禁 fetch/XHR/WebSocket；断网后学习通过；零 API/外网请求，零页面异常，无横向溢出 |
| Android 安装与运行 | 最终 APK 安装成功；Android 16/API 36 模拟器，Wi-Fi 和移动数据均关闭 |
| Android 持久化 | 评分、重建、阅读复述保存；force-stop 后重启保留 Attempt 与 progress |
| Android 模型网关 | 五格式本地 HTTP fixture、真实 UI 的 Chat 429→Responses 主模型、Keystore 加密、重启、脱敏和改地址清除旧密钥通过 |
| Android 原生备份 | 系统保存选择器导出 JSON；系统打开选择器导入；确认恢复后 Attempt/progress 一致，restoreEpoch 更新 |
| Backend pytest | 23 项通过，使用隔离测试运行时 |
| Backend Ruff | app/tests 通过 |
| npm audit | 本轮锁文件审计 0 vulnerabilities |
| APK 签名 | apksigner verify 通过，APK Signature Scheme v2 |

npm audit 是本轮检查结果，依赖安全状态可能随公告变化；安装仍以 package-lock 为准。

## 已覆盖行为

12 项运行时测试覆盖无网络初始化与重启、目标独立进度、评分与 Attempt 原子保存、并发重复评分冲突、非法输入回滚、客观错误覆盖 easy、自评与重建证据区分、原文引用、备份恢复和旧队列失效、损坏/未知 schema 拒绝覆盖、遮蔽屈折变化且拒绝派生词替代，以及 seed 副本一致。

浏览器集成测试通过真实界面完成评分→重建→返回已评分卡→阅读复述→错题→备份下载→刷新→选择文件恢复。返回已完成卡后可直接进入下一项，不需重新输入，也不会重复保存重建。首次静态资源由本地测试服务器加载；学习操作禁用网络。刷新阶段重新允许静态资源加载，但仍禁止应用网络请求；这不是浏览器 Service Worker 缓存测试。

Android 测试针对专用 emulator-5554，WebView 使用本地安全来源 `https://localhost`。原生导出/导入另经系统 DocumentsUI 操作验证，导出文件可读，恢复完整保存记录。模拟器网络禁用后重启仍能加载 APK 自带 JS/CSS；本轮修复了 aapt 忽略 `_next` 造成的缺资源问题。

后端 23 项测试覆盖 JSON 迁移、评分、目标版本冲突、重复评分、并发追加和阅读复述。后端通过不替代手机测试；手机不读取后端测试数据。

## 最终 APK

- 路径：`dist/Lexis-0.3.0-model-routing-debug.apk`
- 大小：4,152,278 字节，约 3.96 MiB
- 包名：`com.lexis.ai`
- versionName：`0.3.0-model-routing`，versionCode：3
- 最低 Android：7.0 / API 24，target：36
- 签名证书：`CN=Android Debug, O=Android, C=US`
- 证书 SHA256：`83c06dbb8ee2dc28e81070c5094d9ab1a9214e433177df2f1227f72cafee482a`
- APK SHA256：`a7ce95f8079fa46c830c3757e3147292145f69274df7934f1260710141c8db06`

此 hash 标识本次交付文件；重新构建可能产生不同文件 hash。当前为 debug 签名，尚未配置正式发行密钥。构建脚本核对首页引用的 Next 资源，最终包另通过安装运行验证。

## 重现命令

```powershell
npm.cmd ci --prefix web
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
npm.cmd run test:browser --prefix web
npm.cmd audit --prefix web
$env:PYTHONPATH='backend'
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -q --basetemp .pytest-local-temp/current-run
.\backend\.venv\Scripts\python.exe -m ruff check backend/app backend/tests
git diff --check
```

Android 构建环境和命令见 [android/README](../android/README.md)。已有专用模拟器并安装 APK 后，可运行 `npm.cmd run test:android --prefix web`；仅允许 emulator- 序列号，测试会禁用模拟器网络并新增学习记录。原生文件选择器验证目前为本轮人工/辅助脚本验证，不在自动 smoke test 内。

多模型测试命令为 `npm.cmd run test:models --prefix web` 和 `npm.cmd run test:android:models --prefix web`。后者在专用模拟器配置模拟密钥/模型，用本机假 API 与 adb reverse 验证实际原生 HTTP；结束时清除测试模型设置。不要对正常使用的模拟器运行。结果在 `.test-artifacts/android-model-routing.json`。

本次 0.3.0 没有使用任何真实云端账号或付费调用；已验证格式与回退契约，实际厂商账号、配额、模型可用性和浏览器 CORS 需配置后检查。后端本次未修改，表内 23 项 pytest/Ruff 记录来自此前同日验证。系统文件备份验证沿用未修改的 LearningFilesPlugin 记录。

测试截图、备份和设备记录位于忽略目录 `.test-artifacts/`，包括 `offline-mobile.png`、`android-offline.png`、`android-verification.json`、`android-native-verification.json`、`native-backup.json`。最终导航修复重新打包并复验；此前同一原生插件的系统文件往返记录单独保留为 android-native-verification.json。这些包含测试数据，不提交 Git。

## 验证边界

尚未进行物理 Android 真机或全部 Android 版本兼容测试。最低 SDK 声明不等于已逐版本验证；实际设备需支持当前 WebView 功能。

未验证真实学习效果、完整词库质量、开放产出评分、听力/口语、长期调度收益或多设备同步。当前 12 个演示词、1 篇文章，本地解释和目标词匹配不能证明语义、句法正确或真实迁移。

损坏状态已有拒绝覆盖测试；独立修复入口、超大长期数据性能、存储配额耗尽和正式签名升级仍待专门验证。
