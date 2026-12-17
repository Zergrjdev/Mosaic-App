/* keep the page you are on fully visible in the sidebar */
(()=>{const l=document.getElementById('pl');if(l)new MutationObserver(()=>{const p=l.querySelector('.pg.on');if(p)p.scrollIntoView({block:'nearest'})}).observe(l,{childList:true,subtree:true,attributes:true,attributeFilter:['class']})})();
