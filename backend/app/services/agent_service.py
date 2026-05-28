from __future__ import annotations

from app.models import AgentPlan, AgentRole

ROLE_SPECS = [
    (
        "Orchestrator Agent",
        "统一调度今日学习队列、阅读任务、错题复盘和复习触发条件。",
        ["学习目标", "当前队列", "复习压力", "最近错题"],
        "今日学习计划与下一次生成新词的触发条件。",
    ),
    (
        "IELTS Wordlist Agent",
        "按雅思标准、CEFR 难度、频率、词根词族、主题链和先修关系排序单词。",
        ["已背单词", "待背候选", "词根/词族图", "主题覆盖"],
        "一段时间内要背的新词和复习词，不一次性生成完整列表。",
    ),
    (
        "Memory Hook Agent",
        "为单词生成例句、搭配、词源、词根、谐音或场景钩子。",
        ["用户偏好的记忆形式", "已有效的记忆钩子", "混淆词"],
        "多形式记忆卡片。",
    ),
    (
        "Vector Memory MCP Agent",
        "把单词、错题、阅读片段写入向量记忆，并按语义召回相关内容。",
        ["word vectors", "mistake vectors", "reading vectors"],
        "相关词、相似错题、前后呼应的学习材料。",
    ),
    (
        "Reading Companion Agent",
        "在阅读时解释用户点击的片段，允许追问并生成复述任务。",
        ["文章难度", "用户点击记录", "不懂的句子", "焦点词"],
        "中文解释、简化英文、句型提示和追问任务。",
    ),
    (
        "AI Mistake Notebook Agent",
        "把错题自动归因，生成微练习，安排复盘。",
        ["错误类型", "复发率", "纠正记录", "下次复习日"],
        "AI 错题本与周复盘。",
    ),
]

WORKFLOW = [
    "用户打开软件后，Orchestrator 检查复习到期词和队列剩余量。",
    "IELTS Wordlist Agent 只生成下一段时间的词，不提前铺满全部词表。",
    "Memory Hook Agent 为每个新词补足例句、搭配、词根、词源或谐音等钩子。",
    "Vector Memory MCP Agent 把新词和错题写入本地向量记忆，后续按语义召回。",
    "Reading Companion Agent 在用户阅读点击时解释，不打断连续阅读。",
    "Mistake Notebook Agent 将错误转成微练习，并交给 Orchestrator 安排复盘。",
]

VECTOR_MEMORY_POLICY = [
    "单词、搭配、例句、词根、主题和记忆钩子共同组成向量文档。",
    "背过的词和待背候选词都能被语义检索，但每日队列只取短时间窗口。",
    "错题向量与单词向量分 kind 存储，复盘时混合召回相似错误和相关词。",
    "MVP 使用本地 JSON 模拟 MCP 向量服务，后续可替换为 Chroma/Qdrant MCP。",
]


def build_roles() -> list[AgentRole]:
    return [
        AgentRole(name=name, responsibility=responsibility, memory_scope=memory_scope, output=output)
        for name, responsibility, memory_scope, output in ROLE_SPECS
    ]


def get_agent_plan() -> AgentPlan:
    return AgentPlan(
        roles=build_roles(),
        workflow=WORKFLOW,
        vector_memory_policy=VECTOR_MEMORY_POLICY,
    )
