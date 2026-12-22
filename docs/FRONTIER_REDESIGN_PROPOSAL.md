# Lexis 前沿英语学习系统评审与重构提案

> 状态：目标架构提案，不代表当前代码已经全部实现。
> 评审日期：2026-10-07
> 当前实现请以 `docs/ARCHITECTURE.md` 为准；本文件描述下一阶段要实现的目标。

## 0.5.0 Agent 闭环更新

新增 AI 词书生成入库、实际背词队列 Agent 编排、AI 阅读文章/理解题/迁移任务、阅读词句上下文解释底部面板。旧8Agent配置自动升级为10Agent。用户已确认当前同步采用离线备份与手动合并；云端同步为未来可选项。最新实现详见 LEARNING_AGENTS、FEATURE_ACCEPTANCE，仍未证明真实学习效果或完成全部长期研究要求。

## 0.4.0 实施更新

手机重排与深色模式、来源/版本候选词书、个人记忆、提示与耗时、学习计划、多技能产出/录音、到期 1/7/30 日复测、自选阅读、错题重做、事件表、损坏恢复/手动合并、结构化 AI 反馈、研究导出同意、提醒与浏览器缓存已加入。逐项完成状态与限制见 [FEATURE_ACCEPTANCE](FEATURE_ACCEPTANCE.md)。本提案仍非全部完成；真实实验、人工内容/量表校准、完整能力图和云端自动同步等缺口继续保留。

## 实施进展（2026-10-09）

最新 0.3.0-model-routing 增加可选联网模型层：最多 10 个模型、八类任务 Agent、五种 API 格式，每个 Agent 独立选模型，专用/轻量模型失败自动回退主模型。Android 直接原生请求服务，Keystore 加密配置；本地学习仍不依赖电脑和网络。不包含内置模型。协议错误、超时和异常响应可回退，尚不能自动验证所有语义错误；具体见 [MODEL_ROUTING](MODEL_ROUTING.md)。

手机独立离线版本 0.2.0-offline 已实现并打包：React 页面调用本地学习运行时，IndexedDB 同事务保存 Attempt 与目标进度，系统文件选择器完成备份和恢复，手机学习不再依赖电脑/FastAPI。词形、意义和搭配目标分别调度，揭示答案后冻结回忆，新句重建不计入检索正确次数，阅读复述保留所选原文且不自动判分。

离线运行时 12 项测试、真实 Edge 页面测试和 Android 16 模拟器断网、重启、原生备份测试已通过。当前 APK 使用 debug 签名，内置 12 个未核实来源的演示词和 1 篇文章。

提案仍未全部完成：本地仓库是 schema 1 的单记录 IndexedDB 事务对象，不是完整事件数据库；调度当时是 evidence-v1 启发式（现为 evidence-v3），不是 upstream FSRS。内容来源审核、延迟复测活动、开放产出 rubric、听力口语、真实学习实验和多设备同步仍待实现。手机与保留后端的数据独立，未自动迁移。

下文“当前”问题描述保留 2026-10-07 评审时的基线，部分已在后续实现中解决；最新事实与剩余工作请以 [ARCHITECTURE](ARCHITECTURE.md)、[ROADMAP](ROADMAP.md) 和 [VERIFICATION](VERIFICATION.md) 为准。研究依据与目标设计继续保留供后续实现使用。

## 1. 总体判断

当前 Lexis 已经具备一个可运行的 MVP：FastAPI 后端、Next.js 前端、词汇队列、间隔复习、交互阅读、错题本和 AI Provider。但当前产品仍然围绕“词卡 + 自评评分 + AI 解释”组织，记录了很多行为，却没有充分记录语言能力是否发生了变化。

下一阶段不应继续堆叠更多 Agent、更多词卡字段或更多解释，而应把学习单元改为：

    能力目标 × 语言材料 × 练习任务 × 可验证证据

目标产品是一个以证据为中心的自适应语言练习系统：

1. 先诊断学习者当前能做什么，再决定今天练什么。
2. 一个单词可以对应多个能力目标，而不是只有一个总进度。
3. 每次练习都记录答案质量、提示依赖、反应时间、置信度和延迟复测结果。
4. 调度器只读取结构化证据；LLM 不决定掌握、分数、due date 或数据迁移。
5. 用 1/7/30 日延迟保持和新语境迁移衡量效果，而不是用复习次数或翻卡次数衡量。

## 2. 必须修正的当前设计

### P0：学习模型

- 一个词对应一个进度无法区分词义识别、形式召回、拼写、搭配、听辨和产出。
- `WordCard.ielts_band` 不能作为单词固有难度。IELTS band 是表现评分构念，不是词的自然属性。
- `again/hard/good/easy` 是主观负荷和信心报告，不能单独作为掌握证据。
- 当前应加入主动回忆文本、任务类型、提示次数、置信度和答案质量。
- direct-study 展示答案不应被记录为 retrieval success。

### P0：内容质量

- AI 不能作为词义、频率、CEFR、搭配、词源和考试相关性的事实源。
- 词条事实应来自可追溯词库或语料；AI 只能生成候选例句、变式和反馈。
- 每条生成内容应记录来源、质量状态、生成模型、提示版本和审核状态。
- 低置信度内容只能进入候选区，不能自动进入学习队列。

### P1：软件架构

- 前端和后端各自维护学习进度与 FSRS-style 调度，长期会形成两套真相。
- 当前 API 与 UI 都集中在较大的模块中，后续应拆成 Session、Activity、Scoring、Evidence、Scheduler 和 Tutor Adapter。
- 单个 JSON 状态适合 MVP，不适合未来的尝试记录、媒体、评分版本和多技能调度；目标是 IndexedDB/SQLite 事件化存储。
- 后端应明确定位：要么是可选内容/Provider/实验服务，要么正式实现带身份、同步、冲突解决的事件同步；不要维持模糊的双写同步愿景。

### P1：AI 与 Agent

当前 Agent Team 更像角色说明，不是可验证的教学编排。建议移除“多 Agent 决定学习”的幻想，保留四类受约束工具：

1. Content compiler：生成候选例句、变式和活动材料。
2. Feedback interpreter：依据活动契约解释答案差异。
3. Conversation tutor：围绕明确目标进行互动。
4. Research analyst：分析匿名化学习实验，不参与单次评分。

学习顺序、掌握状态、复习时间和数据迁移必须由确定性代码负责。

## 3. 目标学习循环

每次 session 围绕一个小目标完成：

1. Retrieval probe：先回忆，不先展示答案。
2. Minimal feedback：只给足以修正的反馈。
3. Reconstruction：立即重新生成正确表达。
4. Variation：更换句子、主题、角色或时间。
5. Production：完成受限产出或自由产出。
6. Delayed check：在 session 结束、次日和更晚时间复测。
7. Reflection：记录信心和负荷，但与客观正确性分开。

当前“翻卡 → 评分 → 可选 coaching”应迁移为“回忆 → 反馈 → 重建 → 变式 → 产出 → 延迟复测”。

## 4. 核心领域模型

建议新增以下对象：

- `LearnerProfile`：目标、语言背景、兴趣、时间和隐私模式。
- `LexicalItem`：lemma、义项、词形、发音、搭配、语域和来源。
- `SkillTarget`：一个材料对应的具体能力目标，例如 meaning retrieval、form retrieval、collocational use、listening discrimination 或 productive use。
- `Activity`：任务提示、上下文、答案契约、来源和版本。
- `Attempt`：原始回答、标准化回答、正确性、提示、反应时间、置信度和评分版本。
- `Evidence`：多个 attempt 的汇总、延迟复测和迁移观察。
- `ScheduleState`：以 skill target 为单位的稳定性、难度、due date 和 scheduler version。
- `LearningEvent`：追加式事件，包含 schema version、设备、时间和恢复版本。

一个词可以有多个 SkillTarget；一个活动也可以覆盖多个目标，但评分必须说明它提供了哪一种证据。

## 5. 推荐软件分层

    UI / Session Player
            |
    Session Planner
            |
    Activity Engine —— 确定性模板与答案校验
            |
    Scoring Engine —— exact / semantic / rubric / human-confirmed
            |
    Scheduler —— 按技能目标安排延迟复测
            |
    Evidence Store —— attempts、events、provenance、审计记录
            |
    Content Catalog —— 可追溯、可审核的词汇和阅读材料
            |
    Tutor Adapters —— 本地模型或远程 Provider

核心边界：

- Session Planner 选择任务，不让 LLM 自由决定学习顺序。
- Activity Engine 先使用确定性模板，LLM 只生成候选变式。
- 拼写、选择和填空优先确定性评分；开放产出使用可解释 rubric。
- Scheduler 不读取模型自由文本作为分数。
- Tutor Adapter 必须返回结构化 JSON、证据引用、置信度和不确定性。
- Evidence Store 保留原始输入和评分版本，允许重算，不能覆盖历史事实。

## 6. 词汇、阅读和产出设计

### 词汇

任务顺序建议为：

1. 语境理解和极短释义。
2. 意义到形式的主动召回。
3. 句子填空或改写。
4. 跨主题、跨作者和跨语境变式。
5. 使用目标词完成真实意图表达。
6. 延迟无提示复测。

多项选择可用于低负荷诊断和听辨，但不能作为主要掌握证据。

### 阅读

区分流畅阅读、精读和迁移阅读。难度应综合词汇覆盖率、句长、从句密度、连接词、主题熟悉度和目标结构密度。`i+1` 是设计方向，不是未经测量的固定阈值。

点击解释后必须有后续任务：遮住解释重做、简单英语复述、从文章证据回答问题，或将表达迁移到个人主题。中文翻译是脚手架，不是最终结果。

### 写作、口语和互动

逐步加入受限写作、改写、复述、听辨、口语重录和互动任务。口语优先评价可懂度、流利度、任务完成和修正后提升，不把接近母语口音作为默认目标。

## 7. 质量、隐私和安全

生成内容进入学习流前应通过：

- schema 和长度校验；
- 词义、词性、搭配和例句一致性检查；
- 权威词库或语料 provenance 检查；
- 难度和目标技能检查；
- 重复度、语义漂移和不自然表达检查；
- 低置信度隔离。

建议提供三种 Provider 模式：

- Local-only：本地模型或不使用模型。
- Bring-your-provider：用户自带 Provider，明确提示发送内容和目的地。
- Relay/research：后端代理，支持额度、审计、删除和组织策略。

API key 不应与全部学习数据一起备份；Web 和 Android 都应明确密钥风险，Android 后续使用系统安全存储。

## 8. 评估指标

必须新增：

- 1/7/30 日无提示召回正确率；
- 拼写、词形和搭配准确率；
- 新句子、新主题、新角色下的迁移任务完成度；
- 未标注文本的阅读理解、摘要和复述；
- 写作目标结构正确使用和任务完成；
- 口语可懂度、流利度、互动成功和修正后提升；
- 时间、提示、挫败和放弃率；
- AI 事实错误率与错误归因率。

不应把复习次数、打卡天数、翻卡次数、即时选择题正确率或 AI 自评总分当成掌握证明。

建议先进行单人交叉实验，再扩大规模：比较“先回忆再反馈”与“先解释再复习”、孤立词卡与多语境变式、固定队列与 evidence-based session planner，并为主要指标预先设定停止规则。

## 9. 实施顺序

### P0：建立新契约

- 新增 SkillTarget、Attempt、Evidence、ContentProvenance schema。
- 将 `ielts_band` 标记为 legacy，不再用于排序和调度。
- 建立前后端 scheduler golden vectors 和 scheduler version。
- ReviewEvent 增加任务类型、主动回忆、提示、信心和评分质量。

### P1：回忆和证据闭环

- 词汇任务拆成意义召回、形式召回、搭配和句内使用。
- rating 仅作为信心/负荷信号；调度使用结构化 attempt 结果。
- 展示答案前要求一次主动尝试；保存 review 前后端证据。

### P2：内容供应链

- 用可追溯词库和语料替代“AI 生成即事实”。
- 拆分 `WordCard` 为 `LexicalItem` 与 `LearningMaterial`。
- 阅读材料记录来源、版权、难度特征和版本。

### P3：多技能 Session Player

- 首页改成目标与能力地图。
- 加入听辨、受限写作、改写、复述和互动任务。
- 每次 session 生成一个产出结果和延迟复测计划。

### P4：Evidence Graph 与个性化调度

- IndexedDB/SQLite 事件化存储。
- 每个技能目标独立调度。
- 用真实延迟结果校准调度器，不过早拟合个人参数。

### P5：实验与同步

- 建立匿名化、明确同意的学习效果数据集。
- 先验证保持和迁移，再引入自动个性化和复杂向量检索。
- 多设备同步必须以事件上传和冲突解决为正式产品能力。

## 10. 权威参考

- Karpicke & Roediger (2008), “The critical importance of retrieval for learning”, Science, DOI: 10.1126/science.1152408。
- Cepeda et al. (2006), “Distributed practice in verbal recall tasks”, Psychological Bulletin, DOI: 10.1037/0033-2909.132.3.354。
- Rowland (2014), “The effect of testing versus restudy on retention”, Psychological Bulletin, DOI: 10.1037/a0037559。
- Dunlosky et al. (2013), “Improving Students’ Learning With Effective Learning Techniques”, DOI: 10.1177/1529100612453266。
- Nation (2013), Learning Vocabulary in Another Language, 2nd edition, Cambridge University Press。
- Webb & Nation (2017), How Vocabulary Is Learned, Oxford University Press。
- Lyster & Saito (2010), “Oral feedback in classroom SLA: A meta-analysis”, DOI: 10.1017/S0272263109990520。
- Li (2010), “The effectiveness of corrective feedback in SLA: A meta-analysis”, DOI: 10.1111/j.1467-9922.2010.00561.x。
- Nakanishi (2015), “A meta-analysis of extensive reading research”, TESOL Quarterly, DOI: 10.1002/tesq.157。
- Council of Europe (2020), Common European Framework of Reference for Languages: Companion volume。
- IELTS, Writing and Speaking public band descriptors。
- UNESCO (2023), Guidance for Generative AI in Education and Research。

## 11. 验收标准

重构完成后必须满足：

- 学习状态可追溯到具体任务和评分规则；
- 一个词的不同能力不再共享无法解释的单一掌握数字；
- 生成内容有来源、质量状态和版本；
- LLM 失败不破坏学习记录和调度；
- 1/7/30 日延迟测量进入数据模型；
- 至少存在一个新语境迁移任务；
- 前后端不再有互相漂移的隐式学习真相；
- 每条“科学有效”的产品文案都能指向研究或 Lexis 自己的测量结果。

> 本提案是目标状态。每完成一个阶段，应同步更新 `docs/ARCHITECTURE.md`、`docs/METHODOLOGY.md`、`docs/ROADMAP.md`，并在文档中区分“已实现”“已测试”和“仍待验证”。
