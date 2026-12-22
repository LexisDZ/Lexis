# Lexis 宣传视频

> 2026-12-22：App 升到 0.7.0，首页改成了“今天的课”，并加了能对话的 Agent、词包和语音对话。片中的界面仍是 0.6.0，重做时要重新录屏。

成片（在 `dist/`，不进仓库）：`Lexis-promo-4k.mp4`、`Lexis-promo-1080p.mp4`，2 分 48 秒，30 帧，无旁白，大字加原创配乐和音效，静音也能看懂。另有适合手机转发的 `Lexis-promo-720p.mp4` 和封面 `Lexis-promo-cover.png`。画面由 Blender 光线追踪渲染，4K 是重新渲染的，不是放大。源码在 [promo/](../promo)。第一版（黑底蓝光）的成片和源码在 `dist/promo-v1/`。

- **给谁看**：想背单词、手里有大模型 API 的安卓用户，以及对 AI Agent 感兴趣的开发者。
- **看完记住三件事**：Lexis 的 Agent 会从你的对错里自己学习、自己进化，**并且马上改变你后面学什么**；看不懂的长句，双击就能拆开讲；每条规则先查论文、再跑模拟。

## 创意：一个词，八个字母，八场戏

**先总览，再细讲。** 开头 11 秒把话说完：单词书的第一个词 abandon 被一颗薄荷绿小球砸飞，一百一十一颗一样的小球拼成 AI AGENT，然后各自长成不同的样子。这颗小球就是 **Agent**。

接下来的主角是一个单词 **evaluate**。它每天掉一个字母，第 8 天全没了。小球跳进来，钻进洞里，把字母一个一个找回来；每个字母都变成那项功能的道具：

> e 会滚　v 是漏斗　a 是冠词 article，也是文章 article　l 是一把刀　u 会掉头，也是磁铁　a 换字体换材质　t 是天平　e 滚回家

结尾八个字母到齐，活板门全部打开，它没有掉下去。最后字母让位给 Lexis，小球正好落在 i 上，成为那个点。

## 分镜

配乐每分钟 120 拍，一拍 15 帧，每场的长度都是整拍。★ 是重点，✋ 是上手操作：每个比喻后面，紧跟着看它怎么用。

| 时间 | 字母 | 屏幕上的大字 | 画面 | 功能标签 |
| --- | --- | --- | --- | --- |
| 0:00 ★ | 总览 | 别再从它背起。→ Lexis，会学你的 **AI AGENT** → 选词、写文章、拆长句、复盘 → 跟着你的错，自己进化。→ 每个人的，都不一样。→ 先从一个总忘的词说起。 | 一页单词书，第一个词是 abandon；小球从天而降把它砸飞；上百颗小球落成 AI AGENT，再逐个长成不同的形状和材质，镜头贴地掠过；钻进其中一颗红球 | |
| 0:11 | 开场 | 第 1 天，背会了。→ 第 8 天，没了。→ 交给 Agent。 | 八块活板门接连打开，字母往下掉，越掉越快；小球跳进来，镜头跟着它坠进洞底的蓝色 | |
| 0:18.5 | e 会滚 | 忘了的词，先让它滚。→ 隔十张卡，它自己滚回来。 | e 滚走，十张真实卡片像多米诺一样倒下，数到 10，e 被弹回来，这次写对了 | 错词重问｜没想起来的词，隔 10 张卡自动再问 |
| 0:27 ✋ | 操作：背词 | 点开始 → 先自己想一想 → 写下来 → 再看答案 → 记得怎么样？→ 9 天后再问你 | 手机转着升起，手指依次点“开始背词”、输入 evaluate、“看答案”、“记得”，界面跟着真实变化 | 真实界面｜首页 → 开始背词 |
| 0:34 | v 是漏斗 | AI 倒进来一堆词。→ 手机只放行合适的。 | 手指点“选词”，150 块词砖落进 v 字漏斗；太常见、太像 evaluate、词典里没有的被弹飞，三个词通过 | AI 选新词｜AI 提一批，手机按词典和易混词筛一遍 |
| 0:41.5 ✋ | 操作：添加新词 | 添加新词 → 想学什么就写什么 → 点选词 → AI 来选，手机来筛 → 直接开始背 | 主题写“机器学习论文”，小球在“正在选词…”上弹跳，六个新词从手机里蹦出来码成一摞 | 真实界面｜词库 → 添加新词 |
| 0:48.5 ★ | 词的列车 | 先背哪个？后背哪个？→ 快忘的，排最前面。→ 新词，**大模型来排**。→ 背什么，什么顺序，只为你规划。→ 哪天再见，按记忆规律算。 | 七节车厢乱序落下，小球当调度员一节节重排，每节头上弹出理由：快忘了、昨天错了、贴合你的目标、更常用、学过 valid、专补你的弱点；太像 evaluate 的先放一边。列车开往明天、4 天后、9 天后、21 天后，站距越来越远 | 科学规划｜大模型排新词，记忆规律排复习；间隔复习｜记得越牢，隔得越久 |
| 1:00 ✋ | 操作：看理由 | 背到一个新词 → 为什么先背它？→ 大模型写明理由 → 不满意？让它重选 | 答完 gradient，点开“更多”，“为什么现在背它”和“今天的新词谁选的”放大弹出屏幕 | 真实界面｜答完一个词 → 更多 |
| 1:06 ✋ | 操作：填 API | 打开 AI 设置 → 选一家大模型 → 填上模型名 → 填你的 API 密钥 → 点连接 → 它就开工 | 输入模型名和密钥，绿灯亮起；DeepSeek、OpenAI、Claude、Gemini、其他兼容接口落下来摞成一摞 | 真实界面｜设置 → AI 设置 |
| 1:13.5 | a 是文章 | a 是冠词，article。article，也是文章。→ 你在背的词，长进故事里。→ 点一下，就懂。 | 整篇文章立成一座字母城市，在背的三个词拔地而起；点一下，真实的释义卡弹出 | AI 写文章｜用你正在背的词写，点哪个词都有释义 |
| 1:22 ✋ | 操作：读文章 | 想读什么？→ 写个主题 → AI 现写一篇 → 用的是你在背的词 → 不懂？点一下 | 写“河边的小镇”，文章当场出来，点 mitigate，释义卡弹出屏幕 | 真实界面｜阅读 → 用我在背的词写一篇 |
| 1:29.5 ★ | l 是刀 | 每个词都认识。→ 拧在一起，就不认识了。→ 拆开，就清楚了。→ 读到难句，双击，它就拆。 | 长句拧成一个结，拉直，小球踩着 l 切五刀，主干亮黄，逐块对上中文；手机上完整演示双击和“拆开讲” | 长难句拆解｜双击句子，再点“拆开讲” |
| 1:43 ★ | u 会掉头 | 学够了，Agent 自己掉头复盘。→ 写了 14 次，9 次写错。→ 它发现：你总分不清这两个。→ **自学习**　错在哪，写成笔记，记进自己的记忆。 | 前面几场的画面沿着 u 倒放；u 翻过来变成磁铁，把 9 块写错的钢牌吸走；小球把笔记整张吞下，自己长大一圈 | 自动复盘｜背够 30 个词、读完 2 篇文章，Agent 自己开始；学习记忆｜每条笔记都有依据，不对就删 |
| 1:55 ✋ | 操作：看复盘 | 点开复盘 → 弱点它列好了 → 依据看得见 → 练法也写明 → 不对？删掉 | 从首页点进学习复盘，展开“分不清 evaluate 和 evacuate”，滑到依据、练法和删除 | 真实界面｜首页 → 学习复盘 |
| 2:01 ★ | a 会变样 | 没用？Agent 自己换。→ **自进化**　每个人的，都不一样。 | 漆、陶、金，换到第三种才好转；镜头拉开，一整面墙的 a，材质字体各不相同；墙从中间裂开 | 自己换练法｜没好转的练法，下次复盘自动换掉 |
| 2:08 ★ | 两条路 | 今天错在哪 → 明天就怎么练 → 新词，跟着换 → 文章，跟着换 → 同一个 App，两条路 | 左蓝是你，右黄是朋友，一颗小球分成两颗，各带一路。你总把 evaluate 写成 evacuate，朋友总想不起 -tion 结尾的词；第二天同一种卡片，“给你的提示”各不相同（真实界面）；三个新词里有一个专补弱点；文章里写进各自的弱点词。最后俯瞰，走过的四排重新弹起来 | 学到的，马上用上｜每个 Agent 动手前，都先读你的弱点；选词、写文章、讲解、对话，都跟着变 |
| 2:20 ★ | t 是天平 | 有据可查。→ 每条规则，底下都垫着论文。→ 加练？模拟 120 天，差不到 1%。不做。→ 隔远一点，记得更多。采用。→ 先查证，再动手。 | 十本布面书按文献烫金书名摞起来，黄铜 t 站在上面当天平；没用的想法被弹走，49% 对 64% 压下去 | 有据可查｜先查论文，再跑模拟，没用的不做 |
| 2:32 | e 回家 | 第 8 天，它还在。→ 评分，你来点。日期，手机来算。没有网，也能背。→ **Lexis**　自学习、自进化的背单词 Agent | e 滚回最后一格，门全开，字母原地跳了一下；字母让位给 Lexis，小球成为 i 的点，手机升起 | 你说了算｜AI 不碰评分，也不碰复习日期 |
| 2:43 | 片尾 | 参考文献 | 小球逐条跳过 10 篇文献，两行说明 | |

右下角的小字 evaluate 是进度条：找回一个，亮一个。

## 制作约定

- **小球就是 Agent**。凡是 AI 做的事，画面里都由它动手：选词、写文章、切句子、复盘、换练法。
- **“两条路”按代码的真实影响来演**：弱点笔记会让卡片多出“给你的提示”和易混词对比，让新词里约三分之一去补弱点，让文章优先写进弱点词，见 [LEARNING_AGENTS](LEARNING_AGENTS.md)。没有的影响不演，例如多背几遍、改评分、改日期。
- **“词的列车”也按真实分工来演**：复习由手机按“快忘的先来”排，日期按记忆规律算；新词由大模型从备选里挑并排先后，它看目标和主题、常用程度、词根是否学过、记录在案的弱点，还要错开易混词，并给每个词写理由。车厢上的理由和这些规则一一对应，见 `web/src/lib/agent-learning-contracts.ts` 的 `LEARNING_POLICY`。“科学规划”指规则参考了记忆研究；没有数据证明大模型排得比固定规则更有效，所以片中不这样说。
- **操作镜头是录屏，不是动画**：`promo/record.mjs` 真的在 App 里点按、输入，逐帧推进界面自己的动画并截图；手指的位置和时刻来自录制日志。六个新词是本机筛选程序从 AI 的 20 个候选里真实筛出来的。
- App 界面都从真实软件里截取（`promo/capture.mjs`），不手画。学习记录、文章和 AI 回答是演示内容，片尾说明。
- 手机是苹果风格的外形，但不放任何商标；App 目前只有安卓版，结尾大字和片尾都写明。
- “自学习、自进化”指看得见的这几步：自己复盘、记下弱点、改后面的练习、再检查、没好转就换练法。变的是给每个人的记忆和练法，不是大模型被重新训练。
- 不说“记得更牢”“效率提高几倍”“越用越聪明”“科学证明有效”。研究支持的是做法的方向，复盘和拆句的效果还没有真人数据。
- 数字都能查到：49% 和 64% 是文献 [6] 里平均隔 5 题和 10 题、一周后的成绩；“差不到 1%”来自 `web/scripts/simulate-learning.mjs` 的加练模拟，见 [METHODOLOGY](METHODOLOGY.md)。
- 配乐和音效由 `promo/score.py` 从零合成，没有使用任何采样，不涉及版权。八个字母就是旋律的八个音：掉一个字母，少一个音，结尾才听到完整的一句。字体是 Noto Sans SC、Noto Serif SC（OFL 许可）和 HarmonyOS Sans；字母墙另用了几种 Windows 自带字体。

## 重新生成

需要：先构建 `web/build`；Edge；Python 带 numpy、Pillow、fontTools；Blender 5 和支持 OptiX 的显卡。`$w` 是任意临时目录。RTX 5060 上，1080P 约 1.5 小时、占 25 GB；4K 约 5 小时，再占 20 GB。

```powershell
node promo/capture.mjs $w/cap light                 # 静态界面
node promo/record.mjs $w/rec light                  # 操作录屏，约 1 分钟
python promo/world/prepare.py $w                    # 字体和卡片
python promo/phone_textures.py $w/cap $w/tex        # 装进手机屏幕
python promo/phone_textures.py $w/rec $w/tex/reel reel
Copy-Item $w/rec/*.json $w/tex/reel/                # 手指点在哪里、什么时候
foreach ($s in 'intro','open','roll','use_words','funnel','use_pick','plan','use_why','use_api','city','use_read','knot','magnet','use_review','forms','fork','scale','home') { blender -b --factory-startup -P promo/world/run.py -- $s $w $w/final/$s }
python promo/world/finish.py $w/final $w/film       # 接缝、功能标签、进度条
python promo/score.py $w/score.wav                  # 配乐，约 25 秒
blender -b --factory-startup -P promo/encode.py -- $w/film $w/score.wav dist/Lexis-promo-1080p.mp4
blender -b --factory-startup -P promo/encode.py -- $w/film $w/score.wav dist/Lexis-promo-720p.mp4 small
```

- 4K：每场加上 `0 <最后一帧> 1 200 10` 渲到另一个目录（分辨率 200%；写实的 `magnet`、`forms`、`scale` 采样用 20），再照样合成、编码，标签会自动按 4K 画。
- `magnet` 要放在 `roll`、`funnel`、`city`、`knot` 之后，它倒放的是 `$w/final` 里那几场的画面。
- 已经存在的帧会跳过，改了某一场先删掉那几帧。先出草稿：`run.py` 后面依次可加 起始帧、结束帧、间隔、分辨率百分比、采样数，例如 `-- knot $w $w/draft 0 404 24 50 20`。
- 每场的动作都是帧号的函数 `pose(f)`，改时间只改数字；`score.py` 里的音效按同样的帧号写，改了要同步。四段操作共用 `using.py`，步骤文字和镜头写在各自的 `use_*.py`。

## 发布前要补齐

- [ ] 项目地址：仓库还没有公开地址，所以结尾没有放。有了以后加到 `promo/world/home.py` 的 `tag`。
- [ ] 许可证：仓库还没有 LICENSE 文件，所以片中没有说“开源”。
- [ ] 安装包：README 要求自己打包，最好在发布页放一个 APK。
- [ ] 实体手机：目前只在模拟器上测过。

## 参考文献

编号和片尾、[README](../README.md) 一致。“读到”指开发时实际读到的部分，“逐篇核对”指每篇的作者、年份、期刊、DOI 和引用的结论都对过原文页面。

| 编号 | 支持的做法 | 镜头 | 读到 | 文献 |
| --- | --- | --- | --- | --- |
| [1] | 先想，再看答案 | 书脊、片尾 | 摘要 | Karpicke, J. D., & Roediger, H. L. (2008). The critical importance of retrieval for learning. *Science, 319*(5865), 966–968. [doi:10.1126/science.1152408](https://doi.org/10.1126/science.1152408) |
| [2] | 自己写出来，不做选择题 | 书脊、片尾 | 摘要 | Rowland, C. A. (2014). The effect of testing versus restudy on retention: A meta-analytic review of the testing effect. *Psychological Bulletin, 140*(6), 1432–1463. [doi:10.1037/a0037559](https://doi.org/10.1037/a0037559) |
| [3] | 记得越牢，隔得越久 | 书脊、片尾 | 摘要 | Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. *Psychological Bulletin, 132*(3), 354–380. [doi:10.1037/0033-2909.132.3.354](https://doi.org/10.1037/0033-2909.132.3.354) |
| [4] | 隔开复习对学外语有效 | 书脊、片尾 | 摘要 | Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. *Language Learning, 72*(1), 269–319. [doi:10.1111/lang.12479](https://doi.org/10.1111/lang.12479) |
| [5] | 答错后立刻看正确答案 | 书脊、片尾 | 摘要 | Pashler, H., Cepeda, N. J., Wixted, J. T., & Rohrer, D. (2005). When does feedback facilitate learning of words? *Journal of Experimental Psychology: Learning, Memory, and Cognition, 31*(1), 3–8. [doi:10.1037/0278-7393.31.1.3](https://doi.org/10.1037/0278-7393.31.1.3) |
| [6] | 忘了的词隔 10 张再问 | e 错词重问、t 天平 | 全文 | Karpicke, J. D., & Bauernschmidt, A. (2011). Spaced retrieval: Absolute spacing enhances learning regardless of relative spacing. *Journal of Experimental Psychology: Learning, Memory, and Cognition, 37*(5), 1250–1257. [doi:10.1037/a0023436](https://doi.org/10.1037/a0023436) |
| [7] | 近义词分开学 | 书脊、片尾 | 摘要 | Nakata, T., & Suzuki, Y. (2019). Effects of massing and spacing on the learning of semantically related and unrelated words. *Studies in Second Language Acquisition, 41*(2), 287–311. [doi:10.1017/S0272263118000219](https://doi.org/10.1017/S0272263118000219) |
| [8] | 一轮练完，不切成小份 | 书脊、片尾 | 摘要 | Kornell, N. (2009). Optimising learning using flashcards: Spacing is more effective than cramming. *Applied Cognitive Psychology, 23*(9), 1297–1317. [doi:10.1002/acp.1537](https://doi.org/10.1002/acp.1537) |
| [9] | 造句可选，时间花在回忆上 | 书脊、片尾 | 摘要 | Folse, K. S. (2006). The effect of type of written exercise on L2 vocabulary retention. *TESOL Quarterly, 40*(2), 273–293. [doi:10.2307/40264523](https://doi.org/10.2307/40264523) |
| [10] | 点一下单词就给中文释义 | 书脊、片尾 | 摘要 | Yanagisawa, A., Webb, S., & Uchihara, T. (2020). How do different forms of glossing contribute to L2 vocabulary learning from reading? *Studies in Second Language Acquisition, 42*(2), 411–438. [doi:10.1017/S0272263119000688](https://doi.org/10.1017/S0272263119000688) |

**没有研究直接支持的部分**：长难句拆解、学习复盘和自进化是工程设计，效果还没有数据；间隔天数、“10 张卡”、每天最多问 3 次等具体数字是本项目定的；文献的受试者多是大学生，没有一项测试过这个 App。

开发时还查过结论相反的研究，也记了下来，例如造句比填空更好还是更差、新词该先猜还是先看。逐条说明见 [METHODOLOGY](METHODOLOGY.md)。
