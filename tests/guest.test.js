// 게스트에게 나가는 것과 게스트의 자리. 이름과 제목이 새지 않는지, 자리가 없거나 빼앗겼을 때 어떻게 되는지 본다
import assert from 'node:assert/strict';
import test from 'node:test';
import { AGAIN_MS, BEAT_MS, FREE_MS, GAP_MS, GONE_MS, OPEN_PLAY, REST_MS, SEATS, clubAt, createGuest, createMirror, crushOf, cueOf, diffPlay, freeSeat, openClub, openLine, openWho, raps, staleSay, startAt, token, visitors } from '../guest-core.js';
import { spot } from '../play-core.js';

const NOW = Date.UTC(2026, 8, 9, 9, 30), H = 3600e3, PART = { d: 'drum', g: 'guitar' };
const members = { m1: { name: '가람', tier: 'main', gen: 42, part: 'g', ts: 1 }, m2: { name: '나래', tier: 'sub', ts: 2 }, m3: { name: '새미', part: '<b>', ts: 3 } };
const tick = () => new Promise(ok => setImmediate(ok));

test('명부에서는 번호와 파트 한 글자만 나간다', () => {
  assert.deepEqual(openWho(members), { m1: 'g', m2: 'x', m3: 'x' }); assert.deepEqual(openWho(null), {});
});

test('동방에는 누가 언제 있는지만 나가고, 이름과 제목은 나가지 않는다', () => {
  const slots = [
    { s: NOW - H, e: NOW + H, act: 'play', title: '겨울 공연 합주', people: [{ mid: 'm1', part: 'g', name: '가람' }, { mid: '', part: 'd', name: '손님이름' }] },
    { s: NOW + 2 * H, e: NOW + 3 * H, act: 'sit', title: '연습', people: [{ mid: 'm2', name: '나래' }] },
    { s: NOW + 30 * H, e: NOW + 31 * H, act: 'play', people: [{ mid: 'm1' }] }, { s: NOW - 5 * H, e: NOW - 4 * H, act: 'play', people: [{ mid: 'm1' }] }, { s: NOW, e: NOW + H, act: 'play', people: [] },
  ], raw = openClub(slots, NOW);
  assert.deepEqual(JSON.parse(raw), [[NOW - H, NOW + H, 'play', [['m1', 'g'], ['', 'd']]], [NOW + 2 * H, NOW + 3 * H, 'sit', [['m2', '']]]]);
  assert.doesNotMatch(raw, /[가-힣]/); assert.equal(openClub([...slots].reverse(), NOW + 60e3), raw, '순서나 분이 달라도 같은 글이라 다시 적지 않는다');
  const now = clubAt(raw, NOW, p => PART[p]); assert.deepEqual(now.list, [{ id: 'm1', name: '', part: 'guitar', act: 'play', s: NOW - H }, { id: 'n:0.1', name: '', part: 'drum', act: 'play', s: NOW - H }]); assert.deepEqual([now.song, now.label, now.next, now.board], ['', '', '', []]);
  assert.deepEqual(clubAt(raw, NOW + H + 60e3, p => PART[p]).ended, { m1: NOW + H }, '방금 끝난 사람은 무대로 걸어 나온다'); assert.deepEqual(clubAt(raw, NOW + 2 * H, p => PART[p]).list.map(x => [x.id, x.act]), [['m2', 'sit']]);
  for (const bad of ['', '{', '5', 'null', '[1,[1,2],[1,2,3,4],null]', '[[0,9e99,"play",[null,5,{}]]]', null]) assert.doesNotThrow(() => clubAt(bad, NOW, p => PART[p]), String(bad));
});

test('놀이터에서는 고른 것만 나간다', () => {
  assert.deepEqual(OPEN_PLAY, ['looks', 'at', 'art', 'put', 'show', 'hit', 'bug', 'say', 'tone']);
  for (const path of ['say', 'say/m1/text', 'best/a1/m1', 'stamp/x', 'bug', 'bug/n', 'hit', 'looks', 'art/a1/name', 'show/who', 'at/m1/x', 'intro', 'intro/m1', 'intro/m1/text', 'intro/m1/line', 'ice', 'ice/i0101', 'ice/i0101/name', 'ice/i0101/text']) assert.equal(openLine(path, 'x'), undefined, path);
  assert.deepEqual(openLine('art/a1', { kind: 'prop', name: '가람이 만든 것', by: '#m1', px: 'abc', ts: 5 }), { kind: 'prop', px: 'abc' }); assert.deepEqual(openLine('art/a2', { kind: 'inst', hold: 'hand', px: 'abc', name: '이름' }), { kind: 'inst', px: 'abc', hold: 'hand' });
  assert.equal(openLine('art/a1', { kind: 'other', px: 'abc' }), null); assert.equal(openLine('looks/m1', 'x'.repeat(4001)), null); assert.equal(openLine('at/m1', null), null); assert.equal(openLine('at/m1', '1,2,r,idle,0'), '1,2,r,idle,0');
  assert.equal(openLine('hit/m1', 'drum,1,3'), 'drum,1,3'); assert.equal(openLine('bug/now', { w: 7, m: 'm1' }), 7, '누가 잡았는지는 나가지 않는다'); assert.equal(openLine('bug/now', { w: 'x' }), null); assert.deepEqual(diffPlay({ bug: { now: { w: 7, m: 'm1' }, n: { m1: 3 } } }, members, {}), { 'bug/now': 7 });
});

test('고른 악기 소리는 정해진 꼴일 때만 나가고, 명부에서 지운 사람의 것은 거둔다', () => {
  assert.equal(openLine('tone/m1', 'drum=808;keys=piano;'), 'drum=808;keys=piano;'); assert.equal(openLine('tone/m1', null), null, '기본으로 돌아가면 밖에서도 지운다');
  for (const bad of ['', '가람', 'drum=808', 'name=garam;', 'drum=가람;', 'drum=808;가람', 'drum=808;\n', 'x'.repeat(81), 'drum=808;'.repeat(12), 7, true, { drum: '808' }, ['drum=808;']]) assert.equal(openLine('tone/m1', bad), null, JSON.stringify(bad)); for (const path of ['tone', 'tone/m1/drum', 'tone/']) assert.equal(openLine(path, 'drum=808;'), undefined, path);
  const play = { tone: { m1: 'drum=808;', m2: '가람', gone: 'bass=slap;' } }; assert.deepEqual(diffPlay(play, members, { tone: { m2: 'mic=oo;', gone: 'bass=slap;' } }), { 'tone/m1': 'drum=808;', 'tone/m2': null, 'tone/gone': null }); assert.deepEqual(diffPlay(play, members, { tone: { m1: 'drum=808;' } }), {}); assert.deepEqual(diffPlay({}, members, { tone: { m1: 'drum=808;' } }), { 'tone/m1': null });
});

test('말풍선은 글과 때만 나가고, 말한 사람의 화면이 내보낸 것만 밖에 있다', () => {
  assert.deepEqual(openLine('say/m1', { text: '한 곡만 더!', ts: 5, name: '가람' }), { text: '한 곡만 더!', ts: 5 }); assert.equal(openLine('say/m1', null), null, '지우면 밖에서도 지운다');
  for (const bad of ['안녕', { text: '안녕' }, { text: '', ts: 1 }, { text: '가'.repeat(61), ts: 1 }, { text: 5, ts: 1 }, { text: '안녕', ts: 'x' }]) assert.equal(openLine('say/m1', bad), null, JSON.stringify(bad));
  const said = (text, ago = 0) => ({ text, ts: NOW - ago }), here = { m1: said('안녕', 2 * H) }, stale = (there, now = {}) => staleSay(there, members, NOW, now);
  assert.deepEqual(diffPlay({ say: { m1: said('부원끼리', 9e4), m2: said('방금') } }, members, {}, NOW), {}, '안쪽에만 있는 말은 내보내지 않는다'); assert.deepEqual(diffPlay({ say: here }, members, { say: here }, NOW), {}); assert.deepEqual(diffPlay({}, members, { say: here }, NOW), { 'say/m1': null }, '지운 말');
  assert.deepEqual(stale({ m1: said('안녕', 2 * H) }, { m1: said('새 말', H) }), { 'say/m1': null }, '새 말이 나가지 못했으면 옛말이라도 거둔다'); assert.deepEqual(stale({ m1: said('안녕', 2 * H) }, { m1: said('새 말', 3e3) }), {}, '방금 한 말은 그 화면이 적는 중이다');
  assert.deepEqual(staleSay({ m1: said('어제', 24 * H), m2: said('오늘', 23 * H), gone: said('나간 사람'), m3: '몰래' }, members, NOW), { 'say/gone': null, 'say/m1': null, 'say/m3': null }, '하루가 지났거나 명부에 없는 사람의 말'); assert.deepEqual(staleSay({ m1: said('앞선 시계', -720 * H), m2: said('조금 앞선 시계', -3e5) }, members, NOW), { 'say/m1': null }); assert.deepEqual(staleSay(null, members, NOW), {});
});

test('밖에 적힌 것을 다른 줄만 맞춘다', () => {
  const play = { looks: { m1: 'L', gone: 'L' }, at: { m1: '1,2,r,idle,0' }, say: { m1: { text: '안녕', ts: 1 } }, art: { a1: { kind: 'prop', name: '이름', by: '#m1', px: 'p', ts: 1 } }, put: { a1: '5,5', a9: '1,1' }, best: { a1: { m1: 3 } }, intro: { m1: { text: '부원끼리 보는 소개', tmi: '왼손잡이' } } };
  const up = diffPlay(play, members, { at: { m1: '0,0,r,idle,0', gone: '1,1,r,idle,0' }, art: { a0: { kind: 'prop', px: 'old' } }, say: { m1: '몰래' } });
  assert.deepEqual(up, { 'looks/m1': 'L', 'at/m1': '1,2,r,idle,0', 'at/gone': null, 'art/a1': { kind: 'prop', px: 'p' }, 'art/a0': null, 'put/a1': '5,5', 'say/m1': null });
  const there = { looks: { m1: 'L' }, at: { m1: '1,2,r,idle,0' }, art: { a1: { kind: 'prop', px: 'p' } }, put: { a1: '5,5' } }; assert.deepEqual(diffPlay(play, members, there), {}, '같으면 아무것도 적지 않는다');
  assert.deepEqual(diffPlay(play, members, { ...there, art: { a1: { kind: 'prop', px: 'p', name: '이름' } } }), { 'art/a1': { kind: 'prop', px: 'p' } }, '더 적힌 칸이 있으면 다시 적는다');
});

test('걷는 동안의 자리는 마지막 것만 모아 적고, 못 적으면 조금 있다가 다시 적는다', async () => {
  const sent = [], waits = []; let bad = 0, go; const m = createMirror({ live: () => true, random: () => 0, wait: ms => { waits.push(ms); return tick(); }, post: async up => { if (bad-- > 0) throw new Error('같은 순간'); sent.push(up); if (go) await go; } });
  m.put({ 'at/m1': '1,1,r,walk,0' }); m.put({ 'at/m1': '2,1,r,walk,0', 'at/m2': '5,5,r,idle,0' }); assert.equal(m.put({ 'best/a1/m1': 3 }), false); assert.equal(m.put({ 'intro/m1': { text: '부원끼리 보는 소개' } }), false); for (let i = 0; i < 9; i++) await tick();
  assert.deepEqual(sent, [{ 'at/m1': '2,1,r,walk,0', 'at/m2': '5,5,r,idle,0' }]); assert.equal(m.left, 0);
  bad = 2; m.put({ 'at/m1': '3,1,r,idle,0' }); for (let i = 0; i < 12; i++) await tick(); assert.deepEqual(sent.slice(1), [{ 'at/m1': '3,1,r,idle,0' }]);
  const warn = console.warn; console.warn = () => {}; try { bad = 99; m.put({ 'at/m1': '4,1,r,idle,0' }); for (let i = 0; i < 30; i++) await tick(); } finally { console.warn = warn; } assert.equal(sent.length, 2); assert.equal(m.left, 0, '계속 안 되면 그만둔다');
  const slow = [], quiet = createMirror({ wait: ms => { slow.push(ms); return tick(); }, post: async up => { sent.push(up); } }); quiet.put({ 'at/m1': '1,1,r,idle,0' }); for (let i = 0; i < 5; i++) await tick(); quiet.put({ 'say/m1': { text: '안녕', ts: 1 } }); for (let i = 0; i < 5; i++) await tick(); assert.deepEqual(slow, [1500, 1500, 1500], '가만히 있다가 한 말은 바로 적는다'); sent.length = 2;
  bad = 0; m.put({ 'at/m1': '5,1,r,idle,0' }); for (let i = 0; i < 9; i++) await tick(); assert.deepEqual(sent.at(-1), { 'at/m1': '5,1,r,idle,0' }, '그만둔 뒤에도 다음 것은 적는다');
});

test('걷다가 말하거나 지우면 쉬던 것을 그만두고 바로 적는다', async () => {
  const sent = [], m = createMirror({ wait: () => new Promise(() => {}), post: async up => { sent.push(up); } }), a = { text: '안녕', ts: 1 }, some = async () => { for (let i = 0; i < 9; i++) await tick(); };   // 쉬는 시간이 끝나지 않는다
  m.put({ 'at/m1': '1,1,r,walk,0' }); await some(); assert.deepEqual(sent, []); m.put({ 'say/m1': a }); await some(); assert.deepEqual(sent, [{ 'at/m1': '1,1,r,walk,0', 'say/m1': a }], '적기 전에 쉬던 중');
  m.put({ 'at/m1': '2,1,r,idle,0' }); await some(); assert.equal(sent.length, 1, '걷기만 하면 쉬던 대로 쉰다'); m.put({ 'say/m1': null }); await some(); assert.deepEqual(sent[1], { 'at/m1': '2,1,r,idle,0', 'say/m1': null }, '적고 나서 쉬던 중'); assert.equal(m.left, 0);
});

test('게스트가 친 음, 누른 효과, 잡은 바퀴벌레', () => {
  const all = { g0: { u: 'x', at: '1,2,r,play,0,c1', hit: 'drum,1,3', t: NOW }, g1: { u: 'x', hit: 'drum,1,3', t: NOW }, g2: { u: 'x', at: '1,2,r,idle,0,s1', t: NOW }, fx: { v: 'fire,1,2', t: NOW }, bug: { w: 9, t: NOW } };
  assert.deepEqual(raps(all), { 'guest:g0': 'drum,1,3' }, '나간 사람이 쳐 둔 것은 빼고'); assert.equal(cueOf(all, all.fx.t + 2000), 'fire,1,2'); assert.equal(cueOf(all, all.fx.t + 7000), '', '지난 효과는 다시 나오지 않는다'); assert.equal(crushOf(all).w, 9); assert.deepEqual([raps(null), cueOf(null, 1), crushOf({ bug: { w: '9' } })], [{}, '', null]); assert.equal(freeSeat(all, NOW, new Set(), () => 0), 'g3'); assert.deepEqual(Object.keys(visitors(all, NOW)), ['g0', 'g2']);
});

test('게스트의 자리는 스무 개다', () => {
  const full = Object.fromEntries(Array.from({ length: SEATS }, (_, i) => [`g${i}`, { u: 'x', at: '1,2,r,idle,0', t: NOW }])); assert.equal(SEATS, 20);
  assert.equal(freeSeat({}, NOW, new Set(), () => 0), 'g0'); assert.equal(freeSeat({ g0: full.g0 }, NOW, new Set(), () => 0), 'g1'); assert.equal(freeSeat(full, NOW), '');
  assert.equal(freeSeat({ ...full, g7: { u: 'x', t: NOW } }, NOW), 'g7', '방금 나간 자리'); assert.equal(freeSeat({ ...full, g7: { ...full.g7, t: NOW - FREE_MS - 6e3 } }, NOW), 'g7', '소식이 끊긴 지 오래된 자리'); assert.equal(freeSeat({ ...full, g7: { u: 'x', t: NOW } }, NOW, new Set(['g7'])), '');
  assert.deepEqual(visitors({ g0: full.g0, g1: { u: 'x', t: NOW }, g2: { ...full.g2, t: NOW - GONE_MS - 1 }, g20: full.g0, m1: full.g0 }, NOW), { g0: '1,2,r,idle,0' }); assert.match(token(), /^[a-z0-9]{8}$/); assert.equal(new Set(Array.from({ length: SEATS }, (_, i) => startAt('g' + i, 1).split(',')[0])).size, SEATS, '처음 서는 데가 서로 다르다'); for (let i = 0; i < SEATS; i++) { const [x, y] = startAt('g' + i, 1).split(',').map(Number); assert.deepEqual(spot(x, y), { x, y }); } assert.ok(BEAT_MS < FREE_MS && FREE_MS < GONE_MS);
});

/* 가짜 시계와 가짜 데이터베이스로 게스트 하나를 돌린다 */
function room({ seats = {}, deny = () => false } = {}) {
  let t = NOW, n = 0; const jobs = new Map(), on = {}, db = { guest: { ...seats }, open: { who: { m1: 'g' }, club: '[]', play: { at: { m1: '1,2,r,idle,0' } } } }, log = [], calls = { read: 0, link: 0, sleep: 0, wake: 0, set: [] }; let shown, hide = false, off = false, last = null;
  const tell = () => on.guest?.(structuredClone(db.guest)), write = (path, v) => { const id = path.split('/')[1]; db.guest[id] = { ...v, t }; tell(); };
  const link = async () => { calls.link++; return { stamp: 'now', on(path, f) { on[path] = f; if (path === 'guest') f(structuredClone(db.guest)); else if (path === 'open/who') f(db.open.who); else if (path === 'open/club') f(db.open.club); else if (path.startsWith('open/play/')) f(db.open.play[path.slice(10)] || null); }, async set(path, v) { calls.set.push([t, path, v]); if (deny(path, v)) throw new Error('401'); write(path, v); }, last(path, v) { last = [path, v]; }, sleep() { calls.sleep++; }, wake() { calls.wake++; } }; };
  const guest = createGuest({ read: async path => { calls.read++; if (off) throw new Error('끊김'); return structuredClone(db[path]); }, link, show: v => { shown = v; log.push(v.note); }, hidden: () => hide, now: () => t, later: (f, ms) => { jobs.set(++n, { at: t + ms, f }); return n; }, stop: id => jobs.delete(id), random: () => 0 });
  const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
  return { guest, db, calls, on, tell, settle, get shown() { return shown; }, get last() { return last; }, hide(v) { hide = v; }, off(v) { off = v; }, async pass(ms) { const end = t + ms; await settle(); for (;;) { const [id, job] = [...jobs].filter(([, j]) => j.at <= end).sort((a, b) => a[1].at - b[1].at)[0] || []; if (!job) break; jobs.delete(id); t = job.at; job.f(); await settle(); } t = end; } };
}
const quiet = async f => { const w = console.warn; console.warn = () => {}; try { await f(); } finally { console.warn = w; } };

test('게스트가 들어와 자리를 잡고, 걷는 동안 너무 자주 보내지 않고, 가만히 있어도 자리를 지킨다', async () => {
  const r = room(); await r.guest.start(); await r.settle(); assert.equal(r.guest.id, 'g0'); assert.equal(r.shown.me, 'guest:g0'); assert.equal(r.shown.note, ''); assert.match(r.shown.visitors.g0, /^\d+,\d+,r,idle,0,s\d+$/); assert.deepEqual(r.shown.who, { m1: 'g' }); await r.pass(400); assert.deepEqual(r.last[0], 'guest/g0'); assert.equal(r.last[1].at, undefined, '창을 닫으면 서버가 나간 것으로 적는다');
  await r.pass(200); r.calls.set.length = 0; for (let i = 0; i < 10; i++) r.guest.move(`${i},200,r,walk,0,s1`); await r.pass(1000);
  assert.ok(r.calls.set.length <= 2, `${r.calls.set.length}번`); assert.equal(r.db.guest.g0.at, '9,200,r,walk,0,s1'); for (let i = 1; i < r.calls.set.length; i++) assert.ok(r.calls.set[i][0] - r.calls.set[i - 1][0] >= GAP_MS);
  r.calls.set.length = 0; await r.pass(10 * 60e3); assert.ok(r.calls.set.length >= 9 && r.calls.set.length <= 12, `10분에 ${r.calls.set.length}번`); assert.equal(r.guest.id, 'g0'); assert.equal(r.calls.link, 1);
});

test('친 음은 자리와 같이 적고, 효과와 바퀴벌레는 따로 적는다. 끊겼다 이어지면 바로 다시 선다', async () => {
  const r = room(); await r.guest.start(); await r.settle(); await r.pass(500); r.guest.rap('drum,1,1'); await r.pass(300); assert.equal(r.db.guest.g0.hit, 'drum,1,1'); assert.match(r.db.guest.g0.at, /idle/, '서 있던 자리 그대로'); r.guest.move('9,200,r,walk,0,s1'); await r.pass(300); assert.equal(r.db.guest.g0.hit, 'drum,1,1');
  assert.equal(await r.guest.cue('fire,1,2'), true); assert.equal(r.db.guest.fx.v, 'fire,1,2'); assert.equal(r.shown.cue, 'fire,1,2'); await r.guest.squash(7); assert.equal(r.shown.crush.w, 7);
  r.on['.info/connected'](true); const n = r.calls.set.length; await r.pass(100); assert.equal(r.calls.set.length, n, '처음 이어진 것은 넘긴다'); r.on['.info/connected'](false); r.db.guest.g0 = { u: r.db.guest.g0.u, t: NOW }; r.on['.info/connected'](true); await r.pass(200); assert.match(r.db.guest.g0.at, /^9,200/);
  const s = room({ deny: path => path === 'guest/fx' || path === 'guest/bug' }); assert.equal(await s.guest.cue('fire,1,2'), false, '들어오기 전'); await s.guest.start(); await s.settle(); assert.equal(await s.guest.cue('fire,1,2'), false, '앞의 것이 끝나지 않았다'); await assert.rejects(s.guest.squash(7));
});

test('자리가 없으면 이어 두지 않고 멈춘 무대를 보여 주다가, 나면 들어간다', async () => {
  const seats = Object.fromEntries(Array.from({ length: SEATS }, (_, i) => [`g${i}`, { u: 'x', at: '1,2,r,idle,0,s1', t: NOW + 1e9 }])), r = room({ seats });
  await r.guest.start(); await r.settle(); assert.equal(r.guest.id, ''); assert.equal(r.shown.note, 'full'); assert.equal(r.shown.me, ''); assert.equal(r.calls.link, 0, '실시간 연결을 만들지 않는다'); assert.deepEqual(r.shown.who, { m1: 'g' }, '무대는 보인다'); r.guest.move('1,2,r,walk,0,s1'); await r.settle(); assert.equal(r.calls.set.length, 0);
  delete r.db.guest.g3; await r.pass(AGAIN_MS + 100); assert.equal(r.guest.id, 'g3'); assert.equal(r.shown.note, ''); assert.equal(r.calls.link, 1);
});

test('자리를 빼앗기면 다른 자리로 옮기고, 거절된 자리는 건너뛴다', async () => {
  const r = room({ deny: path => path === 'guest/g0' }); await r.guest.start(); await r.settle(); assert.equal(r.guest.id, 'g1'); const at = r.db.guest.g1.at;
  r.db.guest.g1 = { u: 'another1', at: '5,5,r,idle,0,s1', t: NOW }; r.tell(); await r.pass(500); assert.equal(r.guest.id, 'g2'); assert.equal(r.db.guest.g2.at, at, '서 있던 자리 그대로'); assert.equal(r.db.guest.g1.u, 'another1');
});

test('다른 창을 보면 자리를 비우고, 돌아오면 다시 들어간다. 끊기면 다시 해 본다', async () => {
  const r = room(); await r.guest.start(); await r.settle(); r.hide(true); r.guest.seen(); await r.pass(REST_MS / 2); r.hide(false); r.guest.seen(); await r.pass(REST_MS); assert.equal(r.guest.id, 'g0', '잠깐 다녀오면 그대로');
  r.hide(true); r.guest.seen(); await r.pass(REST_MS + 100); assert.equal(r.guest.id, ''); assert.equal(r.db.guest.g0.at, undefined); assert.equal(r.calls.sleep, 1); r.hide(false); r.guest.seen(); await r.pass(100); assert.ok(r.guest.id); assert.match(r.db.guest[r.guest.id].at, /idle/); assert.deepEqual([r.calls.wake, r.calls.link], [1, 1]);
  const h = room(); h.hide(true); await h.guest.start(); await h.settle(); assert.equal(h.guest.id, ''); h.hide(false); h.guest.seen(); await h.pass(50); assert.equal(h.guest.id, 'g0', '안 보이는 창에서 열렸어도 보이면 바로 들어간다');
  await quiet(async () => { const s = room(); s.off(true); await s.guest.start(); await s.settle(); assert.equal(s.shown.note, 'offline'); s.off(false); await s.pass(AGAIN_MS + 100); assert.equal(s.guest.id, 'g0'); });
});
