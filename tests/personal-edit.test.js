import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/,'');
const plain=value=>JSON.parse(JSON.stringify(value));
const clone=value=>structuredClone(value);
function setPath(data,path,value){
  const bits=path.split('/'),last=bits.pop();let at=data;
  for(const bit of bits)at=at[bit]||(at[bit]={});
  if(value===null)delete at[last];else at[last]=clone(value);
}
function createApp(board={}){
  const writes=[],transactions=[],messages=[],elements={},storage=new Map(),control={fail:false,gate:null,beforeWrite:null,beforeTransaction:null};
  const database={roomBoard:clone(board)};
  const context=vm.createContext({
    document:{getElementById:id=>elements[id]||null},window:{matchMedia:()=>({matches:true})},console:{error(){}},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
    confirm:()=>true,setTimeout:(fn,ms)=>setTimeout(fn,ms),mockToast:message=>messages.push(message),mockFirebase:{
      ref:(_db,path='')=>path,get:async path=>({val:()=>{
        const parts=path.split('/');return clone(parts.reduce((data,key)=>data?.[key],database)||{});
      }}),
      update:async(path,updates)=>{
        writes.push({path,updates:plain(updates)});
        if(control.gate)await control.gate;
        if(control.fail)throw new Error('offline');
        control.beforeWrite?.(database);
        for(const [key,value] of Object.entries(updates))setPath(database,path?`${path}/${key}`:key,value);
      },
      runTransaction:async(path,fn)=>{
        transactions.push(path);
        if(control.gate)await control.gate;
        if(control.fail)throw new Error('offline');
        control.beforeTransaction?.(database);
        const value=path.split('/').reduce((data,key)=>data?.[key],database);
        const result=fn(clone(value));
        if(result===undefined)return {committed:false,snapshot:{val:()=>clone(value)}};
        setPath(database,path,result);return {committed:true,snapshot:{val:()=>clone(result)}};
      },
    },
  });
  vm.runInContext(`${source}\nFB=mockFirebase;render=()=>{};doRender=()=>{};paintQuick=()=>{};toast=mockToast;globalThis.app={
    state,openQuickAdd,rosterChanged,viewAggregateEdit,syncAggregateEditDraft,
    openPersonalEdit,handlePersonalChange,saveAggregateEdit,deleteAggregateEdit,bdCommitActions,movePractice,bdUndo,bdMonthPersonal
  };`,context);
  const app=context.app;
  Object.assign(app.state,{screen:'landing',aggMonth:'2026-09',allSched:{},index:{},roomBoardData:clone(board)});
  return {...app,writes,transactions,messages,elements,control,database,storage};
}
function project(app,pid,overrides={}){
  app.state.index[pid]={name:pid};
  app.state.allSched[pid]={config:{name:pid,startDate:'2026-09-01',endDate:'2026-09-30',startHour:9,endHour:33,slotMinutes:30,
    songs:{song:{name:'노래'}},people:{},matrix:{},...overrides},schedule:{}};
  app.database.projects=app.database.projects||{};app.database.projects[pid]=clone(app.state.allSched[pid]);
}
function personalDraft(app,{date='2026-09-11',from=1200,to=1290,name='가람',col='d'}={}){
  app.state.members={m1:{name,tier:'main',part:col}};app.rosterChanged();
  app.openQuickAdd({date,min:from,col});Object.assign(app.state.aggEdit,{people:['m1'],to});
}
function editEvent(app,col='d',from=1200,to=1260){
  app.openPersonalEdit({dataset:{srcDate:'2026-09-11',col,startMin:String(from),endMin:String(to)}});
}

test('every personal input including a cleared date is captured without replacing the draft',()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{가람:1}}}});editEvent(app,'d',1200,1230);const draft=app.state.aggEdit;
  Object.assign(app.elements,{aggPName:{value:'한글 작성 중'},aggPCol:{value:'g'},aggPDate:{value:''},aggPFrom:{value:'1710'},aggPTo:{value:'1800'}});
  app.syncAggregateEditDraft();
  assert.equal(app.state.aggEdit,draft);
  assert.deepEqual([draft.pName,draft.pCol,draft.pDate,draft.pFrom,draft.pTo],['한글 작성 중','g','',1710,1800]);
});

test('failed personal range save is one atomic write, retains form, and retries without phantom slots',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{동료:7}}}});personalDraft(app);const draft=app.state.aggEdit;
  app.control.fail=true;await app.saveAggregateEdit();
  assert.equal(app.writes.length,1);assert.equal(Object.keys(app.writes[0].updates).length,3);
  assert.equal(app.state.aggEdit,draft);assert.deepEqual(plain(draft.people),['m1']);assert.equal(draft.saving,false);
  assert.match(draft.error,/저장하지 못했습니다/);assert.deepEqual(plain(app.state.roomBoardData),{'2026-09-11':{d:{'20:00':{동료:7}}}});
  assert.ok(app.messages.every(message=>!/적었습니다/.test(message)));
  app.control.fail=false;await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,null);assert.equal(app.state.roomBoardData['2026-09-11'].d['20:00'].동료,7);
  for(const t of ['20:00','20:30','21:00'])assert.ok(app.state.roomBoardData['2026-09-11'].d[t].가람);
});

test('duplicate save attempts are ignored until the first server acknowledgement',async()=>{
  const app=createApp();personalDraft(app);let resolve;
  app.control.gate=new Promise(done=>resolve=done);
  const pending=app.saveAggregateEdit();assert.equal(app.state.aggEdit.saving,true);
  await app.saveAggregateEdit();assert.equal(app.writes.length,1);assert.equal(app.messages.length,0);
  assert.deepEqual(plain(app.state.roomBoardData),{});
  resolve();await pending;assert.equal(app.state.aggEdit,null);assert.equal(app.writes.length,1);
});

test('shared event requires explicit person selection, moves only that person and preserves destination occupants',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3,나래:4}},g:{'22:00':{동료:5}}}});
  editEvent(app);assert.equal(app.state.aggEdit.originalName,'');assert.match(app.viewAggregateEdit(),/수정할 사람/);
  await app.saveAggregateEdit();assert.equal(app.writes.length,0);
  app.handlePersonalChange({id:'aggPersonChoice',value:'나래'});
  Object.assign(app.state.aggEdit,{pCol:'g',pFrom:1320,pTo:1380});
  await app.saveAggregateEdit();assert.equal(app.transactions.length,1);assert.equal(app.state.aggEdit,null);
  const board=plain(app.state.roomBoardData['2026-09-11']);
  assert.deepEqual(board.d,{'20:00':{가람:1},'20:30':{가람:3}});assert.equal(board.g['22:00'].동료,5);
  assert.ok(board.g['22:00'].나래);assert.ok(board.g['22:30'].나래);
  assert.equal(app.writes.length,0,'editing uses a guarded transaction');
});

test('personal deletion failure retains selection; successful delete keeps cooccupants and can be undone',async()=>{
  const original={'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3,나래:4}}}};
  const app=createApp(original);editEvent(app);app.handlePersonalChange({id:'aggPersonChoice',value:'가람'});
  const draft=app.state.aggEdit;app.control.fail=true;await app.deleteAggregateEdit();
  assert.equal(app.state.aggEdit,draft);assert.deepEqual(plain(app.state.roomBoardData),original);
  app.control.fail=false;await app.deleteAggregateEdit();assert.equal(app.state.aggEdit,null);
  assert.deepEqual(plain(app.state.roomBoardData['2026-09-11'].d),{'20:00':{나래:2},'20:30':{나래:4}});
  assert.equal(await app.bdUndo(),true);assert.deepEqual(plain(app.state.roomBoardData),original);
});

test('legacy cells normalize with guarded patches and undo preserves someone added concurrently',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{name:'가람',ts:10,나래:20}}}});
  app.control.beforeTransaction=db=>{db.roomBoard['2026-09-11'].d['20:00'].새사람=30;};
  assert.equal(await app.bdCommitActions('2026-09-11','d',['20:00'],'가람','remove'),1);
  assert.equal(app.transactions.length,1);assert.equal(app.writes.length,0);
  assert.deepEqual(plain(app.state.roomBoardData['2026-09-11'].d['20:00']),{나래:20,새사람:30});
  assert.equal(await app.bdUndo(),true);
  assert.deepEqual(plain(app.state.roomBoardData['2026-09-11'].d['20:00']),{name:'가람',ts:10,나래:20,새사람:30});
});

test('eraser range is atomic and undo refuses to overwrite a later edit of a touched name',async()=>{
  const board={'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3}}}};
  const app=createApp(board);app.control.fail=true;
  assert.equal(await app.bdCommitActions('2026-09-11','d',['20:00','20:30'],'','wipe'),0);
  assert.deepEqual(plain(app.state.roomBoardData),board);assert.equal(app.writes.length,1);
  app.control.fail=false;assert.equal(await app.bdCommitActions('2026-09-11','d',['20:00','20:30'],'','wipe'),2);
  app.database.roomBoard['2026-09-11'].d['20:00'].가람=99;
  assert.equal(await app.bdUndo(),false);assert.equal(app.database.roomBoard['2026-09-11'].d['20:00'].가람,99);
  assert.equal(app.database.roomBoard['2026-09-11'].d['20:00'].나래,undefined);
  assert.equal(app.state.bdBusy,false);
});

test('rehearsal save and delete failures keep the editable draft and server success is required',async()=>{
  const app=createApp();project(app,'A');
  const draft=app.state.aggEdit={isNew:true,pid:'A',sid:'song',start:'2026-09-11T20:00',end:'2026-09-11T20:30',ext:false};
  app.control.fail=true;await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,draft);assert.equal(draft.saving,false);assert.match(draft.error,/저장하지/);
  assert.ok(app.messages.every(message=>!/추가했습니다/.test(message)));
  app.control.fail=false;await app.saveAggregateEdit();assert.equal(app.state.aggEdit,null);
  app.state.allSched.A.schedule.song={'2026-09-11|20:00':true};
  app.state.aggEdit={pid:'A',sid:'song',originalSid:'song',start:'2026-09-11T20:00',end:'2026-09-11T20:30',
    originalStart:new Date('2026-09-11T20:00').getTime(),originalEnd:new Date('2026-09-11T20:30').getTime(),originalExt:false,ext:false};
  const editing=app.state.aggEdit;app.control.fail=true;await app.deleteAggregateEdit();
  assert.equal(app.state.aggEdit,editing);assert.equal(editing.saving,false);assert.match(editing.error,/삭제하지/);
  app.control.fail=false;await app.deleteAggregateEdit();assert.equal(app.state.aggEdit,null);
});

test('a stale source slot blocks both edit and delete instead of moving a partial range',async()=>{
  for(const action of ['saveAggregateEdit','deleteAggregateEdit']){
    const app=createApp({'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3,나래:4}}}});
    editEvent(app);app.handlePersonalChange({id:'aggPersonChoice',value:'가람'});
    Object.assign(app.state.aggEdit,{pFrom:1320,pTo:1380});const draft=app.state.aggEdit;
    delete app.state.roomBoardData['2026-09-11'].d['20:30'].가람;
    delete app.database.roomBoard['2026-09-11'].d['20:30'].가람;
    const before=clone(app.database);await app[action]();
    assert.equal(app.state.aggEdit,draft);assert.match(draft.error,/원본.*변경/);
    assert.deepEqual(app.database,before);assert.equal(app.transactions.length,0);assert.equal(app.writes.length,0);
  }
});

test('a source changed after validation aborts the edit transaction and preserves the complete draft',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{가람:1},'20:30':{가람:3}}}});
  editEvent(app);Object.assign(app.state.aggEdit,{pFrom:1320,pTo:1380});const draft=app.state.aggEdit;
  app.control.beforeTransaction=db=>{db.roomBoard['2026-09-11'].d['20:30'].가람=99;};
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit,draft);assert.equal(draft.pFrom,1320);assert.equal(draft.saving,false);
  assert.match(draft.error,/변경/);assert.equal(app.database.roomBoard['2026-09-11'].d['20:00'].가람,1);
  assert.equal(app.database.roomBoard['2026-09-11'].d['20:30'].가람,99);
  assert.equal(app.database.roomBoard['2026-09-11'].d['22:00'],undefined);
});

test('renaming one occupant preserves roommates including changes received during the save',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3,나래:4}}}});
  editEvent(app);app.handlePersonalChange({id:'aggPersonChoice',value:'가람'});app.state.aggEdit.pName='다온';
  app.control.beforeTransaction=db=>{
    db.roomBoard['2026-09-11'].d['20:00'].나래=22;
    db.roomBoard['2026-09-11'].d['20:30'].새사람=40;
  };
  await app.saveAggregateEdit();assert.equal(app.state.aggEdit,null);
  const board=app.database.roomBoard['2026-09-11'].d;
  assert.equal(board['20:00'].가람,undefined);assert.ok(board['20:00'].다온);assert.equal(board['20:00'].나래,22);
  assert.equal(board['20:30'].가람,undefined);assert.ok(board['20:30'].다온);assert.equal(board['20:30'].나래,4);assert.equal(board['20:30'].새사람,40);
  assert.equal(await app.bdUndo(),true);assert.equal(app.database.roomBoard['2026-09-11'].d['20:00'].가람,1);
  assert.equal(app.database.roomBoard['2026-09-11'].d['20:00'].나래,22);
});

test('renaming into an existing occupant is rejected rather than merging two people',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3,나래:4}}}});
  editEvent(app);app.handlePersonalChange({id:'aggPersonChoice',value:'가람'});app.state.aggEdit.pName='나래';
  const before=clone(app.database);await app.saveAggregateEdit();
  assert.ok(app.state.aggEdit);assert.match(app.state.aggEdit.error,/같은 이름/);
  assert.deepEqual(app.database,before);assert.equal(app.transactions.length,0);
});

test('a partially overlapping move keeps shared slots and other occupants, and undo restores exact original timestamps',async()=>{
  const original={'2026-09-11':{d:{'20:00':{가람:1,나래:2},'20:30':{가람:3,나래:4},'21:00':{동료:5}}}};
  const app=createApp(original);editEvent(app);app.handlePersonalChange({id:'aggPersonChoice',value:'가람'});
  Object.assign(app.state.aggEdit,{pFrom:1230,pTo:1290});await app.saveAggregateEdit();
  const board=app.database.roomBoard['2026-09-11'].d;
  assert.deepEqual(board['20:00'],{나래:2});assert.deepEqual(board['20:30'],{가람:3,나래:4});
  assert.equal(board['21:00'].동료,5);assert.ok(board['21:00'].가람);
  assert.equal(await app.bdUndo(),true);assert.deepEqual(app.database.roomBoard,original);
});

test('legacy slot identity changed concurrently is never erased under the old name',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{name:'가람',ts:1}}}});
  app.control.beforeTransaction=db=>{db.roomBoard['2026-09-11'].d['20:00']={name:'나래',ts:2};};
  const count=await app.bdCommitActions('2026-09-11','d',['20:00'],'가람','remove');
  assert.equal(count,0);assert.deepEqual(app.database.roomBoard['2026-09-11'].d['20:00'],{name:'나래',ts:2});
  assert.match(app.state.bdError,/변경/);assert.equal(app.state.bdBusy,false);
});

test('undo never duplicates a legacy occupant that was re-added in the modern format',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{name:'가람',ts:1,나래:2}}}});
  await app.bdCommitActions('2026-09-11','d',['20:00'],'가람','remove');
  app.database.roomBoard['2026-09-11'].d['20:00'].가람=99;
  assert.equal(await app.bdUndo(),false);
  assert.deepEqual(app.database.roomBoard['2026-09-11'].d['20:00'],{가람:99,나래:2});
});

test('a stroke or a move made while another save is running waits its turn instead of vanishing',async()=>{
  const app=createApp({'2026-09-11':{d:{'20:00':{가람:1},'20:30':{가람:1}}}});let open;app.control.gate=new Promise(done=>{open=done;});
  const tap=app.bdCommitActions('2026-09-11','g',['18:00'],'가람','add'),stroke=app.bdCommitActions('2026-09-11','b',['18:00','18:30'],'가람','add');
  const block={kind:'per',col:'d',names:['가람'],dur:60,src:{date:'2026-09-11',from:1200,to:1260}},move=app.movePractice(block,new Date('2026-09-11T22:00:00').getTime(),'옮김');
  assert.equal(app.writes.length+app.transactions.length,1,'한 번에 하나씩 저장한다');app.control.gate=null;open();
  assert.deepEqual([await tap,await stroke,await move],[1,2,true]);
  const day=app.database.roomBoard['2026-09-11'],mine=col=>Object.keys(day[col]).filter(time=>day[col][time].가람);
  assert.deepEqual([mine('g'),mine('b'),mine('d')],[['18:00'],['18:00','18:30'],['22:00','22:30']]);assert.equal(app.state.bdBusy,false);
});
