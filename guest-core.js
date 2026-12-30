// 게스트. 링크 없이 들어온 사람은 놀이터에서만 논다. 남의 캐릭터와 물건, 글과 곡은 손대지 못한다.
// 데이터가 있는 b/<열쇠>/는 읽지 못하고, 부원의 화면이 여기를 거쳐 open/에 적어 둔 것만 본다. 화면도 데이터베이스도 모르게 해서 따로 시험한다.
// 내보낼 것을 하나씩 골라 적는다. 여기 없는 것은 나가지 않는다: 이름, 일정과 곡의 제목, 만든 것의 이름과 만든 사람, 기록. 말풍선은 말하는 칸에 게스트도 본다고 적어 두고 내보낸다.
// 데이터에 새 칸이 생겨도 저절로 나가지 않게, 통째로 베끼고 지우는 식으로 바꾸지 않는다.

const each = o => Object.keys(o && typeof o === 'object' ? o : {}).sort(), num = v => (Number.isFinite(Number(v)) ? Number(v) : 0), HOUR = 3600e3;
const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

/* ---- 내보내는 것 ---- */
/* 누가 있나: 부원의 번호와 파트 한 글자. 파트를 모르면 x */
export const openWho = members => Object.fromEntries(each(members).map(mid => [mid, /^[dgbkv]$/.test(members[mid]?.part) ? members[mid].part : 'x']));
/* 앞으로 하루 동안 동방에 누가 있나. slots=[{s, e, act, people:[{mid, part}]}] → '[[시작, 끝, 하는 일, [[번호, 파트], …]], …]'. 명부에 없는 사람은 번호를 비운다 */
export function openClub(slots, now) {
  const from = Math.floor(now / HOUR) * HOUR, l = slots.filter(x => x.e > from && x.s < from + 25 * HOUR && x.e > x.s).map(x => [x.s, x.e, x.act === 'sit' ? 'sit' : 'play', x.people.map(p => [p.mid || '', p.part || ''])]).filter(x => x[3].length);
  return JSON.stringify(l.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)).slice(0, 60));
}
/* 놀이터에서 내보내는 것: 캐릭터의 모습과 자리, 만든 소품·악기·곡의 그림, 놓인 자리, 지금 트는 곡과 효과, 손으로 친 음, 몇 번째 바퀴벌레가 잡혔나, 말풍선, 고른 악기 소리 */
export const OPEN_PLAY = ['looks', 'at', 'art', 'put', 'show', 'hit', 'bug', 'say'];
const SAY_MS = 24 * HOUR, PASS = { say: v => (text(v?.text, 60) && Number.isFinite(v.ts) ? { text: v.text, ts: v.ts } : null), hit: v => (text(v, 12) ? v : null), bug: v => { const w = Number.isInteger(v) ? v : v?.w; return Number.isInteger(w) ? w : null; }, looks: v => (text(v, 4000) ? v : null), at: v => (text(v, 40) ? v : null), put: v => (text(v, 40) ? v : null), show: v => (text(v, 40) ? v : null),
  art: v => (v && /^(prop|inst|song)$/.test(v.kind) && text(v.px, 4000) ? { kind: v.kind, px: v.px, ...(/^(strum|hand|stand)$/.test(v.hold) ? { hold: v.hold } : {}) } : null) };
/* 고른 악기 소리는 play-sound.js의 formatTone이 적은 꼴일 때만 나간다 */
OPEN_PLAY.push('tone'); PASS.tone = v => (text(v, 80) && /^((drum|bass|guitar|keys|mic)=[a-z0-9]{2,8};)+$/.test(v) ? v : null);
/* 저장한 한 줄('at/m1' → 값)이 밖에서 어떻게 보이나. 내보내지 않는 것이면 undefined */
export function openLine(path, value) { const [part, id, more] = path.split('/'); return !PASS[part] || !id || more !== undefined || part === 'show' && !/^(song|fx)$/.test(id) || part === 'bug' && id !== 'now' ? undefined : value === null ? null : PASS[part](value); }
/* 밖에 나가 있는 말풍선 가운데 거둘 것: 하루가 지났거나(시계가 앞선 기기에서 적은 앞날의 것도. 화면에 나오지 않는 것은 play-core.js의 liveSay와 같다), 말한 사람이 명부에 없거나, 지웠거나 새로 말한 것. said가 없으면 앞의 둘만 본다.
   새로 내보내는 것은 말한 사람의 화면만 한다. 게스트도 본다고 적힌 칸에서 한 말만 나가게, 안쪽에 있던 말을 여기서 옮기지 않는다. 방금 한 말은 그 화면이 적는 중이므로 건드리지 않는다 */
export function staleSay(there, members, now, said = null) {
  const old = id => { const a = there[id], b = said?.[id]; return !members?.[id] || !(now - num(a?.ts) < SAY_MS && num(a.ts) - now < 600e3) || !!said && (!b || (a.text !== b.text || a.ts !== b.ts) && !(Math.abs(now - num(b.ts)) < 60e3)); };
  return Object.fromEntries(each(there).filter(old).map(id => ['say/' + id, null]));
}
/* 밖에 적혀 있는 것(there)을 지금의 놀이터(play)와 맞추는 데 필요한 줄만. 지울 것은 null */
export function diffPlay(play, members, there, now = Date.now()) {
  const up = {}, key = v => (v && typeof v === 'object' ? JSON.stringify([v.kind, v.px, v.hold ?? null, each(v).length]) : v ?? null), stays = (part, id) => (!/^(looks|at|hit|tone)$/.test(part) || !!members[id]) && (part !== 'put' || !!play.art?.[id]);
  for (const part of OPEN_PLAY) if (part !== 'say') for (const id of new Set([...each(play[part]), ...each(there?.[part])])) { const path = `${part}/${id}`, line = openLine(path, stays(part, id) ? play[part]?.[id] ?? null : null); if (line !== undefined && key(line) !== key(there?.[part]?.[id])) up[path] = line; }
  return { ...up, ...staleSay(there?.say, members, now, play.say || {}) };
}
/* 놀이터에서 저장한 것을 밖에도 적는다. 걷는 동안에는 자리가 1초에 몇 번씩 바뀌므로 마지막 것만 모아 하나씩 보낸다. 게스트가 없으면 천천히 적는다. 말은 하거나 지우고 나서 바로 창을 닫을 수 있으니, 쉬고 있었더라도 그만 쉬고 곧바로 적는다.
   밖에 못 적어도 부원에게는 아무 일도 없다. 같은 순간에 다른 부원이 적으면 규칙이 돌려보내므로 조금 있다가 다시 적는다 */
export function createMirror({ post, live = () => false, wait = ms => new Promise(ok => setTimeout(ok, ms)), random = Math.random }) {
  let next = {}, busy = false, rush = false, wake = () => {};
  const rest = ms => (rush ? null : Promise.race([wait(ms), new Promise(ok => { wake = ok; })]));
  async function run() {
    busy = true; await rest(live() ? 60 : 1500);
    for (let fails = 0; Object.keys(next).length;) {
      const up = next; next = {}; rush = false;
      try { await post(up); fails = 0; await rest(live() ? 120 : 1500); } catch (e) { if (++fails > 4) { console.warn('open copy skipped', e?.code || e); next = {}; break; } next = { ...up, ...next }; await wait(80 * fails + random() * 160); }
    }
    busy = rush = false;
  }
  return { put(up) { let any = false; for (const [path, value] of Object.entries(up)) { const v = openLine(path, value); if (v !== undefined) { next[path] = v; any = true; if (path.startsWith('say/')) rush = true; } } if (rush) wake(); if (any && !busy) run(); return any; }, get left() { return Object.keys(next).length; } };
}

/* ---- 게스트가 보는 것 ---- */
/* 지금 동방에 있는 사람들. index.html의 playClub과 같은 모양이고 이름과 제목은 비어 있다 */
export function clubAt(raw, now, partName) {
  const out = { list: [], ended: {}, board: [], song: '', label: '', next: '' }, seen = new Set(); let l; try { l = JSON.parse(raw || '[]'); } catch { return out; }
  if (Array.isArray(l)) l.forEach((x, i) => {
    if (!Array.isArray(x) || !Array.isArray(x[3])) return; const [s, e, act, people] = x;
    people.forEach((p, j) => { if (!Array.isArray(p)) return; const mid = typeof p[0] === 'string' ? p[0] : '', id = mid || `n:${i}.${j}`; if (e <= now) { if (now - e < 18e5 && mid) out.ended[mid] = e; } else if (s <= now && !seen.has(id)) { seen.add(id); out.list.push({ id, name: '', part: partName(p[1]) || '', act: act === 'sit' ? 'sit' : 'play', s }); } });
  });
  return out;
}

/* ---- 게스트의 자리 ----
   guest/g0~g19 = {u: 이 창의 표, at: 놀이터의 자리(없으면 나갔다), hit: 손으로 친 마지막 음, t: 마지막으로 보낸 때}. 쓰는 중인 자리는 표가 같아야 고친다(database.rules.json).
   표도 누구나 읽을 수 있어서, 마음먹으면 남의 게스트를 옮기는 장난까지는 된다. 부원의 것에는 닿지 않으므로 거기까지만 막는다.
   guest/fx = {v: 게스트가 누른 효과, t}, guest/bug = {w: 게스트가 잡은 바퀴벌레가 몇 번째 것인지, t}. 효과는 앞의 것이 끝나기 전에는 규칙이 받지 않는다
   무료 요금제에서는 한꺼번에 이어질 수 있는 화면이 백 개쯤이라 스무 자리만 둔다. 구경하는 사람이 많아도 부원이 못 들어오는 일이 없게 한다 */
export const SEATS = 20, GONE_MS = 180e3, BEAT_MS = 55e3, FREE_MS = 90e3, GAP_MS = 80, REST_MS = 60e3, AGAIN_MS = 30e3;
export const token = (random = Math.random) => Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(random() * 36)]).join('');
/* 비었거나, 나갔거나, 소식이 끊긴 지 오래된 자리를 하나 고른다. 여럿이 한꺼번에 들어와도 덜 부딪히게 아무 데서나 찾기 시작한다 */
export function freeSeat(all, now, skip = new Set(), random = Math.random) {
  const start = Math.floor(random() * SEATS), free = Array.from({ length: SEATS }, (_, i) => `g${(start + i) % SEATS}`).filter(id => !skip.has(id) && !(typeof all?.[id]?.at === 'string' && num(all[id].t) > now - FREE_MS - 5e3));
  return free.find(id => !all?.[id]) || free[0] || '';
}
/* 처음 서는 데는 자리의 번호로 정한다. 부원들의 맨 앞줄보다 앞에, 가운데부터 양옆으로 하나씩 떨어져 서서 서로 겹치지 않는다 */
export const startAt = (slot, minute) => { const n = Number(slot.slice(1)), side = n % 2 ? 1 : -1; return `${200 + side * (12 + Math.floor(n / 2) * 24)},${n % 4 < 2 ? 298 : 303},${side < 0 ? 'r' : 'l'},idle,0,s${minute}`; };
/* 게스트가 손으로 친 음. 부원의 play/hit과 같은 모양이다 */
export const raps = all => Object.fromEntries(each(all).filter(id => /^g1?\d$/.test(id) && typeof all[id]?.at === 'string' && text(all[id].hit, 12)).map(id => ['guest:' + id, all[id].hit]));
/* 게스트가 방금 벌인 효과와 잡은 바퀴벌레. 효과는 지우지 않고 남아 있으므로, 서버가 적은 때를 보고 지난 것은 버린다 */
export const cueOf = (all, now) => (text(all?.fx?.v, 40) && now - num(all.fx.t) < 6e3 ? all.fx.v : ''), crushOf = all => (Number.isInteger(all?.bug?.w) ? { w: all.bug.w, t: num(all.bug.t) } : null);
export const visitors = (all, now) => Object.fromEntries(each(all).filter(id => /^g1?\d$/.test(id) && typeof all[id]?.at === 'string' && num(all[id].t) > now - GONE_MS).map(id => [id, all[id].at]));

/* 게스트의 화면 하나. read(경로)는 이어 두지 않고 한 번 받아 오는 것, link()는 데이터베이스에 이어 {on, set, last, stamp, sleep, wake}를 주는 것, show(보일 것)는 무대에, ring(친 음들, 어디서)은 소리로 넘기는 것이다.
   자리가 없으면 이어 두지 않고 멈춘 무대를 보여 주다가, 자리가 나면 들어간다 */
export function createGuest({ read, link, show, ring = () => {}, hidden = () => false, now = Date.now, later = (f, ms) => setTimeout(f, ms), stop = clearTimeout, random = Math.random }) {
  const open = { who: {}, club: '', play: {} }, u = token(random); let all = {}, id = '', at = '', hit = '', want = null, starting = false, cut = false, db = null, offset = 0, busy = false, taking = false, sentAt = -1e9, fails = 0, note = 'wait', resting = 0, asleep = false, again = 0;
  const time = () => now() + offset, pause = ms => new Promise(ok => later(ok, ms));
  const feed = () => show({ who: open.who || {}, club: open.club || '', ...Object.fromEntries(OPEN_PLAY.map(k => [k, open.play?.[k] || {}])), me: id && 'guest:' + id, note: id ? '' : note, cue: cueOf(all, time()), crush: crushOf(all), visitors: { ...visitors(all, time()), ...(id ? { [id]: at } : {}) } });
  const value = () => ({ u, at, ...(hit && { hit }), t: db.stamp }), mark = slot => db.last('guest/' + slot, { u, t: db.stamp }), full = () => { note = 'full'; if (db && !asleep) { asleep = true; db.sleep(); } feed(); retry(); }, retry = () => { stop(again); again = later(start, AGAIN_MS); };
  async function start() { if (starting) return; starting = true; try { await enter(); } finally { starting = false; } }
  async function enter() {
    stop(again); if (hidden()) { retry(); return; }
    try { const [o, g] = await Promise.all([read('open'), read('guest')]); Object.assign(open, { who: o?.who, club: o?.club, play: o?.play }); all = g || {}; } catch (e) { console.warn('open read failed', e); note = 'offline'; feed(); retry(); return; }
    if (!freeSeat(all, time())) { full(); return; } feed();
    try { if (db) { if (asleep) { asleep = false; db.wake(); } } else await join(); } catch (e) { console.warn('guest link failed', e); note = 'offline'; feed(); retry(); return; }
    await take();
  }
  async function join() {
    db = await link(); db.on('.info/serverTimeOffset', v => { offset = num(v); }); for (const k of ['who', 'club']) db.on('open/' + k, v => { open[k] = v; feed(); }); for (const k of OPEN_PLAY) db.on('open/play/' + k, v => { open.play = { ...open.play, [k]: v }; if (k === 'hit') ring(v || {}, 'open'); else feed(); });   // 친 음은 칠 때마다 온다. 무대 전체를 다시 살피지 않는다
    db.on('.info/connected', v => { if (v !== true) { cut = true; return; } if (cut && id) { mark(id); move(at); } cut = false; });   // 잠깐 끊긴 사이에 서버가 나간 것으로 적어 두었다. 이어지면 바로 다시 선다
    await new Promise((ok, no) => { db.on('guest', v => { all = v || {}; ring(raps(all), 'guest'); if (id && all[id] && all[id].u !== u && !taking) { id = ''; take(); } feed(); ok(); }, no); later(() => no(new Error('slow')), 15e3); });
  }
  async function take() {
    if (taking || id) return; taking = true; const skip = new Set(), fresh = !at;
    for (let n = 0; n < 4 && !id; n++) { const slot = freeSeat(all, time(), skip, random); if (!slot) break; if (fresh) at = startAt(slot, Math.floor(time() / 60e3)); try { await db.set('guest/' + slot, value()); id = slot; sentAt = now(); fails = 0; } catch { skip.add(slot); } }
    taking = false; if (!id) { full(); return; } const mine = id; later(() => { if (id === mine) mark(mine); }, 300); note = '';   // 앉자마자 다시 적으면 규칙이 돌려보낸다
    feed(); beat(); if (want !== null) pump();
  }
  let beating = 0; function beat() { stop(beating); beating = later(() => { if (id && !asleep && now() - sentAt >= BEAT_MS - 1e3) move(at); beat(); }, BEAT_MS); }
  function move(text) { want = text; pump(); }
  function rap(text) { hit = text; want ??= at; pump(); }
  /* 다 같이 하는 것. 앞의 것이 끝나지 않았으면 규칙이 돌려보내고, 그때는 아무 일도 없다 */
  const cue = async text => { if (!id || asleep) return false; try { await db.set('guest/fx', { v: text, t: db.stamp }); return true; } catch { return false; } };
  /* 바퀴벌레를 잡았다. 먼저 잡은 사람이 있으면 돌아온다 */
  const squash = w => (id && !asleep ? db.set('guest/bug', { w, t: db.stamp }) : Promise.reject(new Error('not in')));
  async function pump() {
    if (busy || !id || asleep) return; busy = true;
    while (want !== null && id && !asleep) {
      const gap = GAP_MS - (now() - sentAt); if (gap > 0) await pause(gap); if (want === null || !id || asleep) break; const text = want, slot = id; want = null; at = text;
      try { await db.set('guest/' + slot, value()); sentAt = now(); fails = 0; } catch { sentAt = now(); want ??= text; if (++fails > 3) { fails = 0; id = ''; busy = false; take(); return; } await pause(GAP_MS * fails); }
    }
    busy = false;
  }
  /* 다른 창을 보고 있으면 잠깐 뒤에 자리를 비운다. 돌아오면 다시 들어간다 */
  function seen() {
    stop(resting); if (hidden()) { resting = later(async () => { if (!id || !db) return; const slot = id; id = ''; try { await db.set('guest/' + slot, { u, t: db.stamp }); } catch { /* 끊기면 서버가 대신 적는다 */ } if (id || !hidden()) return; asleep = true; db.sleep(); }, REST_MS); return; }
    if (!id && !taking) start(); else feed();
  }
  return { start, move, rap, cue, squash, seen, feed, time, get id() { return id; }, get note() { return note; } };
}
