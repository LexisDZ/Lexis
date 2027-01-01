# Android 构建与验证

当前工程 android/offline，版本 0.8.0 / code 10，包名 com.lexis.ai，minSdk24、target/compileSdk36、Java21。Gradle8.14.3、AGP8.13.0。

```powershell
npm.cmd ci --prefix web
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
$env:JAVA_HOME=(Get-ChildItem .build-tools/jdk -Directory | Select-Object -First 1 -ExpandProperty FullName)
$env:ANDROID_HOME=(Resolve-Path .android-sdk).Path
npm.cmd run build:android --prefix web
```

.build-tools 和 .android-sdk 是本机目录，不在仓库里；JDK 或 SDK 装在别处时，把上面两个环境变量改成实际路径。

输出 dist/Lexis-0.8.0-debug.apk 与 .sha256，这是测试包。正式版见[下面](#正式版)。版本号只写在 app/build.gradle 一处。首次构建需联网下载依赖；安装后的学习无需电脑。脚本检查首页引用资源完整，aapt 必须保留 _next。需干净构建时只清理已确认的生成 assets/public，不能删除源码或旧实验模型。

原生插件：
- LearningFiles：系统文档导入/导出，100 MiB，文字分段过桥、先放进缓存文件：整份作为一条消息会撑爆小内存手机，作为“打开文件选择器”那次调用的参数会写进 Activity 的保存状态，超过 1 MB 就闪退。还能把每周备份存进用户选的文件夹，只清理自己写的旧文件。
- LearningWidget：桌面小组件，内容由页面通过 SystemLook.widget 写入，过了零点自己换成“开始今天的课”。
- ModelGateway：Keystore AES-GCM 配置与五格式 HTTP，密钥不进学习备份。
- LearningAudio：系统 TTS（听着学时用中文说意思，没装中文语音包会明确报错；自带的英文声音读不了时顶上。自带的声音在 WebView 里，见 docs/VOICE.md）、显式麦克风权限、最多60秒录音，返回音频用于本机练习保存。
- SystemLook：让状态栏和手势区的底色与图标跟随 App 里选的主题（WebView 140 以下无法铺满全屏，Capacitor 会在上下留边）。
- SharedText：接收别的 App 分享或选中的文字，页面取走一次。
- LearningReminder：显式通知权限、每天一次的非精确提醒（响过后自己排到第二天，当天学过就不响）、取消与重启恢复；系统省电可能延迟。

系统返回键由 MainActivity 接管：先让页面关闭打开的查词面板，否则按网页历史后退，在“今天”页才退出。build:android 打包时跳过 web/build 下的 dev 与 cache（开发服务器的输出）。

仅对专用 emulator- 设备运行：
```powershell
# 先装上刚打的包；装着旧版时测试会直接报错
adb install -r dist/Lexis-0.8.0-debug.apk
npm.cmd run test:android --prefix web
npm.cmd run test:android:models --prefix web
npm.cmd run test:android:audio --prefix web
npm.cmd run test:android:voice --prefix web   # 会清空 App 数据
npm.cmd run test:android:reminder --prefix web
```

模型测试覆盖并清除测试模型设置，音频测试授予专用模拟器麦克风权限并录制模拟音频，提醒测试授予模拟器通知权限。不得针对真实手机或用户正常使用的模拟器数据执行。

旧 web/android 是忽略的历史模型实验工程，不参与打包；不要 cap sync。SDK/JDK、assets/build、local.properties、APK、密钥与截图/测试录音不提交。保留 Gradle wrapper jar/properties。真机兼容仍需后续完成。签名、hash、测试边界见 docs/VERIFICATION.md。

## 正式版

```powershell
$env:LEXIS_SIGNING='<仓库外的文件夹>\signing.properties'   # storeFile、storePassword、keyAlias、keyPassword 四行
npm.cmd run build:release --prefix web                         # 输出 dist/Lexis-0.8.0.apk
```

- 密钥和密码不进仓库。手机只认同一把密钥签的更新：丢了就再也发不出能覆盖安装的版本，所以要另存一份。
- 正式版签名证书的 SHA-256 指纹：`3A:A1:B3:E4:62:0C:D8:69:24:DF:35:00:FA:8C:21:AD:4A:C8:32:6A:B3:08:D1:A8:F0:F2:07:72:00:9E:32:C6`。自己打的包用自己的密钥，指纹不同，不能和官方包互相覆盖。
- 先用同一份网页资源打测试包，跑完五套设备测试，再打正式版。正式版关着网页调试接口，只有模拟器的系统会替所有应用打开，所以在模拟器上还能直接测正式版：装好后设 `$env:LEXIS_PACKAGE='release'`，再跑除 `test:android:models` 以外的四套。
- 打正式版会多跑一道 lint 检查，测试包不跑。