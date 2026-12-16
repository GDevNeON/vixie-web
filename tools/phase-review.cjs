// Run from vixie-web after building. Render locally from dist without opening a server.
const {chromium,local,out}=require('./phase-capture.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const sharp=require('sharp')
const refs=process.env.TASTE_REFERENCES||'D:/ProgramFiles/TasteCode/Taste Code/resources/app.asar.unpacked/node_modules/@harness/design-agent/references/library/images/'
const sections=['wallpaper_intro','companion_response','device_comparison','wallpaper_setup','cost_and_download','site_footer']
const names=['ritovex-01-hero','ritovex-10-articles','ritovex-04-services','ritovex-06-process','obvia-12-contact','ritovex-11-footer']
const url='http://vixie.test/'
const errors=[]
async function visit(p,path){
 await p.goto(url+path)
 await p.evaluate(async()=>{
   await document.fonts.ready
   await Promise.all([...document.querySelectorAll('img.wallpaper')].map(i=>{i.loading='eager';return i.decode()}))
 })
}
async function audit(p,key){
 const issues=await p.evaluate(()=>{
   const issues=[]
   if(document.documentElement.scrollWidth>innerWidth+1)issues.push('scrollWidth '+document.documentElement.scrollWidth)
   for(const el of document.querySelectorAll('a,button,summary,label,h1,h2,h3,p,.choice-name')){
     const r=el.getBoundingClientRect()
     if(!r.width||el.matches('.skip:not(:focus)'))continue
     if(r.left< -1||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+2||
       (el.matches('a,button,summary,label')&&(r.width<47.9||r.height<47.9)))
       issues.push([el.outerHTML.slice(0,75),r.width,r.height,el.scrollWidth])
   }
   return issues
 })
 if(issues.length)errors.push([key,issues])
}
async function shot(p,id,width){
 const dest=out+id+width+'.jpg'
 await p.screenshot({path:dest,quality:86,fullPage:true})
}
async function compare(p,width){
 const desktop=width>760
 await p.evaluate(()=>localStorage.removeItem('vixie.platform'))
 await visit(p,'vi/')
 await shot(p,'new-home',width)
 for(const [i,id] of sections.entries()){
   const box=await p.locator('#'+id).boundingBox()
   const layer=await p.screenshot({fullPage:true,clip:{x:0,y:i?box.y:0,width,height:i?box.height:box.height+box.y},})
   const base=refs+names[i]+'-'+(desktop?'desktop':'mobile')+'.webp'
   if(!fs.existsSync(base))continue
   const [a,b]=await Promise.all([base,layer].map(src=>sharp(src).resize(width).png().toBuffer({resolveWithObject:true})))
   const pair=await sharp({create:{width:width*2+8,height:Math.max(a.info.height,b.info.height),channels:3,background:'#dedede'}})
    .composite([{input:a.data,top:0,left:0},{input:b.data,top:0,left:width+8}]).jpeg({quality:83}).toBuffer()
   fs.writeFileSync(out+'pair-'+id+width+'.jpg',pair)
   await sharp(pair).resize(desktop?800:410).jpeg().toFile('test-results/pair-'+i+'-'+width+'.jpg')
 }
 await variants(p,width)
 for(const key of ['docs','demo','explore','download','404','coming-soon']){
  await visit(p,'vi/'+key+'/')
  await audit(p,key+width)
  await shot(p,'new-'+key,width)
 }
 await visit(p,'vi/download/?platform=android')
 await shot(p,'new-android',width)
 await visit(p,'vi/')
 await p.locator('header [data-menu]').click()
 await audit(p,'menu'+width)
 await p.screenshot({path:out+'menu'+width+'.jpg'})
}
async function variants(p,width){
 for(const mode of ['paper','wide']){
  for(const crop of ['whole','detail']){
   await visit(p,'vi/')
   if(mode==='wide')await p.addStyleTag({content:`
    .hero .art::before,.hero .art::after{display:none}
    .hero .cmyk{bottom:0}
    @media(min-width:1024px){
      .hero{position:relative;isolation:isolate;min-height:calc(100svh - var(--space-7) * 2)}
      .hero-copy{position:relative;z-index:2;max-width:29vw;background:var(--color-canvas);padding:var(--space-5);margin-left:calc(-1 * var(--space-gutter))}
      .hero h1{text-wrap:balance}
      .hero [data-entrance=art]{position:absolute;inset:0 calc(50% - 50vw);width:100vw;grid-column:auto;justify-self:stretch}
      .hero .opening,.hero .art{height:100%;aspect-ratio:auto}
      .hero .wallpaper{object-position:center}
      .hero .art .launcher{left:32%;top:4%;flex-direction:row;gap:1%}
      .hero .art .launcher span{width:4%}
      .hero figcaption{top:0;background:var(--color-canvas);padding:var(--space-2)}
    }
    @media(max-width:760px){.hero .art{margin-inline:calc(-1 * var(--space-gutter))}}
   `})
   await p.evaluate(crop=>{
    const img=document.querySelector('.hero .wallpaper')
    if(crop==='detail'){
      img.src=document.querySelector('.contact_after .wallpaper').src
      const pointer=document.querySelector('.contact_after .pointer').cloneNode(true)
      img.parentNode.append(pointer)
      const wide=img.clientWidth===innerWidth && innerWidth>760
      img.style.objectPosition=innerWidth<=760?'46% center':'68% center'
      pointer.style.cssText=wide?'left:30%;top:63%;width:4%':'left:16.5%;top:60%'
    }
    return img.decode()
   },crop)
   await p.screenshot({path:out+mode+'-'+crop+width+'.jpg',quality:88})
  }
 }
}
async function check(b){
 const p=await b.newPage({reducedMotion:'reduce'})
 await local(p)
 if(process.argv.includes('--wide')){
   await p.setViewportSize({width:1440,height:900})
   return variants(p,1440)
 }
 p.on('pageerror',err=>errors.push(err.message))
 for(const width of [320,360,390,430,768,820,1024,1280,1440,1920]){
   await p.setViewportSize({width,height:width<=430?844:900})
   if([390,1440].includes(width))await compare(p,width)
   if(p.url()!=='about:blank')await p.evaluate(()=>localStorage.removeItem('vixie.platform'))
   for(const lang of ['vi','en']){
    await visit(p,lang+'/')
    for(const os of ['android','windows']){
      await p.locator('.intro input[value='+os+']').evaluate(el=>el.click())
      await p.evaluate(()=>document.fonts.ready)
      await audit(p,[width,lang,os])
    }
    if(lang==='vi'){
      await p.locator('h1').evaluate(el=>el.innerText='Đưa nhân vật về màn hình của bạn')
      await audit(p,'B10 '+width)
    }
    if([390,820,1440].includes(width)){
      await p.emulateMedia({colorScheme:'dark'})
      await visit(p,lang+'/')
      await shot(p,'dark-'+lang,width)
      await p.emulateMedia({colorScheme:'light'})
    }
   }
   console.log(width,'done',errors.length,'issues')
 }
 await p.setViewportSize({width:720,height:450})
 await visit(p,'vi/')
 await audit(p,'200% reflow')
 await shot(p,'reflow',720)
 const faces=await p.evaluate(async()=>{
   const list=[]
   for(const face of ['400 16px "IBM Plex Sans"','600 64px "IBM Plex Sans"','400 13px "IBM Plex Mono"']){
    const sample='VixieAI Đặt hình nền, tiếng Việt'
    const fonts=await document.fonts.load(face,sample)
    await document.fonts.ready
    list.push([face,document.fonts.check(face,sample),fonts.map(f=>[f.family,f.weight,f.status])])
   }
   return list
 })
 console.log(JSON.stringify(faces))
 assert(faces.every(([,check,fonts])=>check&&fonts.length>=2&&fonts.every(f=>f[2]==='loaded')))
 console.log(JSON.stringify(errors).slice(0,2500))
 fs.writeFileSync(out+'geometry.json',JSON.stringify({faces,errors},null,2))
 assert.equal(errors.length,0)
}
;(async()=>{const b=await chromium.launch();try{await check(b)}finally{await b.close()}})()
