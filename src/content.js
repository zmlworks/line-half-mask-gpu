// 行の半分マスク GPU: 縞の板（engine.js）を、行の半分の窓だけに見せる。
// 窓は clip-path の一本の path。測るのは行の位置だけで、画面の端に近づいたとき、ページが変わったときにだけ測る。
// 窓は文書の座標（position:absolute）に置くので、スクロールは合成の側で窓ごと動く。縞の板は position:fixed のまま（画面に固定）。
// 全画面モードは、窓を外して板を画面全体に出し、板がクリックを受ける。ワンクリックで元に戻る。
// クリック入れ替えモード（ロック）は、上下モードのまま、画面全体を透明な板でふさぐ。ページには何も届かず、クリックで上下が入れ替わる。ホイールのスクロールは通す。終えるとマスクもオフ。
(() => {
  if (globalThis.__lhmg) return;
  const E = globalThis.StripeWanderEngine, L = globalThis.LineHalfMaskLines, api = globalThis.browser || globalThis.chrome;
  const Z = "2147483647", COVER = ["off", "full", "top", "bottom"], MIN_GAP = 60, MARGIN = 0.5;
  let cfg = E.defaults(), ratio = 50, coverage = "off", last = "bottom", lastHalf = "bottom", fs = false, locked = false, lockEl = null;
  let host = null, wrap = null, stage = null, sim = null, anims = [], planTimer = 0, resizeTimer = 0;
  let span = null, measureTimer = 0, measuredAt = 0, mo = null, measures = 0, seed = 0;

  const own = (el) => el === lockEl || (!!host && (el === host || host.contains(el)));
  const half = () => coverage === "top" || coverage === "bottom";
  const dpr = () => window.devicePixelRatio || 1;
  const snap = (v) => Math.round(v * dpr()) / dpr();
  const css = (el, text) => { el.style.cssText = (text + ";").replace(/;/g, "!important;"); };

  // ---- 縞の板（動きは transform のアニメーションだけ）----
  function planNext() {
    const c = E.chunk(sim, 600), prev = anims[anims.length - 1];
    const a = stage.animate(c.frames, { duration: c.ms, fill: "forwards", easing: "linear" });
    anims.push(a);
    const go = () => { while (anims.length > 2) anims.shift().cancel(); planTimer = setTimeout(planNext, Math.max(1000, c.ms - 5000)); };
    if (!prev) return go();
    prev.ready.then(() => {
      a.startTime = prev.startTime + prev.effect.getTiming().duration;
      if (a.startTime + c.ms < document.timeline.currentTime) startPlate();        // 長く止まっていた: 作り直す
      else go();
    });
  }

  function stopPlate() {
    clearTimeout(planTimer);
    anims.forEach((a) => a.cancel());
    anims = [];
    if (host) host.remove();
    host = wrap = stage = sim = span = null;
    removeEventListener("keydown", onKey, true);
    if (mo) { mo.disconnect(); mo = null; }
  }

  function startPlate() {
    if (!host) seed = (Math.random() * 4294967296) >>> 0;      // 始めるたびに角度と流れの向きが変わる（作り直しでは変えない）
    stopPlate();
    host = document.createElement("div");
    css(host, "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none;display:block;z-index:" + Z);
    wrap = document.createElement("div");
    css(wrap, "all:initial;position:fixed;inset:0;overflow:hidden;contain:strict;display:block;z-index:" + Z +
      ";pointer-events:" + (fs ? "auto" : "none"));
    stage = document.createElement("div");
    wrap.appendChild(stage);
    host.appendChild(wrap);
    document.documentElement.appendChild(host);
    const w = innerWidth, h = innerHeight, eff = E.scale(cfg, 1 / dpr()), b = E.stageBox(eff, w, h);     // ズームを割り戻す
    stage.style.cssText = `position:absolute;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;` +
      `transform-origin:${b.ox}px ${b.oy}px;will-change:transform`;
    paint();
    sim = E.createSim(eff, w, h, seed);
    planNext();
    mo = new MutationObserver((rs) => { if (rs.some((r) => !own(r.target))) schedule(MIN_GAP); });
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
    if (fs) bindWrap();
    applyClip();
    measure();
  }

  // 板の色。単色モードは上下モードのときだけ（全行と全画面は縞のまま）。
  function paint() {
    if (stage) stage.style.background = cfg.solid && half() && !fs ? cfg.sc : E.css(E.scale(cfg, 1 / dpr()));
  }

  // ---- 窓 ----
  function applyClip() {
    if (!host) return;
    host.style.setProperty("clip-path", fs ? "none" : `path('${pathOf(span ? span.rects : [])}')`, "important");
  }

  function pathOf(rects) {
    let d = "M0 0";
    for (const r of rects) d += `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}z`;
    return d;
  }

  // 画面の上下 1 画面ぶんまでの行を測る（行番号は文書の最初から通し）。
  function measure() {
    if (!host || fs || coverage === "off") return;
    measuredAt = performance.now();
    measures++;
    const W = innerWidth, H = innerHeight, sx = scrollX, sy = scrollY;
    const lines = L.collectLines(own);
    const bands = L.bands(lines, { left: -W, top: -H, right: 2 * W, bottom: 2 * H }, coverage, ratio);
    const rects = bands.map((b) => ({ x: snap(b.left + sx), y: snap(b.top + sy), w: snap(b.width), h: snap(b.height) }));
    span = { rects, top: sy - H, bottom: sy + 2 * H, left: sx - W, right: sx + 2 * W };
    applyClip();
  }

  function schedule(gap) {
    if (measureTimer || fs || coverage === "off") return;
    measureTimer = setTimeout(() => { measureTimer = 0; measure(); }, Math.max(0, gap - (performance.now() - measuredAt)));
  }

  // 文書のスクロールは窓が合成の側でついてくる。測った範囲の端に近づいたときだけ測り直す。
  function onScroll(e) {
    if (!host || fs) return;
    if (e.target !== document) return schedule(MIN_GAP);
    const de = document.documentElement;
    const edge = (s, size, from, to, max) => (s - from < size * MARGIN && from > 0) || (to - (s + size) < size * MARGIN && to < max);
    if (!span || edge(scrollY, innerHeight, span.top, span.bottom, de.scrollHeight) || edge(scrollX, innerWidth, span.left, span.right, de.scrollWidth)) schedule(MIN_GAP);
  }

  function onResize() {
    clearTimeout(resizeTimer);
    if (host) resizeTimer = setTimeout(startPlate, 150);
  }

  // ズームや、画面の倍率の違うモニターへの移動で devicePixelRatio が変わったら、縞を作り直す。
  function watchDpr() {
    matchMedia(`(resolution: ${dpr()}dppx)`).addEventListener("change", () => { onResize(); watchDpr(); }, { once: true });
  }

  // ---- 全画面 ----
  const SCROLL_KEYS = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
  const stopIt = (e) => e.stopPropagation();
  const noScroll = (e) => e.preventDefault();
  const exitClick = (e) => { e.preventDefault(); e.stopPropagation(); setFs(false); };
  const onKey = (e) => {
    if (e.key === "Escape") setFs(false);
    else if (SCROLL_KEYS.has(e.key)) e.preventDefault();
  };
  const WRAP_EVENTS = [["click", exitClick], ["auxclick", exitClick], ["contextmenu", exitClick], ["wheel", noScroll, { passive: false }],
    ["touchmove", noScroll, { passive: false }], ["mousedown", stopIt], ["mouseup", stopIt], ["pointerdown", stopIt], ["pointerup", stopIt],
    ["dblclick", stopIt], ["touchstart", stopIt], ["touchend", stopIt]];

  function bindWrap() {
    WRAP_EVENTS.forEach(([n, f, o]) => wrap.addEventListener(n, f, o));
    addEventListener("keydown", onKey, true);
    wrap.style.setProperty("pointer-events", "auto", "important");
  }

  function setFs(on) {
    on = !!on && window === window.top;
    if (on === fs) return fs;
    if (on) unlock();
    fs = on;
    if (fs) {
      if (host) { bindWrap(); applyClip(); paint(); }
      else startPlate();
    } else {
      removeEventListener("keydown", onKey, true);
      if (!host) return fs;
      WRAP_EVENTS.forEach(([n, f, o]) => wrap.removeEventListener(n, f, o));
      wrap.style.setProperty("pointer-events", "none", "important");
      if (coverage === "off") stopPlate();
      else { applyClip(); measure(); paint(); }
    }
    return fs;
  }

  // ---- クリック入れ替えモード ----
  const LOCK_EVENTS = ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "auxclick", "contextmenu", "touchstart", "touchend"];
  const toTab = (cmd) => api.runtime.sendMessage({ type: "cmd", cmd }).catch(() => {});      // background 経由で、タブの全フレームに送る
  const lockKey = (e) => { if (e.key === "Escape") toTab({ type: "lock", on: false }); };
  const lockClick = (e) => { e.preventDefault(); e.stopPropagation(); toTab({ type: "swap" }); };

  // 始めるときは上下モードにする（全画面は終える）。終えるとマスクもオフにする。全行・オフ・全画面にしたときは、マスクはそのまま自動で終わる。
  // どのフレームでも locked を持ち、ふさぐ板は一番上のページだけが出す。
  function setLock(on) {
    if (!on) {
      if (locked) { unlock(); setCoverage("off"); }
      return;
    }
    if (fs) setFs(false);
    if (!half()) setCoverage(lastHalf);
    locked = true;
    if (window !== window.top || lockEl) return;
    lockEl = document.createElement("div");
    css(lockEl, "all:initial;position:fixed;inset:0;display:block;cursor:pointer;z-index:" + Z);
    LOCK_EVENTS.forEach((n) => lockEl.addEventListener(n, (e) => { e.preventDefault(); e.stopPropagation(); }));
    lockEl.addEventListener("click", lockClick);
    document.documentElement.appendChild(lockEl);
    addEventListener("keydown", lockKey, true);
  }

  function unlock() {
    locked = false;
    if (!lockEl) return;
    lockEl.remove(); lockEl = null;
    removeEventListener("keydown", lockKey, true);
  }

  // ---- 操作 ----
  function setCoverage(v) {
    coverage = COVER.includes(v) ? v : "off";
    if (half()) lastHalf = coverage;
    else unlock();
    if (coverage !== "off") last = coverage;
    if (coverage === "off") { if (!fs) stopPlate(); }
    else if (!host) startPlate();
    else { applyClip(); measure(); paint(); }
    return state();
  }

  const state = () => ({ coverage, fs, lock: locked, ratio, measures });

  function onMessage(m) {
    if (!m) return;
    if (m.type === "set") setCoverage(m.coverage);
    else if (m.type === "toggle") setCoverage(coverage === "off" ? last : "off");
    else if (m.type === "swap") setCoverage(coverage === "top" ? "bottom" : coverage === "bottom" ? "top" : last === "top" ? "bottom" : "top");
    else if (m.type === "half") setCoverage(coverage === "top" || coverage === "bottom" ? "off" : lastHalf);
    else if (m.type === "full") setCoverage(coverage === "full" ? "off" : "full");
    else if (m.type === "fullscreen") setFs(m.on == null ? !fs : m.on);
    else if (m.type === "lock") setLock(m.on == null ? !locked : m.on);
    return Promise.resolve(state());
  }

  function apply(v) {
    const was = JSON.stringify(cfg), r = ratio;
    cfg = E.normalize(v);
    ratio = Math.max(50, Math.min(90, Math.round(Number(v && v.ratio)) || 50));
    if (host && was !== JSON.stringify(cfg)) startPlate();
    else if (host && r !== ratio) measure();
  }

  globalThis.__lhmg = { setCoverage, setFs, state, apply, measure, get host() { return host; }, get animations() { return anims; }, get rects() { return span ? span.rects : []; } };
  api.runtime.onMessage.addListener(onMessage);
  api.storage.local.get("lhmg").then((r) => apply(r.lhmg));
  api.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.lhmg) apply(ch.lhmg.newValue); });
  addEventListener("scroll", onScroll, { capture: true, passive: true });
  addEventListener("resize", onResize);
  watchDpr();
  if (document.fonts) document.fonts.ready.then(() => schedule(0));
})();
