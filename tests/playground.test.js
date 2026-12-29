import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as Art from '../play-art.js';
import * as Core from '../play-core.js';
import * as Sound from '../play-sound.js';
import { chartOf, formatBest, judge, LEVELS, parseBest, PARTS, percent, scoreOf } from '../play-game.js';
import { dropNote, fold, noteStart, onto, putNote, region, settle, unfold } from '../play-make.js';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const seeded = n => { let r = n * 7919 + 1; return () => { r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return r / 4294967296; }; };
const ACTS = ['idle', 'walk', 'play', 'held', 'jump', 'sit', 'cheer', 'catch', 'mosh', 'slam'];
/* 규칙의 정규식을 꺼내서, 앱이 적는 글이 실제로 통과하는지 본다 */
const play = JSON.parse(read('database.rules.json')).rules.b.$key.play;
const allowed = (rule, text) => { const max = Number(/length <= (\d+)/.exec(rule)?.[1] || Infinity), re = /matches\(\/(.+?)\/\)/.exec(rule)?.[1]; return text.length <= max && (!re || new RegExp(re).test(text)); };

test('캐릭터를 글로 적고 읽어도 그대로이고, 저장할 수 있는 길이를 넘지 않는다', () => {
  const looks = [...Art.TEMPLATES.map(t => t.look), ...Array.from({ length: 200 }, (_, i) => Art.randomLook(seeded(i)))];
  for (const look of looks) {
    const text = Art.formatLook(look), back = Art.parseLook(text);
    assert.ok(back, text); assert.equal(Art.formatLook(back), text); assert.ok(allowed(play.looks.$memberId['.validate'], text), `${text.length}자`);
  }
  const dots = Object.fromEntries(Array.from({ length: Art.COLS * Art.ROWS }, (_, i) => [i, i % 3 ? '#' + (i % 36 * 4099).toString(16).padStart(6, '0') : '-'])), full = Art.formatLook({ ...looks[0], dots });
  assert.ok(full.length <= Art.MAX_TEXT, `칸을 모두 찍어도 ${full.length}자`); assert.equal(Object.keys(Art.parseLook(full).dots).length, Art.COLS * Art.ROWS);
});

test('망가진 캐릭터는 읽지 않거나 고를 수 있는 것으로 바꿔 읽는다', () => {
  for (const bad of [null, undefined, 7, {}, '', 'x', '<img src=x onerror=alert(1)>', '1|'.repeat(3000)]) { const look = Art.parseLook(bad); if (look) assert.equal(Art.formatLook(look), Art.formatLook(Art.normalizeLook(look))); }
  const odd = Art.normalizeLook({ hair: 'constructor', eyes: '__proto__', skin: 'red;background:url(x)', dots: { 9999: '#ffffff', '-1': '#ffffff', 5: 'javascript:', 6: '#abcdef' } });
  assert.deepEqual(odd.dots, { 6: '#abcdef' }); assert.match(odd.skin, /^#[0-9a-f]{6}$/); assert.ok(Art.PARTS.hair.some(([k]) => k === odd.hair) && Art.PARTS.eyes.some(([k]) => k === odd.eyes));
});

test('모든 템플릿이 모든 동작을 빠진 색 없이 그린다', () => {
  for (const { look, name } of Art.TEMPLATES) for (const act of ACTS) for (let n = 0; n < 16; n++) {
    const { data, w, h } = Art.drawFrame(look, act, n); assert.equal(data.length, w * h);
    assert.ok(data.every(v => Number.isInteger(v) && v >= -1 && v <= 0xffffff), `${name} ${act} ${n}`); assert.ok(data.filter(v => v >= 0).length > 250, `${name} ${act} ${n}`);
  }
});

test('관객은 색이 없어서 부원과 구별된다', () => {
  for (let i = 0; i < Art.EXTRA_KINDS; i++) for (const act of ['idle', 'cheer', 'mosh']) assert.ok(Art.drain(Art.drawFrame(Art.extraLook(i), act, 3)).data.every(v => v < 0 || (v >> 16) === (v & 255) && (v >> 8 & 255) === (v & 255)));
});

test('직접 그린 것도 글로 적고 읽어서 그대로이고, 가장 큰 그림도 저장된다', () => {
  for (const { art, name } of Art.STARTERS) { const back = Art.parseArt(Art.formatArt(art)); assert.deepEqual([back.w, back.h, [...back.data]], [art.w, art.h, [...art.data]], name); }
  const n = Art.MAX_SIDE, data = Int32Array.from({ length: n * n }, (_, i) => (i % 5 ? i % 3 * 0x334455 : -1)), text = Art.formatArt({ w: n, h: n, data });
  assert.ok(allowed(play.art.$artId.px['.validate'], text), `${text.length}자`); assert.deepEqual([...Art.parseArt(text).data], [...data]);
  for (const bad of [null, '', '99x99', '48,48|', 'x'.repeat(5000)]) assert.equal(Art.parseArt(bad), null);
  assert.ok(Art.blank({ w: 2, h: 2, data: Int32Array.of(-1, -1, -1, -1) }));
});

test('그림판: 크기를 바꾸면 바닥 가운데에 맞추고, 채우기는 이어진 칸만 고른다', () => {
  const dot = { w: 3, h: 3, data: Int32Array.of(-1, 7, -1, -1, 7, -1, -1, -1, -1) }, big = onto(dot, 16);
  assert.deepEqual([...big.data].flatMap((v, i) => (v >= 0 ? [[i % 16, Math.floor(i / 16)]] : [])), [[7, 14], [7, 15]]); assert.equal(settle(dot).w, 16);
  const ring = [1, 1, 1, 1, -1, 1, 1, 1, 1]; assert.deepEqual(region(ring, 3, 3, 4), { cells: [4], edge: false }); assert.equal(region([-1, 1, 1, 1, 1, 1, 1, 1, 1], 3, 3, 0).edge, true);
});

test('어디로 가든 설 수 있는 자리에 서고, 무대와 객석 사이는 뛰어서 건넌다', () => {
  const free = y => y >= Core.FLOOR.top && y <= Core.FLOOR.lip || y >= Core.FLOOR.floor && y <= Core.FLOOR.bottom;
  for (const [x, y] of [[-50, -50], [9999, 9999], [NaN, NaN], [200, 148], [200, 150], ['x', null]]) { const p = Core.spot(x, y); assert.ok(p.x >= Core.FLOOR.side && p.x <= Core.WORLD.w - Core.FLOOR.side && free(p.y), JSON.stringify([x, y, p])); }
  let p = { x: 100, y: Core.FLOOR.lip }, leaps = 0; for (let i = 0; i < 120; i++) { p = Core.walk(p, 0, 62, 1 / 60); if (p.leap) leaps++; assert.ok(free(p.y)); } assert.equal(leaps, 1); assert.ok(p.y > Core.FLOOR.floor);
  p = { x: 30, y: 230 }; const to = Core.spot(360, 112); let steps = 0; while (!p.there && steps++ < 2000) p = Core.toward(p, to, 1 / 60); assert.deepEqual([p.x, p.y], [to.x, to.y]);
  const both = Core.velocity(new Set(['l', 'd'])), one = Core.velocity(new Set(['l'])); assert.ok(Math.abs(both.vx) < Math.abs(one.vx)); assert.deepEqual(Core.velocity(new Set(['l', 'r'])), { vx: 0, vy: 0 });
});

test('자리를 적은 글은 규칙을 통과하고, 이상한 글은 읽지 않는다', () => {
  const when = Date.UTC(2026, 11, 29, 7, 4, 31), minute = Math.floor(when / 60e3) * 60e3;
  for (const where of ['stage', 'club']) for (const act of [...Core.POSES, 'walk', 'held', 'dive', 'slam', 'bump']) {
    const text = Core.formatAt({ x: 384.6, y: 232.4, dir: 'l', act, hop: 13, where, when }); assert.ok(allowed(play.at.$memberId['.validate'], text), text); assert.deepEqual(Core.parseAt(text), { x: 385, y: 232, dir: 'l', act, hop: 3, where, when: minute });
  }
  assert.deepEqual(Core.parseAt('120,200,r,idle,0'), { x: 120, y: 200, dir: 'r', act: 'idle', hop: 0, where: 'stage', when: 0 }, '곳을 적지 않은 자리는 무대다'); assert.ok(allowed(play.at.$memberId['.validate'], '120,200,r,idle,0'));
  assert.equal(Core.parseAt('120,148,r,idle,0,c1').y, 148, '동방에는 턱이 없다'); assert.notEqual(Core.parseAt('120,148,r,idle,0,s1').y, 148);
  for (const bad of ['', 'a,b,l,idle,0', '1,2,x,idle,0', '1,2,l,idle', '1,2,l,<b>,0', '1,2,l,idle,0,x5', '1,2,l,idle,0,c', '1,2,l,idle,0,c1,2', null, 5]) assert.equal(Core.parseAt(bad), null, String(bad));
  for (const bad of ['1,2,l,idle,0,x5', '1,2,l,idle,0,c', '1,2,l,idle,0,c1,2']) assert.equal(allowed(play.at.$memberId['.validate'], bad), false, bad);
  for (const where of ['stage', 'club']) { const put = Core.formatPut({ x: 3, y: 999, dir: 'r', where }); assert.ok(allowed(play.put.$artId['.validate'], put)); assert.deepEqual(Core.parsePut(put), { ...Core.place(3, 999), dir: 'r', where }); } assert.equal(Core.parsePut('200,200,r').where, 'stage'); assert.equal(Core.parsePut('200,200,r,x'), null);
  for (const kind of Object.keys(Core.FX)) { const text = Core.formatFx(kind, 1790000000000.7, 99999); assert.ok(allowed(play.show.fx['.validate'], text), text); assert.equal(Core.parseFx(text).kind, kind); } assert.equal(Core.parseFx('boom,1790000000000,1'), null);
});

test('동방에는 지금 일정이 있는 사람이 있고, 스스로 움직이면 간 곳에 있고, 놀러 간 사람은 돌아온다', () => {
  const m = 60e3, s = 1790000040000, e = s + 120 * m, at = (where, when) => Core.parseAt(Core.formatAt({ x: 200, y: 200, dir: 'r', act: 'idle', hop: 0, where, when })), here = (a, slot, now, ended) => { const r = Core.whereIs(a, slot, now, ended); return r.where + (r.seat ? ' 자리' : ''); }, slot = { s };
  assert.equal(here(null, null, s), 'stage'); assert.equal(here(null, slot, s), 'club 자리', '한 번도 움직이지 않은 사람도 와 있다'); assert.equal(here(at('stage', s - 5 * m), slot, s), 'club 자리', '시작 전에 무대에 있었어도 시간이 되면 온다');
  assert.equal(here(at('stage', s + 3 * m), slot, s + 4 * m), 'stage', '합주 중에 무대로 나갔다'); assert.equal(here(at('stage', s + 3 * m), slot, e - 1), 'stage'); assert.equal(here(at('club', s + 3 * m), slot, e - 1), 'club', '동방 안에서 자리를 옮긴 사람은 끝날 때까지 거기 있다');
  assert.equal(here(at('club', s + 3 * m), null, e, e), 'stage', '일정이 끝나면 나간다'); assert.equal(here(at('club', e - m), null, e, e), 'stage', '끝나기 직전에 움직였어도 나간다'); assert.equal(here(at('club', e + m), null, e + 2 * m, e), 'club', '끝난 뒤에 다시 들어왔으면 있는다');
  assert.equal(here(at('club', s), null, s + Core.VISIT_MS - m), 'club', '일정 없이 놀러 갔다'); assert.equal(here(at('club', s), null, s + Core.VISIT_MS), 'stage', '가만히 있으면 무대로 돌아온다'); assert.equal(here(at('club', s - 5 * m), slot, s + m), 'club 자리', '먼저 와서 기다리던 사람도 제 악기 앞에 앉는다');
  assert.equal(here(at('club', s + 3 * m), null, s), 'club', '시계가 조금 다른 것은 괜찮다'); assert.equal(here(at('club', s + 6e9), null, s), 'stage', '먼 앞날에 움직였다고 적혀 있어도 눌러앉지 않는다'); assert.equal(here(at('stage', s + 6e9), slot, s), 'club 자리');
});

test('동방의 자리: 누가 보아도 같고, 겹치지 않고, 드럼과 건반은 놓인 자리에 앉는다', () => {
  const list = n => Array.from({ length: n }, (_, i) => ({ id: 'm_' + Core.hash('x' + i).toString(36), part: ['drum', 'guitar', '', 'bass', 'mic', '', 'keys'][i % 7], act: 'play' }));
  for (const n of [1, 2, 4, 5, 7, 12, 16]) {
    const l = list(n), a = Core.seatsFor(l), b = Core.seatsFor([...l].reverse()); assert.equal(a.size, n); for (const o of l) { assert.deepEqual(a.get(o.id), b.get(o.id), '적힌 차례가 달라도 같은 자리다'); if (o.part) assert.equal(a.get(o.id).part, o.part); }
    const all = [...a.values()]; for (const p of all) { assert.deepEqual(Core.spot(p.x, p.y, 'club'), { x: p.x, y: p.y }, '설 수 있는 자리다'); assert.ok(Core.SEATS[p.part]); } for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y) > 9, `${n}명: ${JSON.stringify([all[i], all[j]])}`);
  }
  const band = Core.seatsFor(['a', 'b', 'c', 'd', 'e'].map(id => ({ id, part: '', act: 'play' }))); assert.deepEqual([...band.values()].map(p => p.part).sort(), ['bass', 'drum', 'guitar', 'keys', 'mic'], '파트를 모르면 다섯 파트를 하나씩 맡는다'); assert.deepEqual(Core.seatsFor([{ id: 'a', part: 'drum', act: 'play' }, { id: 'b', part: '', act: 'play' }]).get('b').part, 'bass', '이미 있는 파트는 피한다'); assert.equal(Core.seatsFor([{ id: 'a', part: 'bass', act: 'play' }, { id: 'b', part: '', act: 'play' }]).get('b').part, 'drum', '비어 있는 드럼부터 맡는다');
  const talk = Core.seatsFor([{ id: 'a', part: 'drum', act: 'sit' }, { id: 'b', part: 'mic', act: 'sit' }]); assert.ok([...talk.values()].every(p => p.part === 'sit'), '회의에서는 악기 앞에 앉지 않는다'); assert.equal(Core.seatsFor([]).size, 0);
});

test('동방 그림은 색이 없고, 캐릭터가 없는 사람도 파트에 맞는 악기를 들고 나온다', () => {
  const grey = a => a.data.every(v => v < 0 || (v >> 16) === (v >> 8 & 255) && (v & 255) === (v >> 8 & 255)), room = Art.drawClub(), box = Art.CLUB_AT;
  for (const [name, a] of [['방', room], ['문', Art.drawDoor(false)], ['열린 문', Art.drawDoor(true)], ...[0, 1, 2].map(i => ['메트로놈', Art.drawBeat(i)]), ...[0, 7, 12, 18, 23].map(h => ['창밖', Art.drawSky(h)]), ...['drum', 'keys', 'mic'].map(k => [k, Art.drawSpare(k)]), ...Art.drawFurniture().map(o => ['가구', o.art])]) assert.ok(a.w > 0 && grey(a), name);
  assert.equal(room.w, Art.ROOM.w); assert.equal(room.h, Art.ROOM.h); assert.notDeepEqual(Art.drawSky(12).data, Art.drawSky(23).data, '밤에는 창밖이 어둡다'); assert.ok(box.board.w >= 100 && box.door.x < Core.CLUB.door.x && Core.CLUB.door.x < box.door.x + 28, '문 앞에서 나온다');
  for (const part of ['drum', 'guitar', 'bass', 'mic', 'keys']) for (const seed of [1, 77, 123456789, Core.hash('n:바람결')]) { const look = Art.plainLook(seed, part); assert.equal(Art.soundOf(look, null), part); assert.deepEqual(Art.plainLook(seed, part), look, '볼 때마다 같은 모습이다'); assert.ok(Art.parseLook(Art.formatLook(look))); for (const act of ACTS) for (let n = 0; n < 4; n++) assert.ok(Art.drawFrame(look, act, n).data.some(v => v >= 0)); }
  assert.ok(Art.parseLook(Art.formatLook(Art.plainLook(5, 'sit'))), '회의에 온 사람도 모습이 있다');
});

test('월 오브 데스와 모쉬핏: 끊기지 않게 움직이고, 객석을 벗어나지 않고, 제자리로 돌아온다', () => {
  for (const kind of Object.keys(Core.PIT)) for (let i = 0; i < 160; i++) {
    const n = Core.hash('사람' + i), from = Core.spot(15 + n % 370, 158 + (n >>> 7) % 75), p = { from, back: i % 2 ? from : Core.spot(200, 170), seed: n, k: i / 160, side: i % 2 ? 1 : -1 }; let was = null, clash = 1e9;
    for (let ms = 0; ms <= Core.PIT[kind]; ms += 16) {
      const at = Core.pitAt(kind, ms, p); assert.ok(at.x >= 4 && at.x <= 396 && at.y >= 150 && at.y <= 238 && at.up >= 0, `${kind} ${ms}ms ${JSON.stringify(at)}`); assert.ok(ACTS.includes(at.act));
      if (was) assert.ok(Math.hypot(at.x - was.x, at.y - was.y) < 10, `${kind} ${ms}ms에 순간 이동`); was = at; if (kind === 'wall' && Math.abs(ms - Core.WALL.clash) < 9) clash = Math.abs(at.x - 200);
    }
    if (kind === 'wall') assert.ok(clash < 30, '가운데에서 만난다'); assert.ok(Math.hypot(was.x - p.back.x, was.y - p.back.y) < 1, '제자리로');
  }
  const calls = Array.from({ length: 50 }, (_, i) => Core.pitCall('wall', i * 100)).filter((t, i, l) => t !== l[i - 1]); assert.deepEqual(calls, ['월 오브 데스', '3', '2', '1', '돌격', '']);
});

test('슬램은 보는 쪽에 있는 사람만 밀어낸다', () => {
  const me = { x: 200, y: 200, dir: 'r' }, ahead = { x: 210, y: 204 }, behind = { x: 188, y: 200 }, far = { x: 230, y: 200 }, lower = { x: 208, y: 220 };
  assert.deepEqual(Core.slamHits(me, [ahead, behind, far, lower]), [ahead]); assert.deepEqual(Core.slamHits({ ...me, dir: 'l' }, [ahead, behind, far, lower]), [behind]);
  assert.equal(Core.slamSpot(me).x, 200 + Core.SLAM.far); assert.ok(Core.bumpSpot(ahead, 'r').x > ahead.x); assert.deepEqual(Core.slamSpot({ x: 380, y: 200, dir: 'r' }), { x: 385, y: 200 });
  const b = { from: ahead, to: Core.bumpSpot(ahead, 'r', 1) }; assert.equal(Core.bumpAt(b, 0).x, ahead.x); assert.ok(Core.bumpAt(b, Core.SLAM.fall / 2).up > 5); assert.deepEqual(Core.bumpAt(b, 9999), { ...b.to, up: 0 });
});

test('연주하는 파트가 많을수록 관객이 늘고, 아무도 없으면 관객도 없다', () => {
  const n = [0, 1, 2, 3, 4, 5].map(Core.crowdFor); assert.equal(n[0], 0); n.slice(1).forEach((v, i) => assert.ok(v > n[i])); assert.equal(n[5], Core.CROWD.length);
  for (const p of Core.CROWD) assert.deepEqual(Core.spot(p.x, p.y), p, '객석에 선다');
});

test('말풍선은 한 줄로 다듬고, 이모지를 자르지 않고, 하루 뒤에 사라진다', () => {
  assert.equal(Core.cleanSay('  소리\n질러!\t\u0000 '), '소리 질러!'); const long = Core.cleanSay('가'.repeat(59) + '🎸🎸'); assert.ok(long.length <= Core.SAY_MAX && !/[\ud800-\udbff]$/.test(long)); assert.equal(Core.cleanSay(null), '');
  const now = 1.79e12; assert.deepEqual(Core.liveSay({ text: '안녕', ts: now - 1000 }, now), { text: '안녕', ts: now - 1000 }); assert.equal(Core.liveSay({ text: '안녕', ts: now - Core.SAY_MS - 1 }, now), null); assert.equal(Core.liveSay({ text: '안녕' }, now), null); assert.equal(Core.liveSay(null, now), null);
});

test('곡을 글로 적고 읽어도 그대로이고, 판에 폈다 접어도 소리가 같다', () => {
  for (const { id, name, score } of Sound.SONGS) {
    const song = Sound.normalizeSong(score), text = Sound.formatSong(song); assert.ok(allowed(play.art.$artId.px['.validate'], text) && text.length <= Sound.SONG_TEXT); assert.equal(Sound.formatSong(Sound.parseSong(text)), text, name); assert.ok(allowed(play.show.song['.validate'], id));
    const again = fold(unfold(song)); for (const [t] of Sound.TRACKS) for (let i = 0; i < Sound.MAX_STEPS; i++) { const a = song[t] && Sound.noteAt(song[t], i), b = again[t] && Sound.noteAt(again[t], i); assert.equal(a?.n, b?.n, `${name} ${t} ${i}`); }
  }
  for (const bad of [null, '', 'x', '{"bpm":1}', '~'.repeat(2000)]) { const s = Sound.parseSong(bad); if (s) assert.ok(Sound.formatSong(s).length <= Sound.SONG_TEXT); }
});

test('악보: 새 음은 덮은 자리의 옛 음을 자르고, 지우면 이음줄까지 지운다', () => {
  assert.equal(putNote('....', 1, 5, 2), '.5-.'); assert.equal(putNote('3---', 1, 5, 1), '35..'); assert.equal(putNote('..7-', 1, 5, 2), '.5-.'); assert.equal(dropNote('.5--', 1), '....'); assert.equal(noteStart('.5--', 3), 1); assert.equal(noteStart('....', 2), -1);
});

test('리듬 게임: 어느 곡 어느 파트든 열 단계가 차례로 어려워지고, 손으로 칠 수 있는 악보다', () => {
  assert.equal(LEVELS.length, 10); assert.equal(new Set(LEVELS.map(l => l.name)).size, 10); LEVELS.slice(1).forEach((l, i) => { const was = LEVELS[i]; assert.ok(l.rate > was.rate && l.fall < was.fall && l.great < was.great && l.good < was.good && l.speed >= was.speed && l.gap <= was.gap, l.name); });
  for (const { name, score } of Sound.SONGS) for (const [part] of PARTS) { let before = 0; for (const { no, rate } of LEVELS) {
    const c = chartOf(Sound.normalizeSong(score), part, no), sec = c.steps * c.ms / 1000, at = `${name} ${part} ${no}단계`, per = c.notes.length / sec, seen = [-1e9, -1e9, -1e9, -1e9]; assert.ok(sec > 20 && sec < 60, `${at} ${sec}초`); assert.ok(per > before * 1.04 && per <= rate + 0.05, `${at}: 1초에 ${per.toFixed(2)}개`); before = per;
    c.notes.forEach((n, i) => { assert.ok(n.lane >= 0 && n.lane <= 3 && n.len >= 1 && n.track, at); if (i) assert.ok(n.t >= c.notes[i - 1].t, at); assert.ok(n.t - seen[n.lane] >= 100, `${at}: 한 손가락을 ${Math.round(n.t - seen[n.lane])}ms 만에 다시 쓴다`); seen[n.lane] = n.t; });
    const own = c.notes.filter(n => n.own); assert.equal(c.mine.size, own.length, at); if (no < 4) assert.equal(new Set(c.notes.map(n => n.i)).size, c.notes.length, `${at}: 쉬운 단계에서는 한 번에 하나만 누른다`);
  } }
  assert.deepEqual(chartOf(Sound.normalizeSong({ bass: '0...' }), 'guitar', 5).notes, []); for (const odd of [undefined, 'easy', NaN]) assert.equal(chartOf(Sound.normalizeSong(Sound.SONGS[0].score), 'bass', odd).notes.length, chartOf(Sound.normalizeSong(Sound.SONGS[0].score), 'bass', 2).notes.length);
  assert.deepEqual([[60, 1], [60, 5], [-60, 10], [70, 10]].map(([off, no]) => judge(off, no)), ['great', 'good', 'good', '']); assert.equal(percent(10, 0, 10), 100); assert.equal(percent(0, 0, 0), 0); assert.equal(percent(10, 0, 10, 4), 90, '헛치면 깎인다'); assert.equal(percent(0, 1, 10, 90), 0); assert.deepEqual([scoreOf(100, 1), scoreOf(50, 6), scoreOf(100, 10)], [100, 300, 1000]);
});

test('게임 기록은 규칙을 통과하고, 있을 수 없는 점수는 읽지 않는다', () => {
  const rule = play.best.$songId.$memberId['.validate']; for (const [part] of PARTS) for (const { no } of LEVELS) { const b = { score: scoreOf(100, no), combo: 1234, part, level: no, ts: 1790000000000 }, text = formatBest(b); assert.ok(allowed(rule, text), text); assert.deepEqual(parseBest(text), b); }
  for (const bad of ['101,1,drum,1,1790000000000', '1001,1,drum,10,1790000000000', '50,1,kazoo,3,1790000000000', '50,1,drum,0,1790000000000', '50,1,drum,11,1790000000000', '50,1,drum,easy,1790000000000', '', null]) assert.equal(parseBest(bad), null, String(bad));
});

test('월 오브 데스와 모쉬핏의 음악은 움직임과 길이가 같고, 부딪히는 순간에 터진다', () => {
  for (const kind of Object.keys(Core.PIT)) { const s = Sound.SCENES[kind]; assert.ok(Math.abs(s.steps * Sound.stepMs(s) - Core.PIT[kind]) < 1, kind); for (const t of ['kick', 'snare', 'bass', 'guitar', 'crash', 'roar', 'shout']) assert.equal(s[t].length, s.steps, `${kind} ${t}`); for (const t of ['kick', 'guitar', 'crash']) assert.ok(Sound.noteAt(s[t], 0), '첫 박에 연다'); }
  const s = Sound.SCENES.wall, step = ms => ms / Sound.stepMs(s), whole = ms => Math.abs(step(ms) - Math.round(step(ms))) < 0.01 && Math.round(step(ms)) % 4 === 0; for (const k of ['split', 'wait', 'clash', 'leave']) assert.ok(whole(Core.WALL[k]), `${k}은 박에 맞는다`); for (const k of ['in', 'leave']) assert.ok(Math.abs(Core.RING[k] / Sound.stepMs(Sound.SCENES.pit) % 16) < 0.01, k);
  const hit = Math.round(step(Core.WALL.clash)); for (const t of ['kick', 'guitar', 'bass', 'crash', 'roar', 'thud']) assert.ok(Sound.noteAt(s[t], hit), t); for (const t of ['kick', 'snare', 'hat', 'crash', 'guitar', 'bass']) for (const i of [hit - 1, hit - 2]) assert.equal(Sound.noteAt(s[t], i), null, '부딪히기 직전에는 잠깐 멎는다');
});

test('음악을 갈아 끼우면 하던 곡은 멎고, 여는 음을 놓치지 않고, 끝나면 하던 곡으로 돌아온다', async () => {
  const played = [], node = kind => new Proxy(function () {}, { get: (_, k) => (k === 'start' ? at => played.push({ kind, at }) : k === 'getChannelData' ? () => new Float32Array(8) : k === Symbol.toPrimitive ? () => 0 : node(kind)), set: () => true, apply: () => node(kind) }), began = performance.now();
  const ctx = new Proxy({}, { get: (_, k) => (k === 'state' ? 'running' : k === 'sampleRate' ? 8 : k === 'currentTime' ? (performance.now() - began) / 1000 : k === 'resume' || k === 'suspend' ? () => {} : () => node(k)) });
  const band = Sound.createBand(() => ctx), wait = ms => new Promise(r => setTimeout(r, ms)); band.setSong(Sound.normalizeSong(Sound.SONGS[0].score)); band.setCrew({}); band.start(); await wait(90); assert.equal(played.length, 0, '아무도 연주하지 않으면 조용하다');
  band.cut({ ...Sound.SCENES.wall, from: Sound.clockNow() }); assert.ok(played.length >= 5, '무대에 아무도 없어도 바로 울린다'); const first = played.length; await wait(60); assert.ok(played.length < first + 12, '여는 음은 한 번만 친다');
  band.cut(); await wait(20); const after = played.length; await wait(120); assert.equal(played.length, after, '끝나면 하던 곡으로 돌아가고, 연주하는 사람이 없으면 다시 조용하다'); band.stop();
});

test('동방에서 혼자 연습하면 박마다 메트로놈이 울린다', () => {
  let n = 0; const node = () => new Proxy(function () {}, { get: (_, k) => (k === 'start' ? () => n++ : k === 'getChannelData' ? () => new Float32Array(8) : k === Symbol.toPrimitive ? () => 0 : node()), set: () => true, apply: () => node() }), ctx = new Proxy({}, { get: (_, k) => (k === 'state' ? 'running' : k === 'sampleRate' ? 8 : k === 'currentTime' ? 0 : () => node()) });
  const count = crew => { const band = Sound.createBand(() => ctx); band.setSong(Sound.normalizeSong(Sound.SONGS[0].score)); band.setCrew(crew); n = 0; band.render(0, 32, 0); return n; }, solo = count({ guitar: 1 }); assert.ok(solo > 0); assert.equal(count({ guitar: 1, tick: 1 }) - solo, 8); assert.equal(count({}), 0);
});

/* 글자는 기준선 위로 열한 줄이고, g와 y의 꼬리는 아래로 두 줄까지 내려온다 */
test('무대 턱의 전광판은 글자가 잘리지 않고 위아래로 자리가 남는다', () => {
  const room = Art.drawRoom(), row = y => room.data[(y + room.oy) * room.w + 200 + room.ox], { y, h, base } = Art.LED; assert.ok(base - 11 >= 2, '흰 모서리와 붙지 않는다'); assert.ok(h - base >= 2, '꼬리가 들어간다');
  for (let i = 0; i < h; i++) assert.equal(row(y + i), 0x1c1c1c, `전광판 ${i}번째 줄`); assert.equal(row(y - 1), 0xf4f4f4); assert.notEqual(row(y + h), 0x1c1c1c);
});
test('놀이터의 파일은 같은 판끼리 불러오고, 배포와 미리보기에 빠짐없이 들어간다', () => {
  const files = readdirSync(new URL('../', import.meta.url)).filter(f => /^play[-.].*\.?(js|css)$/.test(f)), deploy = read('.github/workflows/deploy-pages.yml'), preview = read('tests/preview-server.mjs'), check = JSON.parse(read('package.json')).scripts.check; assert.equal(files.length, 7);
  const versions = new Set([read('index.html'), ...files.map(read)].flatMap(s => [...s.matchAll(/play(?:-\w+)?\.(?:js|css)\?v=(\d+)/g)].map(m => m[1]))); assert.equal(versions.size, 1, [...versions].join(', '));
  for (const f of files) { assert.ok(deploy.includes(f), `배포: ${f}`); assert.ok(preview.includes(`'/${f}'`), `미리보기: ${f}`); if (f.endsWith('.js')) assert.ok(check.includes(f), `검사: ${f}`); }
});
