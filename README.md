# Lexis — AI 驱动的科学英语学习系统

> 一个把 **认知科学 + 大语言模型 Agent + 间隔重复** 缝合在一起的英语学习闭环，覆盖 PC 与 Android。

## 一句话定位
> Lexis 不是单词书，也不是题库。它是一个**学习教练 Agent 团队**，根据你当下的状态（已掌握词、薄弱点、注意力、错题）动态生成今天该背的词、该读的篇、该练的题。

## 设计哲学（与现有 App 的区别）
| | 多邻国 / 百词斩 / 不背单词 | **Lexis** |
|---|---|---|
| 单词顺序 | 字母序 / 词频 / 主题包 | **AI 分批生成 + AI 排序**：快背完再续生成，词根/词族聚类 + 语义邻近 + 难度梯度 + 检索间隔 |
| 重复算法 | SM-2 / 自研黑盒 | **FSRS-6**（2024，Open Spaced Repetition）|
| 记忆钩子 | 单一图片 | **多模态钩子**：词源 / 词根词缀 / 谐音 / 搭配 / 例句 / 同反义 / 场景 |
| 阅读 | 选择题刷分 | **可点击 / 可追问**的交互式可理解输入（i+1）|
| 错题 | 列表 | **AI 错题本**：自动归因 + 生成专项 + 周复盘 |
| 内容供给 | 静态题库 | 按需 **LLM 生成 + 向量召回**，永不耗尽 |

## 技术地图

```
┌──────────────────────────────────────────────────────┐
│  Android App (Capacitor 壳)   |   Web PWA (Next.js)  │
│  ────────────────────────────────────────────────────│
│                 共享 React 组件 + 状态                │
└────────────────────────┬─────────────────────────────┘
                         │ REST + WebSocket (SSE)
┌────────────────────────▼─────────────────────────────┐
│              FastAPI Backend (Python 3.11)            │
│  ┌────────────┬──────────────┬──────────────────┐    │
│  │ Auth/User  │   SRS 调度   │   Agent 运行时   │    │
│  │ SQLite+SA  │   FSRS-6     │   LangGraph      │    │
│  └────────────┴──────────────┴──────────────────┘    │
│         │                            │                │
└─────────┼────────────────────────────┼────────────────┘
          │                            │
   ┌──────▼─────┐              ┌───────▼────────┐
   │  SQLite    │              │  MCP Servers   │
   │  (主数据)  │              │  ──────────────│
   └────────────┘              │  • vector-mem  │
                               │  • wordlist    │
                               │  • dict-lookup │
                               │  • reading-lib │
                               └────────────────┘
                                       │
                               ┌───────▼────────┐
                               │  ChromaDB      │
                               │  (向量索引)    │
                               └────────────────┘
```

## 目录结构
```
英语/
├── README.md                  # 本文件
├── docs/
│   ├── METHODOLOGY.md         # 科学学习方法论（必读）
│   ├── ARCHITECTURE.md        # Agent 架构与数据流
│   ├── SCHEMA.md              # 数据模型
│   ├── AGENTS.md              # Agent 角色与提示词
│   └── ROADMAP.md             # 分阶段实施计划
├── backend/                   # Python · FastAPI · FSRS · Agent
│   ├── app/
│   │   ├── core/              # 配置、安全、日志
│   │   ├── db/                # SQLAlchemy 模型
│   │   ├── api/               # REST/WS 路由
│   │   ├── services/          # FSRS 调度、ETL
│   │   ├── agents/            # LangGraph 多 Agent
│   │   ├── mcp_servers/       # 自建 MCP server
│   │   └── data/              # 种子数据
│   └── tests/
├── web/                       # Next.js 14 + PWA
│   ├── src/
│   │   ├── app/               # App Router
│   │   ├── components/        # 卡片、阅读器、对话
│   │   └── lib/               # API client
│   └── public/
├── android/                   # Capacitor 壳
├── data/
│   ├── wordlists/             # IELTS 8000 词原始 CSV
│   ├── reading/               # 真题/原著节选
│   └── prompts/               # Agent 提示词模板
└── scripts/                   # ETL、构建、部署脚本
```

## 快速开始
```bash
# 1. 后端
uv run --project backend uvicorn --app-dir backend app.main:app --reload

# 2. 启动本地 MCP 风格向量记忆检索
uv run --project backend python -m app.mcp_servers.vector_mem "ielts evidence"

# 3. Web / PC / PWA
cd web && npm install && npm run dev

# 4. Android
cd web && npm run build && npx cap add android && npx cap sync android && npx cap open android
```

## 文档导览
1. 先读 [docs/METHODOLOGY.md](docs/METHODOLOGY.md) —— 知道**为什么**这样设计
2. 再读 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) —— 知道**怎么**实现
3. 然后看 [docs/SCHEMA.md](docs/SCHEMA.md) 与 [docs/AGENTS.md](docs/AGENTS.md)
4. 落地节奏看 [docs/ROADMAP.md](docs/ROADMAP.md)
