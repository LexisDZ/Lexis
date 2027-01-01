# 朗读的声音

英文由应用自带的小模型 Paradee 8M 朗读，在手机（或浏览器）里生成，不联网。它读不了时换成系统语音。中文意思一直用系统语音。

## 来源与许可

| 文件（web/public/voice） | 来源 | 许可 |
| --- | --- | --- |
| paradee_int8.onnx（8,462,503 字节，SHA256 f68ed87562d040693dd0dd34e99c11b35ca24294e2149b840503bd1f25a2199f） | [Paradee-8M v1.3](https://huggingface.co/sahilmahendrakar/Paradee-8M-v1.3)，声音学自 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)，未改动 | Apache-2.0 |
| voice.json | 上面那个仓库的 config.json，只留用到的字段 | Apache-2.0 |
| gb.txt、us.txt | [misaki 0.9.4](https://github.com/hexgrad/misaki) 的英音、美音词典，缺的词用 ECDICT 音标补，一些人名手写 | Apache-2.0、MIT |
| gb-letters.txt、us-letters.txt | 从上面两份词典统计出来：每个字母在什么邻居旁边读什么音 | 同上 |
| ort.js、ort-wasm.js、ort-wasm.wasm（构建时从 node_modules 复制，不提交） | ONNX Runtime Web 1.31.1 | MIT |

全文在 web/public/voice/LICENSES.txt，随应用发布。没有用 eSpeak NG：它是 GPL-3.0，会挡住以后另外授权。

重建词典：`node web/scripts/build-pronunciation.mjs <解开的 misaki-0.9.4-py3-none-any.whl>`。加 `--test gb` 只做检验，不写文件。

## 怎么工作

```text
practice/audio.ts（speakText / speakToEnd / useReadAloud，各屏幕只用这三个）
  → lib/voice.ts（选哪种声音、分段、播放、提前生成）
  → src/voice/worker.ts（Web Worker：查存好的声音 → 文字转音标 → 模型 → 修整 → 存）
       pronounce.ts（词典、拆词、同形异音、数字）  spelling.ts（按拼写推测）  ipa.ts（普通音标转模型符号）
  → 不行就 systemSpeaks（Android TTS / Web Speech）
lib/voice-ahead.ts（接下来要背的词和例句）   lib/word-sounds.ts（词典没有的词，问一次用户接的模型）
```

- Worker 由 `web/scripts/prepare-voice.mjs` 转成普通 JS 放进 public/voice，`dev` 和 `build` 会自动运行它；它也核对模型文件的 SHA256。
- 单线程运行：多线程需要跨源隔离的响应头，安卓外壳和普通静态服务器都不发。
- 生成好的单词和句子存在单独的 IndexedDB（lexis-voice），最多 500 段，最久没用的先删。它不在学习记录里，也不进备份。改了模型、词典或规则，要把 worker.ts 里的 VERSION 加一，否则会继续放旧的声音。
- 提前生成的顺序：今天挑好的新词、一天内到期的词、最近加进词库还没背的词，共 60 个，连同例句。安卓上打开几秒后就开始；浏览器里要先听过一次才开始，因为那里要下载约 35 MB。
- 应用切到后台三分钟后关掉 Worker，把内存还回去。连续两次生成失败就改用系统语音，直到下次启动。

## 一个词怎么定读音

1. 词典：英音约 20 万条，美音约 18.7 万条，规则变化（-s、-ed、-ing、's）自动推出。
2. 拆词：roommate = room + mate，unfollowable = un + follow + able。
3. 用户接的模型：只在词典没有、也拆不开时，把这个词发过去问一次怎么拆、怎么读（英音和美音的 IPA）。本机检查通过才采用：拆出的部分拼起来要正好是这个词，每部分都在词典里；音标符号要合法，并且这些字母发得出这些音。结果存在本机。没接模型就跳过这一步。
4. 单独一个词还是没有读音：用系统语音，并在查词面板和词库里说明。系统语音也没有，才按拼写推测，并说明是推测的。句子里的陌生词（多半是人名）直接按拼写推测，免得一句话中途换声音。

同形异音词（record、use、live、close、read……）按前后的词判断；单独读一个词时，按它的例句判断。

## 检验（2026-12-27）

- 自带的 4877 个词、4877 条例句、216 段短文，英音和美音都不需要推测；用到的符号模型都认识。
- 按拼写推测：留出 1.5% 的词典词不参与统计，英音完全读对 59.6%，不计重音 67.0%；美音 54.7%、61.8%。所以它只当最后一步。
- 模型所给音标的检查：词典里真实的读音 99.3% 能通过，随机换成另一个词的读音还有 6.8% 会通过，所以它只能挡住明显的错。
- 自带例句和短文里的同形异音词逐条看过一遍，按看出的错改了规则。没有人工逐词核对词典。
- 速度：电脑浏览器里一个单词约 0.07 秒，一句约 0.13 秒。模拟器（WebView 133）第一次 1.3 秒（含读入模型），之后一个单词约 0.2 秒，一句约 0.45 秒。没有在实体手机上量过。
- 单个很短的词是 Kokoro 自己承认的弱项，Paradee 学自它，也要留意。
