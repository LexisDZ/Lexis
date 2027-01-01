"""voices.py - the eight characters speak. First a voice is made up from a description, many times over; voices_pick.py keeps one of these for each character; then that one voice says every line.
Qwen3-TTS 1.7B (Apache-2.0), VoiceDesign for the first step and Base for the second. Nobody's voice is copied: what Base repeats is a voice VoiceDesign has made up.
usage: python voices.py design <VoiceDesign folder> <out> [how many] [who,who] [line,line]      <out>/design/<who>-<n>/<line>.wav
       python voices.py say <Base folder> <out> [how many] [who,who] [line,line]                <out>/try/<who>-<n>/<line>.wav, with the voices named in <out>/voice.json
Needs `pip install qwen-tts` and a graphics card with 6 GB free. Takes that are there already are left alone.
Until 2027 every line was made from the description alone. That gave a slightly different person each time, and lines that were too long had been sped up; the owner heard both.
So: one voice for each of them, and a line that does not fit is said again or gets more time in the script. Nothing is stretched."""
import json, sys, wave
from pathlib import Path
import numpy as np

VOICES = {
    'deepseek': '十五六岁的少女声，元气清亮，带一点懒洋洋的鼻音，语速稍快，说话直来直去、有点耍赖，活泼搞笑，像动画里的吃货女仆。吐字清晰，说英语时发音标准自然。',
    'claude': '二十岁出头的知性女声，端庄温和，吐字清晰，中音，温润有书卷气，语速稍快，语气一本正经，说英语时发音标准自然。',
    'gpt': '三十岁左右的御姐音，低沉的女中音，冷静、有磁性，气息很稳，语调平，干脆利落。吐字清晰，说英语时发音标准自然。',
    'qwen': '二十岁左右的大家闺秀，声音甜润明亮，从容大方，说到自己时自信又俏皮，语速快。吐字清晰，说英语时发音标准自然。',
    'kimi': '十七八岁的少女，声音空灵清澈，兴奋、眼睛发亮的语气，语速稍快。吐字清晰，说英语时发音标准自然。',
    'glm': '二十岁左右的女声，音色偏甜带一点沙，笑着说话，语气狡黠，像在市集上吆喝推销，语速稍快。吐字清晰，说英语时发音标准自然。',
    'gemini': '十七八岁的女孩，清脆响亮的高音，普通话标准，吐字清晰有力，得意洋洋，笑着说话。说英语时发音标准自然。',
    'grok': '十八九岁的少女，音色明亮，带一点沙，嘴快、得意、坏笑着说话，像动画里爱抬杠的小恶魔，语速快。吐字清晰，说英语时发音标准自然。',
}
# Lines with a description of their own: what the learner wrote about her has just changed; an English word her usual manner swallows.
MOOD = {('grok', 'word'): '十八九岁的少女，音色明亮清脆，得意地笑着，用标准的美式英语清清楚楚地说这两个词，每个辅音都咬准。', ('deepseek', 'tsun'): '十五六岁的少女声，清亮，傲娇，别过脸去、嘴硬、有点害羞地说话，先哼一声，语速稍快。吐字清晰。'}
LINES = {
    'deepseek': [('drop', '不装啦！'), ('joke', '我先去吃饭，背完叫我！'), ('word', 'Rice!'), ('come', '点一下，我就来！'), ('tell', '吃得多，肚子圆。'), ('tsun', '哼，才不是特意教你的。'), ('all', '背单词啦！')],
    'claude': [('calm', '以上，很严肃。'), ('joke', "You're absolutely right!"), ('word', 'Precisely.'), ('all', '背单词啦！')],
    'gpt': [('joke', '接住你，不代表喜欢你。'), ('word', 'Disclaimer.'), ('tell', '是动词。不代表总是。'), ('all', '背单词啦！')],
    'qwen': [('joke', '来人，看茶！本小姐买单。'), ('word', 'My treat!'), ('all', '背单词啦！')],
    'kimi': [('joke', '长文？交给我！'), ('word', 'Encore!'), ('all', '背单词啦！')],
    'glm': [('joke', '今天不涨价，快背！'), ('word', 'Sold out!'), ('all', '背单词啦！')],
    'gemini': [('joke', '陛下，极其英明喵！'), ('word', 'Extremely!'), ('all', '背单词啦，喵！')],
    'grok': [('joke', '真的假的？我查了，假的！'), ('word', 'Fact check!'), ('tell', '又搞混？看好了！'), ('all', '背单词啦！')],
}
# The third film is nothing but talk: its lines stand in its script. What everybody says, everybody is asked for.
SCRIPT = json.loads((Path(__file__).resolve().parent.parent / 'court' / 'script.json').read_text('utf-8'))['lines']
for one in SCRIPT:
    for who in (LINES if one['who'] == 'all' else [one['who']]):
        if one['key'] not in dict(LINES[who]): LINES[who].append((one['key'], one['text']))
MOOD.update({('gemini', k): '十七八岁的女孩，清脆响亮的高音，像宫里的总管高声通报，把每个字拉长，喜气洋洋。普通话标准，吐字清晰有力。' for k in ('g1', 'g8')})
MOOD.update({('grok', k): '十八九岁的少女，音色明亮清脆，得意洋洋，咬字清清楚楚，每个字都说完整，普通话标准，语速稍快。' for k in ('k4', 'me', 'long')}); MOOD[('grok', 'k2')] = '十八九岁的少女，音色明亮，坏笑着，不紧不慢地说话，声音不高，咬字清清楚楚，普通话标准。'; MOOD[('grok', 'k5')] = MOOD['grok', 'word']; MOOD[('glm', 'z4')] = '二十岁左右的女声，音色偏甜，像酒店前台一样礼貌、微笑着，用标准清楚的英语说话。'; MOOD[('gpt', 'p8')] = '三十岁左右的御姐音，低沉的女中音，面无表情，很不情愿，小声学了一声猫叫。'

def loudness(x, sr, step=.01): n = int(sr * step); x = x[:len(x) // n * n].reshape(-1, n); return 20 * np.log10(np.sqrt((x ** 2).mean(1)) + 1e-7)
def trimmed(x, sr, below=-38):
    e = loudness(x, sr); on = np.flatnonzero(e > e.max() + below)
    if not len(on): return x
    a, b = max(0, on[0] - 3) * sr // 100, min(len(e), on[-1] + 9) * sr // 100; y = x[a:b].copy(); k = sr // 100; y[:k] *= np.linspace(0, 1, k); y[-3 * k:] *= np.linspace(1, 0, 3 * k); return y
def save(path, x, sr):
    n = int(round(len(x) * 48000 / sr)); y = np.fft.irfft(np.fft.rfft(x, len(x)), len(x)) if sr == 48000 else np.interp(np.arange(n) * sr / 48000, np.arange(len(x)), x)
    if sr != 48000: size = 1 << int(np.ceil(np.log2(len(x) + 4096))); half = np.fft.rfft(x, size); up = np.zeros(size * 48000 // sr // 2 + 1, complex); up[:len(half)] = half; y = np.fft.irfft(up)[:n] * 48000 / sr
    y = y / max(1e-6, abs(y).max()) * .89
    with wave.open(str(path), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes((y * 32767).astype('<i2').tobytes())

if __name__ == '__main__':
    import torch
    from qwen_tts import Qwen3TTSModel
    step, folder, out, tries, only = sys.argv[1], sys.argv[2], Path(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 6, sys.argv[5].split(',') if len(sys.argv) > 5 else list(VOICES); lines = sys.argv[6].split(',') if len(sys.argv) > 6 else None
    model = Qwen3TTSModel.from_pretrained(folder, device_map='cuda:0', dtype=torch.bfloat16, attn_implementation='sdpa'); tongue = lambda text: 'English' if text.isascii() else 'Chinese'
    for who in only:
        mine = [(k, t) for k, t in LINES[who] if not lines or k in lines]
        if step == 'say':
            import librosa
            take = json.loads((out / 'voice.json').read_text('utf-8'))[who]; x, rate = librosa.load(out / take, sr=24000); own = model.create_voice_clone_prompt(ref_audio=(np.r_[x, np.zeros(rate * 35 // 100)], rate), ref_text=dict(LINES[who])[Path(take).stem])
        for n in range(tries):
            torch.manual_seed((77 if step == 'say' else 1000 + 16 * n) + n); to = out / ('try' if step == 'say' else 'design') / f'{who}-{n}'; to.mkdir(parents=True, exist_ok=True); todo = [(k, t) for k, t in mine if not (to / f'{k}.wav').exists()]
            for at in range(0, len(todo), 8):                                    # more at a time does not fit into 8 GB
                part = todo[at:at + 8]; texts, tongues = [t for _, t in part], [tongue(t) for _, t in part]
                wavs, sr = model.generate_voice_clone(text=texts, language=tongues, voice_clone_prompt=own, non_streaming_mode=True, max_new_tokens=220) if step == 'say' else model.generate_voice_design(text=texts, language=tongues, instruct=[MOOD.get((who, k), VOICES[who]) for k, _ in part])
                for (key, _), x in zip(part, wavs): save(to / f'{key}.wav', trimmed(np.asarray(x, float), sr, -42), sr)
        print(who, step, len(mine) * tries, 'takes', flush=True)
