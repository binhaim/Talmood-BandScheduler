import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {SAMPLE_KEY as KEY} from './preview-server.mjs';
import * as Art from '../play-art.js';
import * as Core from '../play-core.js';
import {SONGS,formatSong} from '../play-sound.js';
import {KINDS,PARTS,formatTone} from '../play-sound.js';
import {formatBest} from '../play-game.js';
import {INTRO_MAX,NAME_MAX,OLD} from '../play-intro.js';
import * as Bug from '../play-bug.js';

// Only the Firebase CLI's local demo emulator is accepted; no production fallback.
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
assert.match(host || '', /^(127\.0\.0\.1|localhost):\d+$/, 'Run with npm run test:firebase');
const [hostname, port] = host.split(':');
const projectId = 'demo-talmood-tests';
const plain = (path,more='') => `http://${host}/${path}.json?ns=${projectId}-default-rtdb${more}`;
const base = plain(`b/${KEY}/projects/TEST`);
// 열쇠를 열고 닫는 것은 규칙을 거치지 않는 관리자만 할 수 있다
const admin = (path,value) => fetch(plain(path),{method:'PUT',headers:{Authorization:'Bearer owner'},body:JSON.stringify(value)}).then(r=>assert.equal(r.status,200,path));
await admin(`keys/${KEY}`,'rw');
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
    const result = await page.evaluate(async ({KEY:key,source,version,hostname,port,projectId,base,mode,fixture,projectActions})=>{
      const a = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`);
      const d = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-database.js`);
      const firebaseApp = a.initializeApp({apiKey:'demo-key',projectId,databaseURL:`https://${projectId}-default-rtdb.firebaseio.com`});
      const db = d.getDatabase(firebaseApp);d.connectDatabaseEmulator(db,hostname,Number(port));
      const root = d.ref(db,`b/${key}/projects/TEST`),data={},off=[],attempts=[],messages=[];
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
        FB=sdk;DB=database;KEY='${key}';render=()=>{};toast=message=>messages.push(message);
        return {state,openAggregateEdit,saveAggregateEdit,deleteAggregateEdit,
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
      if(mode==='add'||mode==='missing-add')api.state.aggEdit={isNew:true,pid:'TEST',sid:'s',ext:false};
      else api.openAggregateEdit({dataset:{pid:'TEST',sid:'s',start:String(new Date('2026-09-15T22:00').getTime()),end:String(new Date('2026-09-16T00:00').getTime()),ext:'0'}});
      const draft=api.state.aggEdit;
      Object.assign(draft,{sid:'s',start:mode==='edit'?'2026-09-15T20:00':'2026-09-15T22:00',end:mode==='edit'?'2026-09-15T22:00':'2026-09-16T00:00'});
      await api[mode.endsWith('delete')?'deleteAggregateEdit':'saveAggregateEdit']();
      const result={attempts,messages,closed:api.state.aggEdit===null,error:draft.error,saving:draft.saving};
      off.forEach(unsubscribe=>unsubscribe());await a.deleteApp(firebaseApp);
      return result;
    },{KEY,source,version,hostname,port,projectId,base,mode,fixture,projectActions});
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

  // 명부와 일정은 database.rules.json이 있어야 읽고 쓸 수 있다. 실제 SDK와 규칙으로 처음부터 끝까지 확인한다.
  const at = path => plain(`b/${KEY}/${path}`);
  const put = (path,value) => fetch(at(path),{method:'PUT',body:JSON.stringify(value)}).then(r=>r.status);
  await put('members',null);await put('events',null);await put('gens',null);await put('away',null);
  const page = await browser.newPage({timezoneId:'Asia/Seoul'});
  await page.route('**/*',route=>{
    const url = new URL(route.request().url());
    return url.origin === `http://${host}` || url.origin === 'https://www.gstatic.com' ? route.continue() : route.abort();
  });
  await page.exposeFunction('admin',admin);
  const club = await page.evaluate(async ({KEY:key,source,version,hostname,port,projectId,look,w})=>{
    const a = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`);
    const d = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-database.js`);
    const firebaseApp = a.initializeApp({apiKey:'demo-key',projectId,databaseURL:`https://${projectId}-default-rtdb.firebaseio.com`});
    const db = d.getDatabase(firebaseApp);d.connectDatabaseEmulator(db,hostname,Number(port));
    const messages=[],steps={},own_='b/'+key+'/',read=async path=>(await d.get(d.ref(db,own_+path))).val();
    const api = new Function('sdk','database','messages',source+`\n
      FB=sdk;DB=database;KEY='${key}';render=()=>{};doRender=()=>{};paintQuick=()=>{};toast=message=>messages.push(message);
      return {state,subscribeClub,addMembers,updateMembers,makeGens,moveGen,runUndo,saveEvent,moveEvent,deleteEvent,deleteMember,watchAway,myBoard,writeAvail};
    `)(d,db,messages);
    Object.assign(api.state,{screen:'landing',allSched:{},index:{}});
    api.subscribeClub();
    const mids=[...await api.addMembers(['가람','나래'],'main',{gen:42}),...await api.addMembers(['다온'],'train')];
    steps.members=await read('members');
    await api.updateMembers({[mids[1]]:{tier:'ob',part:'g',gen:41}});
    await api.makeGens('ob','39 38');await api.moveGen('ob_39','main');
    steps.gens=Object.keys(await read('gens')).sort();
    await api.moveGen('ob_41','main','42');steps.moved41=(await read('members'))[mids[1]];await api.runUndo();
    // 안 되는 시간은 사람마다 한 벌. 매주 적고, 되돌리고, 명부에서 지우고 되살린다
    const own=()=>read('away/'+mids[0]),paint=async()=>{const n=messages.length;api.writeAvail(api.myBoard(),['2026-09-15'],22*60,25*60,true,'화');for(let i=0;i<100&&messages.length===n;i++)await new Promise(r=>setTimeout(r,30));return own();};
    Object.assign(api.state,{who:{key:'#'+mids[0],name:'가람'},homeTab:'mine',myWeek:'2026-09-14'});api.watchAway();await new Promise(r=>setTimeout(r,300));
    steps.away=await paint();await api.runUndo();steps.awayUndone=await own();await paint();
    // 놀이터에 남긴 캐릭터, 자리, 말, 소개, 게임 기록도 사람과 함께 사라지고 함께 돌아온다
    await d.update(d.ref(db,own_+'play'),{['looks/'+mids[0]]:look,['at/'+mids[0]]:'120,200,r,idle,0',['hit/'+mids[0]]:'drum,1,7',['tone/'+mids[0]]:'drum=808;keys=piano;',['tone/'+mids[1]]:'bass=slap;',['say/'+mids[0]]:{text:'소리 질러!',ts:1790000000000},['intro/'+mids[0]]:{text:'떨려도 무대는 좋습니다\n왼손잡이입니다'},['intro/'+mids[1]]:{food:'떡볶이'},['best/rock/'+mids[0]]:'142,40,guitar,2,1790000000000',['best/rock/'+mids[1]]:'50,12,bass,1,1790000000000'});
    await admin(own_+'play/bug/n/'+mids[0],6);await d.update(d.ref(db,own_+'play/bug'),{now:{w,m:mids[0]},['n/'+mids[0]]:7});steps.play=[await read('play')];   // 여섯 마리를 잡아 둔 사람이 한 마리를 더 잡았다
    await api.deleteMember(mids[0]);steps.awayDeleted=[await own(),(await read('members'))[mids[0]]??null];steps.play.push(await read('play'));
    await api.runUndo();steps.awayRestored=[await own(),(await read('members'))[mids[0]]?.name];steps.play.push(await read('play'));
    // 같은 사람이 폰과 컴퓨터에서 같은 날을 적으면 둘 다 남는다. 동시에 적을 때도, 끊겼다가 다시 이어질 때도
    const phoneApp=a.initializeApp({apiKey:'demo-key',projectId,databaseURL:`https://${projectId}-default-rtdb.firebaseio.com`},'phone'),phone=d.getDatabase(phoneApp);d.connectDatabaseEmulator(phone,hostname,Number(port));
    const day='away/'+mids[0]+'/2026-09-17',also=h=>d.set(d.ref(phone,own_+day),h),thu=(from,to)=>{const n=messages.length;api.writeAvail(api.myBoard(),['2026-09-17'],from*60,to*60,true,'목');return new Promise(async r=>{for(let i=0;i<150&&messages.length===n;i++)await new Promise(x=>setTimeout(x,30));r();});};
    await also('000000000ff0');await Promise.all([thu(10,11),new Promise(r=>setTimeout(r,120))]);steps.bothNow=await read(day);
    d.goOffline(db);await also('0000000f0ff0');const late=thu(12,13);await new Promise(r=>setTimeout(r,200));d.goOnline(db);await late;steps.bothLate=await read(day);await api.runUndo();steps.bothUndone=await read(day);await a.deleteApp(phoneApp);
    const start=new Date('2026-09-15T00:00').getTime();
    const edit={quick:true,isNew:true,title:'운영진 회의',people:mids.slice(0,2),date:'2026-09-15',from:19*60,to:20*60,place:'ext',where:'학생회관',note:''};
    api.state.aggEdit=edit;
    steps.saved=await api.saveEvent(edit);
    const eid=Object.keys(await read('events')||{})[0];
    steps.event=(await read('events'))[eid];
    steps.moved=await api.moveEvent(eid,start+21*3600000,start+22*3600000,'room');
    await api.deleteMember(mids[0]);
    steps.after={members:await read('members'),event:(await read('events'))[eid]};
    await api.deleteEvent(eid);
    steps.gone=await read('events');
    // 다른 기기가 지운 일정에 뒤늦게 저장해도 반쪽짜리 일정이 생기지 않는다
    steps.partial=await d.update(d.ref(db,'b/'+key),{['events/'+eid+'/title']:'유령'}).then(()=>'저장됨',()=>'거절');
    await a.deleteApp(firebaseApp);
    return {mids,messages,steps};
  },{KEY,source,version,hostname,port,projectId,look:Art.formatLook(Art.TEMPLATES[0].look),w:Bug.windowOf(Date.now())});
  const [garam,narae,daon]=club.mids,{steps}=club;
  assert.deepEqual([steps.members[garam].name,steps.members[garam].tier,steps.members[garam].gen],['가람','main',42]);
  assert.equal(steps.members[daon].tier,'train');
  assert.deepEqual(steps.gens,['main_39','ob_38']);assert.deepEqual([steps.moved41.tier,steps.moved41.gen],['main',42]);
  assert.ok(steps.away,club.messages.join('\n'));assert.equal(Object.keys(steps.away).length,52);assert.equal(steps.away['2026-09-15'],'00000000000f');assert.equal(steps.away['2026-09-16'],'c00000000000');assert.equal(steps.away['2027-03-09'],'00000000000f');
  assert.equal(steps.awayUndone,null);assert.deepEqual(steps.awayDeleted,[null,null]);assert.deepEqual(steps.awayRestored,[steps.away,'가람']);
  assert.deepEqual(Object.keys(steps.play[0]).sort(),['at','best','bug','hit','intro','looks','say','tone']);assert.equal(steps.play[0].bug.n[garam],7);assert.deepEqual(steps.play[1],{best:{rock:{[narae]:'50,12,bass,1,1790000000000'}},bug:{now:steps.play[0].bug.now},intro:{[narae]:{food:'떡볶이'}},tone:{[narae]:'bass=slap;'}},'잡은 수와 소개도 함께 지우고, 남의 것은 그대로다');assert.deepEqual(steps.play[2],steps.play[0]);
  assert.deepEqual([steps.bothNow,steps.bothLate,steps.bothUndone],['00000c000ff0','000000cf0ff0','0000000f0ff0'],club.messages.join('\n'));
  assert.equal(steps.saved,true);
  assert.deepEqual(steps.event.people,{[garam]:true,[narae]:true});
  assert.deepEqual([steps.event.title,steps.event.place,steps.event.where,steps.event.end-steps.event.start],['운영진 회의','ext','학생회관',3600000]);
  assert.equal(steps.moved,true);
  assert.equal(steps.after.members[garam],undefined);
  assert.deepEqual([steps.after.members[narae].tier,steps.after.members[narae].part,steps.after.members[narae].gen],['ob','g',41]);
  assert.deepEqual(steps.after.event.people,{[narae]:true});assert.equal(steps.after.event.place,'room');
  assert.equal(steps.gone,null);assert.equal(steps.partial,'거절');
  const good={title:'회의',start:1,end:2,place:'room'};
  assert.equal(await put('events/ok',good),200);assert.equal(await put('members/ok',{name:'가람',tier:'main'}),200);assert.equal(await put('gens/ob_7',1),200);assert.equal(await put('gens/train_120',1),200);
  const art={kind:'prop',name:'소파',by:'ok',px:Art.formatArt(Art.STARTERS[0].art),ts:1},song={kind:'song',name:'합주실 비',by:'',px:formatSong(SONGS[0].score),ts:1},patch=(path,value)=>fetch(at(path),{method:'PATCH',body:JSON.stringify(value)}).then(r=>r.status);
  for(const [path,value] of [['looks/ok',Art.formatLook(Art.TEMPLATES[3].look)],['at/ok',Core.formatAt({x:120,y:200,dir:'l',act:'slam',hop:3,where:'stage',when:Date.now()})],['at/ok',Core.formatAt({x:200,y:148,dir:'r',act:'play',hop:0,where:'club',when:Date.now()})],['at/ok','120,200,r,idle,0'],['at/ok','-75,120,r,idle,0,b29712345'],['at/ok','200,120,l,walk,3,i29712345'],['at/ok','-8409,190,l,walk,3,f29712345'],['say/ok',{text:'가'.repeat(60),ts:1}],['intro/ok',{text:'가'.repeat(INTRO_MAX)}],['intro/ok/text','🎸'.repeat(INTRO_MAX/2)],['intro/ok/text','줄을\n\n바꾼다'],['intro/ok',Object.fromEntries(OLD.map(([k])=>[k,'가'.repeat(60)]))],['intro/ok/text','예전 칸이 있어도 적는다'],['intro/ok/line','새로고침하지 않은 화면'],...OLD.map(([k])=>['intro/ok',{[k]:'🎸'.repeat(30)}]),['intro/ok',null],['intro/ok',{line:'안녕하세요'}],['intro/nobody',null],['art/a_song1',song],['art/a_inst1',{...art,kind:'inst',hold:'strum'}],['show/song','a_song1'],['show/fx',Core.formatFx('wall',Date.now(),7)],['best/rock/ok',formatBest({score:1000,combo:400,part:'guitar',level:10,ts:Date.now()})],['best/pump_rock/ok',formatBest({score:1000,combo:400,part:'guitar',level:10,ts:Date.now()})],['best/pumpx_a_abcdefgh_1x2y3z4/ok',formatBest({score:1000,combo:400,part:'guitar',level:10,ts:Date.now()})],['looks/nobody',null],['at/nobody',null],['put/a_none',null]])assert.equal(await put('play/'+path,value),200,`놀이터 ${path}`);
  for(const [path,value] of [['hit/ok',Core.formatHit('drum',3,99)],['hit/ok',Core.formatHit('mic',12,0)],['hit/ok',null],['hit/nobody',null]])assert.equal(await put('play/'+path,value),200,`손으로 친 음 ${path}`);
  for(const [path,value] of [...PARTS.flatMap(p=>KINDS[p].slice(1).map(([k])=>['tone/ok',formatTone({[p]:k})])),['tone/ok',formatTone(Object.fromEntries(PARTS.map(p=>[p,KINDS[p].at(-1)[0]])))],['tone/ok',null],['tone/nobody',null]])assert.equal(await put('play/'+path,value),200,`악기 소리 ${path} ${value}`);
  assert.equal(await patch('play',{'art/a_x':art,'put/a_x':Core.formatPut({x:200,y:200,dir:'r'})}),200,'그린 것을 저장하면서 바로 놓는다');assert.equal(await patch('play',{'art/a_x':null,'put/a_x':null}),200);assert.equal(await patch('play',{'art/a_x':art,'put/a_x':Core.formatPut({x:200,y:200,dir:'l',where:'club'})}),200);for(const room of [',b',',i',',f',''])assert.equal(await put('play/put/a_x','200,200,r'+room),200,'소품을 놓는 방 '+room);
  // 냉동 창고: 명단(기수, 세션, 이어 둔 부원)은 관리자만 넣고, 부원은 있는 사람의 이름과 소개글만 고친다
  const COLD={i4201:{gen:42,part:'V/G',mid:'ok'},i0101:{gen:1,name:'고드름'}};await admin(`b/${KEY}/play/ice`,COLD);
  for(const [path,value] of [['i4201/name','가'.repeat(NAME_MAX)],['i4201/text','가'.repeat(INTRO_MAX)],['i4201/text','줄을\n\n바꾼다'],['i4201/name',null],['i4201/text',null],['i0101/name','눈송이'],['i0101/text','🎸'.repeat(INTRO_MAX/2)]])assert.equal(await put('play/ice/'+path,value),200,`냉동 창고 ${path}`);
  assert.equal(await patch('play/ice/i4201',{name:'살얼음',text:'둘을 한 번에'}),200);assert.equal(await patch('',{'play/ice/i4201/name':null,'play/ice/i4201/text':null}),200,'되돌리기');assert.equal(await patch('play',{'ice/i4201/name':'살얼음','ice/i0101/text':null}),200);
  for(const [path,value] of [['',null],['','전부 덮어쓰기'],['',COLD],['/i4201',null],['/i4201',{gen:42,name:'통째로'}],['/i4202',{gen:42,name:'새 사람'}],['/i4202/name','없는 사람'],['/i4202/text','없는 사람'],['/i4201/gen',41],['/i4201/gen',null],['/i4201/part','G'],['/i4201/part',null],['/i4201/mid','two'],['/i4201/mid',null],['/i4201/name',''],['/i4201/name','가'.repeat(NAME_MAX+1)],['/i4201/name',7],['/i4201/name',{x:1}],['/i4201/text',''],['/i4201/text','가'.repeat(INTRO_MAX+1)],['/i4201/text',true],['/i4201/text',{x:1}],['/i4201/extra','x']])assert.equal(await put('play/ice'+path,value),401,`냉동 창고 ${path} ${JSON.stringify(value)?.slice(0,60)}`);
  for(const [value,why] of [[{name:'이름',gen:1},'기수도 같이'],[{text:'소개',mid:'two'},'이은 사람도 같이'],[{name:'이름',extra:1},'모르는 칸도 같이']])assert.equal(await patch('play/ice/i4201',value),401,`냉동 창고 ${why}`);assert.equal(await patch('play/ice',{'i4202/gen':42,'i4202/name':'새 사람'}),401);
  assert.deepEqual(await fetch(at('play/ice')).then(r=>r.json()),{i0101:{gen:1,name:'눈송이'},i4201:{gen:42,part:'V/G',mid:'ok',name:'살얼음'}});
  // 바퀴벌레: 한 칸에 한 번, 먼저 적은 사람만. 두 자리를 한 번에 적어야 하고 수는 하나씩만 는다
  const w=Bug.windowOf(Date.now()),caught=(...a)=>patch('play/bug',Bug.record(...a)),reset=v=>admin(`b/${KEY}/play/bug`,v);assert.equal(await put('members/two',{name:'나래',tier:'main'}),200);await reset(null);
  assert.equal(await caught(w,'ok',0),200,'처음 잡는다');assert.equal(await caught(w,'two',0),401,'한발 늦었다');assert.equal(await caught(w,'ok',1),401,'같은 것을 또 잡지 못한다');assert.deepEqual(await fetch(at('play/bug')).then(r=>r.json()),{now:{w,m:'ok'},n:{ok:1}});
  await reset({now:{w:w-3,m:'two'},n:{ok:4,two:2}});for(const [value,why] of [[Bug.record(w,'nobody',0),'명부에 없는 사람'],[Bug.record(w-3,'ok',4),'지난 것'],[Bug.record(w-2,'ok',4),'놓친 지 오래된 것'],[Bug.record(w+2,'ok',4),'아직 나오지 않은 것'],[Bug.record(w+0.5,'ok',4),'반 칸'],[Bug.record(String(w),'ok',4),'글자'],[Bug.record(w,'ok',5),'두 마리를 한 번에'],[Bug.record(w,'ok',3),'그대로'],[Bug.record(w,'ok',0),'처음부터'],
    [{now:{w,m:'ok'}},'수를 빼놓고'],[{'n/ok':5},'수만'],[{'n/two':3},'지난번에 잡은 사람이 수만'],[{now:{w,m:'ok'},'n/two':3},'남의 수'],[{...Bug.record(w,'ok',4),'n/two':3},'남의 수까지'],[{now:{w,m:'ok',x:1},'n/ok':5},'모르는 것'],[{now:{w},'n/ok':5},'누구인지 빼놓고'],[{now:null},'지우기'],[{n:null},'수를 모두 지우기'],[{'n/ok':null},'남아 있는 사람의 수를 지우기'],[{'now/m':'ok','n/ok':5},'이름만 바꾸기'],[{'now/w':w},'수는 그대로 두고 지나간 것으로 치기'],[{else:1},'모르는 자리'],[{'n/nobody':1},'명부에 없는 사람의 수']])assert.equal(await patch('play/bug',value),401,`바퀴벌레 ${why}`);
  assert.equal(await put('play/bug',{now:{w,m:'ok'},n:{ok:5}}),401);assert.equal(await caught(w,'ok',4),200);assert.deepEqual(await fetch(at('play/bug')).then(r=>r.json()),{now:{w,m:'ok'},n:{ok:5,two:2}});
  await reset({now:{w:w-1,m:'two'},n:{two:2}});assert.deepEqual((await Promise.all([caught(w,'ok',0),caught(w,'two',2)])).sort(),[200,401],'동시에 잡아도 한 사람만');
  await reset({now:{w:w-1,m:'two'},n:{two:9}});assert.equal(await patch('',{'members/two':null,'play/bug/n/two':null}),200,'명부에서 지울 때 같이 지운다');assert.equal(await patch('',{'members/two':{name:'나래',tier:'main'},'play/bug/n/two':9}),200,'되돌리면 같이 돌아온다');assert.equal(await patch('',{'members/two':{name:'나래',tier:'main'},'play/bug/n/two':99}),401,'있는 사람의 수를 고치지는 못한다');
  const half='0000000000ff';assert.equal(await put('away/ok/2026-09-15',half),200);assert.equal(await put('away/ok',{'2026-09-15':half,'2026-09-16':half}),200);assert.equal(await put('away/ok',null),200);assert.equal(await put('away/ok/2026-09-15',half),200);assert.equal(await put('away/ok/2026-09-15',null),200);assert.equal(await put('away/nobody/2026-09-15',null),200);
  for(const [path,value] of [
    ['events/bad',{...good,end:1}],['events/bad',{...good,title:''}],['events/bad',{...good,place:'어디'}],['events/bad',{...good,people:{m:'x'}}],['events/bad',{...good,extra:1}],
    ['members/bad',{name:'가람'}],['members/bad',{name:'',tier:'main'}],['members/bad',{name:'가람',tier:'boss'}],['members/bad',{name:'가람',tier:'ob',part:'z'}],['members/bad',{name:'가람',tier:'ob',gen:'42'}],
    ['gens/ob_0',1],['gens/ob_1234',1],['gens/boss_41',1],['gens/ob_41','기수'],['gens/ob_41x',1],
    ['members','전부 덮어쓰기'],['events','전부 덮어쓰기'],['gens','전부 덮어쓰기'],
    ['play','전부 덮어쓰기'],['play',null],['play/looks','전부 덮어쓰기'],['play/looks',null],['play/at',null],['play/art',null],['play/best',null],['play/anything',1],
    ['play/looks/nobody',Art.formatLook(Art.TEMPLATES[0].look)],['play/looks/ok',''],['play/looks/ok','x'.repeat(4001)],['play/looks/ok',{x:1}],['play/at/nobody','120,200,r,idle,0'],['play/at/ok','120,200'],['play/at/ok','120,200,x,idle,0'],['play/at/ok','120,200,r,idle,10'],['play/at/ok','120,200,r,<b>,0'],['play/at/ok','120,200,r,idle,0,x5'],['play/at/ok','120,200,r,idle,0,b'],['play/at/ok','120,200,r,idle,0,bi1'],['play/at/ok','120,200,r,idle,0,c'],['play/at/ok','120,200,r,idle,0,c1,2'],['play/at/ok','120,200,r,idle,0,c'+'1'.repeat(30)],
    ['play/hit',null],['play/hit/nobody','drum,1,1'],['play/hit/ok','drum,4,1'],['play/hit/ok','keys,13,1'],['play/hit/ok','kazoo,1,1'],['play/hit/ok','drum,1,100'],['play/hit/ok','drum,1'],['play/hit/ok',7],
    ['play/tone',null],['play/tone','drum=808;'],['play/tone/nobody','drum=808;'],['play/tone/ok',''],['play/tone/ok','drum=arcade;'],['play/tone/ok','drum=808'],['play/tone/ok','bass=slap;drum=808;'],['play/tone/ok','drum=808;drum=808;'],['play/tone/ok','drum=slap;'],['play/tone/ok','kazoo=808;'],['play/tone/ok','drum=808;가람'],['play/tone/ok','drum=808;\n'],['play/tone/ok',808],['play/tone/ok',true],['play/tone/ok',{drum:'808'}],['play/tone/ok/drum','808'],
    ['play/say/nobody',{text:'안녕',ts:1}],['play/say/ok',{text:'',ts:1}],['play/say/ok',{text:'가'.repeat(61),ts:1}],['play/say/ok',{text:'안녕'}],['play/say/ok',{text:'안녕',ts:1,extra:1}],['play/say/ok','안녕'],
    ['play/intro',null],['play/intro','전부 덮어쓰기'],['play/intro/nobody',{line:'안녕'}],['play/intro/ok','안녕'],['play/intro/ok',true],['play/intro/ok',{line:''}],['play/intro/ok',{line:7}],['play/intro/ok',{line:{x:1}}],['play/intro/ok',{line:'안녕',extra:'x'}],['play/intro/ok',{text:''}],['play/intro/ok',{text:7}],['play/intro/ok',{text:{x:1}}],['play/intro/ok',{text:'안녕',extra:'x'}],['play/intro/ok/text',''],['play/intro/ok/text','가'.repeat(INTRO_MAX+1)],['play/intro/nobody/text','안녕'],['play/intro/ok',{extra:'x'}],['play/intro/ok/extra','x'],['play/intro/ok/line',''],...OLD.flatMap(([k])=>[['play/intro/ok',{[k]:'가'.repeat(61)}],['play/intro/ok/'+k,'🎸'.repeat(31)]]),
    ['play/art/A X',art],['play/art/a_y',{...art,kind:'virus'}],['play/art/a_y',{...art,name:''}],['play/art/a_y',{...art,name:'가'.repeat(21)}],['play/art/a_y',{...art,px:''}],['play/art/a_y',{...art,px:'x'.repeat(4001)}],['play/art/a_y',{...art,hold:'head'}],['play/art/a_y',{...art,extra:1}],['play/art/a_y',{kind:'prop',name:'소파'}],
    ['play/put/a_none','200,200,r'],['play/put/a_x','200,200'],['play/put/a_x','200,200,up'],['play/put/a_x','200,200,r,x'],['play/put/a_x','200,200,r,s'],['play/put/a_x','200,200,r,bi'],['play/show/song','A B'],['play/show/fx','wall'],['play/show/else','x'],['play/best/rock','x'],['play/best/ROCK/ok','1,1,drum,1,1'],['play/best/rock/nobody','1,1,drum,1,1'],['play/best/rock/ok','만점'],['play/best/rock/ok',100],
    ['away/nobody/2026-09-15',half],['away/ok/2026-9-15',half],['away/ok/언젠가',half],['away/ok/2026-09-15',half+'0'],['away/ok/2026-09-15',half.slice(1)],['away/ok/2026-09-15',half.toUpperCase()],['away/ok/2026-09-15',true],['away/ok/2026-09-15/x',half],['away/ok','글자'],['away/ok',{'언젠가':half}],['away/ok',{'2026-09-15':half,'2026-09-16':'x'}],['away/nobody',{'2026-09-15':half}],['away','전부 덮어쓰기'],
  ]) assert.equal(await put(path,value),401,`${path} ${JSON.stringify(value)}`);
  // 두 화면이 같은 순간에 잡는다. 둘 다 제가 잡은 줄 알다가, 늦은 쪽은 알림 없이 먼저 잡은 사람의 것으로 바뀐다
  await admin(`b/${KEY}/members/two`,{name:'나래',tier:'main'});await admin(`b/${KEY}/play/bug`,{n:{ok:3}});const text=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8'),screens=await browser.newPage();
  await screens.route('**/*',route=>[`http://${host}`,'https://www.gstatic.com'].includes(new URL(route.request().url()).origin)?route.continue():route.abort());
  const race=await screens.evaluate(async ({KEY,version,hostname,port,projectId,core,bug,w})=>{
    const a=await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`),d=await import(`https://www.gstatic.com/firebasejs/${version}/firebase-database.js`),file=t=>URL.createObjectURL(new Blob([t],{type:'text/javascript'})),Bug=await import(file(bug.replace(/\.\/play-core\.js[^']*/,file(core))));
    const p=Bug.plan(w),rest=p.legs.find(l=>!l.run&&l.ms>500&&l.t>1500),lost=[];addEventListener('unhandledrejection',e=>lost.push(String(e.reason)));
    const sides=['ok','two'].map((mid,i)=>{
      const db=d.getDatabase(a.initializeApp({apiKey:'demo-key',projectId,databaseURL:`https://${projectId}-default-rtdb.firebaseio.com`},'side'+i)),me={mid,x:0,y:0,where:'club',hopAt:-1e9};d.connectDatabaseEmulator(db,hostname,Number(port));
      const one=Bug.createBug({toCanvas:x=>x,still:()=>false,folk:()=>[me],wake(){},band:{on:false},me:()=>me,name:id=>id,club:()=>true,sign:()=>null,clock:()=>p.start+rest.t+200});one.save=up=>d.update(d.ref(db,`b/${KEY}/play/bug`),up);return {one,came:new Promise(ok=>d.onValue(d.ref(db,`b/${KEY}/play/bug`),s=>{one.feed(s.val());ok();}))};
    });
    await Promise.all(sides.map(s=>s.came));const hit=sides.map(s=>s.one.tap(rest.b,true,1.3,false)),mine=sides.map(s=>s.one.flat.m);await new Promise(r=>setTimeout(r,700));return {hit,mine,after:sides.map(s=>s.one.flat?.m),alive:sides.map(s=>!!s.one.now),lost};
  },{KEY,version,hostname,port,projectId,core:text('play-core.js'),bug:text('play-bug.js'),w:Bug.windowOf(Date.now())});
  const kept=await fetch(at('play/bug')).then(r=>r.json()),who=kept.now.m;assert.deepEqual(race,{hit:[true,true],mine:['ok','two'],after:[who,who],alive:[false,false],lost:[]});assert.deepEqual(kept.n,who==='ok'?{ok:4}:{ok:3,two:1});await screens.close();
  await page.close();console.log(`PASS Firebase ${version}: members, gens, events, away, play and rules`);

  // 열쇠를 모르는 사람은 아무것도 읽지도 고치지도 못하고, 무엇이 있는지도 알 수 없다
  const OTHER='otherotherotherotherother2',status=(path,method='GET',body,more='')=>fetch(plain(path,more),{method,...(body===undefined?{}:{body:JSON.stringify(body)})}).then(r=>r.status);
  await put('projectIndex/P1',{name:'합주'});await put('whiteboard/posts/w1',{name:'가',text:'나',createdAt:1});
  const nodes=['projectIndex','projects','roomBoard','members','gens','events','away','away/ok','whiteboard','whiteboard/posts','whiteboard/images/w1','whiteboard/comments/w1','play','play/looks','play/looks/ok','play/intro','play/intro/ok','play/intro/ok/text','play/ice','play/ice/i4201','play/ice/i4201/name','play/art/a_x','play/best/rock','play/bug/n','play/tone','play/tone/ok'];
  for(const path of ['','b','keys',`keys/${KEY}`,`b/${OTHER}`,`b/${KEY.slice(1)}`,...nodes,...nodes.map(n=>`b/${OTHER}/${n}`)]) {
    assert.equal(await status(path),401,`읽기 ${path}`);assert.equal(await status(path,'GET',undefined,'&shallow=true'),401,`목록 ${path}`);
    assert.equal(await status(path,'GET',undefined,'&orderBy=%22%24key%22&limitToFirst=1'),401,`찾기 ${path}`);
    for(const [method,body] of [['PUT',{x:1}],['PATCH',{x:1}],['POST',{x:1}],['DELETE']])assert.equal(await status(path,method,body),401,`${method} ${path}`);
  }
  for(const path of ['',`/anything`])for(const [method,body] of [['PUT',{x:1}],['DELETE']])assert.equal(await status(`b/${KEY}${path}`,method,body),401,'열쇠가 있어도 통째로 지우거나 모르는 자리에 쓰지는 못한다');
  for(const node of nodes)assert.equal(await status(`b/${KEY}/${node}`),200,`열쇠가 있으면 읽는다 ${node}`);
  console.log(`PASS Firebase ${version}: nothing without the key`);

  // 화면: 맞지 않는 열쇠로 열면 링크를 물어본다. 열쇠를 'ro'로 바꾸면 읽기만 되고, 지우면 닫힌다
  const gatePage = await browser.newPage();
  await gatePage.route('**/*',route=>[`http://${host}`,'https://www.gstatic.com'].includes(new URL(route.request().url()).origin)?route.continue():route.abort());
  const look = key => gatePage.evaluate(async ({key,source,version,hostname,port,projectId})=>{
    const a = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`),d = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-database.js`);
    const app = a.initializeApp({apiKey:'demo-key',projectId,databaseURL:`https://${projectId}-default-rtdb.firebaseio.com`},'look'+Math.random()),db = d.getDatabase(app);d.connectDatabaseEmulator(db,hostname,Number(port));
    const kept=new Map(),storage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v),removeItem:k=>kept.delete(k)};
    const api = new Function('sdk','database','localStorage',source+`\n
      FB=sdk;DB=database;KEY='${key}';render=()=>{};syncAllScheduleSubs=()=>{};return {state,subscribeIndex,R};`)(d,db,storage);
    api.state.screen='landing';api.subscribeIndex();for(let i=0;i<100&&api.state.screen==='landing'&&!Object.keys(api.state.index||{}).length;i++)await new Promise(r=>setTimeout(r,30));
    const wrote=await d.set(api.R('projectIndex/P1/name'),'합주2').then(()=>'저장됨',()=>'거절'),out=[api.state.screen,Object.keys(api.state.index||{}),wrote,storage.getItem('talendarKey')];await a.deleteApp(app);return out;
  },{key,source,version,hostname,port,projectId});
  assert.deepEqual(await look(KEY),['landing',['P1'],'저장됨',KEY]);
  assert.deepEqual(await look(OTHER),['gate',[],'거절',null]);
  await admin(`keys/${KEY}`,'ro');assert.deepEqual(await look(KEY),['landing',['P1'],'거절',KEY]);
  for(const [path,value] of [['projects/TEST',{x:1}],['roomBoard',{x:1}],['members/ok',{name:'가람',tier:'main'}],['gens/ob_7',1],['events/ok',good],['away/ok',null],['whiteboard/posts/w1',null],['whiteboard/images/w1','x'],['whiteboard/comments/w1',null],['play/looks/ok',null],['play/at/ok','120,200,r,idle,0'],['play/hit/ok','drum,1,1'],['play/tone/ok','drum=808;'],['play/tone/ok',null],['play/say/ok',null],['play/intro/ok',null],['play/intro/ok',{text:'안녕'}],['play/ice/i4201/name','이름'],['play/ice/i4201/text',null],['play/art/a_x',null],['play/put/a_x',null],['play/show/fx',Core.formatFx('wall',Date.now(),7)],['play/show/song',null],['play/best/rock/ok',null]])assert.equal(await put(path,value),401,`읽기 전용 ${path}`);assert.equal(await patch('play/bug',Bug.record(Bug.windowOf(Date.now()),'ok',0)),401,'읽기 전용 바퀴벌레');
  await admin(`keys/${KEY}`,null);assert.deepEqual(await look(KEY),['gate',[],'거절',null]);
  await gatePage.close();console.log(`PASS Firebase ${version}: wrong, read-only and closed keys`);
} finally { await browser.close(); }
