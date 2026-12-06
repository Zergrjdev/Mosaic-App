import asyncio
from cdp import CDP, ensure_board
async def drag(c,src,dst,steps=10,hold=True):
    s=await c.center(src); d=await c.center(dst)
    await c.send('Input.dispatchMouseEvent',{'type':'mouseMoved','x':s[0],'y':s[1]})
    await c.send('Input.dispatchMouseEvent',{'type':'mousePressed','x':s[0],'y':s[1],'button':'left','clickCount':1})
    for i in range(1,steps+1):
        await c.send('Input.dispatchMouseEvent',{'type':'mouseMoved','x':s[0]+(d[0]-s[0])*i/steps,'y':s[1]+(d[1]-s[1])*i/steps,'button':'left','buttons':1}); await asyncio.sleep(0.03)
    await c.send('Input.dispatchMouseEvent',{'type':'mouseReleased','x':d[0],'y':d[1],'button':'left','clickCount':1}); await asyncio.sleep(0.8)
ok=0
def check(cond,msg):
    global ok
    if not cond: print('  ✗ FAIL:',msg); raise SystemExit(1)
    ok+=1; print('  ✓',msg)
async def main():
    c=await CDP().connect()
    await c.send('Page.reload'); await asyncio.sleep(4)
    await ensure_board(c)
    items=lambda: c.js("document.querySelectorAll('.it').length")
    print('page rows:',await c.js("[...document.querySelectorAll('#pl .pg')].map(e=>e.innerText.trim()).join(' | ')"))
    # 1) a tool from the palette onto the board
    n=await items(); await drag(c,'#tools [data-a=note]','#cv')
    check(await items()==n+1,'drag the Note tool onto the board (exactly one note, no duplicate)')
    # 2) a DOC from the sidebar onto the board
    n=await items(); cur=await c.js("document.querySelector('#pl .pg.on').innerText.trim()")
    await drag(c,'#pl .pg:not(.on)','#cv')
    check(await items()==n+1,'drag a page/doc from the sidebar onto the board creates a card')
    check(await c.js("document.querySelector('#pl .pg.on').innerText.trim()")==cur,'…and the drag did not also open the page (click suppressed)')
    # 3) drag must not break a plain click
    await c.clicksel('#pl .pg:not(.on)'); await asyncio.sleep(0.7)
    check(await c.js("document.querySelector('#pl .pg.on').innerText.trim()")!=cur,'a plain click on a sidebar page still opens it')
    # 4) Escape cancels
    await c.clicksel('#pl .pg:nth-child(1)'); await asyncio.sleep(0.8)
    n=await items()
    s=await c.center('#tools [data-a=note]'); d=await c.center('#cv')
    await c.send('Input.dispatchMouseEvent',{'type':'mousePressed','x':s[0],'y':s[1],'button':'left','clickCount':1})
    for i in range(1,6): await c.send('Input.dispatchMouseEvent',{'type':'mouseMoved','x':s[0]+(d[0]-s[0])*i/5,'y':s[1]+(d[1]-s[1])*i/5,'button':'left','buttons':1})
    check(await c.js("!!document.querySelector('.mdnd-ghost')"),'a drag ghost follows the mouse')
    await c.send('Input.dispatchKeyEvent',{'type':'keyDown','key':'Escape','code':'Escape','windowsVirtualKeyCode':27})
    await c.send('Input.dispatchMouseEvent',{'type':'mouseReleased','x':d[0],'y':d[1],'button':'left','clickCount':1}); await asyncio.sleep(0.5)
    check(await items()==n and not await c.js("!!document.querySelector('.mdnd-ghost')"),'Esc cancels the drag, nothing dropped')
    # 5) sidebar: un-nest / nest by dragging a page onto another
    print('errors:',[e for e in c.errs() if 'Failed to load' not in e and 'supabase' not in e.lower()][:4])
    print('\nALL',ok,'DRAG CHECKS PASSED (synthetic mouse, no native drag involved)')
asyncio.run(main())
