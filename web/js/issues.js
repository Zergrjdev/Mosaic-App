/* Report-an-issue form (issues.html).
   There is no server and no token here on purpose: a GitHub token in a public page could be copied by anyone.
   Instead the form builds a "new issue" link with the title and text already filled in. The person opens it on
   GitHub, signs in, and presses "Submit new issue" themselves. Nothing is sent anywhere until they do. */
(()=>{
'use strict';
const REPO='https://github.com/Zergrjdev/Mosaic-App',MAXURL=7500;
const $=s=>document.querySelector(s);
const form=$('#isf');if(!form)return;
const Q=new URLSearchParams(location.search);
const TYPES={
 bug:{tag:'[Bug]',label:'What happened?',ph:'Tell us what you saw and what you expected to see.',h:'What happened'},
 feature:{tag:'[Feature]',label:'What would you like Mosaic to do?',ph:'Describe the idea and what it would help you do.',h:'The idea'},
 question:{tag:'[Question]',label:'What is your question?',ph:'Ask away. Say what you were trying to do.',h:'The question'},
 content:{tag:'[Content report]',label:'What is the problem, and where is it?',ph:'Include the link to the project or plugin and say what is wrong with it.',h:'What should be reviewed'}
};
const t=$('#is-type'),ti=$('#is-title'),de=$('#is-desc'),st=$('#is-steps'),en=$('#is-env'),
 go=$('#is-go'),cp=$('#is-copy'),pv=$('#is-prev'),ms=$('#is-msg'),dl=$('#is-dl'),sr=$('#is-stepsrow');

/* values handed over by the links inside the app (Settings > About) */
const qt=Q.get('type');if(qt&&TYPES[qt])t.value=qt;
const ver=/^[\w.+-]{1,24}$/.test(Q.get('v')||'')?Q.get('v'):'';
const src=Q.get('src')==='app'?'desktop/mobile app':'website';

const one=s=>String(s||'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();
const env=()=>{
 const n=navigator,dpr=window.devicePixelRatio||1;
 let th='';try{th=document.documentElement.dataset.t||''}catch(e){}
 return ['- Mosaic: '+(ver?ver+' ':'')+'('+src+')',
  '- Browser: '+one(n.userAgent).slice(0,220),
  '- Platform: '+one(n.userAgentData&&n.userAgentData.platform||n.platform||'unknown'),
  '- Window: '+innerWidth+'×'+innerHeight+' at '+dpr+'x',
  '- Language: '+one(n.language||''),
  th?'- Theme: '+th:''].filter(Boolean).join('\n');
};
function build(){
 const k=TYPES[t.value]||TYPES.bug,title=(k.tag+' '+one(ti.value)).slice(0,140);
 let body='### '+k.h+'\n'+(de.value.trim()||'_(no description)_');
 if(t.value==='bug'&&st.value.trim())body+='\n\n### Steps to reproduce\n'+st.value.trim();
 if(en.checked)body+='\n\n### Details\n'+env();
 return{title,body};
}
function link(title,body){
 const mk=b=>REPO+'/issues/new?title='+encodeURIComponent(title)+'&body='+encodeURIComponent(b);
 let u=mk(body),cut=false;
 if(u.length>MAXURL){
  const note='\n\n_(The rest was cut off to fit in a link. Paste it here.)_';
  let b=body;
  while(u.length>MAXURL&&b.length>300){b=b.slice(0,Math.floor(b.length*.85));u=mk(b+note)}
  cut=true;
 }
 return{url:u,cut};
}
const valid=()=>one(ti.value).length>0&&de.value.trim().length>0;
function paint(){
 const k=TYPES[t.value]||TYPES.bug,r=build();
 dl.firstChild.textContent=k.label+' ';de.placeholder=k.ph;sr.hidden=t.value!=='bug';
 pv.textContent='Title: '+r.title+'\n\n'+r.body;
 const l=link(r.title,r.body);go.href=l.url;
 go.setAttribute('aria-disabled',valid()?'false':'true');
 ms.textContent=l.cut?'Your report is long, so the end will be cut off in the link. Use “Copy report text” and paste the rest on GitHub.':'';
}
form.addEventListener('input',paint);form.addEventListener('change',paint);
form.addEventListener('submit',e=>e.preventDefault());
go.addEventListener('click',e=>{
 if(go.getAttribute('aria-disabled')==='true'){
  e.preventDefault();ms.textContent='Add a title and a description first.';
  (one(ti.value)?de:ti).focus();
 }
});
cp.addEventListener('click',async()=>{
 const r=build(),txt=r.title+'\n\n'+r.body;
 try{await navigator.clipboard.writeText(txt);ms.textContent='Copied. You can paste it into a GitHub issue.'}
 catch(e){
  try{const a=document.createElement('textarea');a.value=txt;a.setAttribute('readonly','');a.style.cssText='position:fixed;opacity:0';document.body.appendChild(a);a.select();
   const ok=document.execCommand('copy');a.remove();ms.textContent=ok?'Copied. You can paste it into a GitHub issue.':'Could not copy. Open “Preview what will be posted” and copy it from there.'}
  catch(x){ms.textContent='Could not copy. Open “Preview what will be posted” and copy it from there.'}
 }
});
paint();
})();
