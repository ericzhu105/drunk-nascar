# Capture one take: python3 -I capture.py TAKE [--seed N] [--max FRAMES] [--every K] [--opts JSON]
# Frames go to ../frames/TAKE/00001.jpg ..., the sound log to ../frames/TAKE/audio.json,
# a per-frame status log to ../frames/TAKE/status.jsonl.
import sys, os, json, time, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import CDP

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('take')
ap.add_argument('--seed', type=int, default=7)
ap.add_argument('--max', type=int, default=900)
ap.add_argument('--every', type=int, default=1, help='screenshot every K frames (previews)')
ap.add_argument('--opts', default='{}')
ap.add_argument('--out', default=None)
ap.add_argument('--q', type=int, default=94)
ap.add_argument('--url', default='http://localhost:5180/play/')
ap.add_argument('--fps', type=int, default=60)
ap.add_argument('--from', dest='first', type=int, default=1, help='no screenshots before this frame')
ap.add_argument('--size', default='1440x810', help='CSS viewport; x4/3 device pixels (1920x1080)')
a = ap.parse_args()

ROOT = os.environ.get('TRAILER_ROOT', os.path.expanduser('~/.cache/drunk-nascar-trailer'))
out = a.out or os.path.join(ROOT, 'frames', a.take)
os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    if f.endswith('.jpg'):
        os.remove(os.path.join(out, f))

c = CDP()
c.send('Runtime.enable')
c.send('Page.enable')
vw, vh = (int(v) for v in a.size.split('x'))
c.send('Emulation.setDeviceMetricsOverride', {'width': vw, 'height': vh, 'deviceScaleFactor': 4 / 3, 'mobile': False})
c.send('Emulation.setFocusEmulationEnabled', {'enabled': True})
src = open(os.path.join(HERE, 'vt.js')).read()
c.send('Page.addScriptToEvaluateOnNewDocument', {'source': src})
c.send('Page.navigate', {'url': a.url})
t0 = time.time()
ok = False
for i in range(240):
    time.sleep(0.25)
    try:
        ok = c.eval("!!(window.__game && document.body.classList.contains('ready') && __game.drinkView && __game.pool.police && __game.pool.police.length && __game.pool.sedan.length)")
    except Exception:
        ok = False
    if ok:
        break
if not ok:
    print('page not ready', c.console()[-10:])
    sys.exit(1)
time.sleep(1.0)  # textures, shaders
print('ready', round(time.time() - t0, 1), 's', flush=True)
c.eval(f'__vt.start({a.seed})')
time.sleep(0.2)  # the last real animation frame runs; after this only virtual ones
c.eval("import('/src/trailer/director.js').then(() => 'ok')")
print('rate', c.eval(f'__tl.rate({a.fps})'))
print(c.eval(f"__tl.run({json.dumps(a.take)}, {a.opts})"), flush=True)
print('canvas', c.eval('[__renderer.domElement.width, __renderer.domElement.height, devicePixelRatio]'))

st = open(os.path.join(out, 'status.jsonl'), 'w')
n = 0
t1 = time.time()
while n < a.max:
    s = c.eval('__tl.frame()')
    n += 1
    st.write(json.dumps(s) + '\n')
    if n % a.every == 0 and n >= a.first:
        c.shot(os.path.join(out, f'{n:05d}.jpg'), 'jpeg', a.q)
    if n % 60 == 0:
        print(n, s, round((time.time() - t1) / n, 3), 's/frame', flush=True)
    if s.get('done'):
        break
st.close()
log = c.eval('__tl.audioLog()')
open(os.path.join(out, 'audio.json'), 'w').write(log)
msgs = [m for m in c.console() if 'vite' not in m]
print('frames', n, 'in', round(time.time() - t1, 1), 's; console:', msgs[-15:])
