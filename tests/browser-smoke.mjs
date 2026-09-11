import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

// Every request is intercepted; these flows never contact the live Firebase database.
const people={a:{name:'가람'},b:{name:'나래'},c:{name:'다온'}};
const config={name:'가을 공연',startDate:'2026-09-07',endDate:'2026-09-13',startHour:9,endHour:33,slotMinutes:30,
  people,songs:{song:{name:'한 페이지가 될 수 있게',gid:'g'}},groups:{g:{name:'공연팀',members:{a:true,b:true,c:true}}},matrix:{song:{a:true,b:true}}};
const project={config,avail:{},schedule:{song:{'2026-09-11|18:00':true,'2026-09-11|18:30':true}},done:{b:true}};
const database={projects:{BAND:project,OTHER:{...project,config:{...config,name:'다른 공연'},schedule:{}}},roomBoard:{},whiteboard:{posts:{},images:{},comments:{}}};
const initialization=`
[WhiteboardCore,WhiteboardUI]=await Promise.all([import('./whiteboard-core.js'),import('./whiteboard-ui.js')]);
state.whiteboard.loading=false;
const mockDB=${JSON.stringify(database)};
window.mockControl={fail:false,writes:0};
const mockClone=v=>v==null?v:JSON.parse(JSON.stringify(v));
const mockGet=p=>p.split('/').filter(Boolean).reduce((v,k)=>v?.[k],mockDB);
const mockSubscriptions=new Set();
const mockSnapshot=query=>{let value=mockGet(typeof query==='string'?query:query.path);if(query.limit&&value)value=Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).slice(-query.limit));return {val:()=>mockClone(value??null)};};
function mockSet(p,v){const keys=p.split('/').filter(Boolean),last=keys.pop();let o=mockDB;for(const k of keys)o=o[k]||(o[k]={});if(v===null)delete o[last];else o[last]=mockClone(v);}
window.mockEmit=()=>{
  state.allSched=mockClone(mockDB.projects);state.roomBoardData=mockClone(mockDB.roomBoard);
  state.whiteboard.data=mockClone(mockDB.whiteboard.posts);
  if(state.pid&&mockDB.projects[state.pid]){const d=mockClone(mockDB.projects[state.pid]);Object.assign(state,{config:d.config,avail:d.avail||{},schedule:d.schedule||{},done:d.done||{},ignored:d.ignored||{}});}
  for(const sub of mockSubscriptions)sub.onData(mockSnapshot(sub.query));
  referenceInvalidate();render();
};
FB={ref:(_,p='')=>p,push:()=>({key:'note_'+Math.random().toString(36).slice(2)}),get:async p=>({val:()=>mockClone(mockGet(p)??null)}),
  query:(path,limit)=>({path,limit}),limitToLast:limit=>limit,onValue:(query,onData)=>{const sub={query,onData};mockSubscriptions.add(sub);queueMicrotask(()=>{if(mockSubscriptions.has(sub))onData(mockSnapshot(query));});return ()=>mockSubscriptions.delete(sub);},
  update:async(p,patch)=>{if(mockControl.fail)throw Error('mock failure');for(const [k,v]of Object.entries(patch))mockSet(p?p+'/'+k:k,v);mockControl.writes++;mockEmit();},
  set:async(p,v)=>{if(mockControl.fail)throw Error('mock failure');mockSet(p,v);mockControl.writes++;mockEmit();},
  remove:async p=>{mockSet(p,null);mockControl.writes++;mockEmit();},
  runTransaction:async(p,fn)=>{if(mockControl.fail)throw Error('mock failure');const next=fn(mockClone(mockGet(p)??null));if(next===undefined)return {committed:false,snapshot:{val:()=>mockClone(mockGet(p))}};mockSet(p,next);mockControl.writes++;mockEmit();return {committed:true,snapshot:{val:()=>mockClone(mockGet(p))}};}
};
Object.assign(state,{screen:'landing',aggMonth:'2026-09',aggDay:'2026-09-11',aggWeek:'2026-09-07',aggView:'',index:{BAND:{name:'가을 공연'},OTHER:{name:'다른 공연'}},allSched:mockClone(mockDB.projects),roomBoardData:{},me:'a'});
window.auditState=state;window.auditDB=mockDB;
window.auditShow=view=>{
  document.activeElement?.blur();state.aggEdit=null;state.dayBoard=null;state.showHelp=false;state.previewMember=null;
  state.activeWeek=0;
  if(['agenda','month','week','day'].includes(view)){state.screen='landing';state.pid=null;state.aggView=view;}
  else{state.screen='project';state.pid='BAND';state.tab=view==='assign'?'results':view;state.resultsMode=view==='assign'?'assign':'final';const d=mockClone(mockDB.projects.BAND);Object.assign(state,{config:d.config,avail:d.avail||{},schedule:d.schedule||{},done:d.done||{},ignored:{}});}
  doRender();window.scrollTo(0,0);
};
bindEvents();render();`;
const source=await readFile(new URL('../index.html',import.meta.url),'utf8');
assert.match(source,/start\(\);\s*<\/script>/);
const html=source.replace(/start\(\);\s*<\/script>/,initialization+'\n</script>');
const require=createRequire(import.meta.url);
const canvasScript=await readFile(require.resolve('html2canvas/dist/html2canvas.min.js'),'utf8');
const assets=new Map(await Promise.all(['whiteboard-core.js','whiteboard-ui.js','whiteboard.css'].map(async name=>[name,await readFile(new URL('../'+name,import.meta.url),'utf8')])));
const artifacts=new URL('../test-results/browser/',import.meta.url);await mkdir(artifacts,{recursive:true});
const executablePath=process.env.BROWSER_EXECUTABLE_PATH||(existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined);
const browser=await chromium.launch({headless:true,executablePath});
const report=[];
try{
  for(const width of [390,320,1440]){
    const page=await browser.newPage({viewport:{width,height:width<600?844:1000},isMobile:width<600,hasTouch:width<600,timezoneId:'Asia/Seoul'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    await page.route('**/*',route=>{
      const url=route.request().url(),name=new URL(url).pathname.split('/').at(-1);
      if(route.request().isNavigationRequest())return route.fulfill({contentType:'text/html',body:html});
      if(assets.has(name))return route.fulfill({contentType:name.endsWith('.css')?'text/css':'application/javascript',body:assets.get(name)});
      return url.includes('/html2canvas@1.4.1/')?route.fulfill({contentType:'application/javascript',body:canvasScript}):route.abort();
    });
    try{
      await page.goto('http://talmood.test/');
      assert.equal(await page.evaluate(()=>auditState.aggView),width<600?'agenda':'week');
      assert.equal(await page.locator('#screen-content > :first-child').getAttribute('class'),'card calendar-card');
      await page.screenshot({path:new URL(`${width}-home.png`,artifacts).pathname,animations:'disabled'});
      await page.locator('.wb-open').click();
      await page.locator('#wbName').fill('하빈');
      await page.locator('#wbText').fill('오늘도 합주 잘하고 갑니다 :)');
      await page.evaluate(()=>{window.originalWhiteboardInput=document.querySelector('#wbText');mockEmit();});
      assert.equal(await page.evaluate(()=>originalWhiteboardInput===document.querySelector('#wbText')),true);
      assert.equal(await page.locator('#wbText').inputValue(),'오늘도 합주 잘하고 갑니다 :)');
      await page.evaluate(()=>mockControl.fail=true);
      await page.locator('[data-act="wbsave"]').click();
      await page.waitForFunction(()=>!!auditState.whiteboard.composer?.error&&!auditState.whiteboard.composer.saving);
      assert.equal(await page.locator('#wbText').inputValue(),'오늘도 합주 잘하고 갑니다 :)');
      assert.equal(await page.locator('.wb-post').count(),0);
      await page.evaluate(()=>mockControl.fail=false);
      await page.locator('[data-act="wbsave"]').click();
      await page.waitForFunction(()=>auditState.whiteboard.composer===null);
      assert.equal(await page.locator('.wb-post').count(),1);
      await page.locator('[data-act="wbcomments"]').click();
      await page.locator('#wbCommentName').fill('댓글러');
      await page.locator('#wbCommentText').fill('다음 합주도 기대돼요');
      await page.evaluate(()=>{window.originalCommentInput=document.querySelector('#wbCommentText');mockEmit();});
      assert.equal(await page.evaluate(()=>originalCommentInput===document.querySelector('#wbCommentText')),true);
      assert.equal(await page.locator('#wbCommentText').inputValue(),'다음 합주도 기대돼요');
      await page.keyboard.press('Escape');
      await page.locator('[data-act="wbcomments"]').click();
      assert.equal(await page.locator('#wbCommentText').inputValue(),'다음 합주도 기대돼요');
      await page.evaluate(()=>mockControl.fail=true);
      await page.locator('[data-act="wbcommentsave"]').click();
      await page.waitForFunction(()=>!!auditState.whiteboard.thread?.draft.error&&!auditState.whiteboard.thread.saving);
      assert.equal(await page.locator('#wbCommentText').inputValue(),'다음 합주도 기대돼요');
      assert.equal(await page.locator('.wb-comment').count(),0);
      await page.evaluate(()=>mockControl.fail=false);
      await page.locator('[data-act="wbcommentsave"]').click();
      await page.waitForFunction(()=>auditState.whiteboard.thread?.draft.text===''&&!auditState.whiteboard.thread.saving);
      assert.equal(await page.locator('.wb-comment').count(),1);
      await page.locator('#wbCommentText').fill('작성 중인 다음 댓글');
      await page.evaluate(()=>{
        const id=auditState.whiteboard.thread.id;
        auditDB.whiteboard.comments[id].remote={name:'다른 사람',text:'저도요!',createdAt:Date.now()+1000};
        window.originalCommentInput=document.querySelector('#wbCommentText');mockEmit();
      });
      assert.equal(await page.locator('.wb-comment').count(),2);
      assert.equal(await page.evaluate(()=>originalCommentInput===document.querySelector('#wbCommentText')),true);
      assert.equal(await page.locator('#wbCommentText').inputValue(),'작성 중인 다음 댓글');
      for(let i=0;i<5;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('.modal')),true);}
      await page.screenshot({path:new URL(`${width}-comments.png`,artifacts).pathname,animations:'disabled'});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'comments fit screen');
      await page.evaluate(()=>mockControl.fail=true);
      await page.locator('[data-act="wbcommentdelete"]').first().click();
      await page.waitForFunction(()=>!auditState.whiteboard.thread.deleting);
      assert.equal(await page.locator('.wb-comment').count(),2);
      await page.evaluate(()=>mockControl.fail=false);
      await page.locator('[data-act="wbcommentdelete"]').first().click();
      await page.waitForFunction(()=>!auditState.whiteboard.thread.deleting);
      assert.equal(await page.locator('.wb-comment').count(),1);
      await page.keyboard.press('Escape');
      await page.locator('.wb-open').click();
      const imageData=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=800;canvas.height=600;
        const ctx=canvas.getContext('2d'),gradient=ctx.createLinearGradient(0,0,800,600);
        gradient.addColorStop(0,'#f7c677');gradient.addColorStop(1,'#ad728b');ctx.fillStyle=gradient;ctx.fillRect(0,0,800,600);
        ctx.fillStyle='#fff4d7';ctx.font='bold 64px sans-serif';ctx.fillText('TALMOOD',80,295);ctx.font='24px sans-serif';ctx.fillText('browser test photo',84,345);
        return canvas.toDataURL('image/png').split(',')[1];
      });
      await page.locator('#wbFile').setInputFiles({name:'band-test.png',mimeType:'image/png',buffer:Buffer.from(imageData,'base64')});
      await page.waitForFunction(()=>!!auditState.whiteboard.composer?.image&&!auditState.whiteboard.composer.processing);
      await page.locator('#wbText').fill('오늘의 한 장 🎸');
      await page.locator('[data-act="wbcolor"][data-color="pink"]').click();
      await page.locator('[data-act="wbsave"]').click();
      await page.waitForFunction(()=>auditState.whiteboard.composer===null);
      assert.equal(await page.locator('.wb-post').count(),2);
      await page.locator('.wb-wall').scrollIntoViewIfNeeded();
      await page.evaluate(()=>window.scrollBy(0,document.querySelector('.wb-wall').getBoundingClientRect().top-document.querySelector('header').offsetHeight-12));
      await page.locator('.wb-wall').screenshot({path:new URL(`${width}-whiteboard.png`,artifacts).pathname,animations:'disabled'});
      await page.evaluate(()=>{auditState.whiteboard.imageCache={};mockEmit();});
      await page.locator('[data-act="wbphoto"]').click();
      await page.locator('.wb-full-photo').waitFor();
      for(let i=0;i<4;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('.modal')),true);}
      await page.locator('.wb-photo-modal [data-act="wbcomments"]').click();
      await page.locator('#wbCommentText').fill('사진 좋다!');
      await page.locator('[data-act="wbcommentsave"]').click();
      await page.waitForFunction(()=>auditState.whiteboard.thread?.draft.text===''&&!auditState.whiteboard.thread.saving);
      const photoPostId=await page.evaluate(()=>auditState.whiteboard.thread.id);
      assert.equal(await page.locator('.wb-comment').count(),1);
      await page.keyboard.press('Escape');
      await page.locator('[data-act="wbfilter"][data-filter="photo"]').click();
      assert.equal(await page.locator('.wb-post').count(),1);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'whiteboard fits screen');
      await page.locator('[data-act="wbdelete"]').click();
      await page.waitForFunction(()=>auditState.whiteboard.deleting===null&&Object.keys(auditDB.whiteboard.images).length===0);
      assert.equal(await page.evaluate(id=>auditDB.whiteboard.comments[id],photoPostId),undefined);
      assert.equal(await page.locator('.wb-post').count(),0);
      await page.locator('[data-act="wbfilter"][data-filter="all"]').click();
      assert.equal(await page.locator('.wb-post').count(),1);
      const measurements=[];
      for(const view of ['month','week','day','setup','participate','results','assign','detail']){
        await page.evaluate(v=>auditShow(v),view);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const m=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,header:document.querySelector('header').offsetHeight,gridTop:document.querySelector('.grid-touch')?.getBoundingClientRect().top}));
        assert.ok(m.overflow<=1,`${width} ${view} overflow ${m.overflow}`);measurements.push({view,...m});
      }
      await page.evaluate(()=>auditShow('participate'));
      await page.locator('.participant-status summary').click();
      await page.locator('[data-act="pickmember"][data-uid="b"]').click();
      assert.equal(await page.locator('[data-act="pickme"]').inputValue(),'a');
      assert.equal(await page.locator('[data-cell]').count(),0);
      await page.locator('[data-act="previewclose"]').click();
      await page.locator('.range-input summary').click();
      await page.locator('#availabilityDate').selectOption('2026-09-11');
      await page.locator('#availabilityFrom').selectOption('28:30');
      await page.locator('#availabilityTo').selectOption('33:00');
      assert.equal(await page.locator('#availabilityFrom option:checked').textContent(),'다음날 04:30');
      assert.equal(await page.locator('#availabilityTo option:checked').textContent(),'다음날 09:00');
      await page.locator('[data-act="availrange"][data-mode="add"]').click();
      await page.waitForFunction(()=>!auditState.projectWriting&&Object.keys(auditDB.projects.BAND.avail.a||{}).length===9);
      await page.locator('[data-act="projectundo"]').click();
      await page.waitForFunction(()=>!auditState.projectWriting&&Object.keys(auditDB.projects.BAND.avail.a||{}).length===0);
      const first=page.locator('[data-cell]').first();await first.focus();
      const initial=await first.getAttribute('data-slot');await page.keyboard.press('ArrowDown');
      assert.notEqual(await page.evaluate(()=>document.activeElement.dataset.slot),initial);
      await page.keyboard.press('Space');
      await page.waitForFunction(()=>!auditState.projectWriting&&Object.keys(auditDB.projects.BAND.avail.a||{}).length===1);
      await page.screenshot({path:new URL(`${width}-participate.png`,artifacts).pathname,animations:'disabled'});

      await page.evaluate(()=>auditShow('day'));
      await page.locator('[data-act="wkslot"][data-min="1710"][data-col="d"]').click();
      await page.locator('#aggPName').fill('연습자');
      await page.locator('#aggPTo').selectOption('1980');
      await page.evaluate(()=>{window.originalInput=document.querySelector('#aggPName');mockEmit();});
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('#aggPName').inputValue(),'연습자');
      assert.equal(await page.evaluate(()=>originalInput===document.querySelector('#aggPName')),true);
      await page.evaluate(()=>mockControl.fail=true);
      await page.locator('[data-act="aggeditsave"]').click();
      await page.waitForFunction(()=>!!auditState.aggEdit?.error&&!auditState.aggEdit.saving);
      assert.equal(await page.locator('#aggPName').inputValue(),'연습자');
      assert.equal(await page.evaluate(()=>Object.keys(auditDB.roomBoard).length),0);
      await page.evaluate(()=>mockControl.fail=false);
      await page.locator('[data-act="aggeditsave"]').click();
      await page.waitForFunction(()=>auditState.aggEdit===null);
      assert.equal(await page.evaluate(()=>Object.keys(auditDB.roomBoard['2026-09-11'].d).length),9);
      await page.locator('[data-act="personaledit"]').first().click();
      await page.locator('#aggPFrom').selectOption('1800');await page.locator('#aggPTo').selectOption('1830');
      await page.locator('[data-act="aggeditsave"]').click();await page.waitForFunction(()=>auditState.aggEdit===null);
      assert.equal(await page.evaluate(()=>Object.values(auditDB.roomBoard['2026-09-11'].d).filter(v=>v.연습자).length),1);

      await page.locator('[data-act="wkslot"][data-min="1200"][data-col="reh"]').click();
      assert.equal(await page.locator('#aggEditDate').inputValue(),'2026-09-11');
      await page.locator('#aggEditProject').selectOption('OTHER');
      assert.equal(await page.locator('#aggEditDate').inputValue(),'2026-09-11');assert.equal(await page.locator('#aggEditFrom').inputValue(),'1200');
      for(let i=0;i<20;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('.modal')),true);}
      await page.screenshot({path:new URL(`${width}-edit.png`,artifacts).pathname,animations:'disabled'});
      await page.keyboard.press('Escape');
      await page.locator('.wk-ev[data-act="aggedit"]').first().click();
      await page.locator('[data-act="agggotoday"]').click();
      await page.waitForFunction(()=>auditState.aggEdit===null&&auditState.aggView==='day');
      await page.locator('.wk-head.reh').click();
      await page.locator('#bdName').fill('다른연습자');
      await page.locator('[data-act="bdcell"][data-col="g"][data-time="32:30"]').click();
      await page.waitForFunction(()=>!auditState.bdBusy&&!!auditDB.roomBoard['2026-09-11']?.g?.['32:30']);
      await page.locator('[data-act="bdundo"]').click();
      await page.waitForFunction(()=>!auditState.bdBusy&&!auditDB.roomBoard['2026-09-11']?.g?.['32:30']?.다른연습자);
      await page.screenshot({path:new URL(`${width}-board.png`,artifacts).pathname,animations:'disabled'});
      await page.keyboard.press('Escape');
      for(const view of ['agenda','month']){
        await page.evaluate(v=>auditShow(v),view);
        await page.locator('[data-act="wkslot"]').first().focus();
        await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowRight');
      }
      await page.evaluate(()=>auditShow('day'));
      await page.locator('[data-act="aggdate"]').fill('2026-09-12');
      await page.locator('[data-act="aggadd"]').click();
      assert.equal(await page.locator('#aggPDate, #aggEditDate').inputValue(),'2026-09-12');
      await page.keyboard.press('Escape');
      // A personal-only calendar must stay usable and export the whole 24-hour timeline.
      await page.evaluate(()=>{auditDB.projects={};auditState.index={};auditState.aggDay='2026-09-11';auditState.aggMember='';auditState.aggProject='';mockEmit();});
      assert.equal(await page.locator('[data-act="personaledit"]').count(),1);
      await page.locator('.agg-share summary').click();
      assert.equal(await page.locator('[data-act="aggpng"]').isEnabled(),true);
      const downloadPromise=page.waitForEvent('download');
      await page.locator('[data-act="aggpng"]').click();
      const download=await downloadPromise;
      const pngPath=new URL(`${width}-personal-calendar.png`,artifacts).pathname;
      await download.saveAs(pngPath);
      const png=await readFile(pngPath);
      assert.equal(png.subarray(1,4).toString(),'PNG');
      assert.ok(png.readUInt32BE(20)>2000,'PNG includes the full timeline, including early morning');
      assert.deepEqual(errors,[]);
      report.push({width,measurements,flows:'calendar-first, whiteboard post + photo + retry + live draft + filter + delete + viewer, preview, range + undo, keyboard, personal move, project switch, modal focus, board + undo, focused date, personal-only calendar + PNG'});
      console.log(`PASS ${width}px: all eight views and interaction flows`);
    }catch(error){if(errors.length)console.error(errors);await page.screenshot({path:new URL(`${width}-failure.png`,artifacts).pathname,fullPage:true});throw error;}
    finally{await page.close();}
  }
  await writeFile(new URL('report.json',artifacts),JSON.stringify(report,null,2));
}finally{await browser.close();}
