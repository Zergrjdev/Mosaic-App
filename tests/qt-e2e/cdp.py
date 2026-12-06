import asyncio, json, urllib.request, websockets
class CDP:
    def __init__(s): s.id=0; s.pending={}; s.events=[]; s.ws=None
    async def connect(s):
        t=[x for x in json.load(urllib.request.urlopen('http://127.0.0.1:9222/json')) if x['type']=='page'][0]
        s.ws=await websockets.connect(t['webSocketDebuggerUrl'],max_size=2**27)
        s.task=asyncio.create_task(s._rx())
        for d in ('Runtime','Page','Log','Network'): await s.send(d+'.enable')
        return s
    async def _rx(s):
        async for m in s.ws:
            j=json.loads(m)
            if 'id' in j and j['id'] in s.pending: s.pending.pop(j['id']).set_result(j)
            else: s.events.append(j)
            if j.get('method')=='Page.javascriptDialogOpening': s.events.append(j); asyncio.create_task(s.send('Page.handleJavaScriptDialog',{'accept':False}))
    async def send(s,method,params=None):
        s.id+=1; f=asyncio.get_event_loop().create_future(); s.pending[s.id]=f
        await s.ws.send(json.dumps({'id':s.id,'method':method,'params':params or {}}))
        return await asyncio.wait_for(f,30)
    async def js(s,expr,await_promise=True):
        r=await s.send('Runtime.evaluate',{'expression':expr,'returnByValue':True,'awaitPromise':await_promise})
        r=r.get('result',r)
        if 'exceptionDetails' in r: raise Exception(json.dumps(r['exceptionDetails'])[:400])
        return r['result'].get('value')
    async def click(s,x,y,count=1):
        for n in range(count):
            for t in ('mousePressed','mouseReleased'):
                await s.send('Input.dispatchMouseEvent',{'type':t,'x':x,'y':y,'button':'left','clickCount':n+1})
    async def center(s,sel):
        r=await s.js(f"(()=>{{const e=document.querySelector({json.dumps(sel)});if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        return r
    async def clicksel(s,sel,count=1):
        c=await s.center(sel)
        if not c: raise Exception('not found: '+sel)
        await s.click(c[0],c[1],count)
    async def key(s,key,text=None):
        await s.send('Input.dispatchKeyEvent',{'type':'keyDown','key':key,'text':text or '', **({'windowsVirtualKeyCode':{'Enter':13,'Escape':27}.get(key,0)} )})
        await s.send('Input.dispatchKeyEvent',{'type':'keyUp','key':key})
    async def type(s,text): await s.send('Input.insertText',{'text':text})
    async def shot(s,path):
        import base64; r=await s.send('Page.captureScreenshot',{'format':'png'}); open(path,'wb').write(base64.b64decode(r['result']['data']))
    def errs(s):
        out=[]
        for e in s.events:
            m=e.get('method')
            if m=='Runtime.exceptionThrown': d=e['params']['exceptionDetails']; out.append('EXC '+(d.get('exception',{}).get('description') or d['text'])[:260])
            if m=='Runtime.consoleAPICalled' and e['params']['type'] in('error','warning'): out.append(e['params']['type']+' '+' '.join(str(a.get('value',a.get('description','')))[:160] for a in e['params']['args']))
            if m=='Page.javascriptDialogOpening': out.append('NATIVE DIALOG '+e['params']['type']+': '+e['params']['message'][:80])
        return out

async def ensure_board(c):
    """get from wherever the app is (sign-in gate / consent / Home) to an open Welcome board"""
    import asyncio
    for _ in range(3):
        if await c.js("!!document.querySelector('#xgu')&&document.querySelector('#xgu').offsetParent!==null"):
            await c.clicksel('#xgu'); await asyncio.sleep(0.7)
        if await c.js("!!document.querySelector('#xtk')&&document.querySelector('#xtk').offsetParent!==null"):
            await c.js("document.querySelector('#xtk').click()",False); await asyncio.sleep(0.2); await c.clicksel('#xag'); await asyncio.sleep(1.8)
        if not await c.js("document.querySelector('#xh')?document.querySelector('#xh').hidden:true"):
            if await c.js("!![...document.querySelectorAll('#xh button')].find(b=>/^Open$/.test(b.innerText.trim())&&b.closest('.xpc,.xpj,[data-id]'))"):
                pass
            await c.clicksel('#xhn input'); await c.type('Board test')
            await c.js("[...document.querySelectorAll('#xhn button')].find(b=>/Create/.test(b.innerText)).setAttribute('data-go','1')",False)
            await c.clicksel('#xhn [data-go]'); await asyncio.sleep(2)
    await c.clicksel('#pl .pg:nth-child(1)'); await asyncio.sleep(1)
