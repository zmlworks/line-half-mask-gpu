// 行の位置の測定（行の半分マスク ライトの行の分け方と同じ）。
// collectLines: 本文の文字から、横書きの行の四角（ビューポート座標）を、DOM 順に通しの行番号つきで返す。
// 句点: opt（{ view }）を渡すと、表示の範囲 view の中にある「。」「．」と、文の終わりの「.」（直後が空白か文字列の終わり。「...」の最後は除く）の
// 四角（ビューポート座標）を、戻り値の配列の marks に入れる。数字の間の「.」は、直後が空白でないので対象にならない。
// 字: opt.band（ビューポート座標の四角）を渡すと、その中に見えている字（空白以外）の四角と字と要素を chars に入れる（色反転の玉のきらめき）。
// 文: opt.sent を渡すと、文ごとの行の横幅（{ r, left, right, top, bottom } の並び、行の順）を、見た目の順に並べて sents に入れる。
// bands: 行ごとの上半分／下半分（割合 ratio）を、範囲 view の中の四角にして返す。
(() => {
  if (globalThis.LineHalfMaskLines) return;
  const INLINE_DISPLAY = /^(inline|contents|ruby)/;
  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT",
    "OPTION", "SVG", "CANVAS", "VIDEO", "AUDIO", "IMG", "RT", "RP"
  ]);
  let own = () => false; // 自分の重ねの中の要素かどうか
  const PUNCT = /[。．]|\.(?=\s|$)/g, MAX_MARKS = 800, CHAR = /\S/gu, MAX_CHARS = 3000;
  // 英文の単語: 空白で区切られた並びのうち、ASCII の英字を含み、ASCII の文字だけでできたもの（数字や記号が付いていてもよい）。
  const LATIN = /[\x21-\x7e]+/g, HAS_LETTER = /[A-Za-z]/, MAX_WORDS = 1500;

  function isSkippedElement(el) {
    if (!el || own(el)) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return true;
    const wm = st.writingMode || "";
    if (wm.indexOf("vertical") !== -1) return true;
    return false;
  }

  // 行を数える「箱」は、inline 系（inline・inline-block・inline-flex など）をまたいだ先の、最初の block 系の祖先。
  // flex や grid の子は block 系になるので、それぞれが別の箱になる。
  // clip は、overflow が visible でない祖先の四角の重なり（ビューポートは含めない）。
  // 要素ごとに一度だけ調べて、同じ走査の中で使い回す。
  function boxInfo(el, cache) {
    let r = cache.get(el);
    if (r) return r;
    const doc = document.documentElement;
    if (!el || el === doc) {
      r = { box: el, clip: null };
    } else {
      const st = getComputedStyle(el);
      const host = el.getRootNode && el.getRootNode().host;
      const up = boxInfo(el.parentElement || host || doc, cache);
      let clip = up.clip;
      if (st.overflowX !== "visible" || st.overflowY !== "visible") {
        const cr = el.getBoundingClientRect();
        clip = clip
          ? { left: Math.max(clip.left, cr.left), top: Math.max(clip.top, cr.top), right: Math.min(clip.right, cr.right), bottom: Math.min(clip.bottom, cr.bottom) }
          : { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom };
      }
      r = { box: INLINE_DISPLAY.test(st.display) ? up.box : el, clip };
    }
    cache.set(el, r);
    return r;
  }

  // 行の四角を、祖先の clip と測る範囲 v で切ったもの。
  function visibleBox(line, v) {
    const c = line.clip;
    const left = Math.max(line.left, c ? c.left : -Infinity, v.left);
    const top = Math.max(line.top, c ? c.top : -Infinity, v.top);
    const right = Math.min(line.right, c ? c.right : Infinity, v.right);
    const bottom = Math.min(line.bottom, c ? c.bottom : Infinity, v.bottom);
    return { left, top, right, bottom };
  }

  function sameLine(a, b) {
    const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    const minH = Math.min(a.bottom - a.top, b.bottom - b.top);
    return minH > 0 && overlap > minH * 0.5;
  }

  // 横に離れすぎていない（行の高さ以内）こと。別の段や別の列の文字を一行にしない。
  function nearLine(a, b) {
    const gap = Math.max(b.left - a.right, a.left - b.right);
    return gap <= Math.min(a.bottom - a.top, b.bottom - b.top);
  }

  // 同じ箱の四角を、縦に半分以上重なり、横に近いものだけ一行にまとめる。
  // DOM 順に並んでいるので、直前の数行だけ見れば足りる。
  function clusterLines(rects) {
    const lines = [];
    for (const r of rects) {
      if (!(r.width > 0 && r.height > 0)) continue;
      let hit = null;
      for (let i = lines.length - 1; i >= 0 && i >= lines.length - 4; i--) {
        if (sameLine(lines[i], r) && nearLine(lines[i], r)) { hit = lines[i]; break; }
      }
      if (hit) {
        hit.top = Math.min(hit.top, r.top);
        hit.bottom = Math.max(hit.bottom, r.bottom);
        hit.left = Math.min(hit.left, r.left);
        hit.right = Math.max(hit.right, r.right);
      } else {
        lines.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, el: r.el || null, clip: r.clip || null });
      }
    }
    return lines;
  }

  // 行番号。DOM 順に一つずつ増やす。直前の行と同じ視覚行にあって右にある箱（flex や表の横並び）は同じ番号にする。
  function numberRows(lines) {
    let row = -1, prev = null;
    for (const l of lines) {
      if (!(prev && sameLine(prev, l) && l.left >= prev.left)) row += 1;
      l.row = row;
      prev = l;
    }
    return lines;
  }

  function collectTextNodes(from, out) {
    const walker = document.createTreeWalker(from, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 1) {
          if (isSkippedElement(n)) return NodeFilter.FILTER_REJECT;
          if (n.shadowRoot) collectTextNodes(n.shadowRoot, out);
          return NodeFilter.FILTER_SKIP;
        }
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) out.push(n);
  }

  // 文字列 node の中の英文の単語を探して、四角を words に足す。
  function scanWords(node, list, clip, view, words, range) {
    let near = false;
    for (let i = 0; i < list.length && !near; i++) near = list[i].bottom > view.top && list[i].top < view.bottom;
    if (!near) return;
    const text = node.nodeValue;
    LATIN.lastIndex = 0;
    for (let m; words.length < MAX_WORDS && (m = LATIN.exec(text)); ) {
      if (!HAS_LETTER.test(m[0])) continue;
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const rects = range.getClientRects();
      for (let k = 0; k < rects.length; k++) {
        const r = rects[k];
        if (r.width <= 0 || r.height <= 0) continue;
        const v = visibleBox({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, clip }, view);
        if (v.right - v.left < 1 || v.bottom - v.top < r.height * 0.5) continue;
        words.push({ left: v.left, top: r.top, right: v.right, bottom: r.bottom, height: r.height });
      }
    }
  }

  // 英文の単語の四角ごとに、行を見つけて、上下の境目を「上から eng%」にする（既定の境目との差の帯を返す）。
  // add: 覆いを足す帯、cut: 覆いから外す帯。座標はビューポート。
  function englishBands(lines, words, coverage, ratio, eng) {
    const add = [], cut = [], frac = ratio / 100, e = eng / 100;
    if (coverage !== "top" && coverage !== "bottom") return { add, cut };
    for (const w of words) {
      const cy = (w.top + w.bottom) / 2;
      let line = null;
      for (const l of lines) {
        if (cy < l.top || cy > l.bottom || w.right <= l.left || w.left >= l.right) continue;
        if (!line || l.bottom - l.top > line.bottom - line.top) line = l;
      }
      if (!line) continue;
      const h = line.bottom - line.top, row = line.row;
      const topPart = (row % 2 === 0) !== (coverage === "bottom");      // この行は上側を覆う（bands と同じ決め方）
      const y0 = topPart ? line.top + h * frac : line.top + h * (1 - frac);   // 既定の境目
      const y1 = line.top + h * e;                                            // 英文の境目
      if (Math.abs(y1 - y0) < 0.5) continue;
      const grows = topPart ? y1 > y0 : y1 < y0;      // 上側を覆う行は、境目が下がると覆いが広がる。下側を覆う行は逆
      (grows ? add : cut).push({ left: w.left, top: Math.min(y0, y1), width: w.right - w.left, height: Math.abs(y1 - y0) });
    }
    return { add, cut };
  }

  // 文字列 node の中で re に合う字（句点、または空白以外のすべての字）を探して、範囲 view の中に見えている四角を out に足す。clip は祖先の overflow で切られる範囲。
  function scanMarks(node, el, list, clip, view, marks, range, re = PUNCT, max = MAX_MARKS) {
    let near = false;
    for (let i = 0; i < list.length && !near; i++) near = list[i].bottom > view.top && list[i].top < view.bottom;
    if (!near) return;
    const text = node.nodeValue;
    re.lastIndex = 0;
    for (let m; marks.length < max && (m = re.exec(text)); ) {
      if (re === PUNCT && m[0] === "." && text[m.index - 1] === ".") continue;
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r || r.width <= 0 || r.height <= 0) continue;
      const v = visibleBox({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, clip }, view);
      if (v.right - v.left < r.width * 0.5 || v.bottom - v.top < r.height * 0.5) continue;
      marks.push({ left: r.left, top: r.top, width: r.width, height: r.height, ch: m[0], el });
    }
  }

  // 文（玉の「上から文単位で逆」）: opt.sent を渡すと、文ごとの「切れ」（文字ノードとその中の範囲）を sents に入れる。
  // 文の終わりは、「。」「．」「！」「？」「!」「?」と、文の終わりの「.」（句点の印と同じ決め方。直後が空白か文字列の終わりで、直前が「.」でない。「1.0.111」「...」などでは区切らない）。
  // すぐ後ろに続く同じ終わりの記号と閉じ括弧・閉じ引用符（」』）など）も同じ文に入れる。箱（段落・見出し・リストの項目など）が変わったところでも文を区切る。
  const SENT_PUNCT = /[。．！？!?]/;
  const SENT_TAIL = /[。．！？!?.」』）)\]】〕〉》”’"]/;

  // 文字列の中で文が終わる位置（その位置の直前までが文）を ends に入れる。
  function sentenceEnds(text, ends) {
    for (let i = 0; i < text.length; i++) {
      const dot = text[i] === "." && (text[i + 1] === undefined || /\s/.test(text[i + 1])) && text[i - 1] !== ".";   // 「.」は句点の印と同じ決め方
      if (!SENT_PUNCT.test(text[i]) && !dot) continue;
      let j = i + 1;
      while (j < text.length && SENT_TAIL.test(text[j])) j++;
      ends.push(j);
      i = j - 1;
    }
  }

  // 切れの並び pieces（DOM 順）から、文ごとの行の横幅を作る。lines は行（通し番号つき）。
  function sentencesOf(pieces, lines) {
    const out = [], range = document.createRange();
    for (const pcs of pieces) {
      const spans = new Map();
      for (const p of pcs) {
        range.setStart(p.node, p.start); range.setEnd(p.node, p.end);
        for (const r of range.getClientRects()) {
          if (r.width <= 0 || r.height <= 0) continue;
          const cy = (r.top + r.bottom) / 2;
          let best = null;
          for (const l of lines) {
            if (cy < l.top - 1 || cy > l.bottom + 1 || r.right <= l.left + 0.5 || r.left >= l.right - 0.5) continue;
            if (p.clip && (r.right <= p.clip.left || r.left >= p.clip.right || r.bottom <= p.clip.top || r.top >= p.clip.bottom)) continue;
            if (!best || Math.abs((l.top + l.bottom) / 2 - cy) < Math.abs((best.top + best.bottom) / 2 - cy)) best = l;
          }
          if (!best) continue;
          const left = Math.max(r.left, best.left, p.clip ? p.clip.left : -Infinity), right = Math.min(r.right, best.right, p.clip ? p.clip.right : Infinity);
          if (right - left < 0.5) continue;
          const s = spans.get(best.row);
          if (s) { s.left = Math.min(s.left, left); s.right = Math.max(s.right, right); }
          else spans.set(best.row, { r: best.row, left, right, top: best.top, bottom: best.bottom });
        }
      }
      if (spans.size) out.push([...spans.values()].sort((a, b) => a.r - b.r || a.left - b.left));
    }
    // 見た目の順（最初の行、左端）に並べる
    return out.sort((a, b) => a[0].r - b[0].r || a[0].left - b[0].left);
  }

  function collectLinesIn(opt) {
    const marks = [], words = [], chars = [], sent = { pieces: [], cur: null, box: null }, range2 = opt ? document.createRange() : null;
    if (!document.body) return Object.assign([], { marks, words, chars });
    const nodes = [];
    collectTextNodes(document.body, nodes);
    const cache = new Map();
    const groups = new Map();
    const range = document.createRange();
    for (const node of nodes) {
      const el = node.parentElement || (node.getRootNode && node.getRootNode().host);
      if (!el || own(el)) continue;
      const info = boxInfo(el, cache);
      const c = info.clip;
      // 幅や高さが 2px 未満の枠に閉じ込められた文字（読み上げ用の隠し文字など）は行に数えない。
      if (c && (c.right - c.left < 2 || c.bottom - c.top < 2)) continue;
      range.selectNodeContents(node);
      let list;
      try { list = range.getClientRects(); } catch (_) { continue; }
      let rects = groups.get(info.box);
      if (!rects) groups.set(info.box, rects = []);
      if (opt && opt.punct) scanMarks(node, el, list, c, opt.view, marks, range2);
      if (opt && opt.eng) scanWords(node, list, c, opt.view, words, range2);
      if (opt && opt.band) scanMarks(node, el, list, c, opt.band, chars, range2, CHAR, MAX_CHARS);
      if (opt && opt.sent) {                       // 文の切れを、DOM 順に集める
        if (sent.box !== info.box) { sent.cur = null; sent.box = info.box; }
        const text = node.nodeValue, ends = [];
        sentenceEnds(text, ends);
        let start = 0;
        for (const end of ends.concat([text.length])) {
          if (end > start && text.slice(start, end).trim()) {
            if (!sent.cur) sent.pieces.push(sent.cur = []);
            sent.cur.push({ node, start, end, clip: c });
          }
          if (ends.indexOf(end) !== -1) sent.cur = null;   // 文の終わり
          start = end;
        }
      }
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (r.width <= 0 || r.height <= 0) continue;
        rects.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, el, clip: c });
      }
    }
    const lines = [];
    for (const rects of groups.values()) {
      for (const l of clusterLines(rects)) lines.push(l);
    }
    const numbered = numberRows(lines);
    return Object.assign(numbered, { marks, words, chars, sents: opt && opt.sent ? sentencesOf(sent.pieces, numbered) : [] });
  }

  function collectLines(isOwn, opt) {
    own = isOwn || (() => false);
    return collectLinesIn(opt);
  }

  // coverage: top は 1 行目の上半分から、bottom は 1 行目の下半分から交互。full は全行。
  function bands(lines, view, coverage, ratio) {
    const out = [];
    const frac = ratio / 100;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const row = line.row != null ? line.row : i;
      const part = coverage === "full" ? "full" : ((row % 2 === 0) === (coverage === "bottom") ? "bottom" : "top");
      const h = line.bottom - line.top;
      const top = part === "bottom" ? line.top + h * (1 - frac) : line.top;
      const bottom = part === "top" ? line.top + h * frac : line.bottom;
      const v = visibleBox(line, view);
      const t = Math.max(top, v.top), b = Math.min(bottom, v.bottom);
      const l = Math.max(line.left, v.left), r = Math.min(line.right, v.right);
      if (b - t < 0.5 || r - l < 0.5) continue;
      out.push({ top: t, left: l, height: b - t, width: r - l });
    }
    return out;
  }

  globalThis.LineHalfMaskLines = { collectLines, bands, englishBands };
})();
