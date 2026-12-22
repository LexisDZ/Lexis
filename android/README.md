# Android 构建与验证

当前工程 android/offline，版本 0.7.0-daily-agent / code 8，包名 com.lexis.ai，minSdk24、target/compileSdk36、Java21。Gradle8.14.3、AGP8.13.0。

```powershell
npm.cmd ci --prefix web
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
$env:JAVA_HOME=(Get-ChildItem .build-tools/jdk -Directory | Select-Object -First 1 -ExpandProperty FullName)
$env:ANDROID_HOME=(Resolve-Path .android-sdk).Path
npm.cmd run build:android --prefix web
```

.build-tools 和 .android-sdk 是本机目录，不在仓库里；JDK 或 SDK 装在别处时，把上面两个环境变量改成实际路径。

输出 dist/Lexis-0.7.0-daily-agent-debug.apk 与 .sha256。首次构建需联网下载依赖；安装后的学习无需电脑。脚本检查首页引用资源完整，aapt 必须保留 _next。需干净构建时只清理已确认的生成 assets/public，不能删除源码或旧实验模型。

原生插件：
- LearningFiles：系统文档导入/导出，20 MiB。
- ModelGateway：Keystore AES-GCM 配置与五格式 HTTP，密钥不进学习备份。
- LearningAudio：系统英语 TTS、显式麦克风权限、最多60秒录音，返回音频用于本机练习保存。
- SystemLook：让状态栏和手势区的底色与图标跟随 App 里选的主题（WebView 140 以下无法铺满全屏，Capacitor 会在上下留边）。
- LearningReminder：显式通知权限、一次性非精确提醒、取消与重启恢复；系统省电可能延迟。

系统返回键由 MainActivity 接管：先让页面关闭打开的查词面板，否则按网页历史后退，在“今天”页才退出。build:android 打包时跳过 web/build 下的 dev 与 cache（开发服务器的输出）。

仅对专用 emulator- 设备运行：
```powershell
# 先装上刚打的包；装着旧版时测试会直接报错
adb install -r dist/Lexis-0.7.0-daily-agent-debug.apk
npm.cmd run test:android --prefix web
npm.cmd run test:android:models --prefix web
npm.cmd run test:android:audio --prefix web
npm.cmd run test:android:reminder --prefix web
```

模型测试覆盖并清除测试模型设置，音频测试授予专用模拟器麦克风权限并录制模拟音频，提醒测试授予模拟器通知权限。不得针对真实手机或用户正常使用的模拟器数据执行。

旧 web/android 是忽略的历史模型实验工程，不参与打包；不要 cap sync。SDK/JDK、assets/build、local.properties、APK、密钥与截图/测试录音不提交。保留 Gradle wrapper jar/properties。当前包为 debug 签名；真机兼容和正式发行密钥仍需后续完成。签名、hash、测试边界见 docs/VERIFICATION.md。