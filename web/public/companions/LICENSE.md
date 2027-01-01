# 角色图片的来源与协议

这个文件夹里的图片**不属于 Lexis 的代码，也不适用 Lexis 的开源协议**。它们是社区同人作品，按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) 使用：

- **署名**：保留下面的作者和链接；
- **不能商用**：不能随收费的版本或商业授权一起提供；
- **相同方式共享**：改过的图也要用同样的协议分享。

做不带这些图的版本：构建时设 `LEXIS_COMPANIONS=off`，图片和“形象”设置都会去掉。

## 谁做的

| 图片 | 作者与来源 | 协议依据 |
|---|---|---|
| `*/full.webp`（立绘） | [ZipZipPipe](https://space.bilibili.com/4168597)（[Pixiv](https://www.pixiv.net/users/18604994)），取自 [lmy414/ai-girl-stickers](https://github.com/lmy414/ai-girl-stickers) 收录的原图，提交 `a1a025b` | DeepSeek 娘：作者在主页公告和[视频简介](https://www.bilibili.com/video/BV1tE9XBbErS/)写明“依 CC BY-NC-SA 4.0 非商业使用，二创同协议授权”。其余七位：作者在[视频简介](https://www.bilibili.com/video/BV1bARXBYEZz/)说“我的图都是开源的”，可以拿去再创作，没有写明标准协议；这里一律按更严的 CC BY-NC-SA 4.0 对待 |
| `*/face/*.webp`（八种表情） | lmy414 按 ZipZipPipe 的原画用 AI 补全，[lmy414/ai-chan-sheets](https://github.com/lmy414/ai-chan-sheets)，提交 `43df3e7` | 该仓库声明其补全部分为 CC BY-NC-SA 4.0 |
| `*/q/*.webp`、`*/m/*.webp`（Q 版和当图标用的小人），以及安卓桌面图标 `android/offline/app/src/companions/res` | [CrossPet](https://github.com/lokicorvus/crosspet)（lokicorvus 和贡献者），按下面的设定用 AI 生图工具重绘，提交 `397864f` | 该仓库 `characters/LICENSE.md` 声明为 CC BY-NC-SA 4.0 |

角色设定：

- **DeepSeek 娘**（社区昵称“蓝色大肥鱼”）：原型“溟月”由[上善无形](https://space.bilibili.com/4456176)创作，CC BY-NC-SA 4.0；女仆装鲸鱼娘由 ZipZipPipe 二创。
- **GPT 娘、千问大小姐、Kimi、GLM、Grok 娘**：ZipZipPipe。
- **Claude 娘、哈基米（Gemini）**：立绘出自 ZipZipPipe；CrossPet 把 Q 版的设定记为社区流行的形象。

## 改了什么

`web/scripts/build-companions.py`：立绘和表情去掉白底，Q 版直接缩小，桌面图标截取头部、配上底色，全部转成 WebP。没有重画。应用里的人设和台词是 Lexis 自己写的，不来自上面的项目。

## 宣传片

三支宣传片里有这些形象，画面里写了作者和协议。含这些形象的成片同样按 CC BY-NC-SA 4.0 使用，不能用在商业宣传里；需要商用时，用不含这一段的版本。片中的声音由 Qwen3-TTS（Apache-2.0）按文字描述生成，没有模仿真人。

## 说明

DeepSeek、Claude、GPT、ChatGPT、Grok、Qwen、千问、Kimi、GLM、Gemini 是各自公司的商标。这些形象是非官方同人作品，与深度求索、Anthropic、OpenAI、xAI、阿里巴巴、月之暗面、智谱、Google 无关，也不代表它们认可本应用。

如果你是作者，希望改正署名或撤下图片，请到 Lexis 的 GitHub 仓库提 Issue。
