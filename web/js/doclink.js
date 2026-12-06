/* Mosaic doc links.
   In a doc, type  /link  and then a page name or a web address:
     /link meeting     → pick one of this project's pages (Enter or click)
     /link example.com → link to a website; add text after the address to label it:  /link example.com Our site
   The block becomes a clickable link. The "Link" item in the "/" menu starts the same command.
   Links inside docs open on click: page links go to that page, web links open in the browser
   (the system browser inside the desktop/mobile app, see MosaicOpenExternal in app.js). Double-click, a drag, or Alt+click
   puts the cursor in a link instead, so its text can be edited; typed web addresses become links when you press Space; select the text and use the toolbar's link button to change or remove it.
   Page links are stored as <a href="#page=ID" data-pg="ID"> (kept by cleanH in 04.js), web links as ordinary https links.
   Uses the editor's globals: S, cur, pages(), open(), RO, B(). Loaded after docfmt.js. */
(() => {
  'use strict';
  const doc = document, host = doc.getElementById('db'), page = doc.getElementById('doc');
  if (!host || !page) return;

  const readOnly = () => { try { return typeof RO !== 'undefined' && !!RO } catch (e) { return false } };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = m => { try { Mosaic.toast(m) } catch (e) { } };
  const icon = n => { try { return MosaicIcons.svg(n) } catch (e) { return '' } };
  const TYPES = new Set(['p', 'li', 'ol', 'todo', 'q', 'call', 'h1', 'h2', 'h3', 'tg']); /* blocks where /link is a command (not code, images, bookmarks) */

  /* ---------- pure helpers (also used by the toolbar in docfmt.js) ---------- */
  function parseUrl(s) {
    s = String(s || '').trim();
    if (!s || /\s/.test(s)) return null;
    try {
      if (/^https?:\/\//i.test(s)) { const u = new URL(s); return u.hostname ? u.href : null }
      if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(s)) return new URL('https://' + s).href;
    } catch (e) { }
    return null;
  }
  function labelFor(url) {
    try {
      const u = new URL(url), t = u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname) + u.search;
      return t.length > 60 ? t.slice(0, 57) + '…' : t;
    } catch (e) { return url }
  }
  /* "/link rest" → { rest, url, label } or null when the text is not the command */
  function parseCommand(text) {
    const m = /^\/link(?:\s+([\s\S]*))?$/i.exec(String(text || '').replace(/\u00a0/g, ' '));
    if (!m) return null;
    const rest = (m[1] || '').trim(), t = /^(\S+)(?:\s+([\s\S]*))?$/.exec(rest), url = t && parseUrl(t[1]);
    return { rest, url: url || null, label: url ? (t[2] || '').trim() : '' };
  }
  const kindOf = p => p.t === 'b' ? (p.k === 'f' ? ['Design', 'pencil-ruler'] : p.k === 'w' ? ['Whiteboard', 'pen-line'] : ['Board', 'layout-grid']) : p.t === 't' ? ['Table', 'table'] : ['Doc', 'file-text'];
  function pagesFor(q) {
    let L = [];
    try { L = pages().filter(p => p.id !== cur) } catch (e) { }
    const n = String(q || '').trim().toLowerCase();
    if (!n) return L.slice(0, 8);
    const a = [], b = [];
    L.forEach(p => { const nm = String(p.n || 'Untitled').toLowerCase(); if (nm.startsWith(n)) a.push(p); else if (nm.includes(n)) b.push(p) });
    return a.concat(b).slice(0, 8);
  }
  const options = cmd => {
    const out = [];
    if (cmd.url) out.push({ k: 'url', url: cmd.url, label: cmd.label || labelFor(cmd.url), name: cmd.label || labelFor(cmd.url), tag: 'Website' });
    else pagesFor(cmd.rest).forEach(p => out.push({ k: 'pg', id: p.id, label: p.n || 'Untitled', name: p.n || 'Untitled', tag: kindOf(p)[0], ic: kindOf(p)[1] }));
    return out;
  };

  /* ---------- opening links ---------- */
  function goPage(id) {
    let p = null;
    try { p = S.pg[id] } catch (e) { }
    if (!p || p.del) { toast('That page no longer exists.'); return }
    try { open(id) } catch (e) { }
  }
  function openWeb(href) {
    if (typeof MosaicOpenExternal === 'function') MosaicOpenExternal(href);
    else { const a = doc.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; doc.body.appendChild(a); a.click(); a.remove() }
  }
  const pageIdOf = a => a.getAttribute('data-pg') || ((/^#page=([\w-]+)$/.exec(a.getAttribute('href') || '')) || [])[1] || '';

  let down = null; /* where the mouse went down: a click that moved is a drag-select, not a click on the link */
  host.addEventListener('mousedown', ev => { down = { x: ev.clientX, y: ev.clientY } }, true);
  host.addEventListener('click', ev => {
    const a = ev.target.closest && ev.target.closest('a[href]');
    if (!a || !host.contains(a) || ev.button > 0 || ev.altKey || ev.defaultPrevented) return;
    if (ev.detail > 1) return; /* double / triple click selects the word or line */
    if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) return;
    const id = pageIdOf(a);
    ev.preventDefault();
    if (id) goPage(id);
    else if (/^https?:/i.test(a.href)) openWeb(a.href);
  });
  host.addEventListener('mouseover', ev => {
    const a = ev.target.closest && ev.target.closest('a[href]');
    if (!a || a.title || !host.contains(a)) return;
    const id = pageIdOf(a);
    let name = '';
    try { name = id && S.pg[id] && !S.pg[id].del ? S.pg[id].n || 'Untitled' : '' } catch (e) { }
    a.title = id ? (name ? 'Open page “' + name + '”' : 'This page no longer exists') : a.href + (a.closest('.e') && !readOnly() ? ' (Alt+click to edit the text)' : '');
  });

  /* ---------- typed web addresses become links ----------
     Type or paste https://example.com or www.example.com and press Space: the address turns into a link. */
  const AUTO = /^(https?:\/\/[^\s<>"']+|www\.[^\s<>"'.]+\.[a-z]{2,}[^\s<>"']*)$/i;
  host.addEventListener('input', ev => {
    if (readOnly() || ev.inputType !== 'insertText' || ev.data !== ' ') return;
    const e = ev.target.closest && ev.target.closest('.e'), row = e && e.parentElement;
    if (!e || !row || !TYPES.has(row.dataset.t)) return;
    const s = getSelection();
    if (!s || !s.isCollapsed || !s.anchorNode || s.anchorNode.nodeType !== 3 || !e.contains(s.anchorNode)) return;
    const n = s.anchorNode, off = s.anchorOffset;
    if (n.parentElement.closest('a')) return;
    const before = n.data.slice(0, off - 1), m = /(\S+)$/.exec(before.replace(/\u00a0/g, ' '));
    if (!m) return;
    const word = m[1].replace(/[.,;:!?)\]]+$/, ''), url = AUTO.test(word) && parseUrl(word);
    if (!url) return;
    const start = before.length - m[1].length, r = doc.createRange();
    r.setStart(n, start); r.setEnd(n, start + word.length);
    const a = doc.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    try { r.surroundContents(a) } catch (x) { return }
    const after = a.nextSibling; /* the text that follows, starting with the space just typed */
    if (after && after.nodeType === 3) { const c = doc.createRange(); c.setStart(after, Math.min(after.length, m[1].length - word.length + 1)); c.collapse(true); s.removeAllRanges(); s.addRange(c) }
    e.dispatchEvent(new Event('input', { bubbles: true })); /* the doc's own handler saves it */
  });

  /* ---------- the picker ---------- */
  const pick = doc.createElement('div');
  pick.id = 'lkp'; pick.hidden = true; pick.setAttribute('role', 'listbox'); pick.setAttribute('aria-label', 'Link to a page or website');
  doc.body.appendChild(pick);
  let opts = [], sel = 0, rowEl = null;

  function hide() { pick.hidden = true; pick.innerHTML = ''; opts = []; sel = 0; rowEl = null }
  function mark() {
    pick.querySelectorAll('.lko').forEach((b, i) => { b.classList.toggle('on', i === sel); b.setAttribute('aria-selected', String(i === sel)); if (i === sel && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }) });
  }
  function place() {
    if (!rowEl || !rowEl.isConnected) { hide(); return }
    const r = rowEl.getBoundingClientRect(), w = pick.offsetWidth || 320, h = pick.offsetHeight || 120;
    let top = r.bottom + 4;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 4);
    pick.style.left = Math.max(8, Math.min(r.left + 28, innerWidth - w - 8)) + 'px';
    pick.style.top = top + 'px';
  }
  function render(cmd) {
    opts = options(cmd);
    sel = Math.max(0, Math.min(sel, opts.length - 1));
    let h = '<div class="lkh">Link to a page, or paste a web address</div>';
    h += opts.map((o, i) => '<button type="button" role="option" class="lko" data-i="' + i + '"><em>' + icon(o.k === 'url' ? 'link' : o.ic) + '</em><span class="n">' + esc(o.name) + '</span><small>' + esc(o.tag) + '</small></button>').join('');
    if (!opts.length) h += '<div class="lkn">' + (cmd.rest ? 'No page called “' + esc(cmd.rest) + '”. Paste a web address like example.com to link to a website.' : 'There are no other pages to link to yet. Paste a web address like example.com.') + '</div>';
    pick.innerHTML = h; pick.hidden = false; mark(); place();
  }

  function apply(o) {
    const row = rowEl, e = row && row.isConnected && row.querySelector('.e');
    if (!o || !e) { hide(); return }
    const a = doc.createElement('a');
    if (o.k === 'pg') { a.setAttribute('href', '#page=' + o.id); a.setAttribute('data-pg', o.id) }
    else { a.href = o.url; a.target = '_blank'; a.rel = 'noopener' }
    a.textContent = o.label;
    const tail = doc.createTextNode('\u00a0'); /* somewhere to keep typing, outside the link */
    e.textContent = ''; e.append(a, tail);
    e.focus();
    const r = doc.createRange(); r.setStart(tail, 1); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    hide();
    e.dispatchEvent(new Event('input', { bubbles: true })); /* the doc's own handler saves it */
  }

  host.addEventListener('input', ev => {
    const e = ev.target.closest && ev.target.closest('.e'), row = e && e.parentElement;
    if (readOnly() || !e || !row || !row.classList.contains('b') || !TYPES.has(row.dataset.t)) { if (!pick.hidden) hide(); return }
    const cmd = parseCommand(e.textContent);
    if (!cmd) { if (!pick.hidden) hide(); return }
    rowEl = row; render(cmd);
  });
  /* before the doc's own key handling, so Enter picks instead of splitting the block */
  host.addEventListener('keydown', ev => {
    if (pick.hidden) return;
    const k = ev.key;
    if ((k === 'ArrowDown' || k === 'ArrowUp') && opts.length) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      sel = (sel + (k === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length; mark();
    } else if ((k === 'Enter' || k === 'Tab') && !ev.shiftKey && !ev.isComposing && opts.length) {
      ev.preventDefault(); ev.stopImmediatePropagation(); apply(opts[sel]);
    } else if (k === 'Escape') {
      ev.preventDefault(); ev.stopImmediatePropagation(); hide();
    }
  }, true);
  host.addEventListener('focusout', () => setTimeout(() => { if (!pick.hidden && !host.contains(doc.activeElement)) hide() }, 120));
  addEventListener('resize', () => { if (!pick.hidden) place() });
  addEventListener('scroll', () => { if (!pick.hidden) place() }, true);
  pick.addEventListener('mousedown', ev => ev.preventDefault()); /* keep the cursor in the block */
  pick.addEventListener('mousemove', ev => { const b = ev.target.closest('.lko'); if (b && +b.dataset.i !== sel) { sel = +b.dataset.i; mark() } });
  pick.addEventListener('click', ev => { const b = ev.target.closest('.lko'); if (b) apply(opts[+b.dataset.i]) });

  /* ---------- "Link" in the / menu ---------- */
  const sl = doc.getElementById('sl');
  if (sl) {
    sl.insertAdjacentHTML('beforeend', '<button data-t="lk" title="Link to a page or website" aria-label="Link to a page or website">' + icon('link') + '<span class="lb">Link</span></button>');
    sl.addEventListener('click', ev => { /* capture: keeps the menu's own handler from turning the block into a "lk" block */
      const b = ev.target.closest && ev.target.closest('button[data-t="lk"]');
      if (!b) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      const row = host.children[sl._i], e = row && row.querySelector('.e');
      sl.hidden = true;
      if (!e) return;
      e.textContent = '/link '; e.focus();
      const r = doc.createRange(); r.selectNodeContents(e); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      e.dispatchEvent(new Event('input', { bubbles: true }));
    }, true);
  }

  window.MosaicDocLink = { parseUrl, parseCommand, labelFor, pages: pagesFor, kindOf, hide };
})();
