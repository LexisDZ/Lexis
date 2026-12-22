# Lexis 当前架构

版本 0.7.0-daily-agent。手机为本地状态的唯一运行时所有者，FastAPI 仍是独立历史服务，无双写或隐式同步。

新增实际 Agent 编排、词书生成、阅读生成与上下文底部解释，具体契约、数据流、失败处理见 [LEARNING_AGENTS](LEARNING_AGENTS.md)。复习的内容和顺序始终由本机决定；启用 AI 后，背词规划 Agent 在后台挑当天的新词，练习不等它。

## 分层

```text
手机 UI：三个标签（今天、阅读、词库）+ 右上角设置；其余都是带返回按钮的独立页面
  app/useLesson.ts → daily-lesson.ts（排课）；day-agent.ts（每天后台的事）；coach.ts（对话和工具）
  api.ts → local-runtime.ts → local-content.ts / local-scheduler.ts
  各屏幕 → learning-hub.ts → learning-extension.ts
  local-store.ts → IndexedDB learning + events（同事务）
  model-connection → model-router → 原生 ModelGateway / 浏览器 fetch
  LearningFiles：系统备份文件
  LearningAudio：系统 TTS（可等读完）、麦克风录音、系统语音识别
  LearningReminder：每天定时提醒，当天学过就不响
  SharedText：别的 App 分享或选中的文字
  AnswerWebView：答题时让键盘不给联想词
  SystemLook：状态栏和手势区跟随 App 主题
```

## 页面与模块

导航由 components/app/router.ts 管理，基于真实 history 栈，因此顶栏返回、浏览器后退与 Android 系统返回行为一致。Android 这一侧不是自动成立的：外壳没有 Capacitor App 插件，系统返回键默认直接结束 Activity，所以 MainActivity 注册了 OnBackPressedCallback，只问页面的 window.lexisHandleBack()（components/app/back.ts：后打开的先处理，依次是查词面板、引导里的上一问、路由后退）。返回 false 表示已经在“今天”，才退出 App；页面没加载好时才用 WebView 自己的历史。不用 WebView 的 goBack()，因为它会跳过没有用户手势的历史记录：引导结束后自动打开的背词页就被跳过，按一次没反应，再按直接退出（2026-12-22 修）。深度 0 恒为“今天”，标签根页恒在深度 1；刷新回到“今天”。只有三个标签根页显示底栏。LexisApp 只负责按路由选择屏幕，并持有需要跨屏保留的状态。useWordSession 持有词汇队列、回忆与对照两步及防重复提交，位于路由之上，退出练习后进度仍在。造句可跳过，跳过不写入任何 Attempt。useOverview 在每次路由变化时重算首页计数；dueMistakes（lib/today-tasks.ts）规定错题在复习日当天或之后重做一次才算完成，提前重做不清除。

屏幕位于 components/screens：Welcome（首次引导，是“今天”页在新用户时的样子，没有自己的路由）、TodayScreen（今天的课）、AgentScreen（和 Agent 对话）、AboutScreen（它眼中的我）、MaterialScreen（自己的文章）、PracticeScreen（更多练习）、ActivityScreen（活动类型来自路由）、ReadingScreen、ReaderScreen（内置/自选两种阅读器，保存路径不同）、LibraryScreen（词库、确认新词、添加新词三个路由）、MistakesScreen、SettingsScreens（设置、计划、记录、帮助）、ReviewScreen（学习复盘）。列表行统一用 TodayScreen 里的 MenuRow。一次性教学提示用 app/hooks.ts 的 useTip，出现几次后不再显示。

外观见 app/globals.css 顶部说明：背景安静（浅色是柔光，深色是单一近黑色），正文卡片只做半透明，真正的玻璃只用在浮层（底栏、圆按钮、查词面板）。GlassLens 按底栏实际尺寸生成位移图，让边缘折射背后的内容；只在 Chromium（含 Android WebView）生效，其他浏览器用普通模糊。设置里的“减少透明效果”写入 data-glass=off，全部换成不透明底色。主题由 layout.tsx 的内联脚本在首帧前确定，之后由 ThemeControl 维护，并通知 SystemLook。

查词由 components/lookup/LookupLayer.tsx 的 LookupProvider 统一处理：它包住整个应用，在 document 上监听点击，用 caretPositionFromPoint/caretRangeFromPoint 找到点中的英文单词，再在最近的块级祖先里拼接文本节点求出所在句子（lib/lookup.ts 的 wordAt/sentenceAt，中文、换行和句末标点都是边界）。高亮用 CSS Custom Highlight API，不改动 React 管理的 DOM。屏幕默认无需接线；需要附加行为时用 useLookupScope（阅读器借此记录提示使用、提供“复述这句话”）。检验回忆的提示加 data-no-lookup 退出，属性值非空时作为提示语显示。词典是 lib/ecdict-lookup.json（58,226 词条 + 39,313 个变形映射，见 docs/ECDICT_LOOKUP.md），通过动态 import 作为独立代码块按需加载，启动 1.5 秒后预热；不使用 fetch。

AppIcon 提供 SVG 图标。ThemeControl 实现 light/dark/system 及持久化，OfflineWebControl 为浏览器显式启用静态缓存。词卡先显示回忆任务，其余收进一个“更多”，答案揭示后冻结输入，保留提示次数与耗时。previewReview（local-runtime.ts）只读地给出客观核对结果和四种评分各自的间隔，供评分按钮显示；写入仍只经 reviewWord。

PersonalReader 处理用户有权使用的正文和来源，提供收起原文、理解题和复述。MistakeNotebook/MistakeRetry 保存真实错题及重做。ModelSettingsPanel 默认只要选服务商、填模型名和密钥，连接时发一句 Hello 验证，多模型与任务分配在“更多”里；AiAssistantPanel 手动调用，反馈保存原输入、输出、模型 ID、提示版本与用户错误标记。

## 存储与迁移

数据库名称仍为 lexis-offline-v1，IndexedDB 版本升至 2。learning/state 保留 schema 1 投影兼容旧备份，新增 events object store，按 ID 保存词汇 Attempt 和专项 PracticeEvent。旧库升级时复制已有尝试到事件表；新增尝试与投影在同一事务提交。

投影扩展 extension.version=1：
- profile：目标、自评起点、兴趣、每日分钟、新词上限（researchConsent 字段保留以兼容旧备份，界面已不使用）。
- catalog：候选/已确认词条、来源、许可与版本。
- events：专项练习、阶段、目标、原回答、提示、时间、评分版本、可选录音（rubric 只存在于旧记录）。
- hooks：个人记忆联想。
- 0.7.0 起的可选字段，旧版本会忽略但保留：packs（用过的词包）、known（早就会的词）、placement（摸底结果）、lesson（今天的课）、chat（最近 200 条对话）、profile.deadline（目标日期）、memory.facts（它记住的事）、readings[].generation.check（自查结果）。已实测上一版能恢复和合并含这些字段的备份。
- readings：标题、正文、来源、许可、版本。
- tutor：模型候选输出、输入、模型/提示版本与待核对标记。
- memory（可选，旧版本会忽略但保留）：notes 弱点笔记、reviews 每次复盘的数字与核对结果、read 每篇文章首次读完的时间。校验与合并在 lib/learner-memory.ts。

events 表提供独立尝试日志；目前投影仍保存完整数组，不是已完成所有分表/分页优化的数据库。20 MiB 和条目数限制保留，长期大量录音需要更细的媒体存储与配额策略。

评分可以撤销（undoReview）：删掉这条 Attempt，进度恢复成评分前的样子，事件日志同事务删除；只限该词最近一次。

expected_reviews 与 restoreEpoch 防止重复/过期词汇提交。导入先验证完整 snapshot，再同事务替换投影与日志，因此损坏旧投影也可用正常备份恢复。写事务使用 durability: strict：整个状态是一条大记录，Chromium 把它单独存成文件，默认设置下断电可能留下空文件（专用模拟器异常关闭后实际发生过，事件日志仍完整）。读取失败时提示用备份恢复；尚未做断电测试，也没有从日志自动重建。明确确认删除同样清空两表；模型配置独立清除。

## 内容与排序

自带词包、短文和摸底题的源文件在 web/content，由 web/scripts/build-word-packs.mjs 对照词典检查后生成 lib 下的 JSON：释义不在 ECDICT 义项里、例句或搭配没有原词、考试标签对不上都会报错。词包词条带 generation 记录（作者、日期、词典版本），reviewed_by=agent，和 AI 选的词一样标明例句未经人工核对。选了词包就不再补 12 个演示词，快用完时自动接下一包（word-packs.ts 的 ensureWords）。

12 个 legacy seed 保留为 unverified。ecdict-common.json 为固定上游 commit 的 1000 个候选词，许可证在 web/public/ECDICT-LICENSE.txt，来源与 CSV hash 见 ECDICT_SOURCE.md。加载不会自动成为学习词，逐词确认后激活。手动确认不等于语言专家审核。

每轮张数：由 lib/round.ts 按计划分钟数装入，每张卡的用时取本人最近 40 次同题型答题时间的中位数加 6 秒（不足 10 次时用产品估计：词形 20 秒、词义 15 秒、造句 45 秒；新词算两次），最少 4 张、最多 60 张。装入顺序：当天没想起来的词 → 到期的词形/词义 → 首次词义 → 新词 → 造句。词义题在词形仍想得起且稳定度不低于词义时，推迟到超出 4 倍间隔才问；造句只用剩余时间，每天最多 3 句，没排上的不计入到期数。标为早就会的词不出现在任何一轮，也不占新词名额。

出题位置：复习在前，新词在后，但新词后面留最多 10 张最不急的复习，保证新词没想起来时本轮还有位置重练。

排序：到期复习按“距上次天数 ÷ 原间隔”从大到小，相同时稳定度低的在前；同一个词每天只排一种题型，其余顺延；4 小时内的重练算同一次，跨零点也不当作隔天；当天没想起来的词保证进入下一轮，排在其他复习之后；已在后一天无提示想起词形的词才补充其他技能；新词先排用户自己加入的，再排 Agent 为目标选的，最后是词包、通用词频表和演示词，同类里先排更常用的，摸底显示大概已会的排最后；聊天里要的词排在 Agent 自己选的前面；队列另带最多 12 个备选新词（new_candidates），互相以及与尚未记牢的词都不会混淆，供规划 Agent 替换；其余新词优先满足已无提示精确回忆的先修条件。只有 reviewed/approved 内容才参考其来源词频/等级；无来源 seed 不再以频率/CEFR 加权。新词受每日上限控制，只计当天第一次见到且当时不会的词；第一次就会的词和复习都不占额度。

## 评分与科学边界

词形及听写用确定性匹配。词形答案与参考不一致时由 lib/spelling.ts 再查本机词典：英美拼写差异和规则变形算同一个词；只差一个字母、且打出的不是另一个词，记为 partial；复测采用同样的“同一个词”规则，但差一个字母仍算错。意义只接受有限词库精确义项，其余 unknown。搭配中出现目标词不再标为正确，而为 unknown；缺目标词为 partial。用过提示的回忆（无论是否打字）只排到次日，并从无提示正确数排除。重建、study、retrieval、reading_retelling 和专项活动分别记录。

evidence-v3 仍是版本化启发式，不是 FSRS，规则与依据见 METHODOLOGY。golden vectors 在 web/tests/fixtures/scheduler-evidence-v3.json，按多步复习序列固定行为；改动规则须升版本号。Attempt 新增可选字段 rating 与 gap_days（首次复习没有 gap_days，0 表示同日重练），旧版本 App 仍能恢复含这些字段的备份。已有的 v1、v2 进度直接沿用，下次复习时按 v3 计算。

本轮重练由 useWordSession 插入队列（位置见 lib/relearning.ts）；Agent 选好的新词由 placeNewWords 放进还没练到的新词位置，正在看、已经过去或已答的卡片不会变；卡片以“会话:词:题型:重练次数”标识，不用位置。独立后端保留自己的历史实验调度，不作为手机事实源，不承诺规则完全一致。

1/7/30 日复测按首次有回答且无提示的词形尝试生成，到期才可保存，当天已复习过该词则顺延到次日，目标阶段重复提交拒绝；不显示词形提示，记录源 Attempt。写作/口语/阅读用 0–3 自评量表，不冒充自动评分或掌握结论。

## 学习记忆

learner-signals.ts 从 Attempt 和专项记录统计弱点（纯函数、离线）→ learning-review.ts 组织材料、校验 AI 的回答、写入 extension.memory → learner-memory.ts 提供三种读法：`memoryField`（各 Agent 的输入）、`focusOf`/`mixUpsOf`（词卡）、`focusWords`（词序、文章目标词、听写）。review-trigger.ts 决定何时自动运行，LexisApp 在两轮之间调用；已经开始的一轮不变，下一轮起生效。详见 LEARNING_AGENTS。

## AI、媒体与设备

五格式路由仍为最多两次请求。没填的模型直接跳过，不算失败，所以不会误报“已转主模型”。支持随请求带一张图片（拍照识字）；modelsEndpoint 向服务商要模型列表；model-usage.ts 按天累计服务商报的 token，只存本机，不进备份。阅读/回答反馈要求 JSON，引用须是输入精确片段，格式错误触发主模型回退。其他任务仍使用文本契约。所有响应是 candidate，不直接写学习正确性、词库或调度。

Android ModelGateway 用 Keystore AES-GCM 保存配置，密钥不回传 WebView。LearningAudio 使用系统 TextToSpeech 和 MediaRecorder，显式麦克风权限、最多 60 秒；录音写入专项记录并进入学习备份。浏览器使用系统 Web Speech/MediaRecorder，能力取决于环境。模拟器只证明录音流程，不证明物理麦克风音质。

LearningReminder 用非精确 AlarmManager。每次响过由接收器自己排到第二天同一时刻，重启后补上；页面把“今天学过了”和明天到期的词数告诉它，学过的当天不响。系统省电可能延迟，Android 13+ 需通知权限。没有远程通知。

浏览器静态缓存由 build-offline-cache.mjs 按内容 hash 生成 sw.js，只缓存构建资源，不缓存密钥/AI响应；用户手动启用。Android 直接随 APK 提供资源。

## 备份与同步

lexis.offline-backup.v1 包含学习状态与媒体，不含模型密钥。合并先预览新增 Attempt、专项记录和进度冲突，保留双方事件，以 ID 去重，同 ID 不同内容拒绝；进度冲突由用户选择本机或备份。词条不同时，用户核对或修订过的优先于 Agent 写的，Agent 写的优先于待核对候选；双方都由用户改过才拒绝；本机画像和同名个人联想优先；学习记忆同一条取较新的，复盘记录全部保留。恢复/合并更新 epoch。

用户于 2026-10-12 确认当前范围为离线备份与手动合并同步。云端账号与自动同步作为未来可选范围，不是当前交付阻塞。
