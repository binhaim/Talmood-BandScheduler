import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { readAt, writeAt, startPreview } from './preview-server.mjs';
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
    window: { matchMedia: q => ({ matches: /min-width/.test(q) }) }, localStorage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) }, console: { error() {} }, setTimeout: () => 0, clearTimeout() {},
    mock: {
      ref: (_db, path = '') => path, push: path => ({ key: `new${writes.length}`, path }), get: async path => snap(path), onValue: () => () => {},
      update: async (path, patch) => { if (options.reject) throw new Error('rejected'); const all = Object.keys(patch); if (all.some(x => all.some(y => y.startsWith(x + '/')))) throw new Error('진짜 Firebase는 한 번에 쓰는 자리끼리 겹치면 거절한다'); for (const [k, v] of Object.entries(patch)) { const p = [path, k].filter(Boolean).join('/'); writes.push([p, clone(v)]); writeAt(db, p, clone(v)); } },
      set: async (path, v) => { writes.push([path, clone(v)]); writeAt(db, path, clone(v)); }, remove: async path => { writes.push([path, null]); writeAt(db, path, null); },
      runTransaction: async (path, change) => { const next = change(clone(readAt(db, path))); if (next === undefined) return { committed: false, snapshot: snap(path) }; writes.push([path, 'transaction']); writeAt(db, path, clone(next)); return { committed: true, snapshot: snap(path) }; },
    },
    say: message => messages.push(message),
  });
  vm.runInContext(`${source}\nFB=mock;render=()=>{};doRender=()=>{};paintQuick=()=>{};toast=say;
    globalThis.api={state,textHit,searchPeople,parseNames,personKey,judge,rosterChanged,referenceInvalidate,addMembers,updateMembers,deleteMember,promoteTiers,tierGens,makeGens,moveGen,memberDrop,splitGen,defaultGen,CLICK,unlistedNames,saveEvent,deleteEvent,moveEvent,openQuickAdd,openEventEdit,quickSave,quickJudge,roomFreeAt,runUndo,busyAll,rehearsalPeople,zonesFor,pickOf,itemById,membersSorted,whoOptions,addToSong,addSongs,renameMember,renamePerson};`, context);
  const a = context.api;
  Object.assign(a.state, { screen: 'landing', aggMonth: '2026-12', aggDay: TODAY, aggWeek: '2026-12-21', aggView: 'week', index: clone(db.projectIndex), members: clone(db.members) ?? {}, events: clone(db.events) ?? {}, gens: clone(db.gens) ?? {}, roomBoardData: clone(db.roomBoard) ?? {},
    allSched: Object.fromEntries(Object.entries(db.projects).map(([pid, p]) => [pid, { config: clone(p.config), schedule: clone(p.schedule) ?? {}, ignored: {} }])),
    availBy: Object.fromEntries(Object.entries(db.projects).map(([pid, p]) => [pid, clone(p.avail) ?? {}])) });
  a.rosterChanged();
  return { ...a, db, writes, messages };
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

test('미리보기는 메모리에만 쓰고 실제 데이터베이스 주소를 남기지 않는다', async () => {
  const server = await startPreview({ sample: true, port: 5480, today: TODAY });
  try {
    const page = await (await fetch(server.url)).text(), post = (name, body) => fetch(`${server.url}__preview/${name}`, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
    assert.doesNotMatch(page, /gstatic\.com\/firebasejs/); assert.match(page, /연습용 미리보기/);
    const read = path => fetch(`${server.url}__preview/read?path=${encodeURIComponent(path)}`).then(r => r.json());
    await post('write', { updates: { 'events/x/title': '회의', 'events/e1/people/m_ga': null } });
    assert.equal((await read('events/x')).value.title, '회의'); assert.equal((await read('events/e1/people/m_ga')).value, null);
    const { version } = await read('events/x');
    assert.equal((await post('swap', { path: 'events/x', version: version - 1, value: null })).ok, false);
    assert.equal((await post('swap', { path: 'events/x', version, value: null })).ok, true); assert.equal((await read('events/x')).value, null);
  } finally { server.close(); }
});
