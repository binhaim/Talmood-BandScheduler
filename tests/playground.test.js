import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as Art from '../play-art.js';
import * as Core from '../play-core.js';
import * as Sound from '../play-sound.js';
import { chartOf, formatBest, judge, keyName, KEYS, KEYS5, laneOf, LEVELS, parseBest, parseKeys, PARTS, percent, scoreOf, swapKey } from '../play-game.js';
import { dropNote, fold, noteStart, onto, putNote, region, settle, unfold } from '../play-make.js';
import { dropTone } from '../play-make.js';
import { INTRO_MAX, NAME_MAX, OLD, introText, tidy } from '../play-intro.js';
import { sampleData } from './sample-data.mjs';
import { openLine } from '../guest-core.js';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const seeded = n => { let r = n * 7919 + 1; return () => { r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return r / 4294967296; }; };
const ACTS = ['idle', 'walk', 'play', 'held', 'jump', 'sit', 'cheer', 'catch', 'mosh', 'slam', 'dance'];
/* 규칙의 정규식을 꺼내서, 앱이 적는 글이 실제로 통과하는지 본다 */
const play = JSON.parse(read('database.rules.json')).rules.b.$key.play;
const allowed = (rule, text) => { const max = Number(/length <= (\d+)/.exec(rule)?.[1] || Infinity), re = /matches\(\/(.+?)\/\)/.exec(rule)?.[1]; return text.length <= max && (!re || new RegExp(re).test(text)); };

test('게시판과 소개 방의 자리도 저장되고, 모르는 방은 거절한다', () => {
  const at = play.at.$memberId['.validate'], put = play.put.$artId['.validate'];
  for (const room of ['s', 'c', 'b', 'i', 'f']) assert.ok(allowed(at, `-75,120,r,idle,0,${room}29712345`), room);
  for (const room of ['c', 'b', 'i', 'f']) assert.ok(allowed(put, `-75,120,l,${room}`), room); assert.ok(allowed(put, '200,200,r'));
  for (const bad of ['x1', 'B1', 'bi1', 'sc1', 'b', '1', 'b1,2', 'b-1']) assert.ok(!allowed(at, `120,200,r,idle,0,${bad}`), bad);
  for (const bad of ['s', 'x', 'bi', 'B', 'b1', '', 'b,i']) assert.ok(!allowed(put, `200,200,r,${bad}`), bad);
  const seat = JSON.parse(read('database.rules.json')).rules.guest.$slot.at['.validate']; for (const room of ['b', 'i', 'f']) assert.ok(!allowed(seat, `120,200,r,idle,0,${room}29712345`), '게스트는 부원만 보는 방에 들어가지 못한다');
});

test('소개글은 줄을 살려 다듬고, 예전 칸에 적은 것은 이어 붙인다. 규칙과 길이가 같다', () => {
  const rule = play.intro.$memberId, old = OLD.map(([k]) => k), fits = (k, n) => { const text = rule[k]['.validate']; assert.ok(allowed(text, '가'.repeat(n)) && !allowed(text, '가'.repeat(n + 1)) && text.includes('newData.isString()') && text.includes('length >= 1'), k); };
  assert.deepEqual(Object.keys(rule).filter(k => !/^[.$]/.test(k)), ['text', ...old]); assert.equal(rule.$other['.validate'], false); assert.equal(rule['.write'], play.looks.$memberId['.write'], '캐릭터와 같은 사람이 적는다'); fits('text', INTRO_MAX); for (const k of old) fits(k, 60);
  assert.equal(tidy('  안녕\r\n하세요\t \u0000\n\n\n\n\n끝 \n '), '안녕\n하세요\n\n끝'); assert.equal(tidy('🎸\ud83c 곡\udfb8'), '🎸 곡', '이모지 반쪽은 남기지 않는다'); assert.equal(tidy('🎸'.repeat(250)), '🎸'.repeat(250)); const html = '<img src=x onerror=alert(1)> "따옴표" & \'작은 것\''; assert.equal(tidy(html), html, '글자는 바꾸지 않는다. 화면에 넣을 때 바꾼다');
  for (const none of [null, undefined, '', '글자', 7, [], {}, { text: '' }, { text: ' \n ' }, { text: 5 }, { text: { x: 1 } }, { line: '', food: '\u0007' }, { extra: 'x' }]) assert.equal(introText(none), '', JSON.stringify(none));
  assert.equal(introText({ text: '하나\n둘' }), '하나\n둘'); assert.equal(introText({ tmi: '왼손잡이', line: '안녕', food: ' 떡\n볶이 ', extra: '몰래' }), '안녕\n좋아하는 음식: 떡 볶이\nTMI: 왼손잡이', '예전 칸은 이름을 붙여 차례대로'); assert.equal(introText({ text: '새 글', line: '예전 화면에서 적은 것' }), '새 글\n예전 화면에서 적은 것', '새로고침하지 않은 화면에서 적은 것도 보인다');
  const full = introText(Object.fromEntries(old.map(k => [k, '가'.repeat(60)]))); assert.ok(full.length <= INTRO_MAX && tidy(full) === full, `여섯 칸을 모두 채웠어도 한 글에 다 들어간다 ${full.length}`);
  const { members, play: { intro } } = sampleData('2026-09-09'), ids = Object.keys(members), wrote = Object.keys(intro); assert.ok(wrote.every(id => ids.includes(id)) && wrote.length * 2 >= ids.length - 1 && wrote.length * 2 <= ids.length + 1, `${wrote.length}/${ids.length}`);
  assert.ok(wrote.some(id => intro[id].text?.length > INTRO_MAX - 60), '길게 적은 사람이 있다'); assert.ok(wrote.some(id => old.every(k => intro[id][k])), '예전 칸을 다 채운 사람이 있다'); for (const id of wrote) assert.ok(introText(intro[id]) && introText(intro[id]).length <= INTRO_MAX, id);
});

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
  const free = y => y >= Core.FLOOR.top && y <= Core.FLOOR.lip || y >= Core.FLOOR.floor && y <= Core.FLOOR.bottom, inClub = y => y >= Core.CLUB.top && y <= Core.CLUB.bottom;
  for (const where of Object.keys(Core.ROOMS)) for (const [x, y] of [[-50, -50], [-9999, -9999], [9999, 9999], [NaN, NaN], [200, 148], [200, 150], ['x', null]]) { const p = Core.spot(x, y, where), r = Core.roomOf(where); assert.ok(p.x >= r.x + Core.FLOOR.side && p.x <= r.x + r.w - Core.FLOOR.side && (where === 'stage' ? free : inClub)(p.y), JSON.stringify([where, x, y, p])); }
  for (const [x, y] of [[15, 110], [385, 139], [15, 158], [385, 233]]) assert.deepEqual(Core.spot(x, y), { x, y }, '좁던 때에 저장한 자리는 그대로 맞는다');
  for (const where of ['club', 'board', 'intro', 'ice']) { let q = { x: 120, y: 118 }; for (let i = 0; i < 240; i++) { const next = Core.walk(q, 0, 62, 1 / 60, where); assert.ok(!next.leap && next.y >= q.y, '턱이 없는 방에서는 뛰지 않는다'); q = next; } assert.equal(q.y, Core.CLUB.bottom); }
  let p = { x: 100, y: Core.FLOOR.lip }, leaps = 0; for (let i = 0; i < 120; i++) { p = Core.walk(p, 0, 62, 1 / 60); if (p.leap) leaps++; assert.ok(free(p.y)); } assert.equal(leaps, 1); assert.ok(p.y > Core.FLOOR.floor);
  p = { x: 30, y: 230 }; const to = Core.spot(360, 112); let steps = 0; while (!p.there && steps++ < 2000) p = Core.toward(p, to, 1 / 60); assert.deepEqual([p.x, p.y], [to.x, to.y]);
  const both = Core.velocity(new Set(['l', 'd'])), one = Core.velocity(new Set(['l'])); assert.ok(Math.abs(both.vx) < Math.abs(one.vx)); assert.deepEqual(Core.velocity(new Set(['l', 'r'])), { vx: 0, vy: 0 });
});

test('자리를 적은 글은 규칙을 통과하고, 이상한 글은 읽지 않는다', () => {
  const when = Date.UTC(2026, 11, 29, 7, 4, 31), minute = Math.floor(when / 60e3) * 60e3;
  assert.deepEqual(Core.PLACES.map(([k]) => k).sort(), Object.keys(Core.ROOMS).sort()); for (const r of Object.values(Core.ROOMS)) assert.equal(r.x + r.w / 2, Core.MID, '모든 방의 가운데가 같다');
  for (const where of Object.keys(Core.ROOMS)) for (const act of [...Core.POSES, 'walk', 'held', 'dive', 'slam', 'bump']) {
    const text = Core.formatAt({ x: 384.6, y: 232.4, dir: 'l', act, hop: 13, where, when }); assert.ok(allowed(play.at.$memberId['.validate'], text), text); assert.deepEqual(Core.parseAt(text), { x: 385, y: 232, dir: 'l', act, hop: 3, where, when: minute });
    const left = Core.formatAt({ x: -74.6, y: 300, dir: 'r', act, hop: 0, where, when }); assert.ok(allowed(play.at.$memberId['.validate'], left), left); assert.deepEqual([Core.parseAt(left).x, Core.parseAt(left).y], { club: [15, 233], stage: [-75, 300], board: [-74, 233], intro: [-74, 233], ice: [-74, 233] }[where].map((v, i) => (i || where === 'club' || where === 'stage' ? v : -75)), '넓힌 데는 음수로 적힌다');
  }
  assert.deepEqual(Core.parseAt('120,200,r,idle,0'), { x: 120, y: 200, dir: 'r', act: 'idle', hop: 0, where: 'stage', when: 0 }, '곳을 적지 않은 자리는 무대다'); assert.ok(allowed(play.at.$memberId['.validate'], '120,200,r,idle,0'));
  assert.equal(Core.parseAt('120,148,r,idle,0,c1').y, 148, '동방에는 턱이 없다'); assert.notEqual(Core.parseAt('120,148,r,idle,0,s1').y, 148); for (const [k, where] of [['s', 'stage'], ['c', 'club'], ['b', 'board'], ['i', 'intro'], ['f', 'ice']]) assert.equal(Core.parseAt(`120,200,r,idle,0,${k}7`).where, where);
  for (const bad of ['', 'a,b,l,idle,0', '1,2,x,idle,0', '1,2,l,idle', '1,2,l,<b>,0', '1,2,l,idle,0,x5', '1,2,l,idle,0,c', '1,2,l,idle,0,c1,2', null, 5]) assert.equal(Core.parseAt(bad), null, String(bad));
  for (const bad of ['1,2,l,idle,0,x5', '1,2,l,idle,0,c', '1,2,l,idle,0,c1,2']) assert.equal(allowed(play.at.$memberId['.validate'], bad), false, bad);
  for (const where of Object.keys(Core.ROOMS)) { for (const [x, y] of [[3, 999], [-999, -999], [-60, 40]]) { const put = Core.formatPut({ x, y, dir: 'r', where }); assert.ok(allowed(play.put.$artId['.validate'], put)); assert.deepEqual(Core.parsePut(put), { ...Core.place(x, y, where), dir: 'r', where }); } } assert.equal(Core.parsePut('200,200,r').where, 'stage'); assert.equal(Core.parsePut('200,200,r,x'), null);
  for (const kind of Object.keys(Core.FX)) { const text = Core.formatFx(kind, 1790000000000.7, 99999); assert.ok(allowed(play.show.fx['.validate'], text), text); assert.equal(Core.parseFx(text).kind, kind); } assert.equal(Core.parseFx('boom,1790000000000,1'), null);
});

test('동방에는 지금 일정이 있는 사람이 있고, 스스로 움직이면 간 곳에 있고, 놀러 간 사람은 돌아온다', () => {
  const m = 60e3, s = 1790000040000, e = s + 120 * m, at = (where, when) => Core.parseAt(Core.formatAt({ x: 200, y: 200, dir: 'r', act: 'idle', hop: 0, where, when })), here = (a, slot, now, ended) => { const r = Core.whereIs(a, slot, now, ended); return r.where + (r.seat ? ' 자리' : ''); }, slot = { s };
  assert.equal(here(null, null, s), 'stage'); assert.equal(here(null, slot, s), 'club 자리', '한 번도 움직이지 않은 사람도 와 있다'); assert.equal(here(at('stage', s - 5 * m), slot, s), 'club 자리', '시작 전에 무대에 있었어도 시간이 되면 온다');
  assert.equal(here(at('stage', s + 3 * m), slot, s + 4 * m), 'stage', '합주 중에 무대로 나갔다'); assert.equal(here(at('stage', s + 3 * m), slot, e - 1), 'stage'); assert.equal(here(at('club', s + 3 * m), slot, e - 1), 'club', '동방 안에서 자리를 옮긴 사람은 끝날 때까지 거기 있다');
  assert.equal(here(at('club', s + 3 * m), null, e, e), 'stage', '일정이 끝나면 나간다'); assert.equal(here(at('club', e - m), null, e, e), 'stage', '끝나기 직전에 움직였어도 나간다'); assert.equal(here(at('club', e + m), null, e + 2 * m, e), 'club', '끝난 뒤에 다시 들어왔으면 있는다');
  assert.equal(here(at('club', s), null, s + Core.VISIT_MS - m), 'club', '일정 없이 놀러 갔다'); assert.equal(here(at('club', s), null, s + Core.VISIT_MS), 'stage', '가만히 있으면 무대로 돌아온다'); assert.equal(here(at('club', s - 5 * m), slot, s + m), 'club 자리', '먼저 와서 기다리던 사람도 제 악기 앞에 앉는다');
  for (const room of ['board', 'intro', 'ice']) { assert.equal(here(at(room, s), null, s + Core.VISIT_MS - m), room, '구경하러 갔다'); assert.equal(here(at(room, s), null, s + Core.VISIT_MS), 'stage'); assert.equal(here(at(room, s - 5 * m), slot, s + m), 'club 자리', '합주 시간이 되면 동방에 있다'); assert.equal(here(at(room, s + 3 * m), slot, e - 1), room, '합주 중에 스스로 간 사람은 거기 있다'); assert.equal(here(at(room, e - m), null, e, e), room, '일정이 끝났다고 다른 방에서 나가지는 않는다'); }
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
  for (const [name, a] of [['방', room], ['문', Art.drawDoor(false)], ['열린 문', Art.drawDoor(true)], ...[0, 1, 2].map(i => ['메트로놈', Art.drawBeat(i)]), ...[0, 7, 12, 18, 23].map(h => ['창밖', Art.drawSky(h)]), ...['drum', 'keys', 'mic', 'guitar', 'bass'].map(k => [k, Art.drawSpare(k)]), ...['guitar', 'bass'].map(k => ['벽에 걸린 ' + k, Art.drawHung(k)]), ...Art.drawFurniture().map(o => ['가구', o.art])]) assert.ok(a.w > 0 && grey(a), name);
  assert.equal(room.w, Art.ROOM.w); assert.equal(room.h, Art.ROOM.h); assert.notDeepEqual(Art.drawSky(12).data, Art.drawSky(23).data, '밤에는 창밖이 어둡다'); assert.ok(box.board.w >= 100 && box.door.x < Core.CLUB.door.x && Core.CLUB.door.x < box.door.x + 28, '문 앞에서 나온다');
  for (const part of ['drum', 'guitar', 'bass', 'mic', 'keys']) for (const seed of [1, 77, 123456789, Core.hash('n:바람결')]) { const look = Art.plainLook(seed, part); assert.equal(Art.soundOf(look, null), part); assert.deepEqual(Art.plainLook(seed, part), look, '볼 때마다 같은 모습이다'); assert.ok(Art.parseLook(Art.formatLook(look))); for (const act of ACTS) for (let n = 0; n < 4; n++) assert.ok(Art.drawFrame(look, act, n).data.some(v => v >= 0)); }
  assert.ok(Art.parseLook(Art.formatLook(Art.plainLook(5, 'sit'))), '회의에 온 사람도 모습이 있다');
});

test('동방의 악기: 자리에 서서 연주하는 사람이 들고, 멈추거나 비키면 놓인다', () => {
  for (const [part, l] of Object.entries(Core.SEATS)) l.forEach(([x, y], n) => {
    assert.deepEqual(Core.seatAt(x, y), { part, n }); const c = { where: 'club', act: 'play', x, y }, want = part === 'sit' ? '' : part; assert.equal(Core.holds(c), want);
    for (const o of [{ act: 'idle' }, { act: 'cheer' }, { where: 'stage' }, { x: x + 2 }, { y: y - 1 }]) assert.equal(Core.holds({ ...c, ...o }), '', JSON.stringify(o)); assert.equal(Core.holds({ ...c, ...Core.parseAt(Core.formatAt({ ...c, dir: 'r', hop: 0, when: 0 })) }), want, '저장했다 읽어도 같은 악기다');
  });
  const [a, b] = Core.SEATS.drum; assert.deepEqual(Core.openSeat('drum', []), { x: a[0], y: a[1], dir: a[2] }); assert.deepEqual(Core.openSeat('drum', [{ x: a[0] + 4, y: a[1] }]), { x: b[0], y: b[1], dir: b[2] }, '누가 서 있으면 다음 자리다'); assert.equal(Core.openSeat('guitar', [], 1).x, Core.SEATS.guitar[1][0], '벽에 걸린 것은 다음 자리부터다'); assert.equal(Core.openSeat('drum', Core.SEATS.drum.map(([x, y]) => ({ x, y }))), null); assert.equal(Core.openSeat('sit', Core.SEATS.sit.slice(0, 2).map(([x, y]) => ({ x, y })), 0, 2), null, '소파에는 둘이 앉는다');
});

test('한 악기에 둘이 서지 않는다: 일정이 있는 사람, 먼저 온 사람이 갖고, 누가 보아도 같다', () => {
  const [[x, y]] = Core.SEATS.drum, at = (id, when, o) => ({ id, x, y, dir: 'r', act: 'play', when, ...o }), seat = p => Core.seatAt(p.x, p.y), way = l => { const out = Core.giveWay(l); assert.deepEqual([...Core.giveWay([...l].reverse())].sort(), [...out].sort(), '적힌 차례가 달라도 같다'); return out; };
  assert.equal(way([at('a', 1)]).size, 0); let out = way([at('a', 5), at('b', 9)]); assert.deepEqual([...out.keys()], ['b'], '나중에 온 사람이 비킨다'); assert.deepEqual(seat(out.get('b')), { part: 'drum', n: 1 }); assert.deepEqual([...way([at('a', 5), at('b', 9, { due: true })]).keys()], ['a'], '일정이 잡힌 사람이 먼저다'); assert.deepEqual([...way([at('b', 5), at('a', 5)]).keys()], ['b'], '같은 때면 이름표 순이다');
  const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => at(id, i)); out = way(many); assert.equal(out.size, 5); const end = many.map(o => ({ ...o, ...out.get(o.id) })), kits = end.map(o => seat(o)).filter(Boolean).map(s => s.part + s.n); assert.equal(kits.length, 3); assert.equal(new Set(kits).size, 3, '드럼 하나에 한 사람이다'); assert.equal(way(end).size, 0, '비킨 다음에는 그대로다');
  for (const o of end) assert.deepEqual(Core.spot(o.x, o.y, 'club'), { x: o.x, y: o.y }, '설 수 있는 자리다'); assert.equal(way([at('a', 1), at('b', 2, { x: x + 12 }), at('c', 3, { act: 'walk' }), at('d', 3, { act: 'held' })]).size, 0, '옆에 있거나 지나가는 사람은 건드리지 않는다');
  out = way([at('a', 9), at('b', 1, { act: 'idle', x: x + 3 })]); assert.deepEqual([...out.keys()], ['b'], '치지 않고 서 있던 사람이 비켜선다'); assert.ok(Math.abs(out.get('b').x - x) > 20); const [[sx, sy]] = Core.SEATS.sit, sit = (id, when) => ({ id, x: sx, y: sy, dir: 'l', act: 'sit', when }); assert.deepEqual(seat(way([sit('a', 1), sit('b', 2)]).get('b')), { part: 'sit', n: 1 }, '소파에서도 겹쳐 앉지 않는다');
  for (const id of ['m_ga', 'm_na', 'm_bo', 'x', 'y1', 'zz']) { const p = Core.clearSpot(id, []); for (const k of ['drum', 'bass', 'guitar', 'keys', 'mic']) { const [kx, ky] = Core.SEATS[k][0]; assert.ok(!(Math.abs(p.x - kx) < 20 && p.y > ky && p.y < ky + 28), `${id}가 ${k} 앞을 가린다`); } }
});

test('모든 부원이 처음 서는 자리: 누가 보아도 같고, 겹치지 않고, 무대에는 밴드가 선다', () => {
  const PARTS = ['mic', 'guitar', 'drum', 'bass', 'keys', ''], roster = n => Array.from({ length: n }, (_, i) => ({ id: 'm_' + Core.hash('부원' + i).toString(36), part: PARTS[i % 6] }));
  for (const n of [0, 1, 5, 14, 44, 58, 90]) {
    const list = roster(n), out = Core.homes(list), l = [...out.values()]; assert.equal(out.size, n); assert.deepEqual([...Core.homes([...list].reverse())].sort(), [...out].sort(), '명부가 적힌 차례와 상관없다');
    l.forEach((p, i) => { assert.deepEqual(Core.spot(p.x, p.y), { x: p.x, y: p.y }, '설 수 있는 자리다'); assert.equal(p.dir, p.x < 200 ? 'r' : 'l', '가운데를 본다'); for (const q of l.slice(0, i)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > (n > 45 ? 6 : 34), `${n}명일 때 겹친다`); });
    if (n === 44) { const up = list.filter(o => Core.onStage(out.get(o.id).y)); assert.deepEqual(up.map(o => o.part).sort(), ['bass', 'bass', 'drum', 'guitar', 'guitar', 'guitar', 'keys', 'mic', 'mic', 'mic']); assert.ok(l.every(p => Core.onStage(p.y) || p.y - 34 >= 155), '머리가 전광판을 가리지 않는다'); }
  }
  for (const part of PARTS) { const a = Art.plainLook(Core.hash('m_ga'), part), b = Art.plainLook(Core.hash('m_ga'), part); assert.deepEqual(a, b); assert.equal(Art.soundOf(a, null), part || 'none', '맡은 세션의 악기를 든다'); }
});

test('소개 방의 벽: 모두가 겹치지 않게 걸리고, 기수끼리 모이고, 방의 가운데는 그대로다', () => {
  for (const n of [0, 1, 4, 16, 44, 60, 90, 200]) for (const gens of [1, 5, 12]) {
    const list = Array.from({ length: n }, (_, i) => ({ id: 'm' + i, gen: i % gens ? 38 + i % gens : 0 })), { w, at, order, labels } = Core.hangUp(list); assert.equal(at.size, n); assert.deepEqual([...order].sort(), list.map(o => o.id).sort()); assert.ok(w >= Core.HANG.min && w <= Core.HANG.max && w % 2 === 0, String(w));
    const l = [...at.values()]; for (const [i, p] of l.entries()) { assert.ok(p.row >= 0 && p.row < Core.HANG.rows, '석 줄이다'); assert.ok(p.x - 11 > Core.MID - w / 2 && p.x + 11 < Core.MID + w / 2, `${n}명 ${p.x}`); if (n <= 60) for (const q of l.slice(0, i)) assert.ok(p.row !== q.row || Math.abs(p.x - q.x) >= 40, `${n}명이 겹친다`); }
    if (labels.length > 1) { assert.ok(labels.every((g, i) => !i || g.gen > labels[i - 1].gen && g.x > labels[i - 1].x), '오래된 기수가 왼쪽이다'); for (const [i, id] of order.entries()) if (i) assert.ok(list[id.slice(1)].gen >= list[order[i - 1].slice(1)].gen, '넘겨 보는 차례도 기수를 따른다'); }
  }
  const was = Core.ROOMS.intro.w; Core.widen(812); assert.deepEqual([Core.ROOMS.intro.x, Core.edgesOf('intro')], [-206, [-191, 591]]); assert.equal(Core.spot(9999, 200, 'intro').x, 591); Core.widen(was);
});

test('냉동 창고의 선반: 이백 명이 넘어도 겹치지 않고 기수마다 따로이고, 들어오는 오른쪽 끝은 그대로다', () => {
  const S = Core.SHELF, was = Core.ROOMS.ice.w; for (const n of [0, 1, 7, 58, 214, 284, 500]) for (const gens of [1, 9, 44]) {
    const list = Array.from({ length: n }, (_, i) => ({ id: 'i' + i, gen: 1 + i % gens })), { w, at, order, labels, cell } = Core.hangUp(list, S), left = S.right - w, l = [...at.values()]; assert.equal(cell, S.cell, '좁히지 않는다'); assert.ok(w >= S.min && w <= S.max && (w - S.min) % S.step === 0, String(w));
    assert.equal(at.size, n); assert.equal(labels.length, Math.min(n, gens)); assert.deepEqual(labels.flatMap(g => g.ids), order); assert.deepEqual(labels.map(g => g.gen), [...labels.map(g => g.gen)].sort((a, b) => a - b), '오래된 기수가 왼쪽이다');
    for (const [i, p] of l.entries()) { assert.ok(p.row >= 0 && p.row < S.rows); assert.ok(p.x - 17 >= left + 20 && p.x + 17 <= S.right - 20, `${n}명 ${p.x}`); for (const q of l.slice(0, i)) assert.ok(p.row !== q.row || Math.abs(p.x - q.x) >= S.cell, `${n}명이 겹친다`); }
    for (const [i, g] of labels.entries()) { assert.ok(g.ids.every(id => at.get(id).x > g.left && at.get(id).x < g.left + g.w)); if (i) assert.ok(g.left - labels[i - 1].left - labels[i - 1].w >= S.gap, '기수 사이가 떨어져 있다'); }
    Core.widen(w, 'ice'); assert.deepEqual([Core.ROOMS.ice.x, Core.ROOMS.ice.x + Core.ROOMS.ice.w], [left, S.right]); assert.equal(Core.entry('ice', 'intro', 190).x, S.right - Core.FLOOR.side);
    const far = Core.formatAt({ x: left + 15, y: 200, dir: 'r', act: 'idle', hop: 0, where: 'ice', when: 1790000040000 }); assert.ok(allowed(play.at.$memberId['.validate'], far), far); assert.equal(Core.parseAt(far).x, Math.max(left + 15, Core.ROOMS.ice.x + 15), '가장 왼쪽에 서 있던 자리도 그대로다'); assert.ok(allowed(play.put.$artId['.validate'], Core.formatPut({ x: left + 15, y: 200, dir: 'r', where: 'ice' })));
  } Core.widen(was, 'ice'); assert.equal(Core.ROOMS.ice.x, S.right - was);
});

test('냉동 창고에는 지금 명부에 없는 사람만 있다: 돌아오면 나오고, 빠지면 다시 언다', () => {
  const ice = { i0702: { gen: 7, part: 'V', name: '가람' }, i4201: { gen: 42, part: 'V', name: '가람' }, i4202: { gen: 42, part: 'G', name: '이름을 고친 사람', mid: 'm_na' }, i4203: { gen: 42, part: 'D' }, i0101: { gen: 1, part: 'B', name: ' 고드름 ', text: '첫 곡' }, i4204: { gen: 42, part: 'K', name: '하 늘' }, bad1: null, bad2: '글자', bad3: { name: '기수 없음' }, bad4: { gen: 'x' }, bad5: { gen: 3, name: 5, part: 7 } };
  const ids = here => Core.frozenOf(ice, here).map(o => o.id); assert.deepEqual(ids([]), ['i0101', 'bad5', 'i0702', 'i4201', 'i4202', 'i4203', 'i4204'], '오래된 기수부터, 명단에 적힌 차례로');
  assert.deepEqual(ids([{ id: 'm_ga', gen: 42, name: '가람' }]), ['i0101', 'bad5', 'i0702', 'i4202', 'i4203', 'i4204'], '이름이 같은 7기는 얼어 있다'); assert.ok(ids([{ id: 'm_ga', gen: 46, name: '가람' }]).includes('i4201'), '기수가 다르면 다른 사람이다'); assert.ok(ids([{ id: 'm_ga', name: '가람' }]).includes('i4201'), '명부에 기수가 없으면, 같은 이름이 둘일 때는 누구인지 모른다'); assert.ok(!ids([{ id: 'm_g', name: '고드름' }]).includes('i0101'), '하나뿐이면 그 사람이다');
  assert.ok(!ids([{ id: 'm_na', gen: 42, name: '나래' }]).includes('i4202'), '이어 둔 사람은 이름이 달라도 안다'); assert.ok(ids([{ id: 'm_da', gen: 42, name: '나래' }]).includes('i4202')); assert.ok(!ids([{ id: 'm_x', gen: '42', name: '하늘' }]).includes('i4204'), '빈칸과 글자로 적힌 기수는 상관없다'); assert.ok(ids([{ id: 'm_x', gen: 42, name: '' }]).includes('i4203'), '이름 없는 자리끼리 맞추지 않는다');
  assert.deepEqual(Core.frozenOf(ice)[0], { id: 'i0101', gen: 1, part: 'B', name: '고드름', text: '첫 곡', mid: undefined }); assert.deepEqual(Core.frozenOf(ice)[1], { id: 'bad5', gen: 3, part: '', name: '', text: undefined, mid: undefined }); for (const none of [null, undefined, '', 7, []]) assert.deepEqual(Core.frozenOf(none), []);
  assert.deepEqual(['V', 'G', 'B', 'D', 'K', 'V/G', 'E', '', undefined].map(k => [Core.coldPart(k), Core.coldName(k)]), [['mic', '보컬'], ['guitar', '기타'], ['bass', '베이스'], ['drum', '드럼'], ['keys', '키보드'], ['mic', '보컬, 기타'], ['', 'E'], ['', ''], ['', '']], '모르는 글자는 적힌 그대로다');
  const { members, play: { ice: sample } } = sampleData('2026-09-09'), here = Object.entries(members).map(([id, m]) => ({ id, ...m })), cold = Core.frozenOf(sample, here), out = Object.keys(sample).filter(id => !cold.some(o => o.id === id)); assert.deepEqual(out, ['i4000', 'i4100']); assert.ok(cold.some(o => !o.name) && cold.some(o => o.name === '가람' && o.gen === 7));
});

test('냉동 창고에서 먼 데로 갈 때는 가까이에서부터 걷는다. 다른 방에서는 그대로다', () => {
  const go = (a, b, ...m) => Core.hurry({ x: a, y: 190, dir: 'l' }, { x: b, y: 200 }, ...m); assert.deepEqual(go(475, -4500, 'ice'), { x: -4100, y: 190, dir: 'l' }); assert.equal(go(-4500, 300, 'ice').x, -100); assert.equal(go(300, -499, 'ice').x, 300, '한 화면쯤은 걷는다'); assert.equal(go(520, -300, 'ice', 400).x, 100);
  for (const where of ['intro', 'stage', 'board', 'club']) assert.equal(go(475, -4500, where).x, 475);
});

test('냉동 창고의 규칙: 이름과 소개글만 고치고, 길이가 화면과 같다', () => {
  const { '.validate': whole, ...one } = play.ice.$iceId; assert.deepEqual(Object.keys(play.ice), ['$iceId']); assert.deepEqual(Object.keys(one), ['gen', 'part', 'mid', 'name', 'text', '$other']); assert.equal(one.$other['.validate'], false); assert.match(whole, /hasChildren\(\['gen'\]\)/);
  for (const [k, n] of [['name', NAME_MAX], ['text', INTRO_MAX]]) { const v = one[k]['.validate']; assert.ok(allowed(v, '가'.repeat(n)) && !allowed(v, '가'.repeat(n + 1)) && v.includes('newData.isString()') && v.includes('length >= 1'), k); assert.match(one[k]['.write'], /data\.parent\(\)\.child\('gen'\)\.exists\(\)/, '없는 사람을 만들지 못한다'); }
  for (const k of ['gen', 'part', 'mid']) assert.equal(one[k]['.write'], undefined, `${k}은 명단에서 온다`);
});

test('끝에서 바깥으로 걸을 때만 옆 동네로 건너간다', () => {
  const go = (where, x, vx, guest) => Core.crossing({ where, x, y: 200 }, vx, 0, guest), ends = k => Core.edgesOf(k); for (const [where, l, r] of [['stage', 'board', 'club'], ['board', 'intro', 'stage'], ['intro', 'ice', 'board'], ['ice', '', 'intro']]) { const [a, z] = ends(where); assert.deepEqual([go(where, a, -88), go(where, z, 88), go(where, a, 88), go(where, z, -88)], [l, r, '', ''], where); assert.deepEqual(Core.sidesOf(where), [l, r]); }
  assert.deepEqual([go('stage', Core.EDGE[0], -88, true), go('stage', Core.EDGE[1], 88, true)], ['club', 'club'], '게스트에게는 양옆이 동방이다');
  for (const [to, from, side] of [['board', 'stage', 1], ['board', 'club', 1], ['board', 'intro', 0], ['intro', 'board', 1], ['intro', 'ice', 0], ['ice', 'intro', 1], ['ice', 'stage', 1], ['stage', 'board', 0], ['stage', 'ice', 0], ['stage', 'intro', 0], ['stage', 'club', 1]]) { const p = Core.entry(to, from, 190); assert.equal(p.x, ends(to)[side], `${from}에서 ${to}`); assert.deepEqual({ x: p.x, y: p.y }, Core.spot(p.x, p.y, to)); assert.ok(to !== 'stage' || !Core.onStage(p.y), '객석으로 들어온다'); } assert.deepEqual(Core.entry('club', 'intro', 190), Core.CLUB.door);
  const s = (x, y = 200) => ({ where: 'stage', x, y }), c = (x, y) => ({ where: 'club', x, y }); const [L, R] = Core.EDGE; assert.deepEqual([Core.spot(-999, 200).x, Core.spot(999, 200).x], [L, R]); assert.ok(Core.crossing(s(L), -88, 0)); assert.ok(Core.crossing(s(R), 88, 0)); assert.ok(Core.crossing(s(L, 120), -60, 40)); for (const [p, x, y] of [[s(L + 1), -88, 0], [s(15), -88, 0], [s(L), 88, 0], [s(L), 0, 62], [s(R), -88, 0], [s(200, 110), 0, -62]]) assert.ok(!Core.crossing(p, x, y), JSON.stringify([p, x, y]));
  assert.ok(Core.crossing(c(34, 112), 0, -62)); assert.ok(Core.crossing(c(45, 112), 60, -40)); for (const [p, x, y] of [[c(34, 112), 0, 62], [c(34, 130), 0, -62], [c(80, 112), 0, -62], [c(15, 200), -88, 0]]) assert.ok(!Core.crossing(p, x, y), JSON.stringify([p, x, y]));
});

test('넓은 무대는 PC에서 거의 다 보이고, 폰에서는 도트가 작아지지 않는다. 동방의 크기는 그대로다', () => {
  for (const [w, h, dpr] of [[1180, 710, 2], [1180, 710, 1], [1250, 670, 2], [1020, 530, 2], [1660, 890, 1], [2300, 1250, 1]]) { const z = Core.zoomFor(w, h, dpr, 'stage'), r = Core.ROOMS.stage; assert.ok(Number.isInteger(z)); assert.ok(w * dpr / z >= r.w * 0.8 && h * dpr / z >= r.h * 0.8, `${w}x${h}@${dpr} ${z}`); }
  for (const dpr of [2, 3]) { const z = Core.zoomFor(390, 460, dpr, 'stage') / dpr; assert.ok(z >= 1.5 && z <= 2, `폰 ${dpr} ${z}`); assert.equal(Core.zoomFor(390, 480, dpr, 'club') / dpr, 2); }
  const { x, w } = Core.ROOMS.stage; assert.deepEqual(Core.cameraRange(200, w, x), [x, x + w - 200]); assert.deepEqual(Core.cameraRange(w + 20, w, x), [x - 10, x - 10]);
});

test('손으로 치는 건반은 샵까지 한 옥타브이고, 점은 지금 곡에 나오는 음에만 있다', () => {
  assert.deepEqual(Sound.padsOf('drum', Sound.normalizeSong(Sound.SONGS[0].score)).map(p => p.name), ['킥', '스네어', '하이햇', '크래시']); assert.deepEqual(Sound.padsOf('sit', {}), []);
  for (const { name, score } of Sound.SONGS) {
    const song = Sound.normalizeSong(score), used = new Set(['bass', 'guitar', 'keys', 'voice'].flatMap(t => Array.from(song[t] || '', (_, i) => Sound.noteAt(song[t], i)).filter(Boolean).map(x => x.n % 12)));
    for (const [part, track] of [['bass', 'bass'], ['guitar', 'guitar'], ['keys', 'keys'], ['mic', 'voice']]) { const l = Sound.padsOf(part, song); assert.equal(l.filter(p => p.fit).length, l[0].fit ? 6 : 5); l.forEach(p => { assert.equal(p.track, track); assert.ok(!p.fit || used.has((p.n + 12) % 12), `${name}에 없는 음 ${p.name}`); }); }
  }
  for (let key = 24; key < 44; key++) {
    const l = Sound.padsOf('keys', { ...Sound.normalizeSong(Sound.SONGS[0].score), key }), names = l.map(p => p.name); assert.equal(l.length, 13); assert.equal(new Set(names).size, 12, '열두 음이 다 있다'); assert.equal(names[0], names[12]); assert.equal(l.filter(p => !p.black).length, 8); assert.equal(l[0].black || l[12].black, false, '흰 건반에서 시작하고 끝난다');
    l.forEach((p, i) => { assert.ok(!i || p.n === l[i - 1].n + 1, '반음씩 높다'); assert.equal(p.black, p.name.endsWith('#')); assert.equal(p.name, Sound.NAMES[(key + p.n) % 12]); });
  }
});

test('친 음을 적은 글은 규칙을 통과하고, 이상한 글은 읽지 않는다', () => {
  const rule = play.hit.$memberId['.validate']; assert.equal(play.hit.$memberId['.write'], play.at.$memberId['.write'], '자리와 같은 사람만 쓴다');
  for (const [part, notes] of [['drum', 4], ['bass', 13], ['guitar', 13], ['keys', 13], ['mic', 13]]) for (let note = 0; note < notes; note++) for (const count of [0, 9, 99, 100, 731]) { const text = Core.formatHit(part, note, count); assert.ok(allowed(rule, text), text); assert.deepEqual(Core.parseHit(text), { part, note, count: count % 100 }); }
  assert.notEqual(Core.formatHit('drum', 1, 4), Core.formatHit('drum', 1, 5), '같은 북을 또 쳐도 글이 달라진다'); for (const bad of ['', 'drum', 'drum,1', 'keys,13,1', 'keys,01,1', 'drum,4,1', 'kazoo,1,1', 'drum,1,100', 'drum,1,1,1', 'sit,1,1', ' drum,1,1', '<b>,1,1']) { assert.equal(Core.parseHit(bad), null, bad); assert.ok(!allowed(rule, bad), bad); } for (const bad of [null, undefined, 7, {}, 'drum,5,1']) assert.equal(Core.parseHit(bad), null);
});

test('손으로 치면 그 파트가 2초 쉬고, 아무리 빨리 쳐도 마지막 음은 꼭 보낸다', async () => {
  assert.equal(Core.byHand(null, 0), false); assert.equal(Core.byHand({ at: 1000 }, 1000), true); assert.equal(Core.byHand({ at: 1000 }, 2990), true); assert.equal(Core.byHand({ at: 1000 }, 3000), false);
  const sent = [], send = Core.paced(v => sent.push([v, performance.now()]), 60), wait = ms => new Promise(r => setTimeout(r, ms)); send(0); assert.equal(sent.length, 1, '처음 친 것은 바로 나간다'); for (let i = 1; i <= 5; i++) send(i); assert.equal(sent.length, 1); await wait(110); assert.deepEqual(sent.map(x => x[0]), [0, 5]); assert.ok(sent[1][1] - sent[0][1] >= 55, '그 사이는 기다린다'); await wait(60); send(6); assert.equal(sent.at(-1)[0], 6, '쉬었다 치면 다시 바로 나간다'); await wait(90); assert.equal(sent.length, 3);
});

test('손으로 치기 시작하면 앞서 걸어 둔 음까지 그 파트만 끊기고, 친 음은 들린다', () => {
  const played = [], param = o => new Proxy({}, { get: (_, k) => (k === 'setTargetAtTime' ? v => { if (!v) o.shut = true; } : () => {}), set: () => true }), node = () => { const o = { to: [], connect: n => { o.to.push(n); return n; }, disconnect() {}, start: () => played.push(o), stop() {}, getChannelData: () => new Float32Array(8) }; for (const k of ['gain', 'frequency', 'Q', 'threshold', 'ratio']) o[k] = param(o); return o; }, end = node();
  const ctx = new Proxy({}, { get: (_, k) => (k === 'state' ? 'running' : k === 'sampleRate' ? 8 : k === 'currentTime' ? 0 : k === 'destination' ? end : k === 'resume' || k === 'suspend' ? () => {} : node) }), heard = o => o === end || !o.shut && o.to.some(heard), band = Sound.createBand(() => ctx); band.setSong(Sound.normalizeSong(Sound.SONGS[0].score));
  const lay = crew => { played.length = 0; band.setCrew(crew); band.render(0, 32); return played.splice(0); }, bass = lay({ bass: 1 }), both = lay({ bass: 1, guitar: 1 }); assert.ok(bass.length && both.length > bass.length && both.every(heard));
  band.setCrew({ bass: 1 }); assert.equal(both.filter(heard).length, bass.length, '베이스는 그대로 들린다'); assert.ok(bass.every(heard)); band.start(); band.tap('guitar', 3); band.stop(); assert.ok(played.length && played.every(heard), '직접 친 음은 막히지 않는다'); assert.ok(lay({ bass: 1, guitar: 1 }).every(heard), '다시 들어오면 들린다');
});

test('브라우저가 소리를 막고 있는 동안 친 것은 쌓이지 않고, 풀리면 마지막 음만 난다', () => {
  const played = [], node = () => new Proxy({}, { get: (_, k) => (k === 'start' ? () => played.push(1) : k === 'getChannelData' ? () => new Float32Array(8) : node()), set: () => true, apply: () => node() }), any = () => new Proxy(function () {}, { get: (_, k) => (k === 'start' ? () => played.push(1) : k === 'getChannelData' ? () => new Float32Array(8) : k === Symbol.toPrimitive ? () => 0 : any()), set: () => true, apply: () => any() });
  let state = 'suspended'; const own = {}, ctx = new Proxy(own, { get: (_, k) => (k === 'state' ? state : k === 'sampleRate' ? 8 : k === 'currentTime' ? 0 : k === 'resume' || k === 'suspend' ? () => {} : any()) }), band = Sound.createBand(() => ctx), one = () => { played.length = 0; band.tap('keys', 0); return played.length; };
  band.start(); for (let i = 0; i < 40; i++) band.tap('keys', i % 8); assert.equal(played.length, 0); state = 'running'; own.onstatechange(); const once = played.length; assert.equal(once, one(), '한 음만 난다'); own.onstatechange(); assert.equal(played.length, once, '두 번 나지 않는다');
  state = 'suspended'; band.tap('keys', 1); band.stop(); band.start(); state = 'running'; played.length = 0; own.onstatechange(); assert.equal(played.length, 0, '끄면 들고 있던 음도 버린다'); band.stop();
});

test('치는 칸이 나와도 덮인 데가 빈 바닥이면 방이 움직이지 않고, 가려지는 만큼만 올라간다', () => {
  for (let all = 240; all < 480; all += 7) { const rest = (240 - all) / 2; assert.deepEqual(Core.riseRange(all, all), [rest, rest], '칸이 없으면 가운데다'); for (const pad of [15, 30, 45]) { const seen = all - pad, [a, b] = Core.riseRange(all, seen), need = Core.CLUB.bottom + 6 - seen; assert.ok(b >= rest && (b === rest || b === need), '모자란 만큼만 올린다'); assert.ok(b + seen >= Core.CLUB.bottom, '맨 앞의 사람까지 보인다'); assert.ok(a === b || a === 0, '방이 다 들어오면 카메라가 사람을 따라다니지 않는다'); } }
  assert.deepEqual(Core.riseRange(360, 330), [-60, -60]);
});

test('들고 있는 악기를 누르면 누른 데의 음이 나고, 고른 물건에는 한 칸짜리 테두리가 둘린다', () => {
  for (const flip of [false, true]) { const k = flip ? -1 : 1; assert.deepEqual(Art.PIECE.map(([x, y]) => Art.noteOn('drum', x * k, y, flip)), [0, 1, 2, 3], '킥, 스네어, 하이햇, 크래시'); assert.equal(Art.noteOn('drum', 0, -26, flip), -1, '머리는 악기가 아니다'); }
  for (const part of ['bass', 'guitar', 'keys', 'mic']) { const l = Array.from({ length: 25 }, (_, i) => Art.noteOn(part, i - 12, -8, i % 2 > 0)); assert.equal(l[0], 0); assert.equal(l.at(-1), 7); l.forEach((n, i) => assert.ok(!i || n >= l[i - 1], '왼쪽이 낮다')); assert.equal(Art.noteOn(part, 0, -26), -1); assert.equal(Art.noteOn(part, 40, -8), -1); assert.equal(Art.noteOn(part, 0, 12), -1); for (let note = 0; note < 13; note++) for (const hit of [true, false]) { const n = Art.strikeFrame(part, note, hit); assert.ok(Number.isInteger(n) && n >= 0 && n < 16); } }
  for (const a of [Art.drawSpare('drum'), Art.drawHung('bass'), Art.drawCat(true, 1)]) { const e = Art.edge(a), solid = (x, y) => x >= 0 && y >= 0 && x < a.w && y < a.h && a.data[y * a.w + x] >= 0; assert.deepEqual([e.w, e.h], [a.w + 2, a.h + 2]); e.data.forEach((v, i) => { const x = i % e.w - 1, y = Math.floor(i / e.w) - 1; assert.equal(v >= 0, !solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))); }); const [l, t, r, b] = Art.boundsOf(a); assert.ok(l >= 0 && t >= 0 && r < a.w && b < a.h && r > l && b > t); }
});

test('월 오브 데스와 모쉬핏: 끊기지 않게 움직이고, 객석을 벗어나지 않고, 제자리로 돌아온다', () => {
  for (const kind of Object.keys(Core.PIT)) for (let i = 0; i < 160; i++) {
    const n = Core.hash('사람' + i), from = Core.spot(Core.EDGE[0] + n % 550, 158 + (n >>> 7) % 149), p = { from, back: i % 2 ? from : Core.spot(200, 170), seed: n, k: i / 160, side: i % 2 ? 1 : -1, line: Core.spot(from.x + n % 200 - 100, 190 + n % 100) }; let was = null, clash = 1e9;
    for (let ms = 0; ms <= Core.PIT[kind]; ms += 16) {
      const at = Core.pitAt(kind, ms, p); assert.ok(at.x >= Core.EDGE[0] - 11 && at.x <= Core.EDGE[1] + 11 && at.y >= 150 && at.y <= Core.FLOOR.bottom + 5 && at.up >= 0, `${kind} ${ms}ms ${JSON.stringify(at)}`); assert.ok(ACTS.includes(at.act));
      if (was) assert.ok(Math.hypot(at.x - was.x, at.y - was.y) < 10, `${kind} ${ms}ms에 순간 이동`); was = at; if (kind === 'wall' && Math.abs(ms - Core.WALL.clash) < 9) clash = Math.abs(at.x - 200);
    }
    if (kind === 'wall') assert.ok(clash < 30, '가운데에서 만난다'); assert.ok(Math.hypot(was.x - p.back.x, was.y - p.back.y) < 1, '제자리로');
  }
  const calls = Array.from({ length: 50 }, (_, i) => Core.pitCall('wall', i * 100)).filter((t, i, l) => t !== l[i - 1]); assert.deepEqual(calls, ['월 오브 데스', '3', '2', '1', '돌격', '']);
});

test('다이빙: 가까운 사람들이 달려와 받고, 머리 위로 옮겨서 내려놓고 제자리로 돌아간다', () => {
  const people = Array.from({ length: 12 }, (_, i) => ({ id: i, x: 60 + i * 26, y: 194 + i % 3 * 42, tall: i === 4 ? 52 : 34 })), near = (a, b, n) => Math.hypot(a.x - b.x, a.y - b.y) <= n, { fly, surf, down } = Core.DIVE;
  for (const x of [-120, 40, 171, 200, 333, 520]) {
    const to = Core.diveSpot(x), end = Core.surfEnd(to), crew = Core.crewFor(to, people), d = { from: { x, y: Core.FLOOR.lip }, to, surf: crew.length > 0 }; assert.ok(crew.length <= 5 && crew.length !== 1); assert.equal(new Set(crew.map(c => c.slot.join())).size, crew.length); assert.equal(new Set(crew.map(c => c.o)).size, crew.length);
    assert.deepEqual(Core.surfEnd(Core.diveSpot(Math.round(to.x))), Core.surfEnd({ x: Math.round(to.x), y: to.y }), '보낸 자리만 알아도 같은 데에 내린다'); assert.deepEqual(Core.spot(end.x, end.y), end); assert.ok(!Core.onStage(end.y));
    let was = Core.diveAt(d, 0); assert.deepEqual([was.x, was.y, was.up], [x, Core.FLOOR.lip, 0]);
    for (let ms = 16; ms <= Core.diveLength(d.surf); ms += 16) { const p = Core.diveAt(d, ms); assert.ok(near(p, was, 8) && Math.abs(p.up - was.up) < 6 && Math.abs(p.tag - was.tag) < 0.13, `${x} ${ms}: ${JSON.stringify([was, p])}`); if (d.surf && ms > fly && ms < fly + surf) assert.ok(p.flat && p.held && Math.abs(p.up - Core.DIVE.up) < 2); was = p; }
    if (d.surf) { assert.ok(near(was, end, 2) && was.up < 4 && !was.flat, '발부터 내린다'); }
    for (const { o, slot } of crew) { let at = { x: o.x, y: o.y }, gone = 0; for (let ms = 0; ms < 9000; ms += 16) { const p = Core.carryAt(d, slot, o, ms); if (!p) { gone = ms; break; } assert.ok(near(p, at, 5), `${x} ${o.id} ${ms}`); if (ms >= fly && ms < fly + surf + down) assert.equal(p.act, 'lift'); if (ms >= fly && ms < fly + surf) assert.ok(near(p, Core.diveAt(d, ms), 28), '밑에서 든다'); at = p; } assert.ok(gone && near(at, o, 5), '제자리로 돌아간다'); }
  }
  const l = Core.crewFor(Core.diveSpot(170), people), tall = l.find(c => c.o.id === 4); assert.ok(tall && tall.slot[1] < 3, '모자가 높은 사람은 앞을 가리지 않는다'); assert.deepEqual(Core.crewFor(Core.diveSpot(200), people.slice(0, 1)), []); assert.deepEqual(Core.crewFor(Core.diveSpot(200), []), []);
  const flop = { from: { x: 200, y: 139 }, to: Core.diveSpot(200, false), surf: false }; assert.deepEqual(Core.diveAt(flop, fly + 1), { x: 200, y: Core.DIVE.flop, up: 0, flat: true, act: 'catch', tag: 0 }); assert.notEqual(Math.round(Core.DIVE.flop), Math.round(Core.DIVE.y), '보낸 자리로 받았는지를 안다');
  const end = Core.surfEnd(Core.diveSpot(200)); assert.deepEqual(Core.landSpot(end, []), end); const p = Core.landSpot(end, [{ x: end.x + 2, y: end.y + 14 }]); assert.ok(Math.abs(p.x - end.x) >= 18 && p.y === end.y, '누가 서 있으면 옆에 선다'); assert.deepEqual(Core.landSpot(end, Array.from({ length: 12 }, (_, i) => ({ x: end.x - 66 + i * 12, y: end.y }))), end);
});

test('슬램은 보는 쪽에 있는 사람만 밀어낸다', () => {
  const me = { x: 200, y: 200, dir: 'r' }, ahead = { x: 210, y: 204 }, behind = { x: 188, y: 200 }, far = { x: 230, y: 200 }, lower = { x: 208, y: 220 };
  assert.deepEqual(Core.slamHits(me, [ahead, behind, far, lower]), [ahead]); assert.deepEqual(Core.slamHits({ ...me, dir: 'l' }, [ahead, behind, far, lower]), [behind]);
  assert.equal(Core.slamSpot(me).x, 200 + Core.SLAM.far); assert.ok(Core.bumpSpot(ahead, 'r').x > ahead.x); assert.deepEqual(Core.slamSpot({ x: 380, y: 200, dir: 'r', where: 'club' }), { x: 385, y: 200 }); assert.deepEqual(Core.slamSpot({ x: 470, y: 200, dir: 'r' }), { x: Core.EDGE[1], y: 200 });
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

test('리듬 게임의 키를 바꾼다. 겹치면 두 칸이 서로 바꾸고, 못 읽는 것은 처음 키로 돌아간다', () => {
  assert.deepEqual(KEYS.map(keyName), ['D', 'F', 'J', 'K']); assert.deepEqual(['Digit4', 'Numpad4', 'NumpadAdd', 'Semicolon', 'Space', 'ArrowUp', 'Backslash'].map(keyName), ['4', 'Num 4', 'Num +', ';', 'Space', '↑', '\\']);
  for (const no of ['Escape', 'Tab', 'Enter', 'NumpadEnter', 'ShiftLeft', 'ControlLeft', 'MetaLeft', 'AltRight', 'CapsLock', 'Lang1', 'F5', 'Backspace', 'Delete', '', undefined, 'constructor', 'KeyDD', 'xKeyD']) assert.equal(keyName(no), '', String(no));
  assert.deepEqual(swapKey(KEYS, 0, 'KeyA'), ['KeyA', 'KeyF', 'KeyJ', 'KeyK']); assert.deepEqual(swapKey(KEYS, 0, 'KeyK'), ['KeyK', 'KeyF', 'KeyJ', 'KeyD']); assert.deepEqual(swapKey(KEYS, 2, 'KeyJ'), KEYS); assert.deepEqual(KEYS, ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], '처음 키는 그대로다');
  const own = ['KeyA', 'KeyS', 'Semicolon', 'Space']; assert.deepEqual(parseKeys(own.join(',')), own); for (const bad of [null, undefined, '', 5, 'KeyA', 'KeyA,KeyS,KeyD', 'KeyA,KeyA,KeyS,KeyD', 'KeyA,KeyS,KeyD,Escape', 'KeyA,KeyS,KeyD,KeyF,KeyG', 'a,b,c,d']) assert.deepEqual(parseKeys(bad), KEYS, String(bad));
  assert.notEqual(parseKeys(''), KEYS, '돌려준 것을 고쳐도 처음 키는 그대로다'); const arrows = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight']; assert.deepEqual(own.map(k => laneOf(own, k)), [0, 1, 2, 3]); assert.deepEqual(arrows.map(k => laneOf(own, k)), [0, 1, 2, 3], '방향키는 그대로 된다'); assert.equal(laneOf(own, 'KeyD'), -1);
  assert.deepEqual(arrows.map(k => laneOf(['ArrowDown', 'KeyS', 'KeyD', 'KeyF'], k)), [-1, 0, -1, -1], '방향키를 고른 사람에게는 고른 대로만 듣는다');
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

test('5칸 펌프의 악보: 어느 곡 어느 파트든 한 발에 하나씩, 왼발과 오른발을 번갈아 밟는다', () => {
  const side = l => Math.sign(l - 2), jumps = new Map(LEVELS.map(l => [l.no, 0])), used = [0, 0, 0, 0, 0];
  for (const { name, score } of Sound.SONGS) for (const [part] of PARTS) { let before = 0; for (const { no, rate } of LEVELS) {
    const song = Sound.normalizeSong(score), c = chartOf(song, part, no, true), at = `${name} ${part} ${no}단계`, per = c.notes.length / (c.steps * c.ms / 1000), seen = [-1e9, -1e9, -1e9, -1e9, -1e9], steps = [...Map.groupBy(c.notes, n => n.i).values()]; let prev = [];
    assert.ok(per > before * 1.04 && per <= rate + 0.05, `${at}: 1초에 ${per.toFixed(2)}개`); before = per; assert.deepEqual(chartOf(song, part, no, true), c, `${at}: 다시 만들어도 같다`);
    for (const l of steps) {
      const lanes = l.map(n => n.lane).sort(), [{ t }] = l; assert.ok(lanes.every(k => Number.isInteger(k) && k >= 0 && k <= 4) && l.every(n => n.t === t && n.len >= 1 && n.track), at); assert.ok(lanes.length < 3 && (no >= 4 || lanes.length === 1), `${at}: 발은 둘이다`);
      if (lanes.length > 1) { jumps.set(no, jumps.get(no) + 1); assert.ok(lanes[0] < lanes[1] && lanes[0] < 3 && lanes[1] > 1, `${at}: 한 발로 두 판을 밟을 수는 없다 ${lanes}`); if (part === 'drum') assert.notEqual(l[0].track, l[1].track, `${at}: 같은 북이 겹치지 않는다`); }
      for (const k of lanes) { assert.ok(t - seen[k] >= 100, `${at}: 한 판을 ${Math.round(t - seen[k])}ms 만에 다시 밟는다`); used[k]++; }
      if (lanes.length + prev.length === 2 && t - Math.max(...seen) < 300 && side(lanes[0])) assert.notEqual(side(lanes[0]), side(prev[0]), `${at}: ${Math.round(t)}ms에서 같은 발로 두 번 디딘다`);
      for (const k of lanes) seen[k] = t; prev = lanes;
    }
    const mid = c.notes.filter(n => n.lane === 2).length / c.notes.length; assert.ok(mid > 0.12 && mid < 0.5, `${at}: 가운데를 ${Math.round(mid * 100)}% 밟는다`); assert.equal(c.mine.size, c.notes.filter(n => n.own).length, at);
  } }
  assert.ok([4, 6, 8, 10].every(no => jumps.get(no) > 100), '네 단계부터는 두 발로 뛴다'); const all = used.reduce((a, b) => a + b); assert.ok(used.every(n => n / all > 0.15 && n / all < 0.3), `다섯 판을 고르게 밟는다 ${used}`);
  assert.deepEqual(chartOf(Sound.normalizeSong({ bass: '0...' }), 'guitar', 5, true).notes, []);
});
test('5칸 펌프가 생겨도 4칸의 악보는 한 글자도 바뀌지 않는다', () => {
  const song = Sound.normalizeSong({ bpm: 132, key: 28, swing: 1, kick: 'x...x.x.x...x..x', snare: '....x.......x.x.', hat: 'x.x.x.x.x.x.xxx.', crash: 'x' + '.'.repeat(31), bass: '0-0-3---5-3-0---', guitar: '0---7-5-3--.c-7-', keys: '0-------5-------', voice: '7---5-3-....c---' });
  const text = JSON.stringify(PARTS.map(([p]) => LEVELS.map(({ no }) => { const c = chartOf(song, p, no); return [c.steps, c.ms, c.lead, [...c.mine], c.notes.map(n => [n.t, n.i, n.lane, n.track, n.n, n.len, n.own])]; })));
  assert.equal(createHash('sha256').update(text).digest('hex').slice(0, 16), 'f409858b1885a931', '펌프를 넣기 전의 코드로 낸 값이다. 4칸의 악보를 일부러 고쳤을 때만 바꾼다');
});
test('5칸 펌프의 키는 자판에 발판처럼 놓이고, 숫자 키패드도 듣는다. 4칸의 키와 섞이지 않는다', () => {
  assert.deepEqual(KEYS5.map(keyName), ['Z', 'Q', 'S', 'E', 'C']); const pad = ['Numpad1', 'Numpad7', 'Numpad5', 'Numpad9', 'Numpad3']; assert.deepEqual(KEYS5.map(k => laneOf(KEYS5, k)), [0, 1, 2, 3, 4]); assert.deepEqual(pad.map(k => laneOf(KEYS5, k)), [0, 1, 2, 3, 4]);
  for (const k of ['ArrowLeft', 'ArrowUp', 'KeyD', 'Numpad2', 'Digit7']) assert.equal(laneOf(KEYS5, k), -1, k); for (const k of pad) assert.equal(laneOf(KEYS, k), -1, '4칸은 숫자 키패드를 듣지 않는다');
  for (const [name, own, want] of [['가운데를 Num 5로 골라도 나머지 넷이 그대로 된다', ['KeyZ', 'KeyQ', 'Numpad5', 'KeyE', 'KeyC'], [0, 1, 2, 3, 4]], ['다른 발판에 고른 것만 고른 대로 친다', ['KeyZ', 'KeyQ', 'Numpad7', 'KeyE', 'KeyC'], [0, 2, 2, 3, 4]], ['다섯을 다 고르면 고른 대로다', [...pad].reverse(), [4, 3, 2, 1, 0]]]) assert.deepEqual([pad.map(k => laneOf(own, k)), own.map(k => laneOf(own, k))], [want, [0, 1, 2, 3, 4]], name);
  const own = ['KeyA', 'KeyW', 'Space', 'KeyO', 'KeyL']; assert.deepEqual(parseKeys(own.join(','), KEYS5), own); for (const bad of [null, '', KEYS.join(','), 'KeyA,KeyW,Space,KeyO', 'KeyA,KeyA,Space,KeyO,KeyL', 'KeyA,KeyW,Escape,KeyO,KeyL']) assert.deepEqual(parseKeys(bad, KEYS5), KEYS5, String(bad));
  assert.deepEqual(parseKeys(KEYS5.join(',')), KEYS); assert.deepEqual(swapKey(KEYS5, 0, 'KeyC'), ['KeyC', 'KeyQ', 'KeyS', 'KeyE', 'KeyZ']); assert.deepEqual(KEYS5, ['KeyZ', 'KeyQ', 'KeyS', 'KeyE', 'KeyC'], '처음 키는 그대로다');
});
test('5칸 펌프의 순위는 곡마다 따로 모으고, 규칙이 받는 이름이며, 어느 곡의 id와도 겹치지 않는다', () => {
  const rule = play.best.$songId['.validate'], long = 'a_' + 'x'.repeat(22), ids = [...Sound.SONGS.map(s => s.id), 'a_1', 'a_k3j9x2q', 'a_' + 'y'.repeat(17), 'a_' + 'y'.repeat(18), long, long.slice(0, 23) + 'y', long.slice(0, 23)], keys = ids.map(id => Core.bestKey(id, true));
  ids.forEach((id, i) => { assert.equal(Core.bestKey(id), id, '4칸은 예전 그대로다'); assert.ok(Art.ART_ID.test(id) && allowed(rule, keys[i]), keys[i]); assert.equal(Core.bestKey(id, true), keys[i]); assert.match(keys[i], /^pumpx?_/); }); assert.equal(new Set([...ids, ...keys]).size, ids.length * 2); assert.equal(Core.bestKey('rock', true), 'pump_rock');
  assert.match(read('index.html'), /genId\('a'\)/, '만든 곡의 id는 a_로 시작한다'); assert.ok(Sound.SONGS.every(s => !s.id.includes('_')));
});

test('월 오브 데스와 모쉬핏의 음악은 움직임과 길이가 같고, 부딪히는 순간에 터진다', () => {
  for (const kind of Object.keys(Core.PIT)) { const s = Sound.SCENES[kind]; assert.ok(Math.abs(s.steps * Sound.stepMs(s) - Core.PIT[kind]) < 1, kind); for (const t of ['kick', 'snare', 'bass', 'guitar', 'crash', 'roar', 'shout']) assert.equal(s[t].length, s.steps, `${kind} ${t}`); for (const t of ['kick', 'guitar', 'crash']) assert.ok(Sound.noteAt(s[t], 0), '첫 박에 연다'); }
  const s = Sound.SCENES.wall, step = ms => ms / Sound.stepMs(s), whole = ms => Math.abs(step(ms) - Math.round(step(ms))) < 0.01 && Math.round(step(ms)) % 4 === 0; for (const k of ['split', 'wait', 'clash', 'leave']) assert.ok(whole(Core.WALL[k]), `${k}은 박에 맞는다`); for (const k of ['in', 'leave']) assert.ok(Math.abs(Core.RING[k] / Sound.stepMs(Sound.SCENES.pit) % 16) < 0.01, k);
  const hit = Math.round(step(Core.WALL.clash)); for (const t of ['kick', 'guitar', 'bass', 'crash', 'roar', 'thud']) assert.ok(Sound.noteAt(s[t], hit), t); for (const t of ['kick', 'snare', 'hat', 'crash', 'guitar', 'bass']) for (const i of [hit - 1, hit - 2]) assert.equal(Sound.noteAt(s[t], i), null, '부딪히기 직전에는 잠깐 멎는다');
});

test('춤추는 줄은 사람 수가 어떻든 반 칸씩 어긋나서 뒷사람의 이름이 앞사람의 얼굴을 가리지 않는다', () => {
  for (let n = 2; n <= 120; n++) for (const up of [true, false]) {
    const by = new Map(); for (const p of Core.danceRows(Array.from({ length: n }, (_, i) => ({ x: -60 + i * 37 % 500, y: up ? 80 + i * 7 % 58 : 160 + i * 29 % 140 })))) by.set(p.y, [...(by.get(p.y) || []), p.x]);
    const rows = [...by].sort((a, b) => a[0] - b[0]).map(x => x[1]), gap = Math.min(48, 510 / Math.ceil(n / rows.length)); for (const [i, row] of rows.entries()) if (i) for (const a of row) for (const b of rows[i - 1]) assert.ok(Math.abs(a - b) >= gap / 2 - 2, `${n}명 ${i}째 줄 ${a} ${b}`);
  }
});

test('다 같이 추는 춤은 줄을 맞추고, 모두 같은 때에 같은 동작을 하고, 제자리로 돌아간다', () => {
  const people = Array.from({ length: 44 }, (_, i) => ({ x: -60 + i * 37 % 500, y: i % 4 ? 160 + i * 29 % 140 : 80 + i * 7 % 58 })), lines = Core.danceRows(people), onStage = p => Core.onStage(p.y);
  for (const [i, p] of lines.entries()) { assert.equal(onStage(p), onStage(people[i]), '무대 위 사람은 무대에서 춘다'); assert.deepEqual({ x: p.x, y: p.y }, Core.spot(p.x, p.y), '설 수 있는 자리다'); for (const q of lines.slice(0, i)) assert.ok(Math.abs(p.x - q.x) >= 24 || Math.abs(p.y - q.y) >= 20, '겹쳐 서지 않는다'); }
  assert.ok(new Set(lines.map(p => p.y)).size <= 8, '줄이 맞는다'); for (const n of [0, 1, 2, 9, 80]) assert.equal(Core.danceRows(people.concat(people).slice(0, n)).filter(Boolean).length, n);
  const cast = lines.map((line, i) => ({ from: people[i], back: people[i], seed: i * 7919, k: 0, side: 1, line })), at = ms => cast.map(c => Core.pitAt('disco', ms, c));
  for (const ms of [2000, 2700, 4100, 6000, 7900, 8200, 12000, 13900]) { const l = at(ms); for (const k of ['act', 'pose', 'dir']) assert.equal(new Set(l.map(p => p[k])).size, 1, `${ms} ${k}`); assert.equal(l[0].act, 'dance'); }
  assert.ok(new Set(at(Core.DISCO.bar * 5 + 480).map(p => p.pose)).size > 1, '파도는 차례로 지나간다'); for (const [i, p] of at(Core.PIT.disco).entries()) assert.ok(Math.hypot(p.x - people[i].x, p.y - people[i].y) < 0.01);
  for (let ms = 0; ms < Core.PIT.disco; ms += 16) { const a = Core.pitAt('disco', ms, cast[5]), b = Core.pitAt('disco', ms + 16, cast[5]); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 9, `${ms}에 순간이동하지 않는다`); if (a.act === 'dance') assert.ok(a.pose >= 0 && a.pose < Art.DANCE_FRAMES); }
  for (let q = 0; q < 96; q += 0.25) { const a = Core.danceNow(q, 40), b = Core.danceNow(q + 96 * 5000, 40); assert.deepEqual(a, b, '언제 눌러도 같은 자리를 추고 있다'); assert.ok(Number.isInteger(a.pose) && a.pose < Art.DANCE_FRAMES && a.up >= 0 && a.up < 20 && Math.abs(a.dx) < 14); }
  const s = Sound.SCENES.disco, claps = Array.from({ length: s.steps }, (_, i) => i).filter(i => Sound.noteAt(s.clap, i)); for (const i of claps) assert.equal(Core.discoStep(i * 120 + 1).pose, 1, `${i}번째 칸의 손뼉은 손뼉 치는 그림과 맞는다`); assert.ok(claps.length >= 6); assert.ok(Math.abs(Core.DISCO.bar - Sound.stepMs(s) * 16) < 0.01);
});

test('고른 악기 소리: 기본이 아닌 것만 적고, 모르는 것은 기본으로 읽고, 규칙이 같은 종류만 받는다', () => {
  const rules = JSON.parse(read('database.rules.json')).rules, inside = play.tone.$memberId, rule = inside['.validate'], ok = text => text.length > 0 && allowed(rule, text), { PARTS, KINDS } = Sound;
  assert.deepEqual(Object.keys(KINDS), PARTS); for (const p of PARTS) { assert.ok(KINDS[p].length >= 4 && KINDS[p].length <= 6, p); for (const i of [0, 1]) assert.equal(new Set(KINDS[p].map(k => k[i])).size, KINDS[p].length); assert.ok(Sound.TONE_NAME[p]); }
  assert.equal(inside['.write'], play.looks.$memberId['.write'], '모습과 같은 사람만 쓴다'); assert.equal(rules.open.play.tone.$memberId['.validate'], rule, '밖에 나가는 사본도 같은 꼴이다'); assert.match(rule, /length >= 1 /);
  let all = [{}]; for (const p of PARTS) all = all.flatMap(o => KINDS[p].map(([k]) => ({ ...o, [p]: k }))); assert.equal(all.length, 1600);
  for (const o of all) { const text = Sound.formatTone(o), back = Sound.parseTone(text); for (const p of PARTS) { assert.equal(Sound.kindOf(back, p), o[p]); assert.equal(p in back, o[p] !== KINDS[p][0][0], '기본은 적지 않는다'); } if (text) assert.ok(ok(text), text); assert.equal(openLine('tone/m1', text), text || null); }
  assert.equal(Sound.formatTone({ mic: 'oo', drum: '808', keys: 'arcade' }), 'drum=808;mic=oo;', '적는 차례가 늘 같다'); assert.equal(Sound.formatTone({}), ''); assert.equal(Sound.formatTone(null), '');
  for (const bad of [null, undefined, 7, {}, '', 'drum', 'drum=', 'drum=arcade;', 'drum=toString;', 'kazoo=808;', '__proto__=808;', 'x'.repeat(5000), 'drum=808;'.repeat(20)]) { assert.deepEqual(Sound.parseTone(bad), {}, String(bad).slice(0, 20)); for (const p of PARTS) assert.equal(Sound.kindOf(Sound.parseTone(bad), p), KINDS[p][0][0]); }
  assert.deepEqual(Sound.parseTone('drum=nope;bass=slap;'), { bass: 'slap' }, '모르는 종류는 그 파트만 기본이다'); assert.equal(Sound.kindOf(undefined, 'drum'), 'arcade'); assert.equal(Sound.kindOf({ drum: 'slap' }, 'drum'), 'arcade'); assert.equal(Sound.kindOf({}, 'none'), '');
  for (const bad of ['', 'drum=arcade;', 'drum=808', 'mic=oo;drum=808;', 'drum=808;drum=808;', 'drum=slap;', 'drum=808;x', '<b>', ' drum=808;']) assert.ok(!ok(bad), bad);
});

test('꾸미기에서 들어만 본 소리는 닫으면 버리고, 고치던 모습과 되돌릴 걸음은 남긴다', () => {
  const first = { hat: 'none', dots: {} }, metal = { ...first, tone: { drum: 'metal' } }, cap = { ...metal, hat: 'cap' }, red = { ...cap, hatC: 'red' }, bare = l => { const { tone, ...o } = l; return o; }, slot = (past, now, next = []) => ({ key: 'look:m1', name: 'x', first, past, now, next });
  assert.equal(dropTone(slot([first], metal)).now, first, '소리만 골랐으면 고친 것이 없다'); assert.deepEqual(dropTone(slot([first, metal], { ...first, tone: { drum: 'can' } })), slot([], first));
  assert.deepEqual(dropTone(slot([first, metal], cap)), slot([first], bare(cap)), '모습은 남는다'); assert.deepEqual(dropTone(slot([first, metal, cap], red)), slot([first, bare(cap)], bare(red)));
  assert.deepEqual(dropTone(slot([first], metal, [red, cap])), slot([], first, [bare(red), bare(cap)]), '되돌려 둔 것도 다시 할 수 있다'); assert.deepEqual(dropTone(slot([first, metal], cap, [{ ...red, tone: { drum: 'can' } }, { ...cap, tone: { drum: 'can' } }])), slot([first], bare(cap), [bare(red)]));
  const plain = slot([first, { ...first }], { ...first }); assert.equal(dropTone(plain), plain); assert.equal(plain.past.length, 2, '소리를 고르지 않았으면 그대로 둔다');
});

test('종류마다 다른 소리가 나고, 낸 소리는 모두 끝이 있고, 다 같이 하는 음악은 늘 기본 소리다', () => {
  let made = [], now = 0; const param = (o, k) => ({ get value() { return 0; }, set value(v) { o.set.push(`${k}=${v}`); }, setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t), `${o.kind} ${k} ${v} ${t}`); o.set.push(`${k}@${v}`); }, linearRampToValueAtTime(v) { assert.ok(Number.isFinite(v)); }, exponentialRampToValueAtTime(v) { assert.ok(v > 0, '0으로는 갈 수 없다'); }, setTargetAtTime(v) { assert.ok(Number.isFinite(v)); }, cancelScheduledValues() {} });
  const node = kind => { const o = { kind, set: [], to: [], connect(n) { o.to.push(n); return n; }, disconnect() {}, start(at) { o.from = at; }, stop(at) { o.till = at; }, getChannelData: () => new Float32Array(8) }; for (const k of ['gain', 'frequency', 'detune', 'Q', 'threshold', 'ratio']) o[k] = param(o, k); made.push(o); return o; }, end = node('end');
  const ctx = new Proxy({}, { get: (_, k) => (k === 'state' ? 'running' : k === 'sampleRate' ? 8 : k === 'currentTime' ? now : k === 'destination' ? end : /^create/.test(k) ? () => node(k.slice(6)) : () => {}) }), band = Sound.createBand(() => ctx), song = Sound.normalizeSong(Sound.SONGS[0].score), DRUMS = ['kick', 'snare', 'hat', 'crash'], TRACK = { drum: DRUMS, bass: ['bass'], guitar: ['guitar'], keys: ['keys'], mic: ['voice'] };
  const said = run => { made = []; run(); return made.map(o => `${o.kind} ${o.type || ''} ${o.set.join(' ')}`).join('|'); }, voices = l => l.filter(o => /Oscillator|BufferSource/.test(o.kind)), heard = o => o === end || o.to.some(x => x.to ? heard(x) : true);
  band.setSong(song); band.start(); band.tap('kick', 0);
  for (const p of Sound.PARTS) for (const t of TRACK[p]) {
    const seen = new Map(), base = said(() => band.tap(t, 7, 1, 0.3)), most = made.length; for (const [k, name] of Sound.KINDS[p]) {
      const one = said(() => band.tap(t, 7, 1, 0.3, k)); assert.ok(!seen.has(one), `${t} ${name}: ${seen.get(one)}와 같은 소리다`); seen.set(one, name); assert.ok(voices(made).length > 0);
      assert.ok(made.length <= Math.max(most + 3, 11), `${t} ${name}: 한 음에 ${made.length}개는 폰에 무겁다`); for (const o of voices(made)) { assert.ok(o.till > o.from && o.till < o.from + 2.5, `${t} ${name}: 끝나지 않는 소리가 있다`); assert.ok(heard(o), `${t} ${name}: 어디에도 이어지지 않은 소리가 있다`); }
    }
    assert.equal(said(() => band.tap(t, 7, 1, 0.3, Sound.KINDS[p][0][0])), base, '맨 앞이 기본 소리다'); assert.equal(said(() => band.tap(t, 7, 1, 0.3, 'nope')), base, '모르는 종류는 기본 소리다'); assert.notEqual(base, said(() => {}));
  }
  /* 저절로 나오는 곡은 파트마다 고른 소리로 난다 */
  const play1 = (crew, kinds) => { band.setCrew({}); band.setKinds(kinds); band.setCrew(crew); return said(() => band.render(0, 32)); }, solo = play1({ bass: 1 }, {}); assert.notEqual(play1({ bass: 1 }, { bass: 'slap' }), solo); assert.equal(play1({ bass: 1 }, { drum: '808', bass: 'round' }), solo, '다른 파트의 소리는 그대로다'); assert.equal(play1({ bass: 1 }, null), solo);
  const wall = kinds => { band.setCrew({}); band.setKinds(kinds); return said(() => { band.cut({ ...Sound.SCENES.wall, from: Sound.clockNow() }); band.cut(); }); }, plain = wall({}).split('|').length; assert.ok(plain > 5); assert.equal(wall({ drum: '808', bass: 'slap', guitar: 'fuzz' }).split('|').length, plain);
  /* 고르면 잠깐 들려주고, 또 고르면 앞의 것을 끊는다 */
  for (const p of Sound.PARTS) { made = []; band.taste(p, Sound.KINDS[p][1][0]); const l = voices(made); assert.ok(l.length >= 3 && Math.max(...l.map(o => o.till)) < 2.6, `${p}: 짧게 들려준다`); const shut = [], doors = made.filter(o => o.kind === 'Gain').slice(0, 2); for (const d of doors) d.gain.setTargetAtTime = v => shut.push(v); band.taste(p, Sound.KINDS[p][0][0]); assert.deepEqual(shut, [0, 0], p); }
  band.stop(); made = []; band.taste('drum', '808'); assert.equal(voices(made).length, 0, '소리를 꺼 두었으면 들려주지 않는다');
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
  const files = readdirSync(new URL('../', import.meta.url)).filter(f => /^play[-.].*\.?(js|css)$/.test(f)), deploy = read('.github/workflows/deploy-pages.yml'), preview = read('tests/preview-server.mjs'), check = JSON.parse(read('package.json')).scripts.check; assert.equal(files.length, 9);
  const versions = new Set([read('index.html'), ...files.map(read)].flatMap(s => [...s.matchAll(/play(?:-\w+)?\.(?:js|css)\?v=(\d+)/g)].map(m => m[1]))); assert.equal(versions.size, 1, [...versions].join(', '));
  for (const f of files) { assert.ok(deploy.includes(f), `배포: ${f}`); assert.ok(preview.includes(`'/${f}'`), `미리보기: ${f}`); if (f.endsWith('.js')) assert.ok(check.includes(f), `검사: ${f}`); }
});
