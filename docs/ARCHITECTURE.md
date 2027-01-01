# Lexis 当前架构

版本 0.8.0。手机为本地状态的唯一运行时所有者，没有服务端。第一版的 FastAPI 服务已从仓库移除，需要时从标签 v0.7.0 取回。

新增实际 Agent 编排、词书生成、阅读生成与上下文底部解释，具体契约、数据流、失败处理见 [LEARNING_AGENTS](LEARNING_AGENTS.md)。复习的内容和顺序始终由本机决定；启用 AI 后，背词规划 Agent 在后台挑当天的新词，练习不等它。

## 分层

```text
手机 UI：三个标签（今天、阅读、词库）+ 右上角设置；其余都是带返回按钮的独立页面
  app/useLesson.ts → daily-lesson.ts（排课）；day-agent.ts（每天后台的事）；coach.ts（对话和工具）
  api.ts → local-runtime.ts → local-content.ts / local-scheduler.ts
  各屏幕 → learning-hub.ts → learning-extension.ts
  timing.ts（真实用时）、nudge.ts（先开口）、letter.ts（上周小结）、tidy.ts（清理旧的 AI 问答）、auto-backup.ts（每周备份）
  local-store.ts → IndexedDB，一条记录一份，旧的封成块（同事务）
  model-connection → model-router → 原生 ModelGateway / 浏览器 fetch
  LearningFiles：系统备份文件；往用户选的文件夹里每周存一份
  practice/audio.ts → voice.ts → public/voice/worker.js：自带的英文朗读，在 Web Worker 里生成（见 VOICE.md）
  LearningAudio：系统 TTS（念中文，英文读不了时顶上）、麦克风录音、系统语音识别
  LearningReminder：每天定时提醒，当天学过就不响
  SharedText：别的 App 分享或选中的文字
  companions.ts、components/companion：可选形象（配色、屏幕上的小人、人设），图片在 public/companions，协议另算
  icons.ts、icon-pictures.ts、SlotIcon：能换的图标位；用户自己的图优先，其次形象的小人，最后线条
  LauncherIcon：桌面图标，清单里一张图一个入口，离开应用时换
  AnswerWebView：答题时让键盘不给联想词
  SystemLook：状态栏和手势区跟随 App 主题；听着学时保持亮屏；把剩余分钟数交给桌面小组件
  LearningWidget：桌面小组件，过了零点自己改成“开始今天的课”
```

## 页面与模块

导航由 components/app/router.ts 管理，基于真实 history 栈，因此顶栏返回、浏览器后退与 Android 系统返回行为一致。Android 这一侧不是自动成立的：外壳没有 Capacitor App 插件，系统返回键默认直接结束 Activity，所以 MainActivity 注册了 OnBackPressedCallback，只问页面的 window.lexisHandleBack()（components/app/back.ts：后打开的先处理，依次是查词面板、引导里的上一问、路由后退）。返回 false 表示已经在“今天”，才退出 App；页面没加载好时才用 WebView 自己的历史。不用 WebView 的 goBack()，因为它会跳过没有用户手势的历史记录：引导结束后自动打开的背词页就被跳过，按一次没反应，再按直接退出（2026-12-22 修）。深度 0 恒为“今天”，标签根页恒在深度 1；刷新回到“今天”。只有三个标签根页显示底栏。LexisApp 只负责按路由选择屏幕，并持有需要跨屏保留的状态。useWordSession 持有词汇队列、回忆与对照两步及防重复提交，位于路由之上，退出练习后进度仍在。造句可跳过，跳过不写入任何 Attempt。useOverview 在每次路由变化时重算首页计数；dueMistakes（lib/today-tasks.ts）规定错题在复习日当天或之后重做一次才算完成，提前重做不清除。

屏幕位于 components/screens：Welcome（首次引导，是“今天”页在新用户时的样子，没有自己的路由）、TodayScreen（今天的课）、AgentScreen（和 Agent 对话）、AboutScreen（它眼中的我）、MaterialScreen（自己的文章）、PracticeScreen（更多练习）、ActivityScreen（活动类型来自路由）、ReadingScreen、ReaderScreen（内置/自选两种阅读器，保存路径不同）、LibraryScreen（词库、确认新词、添加新词三个路由）、MistakesScreen、SettingsScreens（设置、计划、记录、帮助）、ReviewScreen（学习复盘）、ListenScreen（听着学）、LetterScreen（上周小结）。列表行统一用 TodayScreen 里的 MenuRow。一次性教学提示用 app/hooks.ts 的 useTip，出现几次后不再显示。

外观见 app/globals.css 顶部说明：背景安静（浅色是柔光，深色是单一近黑色），正文卡片只做半透明，真正的玻璃只用在浮层（底栏、圆按钮、查词面板）。GlassLens 按底栏实际尺寸生成位移图，让边缘折射背后的内容；只在 Chromium（含 Android WebView）生效，其他浏览器用普通模糊。设置里的“减少透明效果”写入 data-glass=off，全部换成不透明底色。主题由 layout.tsx 的内联脚本在首帧前确定，之后由 ThemeControl 维护，并通知 SystemLook。

查词由 components/lookup/LookupLayer.tsx 的 LookupProvider 统一处理：它包住整个应用，在 document 上监听点击，用 caretPositionFromPoint/caretRangeFromPoint 找到点中的英文单词，再在最近的块级祖先里拼接文本节点求出所在句子（lib/lookup.ts 的 wordAt/sentenceAt，中文、换行和句末标点都是边界）。高亮用 CSS Custom Highlight API，不改动 React 管理的 DOM。屏幕默认无需接线；需要附加行为时用 useLookupScope（阅读器借此记录提示使用、提供“复述这句话”）。检验回忆的提示加 data-no-lookup 退出，属性值非空时作为提示语显示。词典是 lib/ecdict-lookup.json（58,226 词条 + 39,313 个变形映射，见 docs/ECDICT_LOOKUP.md），通过动态 import 作为独立代码块按需加载，启动 1.5 秒后预热；不使用 fetch。

AppIcon 提供 SVG 图标。ThemeControl 实现 light/dark/system 及持久化，OfflineWebControl 为浏览器显式启用静态缓存。词卡先显示回忆任务，其余收进一个“更多”，答案揭示后冻结输入，保留提示次数与耗时。previewReview（local-runtime.ts）只读地给出客观核对结果和四种评分各自的间隔，供评分按钮显示；写入仍只经 reviewWord。

PersonalReader 处理用户有权使用的正文和来源，提供收起原文、理解题和复述。MistakeNotebook/MistakeRetry 保存真实错题及重做。ModelSettingsPanel 默认只要选服务商、填模型名和密钥，连接时发一句 Hello 验证，多模型与任务分配在“更多”里；AiAssistantPanel 手动调用，反馈保存原输入、输出、模型 ID、提示版本与用户错误标记。

## 存储与迁移

数据库名称仍为 lexis-offline-v1，IndexedDB 版本 3（0.8.0 起）。以前所有记录是一条大记录，每次评分都整个读、校验、重写一遍，上限 20 MB，按天天用算大约一年写满。现在一条记录一份：

| 对象仓库 | 内容 |
| --- | --- |
| learning | 按键存的小块：core（计划、今天的课、笔记等，几 KB 的 JSON 文本）、batches、hooks、known、chat、recordings（录音清单）、revision |
| events | 词汇 Attempt 和专项 PracticeEvent，每条一行，带类型 |
| catalog / readings / tutor / mistakes / progress | 词条、文章、AI 问答、说错的、各词进度 |
| audio | 录音本身；事件里只留 `audio: 'stored'` 标记 |

- **顺序**：每行带一个序号 n。插在前后只写新的那行，只有真的重排才重新编号。
- **封块**：一张表里单独的行超过 1200 时，最旧的每 400 条封成一行 JSON。读两万条小记录要 0.85 秒，读块只要 0.05 秒；改到块里的记录时重写那一块。
- **内存里的状态是冻结的**。事务在浅拷贝上改（`draftOf`），提交时按引用比较，只校验和写入变了的记录。所以记录只能整条替换，不能原地改；原地改会当场报错。`readLocalState` 直接返回冻结的状态，不复制。
- **多页面**：每次写入换一个 revision；别的页面在事务开头比对，不一致就重新读。读取、修订检查和写入在同一事务里，两个页面不会基于同一份旧数据各写一次。
- **升级**：版本 1、2 的大记录在升级事务里拆开，原子完成。校验不过的原样留着，读取报错，可用备份恢复。
- **实测**（电脑上，1 年、2 万次回忆、19 MB）：点评分到下一张 0.1 秒（旧版 0.48 秒），打开 0.85 秒（旧版 2.7 秒），第一次升级 1.6 秒；3 年的数据点评分仍是 0.1 秒。手机没有量过。
- **清理**：录音保留最近 60 段（合计不超过 30 MB），练习记录不删；AI 的原始问答，规划类留 30 天，对话留 90 天，翻译和讲解按容量留。清掉的对话日子记在 `days`，连续天数不受影响。存储快满时在备份页提醒，写不进去时说明是空间不够。

状态的形状（`LocalState`）和备份格式没有变，扩展 extension.version=1：
- profile：目标、自评起点、兴趣、每日分钟、新词上限（researchConsent 字段保留以兼容旧备份，界面已不使用）。
- catalog：候选/已确认词条、来源、许可与版本。
- events：专项练习、阶段、目标、原回答、提示、时间、评分版本、可选录音（rubric 只存在于旧记录）。
- hooks：个人记忆联想。
- 可选字段，旧版本会忽略但保留。0.7.0 起：packs、known、placement、lesson、chat、profile.deadline、memory.facts、readings[].generation.check。0.8.0 起：deadline.from（定目标时已学的词数）、lesson 的 skipped / only_today / words / planned_at / named_for、step.count、chat[].did（带撤销数据的动作）、fact.until、speed（阅读速度）、days、readings[].translation / glossary、questions[].wrong、companion（形象、样子、改过的人设）、icons（用户自己的图标，单独一条记录，每张 144×144）。
- readings：标题、正文、来源、许可、版本。
- tutor：模型候选输出、输入、模型/提示版本与待核对标记。
- memory（可选）：notes 弱点笔记、reviews 每次复盘的数字与核对结果、read 每篇文章首次读完的时间。校验与合并在 lib/learner-memory.ts。

评分可以撤销（undoReview）：删掉这条 Attempt，进度恢复成评分前的样子，同一事务完成；只限该词最近一次。

expected_reviews 与 restoreEpoch 防止重复/过期词汇提交。导入先验证完整 snapshot，再同事务清空并重写全部表，因此旧数据损坏时也可用正常备份恢复。写事务使用 durability: strict，断电时不丢已经显示“已保存”的内容；没有做断电测试。明确确认删除同样清空全部表；模型配置独立清除。

备份上限 100 MiB；0.8.0 以前的版本只收 20 MiB 以内的文件。

## 内容与排序

自带词包、短文和摸底题的源文件在 web/content，由 web/scripts/build-word-packs.mjs 对照词典检查后生成 lib 下的 JSON：释义不在 ECDICT 义项里、例句或搭配没有原词、考试标签对不上、缺写作情景、文章缺译文或选择题都会报错。词条在 word-packs.json 里只存一份（4877 个），词包只列词名；四级、六级、雅思的词表在 exam-lists.txt，按词频排。常用 1000 词的短释义在 common.txt，从同一条词典义项里挑。词包词条带 generation 记录（作者、日期、词典版本），reviewed_by=agent，和 AI 选的词一样标明例句未经人工核对。词包一次放进 40 个词（PORTION），摸底时大概已会的排到最后；快用完时先补在用词包的后面部分，学完才按目标接下一包（word-packs.ts 的 ensureWords）。选了词包就不再补 12 个演示词。

12 个 legacy seed 保留为 unverified。ecdict-common.json 为固定上游 commit 的 1000 个候选词，许可证在 web/public/ECDICT-LICENSE.txt，来源与 CSV hash 见 ECDICT_SOURCE.md。加载不会自动成为学习词，看过释义后逐个或每页 10 个一起确认才激活。手动确认不等于语言专家审核。

每轮张数：由 lib/round.ts 按计划分钟数装入，每张卡的用时取本人最近 40 次同题型答题时间的中位数加 6 秒（不足 10 次时用产品估计：词形 20 秒、词义 15 秒、造句 45 秒；新词算两次），最少 4 张、最多 60 张。装入顺序：当天没想起来的词 → 到期的词形/词义 → 首次词义 → 新词 → 造句。词义题在词形仍想得起且稳定度不低于词义时，推迟到超出 4 倍间隔才问；造句只用剩余时间，每天最多 3 句，没排上的不计入到期数。标为早就会的词不出现在任何一轮，也不占新词名额。

出题位置：复习在前，新词在后，但新词后面留最多 10 张最不急的复习，保证新词没想起来时本轮还有位置重练。

排序：到期复习按“距上次天数 ÷ 原间隔”从大到小，相同时稳定度低的在前；同一个词每天只排一种题型，其余顺延；隔 10 天以上没学、到期的又超过一轮装得下的数量时，第一天只排六成时间、不加新词，并告诉你积了多少、几天补完；4 小时内的重练算同一次，跨零点也不当作隔天；当天没想起来的词保证进入下一轮，排在其他复习之后；已在后一天无提示想起词形的词才补充其他技能；新词先排你点名要的（聊天里要的、从自己文章里挑的，后要的在前，规划 Agent 不能换掉），再排今天已经挑好的，然后是自己加入的、Agent 为目标选的，最后是词包、通用词频表和演示词，同类里先排更常用的，摸底显示大概已会的排最后；队列另带最多 12 个备选新词（new_candidates），互相以及与尚未记牢的词都不会混淆，供规划 Agent 替换；其余新词优先满足已无提示精确回忆的先修条件。只有 reviewed/approved 内容才参考其来源词频/等级；无来源 seed 不再以频率/CEFR 加权。新词受每日上限控制，只计当天第一次见到且当时不会的词；第一次就会的词和复习都不占额度。

## 评分与科学边界

新词第一次出现是学习卡（单词、发音、意思、例句），点“记一下”存一条 phase=study 的记录，和以前点“不认识”相同，所以调度规则没有变；隔几张卡再考。想先试试可以点“先考考我”。

词形及听写用确定性匹配。词形答案与参考不一致时由 lib/spelling.ts 再查本机词典：英美拼写差异和规则变形算同一个词；只差一个字母、且打出的不是另一个词，记为 partial；复测采用同样的“同一个词”规则，但差一个字母仍算错。意义只接受有限词库精确义项，其余 unknown。搭配中出现目标词不再标为正确，而为 unknown；缺目标词为 partial。用过提示的回忆（无论是否打字）只排到次日，并从无提示正确数排除。重建、study、retrieval、reading_retelling 和专项活动分别记录。

evidence-v3 仍是版本化启发式，不是 FSRS，规则与依据见 METHODOLOGY。golden vectors 在 web/tests/fixtures/scheduler-evidence-v3.json，按多步复习序列固定行为；改动规则须升版本号。Attempt 新增可选字段 rating 与 gap_days（首次复习没有 gap_days，0 表示同日重练），旧版本 App 仍能恢复含这些字段的备份。已有的 v1、v2 进度直接沿用，下次复习时按 v3 计算。

本轮重练由 useWordSession 插入队列（位置见 lib/relearning.ts）；Agent 选好的新词由 placeNewWords 放进还没练到的新词位置，正在看、已经过去或已答的卡片不会变；卡片以“会话:词:题型:重练次数”标识，不用位置。独立后端保留自己的历史实验调度，不作为手机事实源，不承诺规则完全一致。

1/7/30 日复测按首次有回答且无提示的词形尝试生成，到期才可保存，当天已复习过该词则顺延到次日，目标阶段重复提交拒绝；不显示词形提示，记录源 Attempt。写作/口语/阅读只保存原回答，不打分（0–3 自评量表已于 2026-12-22 去掉，旧记录仍能读取）。

## 学习记忆

learner-signals.ts 从 Attempt 和专项记录统计弱点（纯函数、离线）→ learning-review.ts 组织材料、校验 AI 的回答、写入 extension.memory → learner-memory.ts 提供三种读法：`memoryField`（各 Agent 的输入）、`focusOf`/`mixUpsOf`（词卡）、`focusWords`（词序、文章目标词、听写）。review-trigger.ts 决定何时自动运行，LexisApp 在两轮之间调用；已经开始的一轮不变，下一轮起生效。详见 LEARNING_AGENTS。

## AI、媒体与设备

五格式路由仍为最多两次请求。没填的模型直接跳过，不算失败，所以不会误报“已转主模型”。支持随请求带一张图片（拍照识字）；modelsEndpoint 向服务商要模型列表；model-usage.ts 按天累计服务商报的 token，只存本机，不进备份。除整句翻译、句子简化和照片识字是纯文本外，其余任务都要求 JSON，由本机逐项检查，不合格就换主模型或重答一次。响应都标为 candidate，不改评分、到期日和记录；选词 Agent 写的词条经本机筛选核对后直接进入学习，标 reviewed_by=agent。

Android ModelGateway 用 Keystore AES-GCM 保存配置，密钥不回传 WebView。LearningAudio 使用系统 TextToSpeech 和 MediaRecorder，显式麦克风权限、最多 60 秒；录音写入专项记录并进入学习备份。浏览器使用系统 Web Speech/MediaRecorder，能力取决于环境。模拟器只证明录音流程，不证明物理麦克风音质。

LearningReminder 用非精确 AlarmManager。每次响过由接收器自己排到第二天同一时刻，重启后补上；页面把“今天学过了”和明天到期的词数告诉它，学过的当天不响。系统省电可能延迟，Android 13+ 需通知权限。没有远程通知。

浏览器静态缓存由 build-offline-cache.mjs 按内容 hash 生成 sw.js，只缓存构建资源，不缓存密钥/AI响应；用户手动启用。Android 直接随 APK 提供资源。

## 备份与同步

lexis.offline-backup.v1 包含学习状态与媒体，不含模型密钥。合并先预览新增 Attempt、专项记录和进度冲突，保留双方事件，以 ID 去重，同 ID 不同内容拒绝（录音有没有不算不同）；进度冲突由用户选择本机或备份。词条不同时，用户核对或修订过的优先于 Agent 写的，Agent 写的优先于待核对候选；双方都由用户改过才拒绝；本机画像和同名个人联想优先；学习记忆同一条取较新的，复盘记录全部保留。恢复/合并更新 epoch。

用户于 2026-10-12 确认当前范围为离线备份与手动合并同步。云端账号与自动同步作为未来可选范围，不是当前交付阻塞。
