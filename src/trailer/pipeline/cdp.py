# Minimal Chrome DevTools Protocol client (websocket-client), for the trailer capture.
import os, json, time, base64, urllib.request
import websocket

PORT = int(os.environ.get("CDP_PORT", 9340))


def targets():
    return json.load(urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/list'))


def page_ws():
    for t in targets():
        if t.get('type') == 'page':
            return t['webSocketDebuggerUrl']
    raise RuntimeError('no page target')


class CDP:
    def __init__(self, ws_url=None, timeout=600):
        self.ws = websocket.create_connection(ws_url or page_ws(), timeout=timeout, max_size=None, suppress_origin=True)
        self.n = 0
        self.events = []

    def send(self, method, params=None):
        self.n += 1
        mid = self.n
        self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get('result', {})
            if 'method' in msg:
                self.events.append(msg)
                if len(self.events) > 2000:
                    del self.events[:1000]

    def eval(self, expr, await_promise=True, timeout_ms=None):
        p = {'expression': expr, 'awaitPromise': await_promise, 'returnByValue': True}
        if timeout_ms:
            p['timeout'] = timeout_ms
        r = self.send('Runtime.evaluate', p)
        if 'exceptionDetails' in r:
            ex = r['exceptionDetails']
            desc = ex.get('exception', {}).get('description') or ex.get('text')
            raise RuntimeError(f'JS error: {desc}')
        return r.get('result', {}).get('value')

    def shot(self, path, fmt='png', quality=None, clip=None):
        p = {'format': fmt, 'captureBeyondViewport': False, 'optimizeForSpeed': True}
        if quality is not None and fmt != 'png':
            p['quality'] = quality
        if clip:
            p['clip'] = clip
        r = self.send('Page.captureScreenshot', p)
        data = base64.b64decode(r['data'])
        with open(path, 'wb') as f:
            f.write(data)
        return len(data)

    def console(self):
        out = []
        for e in self.events:
            if e['method'] == 'Runtime.consoleAPICalled':
                out.append(' '.join(str(a.get('value', a.get('description', ''))) for a in e['params']['args']))
            elif e['method'] == 'Runtime.exceptionThrown':
                d = e['params']['exceptionDetails']
                out.append('EXC ' + str(d.get('exception', {}).get('description') or d.get('text')))
        self.events = []
        return out
