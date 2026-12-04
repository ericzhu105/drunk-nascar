// Virtual time for deterministic capture. Installed before the page's own scripts.
// Off until __vt.start(): then timers, requestAnimationFrame, performance.now,
// Date.now, Math.random and CSS animations/transitions all follow __vt.step(ms).
(() => {
  const real = {
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
    raf: window.requestAnimationFrame.bind(window),
    caf: window.cancelAnimationFrame.bind(window),
    perfNow: performance.now.bind(performance),
    dateNow: Date.now.bind(Date),
    random: Math.random,
  };
  const VT = (window.__vt = { on: false, now: 0, dateBase: 0, timers: new Map(), rafs: new Map(), id: 1e7, anims: new WeakMap(), real, seed: 1 });

  performance.now = () => (VT.on ? VT.now : real.perfNow());
  Date.now = () => (VT.on ? Math.round(VT.dateBase + VT.now) : real.dateNow());

  window.setTimeout = function (fn, ms, ...args) {
    if (!VT.on) return real.setTimeout(fn, ms, ...args);
    const id = ++VT.id;
    VT.timers.set(id, { at: VT.now + Math.max(0, +ms || 0), fn, args, every: 0 });
    return id;
  };
  window.setInterval = function (fn, ms, ...args) {
    if (!VT.on) return real.setInterval(fn, ms, ...args);
    const id = ++VT.id, every = Math.max(1, +ms || 0);
    VT.timers.set(id, { at: VT.now + every, fn, args, every });
    return id;
  };
  window.clearTimeout = window.clearInterval = function (id) {
    if (VT.timers.has(id)) VT.timers.delete(id);
    else {
      real.clearTimeout(id);
      real.clearInterval(id);
    }
  };
  window.requestAnimationFrame = function (fn) {
    if (!VT.on) return real.raf(fn);
    const id = ++VT.id;
    VT.rafs.set(id, fn);
    return id;
  };
  window.cancelAnimationFrame = function (id) {
    if (VT.rafs.has(id)) VT.rafs.delete(id);
    else real.caf(id);
  };

  // mulberry32
  let s = 1;
  const rnd = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  VT.reseed = (n) => {
    s = n | 0;
    Math.random = rnd;
  };

  VT.start = (seed = 1) => {
    if (VT.on) return;
    VT.now = real.perfNow();
    VT.dateBase = real.dateNow() - VT.now;
    VT.on = true;
    VT.reseed(seed);
  };

  // Paused CSS animations, moved along with virtual time.
  VT.syncAnims = () => {
    for (const a of document.getAnimations()) {
      let st = VT.anims.get(a);
      if (st === undefined) {
        st = VT.now - (a.currentTime || 0);
        VT.anims.set(a, st);
      }
      if (a.playState !== 'paused') a.pause();
      a.currentTime = Math.max(0, VT.now - st);
    }
  };

  VT.fire = (until) => {
    for (let guard = 0; guard < 10000; guard++) {
      let bid = 0, bt = null;
      for (const [id, t] of VT.timers) if (t.at <= until && (!bt || t.at < bt.at || (t.at === bt.at && id < bid))) (bid = id), (bt = t);
      if (!bt) return;
      VT.now = Math.max(VT.now, bt.at);
      if (bt.every) bt.at += bt.every;
      else VT.timers.delete(bid);
      try {
        bt.fn(...bt.args);
      } catch (e) {
        console.error('vt timer', e && e.message);
      }
    }
  };

  // One frame: timers up to now+ms, then the animation-frame callbacks (the game's
  // update and render), then CSS animations.
  VT.step = (ms) => {
    const until = VT.now + ms;
    VT.fire(until);
    VT.now = until;
    const cbs = [...VT.rafs.values()];
    VT.rafs.clear();
    for (const cb of cbs) {
      try {
        cb(VT.now);
      } catch (e) {
        console.error('vt raf', e && e.message, e && e.stack);
      }
    }
    if (VT.after) VT.after();
    VT.syncAnims();
  };
})();
