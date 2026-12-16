const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const out='../.planning/sketches/phase-01/review/';
fs.mkdirSync(out,{recursive:true});
async function local(page,dir='dist'){
 await page.route('**/*',async r=>{
 const url=new URL(r.request().url());if(url.hostname!=='vixie.test')return r.abort();
 let p=path.join(dir,decodeURIComponent(url.pathname));
 if(fs.existsSync(p)&&fs.statSync(p).isDirectory())p=path.join(p,'index.html');
 if(!fs.existsSync(p)&&fs.existsSync(p+'.html'))p+='.html';
 if(!fs.existsSync(p))return r.fulfill({status:404,path:path.join(dir,'404.html')});
 return r.fulfill({path:p})
 })
}
module.exports={chromium,local,out};
if(require.main===module)(async()=>{
const b=await chromium.launch();
try{await Promise.all([1440,390].map(async width=>{
const page=await b.newPage({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
await local(page,'test-results/phase-baseline');
for (const key of ['home','docs','explore','demo','coming-soon','404']){
await page.goto('http://vixie.test/vi/'+(key==='home'?'':key+'/'));await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(1250);
await page.screenshot({path:out+'old-'+key+width+'.jpg',quality:78,fullPage:true});
console.log(key,width,await page.title())
}}))}finally{await b.close()}
})()
