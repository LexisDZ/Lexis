# 0.6.0-learning-workflow 验证与交付

## 最终文件

- APK：dist/Lexis-0.6.0-learning-workflow-debug.apk
- 大小：4,376,881 字节（约 4.17 MiB）
- SHA256：f8b5e9208941e10f133d84069cbc00a2d8305334c3ba81a596237f6d03fa80c4
- 包名：com.lexis.ai；versionCode 7；versionName 0.6.0-learning-workflow
- minSdk24 / target36，JDK21 构建
- apksigner verify：通过，v2 签名
- 证书：Android Debug；SHA256 83c06dbb8ee2dc28e81070c5094d9ab1a9214e433177df2f1227f72cafee482a
- 此 hash 标识本次文件，重新构建可能改变。尚无正式发行签名。

本次新增3项学习Agent契约测试，共36项单元测试；AI闭环浏览器使用模拟Provider实际验证词书生成入库、无效专用模型回退、核对后入队、Agent改变顺序、文章/理解题生成、词句解释底部面板和刷新后保持。截图 .test-artifacts/reading-agent-sheet.png。没有真实付费模型账号联调。

本次最终APK复验了安装、离线/重启、五API网关与签名。音频与提醒原生实现未改，表内这两项沿用0.4.0同实现验证，未重新声称0.5.0独立音质测试。

## 通过的验证

| 项目 | 结果 |
| --- | --- |
| TypeScript | 通过 |
| 学习运行时 | 24 项通过 |
| 模型路由 | 9 项通过（含旧8Agent配置升级） |
| Next production | 静态导出与离线缓存生成通过 |
| 离线浏览器 | 390×844，禁应用 fetch/XHR/WebSocket；回忆、重建、阅读复述、真实错题、备份恢复，零外网/API请求 |
| 多尺寸 | 320/390/430/768，深色/浅色与重启、1000词候选包加载/审核、计划、专项练习/证据、模型设置，无横向溢出 |
| 浏览器断网刷新 | 用户准备 Service Worker 缓存后，实际 context offline + reload 可打开 |
| Android 安装 | 最终 APK install -r 成功，API36 专用模拟器 |
| Android 离线 | Wi-Fi/mobile data 关闭，保存三类尝试，force-stop/relaunch 保留 |
| Android 模型 | 五原生 HTTP fixture，轻量 Chat HTTP429→主 Responses，密钥加密/脱敏/地址切换保护 |
| Android 音频/主题 | 录音产生有效音频、写入学习记录、重启保留、dark 重启；TTS 接受调用 |
| Android 提醒 | 通知授权、按未来时间调度、实际通知送达、取消；不改学习状态 |
| APK 资源/签名 | 首页 Next JS/CSS 完整性、签名验证通过 |

30 项运行时包含备份/并发/原子性、词库隔离审核、每日新词上限、提示成功隔离、到期复测/重复拒绝、同意导出、损坏投影恢复/日志重建、手动合并与同 ID 冲突、结构化引用、阅读/反馈备份、固定调度向量和旧版本升级。

原生测试过程中修复了两个测试时序：等待 React hydration/队列后点击，以及折叠队列使用 textContent；提醒测试提前5秒，避免原生桥耗时使小于1秒的请求被正确拒绝。产品提醒为非精确闹钟，不承诺秒级到达。

## 命令

```powershell
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
npm.cmd run test:browser --prefix web
npm.cmd run test:mobile --prefix web
npm.cmd run build:android --prefix web
npm.cmd run test:android --prefix web
npm.cmd run test:android:models --prefix web
npm.cmd run test:android:audio --prefix web
npm.cmd run test:android:reminder --prefix web
git diff --check
```

原生测试仅允许专用 emulator- 设备，改变模拟器测试设置/记录；禁止用于真实用户设备。截图与结果在 .test-artifacts，包括 android-audio-theme.json、android-model-routing.json、android-verification.json 和 mobile-dark-*.png，均不提交。

## 验证边界

- 没有物理麦克风音质/可懂度实测；TTS 接受调用不等于所有手机均有英语语音包。
- 系统文档导入导出插件未改，沿用之前同插件往返验证；新学习备份内容另有运行时/浏览器测试。
- 云模型使用本地假服务验证契约，没有用户真实付费账号联调。
- 后端本轮未修改；以前23项 pytest/Ruff 不作为本轮复验声明。
- 存储投影仍有20MiB上限，未证明长期大规模媒体性能；未测试全部 Android 版本。
- 未开展真实学习实验、人工内容与 rubric 校准，不能宣称学习收益。
- 0.5.0 并未完成整个研究提案；逐项剩余要求见 FEATURE_ACCEPTANCE。