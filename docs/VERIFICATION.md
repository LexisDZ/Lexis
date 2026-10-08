# Lexis 验证记录

## 本轮范围（2026-10-08）

- Web TypeScript：`npm.cmd run typecheck --prefix web`。
- Web production build：`npm.cmd run build --prefix web`。
- Backend pytest：23 项通过；包含评分、schema v1→v2 迁移、目标级版本冲突、重复评分、并发追加和阅读复述测试。
- Backend Ruff：`backend/app` 与 `backend/tests` 全量运行。
- Python 模块编译：`backend/app` 全量运行。
- `git diff --check`：检查空白错误。

上述结果来自当前工作树的独立命令复验；不代表 Android 真机或学习效果验证。

## 已覆盖的行为

- 主动回忆、目标词形与精确义项评分。
- 客户端伪造正确性不影响后端评分。
- 客观错误覆盖 easy 自评并缩短间隔。
- 新句重建的目标词检查。
- 旧 progress/evidence JSON 到单一学习状态文件的迁移。
- 复习 Attempt 和进度投影同一原子提交。
- stale review 冲突与并发 Attempt 追加。
- 未知学习状态 schema 不被覆盖。
- 测试运行时 JSON 与真实 `data/runtime/` 隔离；不会改写用户学习进度。
- 同一单词的不同技能目标进度独立；重复队列版本提交返回 409。
- 完成意义到词形后，队列会提供该词尚未建立证据的形式到意义与搭配目标。
- 阅读片段须属于文章；阅读复述作为 `unknown` 正确性的产出 Attempt 保存。

## 尚未证明

- 没有真实学习者数据，不能声称保持、迁移或考试分数提升。
- 没有真机 Android 数据库、录音、听辨或语音可懂度验证。
- 新句目标词出现不等于搭配自然、句法正确或真实迁移。
- 当前是后端原子 JSON 仓库，不是目标 IndexedDB/SQLite 事件库。
- 前端仍依赖 FastAPI，Android 离线学习和跨设备同步尚未实现。
- 旧词库没有可核查的外部语料/词典来源与人工审核记录，默认 `unverified`。

## 命令

```powershell
npm.cmd run typecheck --prefix web
npm.cmd run build --prefix web
$env:PYTHONPATH='backend'; .\backend\.venv\Scripts\python.exe -m pytest backend/tests -q --basetemp .pytest-local-temp/current-run
$env:PYTHONPATH='backend'; .\backend\.venv\Scripts\python.exe -m ruff check backend/app backend/tests
$env:PYTHONPATH='backend'; .\backend\.venv\Scripts\python.exe -m compileall -q backend/app
git diff --check
```
