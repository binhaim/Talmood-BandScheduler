// 게스트에게 열어 둔 자리(open, gate, guest)를 바깥에서 두드려 본다. 로컬 에뮬레이터에서만 돈다
import assert from 'node:assert/strict';
import { SAMPLE_KEY as KEY } from './preview-server.mjs';

const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST, ns = 'demo-talmood-tests', NOW = { '.sv': 'timestamp' }, OTHER = 'otherotherotherotherother2';
assert.match(host || '', /^(127\.0\.0\.1|localhost):\d+$/, 'Run with npm run test:firebase');
const url=(p,more='')=>`http://${host}/${p}.json?ns=${ns}-default-rtdb${more}`;
const call=(m,p,b,h={})=>fetch(url(p),{method:m,headers:h,...(b===undefined?{}:{body:JSON.stringify(b)})}).then(async r=>({s:r.status,t:await r.text()}));
const admin=(p,v)=>call('PUT',p,v,{Authorization:'Bearer owner'}).then(r=>assert.equal(r.s,200,p+r.t));
const patch=b=>call('PATCH','',b).then(r=>r.s),put=(p,b)=>call('PUT',p,b).then(r=>r.s),get=p=>call('GET',p).then(r=>[r.s,r.t]);
await admin(`keys/${KEY}`,'rw');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// 부원: 열쇠로 한 번에
assert.equal(await patch({gate:KEY,[`b/${KEY}/open`]:NOW,'open/who/m1':'g','open/club':'[]','open/play/at/m1':'1,2,r,idle,0'}),200,'부원은 공개 사본을 쓴다');
await wait(5);
assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/play/at/m1':'3,2,r,idle,0'}),200,'gate가 이미 있으면 도장만으로도 된다');
await wait(5);
assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/play/at/m1':null}),200,'지우기');
assert.deepEqual(await get('open/club'),[200,'"[]"']);
// 바깥: 무엇을 해도 안 된다
const no=[
 {'open/club':'x'},{'open':null},{'open/play/at/m1':'1,2,r,idle,0'},{gate:KEY.replace('s','t'),'open/club':'x'},{gate:OTHER,[`b/${OTHER}/open`]:NOW,'open/club':'x'},{gate:null,'open/club':'x'},{gate:null},{gate:OTHER},{gate:''},{gate:{a:1}},{gate:true},
 {gate:'keys','open/club':'x'},{gate:`${KEY}/x`,'open/club':'x'},{'keys/abc':'rw'},{[`keys/${OTHER}`]:'rw',gate:OTHER,[`b/${OTHER}/open`]:NOW,'open/club':'x'},{'b/x/open':NOW,'open/club':'x'},{'open/other':'x'},{'open/who/m1':'g'},
];
for(const b of no)assert.equal(await patch(b),401,JSON.stringify(b));
for(const p of ['open','open/club','open/play','gate','guest','b','keys',''])for(const m of ['PUT','PATCH','POST','DELETE'])assert.equal((await call(m,p,m==='DELETE'?undefined:{x:1})).s,401,m+' '+p);
for(const p of ['gate','b','keys','',`b/${OTHER}/open`])assert.equal((await get(p))[0],401,'읽기 '+p);
// 열쇠를 알아도 도장 없이, 또는 잘못된 도장으로는 못 쓴다
for(const b of [{'open/club':'y'},{[`b/${KEY}/open`]:1,'open/club':'y'},{[`b/${KEY}/open`]:Date.now(),'open/club':'y'},{[`b/${KEY}/open`]:NOW,'open/what':'y'},{[`b/${KEY}/open`]:NOW,'open/club':5},{[`b/${KEY}/open`]:NOW,'open/who/m1':'가람'},{[`b/${KEY}/open`]:NOW,'open/play/art/a1':{kind:'prop',name:'이름',px:'x'}},{[`b/${KEY}/open`]:NOW,'open/play/say/m1':'안녕'},{[`b/${KEY}/open`]:NOW,'open/play/intro/m1':{text:'안녕'}},{[`b/${KEY}/open`]:NOW,'open/play/ice/i0101':{gen:1,name:'고드름'}}])assert.equal(await patch(b),401,JSON.stringify(b));
// 말풍선은 글과 때만
for(const [v,s] of [[{text:'한 곡만 더!',ts:1788933600000},200],[{text:'가'.repeat(60),ts:1},200],[{text:'가'.repeat(61),ts:1},401],[{text:'',ts:1},401],[{text:'안녕'},401],[{text:'안녕',ts:'1'},401],[{text:'안녕',ts:1,name:'가람'},401],[null,200]]){await wait(5);assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/play/say/m1':v}),s,'말풍선 '+JSON.stringify(v));}
assert.equal(await patch({'open/play/say/m1':{text:'안녕',ts:1}}),401,'바깥에서는 말하지 못한다');
for(const [v,s] of [['drum=808;keys=piano;',200],['drum=can;bass=synth;guitar=wah;keys=strings;mic=growl;',200],['drum=arcade;',401],['가람',401],['drum=808;가람',401],['keys=piano;drum=808;',401],['',401],[7,401],[{drum:'808'},401],[null,200]]){await wait(5);assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/play/tone/m1':v}),s,'악기 소리 '+JSON.stringify(v));}
assert.equal(await patch({'open/play/tone/m1':'drum=808;'}),401,'바깥에서는 소리를 바꾸지 못한다');
// 게스트 자리
const g=(at='100,200,r,idle,0,s29712345',u='abcd1234',t=NOW)=>({u,at,t});
assert.equal(await put('guest/g0',g()),200);assert.equal(await put('guest/g0',g('101,200,r,walk,0,s29712345')),401,'너무 잦다');await wait(80);
assert.equal(await put('guest/g0',g('101,200,r,walk,0,s29712345')),200);await wait(80);assert.equal(await put('guest/g0',g('101,200,r,dance,0,s29712345')),200);await wait(80);
assert.equal(await put('guest/g0',g('1,2,r,idle,0,s29712345','zzzz9999')),401,'남의 자리');assert.equal(await put('guest/g0',null),401,'지우지는 못한다');
assert.equal(await put('guest/g0',{u:'abcd1234',t:NOW}),200,'나갔다');await wait(80);assert.equal(await put('guest/g0',g('5,5,l,idle,0,c29712345','zzzz9999')),200,'나간 자리는 바로 다음 사람이 쓴다');await wait(80);assert.equal(await put('guest/g0',{u:'abcd1234',t:NOW}),401,'앞사람이 뒤늦게 비우지 못한다');
for(const [p,v] of [['guest/g20',g()],['guest/x',g()],['guest/g1',g('<b>안녕</b>')],['guest/g1',g('1,2,r,say,0,s1')],['guest/g1',g('1,2,r,bump,0,s1')],['guest/g1',{...g(),hit:'drum,9,1'}],['guest/g1',{...g(),hit:'<b>'}],['guest/g0/at','9,9,l,walk,0,s1'],['guest/g0/at',null],['guest/fx',null],['guest/bug',null],['guest/g1',g('1,2,r,idle,0')],['guest/g1',g(undefined,'짧은것')],['guest/g1',g(undefined,'abcd12345')],['guest/g1',g(undefined,undefined,1)],['guest/g1',{...g(),say:'욕'}],['guest/g1','x'],['guest/g1',{at:g().at,t:NOW}],['guest',{g1:g()}],['guest/g1',g('1'.repeat(30)+',2,r,idle,0,s1')]])assert.equal(await put(p,v),401,p+JSON.stringify(v));
assert.equal(await patch({'guest/g2':g('-75,300,l,walk,3,s29712345'),'guest/g3':g()}),200);
await wait(80);assert.equal(await put('guest/g2',{...g('200,131,r,play,3,c29712345'),hit:'drum,1,7'}),200,'치면서 연주한다');
// 딸린 값에 쓰레기를 넣지 못한다. 막지 않으면 놀이터를 연 부원이 모두 그것을 받는다
const junk={'.priority':'x'.repeat(50)};await wait(80);
for(const [p,v] of [['guest/g6',{...g(),...junk}],['guest/g6',{...g(),at:{'.value':g().at,...junk}}],['guest/g6',{...g(),u:{'.value':'abcd1234',...junk}}],['guest/fx',{v:'fire,1788933600000,5',t:NOW,...junk}],['guest/fx',{v:{'.value':'fire,1788933600000,5',...junk},t:NOW}],['guest/bug',{w:Math.floor(Date.now()/330000),t:NOW,...junk}],['guest/g6/at/.priority','x'],['guest/fx/.priority','x'],['guest/.priority','x']])assert.equal(await put(p,v),401,'딸린 값 '+p);
for(const b of [{'gate/.priority':'x'},{'open/.priority':'x'},{gate:{'.value':KEY,...junk}}])assert.equal(await patch(b),401,JSON.stringify(b).slice(0,60));
// 다 같이 하는 것은 앞의 것이 끝나야 다시 된다
const fx=(v,t=NOW)=>put('guest/fx',{v,t});for(const v of ['say,1788933600000,5','fire','fire,1,2,3','fire,x,1',5,'fire,'+'1'.repeat(30)+',1'])assert.equal(await fx(v),401,v);assert.equal(await fx('fire,1788933600000,5',1),401);
assert.equal(await fx('fire,1788933600000,5'),200);await wait(100);assert.equal(await fx('smoke,1788933600000,6'),401,'너무 잦다');await admin('guest/fx',{v:'fire,1788933600000,5',t:Date.now()-2600});assert.equal(await fx('pit,1788933600000,7'),200);await admin('guest/fx',{v:'pit,1788933600000,7',t:Date.now()-9000});assert.equal(await fx('fire,1788933600000,8'),401,'모쉬핏이 끝나지 않았다');await admin('guest/fx',{v:'pit,1788933600000,7',t:Date.now()-11100});assert.equal(await fx('wall,1788933600000,9'),200);await admin('guest/fx',{v:'pit,1788933600000,7',t:Date.now()-11100});assert.equal(await fx('disco,1788933600000,10'),200);await admin('guest/fx',{v:'disco,1788933600000,10',t:Date.now()-14000});assert.equal(await fx('pit,1788933600000,11'),401,'춤이 끝나지 않았다');await admin('guest/fx',{v:'disco,1788933600000,10',t:Date.now()-15700});assert.equal(await fx('wall,1788933600000,12'),200);
// 바퀴벌레는 한 번만 잡힌다. 부원과 게스트 가운데 먼저 적은 쪽이 잡은 것이다
const w=Math.floor((Date.now()-45e3)/330000),bug=(w,t=NOW)=>put('guest/bug',{w,t}),catchBug=w=>patch({[`b/${KEY}/play/bug/now`]:{w,m:'m1'},[`b/${KEY}/play/bug/n/m1`]:1});
await admin(`b/${KEY}/members/m1`,{name:'가람',tier:'main',ts:1});for(const x of [w-3,w+1,w+3,w+.5,'x',null])assert.equal(await bug(x),401,'바퀴벌레 '+x);assert.equal(await put('guest/bug',{w,t:NOW,m:'m1'}),401);
assert.equal(await catchBug(w),200,'부원이 잡았다');assert.equal(await bug(w),401,'부원이 먼저 잡은 것');await admin(`b/${KEY}/play/bug`,null);assert.equal(await bug(w),200,'게스트가 잡았다');assert.equal(await bug(w),401);assert.equal(await put('guest/bug/t',NOW),401,'때만 거듭 적기');assert.equal(await catchBug(w),200,'게스트는 부원이 잡는 것을 막지 못한다');await admin('guest/bug',null);await admin(`b/${KEY}/members`,null);
await wait(5);assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/play/hit/m1':'keys,12,7','open/play/bug/now':w}),200);await wait(5);for(const b of [{'open/play/hit/m1':'안녕'},{'open/play/bug/now':{w,m:'m1'}},{'open/play/bug/n':{m1:1}}])assert.equal(await patch({[`b/${KEY}/open`]:NOW,...b}),401,JSON.stringify(b));
await admin('guest/g4',{u:'oldoldol',at:'1,2,r,idle,0,s1',t:Date.now()-91000});assert.equal(await put('guest/g4',g()),200,'떠난 지 오래된 자리는 다음 사람이 쓴다');
await admin('guest/g5',{u:'oldoldol',at:'1,2,r,idle,0,s1',t:Date.now()-60000});assert.equal(await put('guest/g5',g()),401,'아직 쓰는 자리');
// 링크를 바꾸는 중(ro)이거나 닫힌 열쇠
await admin(`keys/${KEY}`,'ro');assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/club':'x'}),401);assert.equal(await patch({gate:KEY}),401);
await admin(`keys/${OTHER}`,'rw');assert.equal(await patch({gate:OTHER,[`b/${OTHER}/open`]:NOW,'open/club':'새 열쇠'}),200,'새 열쇠로 이어진다');await wait(5);
assert.equal(await patch({gate:KEY,[`b/${KEY}/open`]:NOW,'open/club':'x'}),401,'옛 열쇠로는 돌리지 못한다');assert.equal(await patch({[`b/${KEY}/open`]:NOW,'open/club':'x'}),401);
await admin(`keys/${KEY}`,'rw');await patch({gate:KEY,[`b/${KEY}/open`]:NOW,'open/who/m1':'d'});await wait(5);
// 부원의 자리는 넓힌 무대의 왼쪽(음수)까지 적힌다. 치는 음은 샵까지 열셋이다
await admin(`b/${KEY}/members/m1`,{name:'가람',tier:'main',ts:1});
for(const [p,v,s] of [['play/at/m1','-75,300,r,walk,0,s29712345',200],['play/at/m1','--5,3,r,walk,0,s1',401],['play/at/m1','1,2,r,walk,0,s1;x',401],['play/hit/m1','keys,12,7',200],['play/hit/m1','keys,13,7',401],['play/hit/m1','drum,3,7',200],['play/hit/m1','drum,4,7',401],['play/at/m9','1,2,r,idle,0',401],['play/tone/m1','drum=808;mic=oo;',200],['play/tone/m1','mic=oo;drum=808;',401],['play/tone/m1',null,200],['play/tone/m9','drum=808;',401]])assert.equal(await put(`b/${KEY}/${p}`,v),s,p+' '+v);
// 같은 순간을 노린다: 부원이 쓰는 동안 바깥에서 쉴 새 없이 두드린다
let hit=0,ok=0,tried=0;const end=Date.now()+1500;
const member=async()=>{while(Date.now()<end){if(await patch({[`b/${KEY}/open`]:NOW,'open/play/at/m1':'5,5,r,walk,0'})===200)ok++;}};
const bad=async()=>{while(Date.now()<end){tried++;if(await patch({'open/play/at/m1':'9,9,l,walk,0'})===200)hit++;}};
await Promise.all([member(),member(),...Array.from({length:4},bad)]);
console.log(`같은 순간 노리기: 부원 ${ok}번 저장, 바깥 ${tried}번 시도, 뚫린 것 ${hit}`);assert.equal(hit,0);
console.log('PASS 게스트에게 열어 둔 자리');
