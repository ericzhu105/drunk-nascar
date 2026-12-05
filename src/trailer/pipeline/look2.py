# Stills of several candidate cameras around one spot, one page load:
#   CDP_PORT=9341 python3 -I look2.py SPEC.json OUTDIR
# SPEC: {"car": [x, z, yaw], "settle": 0.5, "cams": {"name": {"pos": [x,y,z], "at": [x,y,z], "fov": 35}}}
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import CDP
spec = json.load(open(sys.argv[1])); out = sys.argv[2]
os.makedirs(out, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
c = CDP()
c.send('Runtime.enable'); c.send('Page.enable')
c.send('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 810, 'deviceScaleFactor': 4 / 3, 'mobile': False})
c.send('Page.addScriptToEvaluateOnNewDocument', {'source': open(os.path.join(HERE, 'vt.js')).read()})
c.send('Page.navigate', {'url': 'http://localhost:5180/play/'})
for i in range(240):
    time.sleep(0.25)
    try:
        if c.eval("!!(window.__game && document.body.classList.contains('ready') && __game.drinkView && __game.pool.police && __game.pool.police.length && __game.pool.sedan.length)"): break
    except Exception: pass
time.sleep(1)
c.eval('__vt.start(7)'); time.sleep(0.2)
c.eval("import('/src/trailer/director.js').then(() => 'ok')")
print(c.eval("__tl.run('drive', {})")); c.eval("document.body.classList.add('tl-noend', 'tl-nohud')")
x, z, yaw = spec['car']
print(c.eval(f"(() => {{ __tl.setAuto(null); const p = __game.player; p.place({x}, {z}, {yaw}); p.vx = 0; p.vz = 0; __tl.skip({spec.get('settle', 0.5)}); return [p.x, p.z]; }})()"))
for name, cam in spec['cams'].items():
    P, A, fov = cam['pos'], cam['at'], cam.get('fov', 35); ck = 'true' if cam.get('cockpit') else 'false'
    js = (f"(() => {{ __tl.camera(() => {{ __tl.look(__tl.V({P[0]}, {P[1]}, {P[2]}), __tl.V({A[0]}, {A[1]}, {A[2]}), {fov}); "
          f"return {{cockpit: !!{ck}, drink: false, fx: 0.15, after: false, marker: false}}; }}); __tl.frame(); return 1; }})()")
    c.eval(js)
    c.shot(os.path.join(out, name + '.jpg'), 'jpeg', 85)
    print('shot', name, flush=True)
