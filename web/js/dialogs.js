/* Mosaic in-page dialogs and form messages.
   Embedded web views (the Qt WebEngine view on Windows and Linux, and the system views on macOS, Android and iOS) do not
   reliably show the browser's own pop-ups: alert/confirm/prompt can be missing, which made every button behind them do
   nothing, and the "Please fill out this field" bubble for required form fields is never drawn. This file draws both inside the page,
   so they behave the same everywhere.

   MosaicDialog.alert(message, opts)            → Promise<void>
   MosaicDialog.confirm(message, opts)          → Promise<boolean>   opts: { ok, cancel, title, danger }
   MosaicDialog.prompt(message, default, opts)  → Promise<string|null>  (null when cancelled)
   window.alert is replaced by the non-blocking version. confirm/prompt cannot be (they must answer at once), so the
   app's own code awaits MosaicDialog instead. Loaded right after app.js. */
(() => {
  'use strict';
  const D = document;
  let queue = Promise.resolve(), uid = 0;

  function show(kind, message, opts) {
    opts = opts || {};
    return new Promise(done => {
      const id = 'mdlg' + (++uid), prev = D.activeElement;
      const bd = D.createElement('div'); bd.className = 'mdlg-bd';
      const box = D.createElement('div'); box.className = 'mdlg'; box.id = id;
      box.setAttribute('role', kind === 'alert' ? 'alertdialog' : 'dialog'); box.setAttribute('aria-modal', 'true');
      if (opts.title) { const t = D.createElement('div'); t.className = 'mdlg-t'; t.id = id + 't'; t.textContent = opts.title; box.appendChild(t); box.setAttribute('aria-labelledby', t.id) }
      const m = D.createElement('div'); m.className = 'mdlg-m'; m.id = id + 'm'; m.textContent = String(message == null ? '' : message);
      box.appendChild(m); box.setAttribute('aria-describedby', m.id);
      let inp = null;
      if (kind === 'prompt') { inp = D.createElement('input'); inp.className = 'mdlg-i'; inp.type = 'text'; inp.value = opts.value == null ? '' : String(opts.value); inp.setAttribute('aria-labelledby', m.id); box.appendChild(inp) }
      const row = D.createElement('div'); row.className = 'mdlg-b';
      const ok = D.createElement('button'); ok.type = 'button'; ok.className = 'pri' + (opts.danger ? ' dng' : ''); ok.textContent = opts.ok || 'OK';
      let no = null;
      if (kind !== 'alert') { no = D.createElement('button'); no.type = 'button'; no.textContent = opts.cancel || 'Cancel'; row.appendChild(no) }
      row.appendChild(ok); box.appendChild(row); bd.appendChild(box); D.body.appendChild(bd);

      let closed = false;
      const finish = v => {
        if (closed) return; closed = true;
        D.removeEventListener('keydown', key, true); bd.remove();
        try { prev && prev.isConnected && prev.focus && prev.focus() } catch (e) { }
        done(v);
      };
      const accept = () => finish(kind === 'prompt' ? inp.value : kind === 'confirm' ? true : undefined);
      const cancel = () => finish(kind === 'prompt' ? null : kind === 'confirm' ? false : undefined);
      function key(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() }
        else if (e.key === 'Enter' && !e.isComposing && (kind === 'prompt' ? e.target === inp : !(e.target instanceof HTMLButtonElement))) { e.preventDefault(); e.stopPropagation(); accept() }
        else if (e.key === 'Tab') { /* keep focus inside the dialog */
          const f = [...box.querySelectorAll('input,button')].filter(x => !x.disabled);
          if (!f.length) return;
          const i = f.indexOf(D.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus() } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() }
        }
      }
      D.addEventListener('keydown', key, true);
      ok.onclick = accept; if (no) no.onclick = cancel;
      bd.addEventListener('mousedown', e => { if (e.target === bd) cancel() });
      setTimeout(() => { if (inp) { inp.focus(); inp.select() } else (no && opts.danger ? no : ok).focus() }, 0);
    });
  }
  const run = (kind, message, opts) => { const p = queue.then(() => show(kind, message, opts)); queue = p.catch(() => { }); return p };

  window.MosaicDialog = {
    alert: (m, o) => run('alert', m, o),
    confirm: (m, o) => run('confirm', m, o),
    prompt: (m, v, o) => run('prompt', m, { ...(o || {}), value: v })
  };
  window.alert = m => { run('alert', m) };

  /* ---------- form messages: replaces the browser's "Please fill out this field" bubble ---------- */
  let bubble = null, timer = 0, batch = false;
  function hideBubble() { clearTimeout(timer); if (bubble) { bubble.remove(); bubble = null } }
  D.addEventListener('invalid', e => {
    e.preventDefault(); /* no native bubble (it is never drawn in some views) */
    if (batch) return; batch = true; setTimeout(() => { batch = false }, 0); /* one message per attempt: the first invalid field */
    const f = e.target; if (!f || !f.getBoundingClientRect) return;
    hideBubble();
    try { f.focus({ preventScroll: false }); f.scrollIntoView && f.scrollIntoView({ block: 'nearest' }) } catch (x) { }
    bubble = D.createElement('div'); bubble.className = 'mfv'; bubble.setAttribute('role', 'alert');
    bubble.textContent = f.validationMessage || 'Please check this field.';
    D.body.appendChild(bubble);
    const r = f.getBoundingClientRect(), w = bubble.offsetWidth, h = bubble.offsetHeight;
    let top = r.bottom + 8; if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 8);
    bubble.style.top = top + 'px'; bubble.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    f.setAttribute('aria-invalid', 'true');
    timer = setTimeout(hideBubble, 5000);
  }, true);
  D.addEventListener('input', e => { if (e.target && e.target.removeAttribute) e.target.removeAttribute('aria-invalid'); if (bubble) hideBubble() }, true);
  D.addEventListener('change', e => { if (e.target && e.target.type === 'checkbox' && bubble) hideBubble() }, true);
  D.addEventListener('pointerdown', () => { if (bubble) hideBubble() }, true);
})();
