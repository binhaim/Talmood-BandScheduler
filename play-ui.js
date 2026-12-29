// 놀이터의 무대. 캐릭터와 소품은 캔버스에 도트로 그리고, 이름과 말풍선은 그 위에 글자로 얹는다.
// 저장은 하지 않는다. 바뀐 것은 cb로 알리고, 데이터베이스와 주고받는 일은 index.html이 한다.
import * as Art from './play-art.js?v=20261230';
import * as Core from './play-core.js?v=20261230';
import * as Sound from './play-sound.js?v=20261230';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
const STREAM_MS = 150, LEAP_MS = 260, LIFT = 9, FEET = Art.FRAME.oy + Art.ROWS, MID = Art.FRAME.ox + Art.COLS / 2;
export const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function toCanvas(art) {
  const cv = document.createElement('canvas'); cv.width = art.w; cv.height = art.h;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(art.w, art.h);
  for (let i = 0; i < art.data.length; i++) { const v = art.data[i]; if (v < 0) continue; img.data[i * 4] = v >> 16 & 255; img.data[i * 4 + 1] = v >> 8 & 255; img.data[i * 4 + 2] = v & 255; img.data[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0); return cv;
}
/* 우리가 만든 것(소품, 악기, 곡, 캐릭터)을 읽는다. 모르는 종류나 깨진 것은 건너뛴다 */
export function readShelf(raw = {}) {
  const out = new Map();
  for (const [id, v] of Object.entries(raw || {})) {
    if (!v || typeof v !== 'object' || !Art.ART_ID.test(id)) continue;
    const x = { id, kind: v.kind, name: String(v.name || '이름 없음').slice(0, 20), by: String(v.by || ''), px: v.px, ts: Number(v.ts) || 0 };
    if (v.kind === 'prop' || v.kind === 'inst') { x.art = Art.parseArt(v.px); if (!x.art) continue; if (v.kind === 'inst') x.art.hold = Art.HOLDS.some(([k]) => k === v.hold) ? v.hold : 'strum'; else x.art = Art.trim(x.art); }
    else if (v.kind === 'song') { x.song = Sound.parseSong(v.px); if (!x.song) continue; } else if (v.kind === 'look') { x.look = Art.parseLook(v.px); if (!x.look) continue; } else continue;
    out.set(id, x);
  }
  return out;
}
export const songById = (id, shelf) => { const own = shelf.get(id); if (own?.song) return own.song; const s = Sound.SONGS.find(x => x.id === id) || Sound.SONGS[0]; return s.ready ||= Sound.normalizeSong(s.score); };

/* ---------------- 틀 ---------------- */
const ACTS = [['play', '연주', 'Z'], ['cheer', '락 사인', 'X'], ['sit', '앉기', 'C'], ['dive', '다이빙', 'V'], ['mosh', '모싱', 'B'], ['slam', '슬램', 'N'], ['hop', '점프', 'Space']], EFFECTS = [['fire', '불꽃', '1'], ['smoke', '연막', '2'], ['paper', '꽃가루', '3'], ['wall', '월 오브 데스', '4'], ['pit', '모쉬핏', '5']];
const stageHTML = () => `<div class="tb"><h1 class="ttl">놀이터</h1><div class="seg pl-where" role="group" aria-label="볼 곳">${Core.PLACES.map(([k, t]) => `<button type="button" data-pl="${k}" aria-pressed="false">${t}<i></i></button>`).join('')}</div><span class="sp"></span><select id="plSong" aria-label="합주할 곡"></select><button type="button" class="btn ghost" data-pl="sound" id="plSound" aria-pressed="false">소리 켜기</button><button type="button" class="btn ghost" data-act="playgame"><span class="w">리듬 </span>게임</button><button type="button" class="btn ghost" data-act="playphoto">사진</button><button type="button" class="btn ghost" data-act="playshelf">만들기</button><button type="button" class="btn" data-act="playedit" id="plEdit" hidden>꾸미기</button></div>
  <div class="pl-stage" id="plStage"><canvas id="plCanvas" role="img" aria-label="놀이터 무대"></canvas><div class="pl-over" id="plOver"><p class="pl-now" id="plNow" hidden></p></div></div>
  <div class="pl-bar" id="plBar"></div>`;
const barHTML = (mine, touch, club) => {
  const key = k => (touch ? '' : `<kbd>${k}</kbd>`), row = (l, name) => `<div class="pl-acts" role="group" aria-label="${name}">${l.map(([k, t, h]) => `<button type="button" class="btn ghost" data-pl="${k}">${t}${key(h)}</button>`).join('')}</div>`;
  return mine ? `<div class="pl-say"><input type="text" id="plSay" maxlength="${Core.SAY_MAX}" placeholder="하고 싶은 말" aria-label="하고 싶은 말" autocomplete="off" enterkeyhint="send"><button type="button" class="btn" data-pl="say">말하기${key('Enter')}</button></div>${row(club ? ACTS.filter(([k]) => k !== 'dive') : ACTS, '동작')}${club ? '' : row(EFFECTS, '다 같이 하는 것')}<p class="pl-how">${touch ? '바닥을 누르면 걸어가고, 캐릭터와 소품은 끌어서 옮깁니다.' : '방향키로 걷습니다. 캐릭터와 소품은 마우스로 끌어 옮길 수 있습니다.'}</p>`
    : `<button type="button" class="btn" data-act="playmake">내 캐릭터 만들기</button><p class="pl-how">만들면 무대를 걸어 다니며 연주하고 말할 수 있습니다.</p>`;
};

/* ---------------- 무대 ---------------- */
export function createStage(cb) {
  const people = new Map(), items = new Map(), keys = new Set(), props = Art.drawProps().map(o => ({ ...o, cv: null })), band = Sound.createBand(), $ = id => root?.querySelector('#' + id);
  let me = '', root = null, stage, cv, ctx, over, W = 0, H = 0, dpr = 1, s = 1, raf = 0, timer = 0, last = 0, drag = null, seen = null, barMine = null, cam = { x: 0, y: 0, follow: true, set: false }, art = null, clock = '', off = [], mark = null;
  let shelf = new Map(), shelfRaw = null, song = songById('', shelf), songId = '', crew = '', full = false, fx = null, fxText, led = { text: '', strip: null, say: '' }, picked = '', pickEl = null, posing = false, pit = null, stay = 0, parts = 0, call = null, jolt = 0, loud = cb.pref('sound') === 'on';
  let view = 'stage', club = { list: [], board: [] }, minute = 0, met = '', beating = false;                 // 보고 있는 곳, 동방의 지금 일정

  const kinds = [], extras = Core.CROWD.map((home, i) => ({ i, home, extra: true, seed: Core.hash('extra' + i), x: home.x < 200 ? -30 : Core.WORLD.w + 30, y: home.y, dir: 'r', hopAt: -1e9, moving: false, get kind() { return kinds[i % Art.EXTRA_KINDS] ||= { look: Art.extraLook(i % Art.EXTRA_KINDS), frames: new Map() }; }, get look() { return this.kind.look; }, get frames() { return this.kind.frames; }, tall: 34 }));
  const here = o => o.x > -24 && o.x < Core.WORLD.w + 24;
  /* 지금 맞춰 움직일 음악. 월 오브 데스와 모쉬핏을 하는 동안에는 그때 나오는 음악의 박을 센다 */
  const tune = () => (pit ? Sound.SCENES[pit.kind] : song), beatAt = () => Math.max(0, Sound.clockNow() - (pit ? performance.timeOrigin + pit.at : 0)), stepNow = () => Sound.stepAt(tune(), beatAt());

  /* ---- 들어오는 것 ---- */
  const mine = () => { const c = people.get(me); return c?.guest ? undefined : c; }, ownOf = look => (look.inst === 'my' ? shelf.get(look.shape)?.art || null : null);
  const body = o => ({ x: 0, y: 0, dir: 'r', where: 'stage', sent: [], sentAt: 0, at: undefined, last: undefined, fresh: true, ...o }), person = (mid, o) => body({ mid, key: 'at/' + mid, act: 'idle', hop: 0, hopAt: -1e9, seen: 0, to: null, seed: Core.hash(mid), ...o });
  /* 지금 보는 곳에 있는 사람. 드나드는 중이면 문까지 걷는 동안은 아직 보인다 */
  const inView = c => (c.pass ? c.pass.where : c.where) === view, folk = () => [...people.values()].filter(inView), staying = where => [...people.values()].filter(c => c.where === where && !(c.guest && c.pass?.out));
  const wearing = c => c.wear || c.look, setLook = (c, look) => { const idle = Art.drawFrame(look, 'idle', 0), top = idle.data.findIndex(v => v >= 0); c.look = look; c.wear = null; c.frames = new Map(); c.tall = FEET - Math.floor(top / idle.w); };
  const gone = c => { c.tag?.remove(); c.bub?.remove(); people.delete(c.mid); if (drag?.o === c) drag = null; };
  function update({ looks = {}, at = {}, say = {}, art: made = {}, put = {}, show = {}, names = {}, me: who = '', next = '' }) {
    if (who !== me) { me = who; cam.follow = true; keys.clear(); }
    if (made !== shelfRaw) { shelfRaw = made; shelf = readShelf(made); for (const c of people.values()) if (c.look?.inst === 'my') c.frames = new Map(); }
    for (const [mid, text] of Object.entries(looks)) {
      if (!names[mid]) continue;                                     // 명부에서 지운 사람은 나오지 않는다
      let c = people.get(mid);
      if (c?.text !== text) {
        const look = Art.parseLook(text); if (!look) continue;
        if (!c) { c = person(mid); people.set(mid, c); } c.text = text; c.guest = false; setLook(c, look);
      }
      c.name = names[mid];
    }
    for (const [mid, c] of people) if (!c.guest && (!looks[mid] || !names[mid])) gone(c);
    for (const [id, text] of Object.entries(put || {})) {
      const x = shelf.get(id), p = Core.parsePut(text); if (x?.kind !== 'prop' || !p) continue;
      let o = items.get(id); if (!o) { o = body({ id, key: 'put/' + id, item: true }); items.set(id, o); }
      if (o.px !== x.px) { o.px = x.px; o.art = x.art; o.cv = toCanvas(x.art); } o.name = x.name; o.by = x.by;
      if (o.at !== text) { o.at = text; if (!echo(o, text) && !(drag?.o === o && drag.on)) Object.assign(o, p, { last: text }); } o.fresh = false;
    }
    for (const id of items.keys()) if (!put?.[id] || shelf.get(id)?.kind !== 'prop') { items.delete(id); if (picked === id) pick(''); if (drag?.o?.id === id) drag = null; }
    const now = Date.now();
    for (const c of people.values()) { if (c.at !== at[c.mid]) { c.at = at[c.mid]; arrive(c, at[c.mid]); } c.say = Core.liveSay(say[c.mid], now); }
    if (show.song !== songId) songId = show.song || ''; whereabouts(now);
    if (!mine()) met = ''; else if (met !== me) { met = me; turn(mine().where); }                     // 처음 열거나 캐릭터를 만들었을 때는 내 캐릭터가 있는 곳을 보여 준다
    if (show.fx !== fxText) { const f = Core.parseFx(show.fx), first = fxText === undefined; fxText = show.fx ?? null; if (f && view === 'stage' && (!first || Math.abs(now - f.ts) < 4000)) { if (Core.PIT[f.kind]) gather(f.kind); else { fx = { kind: f.kind, at: performance.now() }; if (band.on) band.peek(f.kind, 0); } } }
    led.say = next; refresh();
  }
  const refresh = () => { if (root) { labels(); bar(); songs(); wake(); } };

  /* ---- 무대와 동방 ---- */
  /* 누가 어디에 있나. 동방에는 지금 시간표에 잡힌 사람이 있다. 새 소식이 오거나 벽시계가 바뀔 때마다 다시 본다 */
  function whereabouts(now = Date.now()) {
    club = cb.club?.(now) || club; minute = Math.floor(now / 60e3); let wait = 0; const part = c => { const k = c?.look && !c.guest ? Art.soundOf(c.look, ownOf(c.look)) : ''; return Core.SEATS[k] ? k : ''; };
    const seats = Core.seatsFor(club.list.map(o => ({ ...o, part: o.part || part(people.get(o.id)) }))), acts = new Map(club.list.map(o => [o.id, o]));
    for (const o of club.list) { let c = people.get(o.id); const k = seats.get(o.id).part; if (!c) { c = person(o.id, { guest: true }); people.set(o.id, c); } if (!c.guest) continue; c.name = o.name; if (c.kind !== k) { c.kind = k; setLook(c, Art.plainLook(c.seed || 1, k)); } }   // 캐릭터가 없어도 와 있는 사람은 보인다
    for (const c of [...people.values()]) {
      const slot = acts.get(c.mid), at = seats.get(c.mid), a = Core.parseAt(c.last), w = Core.whereIs(a, slot, now, club.ended?.[c.mid]), now0 = c.fresh; c.fresh = false;
      if (w.seat) { const key = slot.s + at.part; if (c.seat !== key) { c.seat = key; c.part = at.part; travel(c, 'club', at, at.dir, slot.act || 'play', now0, wait); wait += 420; } }
      else if (c.guest) { c.seat = ''; if (inView(c) && !c.pass && root) travel(c, 'stage', c, 'r', 'idle', false, wait += 260); else if (!c.pass) gone(c); }
      else { c.seat = ''; if (now0 || w.where !== c.where) { const to = a?.where === w.where ? a : { ...Core.freeSpot(c.mid, [...people.values()].filter(o => o !== c && o.x && o.where === w.where), w.where), dir: 'r', act: 'idle' }; travel(c, w.where, to, to.dir, Core.POSES.includes(to.act) ? to.act : 'idle', now0, wait); if (a?.where === w.where) c.hop = a.hop; } }
      if (c.look) { const k = w.seat && at.part !== 'sit' ? at.part : '', other = k && Art.soundOf(c.look, ownOf(c.look)) !== k; if (!!c.wear !== !!other || other && c.wear.inst !== Art.GEAR[k][0]) { c.wear = other ? { ...c.look, inst: Art.GEAR[k][0], shape: Art.GEAR[k][1] } : null; c.frames = new Map(); } }   // 오늘 맡은 파트의 악기를 든다
    }
    tuneIn();
  }
  /* 다른 곳으로 옮긴다. 보고 있는 곳이면 문으로 걸어 나가거나 걸어 들어온다 */
  const gate = (where, p) => (where === 'club' ? Core.CLUB.door : { x: p.x < 200 ? -26 : Core.WORLD.w + 26, y: p.y });
  function travel(c, where, to, dir, act, instant, wait = 0) {
    const from = c.where, here = { x: c.x, y: c.y }, seen = root && !instant && inView(c); quit(c); Object.assign(c, { where, to: null, then: null, goal: '', pass: null, dive: null, slam: null, bump: null, leap: null, held: false });
    if (from === where && seen) { Object.assign(c, { to: { x: to.x, y: to.y }, end: dir, act: 'idle', goal: act, rush: false }); wake(); return; }
    const goal = { x: to.x, y: to.y }; if (root && !instant && from !== where && (seen || where === view)) { const [a, b] = seen ? [here, gate(from, here)] : [gate(where, goal), goal]; c.pass = { where: view, from: a, to: b, out: seen, at: performance.now() + wait, ms: Math.max(Math.abs(b.x - a.x) / Core.SPEED.x, Math.abs(b.y - a.y) / Core.SPEED.y) * 1000 + 1 }; wake(); }
    Object.assign(c, goal, { dir, act });
  }
  const passAt = (c, now) => { const { from, to, at, ms } = c.pass, t = Math.max(0, Math.min(1, (now - at) / ms)); return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }; };
  /* 보는 곳을 바꾼다 */
  function turn(where) {
    if (where === view) return; if (pit) { for (const [o, p] of pit.cast) if (o.extra) Object.assign(o, p.back); pit = null; band.cut(); }
    view = where; keys.clear(); drag = mark = fx = null; for (const c of [...people.values()]) if (c.pass) { if (c.guest && c.pass.out) gone(c); else c.pass = null; }
    pick(''); cam = { x: 0, y: 0, follow: true, set: false }; tuneIn(); refresh();
  }
  /* 내 캐릭터가 다른 곳에 있으면, 움직이는 순간 지금 보는 곳으로 들어온다 */
  function hero() {
    const c = mine(); if (!c) return c; if (c.pass) { const p = passAt(c, performance.now()), stay = c.pass.where === c.where; c.pass = null; if (stay) Object.assign(c, Core.spot(p.x, p.y, view), { act: 'idle' }); } if (c.where === view) return c;
    const p = view === 'club' ? Core.CLUB.door : Core.spot(c.seed % 2 ? 0 : Core.WORLD.w, 190); quit(c); Object.assign(c, { where: view, x: p.x, y: p.y, dir: p.x < 200 ? 'r' : 'l', act: 'idle', goal: '', seat: '', to: null, then: null, held: false, dive: null, slam: null, bump: null }); if (c.wear) { c.wear = null; c.frames = new Map(); } cam.follow = true; if (view === 'club') doorAt = performance.now(); push(c); labels(); return c;   // 알리기 전에 다른 소식이 오면 옛 자리로 되돌아가므로 바로 알린다
  }
  /* 동방에서 합주하는 동안에는 그 곡이 나온다. 만들기에서 같은 이름으로 만든 곡이 있으면 그것을, 없으면 이름마다 정해진 곡을 튼다 */
  function tuneIn() {
    const name = view === 'club' && club.song || '', key = name.trim().toLowerCase(), own = key && [...shelf.values()].find(x => x.song && x.name.trim().toLowerCase() === key), now = own ? own.song : key ? songById(Sound.SONGS[Core.hash(key) % Sound.SONGS.length].id, shelf) : songById(songId, shelf);
    if (now !== song) { song = now; band.setSong(song); }
  }
  /* 내가 방금 보낸 것이 돌아온 것이면 이미 그 뒤로 움직였으므로 따르지 않는다 */
  function echo(o, text) { const now = performance.now(); o.sent = o.sent.filter(x => now - x.t < 4000); if (o.sent.some(x => x.text === text)) return true; o.sent = []; return false; }
  function arrive(c, text) {
    const now = performance.now(), a = Core.parseAt(text); if (echo(c, text) || !a) return; c.last = text; if (c.fresh || a.where !== c.where) return;   // 다른 곳으로 간 것은 whereabouts가 옮긴다
    quit(c); if (c.pass) { Object.assign(c, passAt(c, now)); c.pass = null; } c.goal = ''; c.seat = '';
    if (drag?.o === c && drag.on || c.mid === me && keys.size) return;
    if (a.act === 'dive') { jump(c, a); return; }
    if (a.act === 'slam' || a.act === 'bump') { c.to = null; c.held = false; if (a.act === 'slam') c.dir = a.dir; c[a.act] = { from: { x: c.x, y: c.y }, to: { x: a.x, y: a.y }, at: now }; return; }
    if (a.hop !== c.hop) { c.hop = a.hop; c.hopAt = now; }
    c.held = a.act === 'held'; c.seen = now; if (Core.POSES.includes(a.act)) c.act = a.act; if (c.dive) return;
    c.rush = a.act === 'walk' || a.act === 'held'; c.end = a.dir; c.to = { x: a.x, y: a.y };
  }

  /* ---- 내보내는 것 ---- */
  function push(o, act = o.act, p = o.to || o) {
    const text = o.item ? Core.formatPut(o) : Core.formatAt({ x: p.x, y: p.y, dir: o.dir, act, hop: o.hop, where: o.where, when: Date.now() }); if (text === o.last || o.guest) return;
    o.last = text; o.sent.push({ text, t: performance.now() }); o.sentAt = performance.now(); cb.send(o.key, text);
  }
  const stream = (o, act, now) => { if (now - o.sentAt >= STREAM_MS) push(o, act, o); };
  function hop(c) { if (!c || c.dive || c.pass) return; quit(c); if (c.act === 'sit') c.act = 'idle'; c.hopAt = performance.now(); c.hop = (c.hop + 1) % 10; push(c); bar(); wake(); }
  function perform(act) {
    const was = mine()?.where, c = hero(); if (!c) return; quit(c); c.goal = ''; if (act === 'play' && c.act !== act && cb.pref('sound') !== 'off') { loud = true; band.start(); }   // 연주를 누른 것이 소리를 허락한 것이다. 한 번 껐으면 그대로 둔다
    if (was !== view) { goTo(standFor(c, act)); c.then = act; return; }                              // 막 들어왔으면 문 앞을 비켜서 자리를 잡은 다음에 한다
    c.act = c.act === act ? 'idle' : act; push(c); crowd(); bar(); wake();
  }
  /* 들어와서 설 자리. 동방에서 연주하면 내 악기 자리로 간다 */
  function standFor(c, act) { const others = folk().filter(o => o !== c), free = view === 'club' && act === 'play' && (Core.SEATS[Art.soundOf(c.look, ownOf(c.look))] || []).find(([x, y]) => !others.some(o => Math.abs(o.x - x) < 20 && Math.abs(o.y - y) < 12)); return free ? { x: free[0], y: free[1], dir: free[2] } : Core.freeSpot(c.mid, others, view); }
  function goTo(p) { const c = hero(); if (!c || c.dive) return; quit(c); c.to = Core.spot(p.x, p.y, view); c.rush = false; c.held = false; c.end = p.dir || null; c.then = null; c.goal = ''; if (c.act === 'sit') { c.act = 'idle'; bar(); } mark = { ...c.to, at: performance.now() }; cam.follow = true; if (Math.abs(c.to.x - c.x) > 1) c.dir = c.to.x < c.x ? 'l' : 'r'; push(c); wake(); }
  function jump(c, to) { const spot = Core.diveSpot(to.x), under = Core.catches(spot, [...folk(), ...extras.filter(here)].filter(o => o !== c && !o.dive)); c.to = null; c.held = false; c.act = 'idle'; c.dive = { from: { x: c.x, y: c.y }, to: spot, surf: under.length > 0, under, at: performance.now() }; wake(); }
  function dive() { if (view !== 'stage') return; const c = hero(); if (!c || c.dive) return; quit(c); if (!Core.onStage(c.y)) { goTo({ x: c.x, y: Core.FLOOR.lip }); c.then = 'dive'; return; } jump(c, { x: c.x }); push(c, 'dive', c.dive.to); bar(); }
  function effect(kind) { if (view !== 'stage') return; if (Core.PIT[kind] && cb.pref('sound') !== 'off') { loud = true; band.start(); bar(); } cb.send('show/fx', Core.formatFx(kind, Date.now(), Math.floor(Math.random() * 1e5))); }   // 다 같이 하는 것은 음악이 반이다

  /* 슬램: 몸을 던지고, 부딪힌 사람은 밀어낸다. 누가 부딪혔는지는 던진 쪽의 화면에서 정한다 */
  function slam() {
    const c = hero(), now = performance.now(); if (!c || c.dive || now - (c.slamAt || -1e9) < Core.SLAM.wait) return; quit(c); c.goal = ''; if (c.act === 'sit') c.act = 'idle'; c.to = null; c.slamAt = now; const to = Core.slamSpot(c);
    c.slam = { from: { x: c.x, y: c.y }, to, at: now, hit: new Set(), own: true }; push(c, 'slam', to); if (band.on) band.peek('dash', 0); bar(); wake();
  }
  function crash(c, now) {
    for (const o of Core.slamHits(c, [...folk(), ...(view === 'stage' ? extras.filter(here) : [])].filter(o => o !== c && !o.dive && !o.bump && !o.pass && !c.slam.hit.has(o) && !(drag?.o === o && drag.on)))) {
      c.slam.hit.add(o); quit(o); const to = Core.bumpSpot(o, c.dir, o.seed); o.to = null; o.bump = { from: { x: o.x, y: o.y }, to, at: now, own: !o.extra }; o.goal = ''; if (!o.extra) push(o, 'bump', to); if (band.on) band.peek('thud', 0); jolt = now;
    }
  }

  /* ---- 월 오브 데스와 모쉬핏 ---- */
  /* 무대 밑에서 연주하지 않는 사람은 모두 낀다. 모자라면 관객이 달려온다 */
  function gather(kind) {
    const now = performance.now(), l = folk().filter(c => !Core.onStage(c.y) && !c.pass && !c.dive && !c.slam && c.act !== 'play' && !(drag?.o === c && drag.on) && !(c.mid === me && keys.size)), more = extras.slice(0, Math.max(Core.crowdFor(parts), Math.min(extras.length, 26 - l.length)));
    for (const o of extras) if (here(o) && !more.includes(o)) more.push(o); const all = [...l, ...more].sort((a, b) => (a.x === b.x ? a.seed - b.seed : a.x - b.x)), round = [...all].sort((a, b) => a.seed - b.seed);
    pit = { kind, at: now, cast: new Map(all.map((o, i) => [o, { from: { x: o.x, y: o.y }, back: o.extra ? o.home : { x: o.x, y: o.y }, seed: o.seed, k: round.indexOf(o) / all.length, side: i < all.length / 2 ? -1 : 1 }])), hit: false }; for (const o of all) { o.to = null; o.held = false; o.bump = null; } stay = now + Core.PIT[kind] + 9000; cam.follow = true;
    band.cut({ ...Sound.SCENES[kind], from: performance.timeOrigin + now }); wake();
  }
  /* 끼어 있던 사람이 스스로 움직이면 그 자리에서 빠져나온다 */
  function quit(c) { const p = pit?.cast.get(c); if (!p) return; const at = Core.pitAt(pit.kind, performance.now() - pit.at, p); pit.cast.delete(c); Object.assign(c, Core.spot(at.x, at.y), { dir: at.dir }); }
  /* 관객이 갈 자리. 부원이 서 있으면 옆으로 비켜 준다 */
  function aside(o) { let { x, y } = o.home; for (const c of folk()) if (!pit?.cast.has(c) && !c.dive && Math.abs(c.x - x) < 17 && Math.abs(c.y - y) < 10) x += (c.x > x ? -1 : 1) * (18 - Math.abs(c.x - x)); return { x, y }; }
  function crowdStep(now, dt) {
    if (view !== 'stage') return false; let busy = false; const want = Math.max(Core.crowdFor(parts), pit || now < stay ? 18 : 0);
    extras.forEach((o, i) => {
      o.moving = false; if (pit?.cast.has(o)) return; if (o.bump) { busy = true; if (now - o.bump.at < Core.SLAM.fall) return; Object.assign(o, { x: o.bump.to.x, y: o.bump.to.y, bump: null }); }
      const to = i < want ? aside(o) : { x: o.home.x < 200 ? -30 : Core.WORLD.w + 30, y: o.y }, dx = to.x - o.x, dy = to.y - o.y, far = Math.hypot(dx, dy); if (far < 0.8) { if (i < want && !o.moving) o.dir = o.home.x < 200 ? 'r' : 'l'; return; }
      const k = Math.min(1, (58 + o.seed % 30) * dt / far); o.x += dx * k; o.y += dy * k; o.moving = far > 1.6; if (Math.abs(dx) > 1) o.dir = dx < 0 ? 'l' : 'r'; busy = true;
    }); return busy;
  }
  /* 음악이 나오면 저마다 다르게 논다. 가까이에서 누가 모싱을 하면 같이 한다 */
  const vibe = o => { if (parts < 1 || still()) return 'idle'; if (folk().some(c => c.act === 'mosh' && !c.moving && Math.abs(c.x - o.x) < 62 && Math.abs(c.y - o.y) < 34)) return 'mosh'; const v = o.seed % 5; return v < 2 ? 'bounce' : v < 4 ? 'cheer' : 'idle'; };

  /* ---- 한 걸음씩 ---- */
  function step(now, dt) {
    let busy = !!fx && now - fx.at < Core.FX[fx.kind]; if (fx && !busy) fx = null;
    if (pit) { busy = true; const ms = now - pit.at; if (pit.kind === 'wall' && !pit.hit && ms > Core.WALL.clash) { pit.hit = true; jolt = now; } if (ms >= Core.PIT[pit.kind]) { for (const [o, p] of pit.cast) if (o.extra) Object.assign(o, p.back); pit = null; band.cut(); } }
    if (crowdStep(now, dt) || now - jolt < 380) busy = true;
    const put = (c, p) => { if (p.leap) { c.leap = { from: c.y, at: now }; c.hopAt = Math.max(c.hopAt, now - 90); } c.x = p.x; c.y = p.y; };
    if (drag?.on && drag.o?.item) { drag.o.x = drag.x; drag.o.y = drag.y; busy = true; stream(drag.o, '', now); }
    for (const c of people.values()) {
      c.moving = false; if (c.pass) { busy = true; if (now - c.pass.at >= c.pass.ms) { const { out } = c.pass; c.pass = null; if (out && c.guest) gone(c); } continue; }
      if (drag?.o === c && drag.on) { c.x = drag.x; c.y = drag.y; c.to = null; busy = true; stream(c, 'held', now); continue; }
      if (pit?.cast.has(c)) { if (c.mid === me && keys.size) quit(c); else continue; }
      if (c.bump) { busy = true; if (now - c.bump.at < Core.SLAM.fall) continue; const { to, own } = c.bump; c.bump = null; c.x = to.x; c.y = to.y; if (own) push(c, c.act, c); continue; }
      if (c.slam) { busy = true; const d = c.slam, t = Math.min(1, (now - d.at) / Core.SLAM.ms), k = 1 - (1 - t) ** 1.7; c.x = d.from.x + (d.to.x - d.from.x) * k; c.y = d.from.y + (d.to.y - d.from.y) * k; if (d.own) crash(c, now); if (t >= 1) { c.slam = null; if (d.own) push(c, c.act, c); } continue; }
      if (c.dive) { const ms = now - c.dive.at, p = Core.diveAt(c.dive, ms); c.x = p.x; c.y = p.y; busy = true; if (ms >= Core.diveLength(c.dive.surf)) { Object.assign(c, c.dive.to); c.dive = null; c.hopAt = now; if (c.mid === me) push(c, 'idle', c); } continue; }
      const { vx, vy } = c.mid === me ? Core.velocity(keys) : { vx: 0, vy: 0 };
      if (vx || vy) { put(c, Core.walk(c, vx, vy, dt, c.where)); c.goal = ''; if (vx) c.dir = vx < 0 ? 'l' : 'r'; if (c.act === 'sit') { c.act = 'idle'; bar(); } c.moving = busy = true; c.held = false; c.to = c.then = null; stream(c, 'walk', now); }
      else if (c.to) {
        const far = Math.hypot(c.to.x - c.x, c.to.y - c.y), p = Core.toward(c, c.to, dt, c.rush ? Math.max(1.15, far / 22) : 1, c.where);
        if (Math.abs(p.dx) > 1) c.dir = p.dx < 0 ? 'l' : 'r'; put(c, p); c.moving = far > 0.6; busy = true;
        if (p.there) { c.to = null; if (c.end) c.dir = c.end; if (c.goal) { c.act = c.goal; c.goal = ''; } if (c.mid === me) { mark = null; const next = c.then; c.then = null; if (next === 'dive') dive(); else if (next && c.act !== next) perform(next); } }
      }
      if (c.held && !Core.stillHeld(c.seen, now)) c.held = false;
      if (c.held || now - c.hopAt < Core.HOP.ms || c.leap && now - c.leap.at < LEAP_MS) busy = true;
    }
    const seenW = W / s, seenH = H / s, rx = Core.cameraRange(seenW, Core.WORLD.w), ry = Core.cameraRange(seenH, Core.WORLD.h), my = mine(), c = my && inView(my) ? my : null;
    if (drag?.on && drag.o && rx[0] !== rx[1]) { const edge = drag.cx < 44 ? -1 : drag.cx > W / dpr - 44 ? 1 : 0; if (edge) { cam.x = Core.keepIn(cam.x + edge * 150 * dt, rx); hold(); } }
    else if (cam.follow && !drag?.on) { const eye = pit ? { x: 200, y: 200 } : !c ? { x: Core.WORLD.w / 2, y: Core.WORLD.h / 2 + 20 } : c.pass ? passAt(c, now) : c, tx = Core.keepIn(eye.x - seenW / 2, rx), ty = Core.keepIn(eye.y - 20 - seenH / 2, ry), k = cam.set ? 1 - Math.exp(-dt * 5) : 1; cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; if (Math.abs(tx - cam.x) + Math.abs(ty - cam.y) > 0.4) busy = true; else { cam.x = tx; cam.y = ty; } }
    cam.x = Core.keepIn(cam.x, rx); cam.y = Core.keepIn(cam.y, ry); cam.set = true;
    return busy;
  }
  /* 누가 무엇을 연주하는지 세어 소리와 조명을 맞춘다 */
  function crowd() {
    const n = {}, onStage = view === 'stage'; for (const c of folk()) { const k = c.pass ? '' : c.act === 'play' ? Art.soundOf(wearing(c), ownOf(c.look)) : c.act === 'cheer' ? 'clap' : ''; if (k && k !== 'none') n[k] = (n[k] || 0) + 1; }
    const key = view + JSON.stringify(n); if (key === crew) return; crew = key; parts = Sound.PARTS.filter(k => n[k]).length; full = parts >= 4 && onStage; if (!parts) delete n.clap; else if (full) n.clap ||= 1; if (!onStage && Sound.PARTS.reduce((a, k) => a + (n[k] || 0), 0) === 1) n.tick = 1; beating = !!n.tick; band.setCrew(n); wake();
  }
  const caught = c => folk().some(o => o.dive?.surf && o.dive.under.includes(c) && performance.now() - o.dive.at > Core.DIVE.fly * 0.6 && performance.now() - o.dive.at < Core.DIVE.fly + Core.DIVE.surf * 0.95);
  const doing = (c, now) => (c.pass ? (now < c.pass.at ? 'idle' : 'walk') : pit?.cast.has(c) ? Core.pitAt(pit.kind, now - pit.at, pit.cast.get(c)).act : c.bump ? 'held' : c.slam ? 'slam' : c.extra ? (caught(c) ? 'catch' : c.moving ? 'walk' : vibe(c)) : c.held || drag?.o === c && drag.on ? 'held' : c.dive ? (Core.diveAt(c.dive, now - c.dive.at).flat ? 'catch' : 'jump') : caught(c) ? 'catch' : now - c.hopAt < Core.HOP.ms ? 'jump' : c.moving ? 'walk' : Core.POSES.includes(c.act) ? c.act : 'idle');
  function frame(c, now, act) {
    const calm = still(), rush = pit?.cast.has(c), n = act === 'play' || act === 'cheer' ? stepNow() % 16 : act === 'mosh' ? (calm ? 0 : (stepNow() + c.seed) % 16) : act === 'slam' ? Math.floor(now / 65) % 4 : act === 'bounce' ? 0 : act === 'walk' ? Math.floor(now / (rush ? 72 : 105) + (rush ? c.seed : 0)) % 4 : act === 'held' ? Math.floor(now / 150) % 2 : (act === 'idle' || act === 'sit') && !calm ? Math.floor((now + c.seed % 1040) / 520) % 2 * 2 : 0;
    const blink = (act === 'idle' || act === 'walk' || act === 'sit') && !calm && (now + c.seed % 9000) % 3900 < 140; if (act === 'bounce') act = 'idle'; const key = act + n + (blink ? 'b' : '');
    let f = c.frames.get(key); if (!f) { f = Art.drawFrame(wearing(c), act, n, { blink, own: ownOf(wearing(c)) }); f = toCanvas(c.extra ? Art.drain(f) : f); c.frames.set(key, f); } return f;
  }
  /* 지금 화면에 보이는 자리: 땅(gx, gy)과 거기서 떠 있는 높이 */
  function shown(c, now) {
    if (c.pass) { const p = passAt(c, now); return { ...p, up: 0, gx: p.x, gy: p.y, dir: c.pass.to.x < c.pass.from.x ? 'l' : 'r', hide: !c.pass.out && now < c.pass.at }; }
    if (drag?.o === c && drag.on) return { x: drag.rx, y: drag.ry, up: LIFT, gx: c.x, gy: c.y };
    const run = pit?.cast.get(c); if (run) { const p = Core.pitAt(pit.kind, now - pit.at, run); return { ...p, gx: p.x, gy: p.y }; }
    if (c.bump) { const p = Core.bumpAt(c.bump, now - c.bump.at); return { ...p, gx: p.x, gy: p.y }; }
    if (c.extra) { const beat = Sound.stepMs(tune()) * 4, t = (beatAt() % beat) / beat; return { x: c.x, y: c.y, gx: c.x, gy: c.y, up: !c.moving && !caught(c) && vibe(c) === 'bounce' ? (5 + c.seed % 5) * 4 * t * (1 - t) : 0 }; }
    if (c.dive) { const p = Core.diveAt(c.dive, now - c.dive.at); return { x: p.x, y: p.y, up: p.up, gx: p.x, gy: p.y, flat: p.flat }; }
    const t = c.leap ? (now - c.leap.at) / LEAP_MS : 1, y = t < 1 ? c.leap.from + (c.y - c.leap.from) * t : c.y;
    return { x: c.x, y, up: c.held ? LIFT : Core.hopHeight(now - c.hopAt), gx: c.x, gy: y };
  }

  /* ---- 그리기 ---- */
  let shake = [0, 0]; const X = x => Math.round((x - cam.x) * s) + shake[0], Y = y => Math.round((y - cam.y) * s) + shake[1], speck = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(X(Math.round(x)), Y(Math.round(y)), w * s, h * s); };
  const paint = (img, x, y) => ctx.drawImage(img, X(x), Y(y), img.width * s, img.height * s);
  function backdrop(img) {                                           // 방은 커서, 보이는 만큼만 잘라 그린다
    const sx = Math.max(0, Math.floor(cam.x) + Art.ROOM.ox), sy = Math.max(0, Math.floor(cam.y) + Art.ROOM.oy), sw = Math.min(img.width - sx, Math.ceil(W / s) + 2), sh = Math.min(img.height - sy, Math.ceil(H / s) + 2);
    ctx.drawImage(img, sx, sy, sw, sh, X(sx - Art.ROOM.ox), Y(sy - Art.ROOM.oy), sw * s, sh * s);
  }
  /* 도트 글꼴로 쓴 글. 번진 가장자리를 없애 도트처럼 보이게 한다 */
  const FONT = "12px Galmuri11,'Pretendard Variable','Apple SD Gothic Neo',sans-serif", gauge = document.createElement('canvas').getContext('2d'), wide = t => { gauge.font = FONT; return Math.ceil(gauge.measureText(t).width); };
  function lettering(w, h, write) {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = w; c.height = h; x.font = FONT; x.textBaseline = 'alphabetic'; write(x);
    const d = x.getImageData(0, 0, w, h); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 105 ? 255 : 0; x.putImageData(d, 0, 0); return c;
  }
  /* 무대 턱의 전광판: 글을 한 칸씩 흘린다 */
  function ticker(now) {
    const text = [full ? '★ 밴드 완성! ★' : '', led.say].filter(Boolean).join('     ') || 'TALMOOD'; if (text !== led.text) { led.text = text; led.strip = null; }
    led.strip ||= lettering(wide(text) + 46, Art.LED.h, x => { x.fillStyle = '#fff'; x.fillText(text, 0, Art.LED.base); });
    const w = led.strip.width, from = still() ? 0 : Math.floor(now / 65) % w, left = Math.floor(cam.x) - 2, right = cam.x + W / s; for (let x = Math.floor((left + from) / w) * w - from; x < right; x += w) paint(led.strip, x, Art.LED.y);
  }
  function effects(now) {
    if (!fx) return; const ms = now - fx.at, len = Core.FX[fx.kind];
    if (fx.kind === 'fire') for (const jet of [52, 148, 252, 348]) for (let i = 0; i < 48; i++) { const life = 380 + i * 37 % 260, born = Math.floor((ms - i * 9) / life) * life + i * 9, t = (ms - born) / life; if (ms < i * 9 || born > len - 620) continue; speck(jet + Math.sin(i * 2.4 + t * 5) * (2 + t * 10), 139 - t * (56 + i % 19), t < 0.55 ? 3 : 2, t < 0.55 ? 3 : 2, t < 0.18 ? '#fff6d6' : t < 0.42 ? '#ffd23f' : t < 0.7 ? '#ff7a1a' : '#d8321f'); }
    if (fx.kind === 'paper') { const colors = ['#ff4470', '#35b8ff', '#ffc933', '#57e08a', '#a56bff', '#ff8a3d', '#ffffff']; for (let i = 0; i < 130; i++) { const fall = 46 + i * 53 % 34, y = Math.min(-16 - i * 71 % 90 + ms / 1000 * fall * 1.7, 150 + i * 29 % 84), rest = y >= 150 + i * 29 % 84; speck((i * 97.3) % 430 - 15 + (rest ? 0 : Math.sin(ms / 260 + i) * 5), y, rest || Math.floor(ms / 120 + i) % 2 ? 3 : 1, 2, colors[i % 7]); } }
    if (fx.kind === 'smoke') { ctx.globalAlpha = 0.62 * Math.min(1, ms / 700, (len - ms) / 1500); for (let i = 0; i < 74; i++) { const side = i % 2 ? 1 : -1, t = Math.min(1, ms / (2100 + i * 41 % 1500)), puff = art.puffs[i % 3], x = 200 + side * 196 - side * t * (30 + i * 67 % 330); paint(puff, Math.round(x - puff.width / 2 + Math.sin(ms / 700 + i) * 3), Math.round(112 + i * 31 % 40 - puff.height / 2 - t * 5)); } ctx.globalAlpha = 1; }
  }
  /* 동방의 벽: 문, 창밖, 메트로놈, 그리고 화이트보드에 적힌 오늘 일정. 지금 하는 것은 검게 칠한다 */
  let doorAt = -1e9;
  function clubArt() { const cv = toCanvas, both = f => [0, 1].map(f).map(cv); return { room: cv(Art.drawClub()), door: both(i => Art.drawDoor(!!i)), beat: [0, 1, 2].map(i => cv(Art.drawBeat(i))), things: Art.drawFurniture().map(o => ({ ...o, cv: cv(o.art) })), spare: ['drum', 'keys', 'mic'].map(part => { const [x, y] = Core.SEATS[part][0], a = Art.drawSpare(part); return { part, x, y, art: a, cv: cv(a) }; }), sky: null, hour: -1, text: '', board: null }; }
  function clubWall(now, l, step) {
    const A = Art.CLUB_AT, C = art.club, hour = Number(clock.slice(0, 2)), open = now - doorAt < 700 || l.some(({ pass: p }) => p && (p.out ? now > p.at + p.ms - 650 : now > p.at - 120 && now < p.at + 650)), text = JSON.stringify(club.board);
    if (C.hour !== hour) { C.hour = hour; C.sky = toCanvas(Art.drawSky(hour)); }
    if (C.text !== text) {
      C.text = text; const { w, h } = A.board, rows = club.board.length > 3 ? [...club.board.slice(0, 2), { name: `외 ${club.board.length - 2}개` }] : club.board, cut = (t, max) => { if (wide(t) <= max) return t; while (t && wide(t + '…') > max) t = t.slice(0, -1); return t + '…'; };
      const b = C.board = document.createElement('canvas'), g = b.getContext('2d'), write = (t, x, y, ink = '#2b2b2b') => g.drawImage(lettering(w, 13, z => { z.fillStyle = ink; z.fillText(t, x, 11); }), 0, y); b.width = w; b.height = h; write('오늘 동방', 5, 2); if (!rows.length) write('일정 없음', 5, 16, '#7a7a7a');
      let y = 16, spare = 3 - rows.length; for (const r of rows) {     // 긴 이름은 칸이 남으면 다음 줄에 이어 쓴다
        const x = r.at ? 11 + wide(r.at) : 5, max = w - x - 3, lines = []; let rest = r.name; for (; spare > 0 && wide(rest) > max; spare--) { let n = Math.min(rest.length, 40); while (n > 1 && wide(rest.slice(0, n)) > max) n--; const gap = rest.lastIndexOf(' ', n); if (gap > 1) n = gap; lines.push(rest.slice(0, n).trim()); rest = rest.slice(n).trim(); } lines.push(rest);
        if (r.now) { g.fillStyle = '#2b2b2b'; g.fillRect(2, y, w - 4, 13 * lines.length); } if (r.at) write(r.at, 5, y, r.now ? '#ffffff' : '#7a7a7a'); for (const t of lines) { write(cut(t, max), x, y, r.now ? '#ffffff' : '#2b2b2b'); y += 13; }
      }
    }
    paint(C.door[open ? 1 : 0], A.door.x, A.door.y); paint(C.sky, A.sky.x, A.sky.y); paint(C.beat[beating && !still() ? Math.floor(step / 4) % 2 : 2], A.beat.x, A.beat.y); if (!posing) paint(C.board, A.board.x, A.board.y);
  }
  function draw(now) {
    crowd();
    const inClub = view === 'club', l = folk(), music = !!pit || parts > 0, dark = inClub && !l.length && !posing, wild = full || !!pit, tense = pit?.kind === 'wall' && now - pit.at < Core.WALL.clash, step = stepNow(), calm = still(), time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
    const j = now - jolt < 380 && !calm && !posing ? 1 - (now - jolt) / 380 : 0; shake = j ? [Math.round(Math.sin(now * 0.9) * 3 * j) * s, Math.round(Math.cos(now * 1.3) * 2 * j) * s] : [0, 0];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1; ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H);
    if (time !== clock) { clock = time; art.clock = toCanvas(Art.drawClock(time)); }
    if (inClub) { art.club ||= clubArt(); backdrop(art.club.room); clubWall(now, l, step); } else { backdrop(art.room); if (!posing) ticker(now); }   // 모여서 찍는 사진에는 일정과 시계를 남기지 않는다
    if (tense) { ctx.globalAlpha = 0.52 * Math.min(1, (now - pit.at) / 350); ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }   // 부딪치기 전까지는 불을 끄고 빨간 조명만 남긴다
    if (music && !inClub) { const b = calm ? 0 : Math.floor(step / 4), hue = Math.floor(b / 2), set = tense ? art.colors[0] : wild ? art.colors[hue % 4] : art.lights; ctx.globalAlpha = tense ? 0.55 : wild ? 0.42 : 0.3; backdrop(set[b % 2]); if (wild && !tense) { ctx.globalAlpha = 0.3; backdrop(art.colors[(hue + 2) % 4][1 - b % 2]); } ctx.globalAlpha = 1; }
    const wall = inClub ? Art.CLUB_AT.clock : Art.CLOCK, nod = music && step % 4 < 2 && !calm ? 1 : 0, cat = art.cat[music ? 0 : 1]; if (!posing) paint(art.clock, wall.x, wall.y); if (!inClub) paint(cat, Art.CAT_AT.x + (posing ? 34 : 0), Art.CAT_AT.y - nod);
    const nook = !inClub ? props : posing ? art.club.spare.slice(0, 1) : [...art.club.things, { x: Art.CLUB_AT.cat.x + 6, y: Art.CLUB_AT.cat.y + 7 - nod, z: 139.5, art: { w: 13, h: 8 }, cv: cat }, ...art.club.spare.filter(o => !l.some(c => !c.pass && c.act === 'play' && Art.soundOf(wearing(c), ownOf(c.look)) === o.part && Math.abs(c.x - o.x) < 14 && Math.abs(c.y - o.y) < 8))];   // 누가 앉은 자리의 악기는 그 사람이 들고 있다
    if (mark) { ctx.globalAlpha = 0.55; const r = 3 + Math.floor((now - mark.at) / 200) % 2; for (const [a, b] of [[-r, 0], [r, 0], [0, 1 - r], [0, r - 1]]) speck(mark.x + a, mark.y + b, 1, 1, '#141414'); ctx.globalAlpha = 1; }
    const top = o => drag?.o === o && drag.on, things = [...nook.map(o => ({ y: o.z ?? o.y, o })), ...[...items.values()].filter(o => o.where === view).map(o => ({ y: posing ? 100 : top(o) ? 998 : o.y, o })), ...[...l, ...(posing || inClub ? [] : extras.filter(here))].map(c => ({ c, at: shown(c, now) })).filter(x => !x.at.hide).map(x => ({ ...x, y: top(x.c) ? 999 : x.at.gy + (x.c.dive ? 6 : 0) }))].sort((a, b) => a.y - b.y);
    for (const { o, c, at } of things) {
      if (o) {
        const w = o.art.w, h = o.art.h, up = top(o) ? 4 : 0, x = o.x - Math.floor(w / 2), y = Math.round(o.y) - h + 1; if (o.item && o.y > Core.FLOOR.top - 6) { const sh = art.shadow[w > 26 ? 1 : 0]; ctx.globalAlpha = 0.16; paint(sh, Math.round(o.x - sh.width / 2), Math.round(o.y) - 1); ctx.globalAlpha = 1; }
        if (o.dir === 'l' && o.item) { ctx.setTransform(-1, 0, 0, 1, X(x) + w * s, 0); ctx.drawImage(o.cv, 0, Y(y - up), w * s, h * s); ctx.setTransform(1, 0, 0, 1, 0, 0); } else paint(o.cv, x, y - up); continue;
      }
      const act = doing(c, now), look = wearing(c), sh = art.shadow[at.flat || act === 'play' && (look.inst === 'drum' || look.shape === 'synth') ? 1 : 0], f = frame(c, now, act);
      ctx.globalAlpha = 0.2; paint(sh, at.gx - sh.width / 2, at.gy - 2); ctx.globalAlpha = 1;
      const x = X(at.x), y = Y(at.y - at.up), size = [f.width * s, f.height * s], flip = (at.dir || c.dir) === 'l';
      if (at.flat) { ctx.setTransform(0, flip ? -1 : 1, flip ? 1 : -1, 0, x, y - 9 * s); ctx.drawImage(f, -MID * s, (16 - FEET) * s, ...size); }
      else if (flip) { ctx.setTransform(-1, 0, 0, 1, x, 0); ctx.drawImage(f, -MID * s, y - FEET * s, ...size); } else ctx.drawImage(f, x - MID * s, y - FEET * s, ...size);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (act === 'play' && Art.soundOf(look, ownOf(look)) !== 'none') for (let k = 0; k < 2; k++) {   // 음표가 박자에 맞춰 떠오른다
        const at12 = step + c.seed % 7 + k * 6, t = at12 % 12 / 12, side = flip ? -1 : 1, n = art.notes[(c.seed + k + Math.floor(at12 / 12)) % 2]; if (t > 0.8 || calm && k) continue;
        paint(n, at.x + side * (17 + Math.round(Math.sin(t * 7) * 3)) - n.width / 2, at.y - c.tall + 6 - Math.round(t * 22));
      }
    }
    if (inClub) { if (dark) { ctx.globalAlpha = 0.62; ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; paint(art.club.sky, Art.CLUB_AT.sky.x, Art.CLUB_AT.sky.y); paint(art.clock, wall.x, wall.y); } return; }   // 아무도 없으면 불이 꺼져 있다
    boom(now); effects(now);
  }
  /* 가운데서 부딪칠 때 튀는 먼지와 별 */
  function boom(now) {
    const ms = pit?.kind === 'wall' ? now - pit.at - Core.WALL.clash : -1; if (ms < 0 || ms > 900) return; const t = ms / 900; ctx.globalAlpha = 0.7 * (1 - t);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r = 10 + t * (46 + i * 13 % 34), p = art.puffs[i % 3]; paint(p, Math.round(200 + Math.cos(a) * r - p.width / 2), Math.round(196 + Math.sin(a) * r * 0.45 - p.height / 2 - t * 10)); } ctx.globalAlpha = 1;
    if (t < 0.62) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.2, r = 14 + t * (70 + i * 17 % 30), x = 200 + Math.cos(a) * r, y = 182 + Math.sin(a) * r * 0.7, c = i % 3 ? '#ffc933' : '#ff4470'; speck(x - 1, y, 3, 1, c); speck(x, y - 1, 1, 3, c); }
  }

  /* ---- 사진 ---- */
  /* 모두 모이면 몇 줄로 설까. 지금 앞에 있는 사람은 앞줄에, 왼쪽에 있는 사람은 왼쪽에 선다 */
  function lineUp(l) {
    const rows = l.length <= 8 ? [208] : l.length <= 18 ? [178, 214] : l.length <= 32 ? [134, 180, 216] : [113, 137, 182, 217], by = [...l].sort((a, b) => a.y - b.y), out = new Map(); let from = 0;
    rows.forEach((y, r) => { const n = Math.ceil((by.length - from) / (rows.length - r)), row = by.slice(from, from += n).sort((a, b) => a.x - b.x), gap = Math.min(48, 366 / Math.max(1, n)); row.forEach((c, i) => { const x = 200 + (i - (n - 1) / 2) * gap; out.set(c, { x, y, dir: x > 200 ? 'l' : 'r', act: rows.length > 1 && r === rows.length - 1 && i % 2 ? 'sit' : (i + r) % 3 === 2 ? 'idle' : 'cheer' }); }); }); return out;
  }
  function photo(gather) {
    const l = folk().filter(c => !c.pass), z = gather ? 5 : 4, edge = 44, foot = 96, now = performance.now(), pic = document.createElement('canvas'), out = document.createElement('canvas'), was = { ctx, cam, s, W, H, mark, drag }, spots = gather ? lineUp(l) : new Map(), kept = l.map(c => [c, { x: c.x, y: c.y, dir: c.dir, act: c.act, hopAt: c.hopAt, dive: c.dive, leap: c.leap, held: c.held, moving: c.moving, slam: c.slam, bump: c.bump }]), held = pit; if (!l.length) return null; if (gather) pit = null;
    const wide = gather ? Math.max(292, 60 + Math.max(...[...spots.values()].map(p => Math.abs(p.x - 200))) * 2) : Core.WORLD.w, high = gather ? Math.min(Core.WORLD.h, Math.round(wide * 0.75)) : Core.WORLD.h, eye = { x: Math.round((Core.WORLD.w - wide) / 2), y: Core.WORLD.h - high };
    pic.width = wide * z; pic.height = high * z; out.width = pic.width + edge * 2; out.height = pic.height + edge + foot; let at;
    try { for (const [c, p] of spots) Object.assign(c, p, { hopAt: -1e9, dive: null, leap: null, held: false, moving: false, slam: null, bump: null }); posing = gather; ctx = pic.getContext('2d'); cam = eye; s = z; W = pic.width; H = pic.height; mark = drag = null; draw(now); at = l.map(c => [c, shown(c, now)]); }
    finally { for (const [c, p] of kept) Object.assign(c, p); posing = false; pit = held; ({ ctx, cam, s, W, H, mark, drag } = was); crowd(); }
    const g = pic.getContext('2d'), font = n => `${n}px Galmuri11,'Pretendard Variable','Apple SD Gothic Neo',sans-serif`; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.font = font(24); g.textBaseline = 'middle'; g.textAlign = 'center';
    for (const [c, p] of at) { const w = Math.ceil(g.measureText(c.name).width) + 16, x = Math.round((p.gx - eye.x) * z), y = Math.round((p.gy + 3 - eye.y) * z); g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(x - w / 2, y, w, 30); g.fillStyle = '#141414'; g.fillText(c.name, x, y + 16); }
    if (!gather) for (const [c, p] of at) if (c.say) {                // 말풍선은 띄어 쓴 곳에서 줄을 바꾼다
      const lines = ['']; for (const word of c.say.text.split(' ')) { const line = lines.at(-1) ? lines.at(-1) + ' ' + word : word; if (g.measureText(line).width <= 360) { lines[lines.length - 1] = line; continue; } if (lines.at(-1)) lines.push(''); for (const ch of word) { if (g.measureText(lines.at(-1) + ch).width > 360) lines.push(''); lines[lines.length - 1] += ch; } }
      const w = Math.max(...lines.map(t => Math.ceil(g.measureText(t).width))) + 36, h = lines.length * 32 + 20, x = Math.max(12, Math.min(pic.width - w - 12, Math.round(p.x * z - w / 2))), y = Math.max(12, Math.round((p.y - p.up - (p.flat ? 24 : c.tall) - 5) * z - h - 16)), tx = Math.max(x + 20, Math.min(x + w - 20, Math.round(p.x * z)));
      g.fillStyle = '#141414'; g.fillRect(x - 4, y, w + 8, h); g.fillRect(x, y - 4, w, h + 8); for (let i = 0; i < 4; i++) g.fillRect(tx - 12 + i * 3, y + h + 4 + i * 4, 24 - i * 6, 4); g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.fillRect(tx - 8, y + h, 16, 4); g.fillRect(tx - 5, y + h + 4, 10, 4); g.fillStyle = '#141414'; lines.forEach((t, i) => g.fillText(t, x + w / 2, y + 27 + i * 32));
    }
    const o = out.getContext('2d'); o.imageSmoothingEnabled = false; o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height); o.drawImage(pic, edge, edge); o.textBaseline = 'middle'; o.fillStyle = '#141414'; o.font = font(36); o.fillText('TALMOOD', edge, out.height - foot / 2 + 2); o.font = font(24); o.textAlign = 'right'; o.fillStyle = '#6d6d6d'; o.fillText(new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }) + '  ' + l.length + '명', out.width - edge, out.height - foot / 2 + 2);
    return out;
  }

  /* ---- 이름과 말풍선 ---- */
  function labels() {
    for (const c of people.values()) {
      if (!c.tag) { c.tag = document.createElement('span'); c.tag.className = 'pl-tag'; over.append(c.tag); }
      if (c.tag.textContent !== c.name) c.tag.textContent = c.name; c.tag.classList.toggle('me', c.mid === me);
      if (!c.say) { c.bub?.remove(); c.bub = null; continue; }
      if (!c.bub) { c.bub = document.createElement('div'); c.bub.className = 'pl-bub'; over.append(c.bub); }
      const key = c.say.ts + c.say.text + (c.mid === me); if (c.bub.dataset.key === key) continue;
      c.bub.dataset.key = key; c.bub.style.zIndex = String(Math.max(1, Math.floor(c.say.ts / 1000) % 1e8)); c.bub.innerHTML = `<span>${esc(c.say.text)}</span>${c.mid === me ? '<button type="button" data-pl="hush" aria-label="말풍선 지우기">×</button>' : ''}`; c.bub.classList.remove('new'); void c.bub.offsetWidth; c.bub.classList.add('new'); c.bw = 0;
    }
    for (const [k] of Core.PLACES) { const b = root.querySelector(`.pl-where [data-pl=${k}]`), n = staying(k).length; b.classList.toggle('on', view === k); b.setAttribute('aria-pressed', String(view === k)); b.lastChild.textContent = n || ''; }
    const empty = !staying(view).length, text = !empty || view === 'club' ? '' : people.size ? '지금은 무대에 아무도 없습니다.' : '아직 무대가 비어 있습니다. 첫 번째로 올라가 보세요.', now = $('plNow'), say = view === 'club' ? club.label || `지금은 ${empty ? '비어 있습니다' : '잡힌 일정이 없습니다'}.${club.next ? ` 다음은 ${club.next}` : ''}` : '';
    let none = $('plNone'); if (text && !none) { none = document.createElement('p'); none.id = 'plNone'; none.className = 'pl-none'; over.append(none); } if (!text) none?.remove(); else if (none.textContent !== text) none.textContent = text;
    now.hidden = !say; if (now.textContent !== say) now.textContent = say;
  }
  /* 누른 소품 밑에 이름과 할 수 있는 일을 띄운다 */
  function pick(id) {
    picked = id; pickEl?.remove(); pickEl = null; const o = items.get(id); if (!o || !over) return;
    pickEl = document.createElement('div'); pickEl.className = 'pl-pick'; pickEl.innerHTML = `<p><b>${esc(o.name)}</b>${cb.nameOf(o.by) ? `<small>${esc(cb.nameOf(o.by))}</small>` : ''}</p><button type="button" data-pl="flip">뒤집기</button><button type="button" data-pl="redraw">고치기</button><button type="button" data-pl="away">치우기</button>`; over.append(pickEl); pickEl.w = pickEl.offsetWidth; pickEl.h = pickEl.offsetHeight; wake();
  }
  function place(now) {
    const w = W / dpr, h = H / dpr, u = s / dpr, snap = v => Math.round(v * dpr) / dpr;
    for (const c of people.values()) {
      const at = shown(c, now), x = (at.x - cam.x) * u, y = (at.gy - cam.y) * u, away = !inView(c) || at.hide || x < -30 || x > w + 30;
      c.tag.hidden = away; if (!away) c.tag.style.transform = `translate(${snap((at.gx - cam.x) * u)}px,${snap(y + 4 * u)}px) translateX(-50%)`;
      if (!c.bub) continue; c.bub.hidden = away; if (away) continue;
      if (!c.bw) { c.bw = c.bub.offsetWidth; c.bh = c.bub.offsetHeight; }
      const left = Math.max(8, Math.min(w - c.bw - 8, x - c.bw / 2)), top = Math.max(6, (at.y - at.up - (at.flat ? 24 : c.tall) - 5 - cam.y) * u - c.bh - 8);
      c.bub.style.transform = `translate(${snap(left)}px,${snap(top)}px)`; c.bub.style.setProperty('--tx', Math.max(10, Math.min(c.bw - 10, x - left)) + 'px');
    }
    const text = pit ? Core.pitCall(pit.kind, now - pit.at) : ''; if (text !== (call?.textContent || '')) { call?.remove(); call = null; if (text) { call = document.createElement('p'); call.className = 'pl-call' + (text.length > 1 ? '' : ' n'); call.textContent = text; over.append(call); } }
    if (call) call.style.transform = `translate(${snap((200 - cam.x) * u)}px,${snap(((pit?.kind === 'wall' && now - pit.at > Core.WALL.wait ? 132 : 184) - cam.y) * u)}px) translate(-50%,-50%)`;
    const o = items.get(picked); if (o && pickEl) { const x = (o.x - cam.x) * u, under = (o.y + 5 - cam.y) * u; pickEl.style.transform = `translate(${snap(Math.max(6, Math.min(w - pickEl.w - 6, x - pickEl.w / 2)))}px,${snap(under + pickEl.h > h - 6 ? Math.max(6, (o.y - o.art.h - 4 - cam.y) * u - pickEl.h) : under)}px)`; }
  }
  function bar() {
    const c = mine(), has = !!c, el = $('plBar'), key = `${has} ${view}`; if (!el) return;
    if (barMine !== key) { barMine = key; el.innerHTML = barHTML(has, cb.touch(), view === 'club'); el.how = el.querySelector('.pl-how').textContent; $('plEdit').hidden = !has; fit(); }
    const how = !has || c.where === view ? el.how : view === 'club' ? '움직이면 내 캐릭터가 동방으로 들어옵니다.' : '내 캐릭터는 지금 동방에 있습니다. 움직이면 무대로 나옵니다.', p = el.querySelector('.pl-how'); if (p.textContent !== how) p.textContent = how;
    for (const k of Core.POSES) el.querySelector(`[data-pl=${k}]`)?.setAttribute('aria-pressed', String(has && c.where === view && (c.goal || c.act) === k));
    const b = $('plSound'); b.textContent = loud ? '소리 끄기' : '소리 켜기'; b.setAttribute('aria-pressed', String(loud));
  }
  function songs() {
    const el = $('plSong'); if (!el || document.activeElement === el) return;
    const fixed = view === 'club' && club.song, own = [...shelf.values()].filter(x => x.song).sort((a, b) => a.ts - b.ts), html = fixed ? `<option value="">${esc(fixed)}</option>` : `<optgroup label="기본">${Sound.SONGS.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</optgroup>${own.length ? `<optgroup label="우리가 만든 곡">${own.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>` : ''}`;
    if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; } el.disabled = !!fixed; if (!fixed) el.value = Sound.SONGS.some(x => x.id === songId) || own.some(x => x.id === songId) ? songId : Sound.SONGS[0].id;
  }
  function sound(on = !loud) { loud = on; cb.pref('sound', on ? 'on' : 'off'); if (on) band.start(); else band.stop(); bar(); }
  function tick(now) {
    raf = 0; if (!root) return; if (Math.floor(Date.now() / 60e3) !== minute) { whereabouts(); refresh(); }   // 시간이 되면 들어오고, 끝나면 나간다
    const busy = step(now, Math.min(0.05, Math.max(0, (now - last) / 1000))); draw(now); place(now); last = now; if (raf) return;   // 그리는 사이에 이미 다음 장이 잡혔다. 또 잡으면 한 번에 여러 번 그린다
    if (busy) raf = requestAnimationFrame(tick);
    else { const ms = Sound.stepMs(song), wait = parts && !still() && view === 'stage' && extras.some(here) ? 30 : parts ? Math.min(130, ms - Sound.clockNow() % ms + 2) : 130; timer = setTimeout(() => { timer = 0; if (!raf) raf = requestAnimationFrame(tick); }, wait); }
  }
  function wake() { if (!root || raf) return; clearTimeout(timer); timer = 0; last = performance.now(); raf = requestAnimationFrame(tick); }

  /* ---- 손과 자판 ---- */
  const pointOf = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { cx: x, cy: y, x: x * dpr / s + cam.x, y: y * dpr / s + cam.y }; };
  function under(p, finger) {
    const now = performance.now(), pad = finger ? 5 : 1;
    return [...folk().filter(c => !c.guest && !c.pass).map(c => ({ o: c, at: shown(c, now) })).filter(({ o, at }) => Math.abs(p.x - at.x) <= 12 + pad && p.y <= at.y - at.up + 3 + pad && p.y >= at.y - at.up - o.tall - pad).map(({ o, at }) => ({ o, y: at.gy })),
      ...[...items.values()].filter(o => o.where === view && Math.abs(p.x - o.x) <= o.art.w / 2 + pad && p.y <= o.y + 1 + pad && p.y >= o.y - o.art.h - pad).map(o => ({ o, y: o.y }))].sort((a, b) => b.y - a.y)[0]?.o || null;
  }
  const hold = () => {
    const x = drag.cx * dpr / s + cam.x + drag.gx, y = drag.cy * dpr / s + cam.y + drag.gy; if (drag.o.item) { const q = Core.place(x, y); drag.x = q.x; drag.y = q.y; return; }
    const q = Core.spot(x, y, view); drag.rx = Math.max(6, Math.min(Core.WORLD.w - 6, x)); drag.ry = Math.max(Core.FLOOR.top - 24, Math.min(Core.FLOOR.bottom + 4, y)); if (Math.abs(q.x - drag.x) > 0.8) drag.o.dir = q.x < drag.x ? 'l' : 'r'; drag.x = q.x; drag.y = q.y;
  };
  function down(e) {
    unlock(); if (e.button > 0 || drag) return;
    const p = pointOf(e), o = under(p, e.pointerType !== 'mouse'); if (document.activeElement?.closest?.('.pl-bar,.tb')) document.activeElement.blur();
    try { cv.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } if (o) quit(o);
    drag = { id: e.pointerId, o: o?.dive ? null : o, ...p, sx: p.cx, sy: p.cy, on: false, gx: o ? o.x - p.x : 0, gy: o ? o.y - p.y : 0, from: { ...cam }, x: o?.x, y: o?.y };
  }
  function move(e) {
    if (!drag) { if (e.pointerType === 'mouse') cv.style.cursor = under(pointOf(e)) ? 'grab' : ''; return; }
    if (e.pointerId !== drag.id) return;
    const p = pointOf(e); drag.cx = p.cx; drag.cy = p.cy;
    if (!drag.on) { if (Math.hypot(p.cx - drag.sx, p.cy - drag.sy) < (e.pointerType === 'mouse' ? 4 : 9)) return; drag.on = true; cv.style.cursor = 'grabbing'; if (drag.o) { drag.o.to = null; drag.o.goal = ''; drag.o.held = false; } }
    if (drag.o) hold(); else { cam.follow = false; cam.x = drag.from.x - (p.cx - drag.sx) * dpr / s; cam.y = drag.from.y - (p.cy - drag.sy) * dpr / s; }
    wake();
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag, now = performance.now(); drag = null; cv.style.cursor = '';
    if (d.on) { if (d.o) { d.o.x = d.x; d.o.y = d.y; if (!d.o.item) { d.o.held = false; d.o.hopAt = now - Core.HOP.ms * 0.62; } push(d.o, d.o.act, d.o); } }
    else if (e.type === 'pointerup') { if (d.o?.item) pick(picked === d.o.id ? '' : d.o.id); else if (d.o) { pick(''); hop(d.o); } else if (picked) pick(''); else if (mine()) goTo(pointOf(e)); }
    wake();
  }
  const busyElsewhere = t => document.querySelector('.modal') || t?.closest?.('input,textarea,select,[contenteditable]');
  function keyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || busyElsewhere(e.target)) return; unlock(); if (!mine()) return;
    const k = KEYS[e.code], onButton = e.target.closest?.('button,a,summary');
    if (k) { e.preventDefault(); if (!keys.has(k)) { hero(); keys.add(k); cam.follow = true; mark = null; wake(); } return; }
    if (e.repeat || onButton && (e.code === 'Space' || e.key === 'Enter')) { if (e.repeat && e.code === 'Space' && !onButton) e.preventDefault(); return; }
    const run = { Space: () => hop(hero()), KeyZ: () => perform('play'), KeyX: () => perform('cheer'), KeyC: () => perform('sit'), KeyV: dive, Digit1: () => effect('fire'), Digit2: () => effect('smoke'), KeyB: () => perform('mosh'), KeyN: slam, Digit3: () => effect('paper'), Digit4: () => effect('wall'), Digit5: () => effect('pit'), Enter: () => $('plSay')?.focus() }[e.code]; if (run) { e.preventDefault(); run(); }
  }
  function settle() { const c = mine(); if (c && !c.dive) push(c, c.act, c); wake(); }
  function letGo() { if (keys.size) { keys.clear(); settle(); } }
  function keyUp(e) { const k = KEYS[e.code]; if (k && keys.delete(k)) { if (!keys.size) settle(); else wake(); } }
  function speak() { const t = $('plSay'), text = Core.cleanSay(t?.value); if (!t) return; t.value = ''; t.blur(); if (text) cb.say(me, text); }
  function click(e) {
    const b = e.target.closest('[data-pl]'); if (!b) return; unlock();
    if (e.detail) b.blur();                                          // 마우스로 누른 단추에 자판이 남아 있으면 스페이스가 점프가 되지 않는다
    const o = items.get(picked);
    ({ say: speak, play: () => perform('play'), cheer: () => perform('cheer'), sit: () => perform('sit'), hop: () => hop(hero()), stage: () => turn('stage'), club: () => turn('club'), dive, sound: () => sound(), fire: () => effect('fire'), smoke: () => effect('smoke'), paper: () => effect('paper'), wall: () => effect('wall'), pit: () => effect('pit'), mosh: () => perform('mosh'), slam, hush: () => cb.say(me, null),
      flip() { if (!o) return; o.dir = o.dir === 'l' ? 'r' : 'l'; push(o); wake(); }, redraw() { if (o) cb.redraw(o.id); pick(''); }, away() { if (o) cb.away(o.id); pick(''); } })[b.dataset.pl]?.();
  }
  function sayKey(e) { if (e.target.id !== 'plSay') return; if (e.key === 'Escape') { e.target.blur(); e.stopPropagation(); return; } if (e.key !== 'Enter') return; if (e.isComposing) e.target.addEventListener('compositionend', () => setTimeout(speak, 0), { once: true }); else { e.preventDefault(); speak(); } }
  /* 브라우저는 화면을 한 번 누른 뒤에야 소리를 내준다. 전에 켜 두었으면 처음 누를 때 이어서 켠다 */
  function unlock() { if (loud && !document.hidden && (!band.on || band.ctx?.state === 'suspended')) band.start(); }

  /* ---- 열고 닫기 ---- */
  function fit() {
    if (!root) return;
    const tall = matchMedia('(min-width: 1000px)').matches; stage.style.height = tall ? '' : Math.max(300, window.innerHeight - (stage.getBoundingClientRect().top + window.scrollY) - $('plBar').offsetHeight) + 'px';
    const r = stage.getBoundingClientRect(); dpr = Math.max(1, window.devicePixelRatio || 1); W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    s = Core.zoomFor(r.width, r.height, dpr); cam.set = false; for (const c of people.values()) c.bw = 0; if (seen !== W + 'x' + H) { seen = W + 'x' + H; if (raf) { cancelAnimationFrame(raf); raf = 0; } clearTimeout(timer); tick(performance.now()); } else wake();
  }
  function mount(el) {
    root = el; el.innerHTML = stageHTML(); stage = $('plStage'); cv = $('plCanvas'); ctx = cv.getContext('2d'); over = $('plOver'); barMine = null; seen = null; cam = { x: 0, y: 0, follow: true, set: false }; clock = ''; led.strip = null; picked = ''; pickEl = call = null;
    art ||= { room: toCanvas(Art.drawRoom()), lights: [0, 1].map(i => toCanvas(Art.drawLights(i))), colors: Art.LIGHTS.slice(1).map(c => [0, 1].map(i => toCanvas(Art.drawLights(i, c)))), cat: [true, false].map(a => toCanvas(Art.drawCat(a))), notes: [0, 1].map(i => toCanvas(Art.drawNote(i))), shadow: [18, 40].map(w => toCanvas(Art.drawShadow(w))), puffs: [14, 20, 26].map(w => toCanvas(Art.drawPuff(w))) };
    props.forEach(o => { o.cv ||= toCanvas(o.art); }); for (const c of people.values()) c.tag = c.bub = null;
    const on = (t, k, fn, o) => { t.addEventListener(k, fn, o); off.push(() => t.removeEventListener(k, fn, o)); };
    on(cv, 'pointerdown', down); on(cv, 'pointermove', move); on(cv, 'pointerup', up); on(cv, 'pointercancel', up); on(cv, 'contextmenu', e => e.preventDefault());
    on(document, 'keydown', keyDown); on(document, 'keyup', keyUp); on(window, 'blur', letGo); on(root, 'click', click); on(root, 'keydown', sayKey); on(document, 'visibilitychange', () => { if (document.hidden) band.stop(); else if (loud) band.start(); });
    on($('plSong'), 'change', e => { cb.send('show/song', e.target.value); e.target.blur(); });
    if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => fit()); ro.observe(stage); off.push(() => ro.disconnect()); } on(window, 'resize', fit); document.fonts?.load("12px Galmuri11", '가나다').then(() => { for (const c of people.values()) c.bw = 0; led.strip = null; if (art.club) art.club.text = ''; wake(); }, () => {});
    band.setSong(song); labels(); songs(); bar(); fit();
  }
  function unmount() { letGo(); band.stop(); root = null; off.forEach(f => f()); off = []; cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0; drag = null; mark = null; for (const c of people.values()) { c.tag = c.bub = null; } }
  return {
    update, mount, unmount, band, pick, photo, get root() { return root; }, get me() { return me; }, get shelf() { return shelf; }, get song() { return song; }, get full() { return full; }, get crew() { return crew; }, get view() { return view; }, turn, loud: () => loud, wake,
    where: id => { const c = people.get(id) || items.get(id); return c ? { x: c.x, y: c.y, act: c.act, dir: c.dir, place: c.where, part: c.part, pass: !!c.pass, held: !!c.held, moving: !!c.moving, dive: !!c.dive, surf: !!c.dive?.surf } : null; },
    spotFor: id => Core.formatAt({ ...Core.freeSpot(id, [...people.values()].filter(c => c.where === 'stage')), dir: 'r', act: 'idle', hop: 0, where: 'stage', when: 0 }),
    screenOf: id => { const c = people.get(id) || items.get(id), r = cv?.getBoundingClientRect(); return c && r ? { x: r.left + (c.x - cam.x) * s / dpr, y: r.top + (c.y - cam.y) * s / dpr, dot: s / dpr } : null; },
    middle: () => ({ x: Math.round(cam.x + W / s / 2), y: 190, where: view }), here: () => Core.PLACES.find(([k]) => k === view)[1],
  };
}
