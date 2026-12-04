/* Mosaic doc selection toolbar.
   Select some text in a doc and a small toolbar appears next to it: bold, italic, underline, strikethrough, code, link,
   text size, text colour, highlight, clear formatting, and "turn into" (heading, list, to-do, quote, callout, code).
   The link button takes a web address or lets you pick one of the project's pages (see doclink.js for the /link command).
   Nothing shows while nothing is selected. Formatting is kept in each block's `h` field (sanitised by cleanH in 04.js),
   so the plain text `x` that collaboration and search use is never touched.
   Uses the editor's globals: RO, blk(), cleanH(). Loaded after 04.js. */
(() => {
  'use strict';
  const doc = document, host = doc.getElementById('db'), page = doc.getElementById('doc');
  if (!host || !page) return;

  const SIZES = [12, 14, 16, 18, 20, 24, 28, 36, 48];
  const TEXT = ['#1f1f1f', '#6b7280', '#d93025', '#e8710a', '#c99700', '#188038', '#1a73e8', '#8430ce'];
  const FILL = ['#fff3a3', '#ffd6d6', '#ffe0b3', '#d4f4dd', '#d3e6ff', '#ead7ff', '#e5e7eb'];
  const TURN = [['p', 'Text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['li', 'Bulleted list'], ['ol', 'Numbered list'], ['todo', 'To-do'], ['q', 'Quote'], ['call', 'Callout'], ['code', 'Code']];

  const readOnly = () => { try { return typeof RO !== 'undefined' && !!RO } catch (e) { return false } };
  const elOf = n => n && (n.nodeType === 1 ? n : n.parentElement);
  const editor = () => {
    const s = getSelection();
    if (!s || !s.rangeCount) return null;
    const a = elOf(s.anchorNode), f = elOf(s.focusNode);
    const ea = a && a.closest && a.closest('#db .e'), ef = f && f.closest && f.closest('#db .e');
    return ea && ea === ef ? ea : null;
  };
  const touch = e => e.dispatchEvent(new Event('input', { bubbles: true })); /* the doc's own input handler saves it */
  const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- the toolbar ---------- */
  const b = (c, label, title, extra) => '<button type="button" data-c="' + c + '" title="' + title + '" aria-label="' + title + '"' + (extra || '') + '>' + label + '</button>';
  const bar = doc.createElement('div');
  bar.id = 'stb'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Text formatting');
  bar.innerHTML =
    b('turn', '<span data-cur>Text</span> ▾', 'Turn into: heading, list, quote…', ' aria-haspopup="true"') + '<i class="sep"></i>' +
    b('bold', '<b>B</b>', 'Bold', ' aria-pressed="false"') + b('italic', '<em>I</em>', 'Italic', ' aria-pressed="false"') +
    b('underline', '<u>U</u>', 'Underline', ' aria-pressed="false"') + b('strike', '<s>S</s>', 'Strikethrough', ' aria-pressed="false"') +
    b('code', '&lt;/&gt;', 'Code') + b('link', '🔗', 'Link', ' aria-haspopup="true"') + '<i class="sep"></i>' +
    b('size', 'Aa ▾', 'Text size', ' aria-haspopup="true"') + b('color', '<span class="a">A</span>', 'Text colour', ' aria-haspopup="true"') +
    b('hilite', '<span class="h">ab</span>', 'Highlight', ' aria-haspopup="true"') + b('clear', 'Tx', 'Clear formatting') +
    '<div class="stp" hidden></div>';
  doc.body.appendChild(bar);
  const pop = bar.querySelector('.stp');
  let saved = null, mode = '', down = false, raf = 0;

  const sw = (c, v, label) => '<button type="button" class="swb" data-c="' + c + '" data-v="' + v + '" title="' + label + '" aria-label="' + label + '" style="background:' + v + '"></button>';
  function pageRows(q) { /* this project's pages (doclink.js), as rows that link the selected text to them */
    const L = window.MosaicDocLink ? window.MosaicDocLink.pages(q) : [];
    return L.map(p => '<button type="button" class="row" data-c="linkpage" data-v="' + escH(p.id) + '">' + escH(p.n || 'Untitled') + '<small>' + window.MosaicDocLink.kindOf(p)[0] + '</small></button>').join('');
  }
  function popHtml(m) {
    if (m === 'turn') return TURN.map(([t, l]) => '<button type="button" class="row" data-c="turnto" data-v="' + t + '">' + l + '</button>').join('');
    if (m === 'size') return '<div class="sz">' + SIZES.map(n => '<button type="button" data-c="setsize" data-v="' + n + '">' + n + '</button>').join('') + '</div><button type="button" class="row" data-c="setsize" data-v="">Default size</button>';
    if (m === 'color') return '<div class="sws">' + TEXT.map(c => sw('setcolor', c, 'Text colour ' + c)).join('') + '</div><button type="button" class="row" data-c="setcolor" data-v="">Default colour</button><label class="row">Custom <input type="color" data-c="colorpick" value="#d93025" aria-label="Custom text colour"></label>';
    if (m === 'hilite') return '<div class="sws">' + FILL.map(c => sw('sethilite', c, 'Highlight ' + c)).join('') + '</div><button type="button" class="row" data-c="sethilite" data-v="">No highlight</button><label class="row">Custom <input type="color" data-c="hilitepick" value="#fff3a3" aria-label="Custom highlight colour"></label>';
    if (m === 'link') return '<div class="lk"><input type="url" data-c="linkin" placeholder="https://…" aria-label="Link address"><button type="button" class="pri" data-c="linkgo">Add</button></div><input type="search" class="lkq" data-c="linkq" placeholder="Or find a page…" aria-label="Find a page to link to" autocomplete="off"><div class="lkr" data-lkr>' + pageRows('') + '</div><button type="button" class="row" data-c="unlink">Remove link</button>';
    return '';
  }
  function openPop(m) {
    if (mode === m) return closePop();
    mode = m; pop.innerHTML = popHtml(m); pop.hidden = false;
    const inp = pop.querySelector('input[type=url]');
    if (inp) { const a = elOf(saved && saved.startContainer), l = a && a.closest && a.closest('a'), h = l ? l.getAttribute('href') || '' : ''; inp.value = /^#page=/.test(h) ? '' : h; setTimeout(() => inp.focus(), 0) }
    place();
  }
  function closePop() { mode = ''; pop.hidden = true; pop.innerHTML = '' }
  function hide() { closePop(); bar.hidden = true }

  /* ---------- selection handling ---------- */
  function restore() {
    const e = saved && elOf(saved.startContainer) && elOf(saved.startContainer).closest('#db .e');
    if (!e) return null;
    e.focus();
    const s = getSelection(); s.removeAllRanges(); s.addRange(saved);
    return e;
  }
  function place() {
    if (!saved) return;
    const r = saved.getBoundingClientRect();
    if (!r || (!r.width && !r.height && !r.top)) return;
    bar.hidden = false;
    const bw = bar.offsetWidth, bh = bar.offsetHeight;
    let top = r.top - bh - 10;
    if (top < 8) top = r.bottom + 10;
    top = Math.max(8, Math.min(top, innerHeight - bh - 8));
    const left = Math.max(8, Math.min(r.left + r.width / 2 - bw / 2, innerWidth - bw - 8));
    bar.style.top = top + 'px'; bar.style.left = left + 'px';
    pop.classList.toggle('up', top + bh + 260 > innerHeight);
  }
  function active() {
    ['bold', 'italic', 'underline'].forEach(c => { const n = bar.querySelector('[data-c=' + c + ']'); if (n) { let on = false; try { on = doc.queryCommandState(c) } catch (e) { } n.classList.toggle('on', on); n.setAttribute('aria-pressed', String(on)) } });
    const sk = bar.querySelector('[data-c=strike]'); let on = false; try { on = doc.queryCommandState('strikeThrough') } catch (e) { }
    sk.classList.toggle('on', on); sk.setAttribute('aria-pressed', String(on));
    const blockEl = saved && elOf(saved.startContainer) && elOf(saved.startContainer).closest('.b'), t = blockEl && blockEl.dataset.t, cur = TURN.find(x => x[0] === t);
    bar.querySelector('[data-cur]').textContent = cur ? cur[1] : 'Text';
  }
  function update() {
    raf = 0;
    const s = getSelection(), e = editor();
    const ok = e && !readOnly() && s && !s.isCollapsed && s.toString().trim() && !page.hidden;
    if (!ok) { if (!bar.hidden && (bar.contains(doc.activeElement) || doc.activeElement === bar)) return; hide(); return }
    if (down) { hide(); return }
    saved = s.getRangeAt(0).cloneRange();
    bar.hidden = false; place(); active();
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update) };
  doc.addEventListener('selectionchange', schedule);
  addEventListener('pointerdown', ev => { if (!bar.contains(ev.target)) { down = true; if (!bar.hidden) hide() } }, true);
  addEventListener('pointerup', () => { down = false; schedule() }, true);
  addEventListener('pointercancel', () => { down = false }, true);
  addEventListener('resize', () => { if (!bar.hidden) place() });
  addEventListener('scroll', () => { if (!bar.hidden) { saved && elOf(saved.startContainer) && elOf(saved.startContainer).isConnected ? place() : hide() } }, true);
  addEventListener('keydown', ev => { if (ev.key === 'Escape' && !bar.hidden) { if (mode) closePop(); else hide() } }, true);
  bar.addEventListener('mousedown', ev => { if (!ev.target.closest('input')) ev.preventDefault() }); /* keep the text selected */

  /* ---------- the actions ---------- */
  function exec(cmd, val, css) {
    const e = restore(); if (!e) return false;
    try { doc.execCommand('styleWithCSS', false, !!css); doc.execCommand(cmd, false, val) } catch (err) { return false }
    touch(e); return true;
  }
  function strip(prop) { /* remove one inline style from everything the selection touches */
    const e = restore(); if (!e) return;
    const r = getSelection().getRangeAt(0);
    e.querySelectorAll('span[style]').forEach(sp => { if (r.intersectsNode(sp)) { sp.style.removeProperty(prop); if (!sp.getAttribute('style')) sp.removeAttribute('style') } });
    e.querySelectorAll('span:not([style])').forEach(sp => sp.replaceWith(...sp.childNodes));
    touch(e);
  }
  function setSize(px) {
    const e = restore(); if (!e) return;
    if (!px) { strip('font-size'); return }
    try { doc.execCommand('styleWithCSS', false, false); doc.execCommand('fontSize', false, '7') } catch (err) { return }
    e.querySelectorAll('font[size="7"]').forEach(f => { const sp = doc.createElement('span'); sp.style.fontSize = px + 'px'; sp.append(...f.childNodes); f.replaceWith(sp); sp.querySelectorAll('span').forEach(x => x.style.removeProperty('font-size')) });
    touch(e);
  }
  function setColor(v) { if (!v) return strip('color'); exec('foreColor', v, true) }
  function setHilite(v) {
    if (!v) return strip('background-color');
    if (!exec('hiliteColor', v, true)) exec('backColor', v, true);
  }
  function toggleCode() {
    const e = restore(); if (!e) return;
    const s = getSelection(), inCode = elOf(s.anchorNode) && elOf(s.anchorNode).closest('code');
    if (inCode && e.contains(inCode)) inCode.replaceWith(...inCode.childNodes);
    else { const t = s.toString(); if (!t) return; try { doc.execCommand('insertHTML', false, '<code>' + escH(t) + '</code>') } catch (err) { return } }
    touch(e);
  }
  function setLink(url) {
    url = String(url || '').trim(); if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    exec('createLink', url); closePop();
  }
  function setPageLink(id) {
    const e = restore(); if (!e) return;
    try { doc.execCommand('styleWithCSS', false, false); doc.execCommand('createLink', false, '#page=' + id) } catch (err) { return }
    e.querySelectorAll('a').forEach(a => { const h = a.getAttribute('href') || ''; if (h.endsWith('#page=' + id)) { a.setAttribute('href', '#page=' + id); a.setAttribute('data-pg', id) } }); /* some browsers make the address absolute */
    touch(e); closePop();
  }
  function clearAll() {
    const e = restore(); if (!e) return;
    try { doc.execCommand('removeFormat') } catch (err) { }
    try { doc.execCommand('unlink') } catch (err) { }
    e.querySelectorAll('code').forEach(c => { try { if (getSelection().getRangeAt(0).intersectsNode(c)) c.replaceWith(...c.childNodes) } catch (err) { } });
    touch(e);
  }
  function turnInto(t) {
    const row = saved && elOf(saved.startContainer) && elOf(saved.startContainer).closest('.b');
    if (!row || typeof blk !== 'function') return;
    const i = +row.dataset.i; hide(); blk(i, t);
  }

  bar.addEventListener('click', ev => {
    const n = ev.target.closest('[data-c]'); if (!n || readOnly()) return;
    const c = n.dataset.c, v = n.dataset.v;
    if (c === 'turn' || c === 'size' || c === 'color' || c === 'hilite' || c === 'link') { openPop(c); return }
    if (c === 'bold' || c === 'italic' || c === 'underline') exec(c);
    else if (c === 'strike') exec('strikeThrough');
    else if (c === 'code') toggleCode();
    else if (c === 'clear') clearAll();
    else if (c === 'turnto') turnInto(v);
    else if (c === 'setsize') { setSize(v ? +v : 0); closePop() }
    else if (c === 'setcolor') { setColor(v); closePop() }
    else if (c === 'sethilite') { setHilite(v); closePop() }
    else if (c === 'linkgo') setLink(pop.querySelector('input[type=url]').value);
    else if (c === 'linkpage') setPageLink(v);
    else if (c === 'unlink') { exec('unlink'); closePop() }
    if (!bar.hidden) { schedule(); active() }
  });
  bar.addEventListener('change', ev => { const n = ev.target; if (n.dataset.c === 'colorpick') { setColor(n.value) } else if (n.dataset.c === 'hilitepick') { setHilite(n.value) } });
  bar.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter') return;
    if (ev.target.dataset.c === 'linkin') { ev.preventDefault(); setLink(ev.target.value) }
    else if (ev.target.dataset.c === 'linkq') { ev.preventDefault(); const f = pop.querySelector('[data-c=linkpage]'); if (f) setPageLink(f.dataset.v) }
  });
  bar.addEventListener('input', ev => { if (ev.target.dataset.c === 'linkq') { const r = pop.querySelector('[data-lkr]'); if (r) r.innerHTML = pageRows(ev.target.value) } });

  /* a keyboard shortcut for strikethrough, which browsers do not provide */
  host.addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.key === 'x' || ev.key === 'X') && editor() && !readOnly()) { ev.preventDefault(); try { doc.execCommand('strikeThrough') } catch (e) { } const e = editor(); e && touch(e) }
  });

  window.MosaicDocFormat = { hide, update };
})();
