/* Desktop/mobile app bridge. Inside the Mosaic app (which serves this site from 127.0.0.1) downloads
   are handed to the app so it can show a native "Save as" dialog, the app reports its plugins folder, and links that
   leave the app (Terms, Privacy, Docs, Report an issue, any website) open in the person's normal browser.
   On the normal website this does nothing. */
(()=>{const H={'X-Mosaic':'1'};
 const probe=fetch('__app',{headers:H}).then(r=>r.ok?r.json():null).then(j=>{if(j&&j.app){window.MOSAIC_APP=j;return true}return false}).catch(()=>false);
 window.MosaicAppReady=probe;
 window.claude={use:async n=>n==='downloads'&&await probe?{save:async({filename,data})=>{
  const r=await fetch('__save?name='+encodeURIComponent(filename),{method:'POST',headers:H,body:data});
  if(!r.ok)throw new Error('cancelled')}}:null}})();


/* ---- Links open in the system browser (app only) ----
   The app page is served from 127.0.0.1, so a link such as legal.html#terms would otherwise open a local copy or nothing at all.
   MosaicExternalUrl() turns a link into the address the browser should open (website pages map to the public site, see
   MOSAIC_SITE in config.js) or null when the link stays inside the app. MosaicOpenExternal() hands it to the app (POST /__open),
   or, on the website, opens a normal new tab (window.open is shadowed by the editor, so a link click is used). */
(()=>{const H={'X-Mosaic':'1'},SITE=String(window.MOSAIC_SITE||'https://zergrjdev.github.io/Mosaic/').replace(/\/?$/,'/'),
 PAGES=/^(index|about|docs|legal|issues|download|discover)\.html$/i;
 window.MosaicExternalUrl=(href,base)=>{let u;try{u=new URL(href,base||location.href)}catch(e){return null}
  if((u.protocol==='http:'||u.protocol==='https:')&&u.origin===location.origin){ /* our own page: only the website's pages leave the app */
   const f=u.pathname.split('/').pop();
   if(u.pathname==='/'||PAGES.test(f))return SITE+(f||'')+u.search+u.hash;
   return null}
  if(u.protocol==='https:'||u.protocol==='http:')return u.href;
  if(u.protocol==='mailto:'&&u.pathname)return u.href;
  return null};
 window.MosaicOpenExternal=async href=>{
  if(window.MosaicAppReady)await window.MosaicAppReady;
  if(window.MOSAIC_APP){const t=window.MosaicExternalUrl(href);if(!t)return false;
   try{const r=await fetch('__open?url='+encodeURIComponent(t),{method:'POST',headers:H});return r.ok}catch(e){return false}}
  let u;try{u=new URL(href,location.href)}catch(e){return false}
  if(!/^(https?|mailto):$/.test(u.protocol))return false;
  const a=document.createElement('a');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.style.display='none';
  document.body.appendChild(a);a.click();a.remove();return true};
 document.addEventListener('click',ev=>{
  if(!window.MOSAIC_APP||ev.defaultPrevented||ev.button>0)return;
  const a=ev.target&&ev.target.closest&&ev.target.closest('a[href]');
  if(!a||a.hasAttribute('download')||a.closest('#db'))return; /* links inside docs are handled by doclink.js */
  const raw=a.getAttribute('href')||'';
  if(!raw||raw[0]==='#'||/^(blob|data|javascript):/i.test(raw))return;
  const t=window.MosaicExternalUrl(a.href);if(!t)return;
  ev.preventDefault();window.MosaicOpenExternal(t)},true)})();
