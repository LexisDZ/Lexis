# Lexis MVP 架构

## 当前实现

- `backend/`：FastAPI 本地后端。
- `web/`：Next.js App Router + 静态导出，作为 PC/PWA 与 Android 共用 UI。
- `android/`：Capacitor Android 壳说明。
- `data/wordlists/ielts_seed.json`：MVP 雅思学术词汇来源库，不直接一次性暴露给学习队列。
- `data/runtime/generated_words.json`：AI Wordlist Agent 已生成批次，按低水位续生成。
- `data/runtime/`：运行时进度、错题和本地向量记忆。

## 后端模块

- `ai_client.py`：多 Provider AI 适配层（mock / OpenAI-compatible / Anthropic / Ollama），环境变量切换，默认 mock 零依赖。
- `ai_word_generator.py`：AI 分批生成 IELTS 词卡候选池，待背词低水位时续生成。
- `word_service.py`：从已生成批次加载词卡、AI 排序队列、复习评分。
- `vector_memory.py`：MVP 本地向量记忆，后续可替换为 Chroma/Qdrant MCP。
- `reading_service.py`：交互阅读解释。
- `mistake_service.py`：AI 错题本与周复盘。
- `agent_service.py`：Agent Team 角色与工作流。

## API

- `GET /api/v1/learning/queue`
- `POST /api/v1/learning/reviews`
- `GET /api/v1/reading/passages`
- `POST /api/v1/reading/explain`
- `GET /api/v1/mistakes`
- `POST /api/v1/mistakes`
- `GET /api/v1/mistakes/weekly-review`
- `GET /api/v1/agents/plan`
- `GET /api/v1/memory/search`

## 向量数据库演进

MVP 用 JSON 存储稀疏向量，接口模拟 MCP 工具；正式版可把 `VectorMemory` 替换为 Chroma/Qdrant：

1. 文档切分：单词、搭配、例句、错题、阅读片段。
2. Embedding：多语言模型。
3. 检索：向量 + 关键词混合召回。
4. 重排：按学习目标、复习到期、词根主题关系排序。
