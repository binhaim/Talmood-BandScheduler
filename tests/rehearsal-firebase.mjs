import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Only the Firebase CLI's local demo emulator is accepted; no production fallback.
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
assert.match(host || '', /^(127\.0\.0\.1|localhost):\d+$/, 'Run with npm run test:firebase');
const [hostname, port] = host.split(':');
const projectId = 'demo-talmood-tests';
const base = `http://${host}/projects/TEST.json?ns=${projectId}-default-rtdb`;
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const version = source.match(/FB_VERSION\s*=\s*['"]([^'"]+)/)[1];
const executablePath = process.env.BROWSER_EXECUTABLE_PATH || (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined);
const browser = await chromium.launch({headless:true, executablePath});
const keys = ['22:00','22:30','23:00','23:30'].map(time => `2026-09-15|${time}`);
const projectActions = ['availability','project-schedule','member','conversion','merge'];
try {
  for (const mode of ['add','edit','delete','missing-add','missing-delete',...projectActions]) {
    const existing = mode === 'edit' || mode.endsWith('delete');
    const fixture = {
      config:{name:'TEST',startDate:'2026-08-14',endDate:'2026-09-01',startHour:0,endHour:24,slotMinutes:mode==='conversion'?60:30,
        songs:{s:{name:'Festival B'},other:{name:'Other'}},people:{person:{name:'A'},second:{name:'B'}},matrix:{},
        groups:{g1:{members:{person:true}},g2:{members:{second:true}}}},
      schedule:{other:{'2026-08-20|12:00':'e'},...(existing ? {s:Object.fromEntries(keys.map(key=>[key,true]))} : {})},
      avail:{person:{'2026-08-20|13:00':true}},extra:{preserve:'untouched'}
    };
    assert.equal((await fetch(base,{method:'PUT',body:JSON.stringify(fixture)})).status,200);
    const page = await browser.newPage({timezoneId:'Asia/Seoul'});
    await page.route('**/*',route=>{
      const url = new URL(route.request().url());
      return url.origin === `http://${host}` || url.origin === 'https://www.gstatic.com' ? route.continue() : route.abort();
    });
    const result = await page.evaluate(async ({source,version,hostname,port,projectId,base,mode,fixture,projectActions})=>{
      const a = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`);
      const d = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-database.js`);
      const firebaseApp = a.initializeApp({apiKey:'demo-key',projectId,databaseURL:`https://${projectId}-default-rtdb.firebaseio.com`});
      const db = d.getDatabase(firebaseApp);d.connectDatabaseEmulator(db,hostname,Number(port));
      const root = d.ref(db,'projects/TEST'),data={},off=[],attempts=[],messages=[];
      await Promise.all(['config','schedule','done'].map(child=>new Promise((resolve,reject)=>{
        off.push(d.onValue(d.child(root,child),snapshot=>{data[child]=snapshot.val();resolve();},reject));
      })));
      // Reproduce extending an existing project while home only watches child paths.
      const extended = new Promise((resolve,reject)=>{
        off.push(d.onValue(d.child(root,'config/endDate'),s=>{if(s.val()==='2026-09-30')resolve();},reject));
      });
      const updateUrl = base.replace('/TEST.json','/TEST/config.json');
      if((await fetch(updateUrl,{method:'PATCH',body:JSON.stringify({endDate:'2026-09-30'})})).status!==200)throw Error('Fixture extension failed');
      await extended;
      const sdk = {...d,
        get:async ref=>{
          const snapshot=await d.get(ref);
          if(mode.startsWith('missing-') && ref.toString().includes('/projects/TEST')) {
            if((await fetch(base,{method:'DELETE'})).status!==200)throw Error('Fixture deletion failed');
          }
          return snapshot;
        },
        runTransaction:(ref,update,options)=>d.runTransaction(ref,current=>{
          attempts.push(current===null?'null':'project');return update(current);
        },options)
      };
      const api = new Function('sdk','database','messages',source+`\n
        FB=sdk;DB=database;render=()=>{};toast=message=>messages.push(message);
        return {state,openAggregateCreate,openAggregateEdit,saveAggregateEdit,deleteAggregateEdit,
          saveProjectCells,undoProjectCells,addExistingMemberToGroup,changeSlotMinutes,mergePerson};
      `)(sdk,db,messages);
      Object.assign(api.state,{screen:'landing',aggDay:'2026-09-15',aggView:'day',allSched:{TEST:data},index:{TEST:{name:'TEST'}}});
      window.confirm=()=>true;
      if(projectActions.includes(mode)) {
        Object.assign(api.state,{pid:'TEST',screen:'project',config:data.config,schedule:structuredClone(data.schedule||{}),
          avail:structuredClone(fixture.avail),done:{},ignored:{},me:'person'});
        let saved;
        if(mode==='availability')saved=await api.saveProjectCells('avail','person',{'2026-09-15|22:00':true});
        else if(mode==='project-schedule') {
          saved=await api.saveProjectCells('schedule','s',{'2026-09-15|22:00':true});
          if(saved)saved=await api.undoProjectCells();
        } else if(mode==='member')saved=await api.addExistingMemberToGroup('g2','person');
        else if(mode==='conversion')saved=await api.changeSlotMinutes(30);
        else saved=await api.mergePerson('person','second');
        off.forEach(unsubscribe=>unsubscribe());await a.deleteApp(firebaseApp);
        return {saved,attempts,messages};
      }
      if(mode==='add'||mode==='missing-add')api.openAggregateCreate({date:'2026-09-15',min:1320,col:'reh'});
      else api.openAggregateEdit({dataset:{pid:'TEST',sid:'s',start:String(new Date('2026-09-15T22:00').getTime()),end:String(new Date('2026-09-16T00:00').getTime()),ext:'0'}});
      const draft=api.state.aggEdit;
      Object.assign(draft,{sid:'s',start:mode==='edit'?'2026-09-15T20:00':'2026-09-15T22:00',end:mode==='edit'?'2026-09-15T22:00':'2026-09-16T00:00'});
      await api[mode.endsWith('delete')?'deleteAggregateEdit':'saveAggregateEdit']();
      const result={attempts,messages,closed:api.state.aggEdit===null,error:draft.error,saving:draft.saving};
      off.forEach(unsubscribe=>unsubscribe());await a.deleteApp(firebaseApp);
      return result;
    },{source,version,hostname,port,projectId,base,mode,fixture,projectActions});
    const stored = await (await fetch(base)).json();
    if(projectActions.includes(mode)) {
      assert.equal(result.saved,true,JSON.stringify(result));
      assert.deepEqual(result.attempts.slice(0,2),['null','project']);
      assert.deepEqual(stored.extra,fixture.extra);assert.equal(stored.config.endDate,'2026-09-30');
      if(mode==='availability')assert.deepEqual(stored.avail.person,{...fixture.avail.person,'2026-09-15|22:00':true});
      if(mode==='project-schedule')assert.deepEqual(stored.schedule,fixture.schedule);
      if(mode==='member')assert.deepEqual(stored.config.groups.g2.members,{person:true,second:true});
      if(mode==='conversion') {
        assert.equal(stored.config.slotMinutes,30);
        assert.deepEqual(stored.schedule.other,{'2026-08-20|12:00':'e','2026-08-20|12:30':'e'});
        assert.deepEqual(stored.avail.person,{'2026-08-20|13:00':true,'2026-08-20|13:30':true});
      }
      if(mode==='merge') {
        assert.equal(stored.config.people.person,undefined);
        assert.deepEqual(stored.avail.second,fixture.avail.person);
        assert.equal(stored.config.groups.g1.members.second,true);
      }
      await page.close();console.log(`PASS Firebase ${version}: ${mode}`);continue;
    }
    assert.equal(result.saving,false);
    if(mode.startsWith('missing-')) {
      assert.equal(stored,null);assert.equal(result.closed,false);assert.match(result.error,/삭제/);
      assert.ok(result.messages.every(message=>!/일정을 (추가|수정|삭제)했습니다/.test(message)));
    } else {
      assert.equal(result.closed,true,JSON.stringify(result));
      assert.deepEqual(result.attempts,['null','project']);
      assert.deepEqual(stored.extra,fixture.extra);assert.deepEqual(stored.avail,fixture.avail);
      assert.deepEqual(stored.schedule.other,fixture.schedule.other);assert.equal(stored.config.endDate,'2026-09-30');
      const expectedKeys = mode==='add'?keys:mode==='edit'?['20:00','20:30','21:00','21:30'].map(t=>`2026-09-15|${t}`):[];
      assert.deepEqual(Object.keys(stored.schedule.s||{}).sort(),expectedKeys);
    }
    await page.close();console.log(`PASS Firebase ${version}: ${mode}`);
  }
} finally { await browser.close(); }
