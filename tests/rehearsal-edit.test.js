import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8').match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/,'');
const clone=value=>value==null?value:structuredClone(value);
const plain=value=>JSON.parse(JSON.stringify(value));
const key=time=>`2026-09-11|${time}`;
const ms=time=>new Date(`2026-09-11T${time}`).getTime();
function fixture(minutes=30){return {
  config:{name:'TEST',slotMinutes:minutes,startHour:9,endHour:33,startDate:'2026-09-11',endDate:'2026-09-12',
    songs:{s:{name:'노래'},t:{name:'다른 곡'}},people:{a:{name:'가람'},b:{name:'나래'}},matrix:{s:{a:true},t:{b:true}}},
  schedule:{},avail:{},done:{a:true},ignored:{},note:{preserve:'yes'}
};}
function harness(initial=fixture()){
  let server=clone(initial);
  const controls={},messages=[],confirmations=[],commits=[],reads=[],attempts=[];
  const context=vm.createContext({
    document:{getElementById:()=>null},console:{error(){}},setTimeout,clearTimeout,
    localStorage:{getItem:()=>null,setItem:()=>{}},mockToast:message=>messages.push(message),
    confirm:message=>{confirmations.push(message);return controls.confirm!==false;},
    mockFirebase:{
      ref:(_,path)=>path,
      get:async path=>{reads.push(path);assert.equal(path,'projects/TEST');if(controls.gate)await controls.gate;
        controls.beforeGet?.(server);if(controls.failGet)throw new Error('offline');return {val:()=>clone(server)};},
      runTransaction:async(path,update,options)=>{
        assert.equal(path,'projects/TEST');controls.beforeTransaction?.(server);
        if(controls.fail)throw new Error('save failed');
        const current=controls.coldCache?null:clone(server);
        let next=update(current);attempts.push({current:clone(current),next:clone(next)});
        if(next===undefined)return {committed:false,snapshot:{val:()=>clone(server)}};
        // A cold Firebase cache can supply null even after get() returned a
        // project. A null candidate retries against the existing server value;
        // undefined aborts locally, while an actually deleted project stays null.
        if(current===null&&next===null&&server!==null){
          const retry=clone(server);next=update(retry);attempts.push({current:clone(retry),next:clone(next)});
          if(next===undefined)return {committed:false,snapshot:{val:()=>clone(server)}};
        }
        server=clone(next);commits.push({path,options});return {committed:true,snapshot:{val:()=>clone(server)}};
      }
    }
  });
  vm.runInContext(`${source}\nFB=mockFirebase;render=()=>{};toast=mockToast;globalThis.app={
    state,openAggregateCreate,openAggregateEdit,saveAggregateEdit,deleteAggregateEdit};`,context);
  const app=context.app;
  Object.assign(app.state,{screen:'landing',aggDay:'2026-09-11',aggView:'day',allSched:{TEST:clone(initial)},index:{TEST:{name:'TEST'}}});
  const fresh=()=>{app.openAggregateCreate({date:'2026-09-11',min:600,col:'reh'});app.state.aggEdit.end='2026-09-11T11:00';return app.state.aggEdit;};
  const edit=()=>{app.openAggregateEdit({dataset:{pid:'TEST',sid:'s',start:String(ms('10:00')),end:String(ms('11:00')),ext:'0'}});return app.state.aggEdit;};
  return {...app,controls,messages,confirmations,commits,reads,attempts,fresh,edit,server:()=>clone(server),mutate:fn=>fn(server),removeProject:()=>{server=null;}};
}

test('a 60-minute modal save refuses a 30-minute grid changed during get or transaction',async()=>{
  for(const hook of ['beforeGet','beforeTransaction']){
    const app=harness(fixture(60)),draft=app.fresh();
    app.controls[hook]=project=>{project.config.slotMinutes=30;};
    await app.saveAggregateEdit();
    assert.equal(app.state.aggEdit,draft);assert.equal(draft.saving,false);
    assert.equal(draft.start,'2026-09-11T10:00');assert.equal(draft.end,'2026-09-11T11:00');
    assert.match(draft.error,/시간 단위나 범위/);assert.equal(app.commits.length,0);
    assert.deepEqual(app.server().schedule,{});assert.equal(app.server().config.slotMinutes,30);
  }
});

test('rehearsal save commits the complete selected duration and preserves unrelated fresh data',async()=>{
  const app=harness(fixture(60));app.fresh();
  app.controls.beforeTransaction=project=>{project.avail.b={[key('20:00')]:true};project.note.remote=1;project.schedule.t={[key('21:00')]:'e'};};
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,null);assert.equal(app.commits.length,1);
  assert.equal(app.commits[0].options.applyLocally,false);
  assert.deepEqual(app.server().schedule.s,{[key('10:00')]:true});
  assert.deepEqual(app.server().avail.b,{[key('20:00')]:true});
  assert.equal(app.server().schedule.t[key('21:00')],'e');assert.equal(app.server().note.remote,1);
  assert.deepEqual(plain(app.state.allSched.TEST.schedule),app.server().schedule);
});

test('save and delete require every original slot including the final half-hour',async()=>{
  for(const action of ['saveAggregateEdit','deleteAggregateEdit'])for(const hook of ['beforeGet','beforeTransaction']){
    const initial=fixture();initial.schedule.s={[key('10:00')]:true,[key('10:30')]:true};
    const app=harness(initial),draft=app.edit();Object.assign(draft,{start:'2026-09-11T12:00',end:'2026-09-11T13:00'});
    app.controls[hook]=project=>{project.schedule.s[key('10:30')]='e';};
    await app[action]();
    assert.equal(app.state.aggEdit,draft);assert.equal(draft.saving,false);assert.match(draft.error,/원본 일정이 변경/);
    assert.equal(app.commits.length,0);assert.deepEqual(app.server().schedule.s,{[key('10:00')]:true,[key('10:30')]:'e'});
  }
  const initial=fixture();initial.schedule.s={[key('10:00')]:true,[key('10:30')]:true};
  const app=harness(initial),draft=app.edit();delete app.state.allSched.TEST.schedule.s[key('10:30')];
  await app.deleteAggregateEdit();assert.equal(app.state.aggEdit,draft);assert.equal(app.reads.length,0);assert.match(draft.error,/원본 일정이 변경/);
});

test('overlapping moves preserve the shared half-hour and unrelated songs atomically',async()=>{
  const initial=fixture();initial.schedule={s:{[key('10:00')]:true,[key('10:30')]:true},t:{[key('21:00')]:'e'}};
  const app=harness(initial),draft=app.edit();Object.assign(draft,{start:'2026-09-11T10:30',end:'2026-09-11T11:30'});
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,null);assert.equal(app.commits.length,1);
  assert.deepEqual(app.server().schedule,{s:{[key('10:30')]:true,[key('11:00')]:true},t:initial.schedule.t});
  assert.deepEqual(app.server().done,initial.done);assert.deepEqual(app.server().note,initial.note);
});

test('fresh or concurrent room/member conflicts and duplicate target slots block modal save',async()=>{
  for(const hook of ['beforeGet','beforeTransaction'])for(const type of ['room','member','duplicate']){
    const app=harness(),draft=app.fresh();
    app.controls[hook]=project=>{
      if(type==='duplicate')project.schedule.s={[key('10:30')]:true};
      else {project.schedule.t={[key('10:30')]:type==='member'?'e':true};if(type==='member')project.config.matrix.t.a=true;}
    };
    await app.saveAggregateEdit();
    assert.equal(app.state.aggEdit,draft);assert.equal(app.commits.length,0);
    assert.match(draft.error,type==='duplicate'?/같은 활동 일정이 이미/:/일정 충돌/);
  }
});

test('confirmed unavailable times are checked again and changed answers require a new review',async()=>{
  const initial=fixture();initial.avail.a={[key('10:00')]:true};
  const app=harness(initial),draft=app.fresh();
  app.controls.beforeTransaction=project=>{project.avail.a[key('10:30')]=true;};
  await app.saveAggregateEdit();
  assert.equal(app.confirmations.length,1);assert.match(app.confirmations[0],/불가능한 멤버.*가람/);
  assert.equal(app.state.aggEdit,draft);assert.match(draft.error,/불가능 시간이 바뀌/);assert.equal(app.commits.length,0);
  const allowed=harness(initial);allowed.fresh();await allowed.saveAggregateEdit();assert.equal(allowed.state.aggEdit,null);
  assert.equal(allowed.commits.length,1);assert.deepEqual(allowed.server().schedule.s,{[key('10:00')]:true,[key('10:30')]:true});
  const cancel=harness(initial),cancelDraft=cancel.fresh();cancel.controls.confirm=false;await cancel.saveAggregateEdit();
  assert.equal(cancel.state.aggEdit,cancelDraft);assert.equal(cancelDraft.saving,false);assert.equal(cancel.commits.length,0);
});

test('delete blocks a changed grid, retains its draft on failure, and removes only the intended range',async()=>{
  const initial=fixture();initial.schedule.s={[key('10:00')]:true,[key('10:30')]:true,[key('15:00')]:'e'};
  const changed=harness(initial),draft=changed.edit();changed.controls.beforeTransaction=project=>{project.config.slotMinutes=60;};
  await changed.deleteAggregateEdit();assert.equal(changed.state.aggEdit,draft);assert.match(draft.error,/시간 단위나 범위/);
  assert.deepEqual(changed.server().schedule,initial.schedule);
  const app=harness(initial),editing=app.edit();app.controls.fail=true;await app.deleteAggregateEdit();
  assert.equal(app.state.aggEdit,editing);assert.match(editing.error,/삭제하지/);assert.deepEqual(app.server(),initial);
  app.controls.fail=false;app.controls.beforeTransaction=project=>{project.note.remote=true;};await app.deleteAggregateEdit();
  assert.equal(app.state.aggEdit,null);assert.deepEqual(app.server().schedule.s,{[key('15:00')]:'e'});assert.ok(app.server().note.remote);
});

test('missing project, activity, and save failure never create partial records',async()=>{
  for(const mutate of [project=>{delete project.config;},project=>{delete project.config.songs.s;}]){
    const app=harness(),draft=app.fresh();app.controls.beforeTransaction=mutate;await app.saveAggregateEdit();
    assert.equal(app.state.aggEdit,draft);assert.equal(app.commits.length,0);assert.deepEqual(app.server().schedule,{});
  }
  for(const flag of ['fail','failGet']){
    const app=harness(),draft=app.fresh();app.controls[flag]=true;await app.saveAggregateEdit();
    assert.equal(app.state.aggEdit,draft);assert.equal(draft.saving,false);assert.ok(draft.error);
    assert.equal(app.commits.length,0);assert.deepEqual(app.server().schedule,{});
  }
});

test('a date-extended project saves September 15 at 22–24 after an initial null transaction snapshot',async()=>{
  const initial=fixture();Object.assign(initial.config,{startDate:'2026-08-14',endDate:'2026-09-01',startHour:0,endHour:24});
  const app=harness(initial);
  // The settings save extends the same project before opening the new rehearsal.
  app.mutate(project=>{project.config.endDate='2026-09-30';});
  app.state.allSched.TEST.config.endDate='2026-09-30';
  app.openAggregateCreate({date:'2026-09-15',min:1320,col:'reh'});
  const draft=app.state.aggEdit;Object.assign(draft,{start:'2026-09-15T22:00',end:'2026-09-16T00:00'});
  app.controls.coldCache=true;
  app.controls.beforeTransaction=project=>{project.note.concurrent='preserved';};
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,null);
  assert.equal(draft.saving,false);
  assert.equal(app.attempts.length,2);
  assert.equal(app.attempts[0].current,null);
  assert.equal(app.attempts[0].next,null);
  assert.deepEqual(app.server().schedule.s,{
    '2026-09-15|22:00':true,'2026-09-15|22:30':true,'2026-09-15|23:00':true,'2026-09-15|23:30':true
  });
  assert.equal(app.server().config.endDate,'2026-09-30');
  assert.equal(app.server().note.concurrent,'preserved');
  assert.equal(app.commits.length,1);
});

test('editing and deleting an existing rehearsal retry an initial null snapshot against current server data',async()=>{
  for(const action of ['saveAggregateEdit','deleteAggregateEdit']){
    const initial=fixture();initial.schedule={s:{[key('10:00')]:true,[key('10:30')]:true},t:{[key('21:00')]:'e'}};
    const app=harness(initial),draft=app.edit();
    Object.assign(draft,{start:'2026-09-11T12:00',end:'2026-09-11T13:00'});
    app.controls.coldCache=true;
    app.controls.beforeTransaction=project=>{project.note.concurrent=true;};
    await app[action]();
    assert.equal(app.state.aggEdit,null);
    assert.equal(app.attempts.length,2);
    assert.equal(app.attempts[0].next,null);
    assert.equal(app.server().schedule.s?.[key('10:00')],undefined);
    assert.equal(app.server().schedule.s?.[key('10:30')],undefined);
    if(action==='saveAggregateEdit')assert.deepEqual(app.server().schedule.s,{[key('12:00')]:true,[key('12:30')]:true});
    else assert.equal(Object.keys(app.server().schedule.s||{}).length,0);
    assert.deepEqual(app.server().schedule.t,initial.schedule.t);
    assert.equal(app.server().note.concurrent,true);
  }
});

test('a project deleted between the fresh read and transaction is never recreated or reported as success',async()=>{
  for(const action of ['saveAggregateEdit','deleteAggregateEdit']){
    const initial=fixture();initial.schedule.s={[key('10:00')]:true,[key('10:30')]:true};
    const app=harness(initial),draft=action==='saveAggregateEdit'?app.fresh():app.edit();
    if(action==='saveAggregateEdit')Object.assign(draft,{start:'2026-09-11T12:00',end:'2026-09-11T13:00'});
    app.controls.coldCache=true;app.controls.beforeTransaction=()=>app.removeProject();
    await app[action]();
    assert.equal(app.server(),null);
    assert.equal(app.state.aggEdit,draft);
    assert.equal(draft.saving,false);
    assert.ok(draft.error);
    assert.ok(app.messages.includes(draft.error));
    assert.ok(app.messages.every(message=>!/일정을 (추가|수정|삭제)했습니다/.test(message)));
    assert.equal(app.attempts.length,1);
    assert.equal(app.attempts[0].next,null);
  }
});

test('a cold-cache retry still rejects concurrent grid changes and room conflicts',async()=>{
  for(const change of ['grid','conflict']){
    const app=harness(),draft=app.fresh();app.controls.coldCache=true;
    app.controls.beforeTransaction=project=>{
      if(change==='grid')project.config.slotMinutes=60;
      else project.schedule.t={[key('10:30')]:true};
    };
    await app.saveAggregateEdit();
    assert.equal(app.state.aggEdit,draft);
    assert.equal(draft.saving,false);
    assert.match(draft.error,change==='grid'?/시간 단위나 범위/:/일정 충돌/);
    assert.equal(app.attempts.length,2);
    assert.equal(app.attempts[0].next,null);
    assert.equal(app.attempts[1].next,undefined);
    assert.equal(app.commits.length,0);
    assert.equal(app.server().schedule.s,undefined);
  }
});

test('a second modal save is ignored while fresh project data is loading',async()=>{
  const app=harness(),draft=app.fresh();let release;app.controls.gate=new Promise(resolve=>release=resolve);
  const saving=app.saveAggregateEdit();await app.saveAggregateEdit();assert.equal(app.reads.length,1);assert.equal(draft.saving,true);
  release();await saving;assert.equal(app.state.aggEdit,null);assert.equal(app.commits.length,1);
});

test('original overnight keys remain editable in overlapping custom day ranges',async()=>{
  const initial=fixture();initial.config.startHour=8;
  initial.schedule.s={[key('32:00')]:true,[key('32:30')]:true};
  const app=harness(initial);
  app.openAggregateEdit({dataset:{pid:'TEST',sid:'s',start:String(new Date('2026-09-12T08:00').getTime()),end:String(new Date('2026-09-12T09:00').getTime()),ext:'0'}});
  Object.assign(app.state.aggEdit,{start:'2026-09-12T12:00',end:'2026-09-12T13:00'});
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,null);
  assert.deepEqual(app.server().schedule.s,{'2026-09-12|12:00':true,'2026-09-12|12:30':true});
});
