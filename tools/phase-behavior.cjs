// Run after VIXIE_REVIEW=1 npm run build to include the private N20 article.
const {chromium,local,out:review}=require('./phase-capture.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const out=review+'build-motion/'
fs.mkdirSync(out,{recursive:true})
const report={}
const record=(k,v)=>{report[k]=v;console.log(k,JSON.stringify(v))}
const base='http://vixie.test/'
async function test(b){
 const p=await b.newPage({viewport:{width:1440,height:900},locale:'vi-VN'})
 await local(p)
 p.setDefaultTimeout(15000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const go=path=>p.goto(base+path)
 const click=s=>p.locator(s).click()
 const wait=n=>p.waitForTimeout(n)
 const scroll=async s=>{await p.evaluate(sel=>document.querySelector(sel).scrollIntoView(),s);await wait(100)}
 const snapshot=()=>p.evaluate(()=>window.effects)
 await p.addInitScript(()=>{
   const animate=Element.prototype.animate
   window.effects=[]
   Element.prototype.animate=function(k,o){
    const a=animate.call(this,k,o)
    const start=()=>{
      const {duration,delay}=a.effect.getTiming()
      const item={group:this.dataset.entrance||this.dataset.reveal||this.className,
        duration,delay,transform:k[0].transform,opacity:k[0].opacity,at:Math.round(performance.now())}
      window.effects.push(item)
      requestAnimationFrame(()=>item.running=a.playState==='running')
    }
    if(this.dataset.reveal){
      const play=a.play.bind(a)
      a.play=()=>{play();start()}
    }else start()
    return a
   }
 })
 await go('vi/')
 await wait(100)
 const opening=await snapshot()
 assert.deepEqual(opening.map(i=>i.duration),[520,480,640])
 assert.deepEqual(opening.map(i=>i.delay),[0,80,160])
 assert(opening.every(i=>i.running))
 record('entrance',opening)
 const fonts=await p.evaluate(async()=>{
   const checks=[]
   for(const font of ['400 16px "IBM Plex Sans"','600 16px "IBM Plex Sans"','400 16px "IBM Plex Mono"']){
     const sample='Ước 123 MB'
     const faces=await document.fonts.load(font,sample)
     await document.fonts.ready
     checks.push({font,loaded:faces.filter(f=>f.status==='loaded' && font.includes(f.family)).length,checked:document.fonts.check(font,sample)})
   }
   return checks
 })
 assert(fonts.every(f=>f.loaded===2 && f.checked))
 record('fonts',fonts)
 await scroll('#companion_response')
 await scroll('#device_comparison')
 await scroll('#wallpaper_setup')
 await scroll('#cost_and_download')
 await wait(900)
 const motion=await snapshot()
 record('reveals',motion.slice(3))
 for(const [key,n] of [['media',3],['rise',5],['slide',2]])assert.equal(motion.filter(i=>i.group===key&&i.running).length,n)
 assert.deepEqual(motion.filter(i=>i.group==='media').map(i=>i.delay),[0,80,160])
 assert(await p.evaluate(()=>[...document.querySelectorAll('[data-entrance],[data-reveal]')].every(el=>{
   const styles=getComputedStyle(el)
   return styles.opacity==='1' && styles.transform==='none' && !el.getAnimations().length
 })))
 const visible=()=>p.evaluate(()=>[...document.querySelectorAll('main>section,footer,[data-reveal],[data-entrance]')].every(e=>e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})))
 for(let i=0;i<2;i++){
   await scroll('footer');assert(await visible())
   await scroll('header');assert(await visible())
 }
 await p.setViewportSize({width:1280,height:750})
 await scroll('#wallpaper_setup')
 assert.equal((await snapshot()).length,motion.length)
 assert(await visible())
 const y=await p.evaluate(()=>scrollY)
 await p.reload()
 await wait(300)
 const reload=await p.evaluate(()=>({y:scrollY,animationCount:window.effects.length}))
 record('twoRoundTripsResizeReload',{y,reload})
 assert(Math.abs(y-reload.y)<5 && !reload.animationCount && await visible())
 await go('vi/?platform=windows')
 await scroll('#companion_response')
 await p.emulateMedia({reducedMotion:'reduce'})
 await wait(100)
 assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
 assert(await visible())
 await go('en/')
 await scroll('#wallpaper_setup')
 assert.equal((await snapshot()).length,0)
 assert(await visible())
 record('reducedMotion','cancelled in flight, no new effects on load or scroll')
 await p.emulateMedia({reducedMotion:'no-preference'})
 await p.setViewportSize({width:390,height:844})
 await go('vi/')
 await p.locator('.intro input[value=android]').focus()
 await p.keyboard.press('ArrowRight')
 await p.waitForFunction(()=>document.querySelectorAll('[data-picture=windows]').length===6)
 assert(await p.locator('.compare input[value=windows]').isChecked())
 await scroll('#device_comparison')
 await p.evaluate(()=>{
   const decode=HTMLImageElement.prototype.decode
   HTMLImageElement.prototype.decode=async function(){
     await decode.call(this)
     if(this.src.includes('android_'))await new Promise(resolve=>setTimeout(resolve,300))
   }
 })
 await p.locator('.compare input[value=windows]').focus()
 await p.keyboard.press('ArrowLeft')
 await p.keyboard.press('ArrowRight')
 await wait(450)
 assert(await p.evaluate(()=>document.activeElement.matches('.compare input[value=windows]') &&
   document.querySelectorAll('input[value=windows]:checked').length===2 &&
   [...document.querySelectorAll('[data-download]')].every(a=>a.href.includes('platform=windows')) &&
   [...document.querySelectorAll('img[data-windows]')].every(i=>i.getAttribute('src')===i.dataset.windows) &&
   !document.querySelector('.outgoing')))
 record('selection','Keyboard on both groups. Delayed Android decode cannot overwrite Windows.')
 await click('.docked [data-menu]')
 await click('[name=theme][value=dark]')
 await click('#sheet [data-language]')
 await p.waitForSelector('#sheet[open]')
 assert(await p.evaluate(()=>document.documentElement.classList.contains('dark')&&document.documentElement.lang==='en'&&document.activeElement.hasAttribute('data-language')))
 await p.keyboard.press('Escape')
 await wait(100)
 assert(await p.evaluate(()=>document.activeElement.hasAttribute('data-menu')))
 await click('.docked [data-download]')
 await p.waitForURL(/en\/download\/.*windows/)
 await p.goBack()
 assert(await p.locator('.intro input[value=windows]').isChecked())
 record('navigation','theme, dialog, language, Escape, dock, download, back')
 if(fs.existsSync('dist/vi/docs/reading/index.html')){
   await go('vi/docs/reading/')
   await scroll('#paragraph-2-0')
   await p.screenshot({path:out+'reading390.jpg'})
   await click('.docked [data-language]')
   await p.waitForURL(/en\/docs\/reading\/.+#paragraph-2-0/)
   record('reading',p.url())
 }
 await go('vi/docs/android/missing/')
 await p.waitForSelector('html[lang=vi] [data-android-error]')
 assert.match(await p.locator('h1').textContent(),/Android/)
 await go('vi/explore/#download')
 assert.match(await p.locator('#download').getAttribute('href'),/download\/\?platform=windows/)
 record('recovery','missing Android guide in Vietnamese and legacy Explore link')
 const feed='**/release-news.json'
 for(const [android,windows] of [['closed','closed'],['available','paused'],['available','available']]){
  await p.route(feed,r=>r.fulfill({json:{platforms:{android,windows},news:[]}}))
  await go('vi/download/')
  const terms={closed:'Chưa mở tải',available:'Đã mở tải',paused:'Tạm dừng tải'}
  await p.waitForFunction(v=>document.querySelector('[data-status=windows]').textContent===v,terms[windows])
  assert.equal(await p.locator('[data-status=android]').textContent(),terms[android])
  if(windows==='paused'){
    await go('vi/')
    await p.waitForFunction(()=>document.querySelector('#availability').textContent.includes('Tạm dừng'))
    assert.match(await p.locator('#availability').textContent(),/Android.*Windows/)
  }
  await p.unroute(feed)
 }
 await p.route(feed,r=>r.abort())
 await go('vi/download/')
 await p.waitForFunction(()=>document.querySelector('[data-news]').textContent.includes('Không tải'))
 await p.unroute(feed)
 record('releaseFixtures','closed, partial, paused, open, empty feed and failed feed')
 await go('vi/?platform=android')
 const hd=await p.locator('.contact_after .wallpaper').getAttribute('data-full-android')
 const hdURL=new URL(hd,base).href
 await p.evaluate(u=>{
   const original=window.fetch
   window.requestEvidence={known:[],unknown:[]}
   window.byteMode='known'
   window.fetch=async(...args)=>{
     const res=await original(...args)
     if(new URL(args[0],location.href).href!==u||!res.ok)return res
     const headers=new Headers(res.headers)
     if(window.byteMode==='unknown')headers.delete('content-length')
     else headers.set('content-length',String(await res.clone().blob().then(blob=>blob.size)))
     return new Response(res.body,{headers})
   }
   const panel=document.querySelector('.playback')
   new MutationObserver(()=>{
     const entry=[panel.querySelector('[data-message]').textContent,panel.querySelector('output').value]
     const list=window.requestEvidence[window.byteMode]
     if(!list.length||String(list.at(-1))!==String(entry))list.push(entry)
   }).observe(panel,{subtree:true,childList:true,characterData:true})
 },hdURL)
 const play='[data-play]'
 await scroll('#companion_response')
 await p.locator(play).hover()
 await p.locator(play).focus()
 assert.equal(await p.evaluate(u=>performance.getEntriesByName(u).length,hdURL),0)
 await p.route(hdURL,async r=>{await wait(600);await r.fallback()})
 await click(play)
 await click(play)
 await wait(650)
 assert.equal(await p.locator('[data-message]').textContent(),'')
 await click(play)
 await p.locator('.intro input[value=windows]').evaluate(e=>e.click())
 await wait(650)
 assert.equal(await p.locator('.reaction').count(),0)
 await p.locator('.intro input[value=android]').evaluate(e=>e.click())
 await p.unroute(hdURL)
 for(const [failure,reason] of [[r=>r.abort(),'gián đoạn'],[r=>r.fulfill({body:'bad image'}),'không phát']]){
  await p.route(hdURL,failure)
  await click(play)
  await p.waitForFunction(s=>document.querySelector('[data-message]').textContent.includes(s),reason)
  assert.equal(await p.locator(play).textContent(),'Thử tải lại')
  await p.unroute(hdURL)
 }
 await click(play)
 await p.waitForSelector('[data-reset]')
 await click(play)
 await p.waitForSelector('.reaction:visible')
 await click(play)
 await click('[data-reset]')
 assert.equal(await p.locator('.reaction').count(),0)
 await p.evaluate(()=>window.byteMode='unknown')
 await click(play)
 await p.waitForSelector('[data-reset]')
 const evidence=await p.evaluate(()=>window.requestEvidence)
 assert(evidence.known.some(row=>row[1]==='100%'))
 assert(evidence.unknown.every(row=>!row[1]))
 assert(evidence.unknown.some(row=>row[0].includes('chuẩn bị')))
 record('byteProgress',{measured:evidence.known.filter(row=>row[1]).at(-1),stages:evidence.unknown})
 await click(play)
 await p.emulateMedia({reducedMotion:'reduce'})
 await wait(100)
 assert.equal(await p.locator('.reaction').count(),0)
 assert(await p.locator(play).isVisible())
 assert(await visible())
 record('playback','no preload, abort, switch, network error, decode error, retry, decoded, play, stop, reset')
 const plain=await b.newPage({javaScriptEnabled:false})
 await local(plain)
 await plain.goto(base)
 assert.equal(await plain.locator('main a').count(),4)
 await plain.goto(base+'en/download/')
 assert.equal(await plain.locator('[data-status]').count(),2)
 assert.equal(await plain.locator('noscript a[href*="platform="]').count(),2)
 const blocked=await b.newPage({locale:'vi-VN'})
 await local(blocked)
 await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}}))
 await blocked.goto(base)
 await blocked.waitForURL('**/vi/')
 await blocked.locator('header [data-language]').click()
 await blocked.waitForURL('**/en/**')
 record('fallback','no JS routes and localized links with storage denied')
 assert.deepEqual(errors,[])
 fs.writeFileSync(out+(report.reading?'behavior.json':'behavior-default.json'),JSON.stringify(report,null,2))
}
;(async()=>{const b=await chromium.launch();try{await test(b)}finally{await b.close()}})()
