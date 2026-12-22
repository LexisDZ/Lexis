# Lexis — 手机英语学习

当前版本：0.6.0-learning-workflow（versionCode 7）。本地学习不需要电脑；联网 AI 为可选功能，不包含内置大模型。

## 使用入口

底部导航为今日、练习、阅读、词库、我的。今日列出当天真正要做的事（单词、到期复测、到期错题）；返回键回到你来的页面。支持浅色、深色和跟随系统，设置在“我的 → 外观”。

- AI 新闭环：AI 按目标提词 → 本机按词典、词频和易混词筛选 → 直接加入学习 → 背词规划 Agent 挑当天新词（后台进行，不用等）→ 阅读创作 Agent 生成文章与理解/迁移任务。全 App 任何英文单词点一下显示本机 ECDICT 词典释义（离线），双击句子给出 AI 翻译（未开启 AI 时给出离线逐词释义），释义面板里可再请求 AI 语境讲解。详见 [LEARNING_AGENTS](docs/LEARNING_AGENTS.md)。
- 练习：每轮按计划时长和你自己的答题速度安排张数；词形/词义回忆、提示计数、反馈，评分后直接进下一张；没想起来的词在本轮内隔约 10 张重练；拼错一个字母不算忘记；造句可选，另用剩余时间单独练。
- 词库：12 个初始演示词，可离线加载 ECDICT 常见词 1000 候选包；也可导入带来源、许可和版本的 JSON 词书。这些候选词须逐条确认后进入学习；AI 选的词不需要确认。
- 练习：所有练习的统一入口，含单词练习、听写、写作/改写、跟读录音、阅读输入、情景对话、起点检查、练习反思和到期 1/7/30 日复测。
- 阅读：内置文章和有来源的自选材料；选句精读、遮原文复述、主旨/证据/新语境表达。
- 错题（练习 → 错题重做）：真实记录、参考折叠、遮答案重做与事件保存。
- 学习证据：四类专项练习、延迟召回、原回答、提示、时间、录音及 AI 候选反馈。
- 数据备份：完整导出/恢复、损坏投影显式恢复、手动跨设备合并及冲突选择、明确确认删除。
- Android：系统英语朗读、麦克风录音与保存、一次性学习提醒；需要相应权限/语音包。
- 浏览器：可在“我的”准备离线静态资源，之后断网刷新仍能打开。
- AI：五 API 格式、每 Agent 独立模型、专用模型失败转主模型；阅读/回答反馈有结构化引用检查，所有输出仍是候选。

## 安装

APK：`dist/Lexis-0.6.0-learning-workflow-debug.apk`，Android 7+，建议更新 WebView。使用本机 debug 签名，尚不是正式商店发布包。校验值见同目录 .sha256 与 [VERIFICATION](docs/VERIFICATION.md)。

覆盖安装前建议导出备份。旧 0.2/0.3 学习备份仍可导入；新增录音会增加备份大小，当前上限 20 MiB。模型密钥不在学习备份中。

## 开发

```powershell
npm.cmd ci --prefix web
npm.cmd run dev --prefix web
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
npm.cmd run test:browser --prefix web
npm.cmd run test:mobile --prefix web
npm.cmd run build:android --prefix web
```

Android 构建需 JDK21、SDK36；详细环境见 [android/README](android/README.md)。独立 FastAPI 服务仍保留用于历史开发/研究，不参与手机学习状态，也不自动同步。

## 交接

- [ARCHITECTURE](docs/ARCHITECTURE.md)：当前模块与数据边界。
- [FEATURE_ACCEPTANCE](docs/FEATURE_ACCEPTANCE.md)：提案逐项实施状态与未完成要求。
- [METHODOLOGY](docs/METHODOLOGY.md)：二语习得依据、实现映射及限制。
- [MODEL_ROUTING](docs/MODEL_ROUTING.md)：模型配置与回退。
- [INSTALL_ANDROID](docs/INSTALL_ANDROID.md)：安装、权限和迁移。
- [FRONTIER_REDESIGN_PROPOSAL](docs/FRONTIER_REDESIGN_PROPOSAL.md)：完整研究目标，不能将提案等同于全部完成。

内容来源可追溯不等于每条释义已权威审核。录音和量表不等于自动口语质量测量；当前仍无真实学习效果实验、云端账号同步和经个人数据校准的调度器。
