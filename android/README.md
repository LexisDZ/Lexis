# Lexis Android 离线工程

更新日期：2026-10-09。当前工程为 `android/offline/`，输出 0.3.0-model-routing（versionCode 3），包名 `com.lexis.ai`。

安装后的手机独立运行，电脑/FastAPI 不参与学习。静态 JS/CSS、12 个演示词和 1 篇文章随 APK 打包，IndexedDB 保存在 App WebView 中，LearningFilesPlugin 使用系统文件选择器备份和恢复。

## 构建环境

- Node/npm：满足当前 Next.js 要求；本机 Node 为 26.7.0。
- JDK 21+：Capacitor 8 / Java 21；JDK 17 无法编译当前工程。
- Android SDK：platform 36、Build Tools 36.0.0；adb 用于安装测试。
- Gradle wrapper 8.14.3、Android Gradle Plugin 8.13.0；首次构建需下载依赖。

仓库不提交 SDK/JDK。本机工具位于 `.android-sdk/` 和 `.build-tools/jdk/`；也可设置外部 JAVA_HOME、ANDROID_HOME。Gradle 缓存和 debug 密钥由本机构建环境管理。

## 构建命令

在仓库根目录：

```powershell
npm.cmd ci --prefix web
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
$env:JAVA_HOME=(Get-ChildItem .build-tools/jdk -Directory | Select-Object -First 1 -ExpandProperty FullName)
$env:ANDROID_HOME=(Resolve-Path .android-sdk).Path
$env:ANDROID_SDK_ROOT=$env:ANDROID_HOME
npm.cmd run build:android --prefix web
```

使用自己的 JDK/SDK 时将路径替换为实际绝对路径。脚本也会尝试发现本项目的 JDK/SDK。源码路径含中文时自动将 SDK 路径写为 Java properties Unicode 转义。

输出：

```text
dist/Lexis-0.3.0-model-routing-debug.apk
dist/Lexis-0.3.0-model-routing-debug.apk.sha256
```

脚本从 `web/build` 复制静态资源、写 Capacitor 配置、执行 assembleDebug，再检查首页引用的全部 Next JS/CSS 是否存在。aapt 必须保留 `_next` 目录；删除对应 ignoreAssetsPattern 修正会造成 HTML 存在而页面无法运行。

当前脚本复制资源时保留已有 assets；需要完全干净构建时先确认路径为本工程生成的 `android/offline/app/src/main/assets/public`，仅清理该目录再打包。正式持续构建应使用干净 checkout。

## 安装和测试

```powershell
& .android-sdk/platform-tools/adb.exe devices
& .android-sdk/platform-tools/adb.exe -s emulator-5554 install -r dist/Lexis-0.3.0-model-routing-debug.apk
& .android-sdk/platform-tools/adb.exe -s emulator-5554 shell am start -n com.lexis.ai/.MainActivity
npm.cmd run test:android --prefix web
& .android-sdk/build-tools/36.0.0/apksigner.bat verify --verbose --print-certs dist/Lexis-0.3.0-model-routing-debug.apk
```

自动 smoke 仅允许 emulator- 序列号，可用 LEXIS_ANDROID_SERIAL 指定专用模拟器。测试关闭 Wi-Fi/mobile data、通过 WebView 调试完成学习并 force-stop/restart；会新增测试记录。系统文件导入导出当前另行手动验证。

本轮 Android 16/API 36 模拟器通过断网、重启和原生文件备份验证，物理真机和全版本兼容仍待验证。

## 原生工程说明

minSdk 24（Android 7），target/compileSdk 36。MainActivity 注册 LearningFilesPlugin 和 ModelGatewayPlugin；插件基于 ACTION_CREATE_DOCUMENT/ACTION_OPEN_DOCUMENT，UTF-8 文件上限 20 MiB。ModelGateway 使用 Keystore AES-GCM 保存独立模型配置，直接原生 HTTP 支持五 API 格式。无录音、提醒、自动同步或内置大模型。模型测试运行 npm.cmd run test:android:models --prefix web；只针对专用模拟器，会覆盖并清除测试配置。

旧 `web/android/` 是忽略的实验工程，不参与当前包，含大模型文件。不要执行旧流程的 `cap add/sync android` 代替本构建脚本。当前工程单独维护配置与 Java 源码。

assets/build/local.properties、APK、工具链、密钥和模拟器不提交；Gradle wrapper jar/properties 必须保留在 Git。

手机安装和备份步骤见 [INSTALL_ANDROID](../docs/INSTALL_ANDROID.md)，交付 hash 与验证边界见 [VERIFICATION](../docs/VERIFICATION.md)。模型配置与回退见 [MODEL_ROUTING](../docs/MODEL_ROUTING.md)。当前 debug 签名只用于直接安装验证，正式发行需单独固定签名及升级策略。
