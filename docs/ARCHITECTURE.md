# Lexis 当前架构与重构状态

## 当前实现（2026-10-07）

Lexis 当前是一个 FastAPI + Next.js 的英语学习 MVP。前端通过 REST 调用后端，后端本地 JSON 保存词表、生成批次、学习进度、错题、向量记忆和学习证据。

当前已实现的核心学习闭环是：

    主动回忆输入 → 答案隐藏 → 显示答案 → 评分反馈 → Attempt/Evidence 持久化 → 间隔复习

移动端和 PWA 的最终离线数据库、账号同步和真实语音能力尚未实现，不能把旧架构图中的 SQLite、WebSocket、SSE、LangGraph 或正式向量数据库当作当前运行时依赖。

## 运行时边界

- `web/`：Next.js App Router + React UI。
- `backend/`：FastAPI REST 服务；当前是前端学习流的运行时依赖。
- `data/wordlists/ielts_seed.json`：旧种子词库，含 CEFR、频率排名和主题等字段，但没有可核查的来源或人工审核；默认 `legacy_seed_unverified`。
- `data/runtime/`：生成批次、错题和向量记忆仍是 JSON；学习进度与 Attempt 已合并到 schema v2 的 `learning_state.json`。旧拆分 JSON 和 schema v1 被迁移；旧单词进度只映射到 `meaning_to_form`。
- Provider 只负责候选内容、解释和反馈；不能决定学习进度、掌握状态或 due date。

## 前端模块

- `web/src/components/LexisApp.tsx`：页面编排和学习 session 状态。
- `web/src/lib/api.ts`：REST API 适配层；review 请求现在可携带 task type、主动回忆文本、信心和提示次数。
- `web/src/lib/types.ts`：前后端共享的 TypeScript 契约，包括 `TaskType`、`AttemptRecord`、`EvidenceSummary`。

当前词汇/阅读目标有四种：

- `meaning_to_form`：从意义/句内线索召回词形。
- `form_to_meaning`：从词形召回意义。
- `collocation`：在新的语境中使用搭配。`reading_retelling`：对文章片段进行英文复述，保存为未自动判分的阅读产出证据。

答案显示前隐藏答案（`form_to_meaning` 需要展示词形，但隐藏词义）；显示答案时冻结回忆和信心。评分后需提交新句才能进入下一项。空白回忆仍可直接学习，但不是客观正确性证据。

## 后端模块

- `models.py`：词卡、进度、队列、ReviewRequest、AttemptRecord 和 EvidenceSummary。
- `word_service.py`：队列规划、CEFR/语料频率排序、复习更新和结构化尝试记录。
- `evidence_service.py`：追加保存 Attempt，并生成每个目标的证据摘要和 1/7/30 日延迟复测日期。
- `learning_repository.py`：进度与 Attempt 单文件原子提交；跨进程文件锁、过期版本冲突、已知旧格式迁移和未知 schema 拒绝覆盖。仍是过渡 JSON 存储，不是最终事件数据库。
- `ai_word_generator.py`：从旧种子词库选择候选词；尚无外部来源审核，不再使用 IELTS band 计算单词难度。
- `agent_service.py`：提供 Content Compiler、Feedback Interpreter、Conversation Tutor、Research Analyst 四类受约束工具角色。
- `storage.py`：运行时 JSON 读写。
- `reading_service.py`：阅读段落、词汇解释和复述任务。
- `mistake_service.py`：错误记录、修正和微练习。

## API

已有接口：

- `GET /api/v1/learning/queue`
- `POST /api/v1/learning/reviews`
- `GET /api/v1/reading/passages`
- `POST /api/v1/reading/explain`
- `GET /api/v1/mistakes`
- `POST /api/v1/mistakes`
- `GET /api/v1/mistakes/weekly-review`
- `GET /api/v1/agents/plan`
- `GET /api/v1/memory/search`

新增接口：

- `POST /api/v1/learning/attempts`：单独记录一次结构化尝试。
- `GET /api/v1/learning/evidence`：返回目标级证据汇总。
- `POST /api/v1/reading/retell`：校验文章片段后保存未自动判分的复述 Attempt。

Review 请求支持：

- `task_type`
- `recall_attempted`
- `recall_response`，最多 500 字符
- `confidence`，1–5
- `hints_used`
- `expected_reviews`，队列返回的目标级版本；重复或过期评分返回 409。

## 重要设计取舍

### IELTS band

`WordCard.ielts_band` 仍保留，是为了兼容现有种子 JSON；它已被标记为 legacy，不再用于词汇排序、难度计算或前端主要学习提示。当前排序使用 CEFR 映射、语料频率、主题、词根和先修关系。

### AI 与 Agent

当前 Agent API 是工具边界说明，不是自动掌握系统。确定性代码负责：

- 队列选择
- 复习间隔
- Attempt 保存
- Evidence 汇总
- 学习状态迁移

AI 只提供候选材料、解释、反馈和研究分析。模型失败不能破坏已保存的复习记录。

### 学习证据

Review rating 是主观负荷/信心信号。有回答文本不等于正确；意义到词形和搭配使用轻量确定性检查，形式到意义只对词库精确义项判正确，其余为 `unknown`。阅读复述保留原文和目标，不自动判断质量。同一词的不同技能目标各自有 review 次数和到期日期；完成首个词形目标后，队列会安排尚未建立证据的其它技能目标。

当前证据不是经过验证的 mastery，也没有声称已经证明学习效果。延迟复测日期已进入数据模型，但自动复测任务和长期实验仍待实现。

## 目标架构

下一阶段目标是以以下对象为中心的 evidence-centered multi-skill learning engine：

- `LearnerProfile`
- `LexicalItem`
- `SkillTarget`
- `Activity`
- `Attempt`
- `Evidence`
- `ScheduleState`
- `LearningEvent`

详细问题清单、研究依据、目标数据模型、质量门和 P0–P5 迁移路线见 [FRONTIER_REDESIGN_PROPOSAL.md](FRONTIER_REDESIGN_PROPOSAL.md)。

## 当前未完成

- IndexedDB/SQLite 事件化本地存储。
- 前端与 Android 的无后端离线学习流。
- 真实听力、录音、shadowing 和语音可懂度测量。
- 自动 1/7/30 日延迟复测界面。
- 真实内容 provenance 数据源和人工审核工作流。
- 多设备事件同步、账号、冲突解决和删除策略。
- 针对保持、迁移、负担和 AI 错误率的真实学习实验。

## 本轮学习闭环补充

复习评分后不会自动跳题。UI 显示确定性评分或未判定状态和参考答案，并要求学习者写一条包含目标词的新句；该句作为 collocation Attempt 保存后才进入下一项。meaning→form 采用完整词形/词族匹配；form→meaning 只对词库中的精确中文义项判正确，改写释义保持 unknown；新句重建检查目标词是否出现。客户端不能提交正确性。客观错误会覆盖 easy 自评并将间隔缩短至当天。以上轻量匹配不等于完整语义或句法评分。
