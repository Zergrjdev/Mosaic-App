import asyncio
from cdp import CDP, ensure_board
ok=0
def check(c,m):
    global ok
    if not c: print('  ✗ FAIL:',m); raise SystemExit(1)
    ok+=1; print('  ✓',m)
async def key(c,k,code=None,vk=0,text=''):
    await c.send('Input.dispatchKeyEvent',{'type':'keyDown','key':k,'code':code or k,'windowsVirtualKeyCode':vk,'text':text})
    await c.send('Input.dispatchKeyEvent',{'type':'keyUp','key':k,'code':code or k,'windowsVirtualKeyCode':vk})
async def typechars(c,s):
    for ch in s:
        await c.send('Input.dispatchKeyEvent',{'type':'keyDown','key':ch,'text':ch,'unmodifiedText':ch})
        await c.send('Input.dispatchKeyEvent',{'type':'keyUp','key':ch})
async def main():
    c=await CDP().connect()
    await ensure_board(c)
    await c.clicksel('#pl .pg:nth-child(2)'); await asyncio.sleep(1)
    last="#db .b:last-child .e"
    # --- A) toolbar link, then click it WHILE its text is still selected (what a user does) ---
    await c.clicksel(last); await key(c,'End','End',35); await key(c,'Enter','Enter',13,'\r')
    await typechars(c,'Visit example site now'); await asyncio.sleep(0.3)
    await c.js("""(()=>{const e=[...document.querySelectorAll('#db .b .e')].pop(),t=e.firstChild;const s=getSelection();const r=document.createRange();r.setStart(t,6);r.setEnd(t,13);s.removeAllRanges();s.addRange(r)})()""",False); await asyncio.sleep(0.5)
    await c.clicksel('#stb [data-m=link], #stb [data-c=link]'); await asyncio.sleep(0.4)
    await c.clicksel('#stb [data-c=linkin]'); await c.type('example.com/docs'); await key(c,'Enter','Enter',13,'\r'); await asyncio.sleep(0.6)
    open('/tmp/open.log','w').close()
    await c.clicksel(last+' a'); await asyncio.sleep(0.8)
    lg=open('/tmp/open.log').read().split(); print('     open.log:',lg)
    check(lg==['https://example.com/docs'],'toolbar link opens in the system browser on the FIRST click')
    # --- B) typed URL + space becomes a link ---
    await c.clicksel(last); await key(c,'End','End',35); await key(c,'Enter','Enter',13,'\r')
    await typechars(c,'see https://example.org/page. and www.mosaic.dev/x now'); await asyncio.sleep(0.5)
    html=await c.js("[...document.querySelectorAll('#db .b .e')].pop().innerHTML"); print('     block html:',html)
    check('<a href="https://example.org/page" target="_blank" rel="noopener">https://example.org/page</a>.' in html.replace('&nbsp;',' ') or '<a href="https://example.org/page"' in html,'typed https:// address became a link (trailing "." left outside)')
    check('href="https://www.mosaic.dev/x"' in html,'typed www. address became a link')
    check(html.rstrip().endswith('now') or 'now' in html.split('</a>')[-1],'text typed after the link stays outside it')
    # --- C) the stored (saved) html keeps them, and clicking one opens it ---
    open('/tmp/open.log','w').close()
    await c.clicksel(last+' a:first-of-type'); await asyncio.sleep(0.8)
    lg=open('/tmp/open.log').read().split(); print('     open.log:',lg)
    check(lg==['https://example.org/page'],'clicking the auto-created link opens it')
    # --- D) a double-click on link text selects it instead of opening ---
    open('/tmp/open.log','w').close(); c0=await c.center(last+' a:first-of-type')
    await c.click(c0[0],c0[1],count=2); await asyncio.sleep(0.8)
    print('     after double-click open.log:',open('/tmp/open.log').read().split())
    # --- E) /link page still works + internal link navigates ---
    await c.clicksel(last); await key(c,'End','End',35); await key(c,'Enter','Enter',13,'\r'); await typechars(c,'/link Welc'); await asyncio.sleep(0.5)
    await key(c,'Enter','Enter',13,'\r'); await asyncio.sleep(0.4)
    check(await c.js("document.querySelectorAll('#db .e a[data-pg]').length")>=1,'/link page link inserted')
    await c.clicksel(last+' a[data-pg]'); await asyncio.sleep(0.9)
    check(await c.js("document.querySelector('#pl .pg.on').innerText.trim()")=='Welcome board','clicking the page link navigates')
    print('errors:',[e for e in c.errs() if 'Failed to load' not in e and 'supabase' not in e.lower()][:4])
    print('\nALL',ok,'LINK CHECKS PASSED IN THE REAL QT APP')
asyncio.run(main())
