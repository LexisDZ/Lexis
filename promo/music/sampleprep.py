"""sampleprep.py - turns the recorded samples (read only) into the tuned, evened, trimmed cache that orchestra.py plays.

Run once:  python -I sampleprep.py     (one to two minutes on many cores)
Writes cache/<instrument>_<articulation>_<layer>_<rr>_<key>.npy (48 kHz float32 stereo, exactly on an A=440 semitone),
cache/index.json (what the player needs) and cache/report.txt (name against measured pitch, gains, noise).
"""
import sys, os, site
sys.path.append(site.getusersitepackages())
import numpy as np, struct, glob, re, json
from numpy.fft import rfft, irfft, fft, ifft, rfftfreq, fftfreq

HERE = os.path.dirname(os.path.abspath(__file__))
SAMPLES = os.path.join(HERE, 'samples')
CACHE = os.path.join(HERE, 'cache')
SR = 48000
VERSION = 11

# ---------------------------------------------------------------- wav and small DSP helpers
def read_wav(path):
    """Any PCM (8/16/24/32 bit) or float wav -> (float64 array [samples, channels], rate)."""
    b = open(path, 'rb').read()
    if b[:4] != b'RIFF' or b[8:12] != b'WAVE': raise ValueError('not a wav: ' + path)
    i, fmt, d = 12, None, b''
    while i + 8 <= len(b):
        cid, sz = b[i:i+4], struct.unpack('<I', b[i+4:i+8])[0]
        if cid == b'fmt ':
            tag, ch, sr, _, _, bits = struct.unpack('<HHIIHH', b[i+8:i+24]); fmt = (tag, ch, sr, bits)
            if tag == 0xFFFE: fmt = (struct.unpack('<H', b[i+32:i+34])[0], ch, sr, bits)
        elif cid == b'data': d = b[i+8:i+8+sz]
        i += 8 + sz + (sz & 1)
    tag, ch, sr, bits = fmt
    if tag == 3: x = np.frombuffer(d, '<f4' if bits == 32 else '<f8').astype(float)
    elif bits == 16: x = np.frombuffer(d[:len(d)//2*2], '<i2') / 32768.
    elif bits == 24:
        a = np.frombuffer(d[:len(d)//3*3], np.uint8).reshape(-1, 3).astype(np.int32)
        x = ((a[:, 0] << 8) | (a[:, 1] << 16) | (a[:, 2] << 24)) / 2147483648.
    elif bits == 32: x = np.frombuffer(d[:len(d)//4*4], '<i4') / 2147483648.
    else: x = (np.frombuffer(d, np.uint8).astype(float) - 128) / 128.
    return x[:len(x)//ch*ch].reshape(-1, ch), sr

def _smooth_numbers(limit=12_000_000):
    out = [1]
    for p in (2, 3, 5, 7):
        new = []
        for v in out:
            while v <= limit: new.append(v); v *= p
        out = new
    a = np.array(sorted(out)); return a[a % 2 == 0]
SMOOTH = _smooth_numbers()
def fast_len(n): return int(SMOOTH[np.searchsorted(SMOOTH, n)])

def resample(x, r, gains=None):
    """x [n, ch] played so that it becomes r times as long (r = out rate / in rate / pitch factor). Exact band limited
    (whole-signal FFT). gains: list of functions of frequency in output Hz at 48 kHz; returns one array per function."""
    n = len(x); pad = 2048
    c = SMOOTH[np.searchsorted(SMOOTH, n + pad):][:400]
    o = SMOOTH[np.clip(np.searchsorted(SMOOTH, c * r), 1, len(SMOOTH) - 1)]; o2 = SMOOTH[np.clip(np.searchsorted(SMOOTH, c * r), 1, len(SMOOTH) - 1) - 1]
    o = np.where(abs(o2 - c * r) < abs(o - c * r), o2, o); err = abs(o / c / r - 1)
    ok = np.where(err < 2e-5)[0]
    if len(ok): Ni, No = int(c[ok[0]]), int(o[ok[0]])
    else: Ni = int(c[0]); No = 2 * int(round(Ni * r / 2))
    X = rfft(x, Ni, axis=0); m = min(len(X), No // 2 + 1); Y = np.zeros((No // 2 + 1, x.shape[1]), complex); Y[:m] = X[:m]
    if No > Ni: Y[m-1] = 0
    fr = np.arange(No // 2 + 1) * (SR / No); L = int(np.ceil(n * r)); res = []
    for g in (gains or [None]):
        Z = Y if g is None else Y * g(fr)[:, None]
        res.append(irfft(Z, No, axis=0)[:L] * (No / Ni))
    return res if gains else res[0]

KB = (([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]), ([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]))
def k_response(fr):
    z = np.exp(-2j * np.pi * fr / SR); H = 1
    for b, a in KB: H = H * (b[0] + b[1]*z + b[2]*z*z) / (a[0] + a[1]*z + a[2]*z*z)
    return H
def k_weight(x):
    n = fast_len(len(x) + 4800); return irfft(rfft(x, n, axis=0) * k_response(rfftfreq(n, 1/SR))[:, None], n, axis=0)[:len(x)]
def db(p): return 10 * np.log10(np.maximum(p, 1e-20))
def env(x, h):
    """mean square per hop of h samples (channels summed)"""
    n = len(x) // h; return (x[:n*h]**2).sum(1).reshape(n, h).mean(1)
def box(a, w):
    """centred moving average, edges by shrinking"""
    w = max(1, int(w)) | 1; c = np.r_[0, np.cumsum(a)]; i = np.arange(len(a)); lo = np.maximum(i - w//2, 0); hi = np.minimum(i + w//2 + 1, len(a))
    return (c[hi] - c[lo]) / (hi - lo)
def ramp(n): return .5 - .5 * np.cos(np.pi * (np.arange(n) + .5) / n)

# ---------------------------------------------------------------- pitch
def measure_pitch(x, sr, struck=False, near=None):
    """Sounding pitch from the audio alone: (midi as float, sureness 0..1). Harmonic comb over all semitones, then the power
    centroid of each partial. For struck strings the partials are read against f*h*sqrt(1+B h^2)."""
    if x.ndim == 1: x = x[:, None]
    x = x[:9 * sr]; n = len(x); N = 1 << int(np.ceil(np.log2(max(n * 2, 1 << 18))))
    P = (abs(rfft(x * np.hanning(n)[:, None], N, axis=0))**2).sum(1); df = sr / N
    lf = np.arange(24 * 100, 5000 * 0 + 13500) / 100.           # 1 cent grid, midi 24..135
    f = 440 * 2**((lf - 69) / 12); q = np.minimum(f / df, len(P) - 2); i = q.astype(int); S = db(P[i] * (1 - q + i) + P[i+1] * (q - i))
    S -= S.max(); bg = np.array([np.percentile(S[max(0, k-300):k+300], 30) for k in range(0, len(S), 50)]); bg = np.interp(np.arange(len(S)), np.arange(0, len(S), 50), bg)
    sal = np.clip(S - np.maximum(bg + 6, -65), 0, 40)
    m = 30; pk = np.max(np.lib.stride_tricks.sliding_window_view(np.pad(sal, m), 2*m+1), 1); en = 10**(S/20)
    ce = np.r_[0, np.cumsum(en)]; tot = ce[-1]
    best = []
    for k in (range(21, 110) if near is None else (near,)):
        for d in ((-.4, -.2, 0, .2, .4) if near is None else np.arange(-.8, .81, .1)):
            s, w, ex = 0, 0, 0
            for h in range(1, 21):
                p = k + d + 12 * np.log2(h)
                if p > 134: break
                j = int(round((p - 24) * 100))
                if j < 0: continue
                wt = 1 / h**(.35 if near is None else 1) if h <= 12 else 0; s += wt * pk[j]; w += wt
                a = int(j - 35 / (1 + h * .12)); b = int(j + 35 / (1 + h * .12)); ex += ce[min(b, len(ce)-1)] - ce[max(a, 0)]
            if w: best.append((s / w * (ex / tot)**.7, k + d))
    best.sort(reverse=True); k0 = best[0][1]
    other = [b for b in best if abs(b[1] - k0) > .7]; sure = 1 - (other[0][0] / best[0][0] if other else 0)
    if near is not None: j = int(round((k0 - 24) * 100)); m = 30; sure = float(max(sal[max(0, j-m):j+m].max(), sal[j+1200-m:j+1200+m].max() if j + 1230 < len(sal) else 0))  # dB of the note itself above its surroundings
    # refine
    mid = k0; f0 = 440 * 2**((mid - 69) / 12)
    for wide in ((70, 45, 35) if near is None else (30, 30, 30)):
        hs, dv, wt = [], [], []
        for h in range(1, 13):
            c = f0 * h
            if c * 1.05 > min(sr/2, 9000): break
            w = wide if h * f0 > 60 else wide * 1.5
            a, b = int(c * 2**(-w/1200) / df), int(c * 2**(w/1200) / df) + 2
            p = P[a:b]
            if len(p) < 5: continue
            fl = np.percentile(p, 20); pp = np.maximum(p - fl, 0)
            if struck:                                           # line spectrum: the peak itself
                j = int(np.argmax(p)); 
                if j in (0, len(p)-1): continue
                y = np.log(p[j-1:j+2] + 1e-30); fc = (a + j + .5 * (y[0] - y[2]) / (y[0] - 2*y[1] + y[2])) * df
            else: fc = (pp * np.arange(a, b)).sum() / pp.sum() * df
            hs.append(h); dv.append(1200 * np.log2(fc / c)); wt.append(np.sqrt(p.max()))
        if not hs: break
        hs, dv, wt = map(np.array, (hs, dv, wt)); ok = wt > wt.max() * 10**(-32/20); hs, dv, wt = hs[ok], dv[ok], wt[ok]**.7
        if struck and len(hs) >= 4:
            for _ in range(4):                                   # cents = c0 + 865.6*B*h^2, robust
                A = np.c_[np.ones(len(hs)), hs**2.]; W = wt[:, None]; so = np.linalg.lstsq(A * W, dv * wt, rcond=None)[0]; so[1] = np.clip(so[1], 0, 3)
                e = abs(dv - A @ so); wt = wt / (1 + (e / 4)**2)
            low = hs <= 4; sh = so[0] + so[1] * (np.sum((hs**2 * wt)[low]) / max(np.sum(wt[low]), 1e-9) if low.any() else 0)   # what the ear takes from the low partials
        else:
            o = np.argsort(dv); cw = np.cumsum(wt[o]); med = dv[o][np.searchsorted(cw, cw[-1] / 2)]; g = wt * (abs(dv - med) < 25); sh = (dv * g).sum() / g.sum()
        f0 *= 2**(sh / 1200)
    return 69 + 12 * np.log2(f0 / 440), float(sure)

def short_pitch(x, sr, key):
    """Short and plucked notes: for a tenth of a second hammering body and string argue, then the pitch settles. -> cents from key: the
    weighted median of the momentary frequency of the first partials between 0.04 and 0.45 s after the attack, louder moments counting more"""
    L = db(env(x, int(.005 * sr))); hit = int(np.argmax(L > L.max() - 3)) * .005; m = x.mean(1) if (x.mean(1)**2).sum() > .1 * (x**2).mean(1).sum() else x[:, 0]
    m = m[:int((hit + 1.2) * sr)]; n = fast_len(len(m) + int(.3 * sr)); X = rfft(m, n); f0 = 440 * 2**((key - 69) / 12); C, W = [], []; M = fast_len(int(400 * n / sr) + 2); ra = M * sr / n
    for h in range(1, 13):
        f = h * f0
        if f > 7000: break
        w = float(np.clip(.045 * f, 9, min(.5 * f0, 150))); k0 = int(round(f * n / sr)); q = int(w * n / sr); k = np.arange(-q, q + 1); Z = np.zeros(M, complex); Z[k % M] = X[k0 + k] * (.5 + .5 * np.cos(np.pi * k / q)); a = ifft(Z)
        z = a[1:] * np.conj(a[:-1]); c = 1200 * np.log2(np.maximum(k0 * sr / n + np.angle(z) * ra / 2 / np.pi, 1) / f); t = (np.arange(len(z)) + .5) / ra - hit; u = (t > .04) & (t < .45)
        C.append(c[u]); W.append(abs(z[u])**.3 * (.25 + np.exp(-(np.log2(f / 600) / 1.5)**2)) * np.exp(-t[u] / .5))
    C, W = np.concatenate(C), np.concatenate(W); o = np.argsort(C); q = np.cumsum(W[o]); mid = C[o][np.searchsorted(q, q[-1] / 2)]
    for _ in range(4): v = W / (1 + ((C - mid) / 12)**2); mid = float((C * v).sum() / v.sum())
    return mid

def warp(x, cents):
    """play x with a pitch that is `cents` (array, one value per sample) higher: cubic interpolation on a 4 times finer grid"""
    n = len(x); p = np.cumsum(2**(np.asarray(cents) / 1200.)); p -= p[0]; N = fast_len(n + 1024); Y = rfft(x, N, axis=0); Z = np.zeros((2 * N + 1, x.shape[1]), complex); Z[:len(Y)] = Y; q = irfft(Z, 4 * N, axis=0) * 4
    p = np.minimum(p * 4, 4 * n - 3); i = p.astype(np.int64); f = (p - i)[:, None]; m1, c0, c1, c2 = q[np.maximum(i - 1, 0)], q[i], q[i + 1], q[i + 2]; return c0 + .5 * f * (c1 - m1 + f * (2 * m1 - 5 * c0 + 4 * c1 - c2 + f * (3 * (c0 - c1) + c2 - m1)))

def pitch_line(x, key, smooth=.8):
    """slow course of the pitch in cents about key (vibrato averaged out), one value per sample"""
    n = len(x); N = fast_len(n + 4800); X = rfft(x, N, axis=0); f0 = 440 * 2**((key - 69) / 12); num, den = 0, 0; hop = None
    for h in range(1, 7):
        c = f0 * h
        if c > 9000: break
        half = c * (2**(110 / 1200) - 1); k0 = int(round(c * N / SR)); m = int(half * N / SR); M = 4096 * 8; M = max(M, fast_len(4 * m)); k = np.arange(-m, m + 1); Z = np.zeros((M, 2), complex); Z[k % M] = X[k0 + k] * (.5 + .5 * np.cos(np.pi * k / m))[:, None]; a = ifft(Z, axis=0)
        ra = SR * M / N; z = (np.conj(a[:-1]) * a[1:]).sum(1); w = np.hanning(int(smooth * ra) | 1); z = np.convolve(z, w, 'same'); ct = 1200 / np.log(2) * np.angle(z) * ra / (2 * np.pi * k0 * SR / N) + 1200 * np.log2(k0 * SR / N / c)
        t = np.arange(n) / SR; ct = np.interp(t, (np.arange(len(z)) + .5) / ra, ct); wt = np.interp(t, (np.arange(len(z)) + .5) / ra, abs(z))**.35 / h**.5; num = num + ct * wt; den = den + wt
    return num / (den + 1e-30)

def clicks(x, over=7.):
    """isolated jumps: half a millisecond whose third difference towers `over` times above everything in the 28 ms before AND after it
    (28 ms, so that the pulse train of a low string is not mistaken for clicks)"""
    d = np.abs(np.diff(x, 3, axis=0)).max(1); n = len(d) // 24 * 24; W = 56
    if n < 24 * 3 * W: return []
    pk = d[:n].reshape(-1, 24).max(1); q = np.lib.stride_tricks.sliding_window_view(np.pad(pk, W + 2), W).max(1); i = np.arange(len(pk)); r = pk / (np.maximum(q[i], q[i + W + 4]) + 4e-6 + 2e-5 * abs(x).max())
    return [(round(float(k * 24 / SR), 3), round(float(r[k]), 1)) for k in np.where(r > over)[0]]
def declick(x):
    """repair the few recorded clicks: for 3 ms only the slow part of the wave stays"""
    for t, _ in clicks(x):
        c = int(t * SR) + 12; a, b = max(0, c - 4800), min(len(x), c + 4800); y = x[a:b]; f = rfftfreq(len(y), 1/SR); low = irfft(rfft(y, axis=0) * np.exp(-(f / 1100)**4)[:, None], len(y), axis=0); u = np.clip((1.9 - abs(np.arange(a, b) - c) / 48.) / .8, 0, 1); u = (u * u * (3 - 2 * u))[:, None]; x[a:b] = y * (1 - u) + low * u
    return x

def deknock(x, start, over):
    """Chairs, pedals and fingers in a long tail: from sample `start` on, any band above 300 Hz that jumps more than `over` dB out of its
    surroundings (+-0.4 s) is held down to them"""
    n = len(x); N = fast_len(n + 4800); X = rfft(x, N, axis=0); lf = np.log2(np.maximum(rfftfreq(N, 1/SR), 1)); up = lambda c: np.clip((lf - np.log2(c)) * 2 + .5, 0, 1); c = [300, 900, 2700, 7000]; h = 480; m = n // h
    if m < 100 or start > n - 24000: return x
    out = irfft(X * (1 - up(c[0]))[:, None], N, axis=0)[:n]
    for i, f in enumerate(c):
        y = irfft(X * (up(f) - (up(c[i + 1]) if i + 1 < len(c) else 0))[:, None], N, axis=0)[:n]; e = db(env(y, h)); p = np.pad(e, 40, mode='edge'); med = np.median(np.lib.stride_tricks.sliding_window_view(p, 81), 1); d = np.where((np.arange(m) * h > start) & (e - med > over), med + 1.5 - e, 0.)
        d = np.lib.stride_tricks.sliding_window_view(np.pad(d, 2), 5).min(1); d = np.convolve(np.pad(d, 2), [.1, .2, .4, .2, .1], 'valid'); out += y * 10**(np.interp(np.arange(n), (np.arange(m) + .5) * h, d) / 20)[:, None]
    return out

# ---------------------------------------------------------------- noise, level, soloist
def denoise(x, sr, floor_db=-13., over=2.2):
    """Gentle Wiener gate. The noise print is what every frequency falls back to in the quietest third of a second of the file
    (minimum statistics), so a file that ends in a digital fade is left alone. Never pushes a bin down by more than floor_db."""
    W, H = 4096, 1024; w = np.sqrt(np.hanning(W + 1)[:-1]); floor = 10**(floor_db / 20); out = np.zeros((len(x) + 2 * W, x.shape[1]))
    for c in range(x.shape[1]):
        y = np.pad(x[:, c], (W, W)); F = np.lib.stride_tricks.sliding_window_view(y, W)[::H]; X = rfft(F * w, axis=1); P = abs(X)**2
        inside = P[5:-8]; cs = np.cumsum(np.vstack([np.zeros(P.shape[1]), inside]), 0); k = min(14, len(inside)); Np = ((cs[k:] - cs[:-k]) / k).min(0) * 1.5; Np = np.exp(box(np.log(Np + 1e-20), 7))
        Ps = P.copy(); Ps[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        g = np.sqrt(np.clip(1 - over * Np / np.maximum(Ps, 1e-20), floor**2, 1)); g[:, 1:-1] = (g[:, :-2] + 2 * g[:, 1:-1] + g[:, 2:]) / 4
        g = np.maximum(g, floor); y = irfft(X * g, W, axis=1) * w / 2
        for k in range(len(y)): out[k*H:k*H+W, c] += y[k]
    return out[W:W + len(x)]

_VIB = {}
def human_vibrato(which, n, rate=5.3):
    """Vibrato of a real player (solo violin recordings), as cents over n samples, brought to a cellist's speed, about +-1 peak."""
    if which not in _VIB:
        nm, k = (('C4_f', 60), ('C5_f', 72), ('C4_p', 60), ('E4_f', 64))[which]
        x, sr = read_wav(os.path.join(SAMPLES, 'Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_%s.wav' % nm)); m = x.mean(1)[int(.35*sr):int(11.2*sr)]
        f = 440 * 2**((k - 69) / 12); X = fft(m); fr = fftfreq(len(m), 1/sr); w = min(60, .2 * f)
        a = ifft(X * np.where(abs(fr - f) < w, 1 + np.cos(np.pi * (fr - f) / w), 0)); h = 64; a = a[::h]; r = sr / h
        c = 1200 * np.gradient(np.unwrap(np.angle(a))) * r / 2 / np.pi / f; c = np.r_[c[8:-8]]
        am = box(abs(a), int(.05 * r))[8:-8]; good = (am > .6 * np.median(am)) & (abs(c - np.median(c)) < 60); good[:20] = good[-20:] = False
        bad = np.r_[-1, np.where(~good)[0], len(c)]; w = int(np.argmax(np.diff(bad))); g = int(.12 * r); c = c[bad[w] + 1 + g:bad[w+1] - g]      # the longest stretch without a bow change
        base = np.median(c); c = np.clip(c - base, -45, 45); c = box(box(c, int(.03 * r)), int(.03 * r))
        slow = box(c, int(1.2 * r)); q = c - slow; F = abs(rfft(q * np.hanning(len(q)), 1 << 16)); ff = rfftfreq(1 << 16, 1/r); s = (ff > 4) & (ff < 8); rt = ff[s][np.argmax(F[s])]
        q = q / (np.percentile(abs(q), 90) + 1e-9) + .12 * (slow - slow.mean()) / (slow.std() + 1e-9); _VIB[which] = (q, r * rate / rt)
    q, r = _VIB[which]; L = len(q); q = np.r_[q, q[::-1]]; t = np.arange(n) / SR * r
    return np.interp(t % (2 * L - 1), np.arange(2 * L), q)

def body(freq):
    """A string body's response in dB over log frequency (many narrow resonances, few of them low): only its slope is used,
    to turn vibrato into the shimmer of a single instrument."""
    r = np.random.default_rng(5); lf = np.log2(np.maximum(freq, 40) / 40); g = 0
    for c in np.arange(1.2, 8.5, 1/11.): g = g + r.uniform(-6.5, 6.5) * np.exp(-((lf - c - r.uniform(-.03, .03)) / .036)**2)
    return g * np.clip((freq - 120) / 380, .25, 1)

def soloize(x, key, loud, idx):
    """A section of cellos brought close to one player: each partial keeps its slowly changing strength but all partials follow
    one common, humanly irregular pitch line instead of the beating of several players; attack, bow noise and air stay as recorded,
    and a little of the section remains underneath."""
    n = len(x); f0 = 440 * 2**((key - 69) / 12); N = fast_len(n + 4800); X = fft(np.pad(x, ((0, N - n), (0, 0))), axis=0); fr = fftfreq(N, 1/SR)
    vib = human_vibrato(idx % 4, n); t = np.arange(n) / SR; e = env(x, 480); on = int(np.argmax(db(e) > db(e.max()) - 24)) * .01
    grow = np.clip((t - on - .12) / .5, 0, 1); depth = (15 if loud else 11) * (.35 + .65 * grow); r = np.random.default_rng(900 + idx)
    jit = np.interp(t, np.arange(0, t[-1] + .2, .09), r.normal(0, 1.3, len(np.arange(0, t[-1] + .2, .09)))); cents = vib * depth + jit
    ph = 2 * np.pi * np.cumsum(f0 * 2**(cents / 1200)) / SR; core = np.zeros(n); ref = int((on + 1.0) * SR); hop = 96; lines = np.zeros(N); flick = np.arange(0, t[-1] + .2, .035)
    for h in range(1, 200):
        f = h * f0
        if f > 6000: break
        lines += np.where(abs(fr - f) < min(.5 * f0, 9 + .017 * f), 1, 0) + np.where(abs(fr + f) < min(.5 * f0, 9 + .017 * f), 1, 0)
        w = min(.5 * f0, 30 + .022 * f); H = np.where(abs(fr - f) < w, .5 * (1 + np.cos(np.pi * (fr - f) / w)), 0) * 2; k = np.where(H > 0)[0]
        # analytic partial at low rate: shift the band to 0 and transform only the bins needed
        M = 2 * fast_len(len(k)); Z = np.zeros((M, 2), complex); Z[(k - int(round(f * N / SR))) % M] = X[k] * H[k][:, None]; a = ifft(Z, axis=0) * (M / N); ra = SR * M / N
        p = (abs(a)**2).mean(1); s = box(box(p, .16 * ra), .16 * ra); fast = box(p, .035 * ra); ta = np.arange(M) / ra
        A = np.sqrt(np.interp(t, ta, np.where(ta < on + .25, np.minimum(fast, s * 4), s))) * np.sqrt(2)
        lf = f * 2**(cents[::hop] / 1200); g = body(lf) - body(np.array([f * 2**(c/1200) for c in (-15, -7, 0, 7, 15)])).mean(); g = np.interp(t, t[::hop], np.clip(g, -5, 4) - 0)
        g = g + np.interp(t, flick, r.normal(0, .55, len(flick))); ph0 = np.angle(a[int(ref / SR * ra) % M].sum()); taper = np.clip((6000 - f) / 2000, 0, 1)
        core += A * 10**(g / 20) * taper * np.cos(h * ph + ph0)
    G = np.sqrt(np.clip((abs(fr) - 4000) / 2000, 0, 1)); under = ifft(X * G[:, None], axis=0).real[:n]
    M = np.convolve(np.minimum(lines, 1), np.ones(9) / 9, 'same') * (1 - G); sect = ifft(X * M[:, None], axis=0).real[:n]; bow = x - under - sect
    a = np.clip((t - on - .05) / .28, 0, 1); a = np.sin(a * np.pi / 2)[:, None]; b = np.sqrt(1 - a**2)
    return core[:, None] * a * .92 + sect * (b + a * .28) + bow * (b + a * .8) + under

# ---------------------------------------------------------------- what is where
CUT = {'KSHarp_D2_mf.wav': 6.5, 'KSHarp_G1_mp.wav': 5.3}          # seconds after which a telephone and a knock were recorded
COLORS = [300, 600, 1200, 2400, 4800, 8500]                       # Hz, bands in which colour is measured and corrected
STEPS = {1: [.62], 2: [.35, .85], 3: [.1, .3, .65]}               # dyn at which each recorded layer sounds as recorded
SETS = [  # instrument, articulation, folder, kind, regular expression -> layer, round robin
    ('piano', 'hit', 'Keys/Upright Piano', 'struck', r'dyn(\d)_rr(\d)'),
    ('violin', 'arco', 'Strings/Solo Violin/Arco Vib', 'arco', r'_([pf])()\.wav'),
    ('violin', 'spic', 'Strings/Solo Violin/spic', 'short', r'_v(\d)_rr(\d)'),
    ('violin', 'pizz', 'Strings/Solo Violin/Pizz', 'pluck', r'_([pf])(?:_RR(\d))?\.wav'),
    ('violins', 'arco', 'Strings/Violin Section/susVib', 'arco', r'_v(\d)()\.wav'),
    ('violins', 'spic', 'Strings/Violin Section/Spic', 'short', r'_v(\d)_rr(\d)'),
    ('violas', 'arco', 'Strings/Viola Section/susvib', 'arco', r'_v(\d)_(\d)'),
    ('cello', 'arco', 'Strings/Cello Section/susvib', 'arco', r'_v(\d)_(\d)'),
    ('celli', 'arco', 'Strings/Cello Section/susvib', 'arco', r'_v(\d)_(\d)'),
    ('cello', 'spic', 'Strings/Cello Section/spic', 'short', r'_v(\d)_RR(\d)'),
    ('cello', 'pizz', 'Strings/Cello Section/pizzT', 'pluck', r'_v(\d)_RR(\d)'),
    ('bass', 'arco', 'Strings/Solo Contrabass/SusVib', 'arco', r'_v(\d)_rr(\d)'),
    ('harp', 'pluck', 'Strings/Harp', 'pluck', r'_(m?[pf])()\.wav')]
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def named_key(path):
    b = os.path.basename(path); m = re.search(r'Player_dyn\d_rr1_(\d+)', b)
    if m: return min(21 + 2 * int(m[1]), 108)                    # the folder's own MappingChart.txt
    m = re.search(r'_([A-G])(#?)(\d)[_.]', b); return 12 * (int(m[3]) + 1) + NOTE[m[1]] + bool(m[2])

def segment(L, kind, x, sr):
    pk = np.percentile(L, 95) if kind == 'arco' else L.max(); t0 = int(np.argmax(L > pk - (24 if kind == 'arco' else 34))) * .01; last = np.where(L > pk - 30)[0][-1] * .01
    if kind == 'arco': a, b = t0 + .5, max(last - .5, t0 + 1.5)
    elif kind == 'short': a, b = t0 + .03, min(max(last, t0 + .18), t0 + .5)
    else: a, b = t0 + .03, min(t0 + 2.2, max(t0 + .3, last))
    return x[int(a*sr):int(b*sr)]

def blind(job):
    """first pass: what does the file sound like, with no look at its name"""
    x, sr = read_wav(job[3]); x = x - x.mean(0); L = db(env(x, int(sr * .01))); return measure_pitch(segment(L, job[2], x, sr), sr, struck=job[2] in ('struck', 'pluck'))

def prepare(job):
    inst, art, kind, path, layer, rr, idx, heard, sure, shift = job
    x, sr = read_wav(path); x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]; x = x - x.mean(0)
    hop = int(sr * .01); e = env(x, hop); L = db(e); pk = np.percentile(L, 95) if kind == 'arco' else L.max()
    # pitch: the blind reading, unless it was unsure or stands alone against its whole folder; then listen again near the expected note
    name = named_key(path); key = name + shift; own = True; midi = heard
    if abs(heard - key) > .45 or sure < .15:
        m2, sal = measure_pitch(segment(L, kind, x, sr), sr, struck=kind in ('struck', 'pluck'), near=key)
        if sal > 9: midi, own = m2, False
        else: key = int(round(heard))
    if kind == 'short' or (kind == 'pluck' and inst != 'harp'): midi = key + short_pitch(x, sr, key) / 100
    cents = 100 * (midi - key)
    # noise floor: the quietest quarter second that is a room and not a digital fade
    q = box(e, 25); live = np.where(db(q) > -105)[0]; live = live[(live > 13) & (live < len(q) - 13)]; nz = db(q[live].min()) if len(live) else -120; snr = pk - nz
    cleaned = bool(snr < 64 and kind != 'short')
    if cleaned: x = denoise(x, sr, -13. if snr > 50 else -17.)
    # rumble below the note, then 48 kHz and exact pitch in one step
    f0 = 440 * 2**((key - 69) / 12); fc = max(20. if inst != 'harp' else 88., f0 * (.82 if kind != 'struck' else .55))      # the lowest harp strings: rumble, not tone
    hp = lambda fr: np.clip((fr / fc - .55) / .45, 0, 1)**2 * (3 - 2 * np.clip((fr / fc - .55) / .45, 0, 1))
    x = resample(np.pad(x, ((512, 0), (0, 0))), SR / sr * 2**(cents / 1200), [hp])[0]; x = x[int(512 * SR / sr):]
    if inst == 'violin' and kind == 'arco':                        # a soloist's intonation wanders by some cents within one long note
        c = pitch_line(x, key); L = db(box(env(x, 480), 21)); ok = np.where(L > np.percentile(L, 90) - 9)[0]; a, b = ok[0] * 480 + 9600, ok[-1] * 480 - 9600; c[:a] = c[a]; c[b:] = c[b]; x = warp(x, -np.clip(c, -30, 30))
    return dict(inst=inst, art=art, kind=kind, file=os.path.relpath(path, SAMPLES).replace('\\', '/'), layer=layer, rr=rr, key=key, cents=round(cents, 1), named=name, shift=shift, heard=round(heard, 2), blind=own, sure=round(sure, 2),
                snr=round(float(snr), 1), cleaned=cleaned, idx=idx), x.astype(np.float32)

def shape(m, x):
    """trim, flatten slow swells of the player, find attack / clean stretches / release"""
    kind = m['kind']; x = x.astype(float); h = 240; e = env(x, h); L = db(e); dt = h / SR                   # 5 ms hops
    if os.path.basename(m['file']) in CUT: x = x[:int(CUT[os.path.basename(m['file'])] * SR)]
    x = deknock(x, int((np.argmax(L > L.max() - 20) * dt + .5) * SR), 8. if kind != 'arco' else 11.); e = env(x, h); L = db(e)
    if m['inst'] == 'cello' and kind == 'arco': x = soloize(x, m['key'], m['layer'] > 0, m['idx']); e = env(x, h); L = db(e)
    if kind == 'arco':
        s = db(box(e, 21)); lev = np.median(s[s > s.max() - 12]); up = np.where(s > lev - 5)[0]; off = up[-1]                    # last moment at playing level
        i0 = int(np.argmax(L > lev - 20)); st = max(0, i0 - 4); loud = m['layer'] > 0
        # slow level line: quick close to the start, slower later
        ia = i0 + int((.07 if loud else .11) / dt); p = e.copy(); p[off:] = np.mean(e[off-40:off]); quick, slow = db(box(p, 31)), db(box(p, 121)); w = np.clip((np.arange(len(e)) - ia) * dt / .6 - .1, 0, 1)
        line = quick * (1 - w) + slow * w; line[:ia] = line[ia]; line[off:] = line[off]; g = np.clip((lev - line), -10, 14) * .92
        g = box(g, 9); gi = 10**(np.interp(np.arange(len(x)) * 1., (np.arange(len(g)) + .5) * h, g) / 20); x = x * gi[:, None]
        x = x[st*h:]; off = off - st; i0 -= st; n = min(len(x), int((off * dt + 4.0) * SR)); x = x[:n]
        e = env(x, h); L = db(box(e, 3)); body_ = np.median(db(box(e, 21))[i0+60:off-10]); hit = i0 + int(np.argmax(L[i0:] > body_ - 7))
        # bow changes of solo players
        dips = []
        if m['inst'] in ('violin', 'bass'):
            lo = db(box(e, 7)); ref = db(box(e, 101)); k = i0 + 60
            while k < off - 20:
                if lo[k] < ref[k] - 3.6:
                    z = k + int(np.argmin(lo[k:k+30])); dips.append(z); k = z + 60
                else: k += 1
        a, segs = hit + 50, []                                 # .25 s after the attack
        for z in dips + [None]:
            b = (z - 14) if z is not None else off - 8
            if (b - a) * dt > .7: segs.append([round(a * dt, 3), round(b * dt, 3)])
            if z is not None: a = z + 44
        if not segs: segs = [[round((hit + 50) * dt, 3), round((off - 8) * dt, 3)]]
        m.update(hit=round(hit * dt, 4), off=round(off * dt, 3), segs=segs, dips=[round(z * dt, 2) for z in dips]); fi = int(.012 * SR)
        K = env(k_weight(x), h); m['loud'] = float(db(np.mean(np.concatenate([K[int(a/dt):int(b/dt)] for a, b in segs]))))
        fe = min(int(.25 * SR), n // 4)
    else:
        pk = L.max(); i0 = int(np.argmax(L > pk - 34)); st = max(0, i0 * h - int(.004 * SR)); x = x[st:]; fine = env(x, 48); Lf = db(box(fine, 5))
        hit = int(np.argmax(Lf > Lf[:250].max() - 3)); K = env(k_weight(x), h); c = np.r_[0, np.cumsum(np.r_[K, np.zeros(100)])]; W = {'struck': 80, 'pluck': 50, 'short': 30}[kind]
        m.update(hit=round(hit * .001, 4), loud=float(db(((c[W:] - c[:-W]) / W).max()))); fi = int(.0012 * SR) if st == 0 else int(.003 * SR)
        L2 = db(box(env(x, h), 9)); fl = L2.max() - 78; live = np.where(L2 > fl)[0]; n = min(len(x), int((live[-1] + 20) * h)); x = x[:n]; fe = min(int(.4 * SR), n // 3)
    # both channels equally loud, so that a line does not wander between the speakers
    KW = (k_weight(x[:int(4 * SR)])**2).mean(0); bal = np.clip(db(KW[0] / KW[1]), -14, 14); x = x * 10**(np.array([-bal, bal]) / 40); m['lr'] = round(float(bal), 1)
    K2 = (k_weight(x[:int(4 * SR)])**2).sum(1).mean(); m['loud'] += float(db(K2 / KW.sum()))
    x = declick(x); x[:fi] *= ramp(fi)[:, None]; x[-fe:] *= ramp(fe)[::-1][:, None]
    # strength of the partials, for the difference between soft and loud playing
    f0 = 440 * 2**((m['key'] - 69) / 12); a = int((m['hit'] + (.4 if kind == 'arco' else .02)) * SR); y = x[a:a + int((2.5 if kind == 'arco' else .6) * SR)]
    N = fast_len(max(len(y), 1 << 16)); P = (abs(rfft(y * np.hanning(len(y))[:, None], N, axis=0))**2).sum(1); H = []
    for hh in range(1, 100):
        f = hh * f0
        if f > 11000: break
        w = max(.25 * f0 if hh * f0 * .03 > .25 * f0 else hh * f0 * .03, 3); H.append(round(float(db(P[int((f - w) * N / SR):int((f + w) * N / SR) + 2].sum())), 1))
    m['partials'] = H; m['len'] = len(x)
    return x

def work(job):
    m, x = prepare(job)
    x = shape(m, x); m['id'] = '%s_%s_%d_%d_%d' % (m['inst'], m['art'], m['layer'], m['rr'], m['key'])
    m['peak'] = float(abs(x).max()); np.save(os.path.join(CACHE, m['id'] + '.npy'), x.astype(np.float32)); return m

def fit(keys, vals, deg):
    """robust low-order curve over the keyboard"""
    k = (np.array(keys, float) - 60) / 24; v = np.array(vals, float); w = np.ones(len(v)); deg = min(deg, len(set(keys)) - 1)
    for _ in range(12): c = np.polyfit(k, v, deg, w=w); r = v - np.polyval(c, k); w = 1 / (1 + (r / 4)**2)
    return lambda q: np.polyval(c, (np.asarray(q, float) - 60) / 24)

def build(procs=None, log=print):
    from multiprocessing import Pool
    os.makedirs(CACHE, exist_ok=True); jobs = []
    for inst, art, folder, kind, rx in SETS:
        fs = sorted(glob.glob(os.path.join(SAMPLES, *folder.split('/'), '*.wav')))
        lay = sorted({re.search(rx, f)[1] for f in fs}, key=lambda s: {'p': 0, 'mp': 1, 'mf': 2, 'f': 3}.get(s, s) if not s.isdigit() else int(s)); lay = ['x'] if inst == 'harp' else lay
        for i, f in enumerate(fs):
            g = re.search(rx, f); jobs.append((inst, art, kind, f, 0 if inst == 'harp' else lay.index(g[1]), int(g[2] or 1), i))
    with Pool(procs or min(10, os.cpu_count() or 4), maxtasksperchild=40) as pool:
        H = pool.map(blind, jobs, chunksize=2); full = []
        for inst, art, *_ in SETS:                               # octave convention of each folder, from its surely heard files
            I = [i for i, j in enumerate(jobs) if j[:2] == (inst, art)]; d = [int(round(H[i][0])) - named_key(jobs[i][3]) for i in I if H[i][1] > .15]; sh = max(set(d), key=d.count)
            full += [jobs[i] + H[i] + (sh,) for i in I]
        M = pool.map(work, full, chunksize=2)
    out, rep = {}, ['file | key by its name | sounding key | cents off equal temperament | how the pitch was found | dB over noise (c = cleaned) | gain dB']
    for inst, art, folder, kind, _ in SETS:
        S = [m for m in M if m['inst'] == inst and m['art'] == art]; nl = max(m['layer'] for m in S) + 1
        rel = [np.median([m['loud'] for m in S if m['layer'] == l]) for l in range(nl)]; c = fit([m['key'] for m in S], [m['loud'] - rel[m['layer']] for m in S], 2 if kind != 'struck' else 3); mid = np.median(c([m['key'] for m in S]))
        for l in range(nl):                                      # even loudness: every sample is brought to one smooth curve over the range
            T = [m for m in S if m['layer'] == l]
            keep = {'arco': .15, 'short': .25, 'pluck': .3, 'struck': .5}[kind]
            for m in T: m['gain'] = round(float(-20 - m['loud'] + np.clip(keep * (c(m['key']) - mid), -8, 8)), 2)
        # colour in six bands. Neighbours should sound alike: most of what sets a sample apart from a smooth course over the range is taken back.
        # And soft and loud layers should meet: "rise" is how many dB per unit of dyn each band gains from layer to layer.
        def spread(m):
            p = 10**(np.array(m['partials']) / 10); f = 440 * 2**((m['key'] - 69) / 12) * np.arange(1, len(p) + 1); o = []
            for c in COLORS: w = np.exp(-(np.log2(f / c) / .45)**2) * (f > c / 2.2) * (f < c * 2.2); o.append(float(db((w * p).sum() / w.sum() / p.sum() * f[0])) if w.max() > .3 else None)
            return o
        E = {m['id']: spread(m) for m in S}; course = np.zeros((nl, len(COLORS), 112)); back = {'arco': .65, 'struck': .6, 'pluck': .5, 'short': .5}[kind]
        for m in S: m['eq'] = [None] * len(COLORS)
        for l in range(nl):
            for i in range(len(COLORS)):
                U = [m for m in S if m['layer'] == l and E[m['id']][i] is not None]
                if len(U) < 5: course[l, i] = np.nan; continue
                c = fit([m['key'] for m in U], [E[m['id']][i] for m in U], 2 if len(U) > 8 else 1); K = [m['key'] for m in U]; course[l, i] = c(np.clip(np.arange(112), min(K), max(K)))
                for m in U: E[m['id']][i] -= c(m['key'])             # from here on: what sets this sample apart
        for m in S:                                              # the layers of one key are brought together fully, the key itself towards its neighbours only for the most part
            for i in range(len(COLORS)):
                same = [np.mean([E[q['id']][i] for q in S if q['key'] == m['key'] and q['layer'] == l and E[q['id']][i] is not None] or [np.nan]) for l in range(nl)]; v = E[m['id']][i]
                if v is not None and np.isfinite(course[m['layer'], i]).any(): a = np.nanmean(same); m['eq'][i] = round(float(np.clip(-back * a - (v - a if nl > 1 and kind != 'short' else back * (v - a)), -9, 7)), 1)
        for m in S:                                              # an empty band takes the value of the nearest one that has something
            have = [i for i, v in enumerate(m['eq']) if v is not None]; m['eq'] = [m['eq'][min(have, key=lambda q: abs(q - i))] if have else 0. for i in range(len(COLORS))]
        st = STEPS[nl]; rise = np.array([(course[l + 1] - course[l]) / (st[l + 1] - st[l]) for l in range(nl - 1)] or [np.zeros((len(COLORS), 112))]); rise = np.nan_to_num(rise)
        f0 = 440 * 2**((np.arange(112) - 69) / 12); least = {'pluck': 5., 'short': 2.5, 'struck': 0., 'arco': 1.}[kind] * np.maximum(np.log2(np.array(COLORS)[:, None] / f0), 0)
        rise = np.clip(np.maximum(rise - rise[:, :1], least) if nl > 1 else least[None], -5, 40)
        if inst == 'piano': S = [m for m in S if not (m['layer'] == 0 and m['key'] >= 77)]      # up there the soft layer is more hammer knock and hiss than tone
        if inst + art == 'violinpizz': S = [m for m in S if m['layer'] == 1]                      # soft pizzicato was recorded 30-45 dB over the hiss: the loud one, darkened, is cleaner
        out[inst + '.' + art] = dict(kind=kind, layers=nl, rise=np.round(rise.transpose(2, 0, 1), 1).tolist(), samples=[{k: m[k] for k in ('id', 'layer', 'rr', 'key', 'hit', 'gain', 'len', 'peak', 'eq') + (('off', 'segs') if kind == 'arco' else ())} for m in S])
        used = {m['id'] for m in S}
        for m in [m for m in M if m['inst'] == inst and m['art'] == art]: rep.append('%s | %d | %d%s | %+.1f | %s | %.0f%s | %+.1f%s' % (m['file'], m['named'], m['key'], '' if m['named'] == m['key'] else ' (name differs by %+d)' % (m['key'] - m['named']), m['cents'], 'heard blind' if m['blind'] else 'blind reading unsure (%.2f), read again near the folder pitch' % m['heard'], m['snr'], 'c' if m['cleaned'] else '', m['gain'], '' if m['id'] in used else ' | not used'))
    json.dump(dict(version=VERSION, sets=out), open(os.path.join(CACHE, 'index.json'), 'w')); json.dump(M, open(os.path.join(CACHE, 'full.json'), 'w'))
    open(os.path.join(CACHE, 'report.txt'), 'w', encoding='utf-8').write('\n'.join(rep)); log('prepared %d samples' % len(M)); return M

if __name__ == '__main__': build()
