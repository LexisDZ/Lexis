"""voices_pick.py - chooses by measuring, because nobody who wrote this can hear: a speech recogniser writes down what each take says, the speaker model says how alike two takes are, and pitch and pace are counted.
usage: python voices_pick.py voice <Base folder> <ASR folder> <out>      one voice for each character out of <out>/design -> <out>/voice.json
       python voices_pick.py lines <Base folder> <ASR folder> <out>      one take of every line out of <out>/try -> <out>/<who>-<line>.wav, 48 kHz mono, which is what the scores read
Needs `pip install qwen-tts` and `pip install --no-deps qwen-asr` (the two ask for different versions of the same package). ASR: Qwen3-ASR-0.6B, Apache-2.0.
It says whether the words are there, not whether they sound good. Let somebody listen before a film goes out."""
import json, sys, types, warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np

warnings.filterwarnings('ignore'); sys.path.insert(0, str(Path(__file__).resolve().parent))
from voices import LINES, SCRIPT, loudness, save
# The middle pitch of each of them, in hertz. Voices made from a description come out a third too high, and then a whole film of them is hard to bear.
PITCH = {'deepseek': 320, 'claude': 235, 'gpt': 195, 'qwen': 285, 'kimi': 320, 'glm': 295, 'gemini': 345, 'grok': 325}
# What sounds the same counts as the same: a recogniser has to guess between them.
SAME = str.maketrans({'它': '他', '她': '他', '议': '意', '宜': '意', '在': '再', '得': '的', '啦': '了', '潮': '朝', '男': '难', '素': '肃'})
plain = lambda text: ''.join(c for c in text.lower() if c.isalnum()).translate(SAME); syllables = lambda text: len(text) / 3.2 if text.isascii() else len(plain(text))

def shape(path):
    """how long it is without the silence around it, the longest pause, the middle pitch and how much the pitch moves"""
    import librosa, soundfile as sf
    x, sr = sf.read(path); e = loudness(x, sr); on = np.flatnonzero(e > e.max() - 36); a, b = on[0], on[-1]; gaps = np.diff(np.flatnonzero(e[a:b + 1] > e.max() - 30)); f, _, _ = librosa.pyin(librosa.resample(x, orig_sr=sr, target_sr=16000), fmin=90, fmax=650, sr=16000, frame_length=1024); v = f[~np.isnan(f)]
    return {'seconds': (b - a) / 100, 'pause': float(gaps.max() / 100) if len(gaps) else 0., 'pitch': float(np.median(v)) if len(v) > 3 else 0., 'move': float(np.std(12 * np.log2(v / np.median(v)))) if len(v) > 3 else 0.}

def listen(files, texts, base, ear):
    """every take with what is heard on it, whose voice it is, and its shape"""
    import librosa, torch
    sys.modules['nagisa'] = types.ModuleType('nagisa')                                             # only wanted for Japanese
    from qwen_asr import Qwen3ASRModel
    asr = Qwen3ASRModel.from_pretrained(ear, dtype=torch.bfloat16, device_map='cuda:0', max_inference_batch_size=48, max_new_tokens=64); heard = [one.text for one in asr.transcribe(audio=[str(f) for f in files], language=['English' if t.isascii() else 'Chinese' for t in texts])]; del asr; torch.cuda.empty_cache()
    from qwen_tts import Qwen3TTSModel
    tts = Qwen3TTSModel.from_pretrained(base, device_map='cuda:0', dtype=torch.bfloat16, attn_implementation='sdpa').model; sr = tts.speaker_encoder_sample_rate; who = []
    for f in files: x, _ = librosa.load(f, sr=sr); e = tts.extract_speaker_embedding(audio=x, sr=sr).float().cpu().numpy(); who.append(e / np.linalg.norm(e))
    with ProcessPoolExecutor(8) as pool: shapes = list(pool.map(shape, files, chunksize=8))
    return [{'file': f, 'who': f.parent.name.split('-')[0], 'key': f.stem, 'text': t, 'heard': h, 'voice': e, 'right': plain(t) == plain(h), **s} for f, t, h, e, s in zip(files, texts, heard, who, shapes)]

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); step, base, ear, out = sys.argv[1], sys.argv[2], sys.argv[3], Path(sys.argv[4]); text_of = {(who, key): text for who, lines in LINES.items() for key, text in lines}
    files = [f for f in sorted((out / ('design' if step == 'voice' else 'try')).glob('*/*.wav')) if (f.parent.name.split('-')[0], f.stem) in text_of]; takes = listen(files, [text_of[f.parent.name.split('-')[0], f.stem] for f in files], base, ear); chosen = {}
    # seconds until somebody else speaks, less a breath
    free = {(who, a['key']): (b['at'] - a['at']) / 2 - .4 for a, b in zip(SCRIPT, SCRIPT[1:]) for who in (LINES if a['who'] == 'all' else [a['who']])}
    for who in LINES:
        own = [t for t in takes if t['who'] == who and t['right'] and not t['text'].isascii()]
        if not own: continue
        middle = np.mean([t['voice'] for t in own], 0); middle /= np.linalg.norm(middle); pitch = PITCH[who] if step == 'voice' else np.median([t['pitch'] for t in own if t['seconds'] > 1]); pace = lambda t: syllables(t['text']) / max(t['seconds'], .1)
        if step == 'voice':                                                     # a line of two seconds and more that is typical of her, at her pitch, neither rushed nor slow: whoever repeats it repeats its pace as well
            best = min((t for t in own if t['seconds'] >= 1.9), key=lambda t: .5 * abs(12 * np.log2(t['pitch'] / pitch)) + .5 * abs(t['move'] - 3.6) + 1.2 * abs(pace(t) - 4.6) - 200 * (t['voice'] @ middle) - .5 * min(t['seconds'], 3.5)); chosen[who] = best['file'].relative_to(out).as_posix(); print(f"{who:9} {chosen[who]}  {best['pitch']:.0f} Hz, {pace(best):.1f} syllables a second"); continue
        for key, text in LINES[who]:
            # Whose voice it is comes before how long it takes: the owner heard the one short line that did not sound like her.
            good = [t for t in takes if t['who'] == who and t['key'] == key and t['right']]
            if not good: print(f'{who}-{key}: nobody says "{text}"; heard:', *{t['heard'] for t in takes if t['who'] == who and t['key'] == key}); continue
            room = free.get((who, key), 9); whole = not text.isascii(); best = min(good, key=lambda t: -60 * (t['voice'] @ middle) + .45 * (far := abs(12 * np.log2(max(t['pitch'], 60) / pitch))) + (400 * max(0, .988 - t['voice'] @ middle) + 1.2 * max(0, far - 2.5) if whole and t['seconds'] >= 1 else 0) + .8 * max(0, pace(t) - 5.2) + .8 * max(0, 3.4 - pace(t)) + 9 * max(0, t['seconds'] - room) + 3 * max(0, t['pause'] - .65) + .5 * max(0, 2.2 - t['move']) + .4 * max(0, t['move'] - 5.5))
            import soundfile as sf
            x, sr = sf.read(best['file']); save(out / f'{who}-{key}.wav', x, sr)
            if best['seconds'] > room: print(f"{who}-{key}: {best['seconds']:.2f} s, {room:.2f} s would be comfortable; move the next line in write.py")
    if step == 'voice': (out / 'voice.json').write_text(json.dumps(chosen, indent=1), 'utf-8')
