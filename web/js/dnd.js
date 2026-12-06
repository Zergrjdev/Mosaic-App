/* In-app drag and drop, driven by the mouse instead of the browser's native drag.
   Dragging a page from the sidebar onto the board, a tool from the palette, an Unsorted item, a table card or a doc block uses the web
   view's native drag and drop, and that is unreliable in embedded views (on Linux/Wayland the drag is often cancelled the moment it starts).
   In the app this file takes over: after a short mouse move it replays the page's own dragstart, dragover and drop handlers
   (with a stand-in dataTransfer), so all of the existing drag code keeps working unchanged. On the website the browser's own drag is used.
   Files dragged in from the desktop are still the browser's own drops. Mouse and pen only; touch keeps the browser's behaviour. */
(() => {
  'use strict';
  const D = document, SRC = '[draggable="true"]', MOVE = 6;
  let st = null;

  const shim = () => {
    const m = new Map();
    return {
      dropEffect: 'move', effectAllowed: 'all', files: [], items: [],
      get types() { return [...m.keys()] },
      setData: (t, v) => { m.set(String(t), String(v)) },
      getData: t => m.get(String(t)) || '',
      clearData: t => { t ? m.delete(String(t)) : m.clear() },
      setDragImage() { }
    };
  };
  /* returns false when a handler cancelled the event (which is how a drop target says "yes, drop here") */
  const fire = (type, target, x, y, dt) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, buttons: type === 'drop' || type === 'dragend' ? 0 : 1 });
    Object.defineProperty(ev, 'dataTransfer', { value: dt });
    ev.__mosaicDnd = true;
    try { return target.dispatchEvent(ev) } catch (e) { return true }
  };
  const under = (x, y) => D.elementFromPoint(x, y) || D.body;

  /* in the app the browser's own drag must not also start (that would run every handler twice) */
  D.addEventListener('dragstart', e => {
    if (e.__mosaicDnd || !window.MOSAIC_APP) return;
    if (e.target && e.target.closest && e.target.closest(SRC)) { e.preventDefault(); e.stopPropagation() }
  }, true);

  D.addEventListener('pointerdown', e => {
    if (!window.MOSAIC_APP || st || e.button !== 0 || e.pointerType === 'touch' || !e.target || !e.target.closest) return;
    const src = e.target.closest(SRC);
    if (!src) return;
    const inner = e.target.closest('button,a,input,select,textarea,[contenteditable="true"]');
    if (inner && inner !== src && src.contains(inner)) return; /* a button inside a draggable row is just a button */
    st = { src, x0: e.clientX, y0: e.clientY, started: false, dt: null, ghost: null, over: null, allowed: false };
    D.addEventListener('pointermove', move, true);
    D.addEventListener('pointerup', up, true);
    D.addEventListener('pointercancel', cancel, true);
    D.addEventListener('keydown', key, true);
  }, true);

  function begin(e) {
    st.started = true; st.dt = shim();
    try { getSelection().removeAllRanges() } catch (x) { }
    D.body.classList.add('mdnd');
    fire('dragstart', st.src, e.clientX, e.clientY, st.dt);
    const model = st.src.matches('.dg') && st.src.closest('.b') || st.src, g = model.cloneNode(true);
    g.removeAttribute('id'); g.removeAttribute('draggable'); g.className += ' mdnd-ghost';
    g.style.width = Math.min(model.offsetWidth || 160, 260) + 'px';
    D.body.appendChild(g); st.ghost = g;
  }
  function over(e) {
    const t = under(e.clientX, e.clientY);
    if (t !== st.over) {
      if (st.over && st.over.isConnected) fire('dragleave', st.over, e.clientX, e.clientY, st.dt);
      st.over = t; fire('dragenter', t, e.clientX, e.clientY, st.dt);
    }
    st.allowed = !fire('dragover', t, e.clientX, e.clientY, st.dt);
    st.ghost.classList.toggle('ok', st.allowed);
    return t;
  }
  function move(e) {
    if (!st) return;
    if (!st.started) { if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) < MOVE) return; begin(e) }
    st.ghost.style.transform = 'translate(' + (e.clientX + 12) + 'px,' + (e.clientY + 14) + 'px)';
    over(e);
    e.preventDefault();
  }
  function finish(dropped) {
    const s = st; st = null;
    D.removeEventListener('pointermove', move, true); D.removeEventListener('pointerup', up, true);
    D.removeEventListener('pointercancel', cancel, true); D.removeEventListener('keydown', key, true);
    if (!s || !s.started) return;
    if (s.ghost) s.ghost.remove();
    D.body.classList.remove('mdnd');
    if (s.over && s.over.isConnected) fire('dragleave', s.over, 0, 0, s.dt);
    if (s.src.isConnected) fire('dragend', s.src, 0, 0, s.dt);
    /* the mouse-up after a drag must not also count as a click on whatever is underneath */
    const eat = ev => { ev.stopPropagation(); ev.preventDefault() };
    window.addEventListener('click', eat, true);
    setTimeout(() => window.removeEventListener('click', eat, true), 60);
  }
  function up(e) {
    if (!st) return;
    if (st.started) {
      const t = over(e);
      if (st.allowed) fire('drop', t, e.clientX, e.clientY, st.dt);
      e.preventDefault();
    }
    finish();
  }
  function cancel() { finish() }
  function key(e) { if (e.key === 'Escape' && st && st.started) { e.preventDefault(); e.stopPropagation(); finish() } }
})();
