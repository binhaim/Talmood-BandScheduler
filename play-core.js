// 놀이터의 규칙: 자리, 움직임, 말풍선. 화면 없이 돌아가서 시험할 수 있다.
// 자리는 발끝의 도트 좌표다. 위쪽은 무대, 아래쪽은 객석이고 그 사이의 턱에는 설 수 없다.

export const ROOMS = { ice: { x: -90, y: -80, w: 580, h: 320 }, intro: { x: -90, y: -56, w: 580, h: 296 }, board: { x: -90, y: 0, w: 580, h: 240 }, stage: { x: -90, y: -36, w: 580, h: 350 }, club: { x: 0, y: 0, w: 400, h: 240 } };   // 방의 왼쪽 위와 크기. 소개 방과 냉동 창고는 사람 수만큼 넓어진다(widen). 무대는 나중에 사방으로 넓혀서 음수부터 시작한다. 가운데(x 200)와 턱의 자리는 그대로라 예전에 저장한 자리도 맞는다
export const roomOf = where => ROOMS[where] || ROOMS.stage;
export const FLOOR = { top: 74, lip: 139, floor: 158, bottom: 307, side: 15 };   // 무대 위 74~139, 객석 158~307
export const CLUB = { top: 112, bottom: 233, door: { x: 34, y: 114 } };             // 동방은 턱이 없는 한 바닥이다. door는 문 앞
export const FLAT = { ice: CLUB, intro: CLUB, board: CLUB, club: CLUB };                      // 턱이 없는 방의 바닥. 무대만 두 층이다
export const MID = 200;                      // 모든 방의 가운데의 x
export const PLACES = [['ice', '냉동 창고'], ['intro', '소개'], ['board', '게시판'], ['stage', '무대'], ['club', '동방']];   // 왼쪽에 있는 방부터. 옆으로 걸어 나가면 옆 방이다
const LETTER = { stage: 's', club: 'c', board: 'b', intro: 'i', ice: 'f' }, WHERE = Object.fromEntries(Object.entries(LETTER).map(([k, v]) => [v, k]));   // 저장할 때 쓰는 글자
export const SPEED = { x: 88, y: 62 }, WIDE = 1.25;   // 1초에 가는 칸. 넓은 무대에서는 그만큼 빨리 걷는다
const pace = where => (where === 'club' ? 1 : where === 'ice' ? 2.4 : WIDE);   // 냉동 창고는 길어서 미끄러지듯 빨리 간다
export const HOP = { high: 17, ms: 460 };
export const SAY_MAX = 60, SAY_MS = 24 * 3600e3;
const HELD_MS = 3000;                        // 들고 있던 사람이 창을 닫아도 이만큼 지나면 내려놓는다

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const onStage = y => y < (FLOOR.lip + FLOOR.floor) / 2;
/* 설 수 있는 가장 가까운 자리 */
export function spot(x, y, where) {
  const flat = FLAT[where], { x: left, w } = roomOf(where), fx = clamp(Number(x) || 0, left + FLOOR.side, left + w - FLOOR.side), fy = clamp(Number(y) || 0, (flat || FLOOR).top, (flat || FLOOR).bottom);
  return { x: fx, y: flat || fy <= FLOOR.lip || fy >= FLOOR.floor ? fy : onStage(fy) ? FLOOR.lip : FLOOR.floor };
}
/* 한 걸음. 턱을 만나면 뛰어서 건넌다 */
export function walk(p, vx, vy, dt, where) {
  const x = p.x + vx * dt, y = p.y + vy * dt, up = onStage(p.y); if (FLAT[where]) return { ...spot(x, y, where), leap: false };
  if (up && vy > 0 && y > FLOOR.lip) return { ...spot(x, FLOOR.floor), leap: true };
  if (!up && vy < 0 && y < FLOOR.floor) return { ...spot(x, FLOOR.lip), leap: true };
  return { ...spot(x, y), leap: false };
}
/* 목적지로 한 걸음. rush는 남이 움직이는 것을 따라갈 때 뒤처지지 않게 하는 빠르기 */
export function toward(p, to, dt, rush = 1, where = 'stage') {
  const dx = to.x - p.x, dy = to.y - p.y, far = Math.hypot(dx, dy);
  if (far < 0.6) return { x: to.x, y: to.y, leap: false, there: true, dx: 0 };
  const t = Math.max(Math.abs(dx) / SPEED.x, Math.abs(dy) / SPEED.y) / rush / pace(where);   // 이대로 가면 걸리는 시간
  if (t <= dt) return { x: to.x, y: to.y, leap: !FLAT[where] && onStage(p.y) !== onStage(to.y), there: true, dx };
  const next = walk(p, dx / t, dy / t, dt, where);
  return { ...next, there: false, dx };
}
/* 방향키 여러 개를 하나의 속도로. 비스듬히 가도 더 빨라지지 않는다 */
export function velocity(keys, where) {
  const x = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), y = (keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0), k = (x && y ? 0.76 : 1) * pace(where);
  return { vx: x * SPEED.x * k, vy: y * SPEED.y * k };
}
export const hopHeight = ms => (ms < 0 || ms > HOP.ms ? 0 : HOP.high * 4 * (ms / HOP.ms) * (1 - ms / HOP.ms));

/* 저장하는 자리: '가로,세로,보는 쪽,하는 일,뛴 횟수,곳과 움직인 때'. 곳은 무대가 s, 동방이 c, 게시판이 b, 소개가 i, 냉동 창고가 f이고 때는 분으로 적는다: 200,178,r,play,0,c29712345
   읽을 때는 무엇이 적혀 있어도 설 수 있는 자리로 바꾼다 */
export const POSES = ['idle', 'play', 'cheer', 'sit', 'mosh', 'dance'];   // 멈춰 있어도 이어지는 동작
const DOING = [...POSES, 'walk', 'held', 'dive', 'slam', 'bump'];
export const formatAt = c => [Math.round(c.x), Math.round(c.y), c.dir === 'l' ? 'l' : 'r', DOING.includes(c.act) ? c.act : 'idle', (Number(c.hop) || 0) % 10, (LETTER[c.where] || 's') + Math.floor((Number(c.when) || 0) / 60e3)].join(',');
export function parseAt(text) {
  const m = /^(-?\d{1,4}),(-?\d{1,4}),([lr]),([a-z]{1,8}),(\d)(?:,([scbif])(\d{1,9}))?$/.exec(typeof text === 'string' ? text : ''), where = WHERE[m?.[6]] || 'stage';
  return m ? { ...spot(m[1], m[2], where), dir: m[3], act: DOING.includes(m[4]) ? m[4] : 'idle', hop: Number(m[5]), where, when: (Number(m[7]) || 0) * 60e3 } : null;
}
/* 소품은 벽에도 걸 수 있어서 어디든 놓인다 */
export const putBox = where => { const r = roomOf(where); return { left: r.x + 8, right: r.x + r.w - 8, top: r.y + 22, bottom: (FLAT[where] || FLOOR).bottom }; };
export const place = (x, y, where) => { const b = putBox(where); return { x: clamp(Number(x) || 0, b.left, b.right), y: clamp(Number(y) || 0, b.top, b.bottom) }; };
export const formatPut = o => [Math.round(o.x), Math.round(o.y), o.dir === 'l' ? 'l' : 'r', ...(FLAT[o.where] ? [LETTER[o.where]] : [])].join(',');
export function parsePut(text) { const m = /^(-?\d{1,4}),(-?\d{1,4}),([lr])(?:,([cbif]))?$/.exec(typeof text === 'string' ? text : ''); const where = WHERE[m?.[4]] || 'stage'; return m ? { ...place(m[1], m[2], where), dir: m[3], where } : null; }

/* 누가 어디에 있나. 동방에 일정이 잡힌 사람은 그 시간에 동방에 있다. 일정 중에 스스로 움직였으면 간 곳에 있다.
   일정 없이 무대 말고 다른 방에 놀러 간 사람은 한동안 가만히 있으면 무대로 돌아온다. slot은 지금 일정 {s}, ended는 방금 끝난 일정이 끝난 때다 */
export const VISIT_MS = 20 * 60e3;
export function whereIs(at, slot, now, ended = 0) {
  const when = at && at.when < now + 600e3 ? at.when : 0;            // 시계가 한참 앞선 기기가 적은 때는 믿지 않는다
  if (slot && !(when >= Math.floor(slot.s / 60e3) * 60e3)) return { where: 'club', seat: true };
  const to = at?.where; return { where: FLAT[to] && (slot || now - when < VISIT_MS && (to !== 'club' || when >= ended)) ? to : 'stage', seat: false };
}
/* 동방의 자리. 드럼과 건반은 놓인 자리가 있고, 같은 파트가 여럿이면 다음 자리에 선다. sit은 회의처럼 앉아서 하는 일정이다 */
export const SEATS = {
  drum: [[200, 131, 'r'], [306, 158, 'l'], [104, 220, 'r']], bass: [[146, 148, 'r'], [112, 178, 'r'], [150, 208, 'r']], guitar: [[256, 148, 'l'], [286, 180, 'l'], [118, 204, 'r'], [250, 212, 'l']],
  keys: [[88, 150, 'r'], [296, 212, 'l'], [70, 184, 'r']], mic: [[200, 182, 'r'], [168, 193, 'r'], [232, 194, 'l'], [200, 217, 'r']], sit: [[330, 142, 'l'], [360, 142, 'l'], [312, 170, 'r'], [384, 172, 'l'], [330, 190, 'r'], [364, 190, 'l'], [240, 158, 'l'], [170, 160, 'r'], [216, 182, 'l'], [184, 204, 'r'], [250, 200, 'l'], [146, 190, 'r']],
};
const FILL = ['drum', 'bass', 'guitar', 'mic', 'keys', 'guitar'];      // 파트를 모르는 사람은 비어 있는 파트부터 맡는다
/* list=[{id, part, act}] → 사람마다 {x, y, dir, part}. 누구의 화면에서나 같은 자리가 나온다 */
export function seatsFor(list) {
  const by = [...list].sort((a, b) => (a.id < b.id ? -1 : 1)), used = {}, out = new Map();
  for (const known of [true, false]) for (const o of by) {
    const kind = o.act === 'sit' ? 'sit' : SEATS[o.part] && o.part !== 'sit' ? o.part : ''; if (!!kind !== known) continue;
    const part = kind || FILL.find(k => !used[k]) || FILL[out.size % FILL.length], n = used[part] = (used[part] || 0) + 1, seat = SEATS[part][n - 1]; out.set(o.id, { ...(seat ? { x: seat[0], y: seat[1], dir: seat[2] } : { ...freeSpot(o.id, [...out.values()], 'club'), dir: 'r' }), part });
  }
  return out;
}

/* 동방의 악기는 자리에 딸려 있다. SEATS의 자리에 딱 서서 연주하는 사람이 그 파트의 악기를 들고, 멈추거나 비키면 악기는 도로 놓인다. 누가 들었는지 적어 두지 않아도 누구의 화면에서나 같다 */
const SPOTS = new Map(Object.entries(SEATS).flatMap(([part, l]) => l.map(([x, y], n) => [x + ',' + y, { part, n }])));
export const seatAt = (x, y) => SPOTS.get(Math.round(x) + ',' + Math.round(y)) || null;
export function holds(c) { const seat = c.where === 'club' && c.act === 'play' ? seatAt(c.x, c.y) : null; return seat && seat.part !== 'sit' ? seat.part : ''; }
/* 그 파트에서 아무도 서 있지 않은 자리. n번째부터 돌아가며 many개를 보고, 다 찼으면 null이다 */
export function openSeat(part, others, n = 0, many = SEATS[part].length) {
  for (let i = 0; i < many; i++) { const [x, y, dir] = SEATS[part][(n + i) % SEATS[part].length]; if (!others.some(o => Math.abs(o.x - x) < 10 && Math.abs(o.y - y) < 6)) return { x, y, dir }; } return null;
}
/* 동방에서 그냥 설 자리. 놓여 있는 악기 바로 앞이면 가리지 않게 옆으로 비킨다 */
export function clearSpot(id, others) { const p = freeSpot(id, others, 'club'), k = ['drum', 'bass', 'guitar', 'keys', 'mic'].map(k => SEATS[k][0]).find(([x, y]) => Math.abs(x - p.x) < 24 && p.y > y - 3 && p.y < y + 32); return k ? { x: k[0] + (p.x < k[0] ? -28 : 28), y: p.y } : p; }
/* 악기를 들 자리. 그 파트의 자리가 다 찼으면 빈 곳에서 제 악기를 든다 */
export const seatFor = (id, part, others, n = 0) => openSeat(part, others, n) || { ...clearSpot(id, others), dir: 'r' };
/* 한 자리에 둘이 서면 일정이 잡힌 사람, 부원, 먼저 온 사람 순으로 갖는다. 밀린 사람은 그 파트의 다음 자리로 가고, 다 찼으면 빈 곳에서 제 악기를 든다.
   연주하지 않고 그 자리에 서 있던 사람은 옆으로 비켜선다. list=[{id, x, y, dir, act, due, guest, when}]은 동방에 있는 모두이고, 자리를 옮길 사람만 {x, y, dir}로 돌려준다 */
export function giveWay(list) {
  const by = [...list].sort((a, b) => !!b.due - !!a.due || !!a.guest - !!b.guest || (a.when || 0) - (b.when || 0) || (a.id < b.id ? -1 : 1)), stays = list.filter(o => o.act === 'play' || o.act === 'sit'), taken = new Set(), kits = [], out = new Map();
  for (const o of by) {
    const seat = seatAt(o.x, o.y); if (!seat || o.act !== (seat.part === 'sit' ? 'sit' : 'play')) continue; const key = seat.part + seat.n;
    if (taken.has(key)) out.set(o.id, seatFor(o.id, seat.part, [...stays, ...out.values()], seat.n + 1)); else { taken.add(key); if (seat.part !== 'sit') kits.push(o); }
  }
  for (const o of by) { const kit = o.act !== 'play' && POSES.includes(o.act) && kits.find(k => Math.abs(o.x - k.x) < 10 && Math.abs(o.y - k.y) < 6); if (kit) out.set(o.id, { ...spot(kit.x + (o.x < kit.x || o.x === kit.x && hash(o.id) % 2 ? -26 : 26), kit.y + 4, 'club'), dir: o.dir || 'r' }); }
  return out;
}

/* 손으로 친 것: '파트,몇 번째 칸,횟수'. 같은 칸을 또 쳐도 글이 달라지게 횟수를 0~99로 돌려 적는다 */
export const formatHit = (part, note, count) => `${part},${note},${count % 100}`;
export function parseHit(text) { const m = /^(drum|bass|guitar|keys|mic),(\d|1[0-2]),(\d\d?)$/.exec(typeof text === 'string' ? text : ''); return m && (m[1] !== 'drum' || m[2] < 4) ? { part: m[1], note: Number(m[2]), count: Number(m[3]) } : null; }
/* 손으로 치는 동안에는 저절로 나오던 그 사람의 파트가 쉰다. 마지막으로 친 지 2초가 지나면 다시 곡에 들어간다 */
export const HAND_MS = 2000, HIT_MS = 60;
export const byHand = (hit, now) => !!hit && now - hit.at < HAND_MS;
/* 아무리 빨리 쳐도 gap에 한 번만 보낸다. 그 사이에 친 것 가운데 마지막 것은 조금 늦더라도 꼭 보낸다 */
export function paced(send, gap = HIT_MS) {
  let at = -Infinity, timer = 0, last; const go = () => { timer = 0; at = performance.now(); send(last); };
  return value => { last = value; if (timer) return; const left = at + gap - performance.now(); if (left > 0) timer = setTimeout(go, left); else go(); };
}

/* 무대에서 뛰어내리기. 밑에 있던 사람들이 달려와 손을 들어 받고, 머리 위로 객석 뒤쪽까지 옮긴 다음 내려놓는다. 받아 줄 사람이 모자라면 무대 바로 밑에 엎어진다.
   받았는지는 뛴 사람의 화면이 정하고, 보내는 자리의 세로(y인지 flop인지)로 알린다. 화면마다 따로 세면 한쪽에서는 떠 있고 한쪽에서는 엎어져 있다 */
export const DIVE = { fly: 720, lie: 700, surf: 3300, down: 340, y: 202, flop: 190, end: 262, drift: 92, high: 24, up: 27, reach: [130, 100], near: [34, 26], home: 105 };
/* 받는 사람이 서는 자리. 앞의 둘은 얼굴이 보이고, 나머지는 몸 뒤와 양 끝에서 든다 */
const CREW = [[-12, 6], [12, 7], [-25, 1], [25, 0], [0, -5]];
export const diveSpot = (x, surf = true) => spot(keepIn(x, [ROOMS.stage.x + 40, ROOMS.stage.x + ROOMS.stage.w - 40]), surf ? DIVE.y : DIVE.flop);   // 받는 사람들이 벽에 묻히지 않게
/* 옮겨 가는 쪽은 뛰어든 자리로만 정해서 화면마다 같다. 구석에서는 가운데로 */
export const surfWay = x => (Math.abs(x - MID) > 70 ? (x < MID ? 1 : -1) : Math.round(x) % 2 ? 1 : -1);
export const surfEnd = to => spot(to.x + surfWay(to.x) * DIVE.drift, DIVE.end);
export const diveLength = surf => DIVE.fly + (surf ? DIVE.surf + DIVE.down : DIVE.lie);
/* 가까운 사람부터 다섯까지. 모자가 높은 사람은 몸을 가리지 않게 뒤와 끝에 서고, 서로 엇갈려 뛰지 않게 왼쪽 사람이 왼쪽을 맡는다. 둘은 있어야 받는다. → [{o, slot}] */
export function crewFor(to, people, least = 2) {
  const far = p => Math.hypot((p.x - to.x) / DIVE.reach[0], (p.y - to.y) / DIVE.reach[1]), l = people.filter(p => far(p) <= 1).sort((a, b) => far(a) - far(b)).slice(0, CREW.length).sort((a, b) => (a.tall || 0) - (b.tall || 0)), slots = CREW.slice(0, l.length);
  const pair = (l, slots) => { l.sort((a, b) => a.x - b.x); slots.sort((a, b) => a[0] - b[0]); return l.map((o, i) => ({ o, slot: slots[i] })); }; return l.length < least ? [] : [...pair(l.slice(0, 2), slots.slice(0, 2)), ...pair(l.slice(2), slots.slice(2))];
}
/* 내린 자리에 누가 서 있으면 옆으로 비켜 선다. 뛴 사람의 화면에서만 정해서 보낸다 */
export const landSpot = (end, others) => [0, 12, -12, 24, -24, 36, -36].map(n => spot(end.x + n, end.y)).find(p => !others.some(o => Math.abs(o.x - p.x) < 20 && o.y - p.y > -12 && o.y - p.y < 30)) || end;
/* 뛰어내린 지 ms 뒤의 자리. up은 바닥에서 뜬 높이, flat이면 몸이 누워 있다. tag는 이름표가 발밑(0)에서 몸 위(1)로 올라간 만큼 */
export function diveAt(d, ms) {
  if (ms < DIVE.fly) { const t = Math.max(0, ms / DIVE.fly); return { x: d.from.x + (d.to.x - d.from.x) * t, y: d.from.y + (d.to.y - d.from.y) * t, up: DIVE.high * 4 * t * (1 - t) + (d.surf ? DIVE.up * t : 0), flat: t > 0.34, act: t > 0.34 ? 'catch' : t > 0.14 ? 'slam' : 'jump', tag: d.surf ? ease((t - 0.2) / 0.7) : 0 }; }
  if (!d.surf) return { x: d.to.x, y: d.to.y, up: 0, flat: true, act: 'catch', tag: 0 };
  const end = surfEnd(d.to), k = ease((ms - DIVE.fly) / DIVE.surf), left = (ms - DIVE.fly - DIVE.surf) / DIVE.down, flat = left < 0.8;   // 누운 채로 내려오다가 바닥 가까이에서 선다
  return { x: d.to.x + (end.x - d.to.x) * k, y: d.to.y + (end.y - d.to.y) * k, up: left < 0 ? DIVE.up + Math.round(Math.sin(ms / 130) * 1.4) : DIVE.up * Math.max(0, 1 - left ** 2), flat, act: flat ? 'catch' : 'jump', held: true, tag: 1 - ease(left) };
}
/* 받는 사람의 자리. home에서 달려와 손을 들고 따라 걷다가, 내려놓을 자리를 벌려 주고 제자리로 돌아간다. 다 돌아가면 null */
export function carryAt(d, slot, home, ms) {
  const wide = 1 + 0.8 * Math.min(1, Math.max(0, (ms - DIVE.fly - DIVE.surf) / DIVE.down)), under = p => ({ x: p.x + slot[0] * wide, y: p.y + slot[1] }), walk = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dir: b.x < a.x ? 'l' : 'r' }), done = DIVE.fly + DIVE.surf + DIVE.down;
  if (ms < DIVE.fly) { const t = Math.max(0, ms / DIVE.fly / 0.86); return t < 1 ? { ...walk(home, under(d.to), t), act: 'walk' } : { ...under(d.to), dir: slot[0] < 0 ? 'r' : 'l', act: 'lift' }; }
  if (ms < done) return { ...under(diveAt(d, ms)), dir: surfWay(d.to.x) < 0 ? 'l' : 'r', act: 'lift' };
  const from = under(surfEnd(d.to)), t = (ms - done) / Math.max(1, Math.hypot(from.x - home.x, from.y - home.y) / DIVE.home * 1000); return t < 1 ? { ...walk(from, home, t), act: 'walk' } : null;
}

/* 슬램: 보는 쪽으로 몸을 던진다. 앞에 있던 사람은 튕겨 나간다 */
export const SLAM = { far: 64, ms: 320, wait: 620, near: [16, 11], push: 36, fall: 440 };
const way = dir => (dir === 'l' ? -1 : 1);
export const slamSpot = c => spot(c.x + way(c.dir) * SLAM.far, c.y, c.where);
export const slamHits = (c, people) => people.filter(o => Math.abs(o.y - c.y) <= SLAM.near[1] && Math.abs(o.x - c.x) <= SLAM.near[0] && (o.x - c.x) * way(c.dir) > -5);
export const bumpSpot = (o, dir, seed = 0) => spot(o.x + way(dir) * SLAM.push, o.y + (seed % 3 - 1) * 7, o.where);
export function bumpAt(b, ms) { const t = clamp(ms / SLAM.fall, 0, 1), k = 1 - (1 - t) ** 2; return { x: b.from.x + (b.to.x - b.from.x) * k, y: b.from.y + (b.to.y - b.from.y) * k, up: 15 * 4 * t * (1 - t) }; }

/* 관객이 서는 자리. 무대 앞 가운데부터 찬다. 연주하는 파트가 많을수록 많이 모여든다 */
export const CROWD = [178, 208, 238].flatMap((y, r) => Array.from({ length: 9 }, (_, i) => { const h = hash('crowd' + r + i); return { x: MID + (i - 4) * 52 + (r % 2 ? 15 : -10) + h % 13 - 6, y: y + (h >> 5) % 7 - 3 }; })).sort((a, b) => Math.abs(a.x - MID) + a.y * 1.6 - Math.abs(b.x - MID) - b.y * 1.6);
export const crowdFor = parts => [0, 6, 11, 16, 21, 27][Math.max(0, Math.min(5, parts))];

/* 관객이 다 같이 하는 것. 저마다 선 자리(from)에서 시작해 제자리(back)로 돌아간다.
   seed는 사람마다 다른 수, k는 몇 번째인지(0~1), side는 월 오브 데스에서 어느 편인지(-1, 1) */
export const PIT = { wall: 9800, pit: 10800, disco: 15360 }, WALL = { split: 1400, wait: 3500, clash: 4200, land: 4760, leave: 8400 }, RING = { in: 1200, leave: 9600, turn: 3600 }, DISCO = { bar: 1920, walk: 1500, end: 13440, leave: 14160 };   // play-sound.js의 SCENES와 박이 맞는다: 한 박에 350, 300, 480
export const MID_PIT = { x: MID, y: 232 };
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }), face = dx => (dx < 0 ? 'l' : 'r');
/* 춤. 한 마디(16칸)에 동작 하나이고, 누구나 같은 때에 같은 동작을 한다. 파도만 왼쪽에 선 사람부터 차례로 지나간다. q는 그 마디의 몇 번째 칸인지(0~16, 소수도 된다).
   → pose: play-art.js의 STEPS 가운데 몇 번째 그림인지, dx: 옆으로 간 만큼, up: 뜬 높이, dir: 보는 쪽 */
const STEP = { side: 0, clap: 1, up: 2, down: 3, low: 4, wide: 5, high: 6, jump: 7, front: 8, turn: 9, back: 10, end: 11 }, MOVES = ['right', 'left', 'point', 'spin', 'wave', 'jump'];
export function danceAt(move, q, x = MID) {
  const beat = Math.floor(q / 4), t = q / 4 - beat, hop = 2.4 * 4 * t * (1 - t), stand = { dx: 0, up: 0, dir: 'r' };
  if (move === 'right' || move === 'left') { const out = move === 'right' ? 1 : -1, go = beat % 2 ? 1 : ease(t * 1.6), gone = beat < 2 ? go : 1 - go; return { ...stand, dx: out * 11 * gone, up: beat % 2 ? 0 : hop, pose: beat % 2 ? STEP.clap : STEP.side, dir: (beat < 2) === (out > 0) ? 'r' : 'l' }; }   // 옆으로 디디고, 짝
  if (move === 'point') return { ...stand, up: beat % 2 ? 0 : hop / 2, pose: beat % 2 ? STEP.down : STEP.up, dir: beat < 2 ? 'r' : 'l' };
  if (move === 'spin') { const i = Math.floor(q); return i >= 8 ? { ...stand, up: hop, pose: t < 0.55 ? STEP.clap : STEP.wide } : { ...stand, up: 1, pose: [STEP.front, STEP.turn, STEP.back, STEP.back, STEP.turn, STEP.front, STEP.front, STEP.wide][i], dir: i > 2 && i < 6 ? 'l' : 'r' }; }   // 두 박에 한 바퀴, 짝, 짝
  if (move === 'wave') { const far = clamp((x - ROOMS.stage.x) / ROOMS.stage.w, 0, 1), at = q < 8 ? q - far * 3 : q - 8 - (1 - far) * 3, up = at < 0 || at >= 5 ? 0 : Math.sin(at / 5 * Math.PI); return { ...stand, up: up * 4, pose: up > 0.8 ? STEP.high : up > 0.25 ? STEP.wide : STEP.low }; }   // 왼쪽 끝에서 오른쪽 끝으로 갔다가 되돌아온다
  if (move === 'jump') { const up = 15 * 4 * t * (1 - t); return { ...stand, up, pose: up > 4 ? STEP.jump : STEP.low }; }
  return { ...stand, pose: STEP.end };
}
/* 혼자 추는 춤은 지금 곡의 칸(step)을 세어 같은 순서를 되풀이한다. 그래서 따로 눌러도 다 같이 맞는다 */
export const danceNow = (step, x) => danceAt(MOVES[Math.floor(step / 16) % MOVES.length], step % 16, x);
/* 다 같이 춤을 시작한 지 ms 뒤의 동작. 줄을 맞춘 다음 마디부터 시작한다 */
export const discoStep = (ms, x) => { const bar = Math.floor(ms / DISCO.bar); return bar < 1 ? { dx: 0, up: 0, dir: 'r', pose: ms % 960 < 480 ? STEP.low : STEP.wide } : danceAt(MOVES[bar - 1], ms % DISCO.bar / DISCO.bar * 16, x); };
/* 춤출 때 서는 줄. 무대 위에 있던 사람은 무대에서, 나머지는 객석에서 추고, 앞에 있던 사람은 앞줄에, 왼쪽에 있던 사람은 왼쪽에 선다. 얼굴이 가리지 않게 한 줄 걸러 비켜 선다. list=[{x, y}]의 차례대로 {x, y} */
export function danceRows(list) {
  const out = []; for (const up of [true, false]) {
    const l = list.map((p, i) => ({ ...p, i })).filter(p => onStage(p.y) === up).sort((a, b) => a.y - b.y || a.x - b.x), many = Math.max(1, Math.min(up ? 3 : 5, Math.ceil(l.length / (up ? 9 : 11)))), rows = up ? [[128], [98, 130], [84, 107, 130]][many - 1] : [[232], [214, 254], [200, 236, 272], [194, 228, 262, 296], [190, 217, 244, 271, 298]][many - 1]; let at = 0;
    const gap = Math.min(48, 510 / Math.max(1, Math.ceil(l.length / many)));   // 줄마다 간격이 같아야 어긋난 것이 그대로 간다
    rows.forEach((y, r) => { const row = l.slice(at, at += Math.ceil((l.length - at) / (many - r))).sort((a, b) => a.x - b.x), shift = many < 2 ? 0 : row.length % 2 === r % 2 ? -0.25 : 0.25; row.forEach((p, k) => { out[p.i] = { x: Math.round(MID + (k - (row.length - 1) / 2 + shift) * gap), y }; }); });
  }
  return out;
}
export function pitAt(kind, ms, { from, back, seed: n, k, side, line: mark }) {
  const len = PIT[kind], home = (at, since) => ({ ...between(at, back, ease((ms - since) / (len - since))), up: 0, act: 'walk', dir: face(back.x - at.x) });
  if (kind === 'wall') {
    const line = { x: MID_PIT.x + side * (130 + n % 85), y: 166 + (n >>> 4) % 134 }, clash = { x: MID_PIT.x + side * (5 + n % 17), y: line.y + (MID_PIT.y - line.y) * 0.25 }, fly = n % 5 === 0, land = { x: clash.x + side * (fly ? 34 + n % 20 : 8 + n % 26), y: clash.y }, spot = { x: MID_PIT.x + side * (n % 92), y: MID_PIT.y + (n >>> 3) % 84 - 42 };
    const storm = ms => { const t = ms - WALL.land, c = between(land, spot, ease(t / 800)), w = Math.min(1, t / 400), a = ms / (150 + n % 70) + n % 7; return { x: c.x + Math.sin(a) * 12 * w, y: c.y + Math.cos(ms / (190 + n % 80) + n % 5) * 5 * w, up: 0, act: 'mosh', dir: face(Math.cos(a)) }; };
    if (ms < WALL.split) return { ...between(from, line, ease(ms / WALL.split)), up: 0, act: 'walk', dir: face(line.x - from.x) };
    if (ms < WALL.wait) { const t = (ms + n % 90) % 350 / 350; return { ...line, up: 9 * 4 * t * (1 - t), act: n % 3 ? 'cheer' : 'idle', dir: face(-side) }; }
    if (ms < WALL.clash) { const t = (ms - WALL.wait) / (WALL.clash - WALL.wait); return { ...between(line, clash, t * t), up: 0, act: 'slam', dir: face(-side) }; }
    if (ms < WALL.land) { const t = (ms - WALL.clash) / (WALL.land - WALL.clash); return { ...between(clash, land, 1 - (1 - t) ** 2), up: (fly ? 38 : 11 + n % 8) * 4 * t * (1 - t), act: 'held', dir: face(-side), flat: fly && t > 0.12 && t < 0.9 }; }
    return ms < WALL.leave ? storm(ms) : home(storm(WALL.leave), WALL.leave);
  }
  if (kind === 'disco') {                                            // 줄을 맞춰 걸어가서 같이 춘다
    if (ms < DISCO.walk) return { ...between(from, mark, ease(ms / DISCO.walk)), up: 0, act: 'walk', dir: face(mark.x - from.x) };
    if (ms >= DISCO.leave) return home(mark, DISCO.leave); const d = discoStep(ms, mark.x); return { x: mark.x + d.dx, y: mark.y, up: d.up, act: 'dance', pose: d.pose, dir: d.dir };
  }
  const inner = n % 6 === 0, ring = ms => {                          // 바깥은 원을 그리며 뛰고, 안에서는 모싱을 한다
    if (inner) { const a = ms / (210 + n % 60) + n % 7; return { x: MID_PIT.x + Math.sin(a) * 48, y: MID_PIT.y + Math.cos(ms / (260 + n % 70) + n % 5) * 20, up: 0, act: 'mosh', dir: face(Math.cos(a)) }; }
    const t = Math.max(0, ms - RING.in), a = (k + (t < 900 ? t * t / 1800 : t - 450) / RING.turn) * Math.PI * 2; return { x: MID_PIT.x + Math.cos(a) * (128 + n % 4 * 20), y: MID_PIT.y + Math.sin(a) * (42 + n % 4 * 8), up: Math.abs(Math.sin(ms / 95 + n)) * 3, act: n % 4 === 1 ? 'slam' : 'walk', dir: face(-Math.sin(a)) };
  };
  if (ms < RING.in) { const to = ring(RING.in), at = between(from, to, ease(ms / RING.in)); return { ...at, up: to.up * ms / RING.in, act: 'walk', dir: face(to.x - from.x) }; }
  return ms < RING.leave ? ring(ms) : home(ring(RING.leave), RING.leave);
}
/* 다 같이 할 때 가운데에 크게 띄우는 말 */
export function pitCall(kind, ms) { if (kind !== 'wall') return ms < 1700 ? (kind === 'pit' ? '모쉬핏' : '다 같이 춤') : ''; return ms < WALL.split ? '월 오브 데스' : ms < WALL.wait ? String(3 - Math.floor((ms - WALL.split) / ((WALL.wait - WALL.split) / 3))) : ms < WALL.clash + 260 ? '돌격' : ''; }

/* 모두에게 한 번 보이는 무대 효과: '종류,시각,번호' */
export const FX = { fire: 1700, smoke: 5200, paper: 4600, ...PIT };
export const formatFx = (kind, now, n) => `${kind},${Math.round(now)},${n}`;
export function parseFx(text) { const m = /^([a-z]{1,8}),(\d{10,15}),(\d{1,6})$/.exec(typeof text === 'string' ? text : ''); return m && FX[m[1]] ? { kind: m[1], ts: Number(m[2]) } : null; }
export const stillHeld = (seen, now) => now - seen < HELD_MS;

export function hash(text) { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
/* 리듬 게임의 순위가 들어가는 자리(play/best 밑의 이름). 4칸은 곡의 id 그대로이고, 5칸 펌프는 앞에 pump_를 붙여 따로 모은다. 기본 곡의 id에는 밑줄이 없고 만든 곡은 a_로 시작해서 겹치지 않는다.
   규칙이 24글자까지만 받으므로, 긴 id는 앞부분만 쓰고 온전한 id에서 뽑은 글자를 붙인다 */
export const bestKey = (id, five = false) => (!five ? id : id.length <= 19 ? 'pump_' + id : `pumpx_${id.slice(0, 10)}_${hash(id).toString(36)}`);
/* 처음 나온 사람이 설 곳. 이미 있는 사람들과 가장 떨어진 자리를 고른다 */
export function freeSpot(seed, others = [], where = 'stage') {
  let best = null, h = hash(seed) || 1; const room = roomOf(where);
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return h / 4294967296; };
  for (let i = 0; i < 24; i++) {
    const p = spot(room.x + 40 + next() * (room.w - 80), FLAT[where] ? 150 + next() * (FLAT[where].bottom - 158) : i % 3 ? FLOOR.floor + next() * (FLOOR.bottom - FLOOR.floor - 6) : FLOOR.top + next() * (FLOOR.lip - FLOOR.top), where);
    const near = Math.min(90, ...others.map(o => Math.hypot(o.x - p.x, (o.y - p.y) * 1.6)));
    if (!best || near > best.near + 1) best = { ...p, near };
  }
  return { x: Math.round(best.x), y: Math.round(best.y) };
}

/* 한 번도 움직이지 않은 부원이 서 있는 자리. 파트마다 몇 사람은 무대에 밴드로 서고, 나머지는 객석에 엇갈려 선다. 전광판을 가리지 않게 뒷줄부터 채운다.
   저장하지 않지만 명부가 같으면 누구의 화면에서나 같다. list=[{id, part}] → 사람마다 {x, y, dir} */
const BAND = [['drum', 200, 84], ['mic', 200, 130], ['bass', 122, 126], ['guitar', 278, 126], ['keys', 96, 84], ['guitar', 304, 84], ['mic', 44, 128], ['mic', 356, 128], ['bass', 410, 86], ['guitar', -10, 86]];
const ROWS = [236, 279, 194, 257, 215, 300, 179, 246], ROW = 12;   // 넷째 줄부터는 사람이 많을 때만 쓴다
export function homes(list) {
  const rest = list.map(o => ({ ...o, h: hash(o.id) })).sort((a, b) => a.h - b.h || (a.id < b.id ? -1 : 1)), out = new Map(), stand = (o, x, y) => out.set(o.id, { ...spot(x, y), dir: x < MID ? 'r' : 'l' });
  for (const [part, x, y] of BAND) { const i = rest.findIndex(o => o.part === part); if (i >= 0) stand(rest.splice(i, 1)[0], x, y); }
  /* 한 줄에 열두 자리. 사람이 모자라면 빈자리를 고르게 둔다. 한 줄 걸러 반 칸씩 밀어서 얼굴이 가리지 않게 한다 */
  const rows = Math.max(1, Math.min(ROWS.length, Math.ceil(rest.length / ROW))), per = Math.ceil(rest.length / rows); let at = 0;
  for (let r = 0; r < rows; r++) { const n = Math.min(per, rest.length - at), gap = Math.min(46, 520 / Math.max(ROW, n)); for (let i = 0; i < n; i++, at++) { const o = rest[at]; stand(o, MID + (i - (n - 1) / 2) * gap + (r % 2 ? 11 : -11) + (o.h >>> 8) % 5 - 2, ROWS[r] + (o.h >>> 12) % 5 - 2); } }
  return out;
}

/* 옆방으로 걸어 나가기. 방의 양옆 끝에서 바깥으로, 동방의 문 앞에서 위로 이만큼 더 걸으면 건너간다. 게스트에게는 무대의 양옆이 모두 동방이다. 게시판과 소개는 부원만 본다 */
export const CROSS_MS = 260, edgesOf = where => { const r = roomOf(where); return [r.x + FLOOR.side, r.x + r.w - FLOOR.side]; }, EDGE = edgesOf('stage');
const LINE = PLACES.map(([k]) => k);
export const sidesOf = (where, guest) => (where === 'club' ? ['', ''] : guest ? ['club', 'club'] : [-1, 1].map(n => LINE[LINE.indexOf(where) + n] || ''));
/* 건너갈 방. 없으면 빈 글 */
export function crossing(c, vx, vy, guest) {
  if (c.where === 'club') return vy < 0 && c.y <= CLUB.top + 1 && Math.abs(c.x - CLUB.door.x) <= 16 ? 'stage' : '';
  const [a, b] = edgesOf(c.where), [l, r] = sidesOf(c.where, guest); return vx < 0 && c.x <= a ? l : vx > 0 && c.x >= b ? r : '';
}
/* 그 방에서 온 사람이 들어서는 자리. 동방은 문 앞, 나머지는 온 방에 붙은 쪽 끝이다. 무대에는 객석으로 들어온다 */
export function entry(to, from, y = 0) {
  if (to === 'club') return CLUB.door; const [a, b] = edgesOf(to), x = LINE.indexOf(from) < LINE.indexOf(to) ? a : b; return spot(x, to !== 'stage' ? y || 178 : y && from !== 'club' ? Math.max(y, FLOOR.floor + 8) : 226, to);
}

/* 소개 방의 벽. 기수마다 모아 석 줄로 걸고, 요즘 기수가 들어오는 쪽(오른쪽)에 온다. list=[{id, gen}]의 차례가 기수 안의 차례다.
   → w: 방의 너비, x: 사람마다 액자의 가운데, row: 몇째 줄, order: 넘겨 보는 차례, labels: 기수를 적을 자리 */
export const HANG = { cell: 44, gap: 16, rows: 3, side: 30, min: 460, max: 1110 };
/* 냉동 창고의 선반. 사람이 훨씬 많아서 좁히지 않고 왼쪽으로 길어진다. 들어오는 오른쪽 끝은 그대로다. step은 벽의 무늬가 되풀이되는 폭 */
export const SHELF = { cell: 40, gap: 18, rows: 3, side: 40, min: 580, max: 9000, step: 120, right: 490 };
export function hangUp(list, H = HANG) {
  const by = new Map(); for (const o of list) { const g = Number(o.gen) || 0; by.set(g, [...(by.get(g) || []), o.id]); }
  let groups = [...by].sort((a, b) => a[0] - b[0]), cell = H.cell; const cols = l => Math.ceil(l.length / H.rows), wide = () => groups.reduce((n, [, l]) => n + cols(l) * cell, (groups.length - 1) * H.gap), room = H.max - H.side * 2;
  if (groups.length > 1 && wide() > room) groups = [[0, groups.flatMap(([, l]) => l)]]; if (wide() > room) cell = Math.floor(room / cols(groups[0][1]));   // 너무 많으면 기수를 나누지 않고 이어 걸고, 그래도 넘치면 좁힌다
  const all = Math.max(0, wide()), need = clamp(all + H.side * 2, H.min, H.max), w = H.step ? H.min + Math.ceil((need - H.min) / H.step) * H.step : Math.round(need / 2) * 2, at = new Map(), labels = []; let left = H.right ? H.right - H.side - all : MID - all / 2;
  for (const [gen, l] of groups) { const n = cols(l); l.forEach((id, i) => at.set(id, { x: Math.round(left + (i % n + 0.5) * cell), row: Math.floor(i / n) })); if (gen) labels.push({ gen, x: Math.round(left + n * cell / 2), left: Math.round(left), w: n * cell, ids: l }); left += n * cell + H.gap; }
  return { w, at, order: groups.flatMap(([, l]) => l), labels, cell };
}
export const widen = (w, where = 'intro') => { ROOMS[where] = { ...ROOMS[where], x: where === 'ice' ? SHELF.right - w : MID - w / 2, w }; };

/* 냉동 창고는 화면 열 장이 넘게 길다. 먼 데로 가는 사람은 다 걷지 않고 가려는 곳의 near칸 앞에서부터 걷는다. 다른 방에서는 그대로 걷는다 */
export const hurry = (from, to, where, far = 800, near = 400) => (where === 'ice' && Math.abs(from.x - to.x) > far ? { ...from, x: to.x + Math.sign(from.x - to.x) * near } : from);

/* 냉동 창고에 있는 사람: 동아리 명단에는 있고 지금 명부에는 없는 사람. here=[{id, gen, name}]은 지금 명부다. 명부에 들어오면 나오고(mid가 있거나 기수와 이름이 같다), 빠지면 다시 들어간다.
   이름이 같은 다른 기수가 있어서 이름만으로는 맞추지 않는다. 이름을 모르는 자리는 name이 빈 글이다 */
const plain = t => String(t ?? '').normalize('NFC').replace(/\s+/g, '');
export function frozenOf(ice, here = []) {
  const ids = new Set(here.map(o => o.id)), who = new Set(here.map(o => `${Number(o.gen) || 0} ${plain(o.name)}`)), many = {};
  for (const v of Object.values(ice || {})) if (plain(v?.name)) many[plain(v.name)] = (many[plain(v.name)] || 0) + 1;   // 명부에 기수를 적지 않은 사람은, 명단에 그 이름이 하나뿐일 때만 같은 사람으로 본다
  return Object.entries(ice || {}).filter(([, v]) => v && typeof v === 'object' && Number(v.gen) > 0).map(([id, v]) => ({ id, gen: Number(v.gen), part: typeof v.part === 'string' ? v.part : '', name: typeof v.name === 'string' ? v.name.trim() : '', text: v.text, mid: v.mid }))
    .filter(o => !ids.has(o.mid) && !(plain(o.name) && (who.has(`${o.gen} ${plain(o.name)}`) || many[plain(o.name)] === 1 && who.has(`0 ${plain(o.name)}`)))).sort((a, b) => a.gen - b.gen || (a.id < b.id ? -1 : 1));
}
/* 명단에 적힌 세션. 둘이면 앞의 것이 악기이고, 모르는 글자는 적힌 그대로 보여 준다 */
const COLD_PART = { V: ['mic', '보컬'], G: ['guitar', '기타'], B: ['bass', '베이스'], D: ['drum', '드럼'], K: ['keys', '키보드'] };
export const coldPart = part => COLD_PART[String(part || '')[0]]?.[0] || '', coldName = part => String(part || '').split('/').filter(Boolean).map(k => COLD_PART[k]?.[1] || k).join(', ');

/* 말풍선 */
export function cleanSay(text) {
  const t = String(text ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (t.length <= SAY_MAX) return t;
  return t.slice(0, SAY_MAX).replace(/[\ud800-\udbff]$/, '').trim();   // 이모지를 반으로 자르지 않는다
}
export function liveSay(say, now) {
  const text = cleanSay(say?.text), ts = Number(say?.ts);
  return text && Number.isFinite(ts) && now - ts < SAY_MS && ts - now < 600e3 ? { text, ts } : null;
}

/* 화면에 맞는 배율: 도트 하나가 화면의 몇 칸인가. 넓으면 다 보이게, 폰에서는 도트가 너무 작아지지 않게 하고 옆으로 넘겨 본다 */
export function zoomFor(w, h, dpr = 1, where = 'club') {
  const r = roomOf(where), all = Math.min(w / r.w, h / r.h); if (where === 'club') return Math.max(1, Math.floor(Math.max(all, Math.min(h / r.h, 2)) * dpr + 0.001));
  return Math.max(where === 'intro' ? Math.round(dpr) : 1, Math.floor(Math.max(all, Math.min(h / (FLAT[where] ? r.h : 240), 5 / 3)) * dpr + 0.4));   // 넓은 무대는 조금 잘리더라도 한 단계 크게 보여 주고 카메라가 따라간다
}
/* 카메라의 왼쪽 위. 보이는 폭이 방보다 넓으면 가운데에 둔다 */
export const cameraRange = (seen, size, from = 0) => (seen >= size ? [from + (size - seen) / 2, from + (size - seen) / 2] : [from, from + size - seen]);
export const keepIn = (v, [a, b]) => clamp(v, a, b);
/* 치는 칸이 아래를 덮을 때의 위아래 범위. all은 화면의 높이, seen은 칸에 덮이지 않은 높이다. 덮인 데가 빈 바닥이면 방은 움직이지 않고, 방이 가려지는 만큼만 올라간다 */
export const riseRange = (all, seen) => { const low = Math.max((ROOMS.club.h - all) / 2, CLUB.bottom + 6 - seen); return [Math.min(0, low), low]; };
