# 验证与交付

## 2026-12-22：0.7.0-daily-agent（当前安装包）

- APK：dist/Lexis-0.7.0-daily-agent-debug.apk，6,959,674 字节，SHA256 9a56eedc1be07480736ce4e98cb79ef54fc7e00bb89904a79b2723523a970281，debug 签名，versionCode 8。
- 单元测试 75 + 9 + 4 项。新增 11 项覆盖词包、加学、撤销、摸底、排课、记忆统计、文章自查、纠错、自己的材料、Agent 工具、备份合并。
- 浏览器四套全部通过；test:features 从 34 项增加到 48 项。
- 专用模拟器（API 36）四套设备测试全部通过。另外用 adb 手动走过：引导后按返回键先回首页、再按才退出；答题时 Gboard 不再显示联想词；从别的 App 分享文字和选中单词；每天提醒响过后自动排到第二天，当天学过就不响。
- 模拟使用：不接 AI 9 天学了 54 个新词，接模拟 AI 7 天学了 42 个，每天都是 6 个（修复前隔天才有新词）；每天的课排到 19–20 分钟。
- 用本版导出的备份在 4dab759（上一次提交的版本）里实测恢复和合并，均成功。
- 没有验证：真实 AI 的选词、批改、对话和工具使用质量；拍照识字；语音识别（模拟器没有声音输入）；实体手机和其他键盘。

## 2026-12-22：长难句拆解

- APK：dist/Lexis-0.6.0-learning-workflow-debug.apk，6,952,546 字节，SHA256 bb5c8cdd413ea3f79760b16ca7a95d9a8a0851bb3f7f4414cc14d999cf1d5155，debug 签名。
- 单元测试 64 + 9 + 4 项、四套浏览器测试（test:features 34 项）、专用模拟器（API 36）四套设备测试，全部在这个安装包对应的构建上通过。
- 拆解用模拟 AI 服务验证：漏掉一块的回答不显示；正常回答显示在单词列表上方；从单词返回整句、再次打开同一句时不再请求。
- 没有验证：真实 AI 拆得对不对。本机只能核对拆出的原文是否完整，不能判断语法分析是否正确。

## 2026-12-22：学习复盘与学习记忆

- 当时的 APK：6,952,546 字节，SHA256 9ad3c317cc62877df005382d9bb62647d04ddadca457b2661435b4d8d2d10815，debug 签名。包内网页文件与 web/build 逐一比对一致。
- 类型检查和单元测试：64 + 9 + 3 项通过。新增 8 项覆盖触发条件、弱点统计、AI 回答校验、影响下一轮、好转与换练法、删除、备份合并。
- 浏览器：test:browser、test:mobile、test:ai-vocabulary、test:features（33 项）全部通过。复盘用模拟 AI 服务走完自动触发、首页提醒、词序、词卡、文章、讲解、对话和删除，并核对成绩与复习次数没有变化。
- 专用模拟器（API 36）：四套设备测试全部通过，在上一版数据上覆盖安装。新增一项：模型请求进行中，其他原生调用不等待（上一版要等 4 秒）。
- 设备测试现在会先核对模拟器上装的就是 dist 里的 APK；之前不核对，装着旧版也会“通过”。
- 没有验证：真实 AI 写出的笔记质量，练法对学习的实际效果，实体手机。

## 2026-12-22：液态玻璃与精简界面

- 当时的 APK：6,952,546 字节，SHA256 4e38ed5f8dfe0629dacbcb9130f2bbd37ff4c309b7362b94b4bbfa1b2543758e，debug 签名。
- 类型检查和单元测试：56 + 9 + 3 项通过。
- 浏览器：test:browser、test:mobile（320/390/430/768）、test:ai-vocabulary（模拟 AI 服务）、test:features（28 项功能逐项从界面执行并核对数据）全部通过。
- 专用模拟器（API 36）：test:android、test:android:models、test:android:audio、test:android:reminder 全部通过；旧版数据覆盖安装后保留；用 adb 触摸走完首次引导、背词和系统返回键。
- 文字对比度：浅色、深色各约 390 处文字按渲染像素测量，均达到 WCAG AA。
- 没有验证：实体手机，低端机上玻璃效果的流畅度，真实 AI 服务。

以下是此前版本的记录。

## 此前文件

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