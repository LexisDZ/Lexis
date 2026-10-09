# Lexis 当前架构与交接说明

更新日期：2026-10-09。当前手机发布候选为 0.3.0-model-routing，学习无需电脑后端，联网 AI 可选。

## 运行时边界

```text
Android APK
  Capacitor BridgeActivity（本地 https://localhost）
    React / Next.js 静态资源
      api.ts → local-runtime.ts
        local-content.ts：内置材料与评分
        local-scheduler.ts：目标级调度
        local-store.ts：IndexedDB 原子事务
    LearningFilesPlugin：系统文件导入导出
    ModelGatewayPlugin：Keystore 加密配置与原生 HTTP
      model-router.ts：八类 Agent、五 API 格式、专用模型→主模型

独立电脑工具
  FastAPI → data/runtime/ JSON
  不参与手机启动、评分、记录或备份
```

`https://localhost` 是 Capacitor 在设备内提供的应用来源，不是电脑地址。App 自带 HTML、JS、CSS 和词库；本地学习运行时不请求网络。仅手动启用并运行 AI 时，model-connection 发出请求（Android 原生 HTTP / 浏览器 fetch）；没有在线字体或后台自动上传。浏览器也使用本地运行时，但没有 Service Worker，首次访问/刷新仍需加载静态资源。

## 前端模块

| 文件 | 职责 |
| --- | --- |
| `components/LexisApp.tsx` | 首页、队列、回忆揭示、反馈、新句重建、阅读、错题、工具与备份页面；处理请求归属与重复提交 |
| `components/DataBackupPanel.tsx` | 导出、选择备份、确认替换、恢复后重置界面 |
| `lib/api.ts` | 保留 UI 调用契约，委托本地运行时，不发送 REST 请求 |
| `lib/local-runtime.ts` | 队列补给、Review、Attempt、Evidence、阅读复述、错题与备份业务 |
| `lib/local-content.ts` | 词卡、文章、目标 ID、本地日期、词形遮蔽与轻量评分 |
| `lib/local-scheduler.ts` | `evidence-v1` 启发式；自评与客观结果共同决定间隔 |
| `lib/local-store.ts` | IndexedDB 事务、schema/条目校验、大小限制与冲突错误 |
| `lib/backup-files.ts` | Android 原生文件接口 / 浏览器下载及选择文件 |
| `lib/types.ts` | 队列、目标、Attempt、证据、评分与恢复版本契约 |
| `lib/ielts_seed.json` | 内置 12 词，测试要求与仓库源词库一致 |

## 学习状态与事务

数据库 `lexis-offline-v1`，数据库版本 1，object store `learning`，key `state`。一个 schema 1 状态对象保存：

- `batches`：内置词库按批引入，初始最多 8 词，剩余未引入词不足时补给。
- `progress`：按 `word:<word>:<task_type>` 存储独立的 review 次数、due、本次回答和 scheduler version。
- `attempts`：原回答、任务、正确性、提示、信心、时间、练习阶段与阅读原文。
- `mistakes`：学习者记录、参考修正和微练习建议。
- `restoreEpoch`：恢复备份时赋新值，使恢复前的队列失效。

单个 IndexedDB readwrite 事务内完成读取、`expected_reviews` / `expected_epoch` 比对、Attempt 追加与 progress 更新。失败则整个事务回滚；跨页面同 store 写事务串行。UI 同时防止重复评分和过期异步结果覆盖当前队列。

这是单记录本地事务仓库，尚未拆成多 store 的事件数据库。每次保存需验证整个状态；最多 20 MiB，长期记录规模较大时需改为分表/分页。

损坏数据或未知 schema 会拒绝覆盖。当前恢复也要求现有状态可读取；损坏状态没有独立修复入口，不能承诺在损坏状态下正常导出或导入。应在正常使用时定期备份，修复入口是后续事项。

## 任务、评分与证据

词汇目标为 `meaning_to_form`、`form_to_meaning`、`collocation`；首次引入使用词形召回，之后队列安排尚未建立进度的其他目标，到期目标优先。

- 词形召回：检查目标词及已列出的屈折变化，派生词不能替代目标词。
- 意义召回：只对词库精确中文义项判正确；其他释义保留 `unknown`。
- 搭配/重建：检查句中目标词是否出现；不能据此断言语义、句法或搭配质量。
- 客观错误覆盖 easy 自评并安排当天复习；使用设备本地日期，单次最长间隔 3650 天。
- 空回答标为 `study`；揭示答案后冻结输入。
- 新句重建标为 `reconstruction`，保存 Attempt，不更新其他目标的调度，不计入 `correct_attempts`。
- 阅读复述标为 `reading_retelling`，引用必须属于文章，保存 `source_quote`，正确性为 `unknown`。
- 证据的 `objective_attempts` 当前统计有文本的尝试，含重建；不是“已确认正确”数量。
- 1/7/30 日日期从首次尝试生成，尚无专门的延迟复测执行界面。

`evidence-v1` 是手写规则，不是 upstream FSRS；未证明其个性化效果。与后端的 scheduler 版本并不构成同步协议。

## 内容与工具能力

内置 12 个旧演示词和 1 篇文章；词库 provenance/quality 为 unverified。CEFR、频率和先修字段用于启发式排序，但来源尚未核实。阅读解释仅提供本地词汇和理解提示，`simpler_english` 保留原句。工具页不启动自主 Agent。可选 AI 陪练提供八类有明确任务说明的工具，用户手动触发，按模型配置执行。手机没有离线 LLM、向量检索或录音；模型生成结果只展示为候选文本，不能直接进入已审核词库或改写学习进度。

## 备份与恢复

格式为 `lexis.offline-backup.v1`，含 `created_at` 和 schema 1 的完整 `state`。导入先校验格式、条目、已知词/文章和大小，再在一个事务中替换状态并更新 restoreEpoch。

Android 使用 `LearningFilesPlugin` 的 ACTION_CREATE_DOCUMENT / ACTION_OPEN_DOCUMENT，以 UTF-8 JSON 文件导入导出，无广泛存储权限。浏览器使用 Blob 下载和文件输入。恢复是替换，不合并；只接受本 App 格式，电脑后端 JSON 不可直接导入。

备份明文包含学习回答与错题，应由使用者妥善保存。卸载或清除应用数据会删除 IndexedDB；manifest 禁用系统自动备份，手动导出是当前迁移方式。

## Android 工程与构建

`android/offline/` 是受版本控制的轻量工程。包名 `com.lexis.ai`，minSdk 24、target/compileSdk 36，Java 21；Gradle 8.14.3、AGP 8.13.0。MainActivity 注册 LearningFilesPlugin 和 ModelGatewayPlugin。模型配置由 Keystore AES-GCM 加密保存在独立 SharedPreferences，不进入 IndexedDB 学习备份。为显式启用的无密钥 HTTP 服务允许 cleartext；网关拒绝带密钥的 HTTP、URL 内凭据和重定向。

`web/scripts/build-android.mjs` 检查 JDK/SDK，把静态产物复制至原生 assets/public，写本地 Capacitor 配置，执行 assembleDebug，检查首页引用的所有 Next JS/CSS 确实包含在 APK，再输出 APK 与 SHA256。aapt 显式保留 `_next`，防止 Android 默认忽略下划线路径造成空白页。

旧 `web/android/` 是忽略的历史工程，含大模型实验文件，不参与本次打包；不要用 `cap sync` 覆盖当前轻量工程。SDK/JDK、assets、build、local.properties、密钥、APK 和测试数据不提交。

## 可选模型层

[MODEL_ROUTING](MODEL_ROUTING.md) 记录具体格式和配置。最多 10 个模型，每 Agent 选择独立 profile，专用模型失败自动转主模型一次，主模型失败不循环重试。网络错误、超时、空回答、异常 JSON、Provider 拒绝或未完成状态会触发回退；不能保证检测语义错误。

请求只包含本次手动输入和 Agent 说明；模型不直接更改评分、调度和学习数据库。Android 密钥不回传到 WebView；浏览器配置只在当前页面内存。保留后端的 Provider 配置独立，不参与手机路由。

## 保留后端与未来迁移

后端仍保留 REST、内容 Provider、原子 JSON 学习仓库、学习证据、阅读与错题服务。其 schema v2 `learning_state.json` 和旧数据迁移仅作用于电脑；手机有独立数据源，没有账号、双写或自动同步。

后续如引入内容下载/跨设备功能，应建立版本化内容包、身份和事件冲突协议，再明确迁移规则。不能把同名 TypeScript/Pydantic 字段当成已有同步能力。完整目标见 [重构提案](FRONTIER_REDESIGN_PROPOSAL.md)，下一步见 [ROADMAP](ROADMAP.md)。
