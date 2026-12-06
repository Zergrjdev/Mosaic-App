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

/* MosaicSaveFile(name, data[, mime]) → Promise. Inside the app a download link does nothing (the web view has no download
   handler), so the file goes to the app's native "Save as" dialog; on the website it is a normal download. Rejects when cancelled. */
window.MosaicSaveFile=async(name,data,mime)=>{
 const b=data instanceof Blob?data:new Blob([data],{type:mime||'application/octet-stream'});
 name=String(name||'download').replace(/[\\/:*?"<>|]/g,'_').slice(0,120);
 if(window.MosaicAppReady)await window.MosaicAppReady;
 if(window.MOSAIC_APP){const r=await fetch('__save?name='+encodeURIComponent(name),{method:'POST',headers:{'X-Mosaic':'1'},body:b});if(!r.ok)throw new Error('cancelled');return 'saved'}
 const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);return 'downloaded'};

/* ---- File choosing (app only) ----
   The app's web view shows no file dialog for <input type="file">, so every "Choose file" / "Upload" / "Add image" button did nothing.
   In the app a click on a file input is answered by the app's native Open dialog (POST /__pick) and the chosen files are put into the
   input as if the browser had done it, so all existing code keeps working. On the website nothing changes. */
(()=>{const H={'X-Mosaic':'1'};
 const bytes=b64=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u};
 window.MosaicPickFiles=async(accept,multiple)=>{
  if(window.MosaicAppReady)await window.MosaicAppReady;
  const r=await fetch('__pick?accept='+encodeURIComponent(accept||'')+'&multiple='+(multiple?1:0),{method:'POST',headers:H});
  if(r.status===409)return [];
  if(!r.ok)throw new Error('Could not read the chosen file ('+r.status+')');
  return (await r.json()).map(f=>new File([bytes(f.data)],f.name,{type:f.type||'application/octet-stream'}))};
 document.addEventListener('click',ev=>{
  if(!window.MOSAIC_APP||ev.defaultPrevented)return;
  const i=ev.target&&ev.target.closest?ev.target.closest('input[type=file]'):null;
  if(!i||i.disabled||i.webkitdirectory)return;
  ev.preventDefault();
  window.MosaicPickFiles(i.accept,i.multiple).then(fs=>{
   if(!fs.length)return;
   const dt=new DataTransfer();fs.forEach(f=>dt.items.add(f));i.files=dt.files;
   i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))
  }).catch(e=>{try{Mosaic.toast(e.message||'Could not choose the file')}catch(x){}})},true)})();
