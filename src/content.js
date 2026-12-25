// 行の半分マスク GPU: 縞の板（engine.js）を、行の半分の窓だけに見せる。
// 窓は clip-path の一本の path。測るのは行の位置だけで、画面の端に近づいたとき、ページが変わったときにだけ測る。
// 窓は文書の座標（position:absolute）に置くので、スクロールは合成の側で窓ごと動く。縞の板は position:fixed のまま（画面に固定）。
// 全画面モードは、窓を外して板を画面全体に出し、板がクリックを受ける。ワンクリックで元に戻る。
// 句点（。．と文の終わりの .）を目立たせる: 赤い字（0）・赤い縦線（1）を窓の上に重ねる、または窓に穴を開けて元の字を見せる（2）。
// クリック入れ替えモード（ロック）は、上下モードのまま、画面全体を透明な板でふさぐ。ページには何も届かず、クリックで上下が入れ替わる。ホイールのスクロールは通す。終えるとマスクもオフ。
(() => {
  if (globalThis.__lhmg) return;
  const E = globalThis.StripeWanderEngine, L = globalThis.LineHalfMaskLines, api = globalThis.browser || globalThis.chrome;
  const Z = 2147483647, DOT = 5, COVER = ["off", "full", "top", "bottom"], MIN_GAP = 60, MARGIN = 0.5;
  let cfg = E.defaults(), ratio = 50, coverage = "off", last = "bottom", lastHalf = "bottom", fs = false, locked = false, pick = false, lockEl = null, marksEl = null;
  let stripeCopies = [], orbOn = false, orbWait = false, restEl = null, orbEl = null, inkEl = null, orbTimer = 0, orbRow = 0, orbPhase = "bottom", orbNext = null, orbHere = null;   // orbNext: 上へ進む・文単位のときの次の位置、orbHere: いま流した位置
  let host = null, wrap = null, stage = null, restOn = false, sim = null, anims = [], planTimer = 0, resizeTimer = 0;
  let span = null, measureTimer = 0, measuredAt = 0, mo = null, measures = 0, seed = 0;

  const own = (el) => el === lockEl || el === orbEl || (!!orbEl && orbEl.contains(el)) || (!!marksEl && (el === marksEl || marksEl.contains(el))) || (!!host && (el === host || host.contains(el)));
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
      if (!anims.includes(a)) return;                // 途中で止めた（単色になった）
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
    if (marksEl) marksEl.remove();
    marksEl = null;
    hideRest();                                   // 全行を隠すモードの重ねも外す
    sentEl = null;                                // 文ごとの色の板は host と一緒に外れる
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
    if (cfg.pa || cfg.pb) {                 // 窓の clip-path に切られないよう、窓とは別の重ね
      marksEl = document.createElement("div");
      css(marksEl, "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none;display:block;z-index:" + Z);
      document.documentElement.appendChild(marksEl);
    }
    paint();
    mo = new MutationObserver((rs) => { if (rs.some((r) => !own(r.target))) schedule(MIN_GAP); });
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
    if (fs) bindWrap();
    applyClip();
    measure();
  }

  // 板の見た目。単色モードは上下モードのときだけ（全行と全画面は縞のまま）。単色のときは、画面の大きさの一色の板にするだけで、縞の動き（sim）は止める。
  // 縞のときは、まだ動いていなければ、画面より大きい板を置いて縞の動きを始める（seed は同じなので、単色と行き来しても角度と流れの向きは変わらない）。
  const isSolid = () => cfg.solid && half() && !fs;
  function paint() {
    if (!stage) return;
    if (isSolid()) {
      clearTimeout(planTimer);
      anims.forEach((a) => a.cancel());
      anims = [];
      sim = null;
      stage.style.cssText = "position:absolute;inset:0;background:" + cfg.sc;
      return;
    }
    const eff = E.scale(cfg, 1 / dpr());             // ズームを割り戻す
    if (sim) { stage.style.background = E.css(eff); return; }
    const w = innerWidth, h = innerHeight, b = E.stageBox(eff, w, h);
    stage.style.cssText = `position:absolute;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;` +
      `transform-origin:${b.ox}px ${b.oy}px;will-change:transform;background:${E.css(eff)}`;
    sim = E.createSim(eff, w, h, seed);
    planNext();
  }

  // ---- 窓 ----
  // 全行を隠すモード（orbAll）: 玉が動いているあいだ、通常の半行の窓はそのままにして、残りの半分を「重ね」（restEl）で覆う。
  // 重ねは全行の窓で切り抜き、その中で、玉と同じ位置・大きさの透明な箱を玉と同じ transform で動かす。箱の上下左右には、外へ大きく伸びる板を置く。
  // 箱の中は、円の外だけを塗る（1 つの円なら円の中だけ透明な radial-gradient、2 つの円なら箱から円の和を抜く静的な clip-path）。clip-path は動かさない。
  // 円の外は全行が隠れ、円の中は重ねが抜けるので、通常の窓のとおり行の半分だけが見える。玉が止まっているあいだ・次の行までの間は、窓を上下とも覆う。
  const restWanted = () => cfg.orbAll && orbOn && restOn && !orbWait && !fs && half();

  function showRest() {
    if (!restEl) {
      restEl = document.createElement("div");
      css(restEl, "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none;display:block;z-index:" + Z);
      document.documentElement.appendChild(restEl);
    }
    setClip(restEl, `path('${pathOf(span ? span.full : [], [])}')`);
  }

  function hideRest() {
    if (restEl) restEl.remove();
    restEl = null;
  }

  // 1 文ごとに色を変える（orbPastel）: 単色モードの全行隠し（orbAll）で、隠している行を 5 色のパステルで文ごとに塗り分ける。
  // 色は文の順番（文書の最初から、見た目の順）で回すので、スクロールしても変わらない。文のないところは単色の色（sc）のまま。
  // 玉が動いているあいだは、重ね（restEl）の中の、玉の穴の周りの板・幕を、玉と同じ transform で動く窓にして、
  // 中に同じ板を逆向きの transform で戻して置く（縞の写しと同じやり方）。円（窓）の中は板がないので、これまでどおり見える。毎フレームの JavaScript はない。
  // 窓（host）の側で隠れている半分にも、同じ板を置く。
  // 玉が動いていないあいだ・次の行までの間は、重ねがないので、窓（host、全行の窓で切り抜き）の中の一色の板の上に同じ板を置く。
  const PASTEL = ["#bcdcf7", "#c6ecc6", "#fbeab0", "#f8cdd9", "#dccff6"];
  const pastelOn = () => cfg.orbPastel && cfg.solid && cfg.orbAll && half() && !fs;
  let sentEl = null;
  function pastelPlate() {
    const plate = document.createElement("div"), rows = new Map();
    plate.style.cssText = "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;display:block;pointer-events:none;z-index:" + Z;
    span.sents.forEach((ss, i) => { for (const s of ss) { if (!rows.has(s.r)) rows.set(s.r, []); rows.get(s.r).push({ ...s, c: PASTEL[i % 5] }); } });
    for (const [row, ps] of rows) {
      ps.sort((a, b) => a.left - b.left);
      const ls = span.lines.filter((l) => l.row === row), top = Math.min(...ls.map((l) => l.top)), bottom = Math.max(...ls.map((l) => l.bottom));
      if (bottom < span.top || top > span.bottom) continue;      // 測った範囲（画面の上下 1 画面ぶん）の外の行は作らない
      ps.forEach((p, k) => {                                   // 文と文のあいだ・行の端までは、となりの文の色で埋める
        const left = k ? (ps[k - 1].right + p.left) / 2 : Math.min(p.left, ...ls.map((l) => l.left));
        const right = k + 1 < ps.length ? (p.right + ps[k + 1].left) / 2 : Math.max(p.right, ...ls.map((l) => l.right));
        const d = document.createElement("div");
        d.style.cssText = `all:initial;position:absolute;left:${snap(left)}px;top:${snap(top)}px;width:${snap(right) - snap(left)}px;height:${snap(bottom) - snap(top)}px;display:block;pointer-events:none;background:${p.c}`;
        plate.appendChild(d);
      });
    }
    return plate;
  }
  const pastelReady = () => pastelOn() && span && span.sents && span.sents.length;
  // 玉と一緒に動く板 d を、中の板が見える窓にする。(ox, oy) は、動き始め（transform なし）のときの d の左上（文書の座標）。戻り値は逆向きの動き。
  function pastelWindow(d, ox, oy, keys, timing) {
    d.style.background = "";
    d.style.overflow = "hidden";
    const back = document.createElement("div"), plate = pastelPlate();
    back.style.cssText = "all:initial;position:absolute;inset:0;display:block;pointer-events:none";
    plate.style.left = -ox + "px";
    plate.style.top = -oy + "px";
    back.appendChild(plate);
    d.appendChild(back);
    return back.animate(keys, timing);
  }
  // 窓（host）の中の板。玉が動いていないあいだの全行隠しで使う。
  function showSent() {
    if (sentEl) sentEl.remove();
    sentEl = null;
    if (!host || !pastelReady()) return;   // 玉が動いているあいだは、窓（交互の半分）の側の隠れた半分を塗り分ける
    sentEl = pastelPlate();
    host.appendChild(sentEl);
  }

  // 玉の 1 回ぶんの穴。group は円の中心の高さ（文書の座標）、D は直径。戻り値は箱の動き（玉と同時に始める）。
  function cutHole(group, D, pts, timing) {
    if (!restEl) return null;
    restEl.replaceChildren();
    const big = Math.ceil((innerWidth + innerHeight) * 1.5);   // 玉が画面の端から端まで動いても、板が画面を覆いきる長さ
    const top = Math.min(...group) - D / 2, h = Math.max(...group) - Math.min(...group) + D, bg = cfg.sc;
    const box = document.createElement("div");
    box.style.cssText = `all:initial;position:absolute;left:0;top:${top}px;width:${D}px;height:${h}px;display:block;will-change:transform`;
    const panel = (l, t, w, hh) => { const d = document.createElement("div"); d.style.cssText = `all:initial;position:absolute;left:${l}px;top:${t}px;width:${w}px;height:${hh}px;display:block;background:${bg}`; box.appendChild(d); };
    panel(-big, 0, big, h); panel(D, 0, big, h); panel(-big, -big, D + 2 * big, big); panel(-big, h, D + 2 * big, big);   // 上下の板は左右にも広げる
    const hole = document.createElement("div"), circles = group.map((cy) => `M0 ${cy - top}a${D / 2} ${D / 2} 0 1 0 ${D} 0a${D / 2} ${D / 2} 0 1 0 ${-D} 0`).join("");
    hole.style.cssText = `all:initial;position:absolute;inset:0;display:block;` + (group.length > 1
      ? `background:${bg};clip-path:path('M0 0H${D}V${h}H0Z${circles}')`
      : `background:radial-gradient(circle closest-side,transparent calc(100% - ${1 / dpr()}px),${bg} 100%)`);   // 円の中は透明、外は板の色。境目のなめらかさは 1 画素
    box.appendChild(hole);
    const made = [box.animate(pts.map((p) => ({ transform: `translateX(${p.x - D / 2}px)`, offset: p.t })), timing)];
    if (!cfg.solid) {                                        // 縞: 板を上下左右に広げて 1 枚にし、円のところだけ静的なマスクで抜く
      const W = D + 2 * big, H = h + 2 * big, R = D / 2, cx = big + R;
      box.style.left = -big + "px"; box.style.top = top - big + "px"; box.style.width = W + "px"; box.style.height = H + "px";
      box.replaceChildren();
      if (group.length > 1) box.style.clipPath = "path('M0 0H" + W + "V" + H + "H0Z" + group.map((cy) => "M" + (cx - R) + " " + (big + cy - top) + "a" + R + " " + R + " 0 1 0 " + D + " 0a" + R + " " + R + " 0 1 0 " + (-D) + " 0").join("") + "')";
      else box.style.maskImage = `radial-gradient(circle ${R}px at ${cx}px ${big + group[0] - top}px,transparent ${R - 1 / dpr()}px,#000 ${R}px)`;
      made.push(restStripe(box, -big, top - big, pts.map((p) => ({ transform: `translateX(${D / 2 - p.x}px)`, offset: p.t })), timing));
    }
    restEl.appendChild(box);
    if (pastelReady() && cfg.solid) {                         // 文ごとの色: 周りの板と円の外を窓にして、重ねの下の板と同じ板を見せる
      const back = pts.map((p) => ({ transform: `translateX(${D / 2 - p.x}px)`, offset: p.t }));
      for (const d of [...box.children]) if (d !== hole) made.push(pastelWindow(d, parseFloat(d.style.left), top + parseFloat(d.style.top), back, timing));
      made.push(pastelWindow(hole, 0, top, back, timing));
      if (group.length === 1) { hole.style.background = ""; hole.style.maskImage = `radial-gradient(circle closest-side,transparent calc(100% - ${1 / dpr()}px),#000 100%)`; }
    }
    return made;
  }

  // 軽量モード（orbLite）の全行を隠すモード: 円の穴の代わりに、見えている窓の幅（D）の左右を 2 枚の四角い幕で覆う。
  // 幕は重ね（restEl、全行の窓で切り抜き）の中に置き、左の幕は右端、右の幕は左端を窓の縁に合わせて、どちらも transform だけで動かす。
  // 幕の縦は、流れている隙間（見えている帯 g.yA〜g.yB）だけ。その上下には、横に大きく伸びる板を置いて全行の残りを覆う。
  // そのため、窓の外は全ての行が隠れ、窓の中は通常の窓のとおり行の半分だけが見える。
  function cutCurtains(g, D, pts, timing) {
    if (!restEl) return null;
    restEl.replaceChildren();
    const big = Math.ceil((innerWidth + innerHeight) * 1.5);
    const top = snap(g.yA), h = snap(g.yB) - top, bg = cfg.sc;
    const box = document.createElement("div"), made = [];
    box.style.cssText = `all:initial;position:absolute;left:0;top:${top}px;width:1px;height:${h}px;display:block`;
    for (const [t, hh] of [[-big, big], [h, big]]) {            // 上下の板（左右にも広げる）
      const d = document.createElement("div");
      d.style.cssText = `all:initial;position:absolute;left:${-big}px;top:${t}px;width:${2 * big}px;height:${hh}px;display:block;background:${bg}`;
      box.appendChild(d);
      if (!cfg.solid) restStripe(d, -big, top + t);
    }
    for (const side of [-1, 1]) {
      const d = document.createElement("div"), keys = pts.map((p) => ({ transform: `translateX(${p.x + side * D / 2}px)`, offset: p.t }));
      d.style.cssText = `all:initial;position:absolute;left:${side < 0 ? -big : 0}px;top:0;width:${big}px;height:${h}px;display:block;background:${bg};will-change:transform`;
      box.appendChild(d);
      made.push(d.animate(keys, timing));
      if (!cfg.solid) made.push(restStripe(d, side < 0 ? -big : 0, top, pts.map((p) => ({ transform: `translateX(${-p.x - side * D / 2}px)`, offset: p.t })), timing));
    }
    restEl.appendChild(box);
    if (pastelReady()) {                                     // 文ごとの色: 上下の板と左右の幕を窓にする
      const kids = [...box.children];
      for (const d of kids.slice(0, 2)) made.push(pastelWindow(d, -big, top + parseFloat(d.style.top), [{ transform: "none" }], timing));
      for (const [j, side] of [[2, -1], [3, 1]]) made.push(pastelWindow(kids[j], side < 0 ? -big : 0, top, pts.map((p) => ({ transform: `translateX(${-p.x - side * D / 2}px)`, offset: p.t })), timing));
    }
    return made;
  }

  // 重ねの板に、縞の板の写しを置く（縞のときだけ）。写しの外側に、板の横の動きを打ち消す層（逆向きの transform）を置くので、写しは画面に固定されて見える。
  // 写しの位置は、親の左上（文書の座標 dx, dy）から、画面に固定の縞の板の位置までのずれ。戻り値は打ち消しの動き（玉と同時に始める）。
  function restStripe(parent, dx, dy, keys, timing) {
    parent.style.background = "";
    parent.style.overflow = "hidden";
    const back = document.createElement("div"), cp = stage.cloneNode(false);
    back.style.cssText = "all:initial;position:absolute;inset:0;display:block";
    cp.style.position = "absolute";
    cp.style.left = scrollX + parseFloat(stage.style.left) - dx + "px";
    cp.style.top = scrollY + parseFloat(stage.style.top) - dy + "px";
    back.appendChild(cp);
    parent.appendChild(back);
    restCopies.push(cp);
    return keys ? back.animate(keys, timing) : null;
  }
  let restCopies = [];

  // 重ねの縞の写しに、縞の板の動きを写して開始時刻をそろえる。スクロールのときは、虫眼鏡の写しと同じようにずらす。
  function syncRest() {
    const src = stage ? stage.getAnimations() : [];
    for (const cp of restCopies) {
      if (!cp.isConnected) continue;
      for (const a of src) {
        const an = cp.animate(a.effect.getKeyframes(), a.effect.getTiming()), match = () => { if (a.playState === "idle" || !cp.isConnected) return an.cancel(); an.startTime = a.startTime; if (a.playState === "paused") an.pause(); };   // 板の動きがまだ始まっていなければ（startTime が null）、始まってからそろえる
        if (a.startTime == null) a.ready.then(match, () => {});
        else match();
      }
      stripeCopies.push({ cp, sx: scrollX, sy: scrollY });
    }
    restCopies = [];
  }

  function clearHole() {
    restOn = false;
    hideRest();
  }

  // clip-path を、いまの値と違うときだけ書き換える（同じなら、切り抜きを作り直させない）。
  const lastClip = new WeakMap();
  const setClip = (el, v) => { if (lastClip.get(el) === v) return; lastClip.set(el, v); el.style.setProperty("clip-path", v, "important"); };

  function applyClip() {
    if (!host) return;
    setClip(host, fs ? "none" : `path('${pathOf(span ? span.rects : [], span ? span.holes : [])}')`);
  }

  // 窓は時計回り、穴は反時計回り（nonzero の塗りで、窓の中の穴が抜ける）。穴は必ず窓の中だけにする。
  function pathOf(rects, holes) {
    let d = "M0 0";
    for (const r of rects) d += `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}z`;
    for (const r of holes) d += `M${r.x} ${r.y}v${r.h}h${r.w}v${-r.h}z`;
    return d;
  }

  // 句点の四角 m（窓と同じく画面の画素に丸める）と、窓 rects の重なり。
  function holesOf(marks, rects) {
    const out = [];
    for (const m of marks) for (const r of rects) {
      const x0 = Math.max(snap(m.x), r.x), y0 = Math.max(snap(m.y), r.y), x1 = Math.min(snap(m.x + m.w), r.x + r.w), y1 = Math.min(snap(m.y + m.h), r.y + r.h);
      if (x1 > x0 && y1 > y0) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }

  // 字の墨の中心（四角の左端から）。「。」は字の枠の左下寄りにあるので、縦線を墨の位置に合わせるのに使う。
  const ink = new Map();
  let inkCtx = null;
  function inkCenter(st, ch) {
    const font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`, key = font + ch;
    let v = ink.get(key);
    if (v === undefined) {
      inkCtx = inkCtx || document.createElement("canvas").getContext("2d");
      inkCtx.font = font;
      const t = inkCtx.measureText(ch);
      ink.set(key, v = (t.actualBoundingBoxRight - t.actualBoundingBoxLeft) / 2);
    }
    return v;
  }

  // 赤い字（同じ書体・大きさ・位置）か、赤い縦線（墨の位置、行の高さ）を、窓の上に重ねる。文書の座標なので、スクロールは合成の側でついてくる。
  function drawMarks(marks) {
    if (!marksEl) return;
    const frag = document.createDocumentFragment(), styles = new Map(), w = 2 / dpr();
    for (const m of marks) {
      let st = styles.get(m.el);
      if (!st) styles.set(m.el, st = getComputedStyle(m.el));
      if (cfg.pb) {                                     // B: 赤い縦線（先に置く。A があれば字がその上）
        const d = document.createElement("div");
        css(d, `all:initial;position:absolute;left:${snap(m.x + inkCenter(st, m.ch) - w / 2)}px;top:${m.y}px;width:${w}px;height:${m.h}px;display:block;background:#ff0000`);
        frag.appendChild(d);
      }
      if (cfg.pa) {                                     // A: 赤い字
        const d = document.createElement("div");
        css(d, `all:initial;position:absolute;left:${m.x}px;top:${m.y}px;display:block;white-space:pre;color:#ff0000;line-height:${m.h}px;` +
          `font-family:${st.fontFamily};font-size:${st.fontSize};font-weight:${st.fontWeight};font-style:${st.fontStyle}`);
        d.textContent = m.ch;
        frag.appendChild(d);
      }
    }
    marksEl.replaceChildren(frag);
    marksEl.style.zIndex = cfg.orbAll && !restWanted() ? Z - 1 : Z;   // 全行を隠すモードで重ねが出ていないあいだ（間・止めているあいだ）は、印を窓の下に置く。重ねが出ているあいだは窓の上・重ねの下で、円（窓）の中では通常どおり見せる
  }

  // 画面の上下 1 画面ぶんまでの行を測る（行番号は文書の最初から通し）。
  function measure() {
    if (!host || fs || coverage === "off") return;
    measuredAt = performance.now();
    measures++;
    const W = innerWidth, H = innerHeight, sx = scrollX, sy = scrollY;
    const view = { left: -W, top: -H, right: 2 * W, bottom: 2 * H };
    const rest = restWanted();
    const cov = orbWait || (cfg.orbAll && !rest) ? "full" : coverage;   // 次の行までの間と、全行を隠すモード（orbAll）で玉が動いていないあいだは、上下とも覆う
    const punct = cfg.pa || cfg.pb || cfg.pc, eng = cfg.eng && cov !== "full", sent = (orbOn && cfg.orbOrder === "sentence") || pastelOn();
    const lines = L.collectLines(own, punct || eng || sent || orbOn ? { view, punct, eng, sent, band: orbOn ? view : null } : null);   // 玉が動くあいだは、長い空白を飛ぶための字の位置も同じ走査で集める
    const bands = L.bands(lines, view, cov, ratio);
    const rects = bands.map((b) => ({ x: snap(b.left + sx), y: snap(b.top + sy), w: snap(b.width), h: snap(b.height) }));
    const marks = lines.marks.map((m) => ({ x: m.left + sx, y: m.top + sy, w: m.width, h: m.height, ch: m.ch, el: m.el }));
    const holes = cfg.pc ? holesOf(marks, rects) : [];
    const rows = orbOn || pastelOn() ? lines.map((l) => ({ row: l.row, left: l.left + sx, top: l.top + sy, right: l.right + sx, bottom: l.bottom + sy })) : null;
    const sents = sent ? lines.sents.map((ss) => ss.map((s) => ({ r: s.r, left: s.left + sx, right: s.right + sx, top: s.top + sy, bottom: s.bottom + sy }))) : null;   // 文ごとの行の横幅（文書の座標）
    const chars = orbOn ? lines.chars.map((c) => ({ left: c.left + sx, right: c.left + c.width + sx, top: c.top + sy, bottom: c.top + c.height + sy, em: parseFloat(getComputedStyle(c.el).fontSize) || c.height })) : null;   // 長い空白を飛ぶために、字の位置
    if (eng) {                                   // 英文の単語: 境目を動かす。足す帯は窓と同じ向き、外す帯は穴と同じ逆向き
      const eb = L.englishBands(lines, lines.words, cov, ratio, cfg.engRatio), doc = (b) => ({ x: snap(b.left + sx), y: snap(b.top + sy), w: snap(b.width), h: snap(b.height) });
      for (const b of eb.add) rects.push(doc(b));
      holes.push(...holesOf(eb.cut.map(doc), rects));
    }
    const full = rest ? L.bands(lines, view, "full", ratio).map((b) => ({ x: snap(b.left + sx), y: snap(b.top + sy), w: snap(b.width), h: snap(b.height) })) : [];
    span = { rects, holes, marks, full, lines: rows, chars, sents, top: sy - H, bottom: sy + 2 * H, left: sx - W, right: sx + 2 * W };
    drawMarks(marks);
    applyClip();
    if (restWanted()) showRest(); else hideRest();
    showSent();
  }

  function schedule(gap) {
    if (measureTimer || fs || coverage === "off") return;
    measureTimer = setTimeout(() => { measureTimer = 0; measure(); }, Math.max(0, gap - (performance.now() - measuredAt)));
  }

  // 文書のスクロールは窓が合成の側でついてくる。測った範囲の端に近づいたときだけ測り直す。
  function onScroll(e) {
    if (!host || fs) return;
    if (e.target !== document) return schedule(MIN_GAP);
    for (const c of stripeCopies) { if (!c.cp.isConnected) continue; c.cp.style.left = parseFloat(c.cp.style.left) + scrollX - c.sx + "px"; c.cp.style.top = parseFloat(c.cp.style.top) + scrollY - c.sy + "px"; c.sx = scrollX; c.sy = scrollY; }   // 縞は画面に固定なので、虫眼鏡の中の写しもスクロールぶんずらす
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
    if (on) { unlock(); stopOrb(true); }
    fs = on;
    if (fs && marksEl) marksEl.replaceChildren();
    if (fs) {
      if (host) { bindWrap(); applyClip(); paint(); showSent(); }   // 全画面では文ごとの色を出さない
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

  // ---- クリック入れ替えモード・クリックで色反転の玉モード ----
  // どちらも、ページの上に透明な板を置いて、ホイールのスクロール以外の操作をふさぐ。Esc で終わる。
  // クリック入れ替えモード（locked）: クリックで上下を入れ替える。クリックで色反転の玉モード（pick）: クリックした近くの隙間から色反転の玉を流す。
  const LOCK_EVENTS = ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "auxclick", "contextmenu", "touchstart", "touchend"];
  const toTab = (cmd) => api.runtime.sendMessage({ type: "cmd", cmd }).catch(() => {});      // background 経由で、タブの全フレームに送る
  const lockKey = (e) => { if (e.key === "Escape") toTab({ type: pick ? "pick" : "lock", on: false }); };
  const lockClick = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (pick) setOrb(true, { x: e.clientX + scrollX, y: e.clientY + scrollY });   // 玉は一番上のページだけで流れる
    else toTab({ type: "swap" });
  };

  // 始めるときは上下モードにする（全画面と、もう一方のモードは終える）。終えるとマスクもオフにする。全行・オフ・全画面にしたときは、マスクはそのまま自動で終わる。
  // どのフレームでも locked / pick を持ち、ふさぐ板は一番上のページだけが出す。
  function setLock(on, kind = "lock") {
    const isOn = kind === "pick" ? pick : locked;
    if (!on) {
      if (isOn) { unlock(); setCoverage("off"); }
      return;
    }
    if (isOn) return;
    unlock();
    if (fs) setFs(false);
    if (!half()) setCoverage(lastHalf);
    if (kind === "pick") pick = true; else locked = true;
    if (window !== window.top) return;
    lockEl = document.createElement("div");
    css(lockEl, "all:initial;position:fixed;inset:0;display:block;cursor:pointer;z-index:" + Z);
    LOCK_EVENTS.forEach((n) => lockEl.addEventListener(n, (e) => { e.preventDefault(); e.stopPropagation(); }));
    lockEl.addEventListener("click", lockClick);
    document.documentElement.appendChild(lockEl);
    addEventListener("keydown", lockKey, true);
  }

  function unlock() {
    if (pick) stopOrb(true);
    locked = pick = false;
    if (!lockEl) return;
    lockEl.remove(); lockEl = null;
    removeEventListener("keydown", lockKey, true);
  }

  // ---- 色反転の玉 ----
  // 上下モードで、見えている隙間（上を隠す行の下半分と、下を隠す行の上半分のあいだ）を、円（玉）が流れる（既定は右端から左端へ）。
  // 玉は、後ろの色を反転する円（色反転、既定）か、半透明の色つきの円（色指定。下の字はきらめきの色で光る）。
  // 1 回流れ終わるたびに上下を入れ替える（隙間が 1 行下に移る）。画面の下まで来たら終わり、上下は始める前の向きに戻す。
    const hidesTop = (r) => (r % 2 === 0) !== (coverage === "bottom");

  // 次の行までの間（orbPause）を終える。待っている途中なら、上下とも覆った窓を交互の半分に戻す。
  function endWait() {
    if (!orbWait) return;
    orbWait = false;
    if (host && !fs && half()) measure();
  }

  function stopOrb(restore) {
    clearTimeout(orbTimer);
    const rest = !!restEl;
    clearHole();
    endWait();
    if (rest && cfg.orbAll && orbOn && !orbWait && host && !fs) measure();   // 重ねが出ていたら、窓を上下ともに戻す
    if (orbEl) { orbEl.remove(); orbEl = null; }
    if (!orbOn) return;
    orbOn = false;
    if (restore && half() && coverage !== orbPhase) setCoverage(orbPhase);
  }

  // 始める（すでに走っていれば、元の向きに戻して最初から）。上下モードでなければ上下モードにし、全画面は終える。一番上のページだけ。
  // at: クリックした点（文書の座標）。あれば、その近くの隙間から始める。
  function setOrb(on, at) {
    stopOrb(true);
    if (!on || window !== window.top) return;
    if (fs) setFs(false);
    if (!half()) setCoverage(lastHalf);
    orbOn = true; orbPhase = coverage; orbRow = -Infinity; orbNext = orbHere = null;
    orbEl = document.createElement("div");
    orbEl.style.cssText = "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none;display:block";
    document.documentElement.appendChild(orbEl);
    measure();                                                  // 行の位置つきで測り直す
    nextPass(true, at);
  }

  const boxOf = (ls) => ls && { h: ls.reduce((m, l) => m + l.bottom - l.top, 0) / ls.length, top: Math.min(...ls.map((l) => l.top)), bottom: Math.max(...ls.map((l) => l.bottom)), left: Math.min(...ls.map((l) => l.left)), right: Math.max(...ls.map((l) => l.right)) };

  // 次の隙間を探して 1 回流す。first: 最初は、画面の一番上の行の上半分（その行のすぐ上の隙間）から。以降は、1 行ずつ下の隙間へ（必要なら入れ替えてから）。
  // at（クリックした点）があれば、最初は画面の中でその点にいちばん近い行から。点が行の上半分より上ならその行の上半分、下ならその行と次の行の隙間。
  function nextPass(first, at) {
    if (cfg.orbOrder === "up") return nextUp(first, at);
    if (cfg.orbOrder === "sentence") return nextSent(first, at);
    if (!orbOn || !span || !span.lines) return stopOrb(true);
    const sx = scrollX, sy = scrollY, W = innerWidth, H = innerHeight, frac = ratio / 100, rows = rowsOf(), lh = medianH(rows);
    let from = -Infinity;
    if (first && at) {
      const c = nearestRow(rows, at, sy, H);
      if (c) {
        from = c.row;
        if (!c.upper) { first = false; orbRow = from; }
      }
    }
    for (const r of [...rows.keys()].sort((p, q) => p - q)) {
      if (r < orbRow || r < from) continue;
      const a = boxOf(rows.get(r));
      if (first) {
        if (a.bottom <= sy || a.top >= sy + H) continue;                         // 画面の一番上の行を探す
        if (hidesTop(r)) setCoverage(coverage === "top" ? "bottom" : "top");     // その行の上半分が見えるように
        const yB = a.top + (a.bottom - a.top) * (1 - frac);
        return runPass(r - 1, lh, { yA: a.top, yB, cy: (a.top + yB) / 2, left: Math.max(a.left, sx), right: Math.min(a.right, sx + W), top: a, bottom: a });
      }
      const b = boxOf(rows.get(r + 1));
      if (!b || b.top <= a.top + (a.bottom - a.top) / 2) continue;              // 次の行が真下にない（段の終わりなど）
      const yA = a.top + (a.bottom - a.top) * frac, yB = b.top + (b.bottom - b.top) * (1 - frac), cy = (yA + yB) / 2;
      if (cy < sy || cy > sy + H) continue;
      if (!hidesTop(r)) setCoverage(coverage === "top" ? "bottom" : "top");
      return runPass(r, lh, { yA, yB, cy, left: Math.max(Math.min(a.left, b.left), sx), right: Math.min(Math.max(a.right, b.right), sx + W), top: a, bottom: b });
    }
    stopOrb(true);
  }

  // ---- 玉の進み方（orbOrder）: 「上へ進む」（up）と「上から文単位で逆」（sentence）----
  // 位置 p は { a, b, sa, sb }。a は上の行、b は下の行（行番号）。a = b なら 1 行だけの位置で、a = -1 なら行 b の上半分、b がなければ行 a の下半分。
  // sa・sb は、その行で玉が流れる横幅（文単位のときだけ。なければ行の幅）。
  // 下へ進むときの流れ方と同じで、行と行のあいだの位置では上の行の下半分と下の行の上半分が見え、1 行だけの位置ではその半分が見える。
  const rowsOf = () => { const rows = new Map(); for (const l of span.lines) { if (!rows.has(l.row)) rows.set(l.row, []); rows.get(l.row).push(l); } return rows; };
  const medianH = (rows) => { const hs = [...rows.values()].map((ls) => boxOf(ls).h).sort((p, q) => p - q); return hs[hs.length >> 1]; };   // ふつうの行の高さ（中央値）
  // クリックした点 at にいちばん近い、画面の中の行 { row, upper }（点がその行の真ん中より上なら upper）。なければ null。
  function nearestRow(rows, at, sy, H) {
    let best = Infinity, hit = null;
    for (const [row, ls] of rows) {
      const a = boxOf(ls), d = Math.hypot(Math.max(a.left - at.x, 0, at.x - a.right), Math.max(a.top - at.y, 0, at.y - a.bottom));
      if (a.bottom <= sy || a.top >= sy + H || d >= best) continue;
      best = d; hit = { row, upper: at.y < (a.top + a.bottom) / 2 };
    }
    return hit;
  }
  const below = (a, b) => !!a && !!b && b.top > a.top + (a.bottom - a.top) / 2;   // b が a の真下にある

  // 上へ進む: 下から上へ、行の下半分 → 行と行のあいだ → … → 一番上の行の上半分。
  // 位置の並び（下から）: いちばん下の見えている行 b の下半分 {-1, b}、あいだ {r, r+1}（r を 1 ずつ減らす）、いちばん上の見えている行 t の上半分 {t, -1}。
  function upSeq(rows, sy, H) {
    const vis = [...rows.keys()].filter((r) => { const a = boxOf(rows.get(r)); return a.bottom > sy && a.top < sy + H; }).sort((p, q) => p - q);
    if (!vis.length) return [];
    const seq = [{ a: -1, b: vis[vis.length - 1] }];
    for (let i = vis.length - 1; i > 0; i--) if (below(boxOf(rows.get(vis[i - 1])), boxOf(rows.get(vis[i])))) seq.push({ a: vis[i - 1], b: vis[i] });
    seq.push({ a: vis[0], b: -1 });
    return seq;
  }

  // 文の中の位置（下から上へ）: 最後の行の下半分、あいだ、最初の行の上半分。1 行の文なら、下半分 → 上半分。
  function sentSteps(ss) {
    const n = ss.length, st = [{ a: -1, b: ss[n - 1].r, sb: ss[n - 1] }];
    for (let i = n - 2; i >= 0; i--) st.push({ a: ss[i].r, b: ss[i + 1].r, sa: ss[i], sb: ss[i + 1] });
    st.push({ a: ss[0].r, b: -1, sa: ss[0] });
    return st;
  }
  const sentVisible = (ss, sy, H) => ss.some((s) => s.bottom > sy && s.top < sy + H);
  const distTo = (s, at) => Math.hypot(Math.max(s.left - at.x, 0, at.x - s.right), Math.max(s.top - at.y, 0, at.y - s.bottom));

  // 位置 p の隙間を流す。見えていなければ false。
  function playPos(p, rows, lh, sy, H, sx, W, frac) {
    const A = p.a >= 0 ? boxOf(rows.get(p.a)) : null, B = p.b >= 0 ? boxOf(rows.get(p.b)) : null;
    const clip = (l, r) => ({ left: Math.max(l, sx), right: Math.min(r, sx + W) });
    let g;
    if (p.a < 0) {                                             // 行 b の下半分
      if (!B) return false;
      const yA = B.top + (B.bottom - B.top) * frac;
      if ((yA + B.bottom) / 2 < sy || (yA + B.bottom) / 2 > sy + H) return false;
      if (!hidesTop(p.b)) setCoverage(coverage === "top" ? "bottom" : "top");   // その行の下半分が見えるように
      const e = p.sb || B;
      g = { yA, yB: B.bottom, cy: (yA + B.bottom) / 2, ...clip(e.left, e.right), top: B, bottom: B };
    } else if (p.b < 0) {                                      // 行 a の上半分
      if (!A) return false;
      const yB = A.top + (A.bottom - A.top) * (1 - frac);
      if ((A.top + yB) / 2 < sy || (A.top + yB) / 2 > sy + H) return false;
      if (hidesTop(p.a)) setCoverage(coverage === "top" ? "bottom" : "top");    // その行の上半分が見えるように
      const e = p.sa || A;
      g = { yA: A.top, yB, cy: (A.top + yB) / 2, ...clip(e.left, e.right), top: A, bottom: A };
    } else {                                                   // 行 a と行 b のあいだ
      if (!below(A, B)) return false;
      const yA = A.top + (A.bottom - A.top) * frac, yB = B.top + (B.bottom - B.top) * (1 - frac), cy = (yA + yB) / 2;
      if (cy < sy || cy > sy + H) return false;
      if (!hidesTop(p.a)) setCoverage(coverage === "top" ? "bottom" : "top");
      const ta = p.sa || A, tb = p.sb || B;
      g = { yA, yB, cy, ...clip(Math.min(ta.left, tb.left), Math.max(ta.right, tb.right)), top: { ...A, left: ta.left, right: ta.right }, bottom: { ...B, left: tb.left, right: tb.right } };
    }
    orbHere = p;
    runPass(p.a < 0 || p.b < 0 ? -1 : p.a, lh, g, false);      // 1 行だけの位置は、半行ずつモードでも 1 回だけ
    return true;
  }

  function nextUp(first, at) {
    if (!orbOn || !span || !span.lines) return stopOrb(true);
    const sx = scrollX, sy = scrollY, W = innerWidth, H = innerHeight, frac = ratio / 100, rows = rowsOf();
    const lh = medianH(rows);
    const seq = upSeq(rows, sy, H);
    let k = 0;
    if (first) {
      const c = at && nearestRow(rows, at, sy, H);              // いちばん近い見えている行。上半分なら、その行の上半分（上の行とのあいだ）、下半分なら、その行の下半分（下の行とのあいだ）から
      if (c) {
        const i = c.upper ? seq.findIndex((p) => p.b === c.row) : seq.findIndex((p) => p.a === c.row);
        if (i >= 0) k = i;
      }
    } else if (orbNext === "end") return stopOrb(true);
    else if (orbNext) {
      k = seq.findIndex((p) => p.a === orbNext.a && p.b === orbNext.b);
      if (k < 0) {                                             // 前の位置が見えなくなった: それより上で、いちばん近い位置から
        k = seq.findIndex((p) => (p.b >= 0 ? p.b : p.a) <= (orbNext.b >= 0 && orbNext.a < 0 ? orbNext.b : orbNext.a));
        if (k < 0) k = seq.length;
      }
    }
    for (; k < seq.length; k++) if (playPos(seq[k], rows, lh, sy, H, sx, W, frac)) { orbNext = seq[k + 1] || "end"; return; }
    stopOrb(true);
  }

  function nextSent(first, at) {
    if (!orbOn || !span || !span.lines || !span.sents) return stopOrb(true);
    const sx = scrollX, sy = scrollY, W = innerWidth, H = innerHeight, frac = ratio / 100, rows = rowsOf(), S = span.sents;
    const lh = medianH(rows);
    let si = 0, pi = 0;
    if (first) {
      if (at) {                                                // クリックした点を含む（いちばん近い）文から
        let best = Infinity;
        S.forEach((ss, i) => { const d = Math.min(...ss.map((s) => distTo(s, at))); if (d < best) { best = d; si = i; } });
      } else {
        si = S.findIndex((ss) => sentVisible(ss, sy, H));
        if (si < 0) return stopOrb(true);
      }
    } else if (orbNext) ({ si, pi } = orbNext);
    for (; si < S.length; si++, pi = 0) {
      const st = sentSteps(S[si]);
      for (; pi < st.length; pi++) if (playPos(st[pi], rows, lh, sy, H, sx, W, frac)) { orbNext = { si, pi: pi + 1 }; return; }
    }
    stopOrb(true);
  }

  // 長い空白: 通るところの字と字のあいだが、字の大きさの 3 倍（3em）より空いていれば、そこは動かずに飛ぶ。ふつうの語間の空白では飛ばない。
  const BLANK = 3;
  function legsOf(lines, g) {
    const cs = (span.chars || []).filter((c) => lines.some((l) => c.bottom > l.top && c.top < l.bottom) && c.right > g.left && c.left < g.right).sort((p, q) => p.left - q.left), legs = [];
    let cur = null, prev = null;
    for (const c of cs) {
      if (prev && c.left - prev.right > BLANK * Math.max(prev.em, c.em)) { legs.push(cur); cur = null; }
      if (!cur) cur = { left: c.left, right: c.right }; else cur.right = Math.max(cur.right, c.right);
      prev = c;
    }
    if (cur) legs.push(cur);
    return legs.length ? legs : [{ left: g.left, right: g.right }];
  }

  function runPass(r, lh, g, again) {
    if (cfg.orbHalf && r >= 0) {                               // 半行ずつモード: 1 回目は上の行、2 回目は下の行の横幅
      const e = again ? g.bottom : g.top;
      g = { ...g, left: Math.max(e.left, scrollX), right: Math.min(e.right, scrollX + innerWidth) };
    }
    const speed = Math.max(1, cfg.orbZoom ? cfg.orbSpeed : cfg.orbSpeed / dpr());   // 既定は実ピクセル毎秒（ページを拡大しても画面上の速さは同じ）。orbZoom なら CSS ピクセル毎秒（拡大に合わせて画面上でも速くなる）
    // 大きさは隙間によらず、画面の中のふつうの行の高さ（中央値）から決め（ふつうの隙間での大きさ D0）、設定の倍率を掛ける。
    const D0 = lh * 1.35 + 4, D = snap(D0 * cfg.orbScale);
    const inv = cfg.orbKind === "invert", ltr = cfg.orbDir === "ltr";
    const legs = legsOf(cfg.orbHalf && r >= 0 ? [again ? g.bottom : g.top] : [g.top, g.bottom], g);
    if (!ltr) legs.reverse();
    const len = legs.reduce((s, l) => s + l.right - l.left, 0), T = Math.max(0.3, len / speed);
    // 玉の中心の高さ。広い隙間（見える高さが、玉の直径とふつうの大きさの両方より大きい）では、玉を 2 つ縦に並べる。
    // 色反転の玉は、重なったところが二重に反転して元に戻る。そこで、重なりの扱い（orbOverlap）で
    //   split（2 回に分ける）: 2 つを同時に流さず、上の玉、下の玉の順に 2 回に分けて流す。
    //   half（上下の半円）: 2 つ一緒に流すが、2 つの円を 1 つの形（clip-path の path の和）にして一度だけ重ねる。
    //   上の玉の下半円と下の玉の上半円が重なるところも、1 回しか反転しない（真ん中の線で上下の半円を切り分けたのと同じ結果）。
    const gap = g.yB - g.yA, cys = gap > Math.max(D, D0) ? [g.yA + D / 2, g.yB - D / 2] : [g.cy];
    const groups = inv && cfg.orbOverlap === "split" ? cys.map((c) => [c]) : [cys];
    const [R, G, B] = [16, 8, 0].map((k) => (parseInt(cfg.orbFill.slice(1), 16) >> k) & 255);
    const fill = inv ? "background:#fff;mix-blend-mode:difference" : `background:rgba(${R},${G},${B},${cfg.orbAlpha / 100})`;   // 色反転: 白い円を difference で重ねる。色指定: 半透明の円
    // 動きの位置と時刻。区間の中は一定の速さ、長い空白は同じ時刻の 2 つのキーフレームで飛ぶ。
    const pts = []; let acc = 0;
    for (const l of legs) { pts.push({ x: ltr ? l.left : l.right, t: acc / len }, { x: ltr ? l.right : l.left, t: (acc + l.right - l.left) / len }); acc += l.right - l.left; }
    const keys = (f) => [{ ...f(pts[0].x), opacity: 0, offset: 0 }, ...pts.slice(1, -1).map((p) => ({ ...f(p.x), offset: p.t })), { ...f(pts[pts.length - 1].x), opacity: 0, offset: 1 }]
      .concat([{ opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.94 }]).sort((a, b) => a.offset - b.offset);
    const timing = { duration: T * 1000, easing: cfg.orbLite ? `steps(${Math.max(1, Math.round(T * 15))}, end)` : "linear", fill: "both" };   // 軽量モードは 1 秒に 15 回ほど、区切って動かす
    const sweep = (i) => {
      const group = groups[i], frag = document.createDocumentFragment();
      let a0 = null;
      if (cfg.orbLite) {                                       // 軽量モード: 印と幕だけを動かす
        const w = Math.max(2, snap(4 / dpr())), m = document.createElement("div");   // 縦棒の印（画面の 4 画素の幅）。黒と白の縁で、どんな色の上でも見える
        m.style.cssText = `all:initial;position:absolute;left:0;top:${g.yA}px;width:${w}px;height:${g.yB - g.yA}px;display:block;box-sizing:border-box;border:1px solid #fff;z-index:${Z + 1};will-change:transform;background:#000`;
        a0 = m.animate(keys((x) => ({ transform: `translateX(${x - w / 2}px)` })), timing);
        frag.appendChild(m);
        let c0 = null;
        if (cfg.orbAll) { restOn = true; measure(); c0 = cutCurtains(g, D, pts, timing); }
        orbEl.replaceChildren(frag);
        if (c0) for (const an of c0) if (an) { an.startTime = a0.startTime; an.play(); }
        syncRest();
        orbTimer = setTimeout(after, T * 1000);
        return;
      }
      // 色反転の玉は、2 つあっても 1 つの形（円の和）にして一度だけ重ねる。色指定の玉は 1 つずつ。
      for (const cs of inv ? [group] : group.map((c) => [c])) {
        const orb = document.createElement("div"), top = snap(Math.min(...cs) - D / 2), h = Math.max(...cs) - Math.min(...cs) + D;
        const circles = cs.map((cy) => `M0 ${cy - top}a${D / 2} ${D / 2} 0 1 0 ${D} 0a${D / 2} ${D / 2} 0 1 0 ${-D} 0`).join("");
        orb.style.cssText = `all:initial;position:absolute;left:0;top:${top}px;width:${D}px;height:${h}px;display:block;z-index:${Z - 1};will-change:transform;${fill};` +
          (cs.length > 1 ? `clip-path:path('${circles}')` : "border-radius:50%");
        const a = a0 = orb.animate(keys((x) => ({ transform: `translateX(${x - D / 2}px)` })), timing);
        frag.appendChild(orb);
      }
      let h0 = null, inkSync = null;
      if (cfg.orbAll) { restOn = true; measure(); h0 = cutHole(group, D, pts, timing); }   // 重ねを出し、窓を交互の半分に戻す
      // きらめき（色指定の玉だけ。色反転の玉は、下の字がそのまま反転する）: 玉の通る帯の中に見えている字を 1 字ずつ測り、
      // その位置に同じ書体・大きさの字をきらめきの色で置いて、玉の円で切り抜く。字の位置はページの実際の配置から測る。
      // 重ね順はマスクの窓（Z）より 1 つ下。マスクに隠れた部分には、玉もきらめきの字も出ない。
      inkEl = null;
      if (!inv || cfg.orbInk) {                                // 色指定のきらめき。色反転でも「文字色を指定」なら、同じ字を玉の上に重ねて、指定の色のまま見せる
        const sx = scrollX, sy = scrollY, top = Math.min(...group) - D / 2 - lh, bottom = Math.max(...group) + D / 2 + lh;
        const band = { left: g.left - D - sx, top: top - sy, right: g.right + D - sx, bottom: bottom - sy };
        const ink = inkEl = document.createElement("div"), styles = new Map();
        ink.style.cssText = `all:initial;position:absolute;left:0;top:0;width:1px;height:1px;display:block;pointer-events:none;z-index:${Z - 1}`;
        for (const c of L.collectLines(own, { band }).chars) {
          let st = styles.get(c.el);
          if (!st) styles.set(c.el, st = getComputedStyle(c.el));
          const d = document.createElement("div");
          css(d, `all:initial;position:absolute;left:${c.left + sx}px;top:${c.top + sy}px;display:block;white-space:pre;color:${cfg.orbColor};line-height:${c.height}px;` +
            `font-family:${st.fontFamily};font-size:${st.fontSize};font-weight:${st.fontWeight};font-style:${st.fontStyle}`);
          d.textContent = c.ch;
          ink.appendChild(d);
        }
        // 円の中だけ見せる: clip-path を毎フレーム動かす代わりに、玉と同じ大きさの丸い窓（overflow: hidden、border-radius: 50%）を玉と同じ transform で動かし、
        // 中の字の層を逆向きの transform で戻す。どちらも transform だけなので合成の側で動き、玉とずれない。2 つの円のときは、窓を円の和の静的な clip-path で切る。
        const gTop = Math.min(...group) - D / 2, gH = Math.max(...group) - Math.min(...group) + D, chars = document.createElement("div");
        chars.style.cssText = `all:initial;position:absolute;left:0;top:${-gTop}px;width:1px;height:1px;display:block`;   // 字は文書の座標なので、窓の上端のぶん戻す
        chars.append(...ink.childNodes);
        ink.style.cssText = `all:initial;position:absolute;left:0;top:${gTop}px;width:${D}px;height:${gH}px;display:block;pointer-events:none;overflow:hidden;will-change:transform;z-index:${Z - 1};` +
          (group.length > 1 ? `clip-path:path('${group.map((cy) => `M0 ${cy - gTop}a${D / 2} ${D / 2} 0 1 0 ${D} 0a${D / 2} ${D / 2} 0 1 0 ${-D} 0`).join("")}')` : "border-radius:50%");
        ink.appendChild(chars);
        const back = chars.animate(pts.map((p) => ({ transform: `translateX(${D / 2 - p.x}px)`, offset: p.t })), timing);
        const lens = ink.animate(keys((x) => ({ transform: `translateX(${x - D / 2}px)` })), timing);
        frag.appendChild(ink);
        inkSync = [lens, back];
      }
      if (cfg.orbDot) {                                        // 玉の中心の小さな点。赤に白の縁で、反転した円の上でも半透明の円の上でも見える
        for (const cy of group) {
          const dot = document.createElement("div");
          dot.style.cssText = `all:initial;position:absolute;left:0;top:${cy - DOT / 2}px;width:${DOT}px;height:${DOT}px;display:block;border-radius:50%;z-index:${cfg.orbMag > 1 ? Z + 2 : Z - 1};will-change:transform;background:#f00;box-shadow:0 0 0 1px #fff`;
          dot.animate(keys((x) => ({ transform: `translateX(${x - DOT / 2}px)` })), timing);
          frag.appendChild(dot);
        }
      }
      let m0 = [];
      if (cfg.orbMag > 1) m0 = addLens(frag, group, D, pts, keys, timing, inv);   // 虫眼鏡
      orbEl.replaceChildren(frag);
      // 文書に入れる前に作った動きは止まっている（startTime が null）ので、入れてから玉と開始時刻をそろえる。そろえないと、丸い窓が始まりの位置に止まったまま、玉と違うところの字を見せる
      if (inkSync && a0) for (const an of inkSync) { an.startTime = a0.startTime; an.play(); }
      if (h0) for (const an of h0) { if (a0) an.startTime = a0.startTime; an.play(); }
      for (const an of m0) { if (a0) an.startTime = a0.startTime; an.play(); }   // 虫眼鏡も、文書に入れてから玉と開始時刻をそろえる
      stripeCopies = [];
      if (m0.stripes) for (const c of lensStripeAnims(orbEl)) {          // 縞の写しは、文書に入れてから板の動きを写して、板と開始時刻をそろえる
        for (const a of c.src) { const an = c.cp.animate(a.effect.getKeyframes(), a.effect.getTiming()); an.startTime = a.startTime; if (a.playState === "paused") an.pause(); }
        stripeCopies.push(c);
      }
      syncRest();
      function after() {
        if (i + 1 < groups.length) return sweep(i + 1);        // 同じ隙間の次の玉（2 回に分けるとき）
        if (cfg.orbHalf && !again) {                          // 半行ずつモード: 同じ隙間をもう一度同じように流す。1 回目と 2 回目のあいだの間（orbPause）は、玉を消すだけ。全行を隠すモード（orbAll）でなければ交互の半分のまま、orbAll なら重ねを外して全ての行を覆う
          if (cfg.orbPause > 0) { orbEl.replaceChildren(); clearHole(); if (cfg.orbAll) measure(); }
          orbTimer = setTimeout(() => runPass(r, lh, g, true), cfg.orbPause);
          return;
        }
        if (cfg.orbPause > 0) {                                // 次の行へ飛ぶまでの間（orbPause）は、玉を消して、上下とも覆う（Android 版と同じ）
          orbEl.replaceChildren();
          clearHole();
          orbWait = true;
          measure();
        }
        orbTimer = setTimeout(() => {
          endWait();                                           // 間が終わったら、交互の半分に戻す
          if (orbHere) {                                       // 上へ進む・文単位: 交替して、次の位置へ
            setCoverage(coverage === "top" ? "bottom" : "top");
            nextPass(false);
            return;
          }
          orbRow = r + 1;
          setCoverage(coverage === "top" ? "bottom" : "top");  // 交替: 次の隙間は 1 行下
          nextPass(false);
        }, cfg.orbPause);
      };
      orbTimer = setTimeout(after, T * 1000);
    };
    sweep(0);
  }

  // ---- 虫眼鏡（orbMag）----
  // 玉に重なった部分の字を、玉の中心 (cx(t), cy) のまわりに Zm 倍に拡大して見せる。
  // 玉と同じ大きさの丸い窓（overflow: hidden、border-radius: 50%）を玉と同じ transform で動かし、中の拡大層（文書の座標に置いた字と半行マスク）を
  // 原点（文書の左上）を基準に scale(Zm) して translate(R - Zm・cx(t), cy・(1 - Zm)) で動かす。文書の点 (px, py) は窓の中の (R + (px - cx)・Zm, R + (py - cy)・Zm) に来る。
  // どれも transform だけで、毎フレームの JavaScript はない。窓は不透明な地（後ろの実際の背景色）にして、下の元の字が二重に見えないようにする。
  // 窓はマスクの窓・重ねより上（Z + 1）に置くので、円の外の見え方は変わらず、円の中は拡大した字と、同じ割合で拡大した半行マスク（同じ隠れる半分、同じ見た目）になる。
  // 広い隙間で玉が 2 つのときは窓も 2 つ作り、あとから描く窓から先の円を静的な clip-path で抜いて、重なったところを二重に描かない。
  function addLens(frag, group, D, pts, keys, timing, inv) {
    const Zm = cfg.orbMag, R = D / 2, made = [], sx = scrollX, sy = scrollY;
    const colored = !inv || cfg.orbInk;                      // 重なった文字色で見せるとき（色指定の玉、または色反転で文字色を指定）
    const top = Math.min(...group) - D, bottom = Math.max(...group) + D;
    const chars = L.collectLines(own, { band: { left: -sx - D, top: top - sy, right: innerWidth - sx + D, bottom: bottom - sy } }).chars;
    const bg = bgOf(document.elementFromPoint(Math.max(0, Math.min(innerWidth - 1, (pts[0].x + pts[pts.length - 1].x) / 2 - sx)), Math.max(0, Math.min(innerHeight - 1, group[0] - sy))));
    const cover = lensCover();
    group.forEach((cy, k) => {
      const lens = document.createElement("div");
      lens.style.cssText = "all:initial;position:absolute;left:0;top:" + (cy - R) + "px;width:" + D + "px;height:" + D + "px;display:block;pointer-events:none;overflow:hidden;border-radius:50%;will-change:transform;z-index:" + (Z + 1) + ";background:" + bg + ";" +
        (k ? "clip-path:path(evenodd,'M0 0H" + D + "V" + D + "H0Z" + group.slice(0, k).map((c) => "M0 " + (c - cy + R) + "a" + R + " " + R + " 0 1 0 " + D + " 0a" + R + " " + R + " 0 1 0 " + -D + " 0").join("") + "')" : "");
      const zoom = document.createElement("div");
      zoom.style.cssText = "all:initial;position:absolute;left:0;top:" + (R - cy) + "px;width:1px;height:1px;display:block;transform-origin:0 0;will-change:transform";
      const styles = new Map();
      for (const c of chars) {
        let st = styles.get(c.el);
        if (!st) styles.set(c.el, st = getComputedStyle(c.el));
        const d = document.createElement("div");
        css(d, "all:initial;position:absolute;left:" + (c.left + sx) + "px;top:" + (c.top + sy) + "px;display:block;white-space:pre;color:" + (colored ? cfg.orbColor : st.color) + ";line-height:" + c.height + "px;" +
          "font-family:" + st.fontFamily + ";font-size:" + st.fontSize + ";font-weight:" + st.fontWeight + ";font-style:" + st.fontStyle);
        d.textContent = c.ch;
        zoom.appendChild(d);
      }
      zoom.appendChild(cover.node.cloneNode(true));
      lens.appendChild(zoom);
      frag.appendChild(lens);
      made.push(lens.animate(keys((x) => ({ transform: "translateX(" + (x - R) + "px)" })), timing));
      made.push(zoom.animate(pts.map((p) => ({ transform: "translate(" + (R - Zm * p.x) + "px," + cy * (1 - Zm) + "px) scale(" + Zm + ")", offset: p.t })), timing));
    });
    made.stripes = cover.stripes;
    return made;
  }

  // 後ろの実際の背景色。要素から親へ、透明でない背景を探す。どれも透明なら白。
  function bgOf(el) {
    for (; el && el.nodeType === 1; el = el.parentElement) {
      const c = getComputedStyle(el).backgroundColor, m = c.match(/[\d.]+/g);
      if (m && (m.length < 4 || +m[3] > 0)) return c;
    }
    return "#fff";
  }

  // 虫眼鏡の中の半行マスク。マスクの窓と同じ四角（span.rects、文書の座標）を、単色なら単色で、縞なら縞の板の写しで塗る。
  // 四角ごとに overflow: hidden の箱にして、その中に文書の座標のまま縞の写しを置く（clip-path は使わない）。拡大層と一緒に拡大される。
  // 縞の写しは、画面に固定の縞の板をスクロールぶんずらして置き、板と同じ動きを写す。span.holes（句点の穴）は、その四角を穴のところで分けて抜く。
  function lensCover() {
    const node = document.createElement("div"), sx = scrollX, sy = scrollY;
    node.style.cssText = "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;display:block";
    const pieces = [];
    for (const r of span.rects) {
      let parts = [[r.x, r.x + r.w]];
      for (const h of span.holes) {
        if (h.y >= r.y + r.h || h.y + h.h <= r.y) continue;
        parts = parts.flatMap(([a, b]) => h.x >= b || h.x + h.w <= a ? [[a, b]] : [[a, Math.max(a, h.x)], [Math.min(b, h.x + h.w), b]].filter(([p, q]) => q - p > 0.01));
      }
      for (const [a, b] of parts) pieces.push({ x: a, y: r.y, w: b - a, h: r.h });
    }
    const stripes = !cfg.solid && stage;
    for (const r of pieces) {
      const d = document.createElement("div");
      d.style.cssText = "all:initial;position:absolute;left:" + r.x + "px;top:" + r.y + "px;width:" + r.w + "px;height:" + r.h + "px;display:block;overflow:hidden;" + (stripes ? "" : "background:" + cfg.sc);
      if (stripes) {
        const cp = stage.cloneNode(false);
        cp.style.position = "absolute";
        cp.style.left = sx + parseFloat(stage.style.left) - r.x + "px";
        cp.style.top = sy + parseFloat(stage.style.top) - r.y + "px";
        d.appendChild(cp);
      }
      node.appendChild(d);
    }
    return { node, stripes };
  }

  // 縞の写しに、縞の板の動き（キーフレーム）を写す。開始時刻はあとで板とそろえる。
  function lensStripeAnims(frag) {
    const out = [], src = stage ? stage.getAnimations() : [];
    for (const lens of frag.children) {
      if (lens.style.zIndex !== String(Z + 1)) continue;
      for (const d of lens.firstChild.lastChild.children) {
        const cp = d.firstChild;
        if (!cp) continue;
        out.push({ cp, src, sx: scrollX, sy: scrollY });
      }
    }
    return out;
  }

  // ---- 操作 ----
  function setCoverage(v) {
    coverage = COVER.includes(v) ? v : "off";
    if (half()) lastHalf = coverage;
    else { unlock(); stopOrb(false); }
    if (coverage !== "off") last = coverage;
    if (coverage === "off") { if (!fs) stopPlate(); }
    else if (!host) startPlate();
    else { applyClip(); measure(); paint(); }
    return state();
  }

  const state = () => ({ coverage, fs, lock: locked, pick, orb: orbOn, ratio, measures });

  function onMessage(m) {
    if (!m) return;
    if (m.type === "set") setCoverage(m.coverage);
    else if (m.type === "toggle") setCoverage(coverage === "off" ? last : "off");
    else if (m.type === "swap") setCoverage(coverage === "top" ? "bottom" : coverage === "bottom" ? "top" : last === "top" ? "bottom" : "top");
    else if (m.type === "half") setCoverage(coverage === "top" || coverage === "bottom" ? "off" : lastHalf);
    else if (m.type === "full") setCoverage(coverage === "full" ? "off" : "full");
    else if (m.type === "fullscreen") setFs(m.on == null ? !fs : m.on);
    else if (m.type === "orb") setOrb(m.on);
    else if (m.type === "lock") setLock(m.on == null ? !locked : m.on);
    else if (m.type === "pick") setLock(m.on == null ? !pick : m.on, "pick");
    return Promise.resolve(state());
  }

  function apply(v) {
    const was = JSON.stringify(cfg), r = ratio;
    cfg = v && Object.keys(v).length ? E.normalize(v) : E.defaults();   // 保存がなければ新しい既定
    ratio = Math.max(50, Math.min(90, Math.round(Number(v && v.ratio)) || 50));
    if (inkEl && inkEl.isConnected) inkEl.querySelectorAll("div").forEach((d) => d.style.setProperty("color", cfg.orbColor, "important"));   // 走っている玉のきらめきも、その場で色を変える
    if (host && was !== JSON.stringify(cfg)) startPlate();
    else if (host && r !== ratio) measure();
  }

  globalThis.__lhmg = { setCoverage, setFs, state, apply, measure, get host() { return host; }, get orbEl() { return orbEl; }, get animations() { return anims; }, get rects() { return span ? span.rects : []; }, get marks() { return span ? span.marks : []; }, get holes() { return span ? span.holes : []; } };
  api.runtime.onMessage.addListener(onMessage);
  api.storage.local.get("lhmg").then((r) => apply(r.lhmg));
  api.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.lhmg) apply(ch.lhmg.newValue); });
  addEventListener("scroll", onScroll, { capture: true, passive: true });
  addEventListener("resize", onResize);
  watchDpr();
  if (document.fonts) document.fonts.ready.then(() => schedule(0));
})();
