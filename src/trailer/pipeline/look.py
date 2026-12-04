# Render one still from a given camera after a take's setup: python3 -I look.py TAKE OPTS_JSON SECS 'camjs' OUT.jpg
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import CDP
take, opts, secs, camjs, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4], sys.argv[5]
HERE = os.path.dirname(os.path.abspath(__file__))
c = CDP()
c.send('Runtime.enable'); c.send('Page.enable')
c.send('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 612, 'deviceScaleFactor': 4 / 3, 'mobile': False})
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
print(c.eval(f"__tl.run({json.dumps(take)}, {opts})"))
print(c.eval(f"(() => {{ __tl.skip({secs}); __tl.camera({camjs}); __tl.frame(); return [__game.player.x, __game.player.z]; }})()"))
c.shot(out, 'jpeg', 85)
