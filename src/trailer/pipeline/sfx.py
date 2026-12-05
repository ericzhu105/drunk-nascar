# Re-render a take's game sound offline: python3 -I sfx.py FRAMES_DIR [--len SECS] [--clear]
# --clear: keep the drink's low-pass muffle open (crisper effects for the trailer).
# Replays every logged call into the game's own Audio class (its real init() graph) on an
# OfflineAudioContext, with the shot camera as the listener, and writes FRAMES_DIR/sfx.wav
# (t = 0 is the take's first frame).
import sys, os, json, time, base64, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import CDP

ap = argparse.ArgumentParser()
ap.add_argument('dir')
ap.add_argument('--len', type=float, default=None)
ap.add_argument('--clear', action='store_true')
a = ap.parse_args()
SR = 48000
Q = 128 / SR
d = json.load(open(os.path.join(a.dir, 'audio.json')))
log, cams = d['log'], d['cams']
length = a.len or (max([e['t'] for e in log] + [c[0] for c in cams]) + 1.5)

# Group everything by render quantum: one suspend per quantum.
groups = {}
for c in cams:
    q = max(1, round(c[0] / Q))
    groups.setdefault(q, [None, []])[0] = c[1:]
for e in log:
    if a.clear and e['k'] == 'update' and len(e['a']) > 2 and isinstance(e['a'][2], (int, float)):
        e['a'][2] = min(e['a'][2], 0.03)
    q = max(1, round(e['t'] / Q))
    groups.setdefault(q, [None, []])[1].append([e['k'], e['a']])
plan = sorted([q, g[0], g[1]] for q, g in groups.items() if q * Q < length - 0.05)

js = """(async () => {
  const { Audio } = await import('/src/audio.js?t=' + Date.now());
  const SR = %d, LEN = %f, Q = 128 / SR;
  const ctx = new OfflineAudioContext(2, Math.round(SR * LEN), SR);
  const real = window.AudioContext;
  window.AudioContext = function () { return ctx; };
  const a = new Audio();
  a.init();
  window.AudioContext = real;
  const errs = [];
  const plan = %s;
  for (const [q, m, calls] of plan) {
    ctx.suspend(q * Q).then(() => {
      try {
        if (m) a.cam = { matrixWorld: { elements: m }, updateMatrixWorld() {}, getWorldPosition(v) { return v.set(m[12], m[13], m[14]); } };
        for (const [k, args] of calls) {
          try { a[k](...args); } catch (e) { if (errs.length < 20) errs.push(k + ': ' + e.message); }
        }
      } finally { ctx.resume(); }
    });
  }
  const out = await ctx.startRendering();
  const L = out.getChannelData(0), R = out.getChannelData(1), n = L.length;
  let peak = 0;
  const pcm = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767;
    pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767;
  }
  const u = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return { peak, errs, n, b64: btoa(bin) };
})()""" % (SR, length, json.dumps(plan, separators=(',', ':')))

c = CDP()
c.send('Runtime.enable')
c.send('Page.enable')
c.send('Page.navigate', {'url': 'http://localhost:5180/'})
time.sleep(2.0)
t0 = time.time()
r = c.eval(js)
raw = base64.b64decode(r['b64'])
import wave
with wave.open(os.path.join(a.dir, 'sfx.wav'), 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(raw)
print(a.dir, 'len', round(length, 2), 's peak', round(r['peak'], 3), 'groups', len(plan), 'errors', r['errs'], round(time.time() - t0, 1), 's')
