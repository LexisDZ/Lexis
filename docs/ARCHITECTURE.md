# Lexis 当前架构

版本 0.5.0-learning-agents。手机为本地状态的唯一运行时所有者，FastAPI 仍是独立历史服务，无双写或隐式同步。

新增实际 Agent 编排、词书生成、阅读生成与上下文底部解释，具体契约、数据流、失败处理见 [LEARNING_AGENTS](LEARNING_AGENTS.md)。下文的本机排序为活动候选筛选与离线备用；启用AI后最终顺序由背词规划Agent排列。

## 分层

```text
手机 UI：五项导航、独立练习、阅读、错题、我的
  api.ts → local-runtime.ts → local-content.ts / local-scheduler.ts
  LearningHub → learning-hub.ts → learning-extension.ts
  local-store.ts → IndexedDB learning + events（同事务）
  model-connection → model-router → 原生 ModelGateway / 浏览器 fetch
  LearningFiles：系统备份文件
  LearningAudio：系统 TTS、麦克风录音
  LearningReminder：本机一次性通知
```

## 页面与模块

LexisApp 编排词汇 session；AppIcon 提供 SVG 图标。ThemeControl 实现 light/dark/system 及持久化，OfflineWebControl 为浏览器显式启用静态缓存。词卡先显示回忆任务，队列折叠，答案揭示后冻结输入与信心，保留提示次数与耗时。

LearningHub 包含学习计划、词书、专项练习与证据视图。ReadingCollection 保存用户有权使用的正文和来源，提供遮原文、主旨、证据与迁移表达。MistakeNotebook/MistakeRetry 保存真实错题及重做。ModelSettingsPanel 模型与路由折叠展示；AiAssistantPanel 手动调用，反馈保存原输入、输出、模型 ID、提示版本与用户错误标记。

## 存储与迁移

数据库名称仍为 lexis-offline-v1，IndexedDB 版本升至 2。learning/state 保留 schema 1 投影兼容旧备份，新增 events object store，按 ID 保存词汇 Attempt 和专项 PracticeEvent。旧库升级时复制已有尝试到事件表；新增尝试与投影在同一事务提交。

投影扩展 extension.version=1：
- profile：目标、自评起点、兴趣、每日分钟、新词上限、研究导出同意。
- catalog：候选/已确认词条、来源、许可与版本。
- events：专项练习、阶段、目标、原回答、提示、时间、评分版本、自评 rubric、可选录音。
- hooks：个人记忆联想。
- readings：标题、正文、来源、许可、版本。
- tutor：模型候选输出、输入、模型/提示版本与待核对标记。

events 表提供独立尝试日志；目前投影仍保存完整数组，不是已完成所有分表/分页优化的数据库。20 MiB 和条目数限制保留，长期大量录音需要更细的媒体存储与配额策略。

expected_reviews 与 restoreEpoch 防止重复/过期词汇提交。导入先验证完整 snapshot，再同事务替换投影与日志，因此损坏旧投影也可用正常备份恢复。明确确认删除同样清空两表；模型配置独立清除。

## 内容与排序

12 个 legacy seed 保留为 unverified。ecdict-common.json 为固定上游 commit 的 1000 个候选词，许可证在 web/public/ECDICT-LICENSE.txt，来源与 CSV hash 见 ECDICT_SOURCE.md。加载不会自动成为学习词，逐词确认后激活。手动确认不等于语言专家审核。

排序：到期日期优先，同日优先遗忘多的目标；补充已引入词的其他技能；新词优先满足已无提示精确回忆的先修条件。只有 reviewed/approved 内容才参考其来源词频/等级；无来源 seed 不再以频率/CEFR 加权。新词受每日上限控制。

## 评分与科学边界

词形及听写用确定性匹配；意义只接受有限词库精确义项，其余 unknown。搭配中出现目标词不再标为正确，而为 unknown；缺目标词为 partial。提示后的正确回忆缩短间隔并从无提示正确数排除。重建、study、retrieval、reading_retelling 和专项活动分别记录。

evidence-v1 仍是版本化启发式，不是 FSRS。golden vectors 在 web/tests/fixtures/scheduler-evidence-v1.json。独立后端保留自己的历史实验调度，不作为手机事实源，不承诺规则完全一致。

1/7/30 日复测按首次有回答的词形尝试生成，到期才可保存，目标阶段重复提交拒绝；不显示词形提示，记录源 Attempt。写作/口语/阅读用 0–3 自评量表，不冒充自动评分或掌握结论。

## AI、媒体与设备

五格式路由仍为最多两次请求。阅读/回答反馈要求 JSON，引用须是输入精确片段，格式错误触发主模型回退。其他任务仍使用文本契约。所有响应是 candidate，不直接写学习正确性、词库或调度。

Android ModelGateway 用 Keystore AES-GCM 保存配置，密钥不回传 WebView。LearningAudio 使用系统 TextToSpeech 和 MediaRecorder，显式麦克风权限、最多 60 秒；录音写入专项记录并进入学习备份。浏览器使用系统 Web Speech/MediaRecorder，能力取决于环境。模拟器只证明录音流程，不证明物理麦克风音质。

LearningReminder 为非精确一次性 AlarmManager 通知，可取消，重启后恢复未来提醒；系统省电可能延迟，Android 13+需通知权限。无后台周期任务或远程通知。

浏览器静态缓存由 build-offline-cache.mjs 按内容 hash 生成 sw.js，只缓存构建资源，不缓存密钥/AI响应；用户手动启用。Android 直接随 APK 提供资源。

## 备份与同步

lexis.offline-backup.v1 包含学习状态与媒体，不含模型密钥。合并先预览新增 Attempt、专项记录和进度冲突，保留双方事件，以 ID 去重，同 ID 不同内容拒绝；进度冲突由用户选择本机或备份。词条版本冲突拒绝；本机画像和同名个人联想优先。恢复/合并更新 epoch。

用户于 2026-10-12 确认当前范围为离线备份与手动合并同步。云端账号与自动同步作为未来可选范围，不是当前交付阻塞。
