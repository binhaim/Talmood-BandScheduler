import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as Bug from '../play-bug.js';
import * as Core from '../play-core.js';

const DAY = Date.parse('2026-09-09T00:00:00+09:00'), first = Bug.windowOf(DAY), plans = Array.from({ length: Math.ceil(864e5 / Bug.WINDOW) }, (_, i) => Bug.plan(first + i));
const rest = p => p.legs.filter(l => !l.run && l.cut === undefined), wait = () => new Promise(r => setTimeout(r, 0));
/* 화면 없이 무대를 흉내 낸다. t는 시계, now는 화면의 시각 */
function room(mid, saves = []) {
  const at = { t: 0, now: 1000 }, me = mid ? { mid, x: 200, y: 200, where: 'club', hopAt: -1e9, seed: 1, tall: 34 } : undefined;
  const bug = Bug.createBug({ toCanvas: a => a, still: () => false, folk: () => (me ? [me] : []), shown: c => ({ x: c.x, y: c.y, up: 0 }), wake() {}, band: { on: false }, me: () => me, name: id => ({ a: '가람', b: '나래' })[id] || '', club: () => true, sign: () => null, clock: () => at.t }); let settle;
  bug.save = up => { saves.push(up); return new Promise((ok, no) => { settle = { ok, no }; }); }; return { bug, me, at, saves, done: () => settle.ok(), refuse: () => settle.no(new Error('PERMISSION_DENIED')) };
}

test('바퀴벌레는 시계만으로 정해져서 어느 화면에서나 같다', async () => {
  const other = await import('../play-bug.js?screen=2'), times = Array.from({ length: 4000 }, (_, i) => DAY + Core.hash('t' + i) % 864e5); let seen = 0;
  for (const t of times) { const b = Bug.bugAt(t); assert.deepEqual(other.bugAt(t), b); if (b) seen++; } for (const t of times.reverse()) assert.deepEqual(other.bugAt(t), Bug.bugAt(t), '먼저 본 때가 달라도 같다'); assert.ok(seen > 150 && seen < 450, `${seen}번`);
  assert.notDeepEqual(Bug.plan(first).legs[0], Bug.plan(first + 1).legs[0]);
});

test('하루 동안 너무 잦지도 드물지도 않게, 20초에서 25초씩 나온다', () => {
  assert.ok(864e5 / plans.length > 4 * 60e3 && 864e5 / plans.length < 7 * 60e3); let before = 0;
  for (const p of plans) {
    const life = p.end - p.start; assert.ok(life >= 19900 && life <= 25100, `${life}ms`); assert.ok(p.start >= p.w * Bug.WINDOW + 40e3 && p.end <= (p.w + 1) * Bug.WINDOW - 40e3, '칸의 끝에 걸치지 않는다');
    if (before) assert.ok(p.start - before > 60e3 && p.start - before < 10 * 60e3, `${p.start - before}ms 만에`); before = p.end;
    assert.equal(Bug.bugAt(p.start - 1), null); assert.equal(Bug.bugAt(p.start).w, p.w); assert.equal(Bug.bugAt(p.end - 1).w, p.w); assert.equal(Bug.bugAt(p.end), null);
    assert.equal(Bug.nextBug(p.start - 1).w, p.w); assert.equal(Bug.nextBug(p.end - 1).w, p.w); assert.equal(Bug.nextBug(p.end).w, p.w + 1);
  }
  for (const k of Object.keys(Bug.HOLES)) assert.ok(plans.some(p => p.from === k) && plans.some(p => p.to === k), `${k}에서도 나온다`);
});

test('바닥으로만 다니고, 가구 밑에서 나와 다른 가구 밑으로 들어가고, 갑자기 옮겨 가지 않는다', () => {
  for (const p of plans) {
    assert.notEqual(p.from, p.to); let was = null; const from = Bug.HOLES[p.from], to = Bug.HOLES[p.to];
    for (let t = p.start; t < p.end; t += 16) {
      const b = Bug.bugAt(t), at = `${p.w} ${t - p.start}ms ${JSON.stringify(b)}`; assert.ok(b.x >= 10 && b.x <= 394 && b.y <= 232 && b.y >= (b.cut === null ? 108 : b.cut - 10), at); assert.ok(b.face >= 0 && b.face < 8);
      if (was) assert.ok(Math.hypot(b.x - was.x, b.y - was.y) < 4.5, '순간 이동 ' + at); if (b.cut !== null) assert.ok([from.x, to.x].includes(b.x), at); was = b;
    }
    const a = Bug.bugAt(p.start), z = Bug.bugAt(p.end - 1); assert.deepEqual([a.x, a.y], [from.x, from.base - 9], '가구 밑에 숨어 있다가'); assert.ok(Math.hypot(z.x - to.x, z.y - (to.base - 9)) < 2, '가구 밑으로 사라진다');
    for (const l of rest(p)) assert.ok(!(l.b.x < 54 && l.b.y < 128), '문 앞에서는 쉬지 않는다');
  }
});

test('쉴 때가 있어서, 걸어가 밟거나 손가락으로 누를 수 있다', () => {
  for (const p of plans) {
    const l = rest(p).filter(l => l.ms >= 500); assert.ok(l.length >= 4, `${p.w}: ${l.length}번`); assert.ok(l.every(l => l.ms < 5000), '한자리에 오래 있지 않는다');
    for (const { b, t } of l) { const now = p.start + t + 200, bug = Bug.bugAt(now); assert.ok(Bug.stepped(bug, Core.spot(b.x, b.y, 'club')), `발이 닿는 자리다 ${JSON.stringify(b)}`); assert.ok(Bug.tapped(now, b, true, 4 / 3)); }
  }
  const p = plans[0], { b, t } = rest(p).filter(l => l.ms > 500)[1], now = p.start + t + 300, near = (dx, dy = 0) => ({ x: b.x + dx, y: b.y + dy });
  assert.ok(Bug.tapped(now, near(10, 7), true, 4 / 3), '폰에서는 손가락만큼 빗나가도 된다'); assert.ok(!Bug.tapped(now, near(17), true, 4 / 3)); assert.ok(!Bug.tapped(now, near(10, 7), true, 4 / 3, true), '캐릭터를 누른 것이면 더 가까워야 한다');
  assert.ok(Bug.tapped(now, near(6), false, 2.5)); assert.ok(!Bug.tapped(now, near(11), false, 2.5), '마우스는 좁다');
  const at = Bug.bugAt(now); assert.ok(Bug.stepped(at, near(8))); assert.ok(!Bug.stepped(at, near(13))); assert.ok(Bug.stepped(at, near(13), true), '뛰어서 밟으면 더 넓다'); assert.ok(!Bug.stepped(at, near(0, 13), true)); assert.ok(!Bug.stepped(null, b));
  assert.ok(!Bug.stepped(Bug.bugAt(p.start + 700), Bug.HOLES[p.from]), '머리만 내밀었을 때는 밟히지 않는다'); assert.ok(!Bug.tapped(p.start - 1000, Bug.HOLES[p.from], true, 4 / 3)); assert.ok(!Bug.tapped(p.end + 500, Bug.HOLES[p.to], true, 4 / 3));
  const dash = p.legs.filter(l => l.run && l.ms > 230)[1], late = p.start + dash.t + 225, gone = ago => Bug.bugAt(late - ago); assert.ok(Math.hypot(gone(0).x - gone(140).x, gone(0).y - gone(140).y) > 12); assert.ok(Bug.tapped(late, gone(140), true, 4), '눈에 보인 자리를 눌렀으면 그 사이에 지나갔어도 봐준다'); assert.ok(!Bug.tapped(late, gone(220), false, 4), '한참 전에 지나간 자리는 아니다');
});

test('잡으면 한 줄로 알리고, 두 사람이 넘게 잡았으면 앞선 사람에게 1위라고 적는다', () => {
  const name = id => ({ a: '가람', b: '나래' })[id] || ''; assert.deepEqual(Bug.record(7, 'a', null), { now: { w: 7, m: 'a' }, 'n/a': 1 }); assert.deepEqual(Bug.record(7, 'a', 4), { now: { w: 7, m: 'a' }, 'n/a': 5 });
  assert.equal(Bug.caughtLine('가람', 'a', { a: 1 }, name), '가람 님이 바퀴벌레를 잡았습니다. 1마리째'); assert.equal(Bug.caughtLine('가람', 'a', { a: 3, b: 2 }, name), '가람 님이 바퀴벌레를 잡았습니다. 3마리째, 1위');
  for (const n of [{ a: 2, b: 2 }, { a: 2, b: 5 }, { a: 2, gone: 1 }]) assert.equal(Bug.caughtLine('가람', 'a', n, name), '가람 님이 바퀴벌레를 잡았습니다. 2마리째', JSON.stringify(n)); assert.equal(Bug.caughtLine('', 'x', { x: 3 }, name), '', '명부에 없는 사람은 적지 않는다');
  const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules.b.$key.play.bug; assert.deepEqual(rules.now.w['.validate'].match(/\* (\d+)/g), [`* ${Bug.WINDOW}`, `* ${Bug.WINDOW}`], '규칙도 같은 길이로 센다');
});

test('누르거나 밟아서 잡고, 한 번 잡힌 것은 다시 나오지 않는다', async () => {
  const p = plans[3], l = rest(p).filter(l => l.ms > 500 && l.t > 1500)[0], t = p.start + l.t + 200;
  { const { bug, at, saves, done } = room('a'); at.t = t; assert.equal(bug.tap(l.b, true, 1.3, false), false, '누가 잡았는지 모르는 동안에는 잡지 않는다'); bug.feed({ now: { w: p.w - 1, m: 'b' }, n: { a: 2, b: 1 } }); assert.equal(bug.tap({ x: l.b.x + 60, y: l.b.y }, true, 1.3, false), false); assert.ok(bug.now); assert.equal(bug.tap(l.b, true, 1.3, false), true); assert.deepEqual(saves, [Bug.record(p.w, 'a', 2)]); assert.equal(bug.now, null); assert.equal(bug.flat.m, 'a'); assert.equal(bug.tap(l.b, true, 1.3, false), false); done(); await wait(); assert.equal(bug.now, null, '저장된 것이 돌아오기 전에도 다시 살아나지 않는다'); }
  { const { bug, me, at, saves } = room('a'); bug.feed({}); at.t = t; Object.assign(me, Core.spot(l.b.x, l.b.y, 'club')); assert.equal(bug.step(1000), true); assert.equal(saves.length, 0, '가만히 서 있으면 지나가도 밟지 않는다'); me.moving = true; bug.step(1016); assert.deepEqual(saves, [Bug.record(p.w, 'a', 0)]); assert.ok(performance.now() - me.hopAt < 200, '밟으면 한 번 뛴다'); assert.ok(Math.abs(bug.flat.x - me.x) > 10, '발 옆에 놓인다'); }
  { const { bug, me, at, saves } = room('a'); bug.feed({}); at.t = t; Object.assign(me, { x: l.b.x + 12, y: Math.max(112, l.b.y), hopAt: 1000 }); bug.step(1100); assert.equal(saves.length, 0, '떠오르는 중에는 밟지 않는다'); bug.step(1000 + Core.HOP.ms); assert.equal(saves.length, 1, '내려앉으면서 밟는다'); }
  { const { bug, at, saves } = room(''); bug.feed({}); at.t = t; assert.ok(bug.now); assert.equal(bug.tap(l.b, true, 1.3, false), false, '캐릭터가 없으면 구경만 한다'); bug.step(1000); assert.equal(saves.length, 0); }
});

test('동시에 잡으면 먼저 저장된 사람의 것이고, 늦은 화면은 조용히 바뀐다', async () => {
  const p = plans[5], l = rest(p).filter(l => l.ms > 500 && l.t > 1500)[1], t = p.start + l.t + 200;
  { const { bug, at, refuse } = room('a'); bug.feed({ n: { a: 1 } }); at.t = t; bug.tap(l.b, false, 2.5, false); bug.feed({ now: { w: p.w, m: 'b' }, n: { a: 1, b: 1 } }); refuse(); await wait(); assert.equal(bug.flat.m, 'b'); assert.equal(bug.now, null); }
  { const { bug, at, refuse } = room('a'); bug.feed({}); at.t = t; bug.tap(l.b, false, 2.5, false); refuse(); await wait(); assert.equal(bug.flat, null, '저장하지 못했으면 잡은 것이 아니다'); assert.ok(bug.now); assert.equal(bug.tap(l.b, false, 2.5, false), false, '막힌 화면에서 거듭 누르지 않는다'); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat.m, 'b'); assert.equal(bug.now, null); }
  { const { bug, at } = room('a'); at.t = t; bug.feed({}); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat.m, 'b', '남이 잡은 것도 내 화면에서 납작해진다'); assert.ok(Math.hypot(bug.flat.x - l.b.x, bug.flat.y - l.b.y) < 1, '있던 자리에서'); }
  { const { bug, me, at } = room('b'); at.t = t; bug.feed({}); Object.assign(me, { x: l.b.x - 28, y: l.b.y, dir: 'r' }); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat.foot, false, '가만히 서 있던 사람은 눌러서 잡은 것이다'); }
  { const { bug, me, at } = room('b'); at.t = t; bug.feed({}); Object.assign(me, { x: l.b.x - 28, y: l.b.y, dir: 'r', seen: performance.now() }); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat.foot, true, '걷던 사람은 화면에서 조금 못 미쳤어도 밟은 것이다'); assert.ok(bug.flat.x > l.b.x, '곧 다가올 발에 가리지 않는다'); }
  { const { bug, at } = room('a'); at.t = t; bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat, null, '열기 전에 잡힌 것은 알리지 않는다'); assert.equal(bug.now, null); at.t = plans[6].start + 3000; assert.ok(bug.now, '다음 것은 나온다'); }
  { const { bug, at } = room('a'); at.t = t; bug.feed({}); assert.ok(bug.now); bug.feed(null); assert.equal(bug.now, null, '아직 모르는 동안에는 나오지 않는다'); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat, null, '자리를 비운 사이에 잡힌 것은 알리지 않는다'); }
  { const { bug, at, refuse } = room('a'); at.t = t; bug.feed({}); bug.tap(l.b, false, 2.5, false); bug.feed(null); assert.equal(bug.step(performance.now()), true, '잡자마자 나갔다 돌아와도 멈추지 않는다'); refuse(); await wait(); assert.equal(bug.flat, null); }
  for (const early of [9000, p.start - p.w * Bug.WINDOW + 20e3]) { const { bug, at } = room('a'); at.t = p.start - early; bug.feed({}); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat?.m, 'b', '시계가 늦은 화면에서도 누가 잡았는지는 보인다'); assert.deepEqual([bug.flat.x, bug.flat.y], [Bug.HOLES[p.from].x, Bug.HOLES[p.from].base + 7]); }
  { const { bug, at } = room('a'); at.t = t; bug.feed({}, { w: p.w, t: p.start - 60e3 }); assert.ok(bug.now, '나오기 전에 잡았다는 것은 믿지 않는다'); assert.equal(bug.flat, null); bug.feed({}, { w: p.w, t }); assert.equal(bug.now, null); assert.equal(bug.flat.m, 'guest', '게스트가 잡은 것'); }
  { const { bug, at } = room('a'); at.t = p.end + 6000; bug.feed({}); bug.feed({ now: { w: p.w, m: 'b' }, n: { b: 1 } }); assert.equal(bug.flat, null, '지나간 것은 알리지 않는다'); }
});

test('납작해진 것은 가구 앞의 바닥에 온전히 놓이고, 밟았으면 발 옆에 놓인다', () => {
  for (const p of plans) for (let t = p.start; t < p.end; t += 100) { const b = Bug.bugAt(t), f = Bug.laid(b); if (b.cut !== null) assert.ok(f.y - 6 > b.cut, '가구에 붙지 않는다'); else assert.deepEqual(f, { x: b.x, y: b.y }); if (b.peek) continue;
    for (const [dx, dy] of [[-8, 0], [8, 0], [0, 6], [0, -6], [0, 0]]) { const c = { ...Core.spot(b.x + dx, b.y + dy, 'club'), dir: 'r' }, g = Bug.laid(b, c), at = JSON.stringify({ b, c, g }); assert.ok(g.x >= 8 && g.x <= 392 && g.y >= 112 && g.y <= 233, at); if (c.x < 376) assert.ok(Math.abs(g.x - c.x) > 10 && !(g.x + 9 >= 308 && g.x - 9 <= 381 && g.y - 6 < 135), at); if (b.cut === null && c.y > 146 && c.x < 290) assert.ok(g.y <= c.y - 3, '이름표보다 위에 있다 ' + at); } }
});

test('바퀴벌레가 화면 밖에 있으면 그쪽 가장자리에 느낌표를 붙이고, 안내는 보인 때부터 띄운다', () => {
  const p = plans.find(p => p.from === 'locker'), said = [], marks = [], view = { x: 0, y: 20, w: 292, h: 206 }, at = { t: 0 }, near = { offsetTop: 0, offsetHeight: 0, hidden: true, parentNode: { clientHeight: 300 }, after() {} }, was = globalThis.document;
  globalThis.document = { createElement: () => ({ style: {}, isConnected: true, setAttribute() {}, remove() { said.push(''); }, set textContent(v) { said.push(v); } }) };
  try {
    const me = { mid: 'a', x: 200, y: 200, where: 'stage', hopAt: -1e9, seed: 1, tall: 34 }, bug = Bug.createBug({ toCanvas: a => a, still: () => true, folk: () => [], wake() {}, band: { on: false }, me: () => me, name: () => '가람', club: () => true, sign: () => near, eye: () => view, clock: () => at.t }); bug.feed({});
    const look = ms => { at.t = p.start + ms; marks.length = said.length = 0; bug.step(1000); bug.over(1000, (_, x, y) => marks.push([x, y]), () => {}); return Bug.bugAt(at.t); };
    look(700); assert.deepEqual([marks.length, said.length], [0, 0], '살피는 동안에는 알리지 않는다'); const b = look(1500); assert.ok(b.x > view.w); assert.deepEqual(marks, [[view.w - 8, b.y - 5]]); assert.deepEqual(said, [], '보이지 않는데 누르라고 하지 않는다');
    view.x = 108; look(1600); assert.deepEqual(marks, []); assert.match(said[0], /누르거나 밟으면/); view.x = 0; look(3000); assert.equal(marks.length, 1); assert.match(said[0], /누르거나 밟으면/); look(1600 + 5800); assert.ok(!said.some(Boolean), '잠깐만 띄운다');
  } finally { if (was) globalThis.document = was; else delete globalThis.document; }
});

test('그림은 여덟 방향이 서로 다르고, 캐릭터보다 작고, 검은 선을 둘렀고, 가구 밑에서는 잘린다', () => {
  const seen = new Set(); for (let face = 0; face < 8; face++) for (const leg of [0, 1]) for (const feel of [0, 1]) { const a = Bug.drawBug(face, leg, feel); assert.equal(a.data.length, a.w * a.h); assert.ok(a.w <= 17 && a.h <= 17, `${a.w}x${a.h}`); assert.ok(a.data.every(v => v >= -1 && v <= 0xffffff)); assert.ok(a.data.filter(v => v === 0x17141c).length > 30); seen.add([a.w, ...a.data].join()); } assert.equal(seen.size, 32);
  for (const k of ['flat', 'slipper', 'bang']) assert.ok(Bug.drawExtra(k).data.some(v => v >= 0), k); const a = Bug.drawBug(2), b = Bug.below(a, 5); assert.deepEqual([b.w, b.h, b.data.length], [a.w, a.h - 5, a.w * (a.h - 5)]); assert.deepEqual([...b.data], [...a.data].slice(a.w * 5)); assert.equal(Bug.below(a, 99).h, 0); assert.equal(Bug.below(a, 0), a);
  /* 사람과 가구 사이의 알맞은 자리에 그린다 */
  const p = plans[8], l = rest(p).find(l => l.ms > 500 && l.t > 1500), { bug, at } = room('a'); bug.feed({}); at.t = p.start + l.t + 100; const y = Bug.bugAt(at.t).y, things = [{ y: y - 1 }, { y: y + 1 }, { y: 999 }]; bug.into(things, 1000, false); assert.equal(things.length, 4); assert.equal(things[1].y, y); bug.into(things, 1000, true); assert.equal(things.length, 4, '모여서 찍는 사진에는 나오지 않는다');
});
