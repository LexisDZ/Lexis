"""pack.py : all motion files as one small file, film_motion.npz (what is where, seen from the camera, for every frame)."""
import sys, site, os; sys.path += [site.getusersitepackages()]; import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); out = {}
for s in 'motto intro open roll use_words funnel use_pick teach plan use_why use_api city use_read knot magnet use_review forms fork scale dare cast home tongues name'.split():
    d = dict(np.load(f'{HERE}/motion/{s}.npz'))
    if s == 'name': d = {k: np.concatenate([np.repeat(v[:1], 195, 0), v]) if k in ('at', 'see', 'vis', 'cam') else v for k, v in d.items()}      # its frames are counted from the start of home
    q = d['cam'][:, 3:7]; p = d['cam'][:, :3]
    out[s + '.labels'] = d['labels']; out[s + '.what'] = d['what']; out[s + '.at'] = np.round(d['at'], 3).astype(np.float32); out[s + '.see'] = np.round(np.clip(d['see'], -9999, 9999), 3).astype(np.float32); out[s + '.vis'] = d['vis']
    move = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1)]; turn = np.r_[0, np.degrees(2 * np.arccos(np.abs((q[1:] * q[:-1]).sum(1)).clip(0, 1)))]; out[s + '.camera'] = np.round(np.c_[move, turn], 3).astype(np.float32)
np.savez_compressed(HERE + '/film_motion.npz', **out); os.makedirs(HERE + '/film', exist_ok=True); print(os.path.getsize(HERE + '/film_motion.npz') / 1e6, 'MB')
