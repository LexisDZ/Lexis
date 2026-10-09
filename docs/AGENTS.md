# Lexis 工具职责与运行边界

更新日期：2026-10-09。

当前手机 App 的“工具说明”页只说明本地学习流程，不运行自主多 Agent、远程 Provider 或向量记忆。队列、评分、调度和保存由确定性代码执行；手机可断网运行。

原来的 Wordlist、Memory Hook、Vector Memory 等角色描述属于历史设想，不应视为当前能力或执行要求。离线版本使用内置 12 个演示词和 1 篇文章，按目标安排回忆、反馈、重建和复述。

未来保留四类受约束工具，详见 [FRONTIER_REDESIGN_PROPOSAL](FRONTIER_REDESIGN_PROPOSAL.md)：

- Content compiler：从可追溯材料生成候选内容，必须通过质量门。
- Feedback interpreter：按活动评分契约解释差异，注明不确定性。
- Conversation tutor：围绕明确目标提供互动，不宣告掌握。
- Research analyst：分析获得授权的学习实验，不能替代真实效果验证。

工具输出不能直接修改 due、覆盖原始 Attempt、跨技能提升进度或决定数据迁移。网络或模型失败不能妨碍已经保存的本地记录。
