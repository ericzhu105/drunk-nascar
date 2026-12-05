# Evaluate JS in the capture page: python3 -I ev.py [--load] 'JS'
# --load: (re)load the game with virtual time and the director first.
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import CDP

HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
load = '--load' in args
args = [x for x in args if x != '--load']
c = CDP()
c.send('Runtime.enable')
if load:
    c.send('Page.enable')
    c.send('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 810, 'deviceScaleFactor': 4 / 3, 'mobile': False})
    c.send('Page.addScriptToEvaluateOnNewDocument', {'source': open(os.path.join(HERE, 'vt.js')).read()})
    c.send('Page.navigate', {'url': 'http://localhost:5180/play/'})
    for i in range(240):
        time.sleep(0.25)
        try:
            if c.eval("!!(window.__game && document.body.classList.contains('ready') && __game.drinkView && __game.pool.police && __game.pool.police.length)"):
                break
        except Exception:
            pass
    time.sleep(1)
    c.eval('__vt.start(7)')
    time.sleep(0.2)
    c.eval("import('/src/trailer/director.js').then(() => 'ok')")
for js in args:
    r = c.eval(js)
    print(json.dumps(r, indent=None)[:4000])
for m in c.console()[-10:]:
    print('console:', m)
