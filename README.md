# Lexis

**基于 AI Agent 的安卓背单词 App：它每天替你排好一堂课，按你的目标选词，用你在背的词写文章、陪你对话，把看不懂的长句拆开讲，还会复盘你的弱点，照着调整后面的练习。背的方法和复习顺序参考记忆研究设计。**

- **一个会动手的 Agent**：跟它说“下周去日本出差”，它就改目标、加词、换今天的主题，再给你一段办入住的对话。做了什么都一条条列出来，每条都能撤销。评分和复习日期不在它的工具里，它改不了。
- **记得你的弱点，也记得你这个人**：学够一定数量，AI 会自己复盘，把你总出错的地方记成一条条笔记；聊天里提到的目标和喜好也会记下。以后选词、排课、写文章、讲解和对话都先读这些，所以每个人练的内容会越来越不一样。它记了什么，都能看、能改、能删。
- **每天一堂课，说得出为什么**：先复习快忘的词，再学几个新词，然后读一篇用上它们的短文、聊几句，把你定的时间排满。有考试或出行日期的，按进度倒推每天要学几个。
- **长难句拆开讲**：单词都认识，连起来却不懂？双击这句话，点“看不懂？拆开讲”，AI 先给主干，再按原文顺序一块一块加上去，说明每块在修饰谁，最后连成整句的意思，并指出容易看错的地方。手机会核对拆出的每一块都来自原句、没有漏掉半句。
- **学你自己的材料**：在别的 App 里选中文字或点“分享”，或者拍张照，它挑出你大概不会的词，连同原句一起学，再读原文。
- **写错当场改**：造句、写作、对话里的错误马上指出来，自动收好，隔天再说一次。
- **写完先自查**：AI 写的文章由手机先读一遍，生词太多、句子太长或漏了你在背的词，就退回去重写一次。
- **不开 AI 也能学**：自带 7 个词包（日常、旅行、职场、四级、六级、雅思、论文）共 551 个词和 15 篇短文，两分钟摸底。背词、查词、读这些文章都不用联网，没有账号，记录只存在你的设备上。

AI 需要接上你自己申请的大模型 API，App 不自带模型。

<p>
  <img src="docs/images/today.png" width="200" alt="首页（演示数据）：今天的课 20 分钟，主题是到东京的第一晚，下面依次是背词、读一篇、聊几句">
  <img src="docs/images/agent.png" width="200" alt="和 Agent 对话（演示数据）：说一句下周要去日本出差，它改了目标、加了词、换了主题，每条都能撤销">
  <img src="docs/images/compare.png" width="200" alt="对照答案，四个评分各标出下次复习的时间">
  <img src="docs/images/lookup.png" width="200" alt="阅读时在背的词有下划线，点一下单词，底部显示释义">
  <img src="docs/images/breakdown.png" width="200" alt="长难句拆解（演示数据）：先看主干，再一块一块加上去">
  <img src="docs/images/review.png" width="200" alt="学习复盘（演示数据）：隔天还记得 81%，接下来重点分清 evaluate 和 evacuate">
</p>

<sub>截图里 AI 的内容是演示数据。</sub>

## 原理

1. **先想，再看答案**：看中文，自己写出英文。主动回忆比反复看记得牢 [[1]](#ref-1)，写出来又比从选项里认更有效 [[2]](#ref-2)。
2. **隔开复习**：分开练比集中练记得久 [[3]](#ref-3)[[4]](#ref-4)。还想得起来，下次就隔得更久；没想起来，之后的间隔约减半。每轮先复习超期最多的词，再学新词。
3. **忘了马上补**：答错后立刻看正确答案 [[5]](#ref-5)，最多隔 10 张卡再问一次，第二天再确认一次。同一轮里隔得远些，一周后记得更多 [[6]](#ref-6)。
4. **近义词分开学**：意思相近的词一起学，容易互相混淆 [[7]](#ref-7)。先记牢一个再学另一个，只差一个字母的词也这样处理。
5. **时间花在回忆上**：按你设定的分钟数一次练完，不切成小份 [[8]](#ref-8)。造句每天最多 3 句，因为多回忆几次比写一个句子记得牢 [[9]](#ref-9)。

研究支持的是这些做法的方向；间隔天数、先后顺序和“10 张卡”等具体规则由本项目自己定，还没有用真实学习数据验证。逐条说明见 [METHODOLOGY](docs/METHODOLOGY.md)。

## Agent 架构

复习哪些词、下次哪天复习由本机算，评分由你点，AI 都改不了。

“学习助手”是你能对话的那个：模型决定用哪个工具，手机负责执行、列出结果和撤销，工具是固定的十来个。其余 10 个各管一项任务，在后台或你点按钮时运行。

它们可以共用一个“主模型”，也可以各自指定模型；指定的模型出错时换主模型再试一次，回答不合格就要求重答一次，都不超过两次。

![Agent 架构图：你说一句话，AI 选工具，本机执行并列出，可以撤销；AI 提候选词并写词条，本机筛选和核对；本机安排一轮，AI 在后台挑新词，你回忆并评分，本机定下次日期；学够后本机统计错处，AI 找原因并记进学习记忆，各 Agent 之后先读它](docs/images/agents.svg)

| Agent | 做什么 | 什么时候运行 |
| --- | --- | --- |
| 学习助手 | 听你说话，动手改目标、计划、词、文章和主题；每天给课定一个主题并说明理由 | 你跟它说话时；每天第一次打开 App 时 |
| 练习材料 | 提候选词，写释义和例句；给你自己的文章挑合适的义项 | 你点“选词”时；每天第一次打开时，若备好的新词不够两天用，自动运行一次 |
| 背词规划 | 从备选里挑今天的新词 | 开始背词后在后台运行，不用等 |
| 阅读创作 | 用今天和最近学的词写文章和理解题，没过自查就重写一次 | 你背词时在后台写今天那篇；你点“写一篇”时 |
| 翻译 | 把整句译成中文 | 你双击句子时 |
| 词汇提示 | 讲这个词在句子里的意思和用法 | 你点“AI 语境讲解”时 |
| 阅读讲解 | 拆解长难句：主干、每一块在说什么、连起来什么意思 | 双击句子后，你点“看不懂？拆开讲”时 |
| 对话陪练 | 先开口，陪你演一个场景，引你用上今天的词，指出说错的 | 课里的“聊几句”，或“更多练习 → 情景对话” |
| 学习分析 | 复盘：解释你为什么总错，并选练法 | 学够 30 个新词、读完 2 篇文章后自动运行；不读文章的，隔天复习满 150 次后运行 |
| 回答反馈 | 改你造的句子和写的段落 | 造句、写作、复述、重说时 |
| 句子简化 | 把一段英文说得更简单 | 复述页里点“说得更简单”时 |

### 学习记忆

做法和 Claude Code 的记忆系统类似：一条笔记只记一个弱点，所有 Agent 干活前先读一份短目录，笔记过时了就改掉或收起。

1. **本机找证据**：数出哪些词隔天总忘、写成了哪个别的词、拼写常错在哪、哪类词明显更难、听写对不对。
2. **AI 解释并选练法**：它只能说有证据的弱点，练法从固定的几种里选，比如易混词放在一起对比、多给一条专门的提示、写进新文章。你写的英文句子里反复出现的语法问题，要引用两处原句才算数。
3. **影响后面的学习**：弱词排在一轮最前面，词卡上多出对比和提示；挑新词、写词条、写文章、讲解和对话也会照顾到这些弱点。
4. **下次再核对**：本机用新记录比较。好转了就收起来，没好转就换一种练法。说得不对的，你可以直接删掉。

不靠加练：模拟里，对易忘词多练几遍，学会的词几乎没有变多，所以改的是练法。

细节见 [LEARNING_AGENTS](docs/LEARNING_AGENTS.md)。

## 使用教程

1. **安装**：需要 Android 7 以上。仓库不含安装包，先按[开发](#开发)里的三条命令打包，再把 `dist/` 里的 APK 传到手机安装。
2. **开始**：第一次打开，说明目标、程度和每天多久。程度说不准就测一下，两分钟，会的词以后不再问。
3. **每天上课**：首页点“开始”，做完一步点“下一步”。背词时看中文想英文，看答案，再点“忘了 / 模糊 / 记得 / 很熟”。没学过点“不认识”，早就会点“早就会”，按错了能撤销。
4. **跟它说**：点首页的“跟 Lexis 说点什么”，说你的情况、问英语问题，或者贴一段英文让它翻译、修改。
5. **加词**：词包会按目标自动接上。想自己来，到“词库 → 添加新词”：让 AI 选词、换一个词包、从自己的文章里挑，或按模板导入 JSON 词书。
6. **读和查**：文章里有下划线的是你在背的词，可以让它读给你听。点一下单词看中文释义 [[10]](#ref-10)，双击句子看翻译。单词都认识、连起来却不懂的长句，点“看不懂？拆开讲”（翻译和拆解需要 AI）。
7. **看它眼中的你**：“设置 → 它眼中的我”里是它记住的目标、喜好和弱点，不对就改。学够后，首页会出现“学习复盘”。
8. **提醒和备份**：“设置”里可以定每天的提醒时间，当天学过就不响。记得到“数据备份”定期导出：卸载会删掉全部记录，也没有云同步。

**连接 AI**：到“设置 → AI 设置”，选服务商，粘贴密钥，点“自动找模型名”，再点“连接”，会当场告诉你连没连上。同一页能看到用了多少次、多少 token，填上单价就能估算花了多少钱。DeepSeek、OpenAI、Anthropic、Gemini 不用填地址；其他兼容服务和 Ollama 选“其他”，地址写法见 [MODEL_ROUTING](docs/MODEL_ROUTING.md)。

连接后，学习计划、它记住的事和词库里的单词，以及你查的句子、交给 AI 的回答、对话、文章和照片，会发给你填的服务。对着手机说话时，识别由系统自带的语音服务完成，声音可能经过它。复盘时还会发送总出错的词、你写错的答案和最近写的英文句子。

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
npm.cmd run test:features --prefix web # 先构建，再从界面逐项执行每个功能
```

安卓测试会改动 App 数据，只能在专用模拟器上运行，命令见 [android/README](android/README.md)。代码结构见 [ARCHITECTURE](docs/ARCHITECTURE.md)，完成情况见 [FEATURE_ACCEPTANCE](docs/FEATURE_ACCEPTANCE.md)，后续计划见 [ROADMAP](docs/ROADMAP.md)。

## 已知限制

- 只在 Android 16 模拟器上测过，没有上过实体手机；AI 功能只用模拟服务测过，真实模型的质量、拍照识字和语音识别都没有实测。
- 自带词包和短文由 AI 编写，词义对照过词典，例句没有人工核对。摸底只是粗略估计，不是考试成绩。
- 复盘说的原因是 AI 的推测。错得少了，也不能证明是换了练法的功劳；这套做法还没有用真实学习数据验证。
- AI 写的例句和搭配没有人工核对；长难句拆解只核对原文有没有漏，语法分析可能出错；词典释义来自开源的 [ECDICT](https://github.com/skywind3000/ECDICT)（[MIT 许可](web/public/ECDICT-LICENSE.txt)），也没有逐条审核。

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
