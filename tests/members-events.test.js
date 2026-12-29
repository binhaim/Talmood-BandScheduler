import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { SAMPLE_KEY, readAt, writeAt, startPreview } from './preview-server.mjs';
import { sampleData } from './sample-data.mjs';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  .match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const clone = v => (v == null ? null : JSON.parse(JSON.stringify(v)));
const TODAY = '2026-12-23', at = (date, time) => { const [h, m] = time.split(':').map(Number); return new Date(`${date}T00:00:00`).getTime() + (h * 60 + m) * 60000; };

/* 진짜 앱 함수를 메모리 데이터베이스 위에서 돌린다 */
function app(options = {}) {
  const db = options.db ?? sampleData(TODAY), writes = [], messages = [];
  const snap = path => ({ val: () => clone(readAt(db, path)) }), kept = new Map();
  const context = vm.createContext({
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: { classList: { add() {}, remove() {} } } },
    window: { matchMedia: q => ({ matches: /min-width/.test(q) }) }, localStorage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; } }, console: { error() {} }, setTimeout: () => 0, clearTimeout() {},
    mock: {
      ref: (_db, path = '') => path, push: path => ({ key: `new${writes.length}`, path }), get: async path => snap(path), onValue: (path, see) => { if (path.startsWith('away/')) see(snap(path)); return () => {}; },
      update: async (path, patch) => { if (options.reject) throw new Error('rejected'); const all = Object.keys(patch); if (all.some(x => all.some(y => y.startsWith(x + '/')))) throw new Error('진짜 Firebase는 한 번에 쓰는 자리끼리 겹치면 거절한다'); for (const [k, v] of Object.entries(patch)) { const p = [path, k].filter(Boolean).join('/'); writes.push([p, clone(v)]); writeAt(db, p, clone(v)); } },
      set: async (path, v) => { writes.push([path, clone(v)]); writeAt(db, path, clone(v)); }, remove: async path => { writes.push([path, null]); writeAt(db, path, null); },
      runTransaction: async (path, change) => { const next = change(clone(readAt(db, path))); if (next === undefined) return { committed: false, snapshot: snap(path) }; writes.push([path, 'transaction']); writeAt(db, path, clone(next)); return { committed: true, snapshot: snap(path) }; },
    },
    say: (message, more) => { messages.push(message); context.api.more = more; },
  });
  vm.runInContext(`globalThis.Date=class extends Date{constructor(...a){a.length?super(...a):super(${at(TODAY, '15:00')});}static now(){return ${at(TODAY, '15:00')};}};`, context);   // 앱의 시계는 늘 이 날 오후 3시다
  vm.runInContext(`${source}\nFB=mock;render=()=>{};doRender=()=>{};paintQuick=()=>{};toast=say;
    globalThis.api={state,playClub,textHit,searchPeople,parseNames,personKey,judge,rosterChanged,referenceInvalidate,addMembers,updateMembers,deleteMember,promoteTiers,tierGens,makeGens,moveGen,memberDrop,splitGen,defaultGen,CLICK,unlistedNames,saveEvent,deleteEvent,moveEvent,openQuickAdd,openEventEdit,quickSave,quickJudge,roomFreeAt,runUndo,busyAll,rehearsalPeople,zonesFor,pickOf,itemById,membersSorted,whoOptions,addToSong,addSongs,renameMember,renamePerson,projectWeeks,sortedIds,openTimes,layDay,setBits,hasBit,awayAt,cellsNo,watchAway,myBoard,myProjects,writeAvail,unavailableUids,dayWindow,autoMe,pickMe,setWho,tellDone,howOften,runsOf};`, context);
  const a = context.api;
  Object.assign(a.state, { screen: 'landing', aggMonth: '2026-12', aggDay: TODAY, aggWeek: '2026-12-21', aggView: 'week', index: clone(db.projectIndex), members: clone(db.members) ?? {}, events: clone(db.events) ?? {}, gens: clone(db.gens) ?? {}, roomBoardData: clone(db.roomBoard) ?? {}, clubIn: true,
    allSched: Object.fromEntries(Object.entries(db.projects).map(([pid, p]) => [pid, { config: clone(p.config), schedule: clone(p.schedule) ?? {}, ignored: {} }])),
    availBy: Object.fromEntries(Object.entries(db.projects).map(([pid, p]) => [pid, clone(p.avail) ?? {}])), away: clone(db.away) ?? {} });
  a.rosterChanged();
  return { ...a, db, writes, messages, kept, toast: () => a.more, open: pid => { const p = db.projects[pid]; Object.assign(a.state, { screen: 'project', pid, config: clone(p.config), avail: clone(p.avail) ?? {}, schedule: clone(p.schedule) ?? {}, done: {}, ignored: {} }); a.referenceInvalidate(); a.watchAway(); } };
}

test('이름은 치는 도중, 초성, 가운데 글자로도 찾아진다', () => {
  const { textHit } = app();
  for (const [name, query] of [['가람', '가'], ['가람', '갈'], ['가람', '가라'], ['가람', 'ㄱㄹ'], ['다온결', '온결'], ['다온결', 'ㄷㅇㄱ'], ['하늘샘', '하느'], ['Highway 9', 'high']]) assert.ok(textHit(name, query) > 0, `${query} → ${name}`);
  for (const [name, query] of [['가람', '나'], ['가람', 'ㄴ'], ['가람', '가람이'], ['다온결', '다결']]) assert.equal(textHit(name, query), 0, `${query} → ${name}`);
  assert.ok(textHit('가람', '가람') > textHit('가람솔', '가람'));
});

test('기수, 구분, 곡, 프로젝트 이름을 치면 한꺼번에 넣을 묶음이 나온다', () => {
  const a = app(), group = q => a.searchPeople(q).find(x => x.group)?.mids.length;
  assert.equal(group('43기'), 4); assert.equal(group('OB'), 3); assert.equal(group('새벽 세 시'), 4); assert.ok(group('연말 버스킹') >= 4);
  assert.ok(!a.searchPeople('가람', ['m_ga']).some(x => x.mid === 'm_ga'), '이미 넣은 사람은 다시 나오지 않는다');
});

test('붙여 넣은 여러 이름 중 분명한 사람만 넣고 나머지는 남긴다', () => {
  const a = app();
  a.state.members.x = { name: '라온', tier: 'train', gen: 43 }; a.rosterChanged();
  const { mids, rest } = a.parseNames('가람, 나래/다온결 라온 모르는이름');
  assert.deepEqual(Array.from(mids), ['m_ga', 'm_na', 'm_da']);
  assert.deepEqual(Array.from(rest), ['라온', '모르는이름']);
  assert.equal(a.personKey({ name: '라온' }), '라온', '이름이 같은 두 사람을 멋대로 합치지 않는다');
  assert.equal(a.personKey({ name: '라온', mid: 'x' }), '#x');
});

test('명부: 같은 이름은 새로 만들지 않고, 실패하면 화면도 되돌린다', async () => {
  const a = app(), ids = await a.addMembers(['가람', '새사람'], 'train', { gen: 44 });
  assert.equal(ids[0], 'm_ga'); assert.equal(a.db.members[ids[1]].tier, 'train'); assert.equal(a.db.members[ids[1]].gen, 44); assert.equal(a.writes.length, 1);
  const b = app({ reject: true }), before = Object.keys(b.state.members).length;
  await b.addMembers(['새사람']);
  assert.equal(Object.keys(b.state.members).length, before);
});

test('기수 올리기는 한 번에 바뀌고 한 번에 되돌아온다', async () => {
  const a = app(), tiers = () => Object.fromEntries(Object.entries(a.db.members).map(([m, v]) => [m, v.tier])), before = tiers();
  await a.promoteTiers();
  assert.equal(a.db.members.m_sw.tier, 'main'); assert.equal(a.db.members.m_ga.tier, 'ob'); assert.equal(a.db.members.m_ha.tier, 'ob');
  await a.runUndo();
  assert.deepEqual(tiers(), before);
});

test('만들어 둔 기수는 비어 있어도 보이고, 그 위에 놓은 사람은 그 기수가 된다', async () => {
  const a = app(), ob = () => clone(a.tierGens('ob')), was = clone(a.db.members);
  await a.makeGens('ob', '39, 41기 39');
  assert.deepEqual(Object.keys(a.db.gens), ['ob_39'], '이미 있는 41기는 다시 만들지 않는다');
  assert.deepEqual(ob(), [['41', ['m_sa', 'm_ar']], ['40', ['m_ha']], ['39', []]], '큰 번호부터');
  a.writes.length = 0; await a.memberDrop([], ['m_sa'], 'ob', '39');
  assert.deepEqual(a.writes, [['members/m_sa/gen', 39]], '바뀐 칸만 쓴다');
  await a.memberDrop([], ['m_ga'], 'ob', '39'); assert.deepEqual([a.db.members.m_ga.tier, a.db.members.m_ga.gen], ['ob', 39]);
  await a.memberDrop([], ['m_na'], 'ob'); assert.deepEqual([a.db.members.m_na.tier, a.db.members.m_na.gen], ['ob', 42], '기수 밖에 놓으면 구분만 바뀐다');
  await a.memberDrop([], ['m_na'], 'ob', ''); assert.equal(a.db.members.m_na.gen, undefined);
  assert.deepEqual(ob()[0], ['', ['m_na']], '기수를 안 정한 사람은 맨 위에 모인다');
  for (let i = 0; i < 4; i++) await a.runUndo();
  assert.deepEqual(a.db.members, was); await a.runUndo(); assert.equal(a.db.gens, undefined, '만든 것까지 되돌아간다');
  assert.deepEqual(a.messages.filter(m => /undefined|NaN|null/.test(m)), []);
});

test('명부에 없던 이름을 기수에 놓으면, 짐작한 기수보다 놓은 기수가 먼저다', async () => {
  const a = app(), who = name => Object.values(a.db.members).find(m => m.name === name);
  await a.memberDrop(['46은하'], [], 'ob', '41'); assert.deepEqual([who('은하').tier, who('은하').gen], ['ob', 41]);
  await a.memberDrop(['46도담'], [], 'ob'); assert.equal(who('도담').gen, 46);
  await a.memberDrop(['46별찬'], [], 'ob', ''); assert.equal(who('별찬').gen, undefined);
  await a.runUndo(); assert.equal(who('별찬'), undefined);
});

test('기수를 통째로 옮기고 번호를 바꾼다. 비어 있는 기수도 옮겨진다', async () => {
  const a = app(), count = (tier, gen) => Object.values(a.db.members).filter(m => m.tier === tier && m.gen === gen).length, was = clone(a.db.members);
  await a.moveGen('train_43', 'ob'); assert.equal(count('ob', 43), 4); assert.equal(count('train', 43), 0);
  await a.moveGen('ob_43', 'ob', '41'); assert.equal(count('ob', 41), 6, '번호가 같아지면 합쳐진다');
  await a.runUndo(); assert.deepEqual([count('ob', 43), count('ob', 41)], [4, 2], '합쳐지기 전으로 나뉜다'); await a.runUndo(); assert.deepEqual(a.db.members, was);
  await a.makeGens('main', '39'); await a.moveGen('main_39', 'ob'); assert.deepEqual(Object.keys(a.db.gens), ['ob_39']);
  await a.runUndo(); assert.deepEqual(Object.keys(a.db.gens), ['main_39']);
  a.writes.length = 0; assert.equal(await a.moveGen('ob_41', 'ob'), false); assert.equal(await a.moveGen('ob_7', 'main'), false); assert.equal(a.writes.length, 0, '제자리나 없는 기수는 쓰지 않는다');
});

test('기수 올리기는 만들어 둔 빈 기수도 함께 올린다', async () => {
  const a = app(), gens = () => Object.keys(a.db.gens).sort();
  await a.makeGens('main', '45'); await a.makeGens('train', '46 45'); await a.makeGens('ob', '30');
  await a.promoteTiers(); assert.deepEqual(gens(), ['main_45', 'main_46', 'ob_30', 'ob_45']);
  await a.runUndo(); assert.deepEqual(gens(), ['main_45', 'ob_30', 'train_45', 'train_46']);
});

test('두 번 눌러도 기수는 한 번만 올라가고, 한 번에 되돌아온다', async () => {
  const a = app(), was = clone(a.db.members); await Promise.all([a.promoteTiers(), a.promoteTiers()]);
  assert.ok(Object.keys(was).every(m => a.db.members[m].tier === { train: 'main', main: 'ob', ob: 'ob' }[was[m].tier]));
  await a.runUndo(); assert.deepEqual(a.db.members, was);
});

test('마지막 사람을 끌어내도 기수는 빈 채로 남고, 되돌리면 표시도 사라진다', async () => {
  const a = app(); await a.memberDrop([], ['m_ha'], 'ob', '41');
  assert.deepEqual(Object.keys(a.db.gens), ['ob_40']); assert.deepEqual(clone(a.tierGens('ob')).at(-1), ['40', []]);
  await a.runUndo(); assert.equal(a.db.gens, undefined); assert.equal(a.db.members.m_ha.gen, 40);
});

test('기수가 붙은 이름은 이미 명부에 있는 그 사람이고, 기수만 쓴 것은 이름이 아니다', async () => {
  const a = app(), n = Object.keys(a.db.members).length;
  await a.memberDrop(['43가람'], [], 'ob', '41'); assert.deepEqual([a.db.members.m_ga.tier, a.db.members.m_ga.gen, Object.keys(a.db.members).length], ['ob', 41, n]);
  await a.runUndo(); assert.equal(a.db.members.m_ga.tier, 'main');
  assert.deepEqual(['46은우', '46기 은우', '46 은우', '46기', '기린'].map(w => a.splitGen(w).name), ['은우', '은우', '은우', '46기', '기린']);
});

test('되돌리기는 그 사이 다른 사람이 바꾼 값을 덮어쓰지 않는다', async () => {
  const a = app(), other = (mid, gen) => { a.db.members[mid].gen = gen; a.state.members[mid] = { ...a.state.members[mid], gen }; };
  await a.memberDrop([], ['m_sa'], 'ob', '40'); other('m_sa', 44); a.writes.length = 0;
  await a.runUndo(); assert.equal(a.db.members.m_sa.gen, 44); assert.equal(a.writes.length, 0); assert.match(a.messages.at(-1), /되돌리지 않았습니다/);
  await a.moveGen('train_43', 'ob'); const [one, two] = Object.keys(a.db.members).filter(m => a.db.members[m].tier === 'ob' && a.db.members[m].gen === 43); a.db.members[one].tier = 'main'; a.state.members[one] = { ...a.state.members[one], tier: 'main' };
  await a.runUndo(); assert.deepEqual([a.db.members[one].tier, a.db.members[two].tier], ['main', 'train']); assert.match(a.messages.at(-1), /그 사이 바뀐 1명은 그대로/);
  await a.memberDrop([], ['m_ga'], 'ob', '41'); other('m_ga', 44); await a.runUndo(); assert.deepEqual([a.db.members.m_ga.tier, a.db.members.m_ga.gen], ['ob', 44], '구분만 돌아가 섞이지 않는다');
});

test('되돌리기는 그 사이 다른 사람이 쓰기 시작한 사람, 일정, 그룹을 지우지 않는다', async () => {
  const a = app(), W = () => a.db.projects.WINTER, load = () => Object.assign(a.state, { screen: 'project', pid: 'WINTER', config: clone(W().config), avail: clone(W().avail) ?? {}, schedule: clone(W().schedule) ?? {}, done: {}, ignored: {} }), same = () => JSON.stringify(a.db);
  const refused = async what => { const was = same(); await a.runUndo(); assert.equal(same(), was, what); assert.match(a.messages.at(-1), /되돌리지 않았습니다/, what); };
  const sync = () => { load(); a.state.members = clone(a.db.members); a.state.events = clone(a.db.events); a.rosterChanged(); }, who = name => Object.keys(W().config.people).find(u => W().config.people[u].name === name), song = Object.keys(W().config.songs)[0];
  load();
  // 손대지 않았으면 처음과 똑같이 돌아간다
  const first = same(); await a.addToSong(song, ['n:새얼굴']); assert.ok(who('새얼굴')); sync(); await a.runUndo(); assert.equal(same(), first);
  // 곡에 넣은 사람이 자기 시간을 적었으면 지우지 않는다
  sync(); await a.addToSong(song, ['n:새얼굴']); const uid = who('새얼굴'); W().avail[uid] = { '2026-12-24|10:00': true }; sync(); await refused('적은 시간이 있는 사람');
  // 그 사람을 다른 곡에도 넣었으면 지우지 않는다
  await a.addToSong(song, ['n:한얼굴']); const other = Object.keys(W().config.songs)[1]; W().config.matrix[other][who('한얼굴')] = true; sync(); await refused('다른 곡에도 있는 사람');
  // 새로 넣은 일정을 다른 사람이 고쳤으면 지우지 않는다
  a.state.screen = 'landing'; a.openQuickAdd({ date: '2026-12-22', min: 600 }); a.state.aggEdit.title = '장비 정리'; a.state.aggEdit.people = ['m_ga']; const had = Object.keys(a.db.events); await a.saveEvent(a.state.aggEdit);
  const eid = Object.keys(a.db.events).find(e => !had.includes(e)); assert.ok(eid); a.db.events[eid].people.m_na = true; sync(); a.state.screen = 'landing'; await refused('사람이 더 들어간 일정');
  // 명부에 넣은 사람의 기수를 다른 사람이 고쳤으면 빼지 않는다
  await a.memberDrop(['둘얼굴'], [], 'ob', '41'); const mid = Object.keys(a.db.members).find(m => a.db.members[m].name === '둘얼굴'); assert.ok(mid); a.db.members[mid].gen = 40; sync(); await refused('기수를 고친 사람');
});

test('이름을 고쳐도 프로젝트의 그 사람과 명부가 바르게 이어진다', async () => {
  const a = app(), P = () => a.db.projects.WINTER.config.people.ga, linked = /^projects\/\w+\/config\/people\/\w+\/mid$/; assert.equal(a.personKey(P()), '#m_ga'); assert.equal(P().mid, undefined);
  // 명부에서 고치면: 프로젝트에 적힌 이름은 그대로 두고, 그 사람을 명부에 연결해 합주가 끊기지 않게 한다
  a.writes.length = 0; assert.ok(await a.renameMember('m_ga', '김가람')); assert.equal(a.db.members.m_ga.name, '김가람'); assert.deepEqual([P().name, P().mid, a.personKey(P())], ['가람', 'm_ga', '#m_ga']);
  assert.ok(a.writes.every(([p]) => p === 'members/m_ga/name' || linked.test(p)), JSON.stringify(a.writes)); assert.ok(a.writes.length > 2, '그 사람이 있는 프로젝트마다 연결한다'); assert.ok(!a.writes.some(([p]) => p.startsWith('projects/OLD/')));
  await a.runUndo(); assert.equal(a.db.members.m_ga.name, '가람'); assert.equal(a.personKey(P()), '#m_ga');
  // 프로젝트에서 다른 사람 이름으로 바꾸면: 연결도 그 사람으로 바뀐다. 명부에 없는 이름이면 연결을 푼다
  Object.assign(a.state, { screen: 'project', pid: 'WINTER', config: clone(a.db.projects.WINTER.config), avail: {}, schedule: {}, done: {}, ignored: {} });
  assert.ok(await a.renamePerson('ga', '다온결')); assert.deepEqual([P().name, P().mid], ['다온결', 'm_da']); assert.ok(await a.renamePerson('ga', '손님')); assert.deepEqual([P().name, P().mid ?? null], ['손님', null]); assert.equal(a.personKey(P()), '손님');
});

test('참여 인원이 없는 일정도, 지운 사람도 되돌아온다', async () => {
  const a = app(), was = JSON.stringify(a.db), sync = () => { a.state.members = clone(a.db.members); a.state.events = clone(a.db.events); a.rosterChanged(); };
  a.openQuickAdd({ date: '2026-12-22', min: 600 }); a.state.aggEdit.title = '대청소'; a.state.aggEdit.people = []; assert.ok(await a.saveEvent(a.state.aggEdit)); sync(); await a.runUndo(); assert.deepEqual(clone(a.db), JSON.parse(was));
  await a.deleteMember('m_bo'); a.db.events.e1 = null; delete a.db.events.e1; sync(); a.writes.length = 0; await a.runUndo(); assert.equal(a.db.members.m_bo.name, JSON.parse(was).members.m_bo.name); assert.ok(!a.writes.some(([p]) => p.startsWith('events/e1')), '그 사이 지워진 일정에는 쓰지 않는다');
});

test('그룹이 하나도 없는 프로젝트에도 곡과 이름을 한 번에 붙여 넣는다', async () => {
  const a = app(), P = a.db.projects.WINTER; P.config.groups = null; P.config.songs = null; P.config.matrix = null; P.schedule = null;
  Object.assign(a.state, { screen: 'project', pid: 'WINTER', config: clone(P.config), avail: {}, schedule: {}, done: {}, ignored: {} });
  assert.ok(await a.addSongs('', '새 노래\t가람\t라온\n다른 노래\t가람')); const [gid] = Object.keys(P.config.groups), songs = Object.values(P.config.songs); assert.equal(songs.length, 2); assert.ok(songs.every(s => s.gid === gid)); assert.equal(Object.keys(P.config.groups[gid].members).length, 2);
});

test('이름 칸 옆의 번호는 만들고, 고치고, 지운 기수를 따라가고 사람을 옮긴다고 바뀌지 않는다', async () => {
  const a = app(), was = a.defaultGen('ob'); assert.equal(was, '41');
  await a.memberDrop([], ['m_sa'], 'ob', '40'); await a.memberDrop([], ['m_ga'], 'ob', '40'); assert.equal(a.defaultGen('ob'), '41');
  await a.makeGens('ob', '39'); assert.equal(a.defaultGen('ob'), '39');
  await a.moveGen('ob_39', 'ob', '38'); assert.equal(a.defaultGen('ob'), '38'); await a.runUndo(); assert.equal(a.defaultGen('ob'), '39');
  await a.CLICK.gendel({ gk: 'ob_39' }); assert.equal(a.defaultGen('ob'), '41'); await a.runUndo(); assert.equal(a.defaultGen('ob'), '39');
});

test('기수를 만들거나 옮기다 저장에 실패하면 화면도 그대로 남는다', async () => {
  const a = app({ reject: true }), was = JSON.stringify([a.state.members, a.state.gens]);
  await a.makeGens('ob', '39'); await a.moveGen('train_43', 'ob'); await a.memberDrop(['새사람'], ['m_ga'], 'ob', '40');
  assert.equal(JSON.stringify([a.state.members, a.state.gens]), was); assert.ok(a.messages.every(m => !/만들었습니다|옮겼습니다|넣었습니다/.test(m)));
});

test('일정은 이름과 참여 인원으로 저장되고, 고칠 때는 바뀐 칸만 쓴다', async () => {
  const a = app();
  a.openQuickAdd({ date: '2026-12-22', min: 600 });
  Object.assign(a.state.aggEdit, { title: 'MT 준비 회의', people: ['m_ga', 'm_na'], to: 660 });
  await a.quickSave();
  const [eid, saved] = Object.entries(a.db.events).find(([, e]) => e.title === 'MT 준비 회의');
  assert.deepEqual({ start: saved.start, end: saved.end, place: saved.place, people: saved.people }, { start: at('2026-12-22', '10:00'), end: at('2026-12-22', '11:00'), place: 'room', people: { m_ga: true, m_na: true } });
  a.db.events[eid].note = '다른 사람이 적은 메모';
  a.openEventEdit(eid); a.state.aggEdit.people = ['m_ga', 'm_ra']; a.writes.length = 0;
  await a.quickSave();
  assert.deepEqual(a.writes.map(w => w[0]).sort(), [`events/${eid}/people/m_na`, `events/${eid}/people/m_ra`].sort());
  assert.equal(a.db.events[eid].note, '다른 사람이 적은 메모');
  await a.runUndo(); assert.deepEqual(a.db.events[eid].people, { m_ga: true, m_na: true });
  await a.deleteEvent(eid); assert.equal(a.db.events[eid], undefined);
  await a.runUndo(); assert.equal(a.db.events[eid].title, 'MT 준비 회의');
});

test('개인 연습은 동방 사용표의 세션 칸에, 곡은 그 프로젝트의 합주로 들어간다', async () => {
  const a = app();
  a.openQuickAdd({ date: '2026-12-22', min: 1080, practice: true });
  Object.assign(a.state.aggEdit, { people: ['m_ra'], parts: { m_ra: 'd' }, to: 1140 });
  await a.quickSave();
  assert.deepEqual(Object.keys(a.db.roomBoard['2026-12-22'].d), ['18:00', '18:30']);
  a.openQuickAdd({ date: '2026-12-22', min: 1200 });
  Object.assign(a.state.aggEdit, { kind: 'reh', pid: 'WINTER', sid: 's4', title: '유성', people: [] });
  await a.quickSave();
  assert.deepEqual(Object.keys(a.db.projects.WINTER.schedule.s4).filter(k => k.startsWith('2026-12-22')), ['2026-12-22|20:00', '2026-12-22|20:30', '2026-12-22|21:00', '2026-12-22|21:30']);
});

test('동방이 찬 시간은 막고, 사람이 겹치면 누구인지 알려 준다', () => {
  const a = app(), people = ['m_na', 'm_ch'].map(m => ({ key: `#${m}`, name: a.state.members[m].name })), q = (s, e, ext) => a.judge({ people, s: at('2026-12-23', s), e: at('2026-12-23', e), ext, pid: '' });
  assert.match(q('19:00', '20:00', false).hard, /동방에 .*‘모닥불’/);
  const away = q('19:00', '20:00', true);
  assert.equal(away.hard, ''); assert.deepEqual(Array.from(away.miss, m => m.name), ['나래']);
  assert.equal(q('22:30', '23:00', false).hard, '');
  assert.equal(a.roomFreeAt('2026-12-22', 120, 23 * 60), 26 * 60, '합주가 이어지는 동안은 건너뛴다');
});

test('계산에서 뺀 사람은 배정 보드와 저장이 같은 답을 낸다', () => {
  const a = app(), o = a.busyAll().find(x => x.pid === 'WINTER' && x.sid === 's1'), people = a.rehearsalPeople('WINTER', 's1');
  const slot = { s: at('2026-12-26', '12:00'), e: at('2026-12-26', '14:00'), ext: true, pid: 'WINTER', sid: 's1', people };
  assert.deepEqual(Array.from(a.judge(slot).miss, m => m.name), ['라온']);
  a.state.allSched.WINTER.ignored = { ra: true }; a.referenceInvalidate();
  assert.equal(a.judge({ ...slot, people: a.rehearsalPeople('WINTER', 's1') }).miss.length, 0);
  assert.ok(o);
});

test('모든 곡 보기의 되는 시간은 자리를 하나씩 따진 것과 같다', () => {
  let open = 0, one = 0;
  for (const [pid, change] of [['WINTER'], ['ROOKIE'], ['STREET'], ['WINTER', db => { db.projects.WINTER.config.slotMinutes = 60; }], ['WINTER', db => { db.projects.WINTER.config.people.ga2 = { name: '가람' }; db.projects.WINTER.config.matrix.s1.ga2 = true; }], ['ROOKIE', db => { delete db.members; }]]) {
    const db = sampleData(TODAY); change?.(db); const a = app({ db });
    for (const [ext, ignored] of [[false, {}], [true, {}], [false, { ra: true }]]) {
      a.open(pid); a.state.roomMode = ext ? 'ext' : 'in'; a.state.ignored = ignored; a.referenceInvalidate();
      const c = a.state.config, songs = a.sortedIds(c.songs), step = c.slotMinutes, [LO, HI] = a.dayWindow(c), got = {}, want = {};
      for (const w of a.projectWeeks()) {
        for (const [date, l] of Object.entries(a.openTimes(w, songs))) for (const x of l) for (let m = x.a; m < x.b; m += step) { const k = [x.sid, date, m].join(); assert.ok(!(k in got), '한 칸이 두 번 나오지 않는다'); got[k] = x.u; }
        for (const sid of songs) for (const date of w.range) for (let m = LO; m < HI; m += step) {
          const s = new Date(`${date}T00:00:00`).getTime() + m * 60000, j = a.judge({ people: a.rehearsalPeople(pid, sid), s, e: s + step * 60000, ext, pid, sid });
          if (!j.hard && j.miss.length < 2) { const u = want[[sid, date, m].join()] = j.miss[0]?.name || ''; if (u) one++; else open++; }
        }
      }
      assert.deepEqual(got, want, `${pid} ${ext ? '외부' : '동방'} ${JSON.stringify(ignored)}`);
    }
  }
  assert.ok(open > 1000 && one > 1000, `되는 칸 ${open}, 한 명 빠지는 칸 ${one}`);
});

test('겹치는 띠는 서로 다른 줄에 서고, 줄은 필요한 만큼만 만든다', () => {
  const a = app(), songs = (...l) => l.map(([ord, x, y]) => ({ sid: 's' + ord, ord, a: x, b: y })), apart = l => l.every((x, i) => l.every((y, j) => i === j || x.b <= y.a || y.b <= x.a || x.left + x.w <= y.left + 1e-6 || y.left + y.w <= x.left + 1e-6));
  const stairs = songs([0, 1080, 1140], [1, 1100, 1260], [2, 1080, 1100], [3, 1140, 1200], [4, 1200, 1320]);
  assert.deepEqual([...a.layDay(stairs)], [2, 2], '곡 순서로 세우면 세 줄이라 시작하는 순서로 세운다'); assert.ok(apart(stairs));
  const row = songs([2, 1080, 1200], [0, 1080, 1200], [1, 1080, 1200]); a.layDay(row); assert.deepEqual(row.slice().sort((x, y) => x.left - y.left).map(x => x.ord), [0, 1, 2], '줄 수가 같으면 곡 순서다');
  const alone = songs([0, 1080, 1140], [1, 1080, 1260]); a.layDay(alone); assert.equal(alone.reduce((n, x) => n + x.w, 0), 100);
  const morning = songs([0, 540, 600], [1, 540, 600], [2, 540, 600], [3, 1200, 1260]); assert.deepEqual([...a.layDay(morning)], [1, 3], '저녁에 필요한 줄과 하루에 필요한 줄을 따로 센다');
  const mixed = [{ o: {}, a: 1080, b: 1200 }, { o: {}, a: 1080, b: 1140 }, ...songs([0, 1080, 1200]), { side: true, a: 1090, b: 1150 }]; a.layDay(mixed); assert.ok(apart(mixed), '합주, 띠, 개인 연습도 겹치지 않는다'); assert.ok(mixed.every(x => x.w > 0 && x.left >= 0 && x.left + x.w <= 100 + 1e-6));
});

test('하루 48칸을 글자 열둘로 적고 읽는다', () => {
  const a = app(), on = h => Array.from({ length: 48 }, (_, i) => i).filter(i => a.hasBit(h, i));
  assert.equal(a.setBits(null, 36, 40, true), '000000000f00'); assert.deepEqual(on('000000000f00'), [36, 37, 38, 39]);
  assert.equal(a.setBits('000000000f00', 38, 48, true), '000000000fff'); assert.equal(a.setBits('000000000fff', 37, 47, false), '000000000801'); assert.equal(a.setBits('800000000000', 0, 1, false), null, '다 지우면 자리를 남기지 않는다');
  assert.equal(a.setBits(undefined, 5, 5, true), null); assert.deepEqual(on(a.setBits(null, 0, 48, true)).length, 48);
  for (let x = 0; x < 48; x += 5) for (let y = x + 1; y <= 48; y += 7) assert.deepEqual(on(a.setBits(null, x, y, true)), Array.from({ length: y - x }, (_, i) => x + i));
});

test('한 번 적은 안 되는 시간은 모든 프로젝트와 일정에 쓰인다', async () => {
  const a = app(), date = '2026-12-23', wait = async () => { for (let i = 0; i < 12; i++) await null; }, no = (pid, uid) => Object.keys(a.cellsNo(pid, uid)).filter(k => k.startsWith(date) || k.startsWith('2026-12-30')).sort();
  Object.assign(a.state, { who: { key: '#m_na', name: '나래' }, homeTab: 'mine', myWeek: '2026-12-21' }); a.watchAway();
  const plan = (from, to) => a.judge({ people: [{ key: '#m_na', name: '나래' }], s: at(date, from), e: at(date, to), ext: true }).miss.map(m => m.why), before = [no('WINTER', 'na'), no('STREET', 'na')], was = JSON.stringify(a.db), changed = old => { const now = a.db.away.m_na || {}; return [...new Set([...Object.keys(old || {}), ...Object.keys(now)])].filter(d => (old?.[d] ?? null) !== (now[d] ?? null)).length; };
  assert.equal(plan('22:00', '23:00').length, 0);
  assert.ok(a.writeAvail(a.myBoard(), [date], 22 * 60, 25 * 60, true, '수')); await wait();
  assert.match(a.messages.at(-1), /^수 .*앞으로 반년 동안 매주 안 된다고 적었습니다$/); assert.deepEqual(a.writes.map(([p]) => p), ['away/m_na'], '프로젝트에는 쓰지 않는다'); assert.equal(changed(JSON.parse(was).away.m_na), 52, '26주, 자정을 넘으면 다음 날에도');
  for (const [i, pid] of ['WINTER', 'STREET'].entries()) assert.ok(['22:00', '22:30', '23:00', '23:30'].every(t => no(pid, 'na').includes(`${date}|${t}`) && !before[i].includes(`${date}|${t}`)), pid);
  assert.ok(no('WINTER', 'na').includes(`${date}|24:30`), '9시에 시작하는 하루에서 새벽은 전날의 24시 뒤다'); assert.ok(a.cellsNo('STREET', 'na')['2026-12-24|00:30'], '0시에 시작하는 하루에서는 다음 날이다'); assert.ok(no('WINTER', 'na').includes('2026-12-30|22:00'));
  assert.deepEqual([...a.unavailableUids('WINTER', ['na', 'ga'], at(date, '22:30'), at(date, '23:00'))], ['na']); assert.deepEqual([...plan('22:00', '23:00')], ['안 되는 시간']);
  const [label, only] = a.toast().also; assert.equal(label, '이 주만'); await only(); await wait(); assert.ok(no('WINTER', 'na').includes(`${date}|22:00`)); assert.ok(!no('WINTER', 'na').includes('2026-12-30|22:00'), '다음 주부터는 지운다'); assert.match(a.messages.at(-1), /이 주에만 적었습니다/);
  await a.runUndo(); assert.ok(no('WINTER', 'na').includes('2026-12-30|22:00'), '이 주만을 되돌리면 다시 매주'); await a.runUndo(); assert.equal(JSON.stringify(a.db), was, '한 번 더 되돌리면 처음과 같다');
  a.state.paintAll = false; a.writes.length = 0; a.writeAvail(a.myBoard(), [date], 22 * 60, 23 * 60, true, '수'); await wait(); assert.equal(changed(JSON.parse(was).away.m_na), 1); assert.match(a.messages.at(-1), /이 주에만/);
  assert.equal(a.writeAvail(a.myBoard(), [date], 22 * 60, 23 * 60, true, '수'), false, '이미 적힌 것을 또 적으면 아무것도 하지 않는다');
  a.db.away.m_na[date] = 'ffffffffffff'; a.state.away.m_na = { ...a.state.away.m_na, [date]: 'ffffffffffff' }; await a.runUndo(); assert.match(a.messages.at(-1), /되돌리지 않았습니다/); assert.equal(a.db.away.m_na[date], 'ffffffffffff');
});

test('같은 날을 다른 기기에서도 적으면 둘 다 남는다', async () => {
  const a = app(), date = '2026-12-23', wait = async () => { for (let i = 0; i < 12; i++) await null; }, on = (d = date) => { const h = a.db.away.m_sa?.[d]; return Array.from({ length: 48 }, (_, i) => i).filter(i => a.hasBit(h, i)); }, put = (from, to, v = true) => { a.writeAvail(a.myBoard(), [date], from * 60, to * 60, v, '수'); return wait(); };
  Object.assign(a.state, { who: { key: '#m_sa', name: '새미' }, homeTab: 'mine', myWeek: '2026-12-21', paintAll: true }); a.watchAway();
  a.db.away.m_sa = { [date]: a.setBits(null, 40, 44, true) };   // 폰에서 적은 20:00~22:00이 아직 이 화면에 오지 않았다
  await put(10, 11); assert.deepEqual(on(), [20, 21, 40, 41, 42, 43]); assert.deepEqual(on('2026-12-30'), [20, 21]);
  const [, only] = a.toast().also; await put(14, 15); await only(); await wait(); assert.deepEqual(on(), [20, 21, 28, 29, 40, 41, 42, 43], '이 주만은 그때 적은 것만 이 주로 줄인다'); assert.deepEqual(on('2026-12-30'), [28, 29]);
  await a.runUndo(); assert.deepEqual(on('2026-12-30'), [20, 21, 28, 29]); await a.runUndo(); await a.runUndo(); assert.deepEqual(on(), [40, 41, 42, 43], '되돌려도 다른 기기에서 적은 것은 남는다'); assert.deepEqual(on('2026-12-30'), []);
});

test('일정을 옮길 자리도 참여하는 사람의 안 되는 시간을 보고 고른다', () => {
  const a = app(), o = a.busyAll().find(x => x.kind === 'event' && x.memberKeys.length > 1 && x.s > at('2026-12-21', '00:00')), mid = o.memberKeys[0].slice(1), k = a.pickOf(o), date = '2026-12-25';
  const free = () => a.zonesFor(k, date, 540, 1560, 30).ok.reduce((n, z) => n + z.b - z.a, 0), was = free(); assert.ok(was > 0); a.state.away = { ...a.state.away, [mid]: { ...a.state.away[mid], [date]: 'ffffffffffff' } }; assert.ok(free() < was);
});

test('명부에서 이미 있는 이름으로 고쳐도 그 이름을 쓰던 사람의 시간은 끊기지 않는다', async () => {
  const a = app(), cells = () => Object.keys(a.cellsNo('WINTER', 'ga', a.state.allSched.WINTER.config)).length, was = cells(), other = Object.keys(a.state.members).find(m => m !== 'm_ga' && !Object.values(a.state.allSched.WINTER.config.people).some(p => (p.name || p) === a.state.members[m].name)); assert.ok(was > 0);
  await a.renameMember(other, '가람'); a.referenceInvalidate(); assert.equal(a.db.projects.WINTER.config.people.ga.mid, 'm_ga'); assert.equal(cells(), was);
});

test('안 되는 시간을 지우면 예전에 그 프로젝트에만 적어 둔 것도 지워지고, 되돌리면 함께 돌아온다', async () => {
  const a = app(), old = () => Object.keys(a.db.projects.ROOKIE.avail.ga || {}).filter(k => k.startsWith('2026-12-26')).length, was = JSON.stringify(a.db); a.open('ROOKIE'); a.state.me = 'ga'; a.state.activeWeek = 0; a.state.paintAll = false;
  assert.equal(old(), 6); const b = a.myBoard(); assert.equal(b.mid, 'm_ga'); assert.ok(b.has('2026-12-26', 15 * 60));
  assert.ok(a.writeAvail(b, ['2026-12-26'], 14 * 60, 17 * 60, false, '토')); for (let i = 0; i < 12; i++) await null;
  assert.equal(old(), 0); assert.ok(!a.myBoard().has('2026-12-26', 15 * 60)); await a.runUndo(); assert.equal(old(), 6); assert.equal(JSON.stringify(a.db), was);
});

test('명부에 없는 사람은 예전처럼 그 프로젝트에만 적는다', async () => {
  const a = app(); a.open('WINTER'); a.state.me = 'jh'; const b = a.myBoard(); assert.equal(b.mid, ''); assert.equal(b.uid, 'jh');
  assert.equal(b.has('2026-12-22', 19 * 60), true); assert.equal(Object.keys(a.cellsNo('ROOKIE', 'jh')).length > 0, true);
  assert.deepEqual(a.myProjects().length, 0);
});

test('홈과 프로젝트에서 고른 나는 늘 같은 사람이다', () => {
  const a = app(), enter = pid => { a.open(pid); a.state.me = a.kept.get('me_' + pid) ?? null; a.state.meAsk = false; a.autoMe(); return a.state.me; }, home = () => Object.assign(a.state, { screen: 'landing', pid: null, me: null });
  a.setWho('#m_ga', '가람'); assert.equal(enter('WINTER'), 'ga', '홈에서 고른 이름을 다시 묻지 않는다'); assert.equal(a.kept.get('me_WINTER'), 'ga');
  home(); a.setWho('#m_na', '나래'); assert.equal(enter('WINTER'), 'na', '홈에서 바꾸면 프로젝트에서도 바뀐다'); assert.equal(a.myBoard().mid, 'm_na');
  a.pickMe('da'); assert.equal(a.state.who.key, '#m_da', '프로젝트에서 바꾸면 홈에서도 바뀐다'); a.autoMe(); assert.equal(a.state.me, 'da'); home(); assert.equal(a.myBoard().mid, 'm_da');
  enter('WINTER'); a.pickMe('jh'); a.autoMe(); assert.equal(a.state.me, 'jh', '명부에 없는 이름은 이 프로젝트에서만 쓴다'); assert.equal(a.state.who.key, '#m_da'); assert.equal(a.myBoard().mid, '');
  home(); a.setWho('#m_na', '나래'); assert.equal(enter('WINTER'), 'na', '사람이 바뀌면 그것도 잊는다');
  a.pickMe(''); a.autoMe(); assert.equal(a.state.me, null, '다른 이름을 찾는 동안에는 저절로 고르지 않는다');
  a.kept.set('me_WINTER', 'ga'); assert.equal(enter('WINTER'), null, '예전에 서로 다르게 골라 둔 기기에서는 어느 쪽으로도 정하지 않고 묻는다'); a.autoMe(); assert.equal(a.state.me, null); a.pickMe('ga'); assert.deepEqual([a.state.me, a.state.who.key], ['ga', '#m_ga']);
});

test('한 사람이 두 번 들어 있어도 다 적었다고 한 번에 알린다', async () => {
  const db = sampleData(TODAY), w = db.projects.WINTER, song = Object.keys(w.config.songs)[0]; w.config.people.sa2 = { name: '새미' }; w.config.matrix[song].sa2 = true;
  const a = app({ db }); Object.assign(a.state, { who: { key: '#m_sa', name: '새미' } }); const mine = () => a.myProjects().find(p => p.pid === 'WINTER');
  assert.deepEqual([...mine().uids].sort(), ['sa', 'sa2']); assert.equal(mine().done, false); a.state.allSched.WINTER.done = { sa: true }; assert.equal(mine().done, false, '하나만 다 적었으면 아직이다');
  await a.tellDone(); const p = a.writes.map(([x]) => x); assert.ok(p.includes('projects/WINTER/done/sa2')); assert.ok(!p.includes('projects/WINTER/done/sa'), '이미 알린 것은 다시 쓰지 않아 되돌려도 남는다'); assert.equal(mine().done, true);
});

test('매주와 이 주만은 다음 주들에 적힌 대로 말한다', async () => {
  const a = app(), date = '2026-12-23', wait = async () => { for (let i = 0; i < 12; i++) await null; }, tag = (d = date) => { const b = a.myBoard(); return [...a.runsOf(b, d)].filter(r => r.a >= 1320).map(r => a.howOften(b, d, r)); };
  Object.assign(a.state, { who: { key: '#m_sa', name: '새미' }, homeTab: 'mine', myWeek: '2026-12-21', paintAll: true }); a.watchAway(); assert.deepEqual(tag(), []);
  a.writeAvail(a.myBoard(), [date], 22 * 60, 23 * 60, true, '수'); await wait(); assert.deepEqual(tag(), ['매주']);
  a.state.paintAll = false; a.writeAvail(a.myBoard(), [date], 23 * 60, 24 * 60, true, '수'); await wait(); assert.deepEqual(tag(), [''], '일부만 매주면 아무 말도 하지 않는다'); a.writeAvail(a.myBoard(), [date], 22 * 60, 23 * 60, false, '수'); await wait(); assert.deepEqual(tag(), ['이 주만']);
  a.state.paintAll = true; a.writeAvail(a.myBoard(), [date], 22 * 60, 23 * 60, true, '수'); await wait(); assert.match(a.messages.at(-1), /, 앞으로 반년 동안 매주 안 된다고/, '이 주만 비어 있었어도 결과는 매주다');
  a.state.myWeek = '2026-12-28'; a.writeAvail(a.myBoard(), ['2026-12-30'], 22 * 60, 23 * 60, true, '수'); await wait(); assert.match(a.messages.at(-1), /, 앞으로 반년 동안 매주 안 된다고/, '다음 주에서 이어 적으면 마지막 한 주만 바뀌어도 이 주만이라고 하지 않는다');
});

test('명부에서 지운 사람의 안 되는 시간은 함께 지워지고, 되돌리면 함께 돌아온다', async () => {
  const a = app(), was = JSON.stringify(a.db.away.m_bo), n = Object.keys(a.db.away.m_bo).length; assert.ok(n > 10);
  await a.deleteMember('m_bo'); assert.equal(Object.values(a.db.away.m_bo || {}).filter(Boolean).length, 0); await a.runUndo(); assert.equal(JSON.stringify(a.db.away.m_bo), was); assert.equal(a.db.members.m_bo.name, '보라별');
});

test('이름 고르기에는 명부에 있는 사람만 나온다', () => {
  const a = app(), stray = a.unlistedNames()[0].name, shown = who => [...a.whoOptions(who).matchAll(/<option[^>]*>([^<]*)</g)].map(m => m[1]), roster = Object.values(a.state.members).map(m => m.name).sort();
  assert.ok(!roster.includes(stray)); assert.deepEqual(shown(null).sort(), roster);
  assert.deepEqual(shown({ key: a.personKey({ name: stray }), name: stray }), [stray, ...shown(null)]);   // 이미 고른 이름이면 그 사람에게만 보인다
  a.state.members = {}; a.rosterChanged(); assert.deepEqual(shown(null), ['설정에서 명부에 이름을 적어 주세요']);
});

test('명부가 비어 있어도 프로젝트에 적힌 이름은 찾아진다', () => {
  const db = sampleData(TODAY); delete db.members; delete db.events;
  const a = app({ db });
  assert.ok(a.unlistedNames().some(o => o.name === '가람'));
  assert.equal(a.personKey({ name: ' 가람 ' }), '가람');
});

test('놀이터의 동방에는 지금 동방에 잡힌 사람이 모두 있고, 칠판에는 오늘 일정이 적힌다', () => {
  const a = app(), club = (time, date = TODAY) => clone(a.playClub(at(date, time))), names = c => c.list.map(p => p.name).sort(), add = (id, e) => { a.db.events[id] = a.state.events[id] = { place: 'room', ts: 9, ...e }; a.referenceInvalidate(); };
  let c = club('14:59'); assert.deepEqual(names(c), ['나래'], '동방 사용표에 적은 개인 연습'); assert.deepEqual([c.list[0].id, c.list[0].part, c.list[0].act, c.list[0].s], ['m_na', 'guitar', 'play', at(TODAY, '13:00')]); assert.equal(c.label, '나래 연습 13:00~15:00'); assert.equal(c.song, '');
  assert.deepEqual(c.board, [{ at: '13:00', name: '나래 연습', now: true }, { at: '18:00', name: '모닥불', now: false }, { at: '23:00', name: '유나래 연습', now: false }], '밖에서 하는 합주(20:00)는 적지 않는다');
  c = club('15:00'); assert.deepEqual(names(c), []); assert.equal(c.label, ''); assert.equal(c.next, '오늘 18:00 모닥불'); assert.equal(c.ended.m_na, at(TODAY, '15:00')); assert.equal(club('15:30').ended.m_na, undefined, '나간 지 오래면 더 볼 것이 없다');
  c = club('18:00'); assert.deepEqual(names(c), ['나래', '다온결', '보라별', '이든찬']); assert.equal(c.song, '모닥불'); assert.equal(c.label, '모닥불 합주 18:00~20:00'); assert.deepEqual(c.list.map(p => p.part).sort(), ['bass', 'drum', 'guitar', 'mic'], '명부의 파트대로 악기를 든다'); assert.ok(c.list.every(p => p.s === at(TODAY, '18:00')));
  assert.deepEqual(names(club('20:00')), []); assert.equal(club('20:00').next, '오늘 23:00 유나래 연습'); assert.match(club('00:10', '2026-12-24').next, /^\S+ \d\d:\d\d \S/, '오늘 것이 없으면 다음 날 것을 알려 준다');
  /* 회의에서는 앉아 있고, 밖에서 하는 일정에는 오지 않는다. 이름에 연습이 들어가면 악기를 든다 */
  const e = { start: at(TODAY, '15:00'), end: at(TODAY, '16:00'), people: { m_ga: true, m_sw: true } }; add('x1', { ...e, title: '운영진 회의' }); c = club('15:10'); assert.deepEqual(c.list.map(p => [p.id, p.act]), [['m_ga', 'sit'], ['m_sw', 'sit']]); assert.equal(c.label, '운영진 회의 15:00~16:00'); assert.equal(c.song, '');
  add('x1', { ...e, title: '운영진 회의', people: { m_gone: true, m_ga: true } }); assert.deepEqual(names(club('15:10')), ['가람'], '명부에서 지운 사람은 나오지 않는다'); add('x1', { ...e, title: '운영진 회의', place: 'ext' }); assert.deepEqual(names(club('15:10')), []); add('x1', { ...e, title: '신입 합동 연습' }); assert.ok(club('15:10').list.every(p => p.act === 'play'));
  /* 명부에 없는 이름도 그 이름으로 와 있다. 한 사람이 두 곳에 적혀 있어도 한 번만 나온다 */
  a.state.roomBoardData = a.db.roomBoard = { [TODAY]: { g: { '15:00': { 바람결: 1, 가람: 1 }, '15:30': { 바람결: 1 } }, d: { '15:00': { '드럼 오디션': 1 } } } }; a.referenceInvalidate(); c = club('15:10'); assert.equal(new Set(c.list.map(p => p.id)).size, c.list.length); assert.deepEqual(names(c), ['가람', '드럼 오디션', '바람결', '서우빛']); assert.equal(c.list.find(p => p.id === 'm_ga').part, 'mic', '같이 하는 일정이 개인 연습보다 먼저다'); assert.deepEqual(c.list.filter(p => p.id.startsWith('n:')).map(p => p.part).sort(), ['drum', 'guitar']); assert.ok(c.board.some(b => b.name === '드럼 오디션'), '사람 이름이 아니면 적은 대로 둔다');
  a.state.members = {}; a.state.events = {}; a.state.roomBoardData = {}; a.state.allSched = {}; a.rosterChanged(); a.referenceInvalidate(); c = club('15:10'); assert.deepEqual([c.list, c.board, c.label, c.next, c.song], [[], [], '', '', '']);
});

test('미리보기는 메모리에만 쓰고 실제 데이터베이스 주소를 남기지 않는다', async () => {
  const server = await startPreview({ sample: true, port: 5480, today: TODAY });
  try {
    const page = await (await fetch(server.url)).text(), post = (name, body) => fetch(`${server.url}__preview/${name}`, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
    assert.doesNotMatch(page, /gstatic\.com\/firebasejs/); assert.match(page, /연습용 미리보기/);
    const own = path => `b/${SAMPLE_KEY}/${path}`, ask = path => fetch(`${server.url}__preview/read?path=${encodeURIComponent(path)}`), read = path => ask(own(path)).then(r => r.json());
    for (const path of ['events/x', 'b/otherotherotherotherother2/events/x', 'b', '']) assert.equal((await ask(path)).status, 401, `열쇠 없이는 읽지 못한다: ${path}`);
    assert.equal((await fetch(`${server.url}__preview/write`, { method: 'POST', body: JSON.stringify({ updates: { [own('events/x/title')]: '회의', 'events/x/title': '회의' } }) })).status, 401); assert.equal((await read('events/x')).value, null, '하나라도 열쇠 밖이면 아무것도 저장하지 않는다');
    await post('write', { updates: { [own('events/x/title')]: '회의', [own('events/e1/people/m_ga')]: null } });
    assert.equal((await read('events/x')).value.title, '회의'); assert.equal((await read('events/e1/people/m_ga')).value, null);
    const { version } = await read('events/x');
    assert.equal((await post('swap', { path: own('events/x'), version: version - 1, value: null })).ok, false);
    assert.equal((await post('swap', { path: own('events/x'), version, value: null })).ok, true); assert.equal((await read('events/x')).value, null);
  } finally { server.close(); }
});
