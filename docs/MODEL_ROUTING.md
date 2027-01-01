# 模型与 Agent 路由

0.8.0 更新（2026-12-25）：出错时说明是哪一种，不再笼统地说“检查网络、额度或模型设置”：没联网、密钥不对（401/403）、余额不足（402）、额度或频率（429）、模型名或地址（404）、请求没被接受（400，Gemini 的密钥错误也是这个）、服务商故障（5xx）、超时、回答格式不对。不显示服务商返回的原文，里面可能带密钥。Android 上原生端把超时和连不上分开报告。AI 设置里可以“测一测这个模型”：10 件 App 里真会用到的小事，用平时的检查来判，见 LEARNING_AGENTS。

0.7.0 更新（2026-12-22）：
- 填好密钥后点“自动找模型名”，直接向服务商要列表（OpenAI 系 `/models`、Anthropic `/v1/models`、Gemini `/v1beta/models`、Ollama `/api/tags`），去掉不能对话的，常用的小模型排前面。密钥只发给这家服务，要列表时还没有保存。
- 接通后马上按目标选词、定今天的主题，不用等第二天。
- “用了多少”显示次数和 token（服务商报的数）；App 不内置价格，填上单价才估算金额。
- 没填的轻量模型直接跳过，不再每次显示“已转主模型”。只有一个模型时，回答格式不对会要求重答一次。
- 输出上限从 2048 提到 8192 token，避免一次写十几个词条或会思考的模型被截断。
- 拍照识字会随请求带一张压缩过的图片，需要能看图的模型。
- 第 11 个 Agent：学习助手（coach），旧配置自动走主模型。“问 AI”页改成了和它对话。

点词与双击更新：点一下英文单词只读本机词典，不调用模型。双击句子会把这一句发给 translation Agent（默认轻量模型，失败回退主模型一次），译文存为 candidate 并在本机复用；“AI 语境讲解”和句子的“看不懂？拆开讲”需用户在面板里点击才发送。详见 LEARNING_AGENTS.md。

0.5.0 更新：增加背词规划 vocabulary_planner、阅读创作 reading_author，现共10个任务Agent，旧配置自动补齐到主模型。启用 AI 后进入练习，有备选新词时会在后台请求一次选词（没有可选的就不请求）；词书生成、阅读创作与阅读点词/点句已经直接接入页面和本机记录。发送内容、JSON校验与失败策略见 LEARNING_AGENTS.md。

2026-12-22 更新：入口是“设置 → AI 设置”。选服务商（DeepSeek、OpenAI、Anthropic、Gemini）会自动填好地址和格式，只需模型名和密钥；其他服务选“其他”，自己填格式和地址。点“连接”会保存并用翻译任务发一句 “Hello.” 实测，收不到回答会当场提示。多模型、任务分配和清除在“更多”里。自由提问的“AI 陪练”移到“更多练习 → 问 AI”。

0.4.0 更新：阅读讲解/回答反馈要求结构化 JSON：feedback、evidence_quote、uncertainty、next_task，引用必须来自输入，格式不符会触发主模型回退。其余 Agent 仍是文本任务。输出、模型 ID、提示版本和原输入保存为 candidate，可标记可疑反馈；学习备份包含这些个人记录，模型密钥仍不包含。

更新日期：2026-12-25；版本 0.8.0。

手机无需电脑后端，直接请求用户配置的模型服务。AI 默认关闭；本地词汇、阅读材料、评分、间隔调度与学习记录保持离线运行。没有内置模型，不打包旧 Gemma 文件。

## 配置步骤

1. 打开“设置 → AI 设置”，选服务商；选“其他”时再填 API 格式和基础地址。
2. 填模型名和密钥，点“连接”。
3. 可选：在“更多”里填写轻量模型或“添加模型”（最多 10 个），再给各 Agent 指定模型，点“保存更多设置”。
4. 首页点“跟 Lexis 说点什么”，或照常上课。

翻译、词汇提示和句子简化默认选择轻量模型；阅读讲解、材料生成、回答反馈、对话陪练和学习分析默认选择主模型。每个 Agent 都可重新指定，不限于两个模型。主模型尚未配置时不能启用 AI；轻量模型未填写时，任务会直接尝试主模型。

同一服务可配置多个模型名，也可混用不同服务与 API 格式。预设只包含服务商的公开接口地址，没有模型名或密钥；需自行填写可用账号和模型 ID。

## 支持的五种格式

| 配置格式 | 基础地址示例 | 自动拼接的请求路径 | 鉴权与响应 |
| --- | --- | --- | --- |
| OpenAI Chat / 兼容接口 | `https://api.openai.com/v1` | `/chat/completions` | Bearer；读取 choices.message.content |
| OpenAI Responses | `https://api.openai.com/v1` | `/responses` | Bearer；读取 completed/output message/output_text |
| Anthropic Messages | `https://api.anthropic.com` 或带 `/v1` | `/v1/messages` | x-api-key + anthropic-version；读取 text blocks |
| Gemini generateContent | `https://generativelanguage.googleapis.com` 或带 `/v1beta`/`/v1` | `/models/<model>:generateContent` | x-goog-api-key；读取 candidates/content/parts |
| Ollama Chat | `http://<本地服务地址>:11434` 或带 `/api` | `/api/chat` | 可选 Bearer；stream=false，读取 message.content |

Chat、Responses、Anthropic 和 Ollama 也支持填写完整请求 endpoint，避免重复拼接。Gemini 填版本基础地址，模型名填独立字段；兼容 `models/` 前缀。

生产服务默认要求 HTTPS。无密钥的 HTTP 需明确勾选“允许不加密的本地地址（不能带密钥）”；HTTP 传输文本不加密，不允许附带 API Key。Android 原生网关直接请求服务，不受浏览器 CORS 限制；浏览器使用 fetch，需要服务支持 CORS，也受混合内容限制。Ollama 位于电脑时仍需要那台电脑在线；若使用云端服务，则无需电脑。

当前为文本、非流式接口。尚未支持 Azure 的 api-key/api-version 参数、AWS 签名、OAuth、SSE、厂商的工具调用接口或音频。学习助手的工具由本机解析 JSON 执行，不依赖厂商接口。厂商宣称兼容但自行改变响应字段时可能被视为失败。

## 回退规则

一次请求的候选顺序是“该 Agent 指定的模型 → 主模型”，按模型配置 ID 去重，最多两次。专用模型出现以下问题时，自动把同一任务和输入交给主模型：

- 连接/网络失败，或 401、429、5xx 等非成功 HTTP 状态。
- 单个模型超过时限：一般 40 秒；写文章、和学习助手对话、测模型 60 秒；选词 75 秒；读照片和学习复盘 90 秒。Android 原生端的总截止比它早 5 秒，读取再早 10 秒，连接 10 秒。原生请求在自己的线程上执行，不占用所有插件共用的那条线程，等模型时朗读和提醒照常。
- JSON 无法解析、错误信封、空白或过大文本。
- Provider 声明拒绝、内容阻止或截断、未完成状态。
- 调用方提供的任务格式校验未通过。

只有一个可用模型时，回答格式不对会让它重答一次，网络错误和超时不重试；再次失败后提示 AI 暂不可用，不循环调用，不替换或删除本机学习记录。结果显示实际使用的模型，并标明是否已自动转主模型。

默认检查识别的是网络、协议和 Provider 声明的异常，无法保证识别语义上错误的翻译或事实幻觉。开放产出 rubric 与校准仍未完成，模型反馈不会修改 correctness、mastery 或 due date。

整句翻译只发这一句。其他任务还会带上学习计划、它记住的事和复盘记下的弱点；和学习助手聊天会带上进度，复盘会带上总出错的词、写错的答案和最近写的英文句子。每天的选词、定主题、写文章和复盘在后台自动发送。不会上传整个学习数据库。回退可能将同一输入发送到另一个服务，界面已明确说明。

## 密钥与配置

Android ModelGatewayPlugin 使用 Android Keystore 的 AES-GCM 密钥加密完整配置，再保存至 App 私有 SharedPreferences。读取设置只返回 hasKey，不把已保存密钥回传到 WebView。请求中由原生层添加鉴权；禁用重定向，避免把密钥带到另一个地址。响应最大 2 MiB，错误提示不显示 Provider 错误正文或密钥。

密钥留空仅在同一模型配置 ID 且基础地址不变时保留旧值；更换地址时清除旧密钥，需重新填写。可通过“更多 → 清除 AI 设置和密钥”整体重置，学习数据保留。卸载或清除应用数据会删除模型设置；不提供密钥备份或自动迁移。

浏览器配置和密钥只存在当前页面内存；刷新即失效。学习备份仍只含 IndexedDB 学习状态，不含模型配置或 API Key。

## 模块和验证

- `model-router.ts`：Agent 注册表、配置校验、五格式请求/响应适配、超时和回退。
- `model-connection.ts`：Android 原生网关与浏览器 transport、配置存取。
- `ModelSettingsPanel.tsx`：模型列表、每 Agent 路由和配置清除。
- `AiAssistantPanel.tsx`：手动任务、结果和回退状态。
- `ModelGatewayPlugin.java`：密钥加密、原生 HTTP、鉴权、边界与重定向控制。

9 项路由单元测试覆盖五格式、成功路径、专用模型、HTTP/异常输出、超时、禁用、非法配置和旧配置升级。Android API 36 模拟器通过实际本地 HTTP fixture：轻量 Chat 返回 429→主模型 Responses、五格式原生 endpoint、加密落盘、重启、密钥脱敏和更换地址清除旧密钥。没有使用用户密钥或付费云端账号；真实厂商账号接通仍需用户配置后验证。

```powershell
npm.cmd run test:models --prefix web
npm.cmd run test:android:models --prefix web
```

原生测试只允许专用 emulator- 设备，会覆盖并在结束时清除模型设置；不能对用户正常使用的模拟器数据运行。测试的本地服务/adb reverse 只用于验证，不是软件运行依赖。

## 协议参考

本轮核对各厂商官方文档（2026-10-09）：

- OpenAI Chat Completions：`https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create`
- OpenAI Responses：`https://developers.openai.com/api/reference/resources/responses/methods/create`
- Anthropic Messages：`https://platform.claude.com/docs/en/api/messages`
- Gemini：`https://ai.google.dev/api/generate-content`
- Ollama：`https://docs.ollama.com/api/chat`
