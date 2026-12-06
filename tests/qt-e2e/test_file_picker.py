import asyncio, subprocess, os
from cdp import CDP, ensure_board
env=dict(os.environ,DISPLAY=':99')
async def main():
    c=await CDP().connect()
    await c.send('Page.reload'); await asyncio.sleep(4)
    await ensure_board(c)
    # 1) byte-for-byte check using a fresh input
    await c.js("""(()=>{const i=document.createElement('input');i.type='file';i.id='mytest';i.style.cssText='position:fixed;left:20px;top:20px;z-index:99999;width:200px;height:40px';document.body.appendChild(i);window.__done=new Promise(r=>i.addEventListener('change',async()=>{const f=i.files[0];r([f.name,f.type,f.size,[...new Uint8Array(await f.arrayBuffer()).slice(0,4)].join(',')])}))})()""",False)
    subprocess.run(['xdotool','mousemove','60','40','click','1'],env=env)
    r=await c.js("window.__done"); print('first file:',r,'| expected 137,80,78,71 and size',os.path.getsize('/tmp/pic.png'))
    assert r[3]=='137,80,78,71' and r[2]==os.path.getsize('/tmp/pic.png')
    await c.js("document.querySelector('#mytest').remove()",False)
    # 2) the app's own flow: Add image tool (real click) → picks pic.png → an image item appears on the board
    n0=await c.js("document.querySelectorAll('.it').length")
    await c.clicksel('#tools [data-a=img]'); await asyncio.sleep(0.6)
    print('dialog after clicking Add image:',await c.js("document.querySelector('.mdlg-m')&&document.querySelector('.mdlg-m').innerText"))
    await c.js("(()=>{const i=document.querySelector('.mdlg-i');if(i)i.value=''})()",False)      # empty address = upload a file
    await c.send('Input.dispatchKeyEvent',{'type':'keyDown','key':'Enter','code':'Enter','windowsVirtualKeyCode':13,'text':'\r'}); await asyncio.sleep(2.5)
    n1=await c.js("document.querySelectorAll('.it').length"); print('board items before/after Add image:',n0,n1)
    print('image items:',await c.js("document.querySelectorAll('.it img').length"))
    print('script errors:',[e for e in c.errs() if 'Failed to load' not in e and 'supabase' not in e.lower()][:4])
asyncio.run(main())
