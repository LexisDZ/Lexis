from __future__ import annotations

from app.models import AgentPlan, AgentRole

# These are tool boundaries, not autonomous agents that can mutate learning state.
ROLE_SPECS = [
    (
        "Content Compiler",
        "生成候选例句、语境变式和练习材料，但不能修改词义、频率或学习进度。",
        ["词条 provenance", "目标技能", "已批准语料", "质量规则"],
        "带来源和质量状态的候选学习材料。",
    ),
    (
        "Feedback Interpreter",
        "根据活动契约解释答案差异，并明确区分事实、推断和不确定性。",
        ["原始回答", "标准答案", "评分规则", "证据跨度"],
        "最小反馈、修复任务和置信度，不直接写入掌握状态。",
    ),
    (
        "Conversation Tutor",
        "围绕一个明确的语言目标进行互动、改写和迁移练习。",
        ["session 目标", "语境", "目标搭配", "隐私模式"],
        "一次可测的受限产出或迁移任务。",
    ),
    (
        "Research Analyst",
        "汇总匿名化的保持、迁移和负担指标，不参与单次评分和调度。",
        ["Attempt 事件", "延迟复测", "实验版本", "同意状态"],
        "实验报告和待验证假设。",
    ),
]

WORKFLOW = [
    "确定性 Session Planner 根据到期的 SkillTarget 和学习目标选择任务。",
    "Activity Engine 生成可校验的回忆、重建、变式和产出活动。",
    "Tutor Adapter 只负责候选内容和反馈；所有输出经过 schema、来源和质量校验。",
    "Scoring Engine 保存原始回答、提示依赖、置信度和评分版本。",
    "Scheduler 根据结构化 Attempt 与延迟复测安排下一次任务。",
    "Research Analyst 只读取获得同意的匿名化证据，不能改变学习状态。",
]

VECTOR_MEMORY_POLICY = [
    "向量检索只提供候选上下文，不直接决定 due date 或掌握状态。",
    "词条、错题、阅读片段按 kind 分开，并保留来源和版本。",
    "低置信度或没有 provenance 的模型内容不能自动进入学习队列。",
]


def build_roles() -> list[AgentRole]:
    return [
        AgentRole(
            name=name, responsibility=responsibility, memory_scope=memory_scope, output=output
        )
        for name, responsibility, memory_scope, output in ROLE_SPECS
    ]


def get_agent_plan() -> AgentPlan:
    return AgentPlan(
        roles=build_roles(), workflow=WORKFLOW, vector_memory_policy=VECTOR_MEMORY_POLICY
    )
