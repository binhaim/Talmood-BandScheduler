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
  // 프로젝트 전체나 그 아래 한 자리를 읽고 쓴다. 진짜 데이터베이스처럼 빈 자리는 남지 않는다
  const empty=v=>v==null||typeof v==='object'&&Object.values(v).every(empty);
  const at=path=>{assert.match(path,/^projects\/TEST(\/|$)/);return path.split('/').slice(2);};
  const read=path=>clone(at(path).reduce((v,k)=>v?.[k]??null,server));
  const write=(path,value)=>{
    const keys=at(path),last=keys.pop();
    if(last===undefined)server=clone(value);
    else{server||={};const box=keys.reduce((v,k)=>v[k]||={},server);if(empty(value))delete box[last];else box[last]=clone(value);}
    if(empty(server))server=null;
  };
  const firebase={
    ref:(_,path)=>path,
    get:async path=>{reads.push(path);if(options.getError)throw new Error('offline');const value=read(path);return {val:()=>value};},
    runTransaction:async(path,update,config)=>{
      if(options.gate)await options.gate;
      if(options.beforeTransaction)options.beforeTransaction(server);
      if(options.reject)throw new Error('write rejected');
      const result=committed=>{const value=read(path);return {committed,snapshot:{val:()=>value}};};
      const current=options.coldCache?null:read(path);
      let next=update(clone(current));attempts.push({current,next:clone(next)});
      if(next===undefined)return result(false);
      if(current===null&&read(path)!==null){
        const retry=read(path);next=update(clone(retry));attempts.push({current:retry,next:clone(next)});
        if(next===undefined)return result(false);
      }
      write(path,next);writes.push({path,config});
      if(options.afterCommit)options.afterCommit();
      return result(true);
    },
  };
  const context=vm.createContext({
    document:{getElementById:()=>null},mockFirebase:firebase,mockToast:m=>messages.push(m),
    console:{error(){}},setTimeout,clearTimeout,confirm:()=>true,alert:()=>{},
    localStorage:{getItem:()=>null,setItem:()=>{}}
  });
  vm.runInContext(`${source}\nFB=mockFirebase;render=()=>{};toast=mockToast;
    globalThis.app={state,saveProjectCells,undoProjectCells,drawUnsent,changeSlotMinutes,getUndo:()=>projectUndo};`,context);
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
  // 한 칸을 적자고 프로젝트를 통째로 올리지 않는다
  assert.deepEqual(app.writes.map(w=>w.path),['projects/TEST/avail/a','projects/TEST/avail/a']);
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
    assert.deepEqual(app.server().avail,{});           // 쓰는 사이 바뀌었으면 쓴 것을 도로 거둔다
    assert.ok(app.messages.every(message=>!/저장했습니다/.test(message)));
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
    app.options.beforeTransaction=p=>{p.avail.b={[key('14:00')]:true};p.schedule.t={[key('20:00')]:'e'};p.note.remote=true;(p[kind][id]||={})[key('21:00')]=true;};
    assert.equal(await app.saveProjectCells(kind,id,{[key('11:00')]:true}),true);
    assert.deepEqual(app.server()[kind][id],{[key('11:00')]:true,[key('21:00')]:true});
    assert.equal(app.attempts.length,2);
    assert.equal(app.attempts[0].current,null);
    assert.equal(await app.undoProjectCells(),true);
    assert.deepEqual(app.server()[kind][id],{[key('21:00')]:true});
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
    if(kind==='schedule'){assert.equal(app.attempts.length,1);assert.equal(app.attempts[0].next,null);}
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

test('quick strokes on a slow connection are drawn at once, survive remote updates, and are all saved in order',async()=>{
  const app=appFixture();let open;app.options.gate=new Promise(r=>{open=r;});
  const strokes=['11:00','12:00','13:00','14:00'].map(time=>app.saveProjectCells('avail','a',{[key(time)]:true},{quick:true}));
  const erased=app.saveProjectCells('avail','a',{[key('12:00')]:null},{quick:true});
  assert.deepEqual(clone(app.state.avail.a),{[key('11:00')]:true,[key('13:00')]:true,[key('14:00')]:true});
  assert.deepEqual(app.server().avail,{});
  // 그 사이 다른 사람이 바꾼 내용이 들어와도 아직 저장하지 못한 칸이 지워져 보이지 않는다
  app.state.avail={b:{[key('20:00')]:true}};app.drawUnsent();
  assert.deepEqual(clone(app.state.avail),{a:{[key('11:00')]:true,[key('13:00')]:true,[key('14:00')]:true},b:{[key('20:00')]:true}});
  open();
  assert.deepEqual(await Promise.all([...strokes,erased]),[true,true,true,true,true]);
  assert.deepEqual(app.server().avail.a,{[key('11:00')]:true,[key('13:00')]:true,[key('14:00')]:true});
  assert.equal(app.writes.length,5);assert.equal(app.state.projectWriting,false);
});

test('a later overlapping stroke takes over the cells that a failed stroke left behind',async()=>{
  const app=appFixture();let fail=true;Object.defineProperty(app.options,'reject',{get:()=>{const now=fail;fail=false;return now;}});
  const first=app.saveProjectCells('avail','a',{[key('10:00')]:true,[key('11:00')]:true},{quick:true,message:'첫째'}),second=app.saveProjectCells('avail','a',{[key('11:00')]:true,[key('12:00')]:true},{quick:true,message:'둘째'});
  assert.equal(await first,false);assert.equal(await second,true);await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(app.server().avail.a,{[key('11:00')]:true,[key('12:00')]:true});assert.deepEqual(clone(app.state.avail.a),app.server().avail.a);
  assert.match(app.messages.at(-1),/앞의 것은 저장하지 못했습니다\. 둘째/);
  assert.equal(await app.undoProjectCells(),true);assert.deepEqual(Object.keys(app.server().avail.a||{}),[]);
});

test('a failed stroke is taken off the screen and does not take the next one with it',async()=>{
  const app=appFixture();app.mutate(p=>{p.avail.a={[key('20:00')]:true};});app.state.avail={a:{[key('20:00')]:true}};
  let fail=true;Object.defineProperty(app.options,'reject',{get:()=>{const now=fail;fail=false;return now;}});
  const first=app.saveProjectCells('avail','a',{[key('11:00')]:true,[key('12:00')]:true},{quick:true}),second=app.saveProjectCells('avail','a',{[key('12:00')]:null,[key('13:00')]:true},{quick:true});
  assert.equal(await first,false);assert.match(app.messages.at(-1),/저장하지 못했습니다/);
  assert.equal(await second,true);await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(app.server().avail.a,{[key('13:00')]:true,[key('20:00')]:true});
  assert.deepEqual(clone(app.state.avail.a),app.server().avail.a);
});
