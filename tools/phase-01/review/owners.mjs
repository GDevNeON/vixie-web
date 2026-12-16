// Private phase-01 visual owner QA. Run from the project on Node 24.
import {chromium} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {startStudy} from '../tutorial/check.mjs';
import {auditVisualOwners, unseenVisualOwners} from '../../../e2e/fixtures/phase-audit.ts';
import {phaseOwners} from '../../../e2e/fixtures/phase-owners.ts';
if (process.env.VIXIE_REVIEW !== '1' || process.env.VIXIE_PUBLIC === '1' ||
    process.env.VERCEL === '1' || Object.hasOwn(process.env,'VERCEL_URL')) {
  throw Error('Private visual owner audit requires local review mode');
}
const root=fileURLToPath(new URL('../../../',import.meta.url));
const entries=phaseOwners;
assert.equal(new Set(entries.map(x=>x.id)).size,entries.length);
const board=spawn(process.execPath,['tools/phase-01/review/check.mjs','--serve'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
const boardExit=once(board,'exit');
let stderr='';board.stderr.setEncoding('utf8');board.stderr.on('data',s=>stderr+=s);
function listen(){return new Promise((done,err)=>{
  let text='';
  const timeout=setTimeout(()=>err(Error('Board did not start: '+stderr)),12000);
  board.stdout.setEncoding('utf8').on('data',s=>{
    text+=s;
    const url=text.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if(url){clearTimeout(timeout);done(url)}
  });
  boardExit.then(([code])=>{clearTimeout(timeout);err(Error('Board exited '+code+': '+stderr))},error=>{clearTimeout(timeout);err(error);});
});}
let study,browser;
const reports=[], failures=[], foreign=[];
const output=join(root,'test-results','phase-01','private-visual-owners');
async function record(target,route,state){
  const report=await target.evaluate(auditVisualOwners,{entries,route,state});
  assert.ok(report.nodes.length,'Empty '+route+'/'+state);
  reports.push(report);
  console.log(route,state,'targets='+report.nodes.length,'issues='+report.issues.length,
    report.issues.length?report.issues.slice(0,2).join('; '):'');
}
const local=async(name,callback)=>{try{await callback()}catch(error){
  failures.push({name,message:String(error)});console.error(name,error.message);}};
const press=(p,s,k='Enter')=>p.locator(s).press(k);
const homeFrame=async(p,key)=>{
  const node=await p.locator('article[data-key="'+key+'"] iframe').elementHandle();
  const frame=await node.contentFrame();assert.ok(frame);
  return frame;
};
try{
  const boardOrigin=await listen();
  study=await startStudy();browser=await chromium.launch();
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await context.route('**/*',r=>{
    const url=new URL(r.request().url());
    if([boardOrigin,study.origin].includes(url.origin)||url.protocol==='data:')return r.continue();
    foreign.push(url.origin);return r.abort();
  });
  const p=await context.newPage();
  p.setDefaultTimeout(6000);p.setDefaultNavigationTimeout(15000);
  const go=(url)=>p.goto(url,{waitUntil:"domcontentloaded"});
  await go(boardOrigin);await p.locator('#controls').waitFor();
  await p.locator('#controls [name=group]').selectOption('G02');
  await p.locator('#controls [name=study]').selectOption('A-wide');
  await p.locator('#controls [name=width]').selectOption('390');
  await p.locator('#controls [name=guides]').check();
  await record(p,'board','outer-G02-controls');
  const frame=await homeFrame(p,'G02-A-wide-390');
  await frame.locator('.opening .bounds:not([hidden])').waitFor({state:'attached'});
  await frame.locator('.opening img.wallpaper').waitFor();
  await record(frame,'board','embedded-A-wide-390-guides');
  await press(frame,'.mast details summary');
  await record(frame,'board','embedded-A-wide-390-open');
  await p.locator('#controls [name=missing]').check();
  await frame.locator('.art.failed').waitFor();
  await record(frame,'board','embedded-A-wide-390-missing');
  await go(boardOrigin+'/?cell=B-wide&width=1440');
  await p.locator('#wallpaper_intro').waitFor();
  await record(p,'board','standalone-B-wide-default');
  await press(p,'label:has(input[name=device][value=windows]) input','ArrowLeft');
  await p.locator('html[data-os=android]').waitFor();
  await record(p,'board','standalone-B-wide-android');
  const response=p.locator('.closing-download');
  await response.press('Enter');await p.locator('.status-page').waitFor();
  await record(p,'board','selected-status-route');
  await press(p,'.status-page summary');
  await record(p,'board','selected-status-expanded');
  for(const [name,path,selector] of [
    ['archival-home-sketch','/?cell=sketch&width=390','body > img'],
    ['archival-home-history','/?cell=history&width=1440','main.history'],
    ['archival-group-sketch','/?group=G01&kind=sketch&width=390','.fixture-reference'],
    ['archival-group-history','/?group=G03&kind=history&width=1440','main.fixture[data-kind=history]'],
  ]){
    await go(boardOrigin+path);await p.locator(selector).waitFor();
    await record(p,'board',name);
  }
  for(const width of [390,1440])for(const group of ['G01','G03','G04','G05','G06','G07','G08','G09','G10']){
    await local(group+'-'+width,async()=>{
      await p.setViewportSize({width,height:width===390?844:900});
      await go(boardOrigin+'/?group='+group+'&kind=proposal&width='+width);
      const pick=p.locator('[data-test=fixture]');
      await pick.waitFor();
      const state=label=>record(p,'board',group+'-'+width+'-'+label);
      for(const mode of ['minimum','normal','long','failed']){
        await pick.selectOption(mode);await state(mode);
      }
      await pick.selectOption('normal');
      switch(group){
        case 'G01':
          if(width===390){await press(p,'.mobile-toc > summary');await state('contents');}
          await press(p,'[data-test=primary]');await p.locator('dialog[open]').waitFor();
          await p.locator('[data-test=navigation-os]').selectOption('windows');
          await state('sheet');
          break;
        case 'G03':
          for(const value of ['failed','missing','guideMissing']){
            const reason=p.locator('[data-test=reason]');
            if(await reason.locator('option[value="'+value+'"]').count()){
              await reason.selectOption(value);await state('reason-'+value);
            }
          }
          break;
        case 'G04':await p.locator('[data-test=primary]').selectOption('windows');await state('windows');break;
        case 'G05':
          for(const detail of await p.locator('.fixture-sheet summary').all())await detail.press('Enter');
          await state('disclosures');await press(p,'[data-test=pause]');await state('paused');break;
        case 'G06':await p.locator('[data-test=primary]').selectOption('android');await state('android-feed');break;
        case 'G07':{
          const search=p.locator('[data-test=primary]');
          const text=await p.locator('details [data-step]').last().textContent();
          await search.fill(text);await state('results');await search.fill('???');await state('unmatched');break;
        }
        case 'G08':for(const summary of await p.locator('.fixture-layout summary').all())await summary.press('Enter');await state('worked-example');break;
        case 'G09':await press(p,'a[href="#fixture-terms"]');await press(p,'[data-test=primary]');await state('declined');break;
        case 'G10':
          await press(p,'[data-test=primary]');await state('failure');
          await press(p,'[data-test=zoom]','ArrowRight');await p.locator('[data-test=caption]').fill('Study note');
          await press(p,'[data-test=caption]');await state('local-frame-note');break;
      }
    });
  }
  await local('absent-fixture-art',async()=>{
    const fixture=boardOrigin+'/fixture.mjs';
    const withoutStills=async route=>{
      const original=await route.fetch({maxRedirects:0});
      assert.equal(original.status(),200);
      const label='export const {revision,available,en,vi} = ';
      const text=await original.text();assert.ok(text.startsWith(label)&&text.endsWith(';'));
      const data=JSON.parse(text.slice(label.length,-1));
      for(const os of ['android','windows'])for(const kind of ['contact_before','contact_after','quiet_workspace']){
        const key=os+'-'+kind;assert.equal(data.available[key],true);data.available[key]=false;
      }
      await route.fulfill({response:original,body:label+JSON.stringify(data)+';'});
    };
    await p.route(fixture,withoutStills);
    try{
      for(const [group,selector] of [
        ['G03','.recovery-still > p'],['G04','.still-surface > p'],
        ['G06','.explore-visual > p'],['G10','.fixture-stage .still-surface > p'],
      ]){
        await go(boardOrigin+'/?group='+group+'&kind=proposal&width=390');
        const target=p.locator(selector).first();await target.waitFor();
        assert.ok((await target.textContent()).trim(),'Missing art label '+group);
        await record(p,'board',group+'-fixture-withheld-stills');
      }
    }finally{await p.unroute(fixture,withoutStills);}
  });
  for(const [width,scheme,lang] of [[390,'light','vi'],[1440,'dark','en']]){
    await local('tutorial-app-'+width,async()=>{
      await p.setViewportSize({width,height:width===390?844:900});
      await p.emulateMedia({colorScheme:scheme});
      await go(study.origin+'/?lang='+lang+'&from=android');
      const state=async(id)=>{await p.locator('#app[data-screen='+id+']').waitFor();await record(p,'tutorial','tracer-'+width+'-'+id)};
      await state('library');
      await p.locator('.signal-night .favorite').click();
      await record(p,'tutorial','tracer-'+width+'-favorite-advisory');
      await press(p,'[data-target="select-wallpaper"]');await state('detail');
      await press(p,'[data-target="open-apply"]');await state('apply');
      await go(study.origin+'/?lang='+lang+'&from=android#character');
      await p.locator('#app[data-screen=library][data-branch=character]').waitFor();
      await record(p,'tutorial','tracer-'+width+'-character-library');
      await press(p,'[data-target="select-character"]');await state('companion');
    });
  }
  for(const [os,lang,width,theme] of [['android','vi',390,'light'],['windows','en',1440,'dark']]){
    await local('player-'+os,async()=>{
      await p.setViewportSize({width,height:width===390?844:900});
      await p.emulateMedia({colorScheme:theme,reducedMotion:'no-preference'});
      await go(study.origin+'/?player&platform='+os+'&lang='+lang);
      await p.waitForFunction(async()=>await window.tutorial?.ready);
      const state=label=>record(p,'tutorial','player-'+os+'-'+label);
      for(const frame of [0,75,203,210,407,414,464]){
        await p.evaluate(f=>window.tutorial.seek(f),frame);await state('f'+frame);
      }
      await press(p,'#pilot-inspect');await state('inspection');
      await press(p,'#pilot-inspect','Escape');
      await p.emulateMedia({reducedMotion:'reduce'});await state('reduced');
    });
  }
  await local('player-static-fallback',async()=>{
    await p.route(study.origin+'/gsap.js',r=>r.abort());
    await go(study.origin+'/?player&platform=android&lang=vi');
    await p.locator('#pilot-cards > li > strong').first().waitFor();
    await record(p,'tutorial','runtime-unavailable');
  });
  await local('tutorial-native-static',async()=>{
    const plain=await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block',
      viewport:{width:390,height:844}});
    try{
      await plain.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin===study.origin||url.protocol==='data:')return route.continue();
        foreign.push(url.origin);return route.abort();
      });
      const view=await plain.newPage();
      const staticApp=view.locator('#tutorial-static');
      for(const os of ['android','windows'])for(const lang of ['en','vi']){
        await view.emulateMedia({colorScheme:lang==='en'?'light':'dark'});
        for(const [kind,url] of [
          ['player','/?player&platform='+os+'&lang='+lang],
          ['tracer','/?lang='+lang+'&from='+os],
          ['character','/?lang='+lang+'&from='+os+'#character'],
        ]){
          // Each profile is a cold native document, including the fragment
          // branch. Its ordinary same-page link is covered by checkNoScript.
          await view.goto('about:blank');
          const response=await view.goto(study.origin+url,{waitUntil:'domcontentloaded'});
          assert.equal(response?.status(),200);
          await staticApp.waitFor();
          assert.equal(await staticApp.getAttribute('lang'),lang);
          assert.equal(await view.locator('main:visible').count(),1);
          assert.equal(await staticApp.locator('button,input,select,textarea').count(),0);
          const storyboard=staticApp.locator('#static-storyboard');
          const character=staticApp.locator('#character');
          if(kind==='character'){
            assert.equal(await view.locator('#character:target').count(),1);
            assert.ok(await character.isVisible());
            assert.ok(await storyboard.isHidden());
          }else{
            assert.ok(await storyboard.isVisible());
            assert.equal(await storyboard.locator('.static-scenes > li:visible').count(),5);
            assert.ok(await character.isHidden());
          }
          await record(view,'tutorial','no-js-'+os+'-'+lang+'-'+kind);
        }
      }
    }finally{await plain.close();}
  });
} catch(error){failures.push({name:'early',message:String(error)});}
finally{
  const clean=await Promise.allSettled([browser?.close(),study?.close(),(async()=>{if(board.exitCode===null){board.kill();await boardExit;}})()]);
  const ids=entries.filter(e=>e.routes.includes('board')||e.routes.includes('tutorial'));
  const missing=unseenVisualOwners(ids,reports);let distinct=[...new Set(reports.flatMap(x=>x.issues))];
  const summary={checkpoints:reports.length,rendered:reports.reduce((sum,x)=>sum+x.nodes.length,0),distinct,
    missing,failures,foreign,cleanup:clean.map(x=>x.status)};
  await fs.mkdir(output,{recursive:true});
  const folder=await fs.mkdtemp(join(output,'audit-'));
  const manifestSha256=createHash('sha256').update(JSON.stringify(entries)).digest('hex');
  await fs.writeFile(join(folder,'report.json'),JSON.stringify({manifestSha256,summary,reports},null,2),{flag:'wx'});
  console.log('Private audit: '+folder);
  console.log(JSON.stringify({...summary,distinct:distinct.slice(0,36),missing:missing.slice(0,36),issuesCount:distinct.length,missingCount:missing.length},null,2));
  if(distinct.length||missing.length||failures.length||foreign.length||clean.some(x=>x.status!=='fulfilled'))process.exitCode=1;
}
