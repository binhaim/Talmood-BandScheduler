import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8')
  .match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/,'');
const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const key=time=>`2026-09-11|${time}`;
function project(){
  return {
    config:{name:'합주',slotMinutes:60,startHour:9,endHour:33,startDate:'2026-09-11',endDate:'2026-09-12',
      people:{a:{name:'A'},b:{name:'B'}},songs:{s:{name:'S'},t:{name:'T'}},
      matrix:{s:{a:true},t:{b:true}},groups:{g:{members:{a:true,b:true}}}},
    avail:{},schedule:{},done:{b:true},ignored:{},note:{keep:true}
  };
}
function appFixture(initial=project()){
  let server=clone(initial);
  const writes=[],reads=[],messages=[],attempts=[],options={};
  const firebase={
    ref:(_,path)=>path,
    get:async path=>{reads.push(path);if(options.getError)throw new Error('offline');return {val:()=>clone(server)};},
    runTransaction:async(path,update,config)=>{
      assert.equal(path,'projects/TEST');
      if(options.beforeTransaction)options.beforeTransaction(server);
      if(options.reject)throw new Error('write rejected');
      const current=options.coldCache?null:clone(server);
      let next=update(current);attempts.push({current:clone(current),next:clone(next)});
      if(next===undefined)return {committed:false,snapshot:{val:()=>clone(server)}};
      if(current===null&&next===null&&server!==null){
        const retry=clone(server);next=update(retry);attempts.push({current:clone(retry),next:clone(next)});
        if(next===undefined)return {committed:false,snapshot:{val:()=>clone(server)}};
      }
      server=clone(next);writes.push({path,config});
      if(options.afterCommit)options.afterCommit();
      return {committed:true,snapshot:{val:()=>clone(server)}};
    },
  };
  const context=vm.createContext({
    document:{getElementById:()=>null},mockFirebase:firebase,mockToast:m=>messages.push(m),
    console:{error(){}},setTimeout,clearTimeout,confirm:()=>true,alert:()=>{},
    localStorage:{getItem:()=>null,setItem:()=>{}}
  });
  vm.runInContext(`${source}\nFB=mockFirebase;render=()=>{};toast=mockToast;
    globalThis.app={state,saveProjectCells,undoProjectCells,changeSlotMinutes,getUndo:()=>projectUndo};`,context);
  const app=context.app;
  Object.assign(app.state,{pid:'TEST',screen:'project',config:clone(initial.config),avail:clone(initial.avail),
    schedule:clone(initial.schedule),done:clone(initial.done),ignored:clone(initial.ignored),me:'a'});
  return {...app,writes,reads,messages,attempts,options,server:()=>clone(server),mutate:fn=>fn(server),removeProject:()=>{server=null;}};
}

test('availability edits and undo are atomic and preserve concurrent untouched fields',async()=>{
  const app=appFixture();
  app.mutate(p=>{p.avail.a={[key('20:00')]:true};p.avail.b={[key('14:00')]:true};p.schedule.t={[key('15:00')]:'e'};});
  assert.equal(await app.saveProjectCells('avail','a',{[key('11:00')]:true,[key('12:00')]:true}),true);
  assert.deepEqual(app.server().avail.a,{[key('20:00')]:true,[key('11:00')]:true,[key('12:00')]:true});
  assert.equal(app.writes.length,1);
  assert.equal(app.writes[0].config.applyLocally,false);
  app.mutate(p=>{p.avail.b[key('16:00')]=true;p.note.new='remote';});
  assert.equal(await app.undoProjectCells(),true);
  assert.deepEqual(app.server().avail.a,{[key('20:00')]:true});
  assert.deepEqual(app.server().avail.b,{[key('14:00')]:true,[key('16:00')]:true});
  assert.equal(app.server().schedule.t[key('15:00')],'e');
  assert.deepEqual(app.server().note,{keep:true,new:'remote'});
  assert.deepEqual(app.reads,['projects/TEST','projects/TEST']);
});

test('undo refuses after 60 → 30 conversion and preserves both converted half-hours',async()=>{
  const app=appFixture();
  assert.equal(await app.saveProjectCells('avail','a',{[key('11:00')]:true}),true);
  assert.equal(await app.changeSlotMinutes(30),true);
  const converted=app.server();
  assert.equal(await app.undoProjectCells(),false);
  assert.deepEqual(app.server(),converted);
  assert.deepEqual(app.server().avail.a,{[key('11:00')]:true,[key('11:30')]:true});
  assert.match(app.messages.at(-1),/시간 단위나 범위가 바뀌어/);
});

test('edits refuse concurrently changed time grids and deleted people or activities',async()=>{
  for(const alter of [p=>{p.config.slotMinutes=30;},p=>{p.config.endDate='2026-09-10';},p=>{delete p.config.people.a;},p=>{delete p.config;}]){
    const app=appFixture();app.options.beforeTransaction=alter;
    assert.equal(await app.saveProjectCells('avail','a',{[key('11:00')]:true}),false);
    assert.equal(app.writes.length,0);
    assert.deepEqual(app.server().avail,{});
  }
  const app=appFixture();app.mutate(p=>delete p.config.songs.s);
  assert.equal(await app.saveProjectCells('schedule','s',{[key('11:00')]:true}),false);
  assert.deepEqual(app.server().schedule,{});
});

test('new unavailable members and conflicting rehearsals are rechecked during schedule commit',async()=>{
  for(const alter of [p=>{p.avail.a={[key('11:00')]:true};},p=>{p.schedule.t={[key('11:00')]:true};}]){
    const app=appFixture();app.options.beforeTransaction=alter;
    assert.equal(await app.saveProjectCells('schedule','s',{[key('11:00')]:true}),false);
    assert.equal(app.writes.length,0);
    assert.equal(app.server().schedule.s,undefined);
  }
  const shared=appFixture();shared.options.beforeTransaction=p=>{p.config.matrix.t.a=true;p.schedule.t={[key('11:00')]:'e'};};
  assert.equal(await shared.saveProjectCells('schedule','s',{[key('11:00')]:'e'}),false);
  const separate=appFixture();separate.options.beforeTransaction=p=>{p.schedule.t={[key('11:00')]:'e'};};
  assert.equal(await separate.saveProjectCells('schedule','s',{[key('11:00')]:'e'}),true);
});

test('undo does not restore deleted activity, overwrite changed values, or create a new room conflict',async()=>{
  const p=project();p.schedule.s={[key('11:00')]:true};
  for(const alter of [v=>{delete v.config.songs.s;},v=>{v.schedule.s={[key('11:00')]:'e'};},v=>{v.schedule.t={[key('11:00')]:true};}]){
    const app=appFixture(p);
    assert.equal(await app.saveProjectCells('schedule','s',{[key('11:00')]:null}),true);
    app.mutate(alter);const changed=app.server();
    assert.equal(await app.undoProjectCells(),false);
    assert.deepEqual(app.server(),changed);
  }
});

test('stale touched values and network failure never overwrite data',async()=>{
  const stale=appFixture();stale.mutate(p=>{p.avail.a={[key('11:00')]:true};});
  assert.equal(await stale.saveProjectCells('avail','a',{[key('11:00')]:true}),false);
  assert.equal(stale.writes.length,0);
  for(const flag of ['reject','getError']){
    const app=appFixture();app.options[flag]=true;const before=app.server();
    assert.equal(await app.saveProjectCells('avail','a',{[key('11:00')]:true}),false);
    assert.deepEqual(app.server(),before);
    assert.deepEqual(clone(app.state.avail),{});
    assert.equal(app.state.projectWriting,false);
  }
});

test('availability and schedule saves and undo retry cold-cache null without changing unrelated data',async()=>{
  for(const [kind,id] of [['avail','a'],['schedule','s']]){
    const app=appFixture();app.options.coldCache=true;
    app.options.beforeTransaction=p=>{p.avail.b={[key('14:00')]:true};p.schedule.t={[key('20:00')]:'e'};p.note.remote=true;};
    assert.equal(await app.saveProjectCells(kind,id,{[key('11:00')]:true}),true);
    assert.equal(app.server()[kind][id][key('11:00')],true);
    assert.equal(app.attempts.length,2);
    assert.equal(app.attempts[0].current,null);assert.equal(app.attempts[0].next,null);
    assert.equal(await app.undoProjectCells(),true);
    assert.equal(app.server()[kind][id]?.[key('11:00')],undefined);
    assert.equal(app.attempts.length,4);assert.equal(app.attempts[2].next,null);
    assert.deepEqual(app.server().avail.b,{[key('14:00')]:true});
    assert.deepEqual(app.server().schedule.t,{[key('20:00')]:'e'});
    assert.deepEqual(app.server().note,{keep:true,remote:true});
    assert.equal(app.getUndo(),null);
  }
});

test('save and undo never recreate a project deleted after get or report its null commit as success',async()=>{
  for(const [kind,id] of [['avail','a'],['schedule','s']])for(const undo of [false,true]){
    const app=appFixture();
    if(undo)assert.equal(await app.saveProjectCells(kind,id,{[key('11:00')]:true}),true);
    const before={config:clone(app.state.config),avail:clone(app.state.avail),schedule:clone(app.state.schedule)},operation=app.getUndo();
    app.messages.length=0;app.attempts.length=0;
    app.options.coldCache=true;app.options.beforeTransaction=()=>app.removeProject();
    assert.equal(undo?await app.undoProjectCells():await app.saveProjectCells(kind,id,{[key('11:00')]:true}),false);
    assert.equal(app.server(),null);
    assert.deepEqual({config:clone(app.state.config),avail:clone(app.state.avail),schedule:clone(app.state.schedule)},before);
    assert.equal(app.getUndo(),operation);
    assert.equal(app.state.projectWriting,false);
    assert.equal(app.attempts.length,1);assert.equal(app.attempts[0].next,null);
    assert.ok(app.messages.every(message=>!/칸을 저장했습니다|마지막 작업을 되돌렸습니다/.test(message)));
  }
});

test('availability preview and another selected member cannot save or undo someone else’s cells',async()=>{
  const app=appFixture();app.state.previewMember='b';
  assert.equal(await app.saveProjectCells('avail','a',{[key('11:00')]:true}),false);
  app.state.previewMember=null;
  assert.equal(await app.saveProjectCells('avail','b',{[key('11:00')]:true}),false);
  assert.equal(await app.saveProjectCells('avail','a',{[key('11:00')]:true}),true);
  app.state.me='b';
  assert.equal(await app.undoProjectCells(),false);
  app.state.me='a';app.state.previewMember='b';
  assert.equal(await app.undoProjectCells(),false);
  assert.ok(app.server().avail.a[key('11:00')]);
});

test('project navigation during save or undo does not overwrite the new project UI state',async()=>{
  for(const undo of [false,true]){
    const app=appFixture();
    if(undo)await app.saveProjectCells('avail','a',{[key('11:00')]:true});
    app.options.afterCommit=()=>{app.state.pid='OTHER';app.state.avail={other:{keep:true}};};
    assert.equal(undo?await app.undoProjectCells():await app.saveProjectCells('avail','a',{[key('11:00')]:true}),true);
    assert.deepEqual(clone(app.state.avail),{other:{keep:true}});
  }
});
