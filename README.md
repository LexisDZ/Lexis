# Lexis

**基于 AI Agent 的安卓背单词 App：AI 按你的目标选词、用你在背的词写文章；背的方法和复习顺序参考记忆研究设计。**

- **10 个 AI Agent 分工**：选词、写文章、翻译、讲解、对话，各管一件事。AI 选的词要先过本机检查，评分和复习日期 AI 改不了。
- **选词跟着你的目标走**：说出目标和主题，AI 就提出候选词，再由本机按词典、词频和易混词筛选。
- **用你在背的词写文章**：AI 每次取你最近学的 3 个词，按你选的主题写成短文，并配上理解题，让你在语境里再遇到它们。
- **方法和顺序参考研究**：先回忆再看答案，记得越牢隔得越久，忘了的词隔几张再问，近义词分开学。每条的依据都标在[原理](#原理)里。
- **不开 AI 也能背**：背词和点词查义都不用联网，没有账号，记录只存在你的设备上。

AI 需要接上你自己申请的大模型 API，App 不自带模型。

<p>
  <img src="docs/images/today.png" width="200" alt="今日页：6 项任务，约 4 分钟">
  <img src="docs/images/recall.png" width="200" alt="看中文和挖空例句，写出英文单词">
  <img src="docs/images/compare.png" width="200" alt="对照答案，四个评分各标出下次复习的时间">
  <img src="docs/images/lookup.png" width="200" alt="阅读时点一下单词，底部显示释义">
</p>

## 原理

1. **先想，再看答案**：看中文，自己写出英文。主动回忆比反复看记得牢 [[1]](#ref-1)，写出来又比从选项里认更有效 [[2]](#ref-2)。
2. **隔开复习**：分开练比集中练记得久 [[3]](#ref-3)[[4]](#ref-4)。还想得起来，下次就隔得更久；没想起来，之后的间隔约减半。每轮先复习超期最多的词，再学新词。
3. **忘了马上补**：答错后立刻看正确答案 [[5]](#ref-5)，最多隔 10 张卡再问一次，第二天再确认一次。同一轮里隔得远些，一周后记得更多 [[6]](#ref-6)。
4. **近义词分开学**：意思相近的词一起学，容易互相混淆 [[7]](#ref-7)。先记牢一个再学另一个，只差一个字母的词也这样处理。
5. **时间花在回忆上**：按你设定的分钟数一次练完，不切成小份 [[8]](#ref-8)。造句可选，因为多回忆几次比写一个句子记得牢 [[9]](#ref-9)。

研究支持的是这些做法的方向；间隔天数、先后顺序和“10 张卡”等具体规则由本项目自己定，还没有用真实学习数据验证。逐条说明见 [METHODOLOGY](docs/METHODOLOGY.md)。

## Agent 架构

复习哪些词、下次哪天复习由本机算，评分由你点，AI 都改不了。

这里的 Agent 指交给大模型的一项固定任务，共 10 个。它们可以共用一个“主模型”，也可以各自指定模型；指定的模型出错或回答不合格时，换主模型再试一次。

![Agent 架构图：AI 提候选词并写词条，本机筛选和核对；本机安排一轮，AI 在后台挑新词，你回忆并评分，本机定下次日期](docs/images/agents.svg)

| Agent | 做什么 | 什么时候运行 |
| --- | --- | --- |
| 练习材料 | 提候选词，写释义和例句 | 你点“选词并加入学习”时；进入练习时，若新词快用完或有查到的生词，每天最多自动运行一次 |
| 背词规划 | 从备选里挑今天的新词 | 进入练习后在后台运行，不用等 |
| 阅读创作 | 用最近学的词写文章和理解题 | 你点“AI 生成阅读文章”时 |
| 翻译 | 把整句译成中文 | 你双击句子时 |
| 词汇提示、阅读讲解 | 讲解单词、句子 | 你点“AI 语境讲解”“AI 句子讲解”时 |
| 对话陪练 | 情景对话，指出问题并追问 | 你用“练习 → 情景对话”时 |
| 回答反馈、句子简化、学习分析 | 点评、改写或分析你输入的文字 | 你用“AI 模型”页底部的“AI 陪练”时 |

细节见 [LEARNING_AGENTS](docs/LEARNING_AGENTS.md)。

## 使用教程

1. **安装**：需要 Android 7 以上。仓库不含安装包，先按[开发](#开发)里的三条命令打包，再把 `dist/` 里的 APK 传到手机安装。
2. **定计划**：“我的 → 学习计划”，设目标、每日分钟和新词上限。
3. **加词**：自带 12 个演示词。到“词库 → 添加新词”，让 AI 选词，加载 1000 个常用词，或按模板导入 JSON 词书。后两种要在“待核对”里逐个确认，才会进入练习。
4. **每天背**：“今日 → 开始练习”。写出单词，看答案，点评分，自动到下一张；没学过就点“不认识”。
5. **顺便读**：“阅读”里点一下单词看中文释义 [[10]](#ref-10)，双击句子看翻译（翻译需要 AI）。生词可以加入词库，在“待核对”里确认后开始学；开了 AI 会自动处理。
6. **备份**：“我的 → 数据备份”，定期导出。卸载会删掉全部记录，也没有云同步。

**开启 AI**：到“我的 → AI 模型”，展开“主模型”，选 API 格式（OpenAI 及兼容接口、Anthropic、Gemini 或 Ollama），填地址、模型名和密钥，勾选“启用联网 AI”并保存。地址写法见 [MODEL_ROUTING](docs/MODEL_ROUTING.md)。

开启后，学习计划和词库里的单词，以及你查的句子、交给 AI 的回答和对话，会发给你填的服务。

## 开发

需要 Node.js 22 以上。打包还需要 JDK 21 和 Android SDK 36，并设好环境变量 `JAVA_HOME` 和 `ANDROID_HOME`。命令在仓库根目录的 PowerShell 里运行。

打包 APK，依次运行：

```powershell
npm.cmd ci --prefix web               # 安装依赖
npm.cmd run build --prefix web        # 构建网页
npm.cmd run build:android --prefix web
```

`build` 可能在最后因 Next.js 的安全提醒报错。网页其实已经建好，补跑 `node web/scripts/build-offline-cache.mjs` 再继续即可。

改代码时：

```powershell
npm.cmd run dev --prefix web          # 在浏览器里试用，按 Ctrl+C 停止
npm.cmd run lint --prefix web         # 类型检查和单元测试
```

安卓测试会改动 App 数据，只能在专用模拟器上运行，命令见 [android/README](android/README.md)。代码结构见 [ARCHITECTURE](docs/ARCHITECTURE.md)，完成情况见 [FEATURE_ACCEPTANCE](docs/FEATURE_ACCEPTANCE.md)，后续计划见 [ROADMAP](docs/ROADMAP.md)。

## 已知限制

- 只在 Android 16 模拟器上测过，没有上过实体手机；AI 功能只用模拟服务测过。
- AI 写的例句和搭配没有人工核对；词典释义来自开源的 [ECDICT](https://github.com/skywind3000/ECDICT)（[MIT 许可](web/public/ECDICT-LICENSE.txt)），也没有逐条审核。

## 参考文献

1. <a id="ref-1"></a>Karpicke, J. D., & Roediger, H. L. (2008). The critical importance of retrieval for learning. *Science, 319*(5865), 966–968. [doi:10.1126/science.1152408](https://doi.org/10.1126/science.1152408)<br>学外语单词，记住之后继续自测，保持明显更好；继续看则没有帮助。
2. <a id="ref-2"></a>Rowland, C. A. (2014). The effect of testing versus restudy on retention: A meta-analytic review of the testing effect. *Psychological Bulletin, 140*(6), 1432–1463. [doi:10.1037/a0037559](https://doi.org/10.1037/a0037559)<br>元分析：自己回忆的题，比辨认选项的题收益更大。
3. <a id="ref-3"></a>Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. *Psychological Bulletin, 132*(3), 354–380. [doi:10.1037/0033-2909.132.3.354](https://doi.org/10.1037/0033-2909.132.3.354)<br>元分析：想记得越久，最合适的间隔就越长。
4. <a id="ref-4"></a>Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. *Language Learning, 72*(1), 269–319. [doi:10.1111/lang.12479](https://doi.org/10.1111/lang.12479)<br>48 项二语实验：隔开练习有中到大的效果。
5. <a id="ref-5"></a>Pashler, H., Cepeda, N. J., Wixted, J. T., & Rohrer, D. (2005). When does feedback facilitate learning of words? *Journal of Experimental Psychology: Learning, Memory, and Cognition, 31*(1), 3–8. [doi:10.1037/0278-7393.31.1.3](https://doi.org/10.1037/0278-7393.31.1.3)<br>答错后给出正确答案，一周后的成绩大幅提高。
6. <a id="ref-6"></a>Karpicke, J. D., & Bauernschmidt, A. (2011). Spaced retrieval: Absolute spacing enhances learning regardless of relative spacing. *Journal of Experimental Psychology: Learning, Memory, and Cognition, 37*(5), 1250–1257. [doi:10.1037/a0023436](https://doi.org/10.1037/a0023436)<br>同一次学习里，几次回忆之间隔得越远，一周后记得越多。
7. <a id="ref-7"></a>Nakata, T., & Suzuki, Y. (2019). Effects of massing and spacing on the learning of semantically related and unrelated words. *Studies in Second Language Acquisition, 41*(2), 287–311. [doi:10.1017/S0272263118000219](https://doi.org/10.1017/S0272263118000219)<br>近义词一起学，更容易互相混淆；但总成绩没有显著差别。
8. <a id="ref-8"></a>Kornell, N. (2009). Optimising learning using flashcards: Spacing is more effective than cramming. *Applied Cognitive Psychology, 23*(9), 1297–1317. [doi:10.1002/acp.1537](https://doi.org/10.1002/acp.1537)<br>一大叠卡片一起学，好于分成四小叠。
9. <a id="ref-9"></a>Folse, K. S. (2006). The effect of type of written exercise on L2 vocabulary retention. *TESOL Quarterly, 40*(2), 273–293. [doi:10.2307/40264523](https://doi.org/10.2307/40264523)<br>做三次填空，好于写一个原创句子。
10. <a id="ref-10"></a>Yanagisawa, A., Webb, S., & Uchihara, T. (2020). How do different forms of glossing contribute to L2 vocabulary learning from reading? *Studies in Second Language Acquisition, 42*(2), 411–438. [doi:10.1017/S0272263119000688](https://doi.org/10.1017/S0272263119000688)<br>元分析：阅读时有释义能学到更多词，母语释义好于外语释义。
