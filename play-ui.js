// 놀이터의 무대. 캐릭터와 소품은 캔버스에 도트로 그리고, 이름과 말풍선은 그 위에 글자로 얹는다.
// 저장은 하지 않는다. 바뀐 것은 cb로 알리고, 데이터베이스와 주고받는 일은 index.html이 한다.
import * as Art from './play-art.js?v=2026123109';
import * as Core from './play-core.js?v=2026123109';
import * as Sound from './play-sound.js?v=2026123109';
import * as Bug from './play-bug.js?v=2026123109';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
const STREAM_MS = 150, LEAP_MS = 260, LIFT = 9, FEET = Art.FRAME.oy + Art.ROWS, MID = Art.FRAME.ox + Art.COLS / 2;
const SHARP_AT = [0.64, 0.58], NEAR = 20, SPARK_MS = 900, BURST = [[-4, -2], [4, -2], [0, -5], [-3, 3], [3, 3]], VERB = { drum: '드럼 치기', keys: '건반 치기', mic: '마이크 잡기', guitar: '기타 들기', bass: '베이스 들기', sofa: '앉기', cat: '고양이 부르기', door: '무대로 나가기', wall: '모두 보기', note: '읽기', card: '소개 보기', pod: '소개 보기' };
const NAME = Object.fromEntries(Core.PLACES), verbOf = o => o.verb || (o.part === 'edge' ? `${NAME[o.to]}${o.to === 'intro' || o.to === 'stage' || o.to === 'ice' ? '로' : '으로'} 가기` : VERB[o.part]), PAPER = { butter: ['#ffe9a6', '#4a3600'], pink: ['#ffdcdc', '#5c1a1d'], mint: ['#cdf3d5', '#07401c'], lilac: ['#e7deff', '#3a1d73'] };
export const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function toCanvas(art) {
  const cv = document.createElement('canvas'); cv.width = art.w; cv.height = art.h;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(art.w, art.h);
  for (let i = 0; i < art.data.length; i++) { const v = art.data[i]; if (v < 0) continue; img.data[i * 4] = v >> 16 & 255; img.data[i * 4 + 1] = v >> 8 & 255; img.data[i * 4 + 2] = v & 255; img.data[i * 4 + 3] = 255; }
  cv.art = art; ctx.putImageData(img, 0, 0); return cv;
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
const ACTS = [['play', '연주', 'Z'], ['cheer', '락 사인', 'X'], ['sit', '앉기', 'C'], ['dive', '다이빙', 'V'], ['mosh', '모싱', 'B'], ['slam', '슬램', 'N'], ['dance', '춤', 'M'], ['hop', '점프', 'Space']], EFFECTS = [['fire', '불꽃', '1'], ['smoke', '연막', '2'], ['paper', '꽃가루', '3'], ['wall', '월 오브 데스', '4'], ['pit', '모쉬핏', '5'], ['disco', '다 같이 춤', '6']];
/* 게시판과 소개는 부원만 본다 */
const placesFor = guest => Core.PLACES.filter(([k]) => !guest || k === 'stage' || k === 'club');
const stageHTML = guest => `<div class="tb${guest ? ' few' : ''}"><h1 class="ttl">놀이터</h1><div class="seg pl-where" role="group" aria-label="볼 곳">${placesFor(guest).map(([k, t]) => `<button type="button" data-pl="${k}" aria-pressed="false">${t.replace('냉동 ', '<span class="cut">냉동 </span>')}<i></i></button>`).join('')}</div><span class="sp"></span>${guest ? '' : '<select id="plSong" aria-label="합주할 곡"></select>'}<button type="button" class="btn ghost" data-pl="sound" id="plSound" aria-pressed="false">소리 켜기</button><button type="button" class="btn ghost" data-act="playgame"><span class="w">리듬 </span>게임</button>${guest ? '' : `<button type="button" class="btn ghost" data-act="playphoto">사진</button><button type="button" class="btn ghost" data-act="playshelf">만들기</button><button type="button" class="btn" data-act="playedit" id="plEdit" hidden>꾸미기</button>`}</div>
  <div class="pl-stage" id="plStage"><canvas id="plCanvas" role="img" aria-label="놀이터 무대"></canvas><div class="pl-over" id="plOver"><p class="pl-now" id="plNow" hidden></p></div></div>
  <div class="pl-bar" id="plBar"></div>`;
const JAM = ['악기를 누르거나 가까이에서 E를 누르면 그 악기로 연주합니다. 문으로 걸어 올라가면 무대입니다.', '악기를 누르면 걸어가서 연주합니다. 바닥을 누르면 그리로 갑니다.'], HIT = { drum: ['숫자 자판으로도 칩니다.', '북을 누르면 칩니다.'], tune: ['숫자 자판으로도 칩니다. Shift를 같이 누르면 샵이고, 점은 지금 곡에 어울리는 음입니다.', '검은 건반은 샵이고, 점은 지금 곡에 어울리는 음입니다.'] };
/* 게스트도 말하기와 꾸미기만 빼고 같이 논다. 자리를 잡기 전에는 왜 못 움직이는지만 적는다 */
const WAIT = { wait: '들어가는 중입니다.', full: '지금은 게스트 자리가 다 찼습니다. 자리가 나면 들어갑니다.', offline: '연결하지 못했습니다. 조금 뒤에도 그대로면 새로고침해 주세요.' };
const ROOM_BAR = { board: [['write', '글 남기기', 'btn'], ['read', '모두 보기', 'btn ghost']], intro: [['mycard', '내 소개 적기', 'btn']], ice: [] };
const HOW = { club: JAM, board: ['붙은 글을 누르거나 가까이에서 E를 누르면 읽고 댓글을 답니다. 왼쪽 끝으로 가면 소개, 오른쪽 끝으로 가면 무대입니다.', '붙은 글을 누르면 읽고 댓글을 답니다. 옆으로 넘기면 지난 글이 보입니다.'], intro: ['액자를 누르거나 가까이에서 E를 누르면 그 사람의 소개를 봅니다. 흰 종이가 꽂힌 액자는 소개를 적은 사람입니다. 왼쪽 끝으로 가면 냉동 창고입니다.', '액자를 누르면 그 사람의 소개를 봅니다. 흰 종이가 꽂힌 액자는 소개를 적은 사람입니다.'],
  ice: ['지금 활동하지 않는 부원이 기수별로 얼어 있습니다. 캡슐을 누르거나 가까이에서 E를 누르면 소개를 보고 적습니다. 물음표는 이름을 모르는 자리입니다.', '지금 활동하지 않는 부원이 기수별로 얼어 있습니다. 캡슐을 누르면 소개를 보고 적습니다. 물음표는 이름을 모르는 자리입니다.'] };
const barHTML = (mine, touch, view, guest) => {
  const room = ROOM_BAR[view] ? `<div class="pl-room">${view === 'ice' ? '<select id="plGen" aria-label="기수로 가기"></select>' : ''}${ROOM_BAR[view].map(([k, t, c]) => `<button type="button" class="${c}" data-pl="${k}">${t}</button>`).join('')}</div>` : '';
  const key = k => (touch ? '' : `<kbd>${k}</kbd>`), row = (l, name) => `<div class="pl-acts" role="group" aria-label="${name}">${l.map(([k, t, h]) => `<button type="button" class="btn ghost" data-pl="${k}">${t}${key(h)}</button>`).join('')}</div>`, what = guest ? '내 캐릭터는' : '캐릭터와 소품은';
  if (!mine) return guest ? '<p class="pl-how" role="status"></p>' : `${room}<button type="button" class="btn${room ? ' ghost' : ''}" data-act="playmake">내 캐릭터 고르기</button><p class="pl-how">이름을 고르면 내 캐릭터로 걸어 다니며 연주하고 말할 수 있습니다.</p>`;
  const say = guest ? '' : `<div class="pl-say"><input type="text" id="plSay" maxlength="${Core.SAY_MAX}" placeholder="하고 싶은 말 (게스트도 봄)" aria-label="하고 싶은 말. 게스트에게도 보입니다" autocomplete="off" enterkeyhint="send"><button type="button" class="btn" data-pl="say">말하기${key('Enter')}</button></div>`;
  return `${room}${say}${row(HOW[view] ? ACTS.filter(([k]) => k !== 'dive') : ACTS, '동작')}${HOW[view] ? '' : row(EFFECTS, '다 같이 하는 것')}<p class="pl-how"${guest ? ' role="status"' : ''}>${HOW[view] ? HOW[view][touch ? 1 : 0] : touch ? `바닥을 누르면 걸어가고, 표지판을 누르면 옆방으로 갑니다. ${what} 끌어서 옮깁니다.` : `방향키로 걷고, ${guest ? '양옆 끝으로 가거나 표지판을 누르면 동방입니다' : '왼쪽 끝으로 가면 게시판, 오른쪽 끝으로 가면 동방입니다'}. ${what} 마우스로 끌어 옮깁니다.`}</p>`;
};

/* ---------------- 무대 ---------------- */
const KITS = Object.keys(Art.GEAR), kitOf = c => KITS[c.seed % KITS.length];   // 게스트가 연주하면 드는 악기
export function createStage(cb) {
  const people = new Map(), items = new Map(), keys = new Set(), props = Art.drawProps().map(o => ({ ...o, cv: null })), signs = {}, band = Sound.createBand(), $ = id => root?.querySelector('#' + id);
  let me = '', root = null, stage, cv, ctx, over, W = 0, H = 0, dpr = 1, s = 1, raf = 0, timer = 0, last = 0, drag = null, seen = null, barMine = null, cam = { x: 0, y: 0, follow: true, set: false }, art = null, clock = '', off = [], mark = null;
  let shelf = new Map(), shelfRaw = null, song = songById('', shelf), songId = '', crew = '', full = false, fx = null, fxText, led = { text: '', strip: null, say: '' }, picked = '', pickEl = null, posing = false, pit = null, stay = 0, parts = 0, call = null, jolt = 0, loud = cb.pref('sound') === 'on';
  let view = 'stage', club = { list: [], board: [] }, minute = 0, met = '', beating = false;                 // 보고 있는 곳, 동방의 지금 일정
  let hover = null, aim = null, useEl = null, meow = -1e9, padEl = null, pads = [], whites = [], padKey = '', padH = 0, sparks = [], heard = null, count = -1, handAt = -1e9;   // 동방의 물건과 손으로 치기
  let roll = '', homes = new Map(), left = null, pushing = 0;                                              // 부원이 처음 서는 자리, 걸어 나간 자리, 끝에서 더 걸은 시간
  let cued, cueAt = -1e9, cueKind = '', openedAt = -1e9, tagH = 0;                                                                    // 게스트가 누른 효과
  let frozen = [], shelf2 = Core.hangUp([], Core.SHELF), coldKey = '', iceCame = false;                                   // 냉동 창고의 선반
  let intros = {}, hang = Core.hangUp([]), hangKey = '';                                                // 소개 방의 벽
  const cues = new Set();
  let toned = '', toneAt = -1e9;                                                                        // 저절로 나오는 파트의 소리, 소리를 고르는 줄이 나오거나 들어간 때
  let note = '';                                                                                        // 게스트가 아직 못 들어온 까닭
  const guest = !!cb.guest, flat = () => !!Core.FLAT[view], hung = () => view === 'board' || view === 'intro' || view === 'ice', serverNow = () => cb.now?.() ?? Date.now(), fingers = new Map(), post = Core.paced(([path, text]) => cb.send(path, text));

  const HALL = Core.ROOMS.stage, outside = x => (x < Core.MID ? HALL.x - 30 : HALL.x + HALL.w + 30), kinds = [], extras = Core.CROWD.map((home, i) => ({ i, home, extra: true, seed: Core.hash('extra' + i), x: outside(home.x), y: home.y, dir: 'r', hopAt: -1e9, moving: false, get kind() { return kinds[i % Art.EXTRA_KINDS] ||= { look: Art.extraLook(i % Art.EXTRA_KINDS), frames: new Map() }; }, get look() { return this.kind.look; }, get frames() { return this.kind.frames; }, tall: 34 }));
  const here = o => o.x > HALL.x - 24 && o.x < HALL.x + HALL.w + 24;
  /* 지금 맞춰 움직일 음악. 월 오브 데스처럼 다 같이 하는 동안에는 그때 나오는 음악의 박을 센다 */
  const tune = () => (pit ? Sound.SCENES[pit.kind] : song), beatAt = () => Math.max(0, Sound.clockNow() - (pit ? performance.timeOrigin + pit.at : 0)), stepNow = () => Sound.stepAt(tune(), beatAt());

  /* ---- 들어오는 것 ---- */
  const mine = () => { const c = people.get(me); return c?.guest ? undefined : c; }, ownOf = look => (look.inst === 'my' ? shelf.get(look.shape)?.art || null : null);
  const body = o => ({ x: 0, y: 0, dir: 'r', where: 'stage', sent: [], sentAt: 0, at: undefined, last: undefined, fresh: true, ...o }), person = (mid, o) => body({ mid, key: 'at/' + mid, act: 'idle', hop: 0, hopAt: -1e9, seen: 0, to: null, seed: Core.hash(mid), ...o });
  /* 지금 보는 곳에 있는 사람. 드나드는 중이면 문까지 걷는 동안은 아직 보인다 */
  const inView = c => (c.pass ? c.pass.where : c.where) === view, folk = () => [...people.values()].filter(inView), staying = where => [...people.values()].filter(c => c.where === where && !(c.guest && c.pass?.out));
  const wearing = c => c.wear || c.look, setLook = (c, look) => { const idle = Art.drawFrame(look, 'idle', 0), top = idle.data.findIndex(v => v >= 0); c.look = look; c.wear = null; c.frames = new Map(); c.tall = FEET - Math.floor(top / idle.w); };
  const gone = c => { release(c); c.tag?.remove(); c.bub?.remove(); people.delete(c.mid); if (drag?.o === c) drag = null; };
  /* 명부에 있는 사람은 모두 나온다. 꾸미지 않은 사람은 이름표에서 정해진 모습으로 제 세션의 악기를 든다(parts) */
  function update({ looks = {}, at = {}, say = {}, tone: tones = {}, art: made = {}, put = {}, show = {}, names = {}, parts: roles = {}, gens = {}, intro = {}, ice = null, came: got = {}, visitors = {}, cue = '', me: who = '', next = '', note: why = '' }) {
    note = why; intros = intro || {}; if (who !== me) { me = who; cam.follow = true; keys.clear(); }
    if (made !== shelfRaw) { shelfRaw = made; shelf = readShelf(made); for (const c of people.values()) if (c.look?.inst === 'my') c.frames = new Map(); }
    const list = Object.keys(names).map(id => ({ id, part: roles[id] || '' })), ids = JSON.stringify(list); if (ids !== roll) { roll = ids; homes = Core.homes(list); }
    if (!guest) { const order = (cb.order?.() || list.map(o => o.id)).filter(id => id in names).map(id => ({ id, gen: gens[id] })), key = JSON.stringify(order); if (key !== hangKey) { hangKey = key; hang = Core.hangUp(order); if (hang.w !== Core.ROOMS.intro.w) resize(); if (art) art.intro = null; signs.intro = null; } chill(got.ice ? ice : null, names, gens); }   // 자리를 읽기 전에 방의 너비부터 정한다
    for (const mid of Object.keys(names)) {
      let c = people.get(mid); const own = Art.parseLook(looks[mid]), text = own ? looks[mid] : 'plain ' + (roles[mid] || '');
      if (c?.text !== text) {
        const look = own || Art.plainLook(Core.hash(mid), roles[mid]);
        if (!c) { c = person(mid); people.set(mid, c); } c.text = text; c.guest = false; setLook(c, look);
      }
      c.name = names[mid];
    }
    /* 링크 없이 구경하러 온 사람. 이름이 없고 흑백이다 */
    for (const [id, text] of Object.entries(visitors)) { const mid = 'guest:' + id; if (people.has(mid) || !Core.parseAt(text)) continue; const c = person(mid, { visitor: true, name: '게스트' }); people.set(mid, c); setLook(c, Art.extraLook(c.seed % Art.EXTRA_KINDS)); }
    for (const [mid, c] of people) if (c.visitor ? !(mid.slice(6) in visitors) : !c.guest && !(mid in names)) gone(c);
    for (const [id, text] of Object.entries(put || {})) {
      const x = shelf.get(id), p = Core.parsePut(text); if (x?.kind !== 'prop' || !p) continue;
      let o = items.get(id); if (!o) { o = body({ id, key: 'put/' + id, item: true }); items.set(id, o); }
      if (o.px !== x.px) { o.px = x.px; o.art = x.art; o.cv = toCanvas(x.art); } o.name = x.name; o.by = x.by;
      if (o.at !== text) { o.at = text; if (!echo(o, text) && !(drag?.o === o && drag.on)) Object.assign(o, p, { last: text }); } o.fresh = false;
    }
    for (const id of items.keys()) if (!put?.[id] || shelf.get(id)?.kind !== 'prop') { items.delete(id); if (picked === id) pick(''); if (drag?.o?.id === id) drag = null; }
    const now = Date.now();
    for (const c of people.values()) { const spot = c.visitor ? visitors[c.mid.slice(6)] : at[c.mid]; if (c.at !== spot) { c.at = spot; arrive(c, spot); } c.idler = !spot; c.say = Core.liveSay(say[c.mid], now); }
    for (const c of people.values()) c.tone = c.guest || c.visitor ? {} : Sound.parseTone(tones?.[c.mid]);   // 고른 악기 소리. 게스트는 고르지 않는다
    if (show.song !== songId) songId = show.song || ''; whereabouts(now);
    if (!mine()) met = ''; else if (met !== me) { met = me; if (!hung()) turn(mine().where); }                     // 처음 열거나 캐릭터를 만들었을 때는 내 캐릭터가 있는 곳을 보여 준다. 게시판이나 소개를 읽던 중이면 그대로 둔다
    const early = performance.now() - openedAt < 3000;   // 막 열었을 때 오는 것에는 자리를 비운 사이의 지난 일이 섞여 있다
    if (show.fx !== fxText) { const first = early || fxText === undefined; fxText = show.fx ?? null; burst(show.fx, first); }
    if (cue !== cued) { const first = early || cued === undefined; cued = cue; if (cue && !cues.has(cue)) { cues.add(cue); if (!pit) { const kind = burst(cue, first); if (kind || !first) { cueAt = performance.now(); cueKind = kind; } } } }   // 게스트가 누른 것은 부원이 벌인 판을 끊지 않는다. 규칙이 돌려보내면 앞의 것이 다시 오므로 한 번 본 것은 넘긴다
    led.say = next; refresh();
  }
  /* 명부가 바뀌면 소개 방의 너비가 달라진다. 안에 있던 사람과 소품을 새 벽 안으로 옮긴다 */
  function resize(where = 'intro') {
    Core.widen(where === 'ice' ? shelf2.w : hang.w, where); for (const c of people.values()) if (c.where === where) { Object.assign(c, Core.spot(c.x, c.y, where)); if (c.to) Object.assign(c.to, Core.spot(c.to.x, c.to.y, where)); }
    for (const o of items.values()) if (o.where === where) Object.assign(o, Core.place(o.x, o.y, where));
  }
  /* 냉동 창고에 누가 있나. 명부에 들어온 사람은 빠진다. 사람이 달라졌을 때만 선반을 다시 짠다 */
  function chill(ice, names, gens) {
    iceCame = !!ice;     frozen = Core.frozenOf(ice, Object.keys(names).map(id => ({ id, gen: gens[id], name: names[id] }))); const key = frozen.map(o => o.id + o.gen).join(); if (key === coldKey) return; coldKey = key;
    shelf2 = Core.hangUp(frozen, Core.SHELF); if (shelf2.w !== Core.ROOMS.ice.w) resize('ice'); if (art) art.ice = null; signs.ice = null;
  }
  /* 다 같이 하는 것을 벌인다. 처음 받은 것은 방금 누른 것일 때만, 남들과 박자가 맞게 지나간 만큼 건너뛰고 시작한다. 폰이 자다가 깨면 한참 지난 것이 올 수 있어서 일 분이 넘은 것도 넘긴다. 시계가 틀린 기기가 있어서 때는 서버의 시각으로 적고 잰다 */
  function burst(text, first) {
    const f = Core.parseFx(text), age = f ? serverNow() - f.ts : 0; if (!f || view !== 'stage' || Math.abs(age) >= (first ? 4000 : 60e3)) return ''; if (Core.PIT[f.kind]) gather(f.kind, first ? Math.max(0, age) : 0); else { fx = { kind: f.kind, at: performance.now() }; if (band.on) band.peek(f.kind, 0); } return f.kind;
  }
  const refresh = () => { if (art?.intro && art.intro.key !== introKey()) art.intro = null; if (art?.ice) { const by = new Map(frozen.map(o => [o.id, o])); for (const r of art.ice.racks) r.list = r.ids.map(id => by.get(id)); } if (root) { labels(); bar(); songs(); wake(); } };

  /* ---- 무대와 동방 ---- */
  /* 누가 어디에 있나. 동방에는 지금 시간표에 잡힌 사람이 있다. 새 소식이 오거나 벽시계가 바뀔 때마다 다시 본다 */
  function whereabouts(now = Date.now()) {
    club = cb.club?.(now) || club; minute = Math.floor(now / 60e3); let wait = 0; const part = c => { const k = c?.look && !c.guest ? Art.soundOf(c.look, ownOf(c.look)) : ''; return Core.SEATS[k] ? k : ''; };
    const seats = Core.seatsFor(club.list.map(o => ({ ...o, part: o.part || part(people.get(o.id)) }))), acts = new Map(club.list.map(o => [o.id, o]));
    for (const o of club.list) { let c = people.get(o.id); const k = seats.get(o.id).part; if (!c) { c = person(o.id, { guest: true }); people.set(o.id, c); } if (!c.guest) continue; c.name = o.name; if (c.kind !== k) { c.kind = k; setLook(c, Art.plainLook(c.seed || 1, k)); } }   // 캐릭터가 없어도 와 있는 사람은 보인다
    for (const c of [...people.values()]) {
      const slot = acts.get(c.mid), at = seats.get(c.mid), a = Core.parseAt(c.last), w = c.visitor ? { where: a?.where || 'stage' } : Core.whereIs(a, slot, now, club.ended?.[c.mid]), now0 = c.fresh; c.fresh = false;
      if (w.seat) { const key = slot.s + at.part; if (c.seat !== key) { c.seat = key; c.part = at.part; travel(c, 'club', at, at.dir, slot.act || 'play', now0, wait); wait += 420; } }
      else if (c.guest) { c.seat = ''; if (inView(c) && !c.pass && root) travel(c, 'stage', c, 'r', 'idle', false, wait += 260); else if (!c.pass) gone(c); }
      else { c.seat = ''; if (now0 || w.where !== c.where) { const to = a?.where === w.where ? a : { ...homes.get(c.mid), act: 'idle' }; travel(c, w.where, to, to.dir, Core.POSES.includes(to.act) ? to.act : 'idle', now0, wait); if (a?.where === w.where) c.hop = a.hop; } }
      dress(c);
    }
    tuneIn(); giveWay(acts, seats);
  }
  /* 오늘 맡은 파트의 악기를 든다. 일정이 없으면 서 있는 자리에 딸린 악기를 들고, 걷거나 멈추면 다시 제 악기다. 게스트는 연주할 때만 하나를 든다 */
  function dress(c) {
    if (!c.look) return; const k = c.seat ? (c.part === 'sit' ? '' : c.part) : c.pass || c.to || c.moving || c.held || drag?.o === c && drag.on ? '' : Core.holds(c) || (c.visitor && c.act === 'play' ? kitOf(c) : ''), other = k && Art.soundOf(c.look, ownOf(c.look)) !== k;
    if (!!c.wear !== !!other || other && c.wear.inst !== Art.GEAR[k][0]) { c.wear = other ? { ...c.look, inst: Art.GEAR[k][0], shape: Art.GEAR[k][1] } : null; c.frames = new Map(); }
  }
  /* 한 악기에 둘이 서지 않게 한다. 누구의 화면에서나 저장된 자리로 똑같이 셈하고, 옮긴 자리는 본인의 화면만 알린다 */
  function giveWay(acts, seats) {
    const l = staying('club').filter(c => !c.guest || c.seat).map(c => { const a = c.seat ? seats.get(c.mid) : Core.parseAt(c.last) || c; return { id: c.mid, x: a.x, y: a.y, dir: a.dir, act: c.seat ? acts.get(c.mid).act || 'play' : a.act, when: a.when, due: !!c.seat, guest: !!c.visitor }; });
    const out = Core.giveWay(l); for (const o of l) { const c = people.get(o.id); if (!c.aside || out.has(o.id)) continue; if (c.aside === c.last && !o.due && o.id !== me) travel(c, 'club', o, o.dir, Core.POSES.includes(o.act) ? o.act : 'idle', !root); c.aside = ''; }   // 비킬 까닭이 없어지면 저장된 자리로 돌아간다. 이제 막 연 화면에는 거기에 있다
    let moved = null, again = null; for (const [id, to] of out) { const c = people.get(id), at = c.to || c, { act } = l.find(o => o.id === id); if (drag?.o === c && drag.on || Math.hypot(at.x - to.x, at.y - to.y) < 1) continue; if (id === me && c.then && view === 'club') { again = c.then; continue; } travel(c, 'club', to, to.dir, act, !root); c.aside = c.last; if (id === me) moved = { c, to, act }; }
    if (again?.o) use(again.o); else if (again) enter(again);                                          // 악기로 가는 사이에 남이 먼저 잡았으면, 비켜서는 대신 같은 파트의 다음 자리로 간다
    if (moved) { const { c, to, act } = moved, { dir } = c; c.dir = to.dir; push(c, act, to); c.dir = dir; }   // 알리면 새 소식으로 돌아와 여기를 다시 지나므로 맨 끝에 한다
  }
  /* 다른 곳으로 옮긴다. 보고 있는 곳이면 문으로 걸어 나가거나 걸어 들어온다 */
  const LINE = Core.PLACES.map(([k]) => k), gate = (where, other, p, c) => { if (where === 'club') return Core.CLUB.door; const r = Core.roomOf(where); return { x: c.visitor ? outside(p.x) : LINE.indexOf(other) < LINE.indexOf(where) ? r.x - 30 : r.x + r.w + 30, y: p.y }; };   // 옆방에 붙은 쪽으로 드나든다. 게스트에게는 무대의 양옆이 모두 동방이다
  function travel(c, where, to, dir, act, instant, wait = 0) {
    const from = c.where, seen = root && !instant && inView(c); quit(c); release(c); const here = { x: c.x, y: c.y }; Object.assign(c, { where, to: null, then: null, goal: '', pass: null, dive: null, slam: null, bump: null, leap: null, held: false });
    if (from === where && seen) { Object.assign(c, { to: { x: to.x, y: to.y }, end: dir, act: 'idle', goal: act, rush: false }); wake(); return; }
    const goal = { x: to.x, y: to.y }; if (root && !instant && from !== where && (seen || where === view)) { const [a, b] = seen ? [here, gate(from, where, here, c)] : [Core.hurry(gate(where, from, goal, c), goal, where, 400), goal]; if (seen) b.x = Core.hurry(b, a, from, 400).x; c.pass = { where: view, from: a, to: b, out: seen, at: performance.now() + wait, ms: Math.max(Math.abs(b.x - a.x) / Core.SPEED.x, Math.abs(b.y - a.y) / Core.SPEED.y) * 1000 + 1 }; wake(); }
    Object.assign(c, goal, { dir, act });
  }
  const passAt = (c, now) => { const { from, to, at, ms } = c.pass, t = Math.max(0, Math.min(1, (now - at) / ms)); return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }; };
  /* 보는 곳을 바꾼다 */
  function turn(where) {
    if (where === view || !Core.ROOMS[where] || guest && !placesFor(true).some(([k]) => k === where)) return; if (pit) { for (const [o, p] of pit.cast) if (o.extra) Object.assign(o, p.back); pit = null; band.cut(); }
    view = where; if (where === 'board' && art) art.board = null; cv?.setAttribute('aria-label', view === 'stage' ? '놀이터 무대' : NAME[view]); keys.clear(); drag = mark = fx = null; for (const c of [...people.values()]) if (c.pass) { if (c.guest && c.pass.out) gone(c); else c.pass = null; }
    pick(''); cam = { x: 0, y: 0, follow: true, set: false }; if (root) s = Core.zoomFor(W / dpr, H / dpr, dpr, view); tuneIn(); refresh();
  }
  /* 걸어서 건너간다. 무대로 돌아올 때는 나갔던 자리로 들어온다. 게시판을 거쳐 왔으면 게시판 쪽이다 */
  function cross(to) { const c = mine(); if (!c || !to) return; const from = { x: c.x, y: c.y }, was = c.where; if (was === 'board' && left?.x > Core.MID) left = null; turn(to); hero(); if (was === 'stage') left = from; wake(); }
  /* 내 캐릭터가 다른 곳에 있으면, 움직이는 순간 지금 보는 곳으로 들어온다 */
  const gaze = () => view === 'ice' && cam.set && !cam.follow ? cam.x + W / s / 2 : null;   // 창고를 끌어서 멀리 보고 있으면 그 가운데
  function hero() {
    const c = mine(); if (!c) return c; if (c.pass) { const p = passAt(c, performance.now()), stay = c.pass.where === c.where; c.pass = null; if (stay) Object.assign(c, Core.spot(p.x, p.y, view), { act: 'idle' }); } if (c.where === view) return c;
    const at = gaze(), p = at !== null ? Core.spot(at, 178, view) : view === 'stage' && left || Core.entry(view, c.where, c.y); left = null; quit(c); release(c); Object.assign(c, { where: view, x: p.x, y: p.y, dir: p.x < Core.MID ? 'r' : 'l', act: 'idle', goal: '', seat: '', to: null, then: null, held: false, dive: null, slam: null, bump: null }); if (c.wear) { c.wear = null; c.frames = new Map(); } cam.follow = true; if (view === 'club') doorAt = performance.now(); push(c); labels(); return c;   // 알리기 전에 다른 소식이 오면 옛 자리로 되돌아가므로 바로 알린다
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
    if (a.act === 'dive') { jump(c, a, a.y !== Core.DIVE.flop); return; }
    if (c.dive && (a.act === 'slam' || a.act === 'bump')) { c.dive.next = a; return; }
    if (a.act === 'slam' || a.act === 'bump') { c.to = null; c.held = false; if (a.act === 'slam') c.dir = a.dir; c[a.act] = { from: { x: c.x, y: c.y }, to: { x: a.x, y: a.y }, at: now, hit: new Set() }; return; }
    if (a.hop !== c.hop) { c.hop = a.hop; c.hopAt = now; }
    c.held = a.act === 'held'; c.seen = now; if (Core.POSES.includes(a.act)) c.act = a.act; if (c.dive) { c.dive.next = a; return; }   // 아직 날고 있으면 내린 다음에 간다. 버리면 이 화면에서만 엉뚱한 데 서 있는다
    c.rush = a.act === 'walk' || a.act === 'held'; c.end = a.dir; c.to = { x: a.x, y: a.y }; if (!c.dive) c.x = Core.hurry(c, c.to, c.where).x;
  }

  /* ---- 내보내는 것 ---- */
  function push(o, act = o.act, p = o.to || o) {
    if (guest && o.mid !== me) return;                                // 게스트는 제 자리만 적는다
    const text = o.item ? Core.formatPut(o) : Core.formatAt({ x: p.x, y: p.y, dir: o.dir, act, hop: o.hop, where: o.where, when: Date.now() }); if (text === o.last || o.guest) return;
    o.last = text; o.sent.push({ text, t: performance.now() }); o.sentAt = performance.now(); cb.send(o.key, text);
  }
  const stream = (o, act, now) => { if (now - o.sentAt >= STREAM_MS) push(o, act, o); };
  function hop(c) { if (!c || c.dive || c.pass) return; quit(c); if (c.act === 'sit') c.act = 'idle'; c.hopAt = performance.now(); c.hop = (c.hop + 1) % 10; push(c); bar(); wake(); }
  function perform(act) {
    const was = mine()?.where, c = hero(); if (!c || c.dive) return; quit(c); c.goal = ''; if (act === 'play' && c.act !== act && cb.pref('sound') !== 'off') { loud = true; band.start(); }   // 연주를 누른 것이 소리를 허락한 것이다. 한 번 껐으면 그대로 둔다
    if (was !== view) { enter(act); return; }                                                        // 막 들어왔으면 문 앞을 비켜서 자리를 잡은 다음에 한다
    c.act = c.act === act ? 'idle' : act; push(c); crowd(); bar(); wake();
  }
  const rival = o => guest || !o.visitor;                             // 부원은 게스트가 있어도 제자리를 잡는다. 겹치면 게스트가 비킨다(Core.giveWay)
  /* 들어와서 설 자리. 동방에서 연주하면 내 악기 자리로 간다 */
  function standFor(c, act) { const others = folk().filter(o => o !== c && rival(o)), free = view === 'club' && act === 'play' && (Core.SEATS[c.visitor ? kitOf(c) : Art.soundOf(c.look, ownOf(c.look))] || []).find(([x, y]) => !others.some(o => Math.abs(o.x - x) < 20 && Math.abs(o.y - y) < 12)); return free ? { x: free[0], y: free[1], dir: free[2] } : view === 'club' ? Core.clearSpot(c.mid, others) : view === 'ice' ? { x: c.x + (c.x > Core.SHELF.right - 80 ? [-60, -100, -140, -180].find(d => !others.some(o => o.where === view && Math.hypot(o.x - c.x - d, o.y - c.y) < 24)) ?? -60 : 0), y: c.y } : Core.freeSpot(c.mid, others, view); }
  function enter(act) { const c = mine(); goTo(standFor(c, act)); c.then = act; }
  function goTo(p) { const at = gaze(), c = hero(); if (!c || c.dive) return; quit(c); c.to = Core.spot(p.x, p.y, view); if (view === 'ice' && Math.abs(c.to.x - c.x) > W / s) c.x = Core.spot(at ?? cam.x + W / s / 2, c.y, view).x; c.rush = false; c.held = false; c.end = p.dir || null; c.then = null; c.goal = ''; if (c.act === 'sit') { c.act = 'idle'; bar(); } mark = { ...c.to, at: performance.now() }; cam.follow = true; if (Math.abs(c.to.x - c.x) > 1) c.dir = c.to.x < c.x ? 'l' : 'r'; push(c); wake(); }
  /* told: 다른 화면에서 뛴 사람이면, 그 화면에서 받아 주었는지 */
  function jump(c, to, told) {
    release(c); const crew = told === false ? [] : Core.crewFor(Core.diveSpot(to.x), [...folk(), ...extras.filter(here)].filter(o => o !== c && !(o.mid === me && keys.size) && !o.dive && !o.carry && !o.pass && !o.slam && !o.bump && !o.held && !o.to && !pit?.cast.has(o) && !Core.onStage(o.y) && o.act !== 'play' && drag?.o !== o), told ? 1 : 2), surf = told ?? crew.length > 0, spot = Core.diveSpot(to.x, surf);
    c.to = null; c.held = false; c.act = 'idle'; c.dir = Core.surfWay(spot.x) < 0 ? 'l' : 'r'; c.dive = { from: { x: c.x, y: c.y }, to: spot, surf, at: performance.now() }; for (const { o, slot } of crew) o.carry = { d: c.dive, slot }; if (band.on) band.peek('dash', 0); wake();
  }
  /* 뛰던 사람이 사라지거나 다른 데로 갔다. 받던 사람들은 제자리로 돌아간다 */
  function release(c) { const d = c.dive; if (!d) return; for (const o of [...people.values(), ...extras]) if (o.carry?.d === d) { const home = { x: o.x, y: o.y }; quit(o); if (!o.extra) Object.assign(o, { to: home, rush: false, end: null }); } }
  /* 내려선다. 내가 뛴 것이면 빈자리를 골라 알린다 */
  function land(c, now) {
    const { surf, to, next } = c.dive; c.dive = null; Object.assign(c, surf ? Core.surfEnd(to) : to); if (!surf) c.hopAt = now;
    if (c.mid !== me) { if (next) Object.assign(c, { to: { x: next.x, y: next.y }, end: next.dir, rush: false }); return; }
    const p = surf ? Core.landSpot(c, folk().filter(o => o !== c)) : c; if (Math.abs(p.x - c.x) > 1) c.to = p; push(c, 'idle', p);
  }
  /* 무대 끝에서 뛴다. 객석이나 무대 안쪽에 있으면 먼저 끝까지 달려간다 */
  function dive() { if (view !== 'stage') return; const c = hero(); if (!c || c.dive) return; quit(c); if (!Core.onStage(c.y) || c.y < Core.FLOOR.lip - 16) { goTo({ x: c.x, y: Core.FLOOR.lip }); Object.assign(c, { then: 'dive', rush: 1.7 }); return; } jump(c, { x: c.x }); push(c, 'dive', c.dive.to); bar(); }
  function effect(kind) { if (view !== 'stage' || guest && (!mine() || pit || performance.now() - cueAt < (cueKind === 'disco' ? 15900 : Core.PIT[cueKind] ? 11300 : 2800))) return; if (Core.PIT[kind] && cb.pref('sound') !== 'off') { loud = true; band.start(); bar(); } cb.send('show/fx', Core.formatFx(kind, serverNow(), Math.floor(Math.random() * 1e5))); }   // 다 같이 하는 것은 음악이 반이다

  /* 슬램: 몸을 던지고, 부딪힌 사람은 밀어낸다. 누가 부딪혔는지는 던진 쪽의 화면에서 정한다 */
  function slam() {
    const c = hero(), now = performance.now(); if (!c || c.dive || now - (c.slamAt || -1e9) < Core.SLAM.wait) return; quit(c); c.goal = ''; if (c.act === 'sit') c.act = 'idle'; c.to = null; c.slamAt = now; const to = Core.slamSpot(c);
    c.slam = { from: { x: c.x, y: c.y }, to, at: now, hit: new Set(), own: true }; push(c, 'slam', to); if (band.on) band.peek('dash', 0); bar(); wake();
  }
  /* 게스트가 던지거나 맞은 것은 자리를 바꾸지 않는다. 화면마다 넘어졌다가 일어나 제자리로 돌아간다 */
  function crash(c, now, own) {
    const light = o => !o.extra && !!(c.visitor || o.visitor);
    const seenAt = o => { const p = pit?.cast.get(o), at = p ? Core.pitAt(pit.kind, now - pit.at, p) : o; return { o, x: at.x, y: at.y }; };   // 다 같이 하는 동안에는 저장된 자리가 아니라 보이는 자리에서 부딪힌다
    for (const { o } of Core.slamHits(c, [...folk(), ...(own && view === 'stage' ? extras.filter(o => here(o) || pit?.cast.has(o)) : [])].filter(o => o !== c && (own || light(o)) && !o.dive && !o.carry && !o.bump && !o.pass && !c.slam.hit.has(o) && !(drag?.o === o && drag.on)).map(seenAt))) {
      const soft = light(o), home = pit?.cast.get(o)?.back; c.slam.hit.add(o); quit(o); const to = Core.bumpSpot(o, c.dir, o.seed); o.bump = { from: { x: o.x, y: o.y }, to, at: now, own: !o.extra && !soft, back: soft && (o.to || home || { x: o.x, y: o.y }) }; o.to = null; if (!soft) o.goal = ''; if (o.bump.own) push(o, 'bump', to); if (band.on) band.peek('thud', 0); jolt = now;
    }
  }

  /* ---- 월 오브 데스, 모쉬핏, 다 같이 춤 ---- */
  /* 무대 밑에서 연주하지 않는 사람은 모두 낀다. 춤은 무대 위에 있거나 연주하던 사람도 같이 춘다. 모자라면 관객이 달려온다 */
  function gather(kind, late = 0) {
    const now = performance.now(), start = now - late, was = pit, disco = kind === 'disco', l = folk().filter(c => (disco || !Core.onStage(c.y) && c.act !== 'play') && !c.pass && !c.dive && !c.carry && !c.slam && !(drag?.o === c && drag.on) && !(c.mid === me && keys.size)), more = extras.filter(o => !o.carry).slice(0, Math.max(0, Math.max(Core.crowdFor(parts), 26) - l.filter(c => !Core.onStage(c.y)).length));
    for (const o of extras) if (here(o) && !o.carry && !more.includes(o)) more.push(o); const all = [...l, ...more].sort((a, b) => (a.x === b.x ? a.seed - b.seed : a.x - b.x)), round = [...all].sort((a, b) => a.seed - b.seed);
    const lines = disco ? Core.danceRows(all) : [], from = o => { const p = was?.cast.get(o), at = p ? Core.pitAt(was.kind, now - was.at, p) : o; return { x: at.x, y: at.y }; };   // 하던 것이 끝나기 전에 또 벌이면 있던 데서 이어 간다
    pit = { kind, at: start, cast: new Map(all.map((o, i) => [o, { from: from(o), line: lines[i], back: o.extra ? o.home : { x: o.x, y: o.y }, seed: o.seed, k: round.indexOf(o) / all.length, side: i < all.length / 2 ? -1 : 1 }])), hit: false }; for (const o of all) { o.to = null; o.held = false; o.bump = null; }
    for (const [o, p] of was?.cast || []) if (!pit.cast.has(o)) { const at = Core.pitAt(was.kind, now - was.at, p), home = { x: o.x, y: o.y }; Object.assign(o, Core.spot(at.x, at.y)); if (!o.extra) Object.assign(o, { to: home, rush: false, end: o.dir }); }   // 이번에는 끼지 않는 사람은 있던 데서 걸어서 돌아간다
    stay = now + Core.PIT[kind] + 9000; cam.follow = true;
    band.cut({ ...Sound.SCENES[kind], from: performance.timeOrigin + start }); wake();
  }
  const carried = (o, now = performance.now()) => Core.carryAt(o.carry.d, o.carry.slot, o, now - o.carry.d.at);   // 뛰어든 사람을 받으러 간 자리. 제자리(x, y)는 그대로 둔다
  /* 끼어 있던 사람이 스스로 움직이면 그 자리에서 빠져나온다 */
  function quit(c) { const h = c.carry && carried(c); c.carry = null; if (h) Object.assign(c, Core.spot(h.x, h.y)); const p = pit?.cast.get(c); if (!p) return; const at = Core.pitAt(pit.kind, performance.now() - pit.at, p); pit.cast.delete(c); Object.assign(c, Core.spot(at.x, at.y), { dir: at.dir }); }
  /* 관객이 갈 자리. 부원이 서 있으면 옆으로 비켜 준다 */
  function aside(o) { let { x, y } = o.home; for (const c of folk()) if (!pit?.cast.has(c) && !c.dive && Math.abs(c.x - x) < 17 && Math.abs(c.y - y) < 10) x += (c.x > x ? -1 : 1) * (18 - Math.abs(c.x - x)); return { x, y }; }
  function crowdStep(now, dt) {
    if (view !== 'stage') return false; let busy = false; const want = Math.max(Core.crowdFor(parts), pit || now < stay ? 18 : 0) - inPit();
    extras.forEach((o, i) => {
      o.moving = false; if (pit?.cast.has(o)) return; if (o.carry) { busy = true; if (!carried(o, now)) o.carry = null; return; } if (o.bump) { busy = true; if (now - o.bump.at < Core.SLAM.fall) return; Object.assign(o, { x: o.bump.to.x, y: o.bump.to.y, bump: null }); }
      const to = i < want ? aside(o) : { x: outside(o.home.x), y: o.y }, dx = to.x - o.x, dy = to.y - o.y, far = Math.hypot(dx, dy); if (far < 0.8) { if (i < want && !o.moving) o.dir = o.home.x < Core.MID ? 'r' : 'l'; return; }
      const k = Math.min(1, (58 + o.seed % 30) * dt / far); o.x += dx * k; o.y += dy * k; o.moving = far > 1.6; if (Math.abs(dx) > 1) o.dir = dx < 0 ? 'l' : 'r'; busy = true;
    }); return busy;
  }
  /* 음악이 나오면 저마다 다르게 논다. 가까이에서 누가 모싱을 하거나 춤을 추면 같이 한다 */
  /* 지금 추는 춤의 동작. 다 같이 추는 동안에는 줄에서 빠져나온 사람도 그 춤에 맞춘다 */
  const steps = (c, now) => (pit?.cast.has(c) ? Core.pitAt(pit.kind, now - pit.at, pit.cast.get(c)) : still() ? { dx: 0, up: 0, dir: c.dir, pose: 0 } : pit?.kind === 'disco' ? Core.discoStep(now - pit.at, c.x) : Core.danceNow(beatAt() / Sound.stepMs(tune()), c.x));
  const inPit = () => folk().filter(c => !c.pass && !Core.onStage(c.y) && c.act !== 'play').length;
  const vibe = o => { if (still()) return 'idle'; if (folk().some(c => c.act === 'dance' && !c.moving && Math.abs(c.x - o.x) < 100 && Math.abs(c.y - o.y) < 56)) return 'dance'; if (parts < 1) return 'idle'; if (folk().some(c => c.act === 'mosh' && !c.moving && Math.abs(c.x - o.x) < 62 && Math.abs(c.y - o.y) < 34)) return 'mosh'; const v = o.seed % 5; return v < 2 ? 'bounce' : v < 4 ? 'cheer' : 'idle'; };

  /* ---- 한 걸음씩 ---- */
  function step(now, dt) {
    let busy = !!fx && now - fx.at < Core.FX[fx.kind]; if (fx && !busy) fx = null;
    if (pit) { busy = true; const ms = now - pit.at; if (pit.kind === 'wall' && !pit.hit && ms > Core.WALL.clash) { pit.hit = true; jolt = now; } if (ms >= Core.PIT[pit.kind]) { for (const [o, p] of pit.cast) if (o.extra) Object.assign(o, p.back); pit = null; band.cut(); } }
    if (crowdStep(now, dt) || now - jolt < 380) busy = true;
    sparks = sparks.filter(p => now - p.at < SPARK_MS); if (sparks.length || now - meow < Core.HOP.ms) busy = true;
    const put = (c, p) => { if (p.leap) { c.leap = { from: c.y, at: now }; c.hopAt = Math.max(c.hopAt, now - 90); } c.x = p.x; c.y = p.y; };
    if (drag?.on && drag.o?.item) { drag.o.x = drag.x; drag.o.y = drag.y; busy = true; stream(drag.o, '', now); }
    for (const c of people.values()) {
      c.moving = false; if (c.pass) { busy = true; if (now - c.pass.at >= c.pass.ms) { const { out } = c.pass; c.pass = null; if (out && c.guest) gone(c); } continue; }
      if (drag?.o === c && drag.on) { c.x = drag.x; c.y = drag.y; c.to = null; busy = true; stream(c, 'held', now); continue; }
      if (pit?.cast.has(c)) { if (c.mid === me && keys.size) quit(c); else continue; }
      if (c.carry) { busy = true; if (c.mid === me && keys.size) quit(c); else { if (!carried(c, now)) c.carry = null; continue; } }
      if (c.bump) { busy = true; if (now - c.bump.at < Core.SLAM.fall) continue; const { to, own, back } = c.bump; c.bump = null; c.x = to.x; c.y = to.y; if (own) push(c, c.act, c); else if (back && !c.to) { c.to = back; c.rush = true; } continue; }
      if (c.slam) { busy = true; const d = c.slam, t = Math.min(1, (now - d.at) / Core.SLAM.ms), k = 1 - (1 - t) ** 1.7; c.x = d.from.x + (d.to.x - d.from.x) * k; c.y = d.from.y + (d.to.y - d.from.y) * k; crash(c, now, d.own); if (t >= 1) { c.slam = null; if (d.own) push(c, c.act, c); } continue; }
      if (c.dive) { const ms = now - c.dive.at, p = Core.diveAt(c.dive, ms); c.x = p.x; c.y = p.y; busy = true; if (ms >= Core.diveLength(c.dive.surf)) land(c, now); continue; }
      const { vx, vy } = c.mid === me ? Core.velocity(keys, c.where) : { vx: 0, vy: 0 };
      if (vx || vy) { put(c, Core.walk(c, vx, vy, dt, c.where)); c.goal = ''; if (vx) c.dir = vx < 0 ? 'l' : 'r'; if (c.act === 'sit') { c.act = 'idle'; bar(); } c.moving = busy = true; c.held = false; c.to = c.then = null; const next = Core.crossing(c, vx, vy, guest); if (!next) pushing = 0; else if ((pushing += dt * 1000) >= Core.CROSS_MS) { pushing = 0; cross(next); break; } stream(c, 'walk', now); }
      else if (c.to) {
        const far = Math.hypot(c.to.x - c.x, c.to.y - c.y), p = Core.toward(c, c.to, dt, c.rush > 1 ? c.rush : c.rush ? Math.max(1.15, far / 22) : 1, c.where);
        if (Math.abs(p.dx) > 1) c.dir = p.dx < 0 ? 'l' : 'r'; put(c, p); c.moving = far > 0.6; busy = true;
        if (p.there) { c.to = null; c.moving = false; if (c.end) c.dir = c.end; if (c.goal) { c.act = c.goal; c.goal = ''; } if (c.mid === me) { mark = null; const next = c.then; c.then = null; const away = c.where !== view; if (next?.run) { const to = exitOf(next.o); if (!away || !to || to === view) next.run(); } else if (next === 'dive') { if (!away) dive(); } else if (next && c.act !== next) { if (away) { c.act = next; push(c); } else perform(next); } }   // 걷는 사이에 다른 곳을 보러 갔으면 보던 화면을 바꾸지 않는다
        }
      }
      if (c.held && !Core.stillHeld(c.seen, now)) c.held = false;
      if (c.held || now - c.hopAt < Core.HOP.ms || c.leap && now - c.leap.at < LEAP_MS) busy = true;
    }
    if (bug.step(now)) busy = true;                                  // 동방의 바퀴벌레. 밟았는지도 여기서 본다
    const seenW = W / s, seenH = (H - padH * dpr) / s, room = Core.roomOf(view), rx = Core.cameraRange(seenW, room.w, room.x), ry = view === 'club' ? Core.riseRange(H / s, seenH) : Core.cameraRange(seenH, room.h, room.y), my = mine(), c = my && inView(my) ? my : null;
    if (drag?.on && drag.o && rx[0] !== rx[1]) { const edge = drag.cx < 44 ? -1 : drag.cx > W / dpr - 44 ? 1 : 0; if (edge) { cam.x = Core.keepIn(cam.x + edge * 150 * dt, rx); hold(); } }
    else if (cam.follow && !drag?.on) { const line = c && pit?.cast.get(c)?.line, eye = line || (pit && !(c && pit.kind === 'disco') ? { x: Core.MID, y: Core.MID_PIT.y + 5 } : !c ? { x: hung() ? room.x + room.w : Core.MID, y: hung() ? room.y : room.y + room.h / 2 + 20 } : c.pass ? passAt(c, now) : c), tx = Core.keepIn(eye.x - seenW / 2, rx), ty = Core.keepIn(hung() ? eye.y + 12 - seenH : eye.y - 20 - seenH / 2, ry), k = cam.set ? 1 - Math.exp(-dt * 5) : 1; cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; if (Math.abs(tx - cam.x) + Math.abs(ty - cam.y) > 0.4) busy = true; else { cam.x = tx; cam.y = ty; } }
    if (!cam.follow || !cam.set) { cam.x = Core.keepIn(cam.x, rx); cam.y = Core.keepIn(cam.y, ry); } cam.set = true;   // 따라가는 동안에는 위에서 천천히 맞춘다. 칸이 나오고 들어갈 때 방이 한 번에 튀지 않는다
    return busy;
  }
  /* 누가 무엇을 연주하는지 세어 소리와 조명을 맞춘다 */
  function crowd() {
    const n = {}, hands = {}, onStage = view === 'stage', now = performance.now(); for (const c of folk()) { dress(c); const k = c.pass ? '' : c.act === 'play' ? Art.soundOf(wearing(c), ownOf(c.look)) : c.act === 'cheer' || c.act === 'dance' ? 'clap' : ''; if (k && k !== 'none') { n[k] = (n[k] || 0) + 1; if (c.act === 'play' && Core.byHand(c.hit, now)) hands[k] = (hands[k] || 0) + 1; } }
    voices(now);
    const key = view + JSON.stringify([n, hands]); if (key === crew) return; crew = key; parts = Sound.PARTS.filter(k => n[k]).length; full = parts >= 4 && onStage; if (!parts) delete n.clap; else if (full) n.clap ||= 1; if (view === 'club' && Sound.PARTS.reduce((a, k) => a + (n[k] || 0), 0) === 1) n.tick = 1; beating = !!n.tick; for (const k in hands) if (!(n[k] -= hands[k])) delete n[k]; band.setCrew(n); wake();   // 손으로 치는 사람의 파트는 저절로 나오지 않는다
  }
  /* 저절로 나오는 파트는 그 파트를 연주하는 사람이 고른 소리로 난다. 여럿이면 기본이 아닌 것을 고른 사람을, 그런 사람도 여럿이면 번호가 앞선 사람을 따른다. 그래야 어느 화면에서나 같게 들린다 */
  function voices(now) {
    const k = {}, by = {}; for (const c of folk()) { if (c.pass || c.act !== 'play' || Core.byHand(c.hit, now)) continue; const part = Art.soundOf(wearing(c), ownOf(c.look)); if (c.tone?.[part] && !(by[part] < c.mid)) { by[part] = c.mid; k[part] = c.tone[part]; } }
    const text = Sound.formatTone(k); if (text !== toned) { toned = text; band.setKinds(k); }
  }
  /* 머리 위로 지나가는 사람이 있으면 옆에서도 손을 든다 */
  const caught = c => c.act !== 'play' && folk().some(o => { if (!o.dive?.surf || o === c) return false; const p = Core.diveAt(o.dive, performance.now() - o.dive.at); return p.held && p.flat && Math.abs(p.x - c.x) <= Core.DIVE.near[0] && Math.abs(p.y - c.y) <= Core.DIVE.near[1]; });
  const doing = (c, now) => (c.pass ? (now < c.pass.at ? 'idle' : 'walk') : pit?.cast.has(c) ? Core.pitAt(pit.kind, now - pit.at, pit.cast.get(c)).act : c.bump ? 'held' : c.slam ? 'slam' : c.carry ? carried(c, now)?.act || 'idle' : c.extra ? (caught(c) ? 'lift' : c.moving ? 'walk' : vibe(c)) : c.held || drag?.o === c && drag.on ? 'held' : c.dive ? Core.diveAt(c.dive, now - c.dive.at).act : caught(c) ? 'lift' : now - c.hopAt < Core.HOP.ms ? 'jump' : c.moving ? 'walk' : c.idler && c.act === 'idle' && view === 'stage' && (!Core.onStage(c.y) || vibe(c) === 'dance') ? vibe(c) : Core.POSES.includes(c.act) ? c.act : 'idle');   // 아직 한 번도 움직이지 않은 사람은 관객처럼 논다
  function frame(c, now, act) {
    const calm = still(), rush = pit?.cast.has(c), n = act === 'play' && Core.byHand(c.hit, now) ? Art.strikeFrame(c.hit.part, c.hit.note, now - c.hit.at < (c.hit.part === 'mic' ? 320 : 90)) : act === 'play' || act === 'cheer' ? stepNow() % 16 : act === 'mosh' ? (calm ? 0 : (stepNow() + c.seed) % 16) : act === 'dance' ? steps(c, now).pose : act === 'slam' ? Math.floor(now / 65) % 4 : act === 'bounce' ? 0 : act === 'walk' ? Math.floor(now / (rush ? 72 : 105) + (rush ? c.seed : 0)) % 4 : act === 'held' || act === 'lift' ? Math.floor(now / 150 + c.seed % 2) % 2 : (act === 'idle' || act === 'sit') && !calm ? Math.floor((now + c.seed % 1040) / 520) % 2 * 2 : 0;
    const blink = (act === 'idle' || act === 'walk' || act === 'sit') && !calm && (now + c.seed % 9000) % 3900 < 140; if (act === 'bounce') act = 'idle'; const key = act + n + (blink ? 'b' : '');
    return c.frames.get(key) || portrait(c, act, n, blink);
  }
  function portrait(c, act, n, blink = false) { let f = Art.drawFrame(wearing(c), act, n, { blink, own: ownOf(wearing(c)) }); f = toCanvas(c.extra || c.visitor ? Art.drain(f) : f); c.frames.set(act + n + (blink ? 'b' : ''), f); return f; }
  /* 지금 화면에 보이는 자리: 땅(gx, gy)과 거기서 떠 있는 높이 */
  function shown(c, now) {
    if (c.pass) { const p = passAt(c, now); return { ...p, up: 0, gx: p.x, gy: p.y, dir: c.pass.to.x < c.pass.from.x ? 'l' : 'r', hide: !c.pass.out && now < c.pass.at }; }
    if (drag?.o === c && drag.on) return { x: drag.rx, y: drag.ry, up: LIFT, gx: c.x, gy: c.y };
    const run = pit?.cast.get(c); if (run) { const p = Core.pitAt(pit.kind, now - pit.at, run); return { ...p, gx: p.x, gy: p.y }; }
    if (c.bump) { const p = Core.bumpAt(c.bump, now - c.bump.at); return { ...p, gx: p.x, gy: p.y }; }
    const h = c.carry && carried(c, now); if (h) return { x: h.x, y: h.y, up: 0, gx: h.x, gy: h.y, dir: h.dir };
    if ((c.extra || !c.dive && !c.held && !(c.leap && now - c.leap.at < LEAP_MS)) && doing(c, now) === 'dance') { const d = steps(c, now), x = c.x + d.dx; return { x, y: c.y, up: d.up, gx: x, gy: c.y, dir: d.dir }; }
    if (c.extra) { const beat = Sound.stepMs(tune()) * 4, t = (beatAt() % beat) / beat; return { x: c.x, y: c.y, gx: c.x, gy: c.y, up: !c.moving && !caught(c) && vibe(c) === 'bounce' ? (5 + c.seed % 5) * 4 * t * (1 - t) : 0 }; }
    if (c.dive) { const p = Core.diveAt(c.dive, now - c.dive.at); return { x: p.x, y: p.y, up: p.up, gx: p.x, gy: p.y, flat: p.flat, over: p.held && p.flat, tag: p.tag }; }
    const t = c.leap ? (now - c.leap.at) / LEAP_MS : 1, y = t < 1 ? c.leap.from + (c.y - c.leap.from) * t : c.y;
    return { x: c.x, y, up: c.held ? LIFT : Core.hopHeight(now - c.hopAt) + recoil(c, now), gx: c.x, gy: y };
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
  const scraps = Array.from({ length: 210 }, (_, i) => Core.hash('종이' + i));
  function effects(now) {
    if (!fx) return; const ms = now - fx.at, len = Core.FX[fx.kind];
    if (fx.kind === 'fire') for (const jet of [-30, 42, 121, 279, 358, 430]) for (let i = 0; i < 48; i++) { const life = 380 + i * 37 % 260, born = Math.floor((ms - i * 9) / life) * life + i * 9, t = (ms - born) / life; if (ms < i * 9 || born > len - 620) continue; speck(jet + Math.sin(i * 2.4 + t * 5) * (2 + t * 10), 139 - t * (56 + i % 19), t < 0.55 ? 3 : 2, t < 0.55 ? 3 : 2, t < 0.18 ? '#fff6d6' : t < 0.42 ? '#ffd23f' : t < 0.7 ? '#ff7a1a' : '#d8321f'); }
    if (fx.kind === 'paper') { const colors = ['#ff4470', '#35b8ff', '#ffc933', '#57e08a', '#a56bff', '#ff8a3d', '#ffffff']; for (let i = 0; i < 210; i++) { const h = scraps[i], fall = 100 + h % 83, floor = 150 + (h >>> 7) % 156, y = Math.min(-52 - (h >>> 14) % 150 + ms / 1000 * fall, floor), rest = y >= floor; speck((h >>> 4) % 620 - 110 + (rest ? 0 : Math.sin(ms / 260 + i) * 5), y, rest || Math.floor(ms / 120 + i) % 2 ? 3 : 1, 2, colors[i % 7]); } }
    if (fx.kind === 'smoke') { ctx.globalAlpha = 0.62 * Math.min(1, ms / 700, (len - ms) / 1500); for (let i = 0; i < 116; i++) { const side = i % 2 ? 1 : -1, t = Math.min(1, ms / (2100 + i * 41 % 1500)), puff = art.puffs[i % 3], x = Core.MID + side * 286 - side * t * (30 + i * 67 % 480); paint(puff, Math.round(x - puff.width / 2 + Math.sin(ms / 700 + i) * 3), Math.round(84 + i * 31 % 68 - puff.height / 2 - t * 5)); } ctx.globalAlpha = 1; }
  }
  /* 동방의 벽: 문, 창밖, 메트로놈, 그리고 화이트보드에 적힌 오늘 일정. 지금 하는 것은 검게 칠한다 */
  let doorAt = -1e9;
  /* 놓여 있는 악기는 그 파트의 첫 자리에, 벽에 걸린 것은 그다음 자리에 딸려 있다. 문은 clubWall이 그리므로 자리만 있다 */
  function clubThings(cv) {
    const A = Art.CLUB_AT, thing = (part, x, y, a, o) => ({ part, x, y, art: a, cv: cv(a), ...o });
    return { spare: [...['drum', 'keys', 'mic', 'guitar', 'bass'].map(part => thing(part, ...Core.SEATS[part][0].slice(0, 2), Art.drawSpare(part))), ...Object.entries(A.hang).map(([part, x]) => { const a = Art.drawHung(part); return thing(part, x, 16 + a.h, a, { z: 0, wall: true, foot: Core.CLUB.top }); })],
      cat: thing('cat', A.cat.x + 6, A.cat.y + 7, Art.drawCat(true), { z: 139.5 }), eyes: [-1, 1].map(look => cv(Art.drawCat(true, look))), exit: thing('door', A.door.x + 14, A.door.y + 58, Art.drawDoor(false), { z: -1, foot: Core.CLUB.door.y }) };
  }
  function clubArt() { const cv = toCanvas, both = f => [0, 1].map(f).map(cv); return { room: cv(Art.drawClub()), door: both(i => Art.drawDoor(!!i)), beat: [0, 1, 2].map(i => cv(Art.drawBeat(i))), things: Art.drawFurniture().map(o => ({ ...o, cv: cv(o.art) })), ...clubThings(cv), sky: null, hour: -1, text: '', board: null }; }
  function clubWall(now, l, step) {
    const A = Art.CLUB_AT, C = art.club, hour = Number(clock.slice(0, 2)), open = now - doorAt < 700 || l.some(({ pass: p }) => p && (p.out ? now > p.at + p.ms - 650 : now > p.at - 120 && now < p.at + 650)), text = JSON.stringify(club.board);
    if (C.hour !== hour) { C.hour = hour; C.sky = toCanvas(Art.drawSky(hour)); }
    if (C.text !== text) {
      C.text = text; const { w, h } = A.board, rows = club.board.length > 3 ? [...club.board.slice(0, 2), { name: `외 ${club.board.length - 2}개` }] : club.board, cut = (t, max) => { if (wide(t) <= max) return t; while (t && wide(t + '…') > max) t = t.slice(0, -1); return t + '…'; };
      const b = C.board = document.createElement('canvas'), g = b.getContext('2d'), write = (t, x, y, ink = '#2b2b2b') => g.drawImage(lettering(w, 13, z => { z.fillStyle = ink; z.fillText(t, x, 11); }), 0, y); b.width = w; b.height = h; write(guest ? 'TALMOOD' : '오늘 동방', 5, 2); if (!rows.length && !guest) write('일정 없음', 5, 16, '#7a7a7a');
      let y = 16, spare = 3 - rows.length; for (const r of rows) {     // 긴 이름은 칸이 남으면 다음 줄에 이어 쓴다
        const x = r.at ? 11 + wide(r.at) : 5, max = w - x - 3, lines = []; let rest = r.name; for (; spare > 0 && wide(rest) > max; spare--) { let n = Math.min(rest.length, 40); while (n > 1 && wide(rest.slice(0, n)) > max) n--; const gap = rest.lastIndexOf(' ', n); if (gap > 1) n = gap; lines.push(rest.slice(0, n).trim()); rest = rest.slice(n).trim(); } lines.push(rest);
        if (r.now) { g.fillStyle = '#2b2b2b'; g.fillRect(2, y, w - 4, 13 * lines.length); } if (r.at) write(r.at, 5, y, r.now ? '#ffffff' : '#7a7a7a'); for (const t of lines) { write(cut(t, max), x, y, r.now ? '#ffffff' : '#2b2b2b'); y += 13; }
      }
    }
    paint(C.door[open ? 1 : 0], A.door.x, A.door.y); paint(C.sky, A.sky.x, A.sky.y); paint(C.beat[beating && !still() ? Math.floor(step / 4) % 2 : 2], A.beat.x, A.beat.y); if (!posing) paint(C.board, A.board.x, A.board.y);
  }
  /* 벽에 쓰는 글. 띄어 쓴 곳에서 줄을 바꾸고, 다 못 쓰면 …로 줄인다 */
  const scribe = (g, text, x, y, ink, w) => g.drawImage(lettering(Math.max(1, w), 13, z => { z.fillStyle = ink; z.fillText(text, 0, 11); }), x, y), clip = (t, max) => { if (wide(t) <= max) return t; while (t && wide(t + '…') > max) t = t.slice(0, -1).replace(/[\ud800-\udbff]$/, ''); return t.trimEnd() + '…'; };
  function fold(text, max, many) {
    const out = []; let rest = String(text || '').replace(/\s+/g, ' ').trim(); while (rest && out.length < many) {
      if (out.length === many - 1) { out.push(clip(rest, max)); break; } let n = Math.min(rest.length, 40); while (n > 1 && wide(rest.slice(0, n)) > max) n--; if (/[\ud800-\udbff]$/.test(rest.slice(0, n))) n = n > 1 ? n - 1 : 2;
      if (n < rest.length) { const gap = rest.lastIndexOf(' ', n); if (gap > n * 0.6) n = gap; } out.push(rest.slice(0, n).trim()); rest = rest.slice(n).trim();
    } return out;
  }
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  /* 게시판: 새 글이 메모로 붙어 있다. 새 글이 들어오는 쪽인 오른쪽 위에 온다. 단체 사진에는 종이만 남기고 글은 뺀다 */
  const thumbs = new Map();
  function thumb(id) {
    if (thumbs.has(id)) return thumbs.get(id); thumbs.set(id, null);
    cb.wall.photo(id).then(url => { if (!url) { thumbs.delete(id); return; } const img = new Image(); img.onload = () => { const c = sheet(76, 26), g = c.getContext('2d'), k = Math.max(76 / img.width, 26 / img.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, (76 - img.width * k) / 2, (26 - img.height * k) * 0.4, img.width * k, img.height * k); thumbs.set(id, c); if (art) art.board = null; if (view === 'board') wake(); }; img.src = url; }, () => thumbs.delete(id));
    return null;
  }
  /* 벽이 비었을 때 적는 말. 화면이 좁으면 들어오는 오른쪽만 보이므로 보이는 폭의 가운데에 적는다 */
  function notice(t, text, left, y) { const r = Core.roomOf(view), mid = r.x + r.w - Math.min(W / s, r.w) / 2 - left; text.replace('. ', '.\n').split('\n').forEach((l, i) => scribe(t, l, Math.round(mid - wide(l) / 2), Math.round(y) + i * 15, '#7a7a7a', wide(l) + 1)); }
  function boardArt() {
    const { wall: b, note: n, slots, text: T } = Art.BOARD_AT, posts = cb.wall?.posts() || [], paper = sheet(b.w, b.h), ink = sheet(b.w, b.h), g = paper.getContext('2d'), t = ink.getContext('2d'), blank = art.blank ||= { w: b.w, h: b.h, ox: 0, oy: 0, data: new Int32Array(b.w * b.h).fill(0xfcfcfc) };
    const notes = posts.slice(0, slots.length).map((p, i) => {
      const [x, y] = slots[i], [, dark] = PAPER[p.color] || PAPER.butter, a = (art.papers ||= {})[p.color] ||= toCanvas(Art.drawNote2(p.color)), pic = p.hasImage ? thumb(p.id) : null, X = x - b.x, Y = y - b.y, w = T.w; g.drawImage(a, X, Y);
      if (p.hasImage) { t.fillStyle = 'rgba(0,0,0,.12)'; if (pic) t.drawImage(pic, X + 3, Y + 5); else t.fillRect(X + 3, Y + 5, 76, 26); scribe(t, clip(p.text?.trim() ? p.text.replace(/\s+/g, ' ').trim() : p.name, w), X + T.x, Y + T.y + T.line * 2, dark, w); }
      else { const l = fold(p.text, w, 2); l.forEach((s, k) => scribe(t, s, X + T.x, Y + T.y + k * T.line, dark, w)); const who = clip(p.name, w - 8); scribe(t, who, X + T.x + w - wide(who), Y + T.y + T.line * 2, dark, wide(who) + 1); }
      return { part: 'note', wide: true, wall: true, id: p.id, x: x + n.w / 2, y: y + n.h - 1, z: 1, foot: y < 50 ? 124 : 158, near: 34, art: a.art, cv: a, box: [0, 0, n.w - 1, n.h - 1] };
    });
    const why = cb.wall?.why() || '', bare = !posts.length && !why; if (!posts.length) notice(t, why || '아직 글이 없습니다. 첫 글을 남겨 보세요.', b.x, b.h / 2 - 14);
    return { room: art.board0 ||= toCanvas(Art.drawBoardRoom()), paper, ink, notes, wall: { part: 'wall', verb: bare ? '글 남기기' : '', wide: true, cv: art.nothing ||= sheet(1, 1), wall: true, x: b.x + b.w / 2, y: b.y + b.h - 1, z: 0, foot: posts.length ? 1e4 : 124, near: 34, art: blank, box: [0, 0, b.w - 1, b.h - 1] } };
  }
  function boardWall() { const B = art.board ||= boardArt(), { wall: b } = Art.BOARD_AT; backdrop(B.room); paint(B.paper, b.x, b.y); if (!posing) paint(B.ink, b.x, b.y); }
  /* 소개 방: 명부의 모두가 기수별로 걸려 있다. 소개를 적은 사람의 액자에는 흰 종이가 꽂힌다 */
  function introArt() {
    const A = Art.INTRO_AT, r = Core.ROOMS.intro, frames = sheet(r.w, 170), ink = sheet(r.w, 170), g = frames.getContext('2d'), t = ink.getContext('2d'), cards = [], tags = [...hang.at].map(([id, p]) => ({ ...p, w: wide(people.get(id)?.name || '') })), room = (x, row) => Math.min(60, ...tags.filter(o => o.row === row && o.x !== x).map(o => 2 * Math.abs(o.x - x) - Math.min(o.w, hang.cell) - 3));
    for (const [id, { x, row }] of hang.at) {
      const c = people.get(id); if (!c?.look) continue; const a = Art.drawPortrait(Art.drawFrame({ ...c.look, inst: 'none' }, 'idle', 0), !!intros[id]), cv = toCanvas(a), y = A.rows[row], name = clip(c.name, Math.max(hang.cell - 4, room(x, row))); g.drawImage(cv, x - Math.floor(a.w / 2) - r.x, y - r.y);
      scribe(t, name, Math.round(x - wide(name) / 2 - r.x), y + A.name - r.y, '#2b2b2b', wide(name) + 1); cards.push({ part: 'card', wide: true, wall: true, id, x, y: y + a.h - 1, z: x / 1e4, foot: [132, 172, 212][row], near: 27, art: a, cv, box: [0, 0, a.w - 1, a.h + 12] });
    }
    if (!hang.at.size) notice(t, '아직 명부가 비어 있습니다. 설정에서 이름을 넣으면 여기에 걸립니다.', r.x, 70);
    for (const { gen, x } of hang.labels) { const s = gen + '기'; scribe(t, s, Math.round(x - wide(s) / 2 - r.x), A.label - r.y, '#7a7a7a', wide(s) + 1); }
    return { room: art.intro0?.width0 === r.w ? art.intro0 : art.intro0 = Object.assign(toCanvas(Art.drawIntroRoom(r.w)), { width0: r.w }), frames, ink, cards, key: introKey() };
  }
  const introKey = () => [...people.values()].map(c => (c.guest || c.visitor ? '' : c.text + c.name + (intros[c.mid] ? 1 : 0))).join('|');
  function introWall() { const r = Core.ROOMS.intro, I = art.intro ||= introArt(); backdrop(I.room); paint(I.frames, r.x, r.y); if (!posing) paint(I.ink, r.x, r.y); }
  /* 냉동 창고: 기수마다 선반 하나. 이백 명이 넘어서 보이는 선반만 그때 그려 두고, 그 선반의 이름이나 소개가 바뀌면 다시 그린다 */
  function iceArt() {
    const A = Art.ICE_AT, by = new Map(frozen.map(o => [o.id, o])), box = [0, 0, A.pod.w - 1, A.pod.h + A.shelf - 2], pod = { w: A.pod.w, h: A.pod.h, ox: 0, oy: 0, data: new Int32Array(A.pod.w * A.pod.h).fill(0) }, cv = art.nothing ||= sheet(1, 1);
    return { room: art.ice0 ||= toCanvas(Art.drawIceRoom()), racks: shelf2.labels.map(l => ({ ...l, list: l.ids.map(id => by.get(id)) })), cards: shelf2.order.map(id => { const { x, row } = shelf2.at.get(id); return { part: 'pod', wide: true, wall: true, id, x, y: A.rows[row] + A.pod.h - 1, z: 0, foot: [132, 172, 212][row], near: 27, art: pod, cv, box }; }) };
  }
  const rackKey = r => r.list.map(o => o.name + '/' + o.part + (tidyText(o.text) ? 1 : 0)).join('|'), tidyText = t => typeof t === 'string' && !!t.trim();
  function drawRack(r) {
    const A = Art.ICE_AT, h = 112 - A.top, frames = r.frames = toCanvas(Art.drawShelf(r.w)), ink = r.ink = sheet(r.w + 8, h), g = frames.getContext('2d'), t = ink.getContext('2d'), sign = `${r.gen}기`, sw = wide(sign) + 10, sx = Math.round((r.w + 8 - sw) / 2); r.key = rackKey(r);
    g.fillStyle = '#2b2b2b'; g.fillRect(sx, 0, sw, 15); scribe(g, sign, sx + 5, 1, '#ffffff', wide(sign) + 1);
    const tags = r.list.filter(o => o.name).map(o => ({ ...shelf2.at.get(o.id), w: wide(o.name) })), room = (x, row) => Math.max(shelf2.cell - 1, Math.min(60, r.w - 2, ...tags.filter(q => q.row === row && q.x !== x).map(q => Math.abs(q.x - x) * 1.5 - Math.min(q.w, shelf2.cell) / 2 - 2)));   // 옆자리의 이름이 비었거나 짧으면 긴 이름도 다 적는다
    for (const o of r.list) {
      const { x, row } = shelf2.at.get(o.id), seed = Core.hash(o.id), look = Art.plainLook(seed, Core.coldPart(o.part)), a = Art.drawPod(Art.drawFrame({ ...look, inst: 'none' }, 'idle', 0, { blink: true }), { part: o.part, unknown: !o.name, card: tidyText(o.text), seed }), y = A.rows[row] - A.top, name = clip(o.name, room(x, row)), w = wide(name); g.drawImage(toCanvas(a), x - A.pod.w / 2 - r.left + 4, y);
      scribe(t, name, Math.round(Core.keepIn(x - w / 2 - r.left, [1, Math.max(1, r.w - w - 1)])) + 4, y + A.pod.h + 1, '#2b2b2b', w + 1);
    }
  }
  function iceWall() {
    const I = art.ice ||= iceArt(), r = Core.ROOMS.ice, { from, w } = Art.ICE_AT.tile, R = Art.ROOM, sy = Math.max(0, Math.floor(cam.y) + R.oy), sh = Math.min(I.room.height - sy, Math.ceil(H / s) + 2), left = cam.x - 4, right = cam.x + W / s + 4;
    const strip = (a, b, x) => { if (x < right && x + b - a > left) ctx.drawImage(I.room, a + R.ox, sy, b - a, sh, X(x), Y(sy - R.oy), (b - a) * s, sh * s); };   // 방의 a부터 b까지를 x에 그린다
    strip(from + w, R.w - R.ox, from + w); for (let x = from; x > r.x + 90 + from - w; x -= w) if (x >= r.x + 90 + from) strip(from, from + w, x); strip(-R.ox, from, r.x + 90 - R.ox);
    if (!shelf2.at.size && iceCame) notice2('아직 창고가 비어 있습니다.', r); for (const o of I.racks) { if (o.left - 4 > right || o.left + o.w + 4 < left) continue; if (o.key === undefined || o.key !== rackKey(o)) drawRack(o); paint(o.frames, o.left - 4, Art.ICE_AT.top); if (!posing) paint(o.ink, o.left - 4, Art.ICE_AT.top); }
  }
  function notice2(text, r) { const n = wide(text), c = art.empty ||= lettering(n + 1, 13, z => { z.fillStyle = '#59616a'; z.fillText(text, 0, 11); }); paint(c, Math.round(r.x + r.w - Math.min(W / s, r.w) / 2 - n / 2), 4); }
  /* 고른 기수의 선반 앞으로 간다. 길어서 걸어가면 한참이라, 내 캐릭터를 바로 데려다 놓는다 */
  function toGen(gen) {
    const l = shelf2.labels.find(o => o.gen === gen); if (!l) return; const c = hero();
    if (c && !c.dive) { quit(c); release(c); Object.assign(c, Core.spot(l.x, Math.max(150, c.y), view), { to: null, then: null, goal: '', act: 'idle' }); push(c); cam.follow = true; } else { cam.follow = false; cam.x = l.x - W / s / 2; } cam.set = false; mark = null; wake();
  }
  /* 고른 물건의 테두리. 불이 꺼진 방에서는 그 물건만 밝게 보이고 테두리도 희다 */
  const rim = (o, light) => (o.rim ||= [])[light ? 1 : 0] ||= toCanvas(Art.edge(o.art, light ? '#ffffff' : undefined)), glow = o => { const x = o.x - Math.floor(o.art.w / 2), y = o.y - o.art.h + 1; paint(o.cv, x, y); paint(rim(o, true), x - 1, y - 1); };
  /* 부르면 잠깐 일어나 내 캐릭터가 있는 쪽을 본다 */
  function catNow(now, cat, nod) { const c = mine(), C = art.club.cat, up = now - meow < 4000; C.cv = up ? art.club.eyes[c && c.where === 'club' && c.x < C.x ? 0 : 1] : cat; C.y = Art.CLUB_AT.cat.y + 7 - (up ? still() ? 0 : Math.round(Core.hopHeight(now - meow) / 4) : nod); return C; }
  /* 친 음이 떠오른다. 왼쪽에서 뜨는 것이 낮은 음이고, 드럼은 친 북에서 튄다 */
  function fly(now) {
    const calm = still(); for (const { x, y, note, drum, at } of sparks) {
      const ms = now - at, t = ms / SPARK_MS, n = art.notes[note % 2]; if (drum && ms < 110) for (const [a, b] of BURST) { const k = calm ? 1 : 0.6 + ms / 180; speck(x + a * k, y + b * k, 1, 1, '#ffffff'); speck(x + a * k * 1.5, y + b * k * 1.5, 1, 1, '#141414'); }
      if (t < 0.8 || Math.floor(ms / 50) % 2) paint(n, Math.round(x - n.width / 2), Math.round(y - 5 - (calm ? 4 : 28 * (1 - (1 - t) ** 2))));
    }
  }
  function draw(now) {
    crowd(); if (pit?.kind === 'disco' && !posing) warm();
    const inClub = view === 'club', onStage = view === 'stage', l = posing ? folk().filter(c => !c.visitor) : folk(), music = !!pit || parts > 0, dark = inClub && !l.length && !posing, wild = full || !!pit, tense = pit?.kind === 'wall' && now - pit.at < Core.WALL.clash, step = stepNow(), calm = still(), time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
    const j = now - jolt < 380 && !calm && !posing ? 1 - (now - jolt) / 380 : 0; shake = j ? [Math.round(Math.sin(now * 0.9) * 3 * j) * s, Math.round(Math.cos(now * 1.3) * 2 * j) * s] : [0, 0];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1; ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H);
    if (time !== clock) { clock = time; art.clock = toCanvas(Art.drawClock(time)); }
    if (inClub) { art.club ||= clubArt(); backdrop(art.club.room); clubWall(now, l, step); } else if (onStage) { backdrop(art.room); if (!posing) ticker(now); } else if (view === 'board') boardWall(); else if (view === 'ice') iceWall(); else introWall();   // 모여서 찍는 사진에는 일정과 시계를 남기지 않는다
    const lit = !posing && ctx.canvas === cv ? aim : null; if (lit?.wall && !onStage && !inClub) paint(rim(lit), lit.x - Math.floor(lit.art.w / 2) - 1, lit.y - lit.art.h); if (lit?.part === 'door') paint(rim(lit), Art.CLUB_AT.door.x - 1, Art.CLUB_AT.door.y - 1);
    if (tense) { ctx.globalAlpha = 0.52 * Math.min(1, (now - pit.at) / 350); ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }   // 부딪치기 전까지는 불을 끄고 빨간 조명만 남긴다
    if (music && onStage) { const b = calm ? 0 : Math.floor(step / 4), hue = Math.floor(b / 2), set = tense ? art.colors[0] : wild ? art.colors[hue % 4] : art.lights; ctx.globalAlpha = tense ? 0.55 : wild ? 0.42 : 0.3; backdrop(set[b % 2]); if (wild && !tense) { ctx.globalAlpha = 0.3; backdrop(art.colors[(hue + 2) % 4][1 - b % 2]); } ctx.globalAlpha = 1; }
    if (pit?.kind === 'disco') disco(now, calm);
    const wall = inClub ? Art.CLUB_AT.clock : Art.CLOCK, nod = music && step % 4 < 2 && !calm ? 1 : 0, cat = art.cat[music ? 0 : 1]; if (!posing && (inClub || onStage)) paint(art.clock, wall.x, wall.y); if (onStage) paint(cat, Art.CAT_AT.x + (posing ? 34 : 0), Art.CAT_AT.y - nod);
    const nook = !inClub ? [...(onStage ? props : []), ...(posing ? [] : signsHere())] : posing ? art.club.spare.filter(o => o.wall || o.part === 'drum') : [...art.club.things, catNow(now, cat, nod), ...art.club.spare.filter(free)];   // 누가 앉은 자리의 악기는 그 사람이 들고 있다
    if (mark) { ctx.globalAlpha = 0.55; const r = 3 + Math.floor((now - mark.at) / 200) % 2; for (const [a, b] of [[-r, 0], [r, 0], [0, 1 - r], [0, r - 1]]) speck(mark.x + a, mark.y + b, 1, 1, '#141414'); ctx.globalAlpha = 1; }
    const top = o => drag?.o === o && drag.on, things = [...nook.map(o => ({ y: o.z ?? o.y, o })), ...[...items.values()].filter(o => o.where === view).map(o => ({ y: posing ? 60 : top(o) ? 998 : o.y, o })), ...[...l, ...(posing || !onStage ? [] : extras.filter(o => here(o) || pit?.cast.has(o)))].map(c => ({ c, at: shown(c, now) })).filter(x => !x.at.hide).map(x => ({ ...x, y: top(x.c) ? 999 : x.at.gy + (x.at.over ? 1 : x.c.dive ? 6 : 0) }))].sort((a, b) => a.y - b.y);
    bug.into(things, now, posing);
    for (const { o, c, at } of things) {
      if (o) {
        const w = o.art.w, h = o.art.h, up = top(o) ? 4 : 0, x = o.x - Math.floor(w / 2), y = Math.round(o.y) - h + 1; if (o.item && o.y > (Core.FLAT[view] || Core.FLOOR).top - 8) { const sh = art.shadow[w > 26 ? 1 : 0]; ctx.globalAlpha = 0.16; paint(sh, Math.round(o.x - sh.width / 2), Math.round(o.y) - 1); ctx.globalAlpha = 1; }
        if (o.dir === 'l' && o.item) { ctx.setTransform(-1, 0, 0, 1, X(x) + w * s, 0); ctx.drawImage(o.cv, 0, Y(y - up), w * s, h * s); ctx.setTransform(1, 0, 0, 1, 0, 0); } else paint(o.cv, x, y - up); if (o === lit) paint(rim(o), x - 1, y - 1); continue;
      }
      const act = doing(c, now), look = wearing(c), sh = art.shadow[at.flat || act === 'play' && (look.inst === 'drum' || look.shape === 'synth') ? 1 : 0], f = frame(c, now, act);
      if (!at.over) { ctx.globalAlpha = 0.2; paint(sh, at.gx - sh.width / 2, at.gy - 2); ctx.globalAlpha = 1; }
      const x = X(at.x), y = Y(at.y - at.up), size = [f.width * s, f.height * s], flip = (at.dir || c.dir) === 'l';
      if (at.flat) { ctx.setTransform(0, flip ? -1 : 1, flip ? 1 : -1, 0, x, y - 9 * s); ctx.drawImage(f, -MID * s, (16 - FEET) * s, ...size); }
      else if (flip) { ctx.setTransform(-1, 0, 0, 1, x, 0); ctx.drawImage(f, -MID * s, y - FEET * s, ...size); } else ctx.drawImage(f, x - MID * s, y - FEET * s, ...size);
      if (lit?.by === c) { const r = f.rim ||= toCanvas(Art.edge(f.art)); ctx.setTransform(flip ? -1 : 1, 0, 0, 1, x, 0); ctx.drawImage(r, (-MID - 1) * s, y - (FEET + 1) * s, r.width * s, r.height * s); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (act === 'play' && Art.soundOf(look, ownOf(look)) !== 'none' && !Core.byHand(c.hit, now)) for (let k = 0; k < 2; k++) {   // 음표가 박자에 맞춰 떠오른다
        const at12 = step + c.seed % 7 + k * 6, t = at12 % 12 / 12, side = flip ? -1 : 1, n = art.notes[(c.seed + k + Math.floor(at12 / 12)) % 2]; if (t > 0.8 || calm && k) continue;
        paint(n, at.x + side * (17 + Math.round(Math.sin(t * 7) * 3)) - n.width / 2, at.y - c.tall + 6 - Math.round(t * 22));
      }
    }
    if (inClub) fly(now);
    if (inClub && !posing) bug.over(now, paint, speck);
    if (inClub) { if (dark) { ctx.globalAlpha = 0.62; ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; paint(art.club.sky, Art.CLUB_AT.sky.x, Art.CLUB_AT.sky.y); paint(art.clock, wall.x, wall.y); if (lit) glow(lit); } return; }   // 아무도 없으면 불이 꺼져 있다
    if (onStage) { boom(now); effects(now); }
  }
  /* 다 같이 춤추는 동안에는 미러볼이 내려오고, 불빛 조각이 벽과 바닥을 돈다 */
  const GLINTS = ['#ffffff', '#ff8fb0', '#8fd6ff', '#ffe08a', '#c9a8ff'];
  function disco(now, calm) {
    const ms = now - pit.at, k = Math.min(1, ms / 1200, (Core.PIT.disco - ms) / 900), room = Core.ROOMS.stage, ball = (art.balls ||= [0, 1, 2, 3].map(i => toCanvas(Art.drawBall(i))))[calm ? 0 : Math.floor(ms / 120) % 4], low = Math.round(room.y - 24 + 62 * k * (2 - k)); if (k <= 0) return;
    ctx.globalAlpha = 0.34 * k; ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 0.6 * k;
    for (let i = 0; i < 100; i++) { const h = scraps[i], wide = room.w + 40, x = ((h % wide) + (calm ? 0 : ms / 1000 * (26 + (h >>> 9) % 22)) * (i % 2 ? 1 : -1) % wide + wide * 2) % wide + room.x - 20, y = room.y + 8 + (h >>> 5) % (room.h - 16), big = y > Core.FLOOR.top ? 5 : 3; speck(x, y, big, 2, GLINTS[i % 5]); speck(x + 1, y - 1, big - 2, 4, GLINTS[i % 5]); }
    ctx.globalAlpha = 1; speck(Core.MID, room.y - 2, 1, Math.max(0, low - room.y + 3), '#2b2b2b'); paint(ball, Core.MID - 9, low);
  }
  /* 처음 추는 사람마다 그림 열두 장을 새로 그려야 한다. 첫 박에 한꺼번에 몰리면 멈칫하므로, 줄을 맞추는 동안 몇 장씩 미리 그려 둔다 */
  function warm() { let left = 6; for (const c of pit.cast.keys()) for (let n = 0; n < Art.DANCE_FRAMES; n++) if (!c.frames.has('dance' + n)) { portrait(c, 'dance', n); if (!--left) return; } }
  /* 가운데서 부딪칠 때 튀는 먼지와 별 */
  function boom(now) {
    const ms = pit?.kind === 'wall' ? now - pit.at - Core.WALL.clash : -1; if (ms < 0 || ms > 900) return; const t = ms / 900; ctx.globalAlpha = 0.7 * (1 - t);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r = 10 + t * (46 + i * 13 % 34), p = art.puffs[i % 3]; paint(p, Math.round(Core.MID_PIT.x + Math.cos(a) * r - p.width / 2), Math.round(Core.MID_PIT.y + 1 + Math.sin(a) * r * 0.45 - p.height / 2 - t * 10)); } ctx.globalAlpha = 1;
    if (t < 0.62) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.2, r = 14 + t * (70 + i * 17 % 30), x = Core.MID_PIT.x + Math.cos(a) * r, y = Core.MID_PIT.y - 13 + Math.sin(a) * r * 0.7, c = i % 3 ? '#ffc933' : '#ff4470'; speck(x - 1, y, 3, 1, c); speck(x, y - 1, 1, 3, c); }
  }

  /* ---- 사진 ---- */
  /* 모두 모이면 몇 줄로 설까. 지금 앞에 있는 사람은 앞줄에, 왼쪽에 있는 사람은 왼쪽에 선다 */
  function lineUp(l, mid = Core.MID) {
    const rows = (flat() ? [[208], [178, 214], [134, 180, 216], [130, 159, 188, 217]] : [[126], [94, 130], [90, 128, 194], [88, 128, 194, 234]])[l.length <= 8 ? 0 : l.length <= 18 ? 1 : l.length <= 32 ? 2 : 3], by = [...l].sort((a, b) => a.y - b.y), out = new Map(); let from = 0;
    rows.forEach((y, r) => { const n = Math.ceil((by.length - from) / (rows.length - r)), row = by.slice(from, from += n).sort((a, b) => a.x - b.x), gap = Math.min(48, (view === 'club' ? 366 : 500) / Math.max(1, n)); row.forEach((c, i) => { const x = mid + (i - (n - 1) / 2 + (rows.length > 3 ? r % 2 / 2 - 0.25 : 0)) * gap; out.set(c, { x, y, dir: x > mid ? 'l' : 'r', act: rows.length > 1 && r === rows.length - 1 && i % 2 ? 'sit' : (i + r) % 3 === 2 ? 'idle' : 'cheer' }); }); }); return out;
  }
  function photo(gather) {
    const room = Core.roomOf(view), mid = view === 'ice' ? Core.keepIn(Math.round(cam.x + W / s / 2), [room.x + 280, room.x + room.w - 280]) : Core.MID, l = folk().filter(c => !c.pass && !(gather && c.visitor)), z = gather ? 5 : 4, edge = 44, foot = 96, now = performance.now(), pic = document.createElement('canvas'), out = document.createElement('canvas'), was = { ctx, cam, s, W, H, mark, drag }, spots = gather ? lineUp(l, mid) : new Map(), kept = l.map(c => [c, { x: c.x, y: c.y, dir: c.dir, act: c.act, hopAt: c.hopAt, dive: c.dive, leap: c.leap, held: c.held, moving: c.moving, slam: c.slam, bump: c.bump, carry: c.carry }]), held = pit; if (!l.length) return null; if (gather) pit = null;
    const wide = gather ? Math.max(292, 60 + Math.max(...[...spots.values()].map(p => Math.abs(p.x - mid))) * 2) : Math.min(room.w, view === 'ice' ? 560 : 1e4), end = gather && !flat() ? Math.max(...[...spots.values()].map(p => p.y)) + 26 : room.y + room.h, high = gather && !hung() ? Math.min(end - room.y + (flat() ? 0 : 20), Math.round(wide * 0.75)) : room.h, eye = { x: Math.round(mid - wide / 2), y: end - high };
    pic.width = wide * z; pic.height = high * z; out.width = pic.width + edge * 2; out.height = pic.height + edge + foot; let at;
    try { for (const [c, p] of spots) Object.assign(c, p, { hopAt: -1e9, dive: null, leap: null, held: false, moving: false, slam: null, bump: null, carry: null }); posing = gather; ctx = pic.getContext('2d'); cam = eye; s = z; W = pic.width; H = pic.height; mark = drag = null; draw(now); at = l.map(c => [c, shown(c, now)]); }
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
    for (const [k] of placesFor(guest)) { const b = root.querySelector(`.pl-where [data-pl=${k}]`), n = staying(k).length; b.classList.toggle('on', view === k); b.setAttribute('aria-pressed', String(view === k)); b.lastChild.textContent = n || ''; }
    const empty = !staying(view).length, blind = guest && !!note && !people.size, text = !empty || blind || flat() ? '' : guest || people.size ? '지금은 무대에 아무도 없습니다.' : '아직 무대가 비어 있습니다. 첫 번째로 올라가 보세요.', now = $('plNow'), say = view === 'club' && guest ? (empty && !blind ? '지금은 동방에 아무도 없습니다.' : '') : view === 'club' ? club.label || `지금은 ${empty ? '비어 있습니다' : '잡힌 일정이 없습니다'}.${club.next ? ` 다음은 ${club.next}` : ''}` : '';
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
      c.tag.hidden = away || !c.name; if (!c.tag.hidden) { tagH ||= c.tag.offsetHeight; const top = (at.y - at.up - cam.y) * u, ty = c.dive ? top + 4 * u - at.tag * (27 * u + tagH) : y + 4 * u; c.tag.style.transform = `translate(${snap((at.gx - cam.x) * u)}px,${snap(y > h ? ty : Math.min(ty, h - tagH - 1))}px) translateX(-50%)`; }   // 맨 앞에 선 사람의 이름표가 화면 끝에 잘리지 않게
      if (!c.bub) continue; c.bub.hidden = away || !!c.carry; if (c.bub.hidden) continue;   // 받는 동안에는 말풍선이 받은 사람을 가린다
      if (!c.bw) { c.bw = c.bub.offsetWidth; c.bh = c.bub.offsetHeight; }
      const left = Math.max(8, Math.min(w - c.bw - 8, x - c.bw / 2)), top = Math.max(6, (at.y - at.up - (at.flat ? 24 : c.tall) - 5 - cam.y) * u - c.bh - 8 - (c.dive && c.name ? at.tag * tagH : 0));
      c.bub.style.transform = `translate(${snap(left)}px,${snap(top)}px)`; c.bub.style.setProperty('--tx', Math.max(10, Math.min(c.bw - 10, x - left)) + 'px');
    }
    hint(w, h, u, snap);
    const text = pit ? Core.pitCall(pit.kind, now - pit.at) : ''; if (text !== (call?.textContent || '')) { call?.remove(); call = null; if (text) { call = document.createElement('p'); call.className = 'pl-call' + (text.length > 1 ? '' : ' n'); call.textContent = text; over.append(call); } }
    if (call) call.style.transform = pit?.kind === 'disco' ? `translate(${snap(w / 2)}px,${snap(h * 0.42)}px) translate(-50%,-50%)` : `translate(${snap((Core.MID - cam.x) * u)}px,${snap((Core.MID_PIT.y - (pit?.kind === 'wall' && now - pit.at > Core.WALL.wait ? 63 : 11) - cam.y) * u)}px) translate(-50%,-50%)`;
    const o = items.get(picked); if (o && pickEl) { const x = (o.x - cam.x) * u, under = (o.y + 5 - cam.y) * u; pickEl.style.transform = `translate(${snap(Math.max(6, Math.min(w - pickEl.w - 6, x - pickEl.w / 2)))}px,${snap(under + pickEl.h > h - 6 ? Math.max(6, (o.y - o.art.h - 4 - cam.y) * u - pickEl.h) : under)}px)`; }
  }
  function bar() {
    const c = mine(), has = !!c, el = $('plBar'), key = `${has} ${view}`; if (!el) return;
    if (barMine !== key) { barMine = key; el.innerHTML = barHTML(has, cb.touch(), view, guest); el.how = el.querySelector('.pl-how').textContent; if (!guest) $('plEdit').hidden = !has; fit(); }
    const how = pads.length ? HIT[pads[0].black === undefined ? 'drum' : 'tune'][cb.touch() ? 1 : 0] : guest && !has ? WAIT[note] || '' : !has || c.where === view || hung() ? el.how : view === 'club' ? '악기를 누르거나 걸으면 내 캐릭터가 동방으로 들어옵니다.' : `내 캐릭터는 지금 ${NAME[c.where]}에 있습니다. 움직이면 무대로 나옵니다.`, p = el.querySelector('.pl-how'); if (p.textContent !== how) p.textContent = how;
    const pickGen = $('plGen'); if (pickGen && document.activeElement !== pickGen) { const html = '<option value="">기수로 가기</option>' + [...shelf2.labels].reverse().map(l => `<option value="${l.gen}">${l.gen}기 ${l.ids.length}명</option>`).join(''); if (pickGen.dataset.html !== html) { pickGen.dataset.html = html; pickGen.innerHTML = html; } }
    const card = el.querySelector('[data-pl=mycard]'), wrote = has && intros[me] ? '내 소개 고치기' : '내 소개 적기'; if (card && card.textContent !== wrote) card.textContent = wrote; for (const k of Core.POSES) el.querySelector(`[data-pl=${k}]`)?.setAttribute('aria-pressed', String(has && c.where === view && (c.goal || c.act) === k));
    toneRow(el);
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
    const busy = step(now, Math.min(0.05, Math.max(0, (now - last) / 1000))); padRow(); aim = seek(); draw(now); place(now); last = now; if (raf) return;   // 그리는 사이에 이미 다음 장이 잡혔다. 또 잡으면 한 번에 여러 번 그린다
    if (busy) raf = requestAnimationFrame(tick);
    else { const ms = Sound.stepMs(song), wait = !still() && (parts && view === 'stage' && extras.some(here) || folk().some(c => c.act === 'dance')) ? 30 : parts ? Math.min(130, ms - Sound.clockNow() % ms + 2) : 130; timer = setTimeout(() => { timer = 0; if (!raf) raf = requestAnimationFrame(tick); }, wait); }
  }
  function wake() { if (!root || raf) return; clearTimeout(timer); timer = 0; last = performance.now(); raf = requestAnimationFrame(tick); }

  /* ---- 동방의 물건 ---- */
  /* 악기는 Core.SEATS의 자리에 딸려 있다. 누르거나 가까이에서 E를 누르면 내 캐릭터가 그 자리로 걸어가 그 악기로 연주한다 */
  const things = () => (view === 'stage' ? signsHere() : !art ? [] : view === 'board' ? [...signsHere(), ...(art.board?.notes || []), ...(art.board ? [art.board.wall] : [])] : view === 'intro' ? [...signsHere(), ...(art.intro?.cards || [])] : view === 'ice' ? [...signsHere(), ...(art.ice?.cards || [])] : art.club ? [...art.club.spare, art.club.things[0], art.club.cat, art.club.exit, ...taken()] : []), doers = act => folk().filter(o => o.mid !== me && rival(o) && (o.goal || o.act) === act).map(o => o.to || o);
  /* 남이 연주하고 있는 악기. 내가 빈손일 때 그 악기를 누르면 같은 파트의 다음 자리에서 같이 연주한다 */
  const taken = () => (!mine() || Core.holds(mine()) ? [] : folk().filter(c => c.mid !== me && !c.pass && Core.holds(c)).map(c => { const part = Core.holds(c); return c.kit?.part === part && c.kit.x === c.x && c.kit.y === c.y ? c.kit : c.kit = { part, by: c, x: c.x, y: c.y, z: c.y + 0.5, art: art.club.spare.find(o => o.part === part).art }; }));
  const free = o => (o.by ? taken().includes(o) : o.part === 'sofa' ? !!Core.openSeat('sit', doers('sit'), 0, 2) : !folk().some(c => !c.pass && c.act === 'play' && Art.soundOf(wearing(c), ownOf(c.look)) === o.part && (o.wall ? Core.seatAt(c.x, c.y)?.n > 0 : Math.abs(c.x - o.x) < 14 && Math.abs(c.y - o.y) < 8)));   // 누가 앉은 자리의 악기는 그 사람이 들고 있다
  const usable = o => (o.part === 'edge' ? !pit : o.wide ? true : (o.part === 'cat' || o.part === 'door' || !!mine()) && free(o)), offBy = (o, p) => { if (o.by) return Art.noteOn(o.part, p.x - o.x, p.y - o.y, o.by.dir === 'l', 2) < 0 ? 99 : 0; const [l, t, r, b] = o.box ||= Art.boundsOf(o.art), x = o.x - Math.floor(o.art.w / 2), y = o.y - o.art.h + 1; return Math.max(x + l - p.x, p.x - x - r - 1, y + t - p.y, p.y - y - b - 1, 0); };
  /* 그 점에 캐릭터가 정말로 그려져 있나 */
  function drawnAt(c, p) { const now = performance.now(), at = shown(c, now), f = frame(c, now, doing(c, now)).art, x = Math.floor((p.x - at.x) * ((at.dir || c.dir) === 'l' ? -1 : 1) + MID), y = Math.floor(p.y - at.y + at.up + FEET); return x >= 0 && y >= 0 && x < f.w && y < f.h && f.data[y * f.w + x] >= 0; }
  /* 누른 물건. 앞에 선 캐릭터가 이기지만, 캐릭터가 그려지지 않은 틈으로는 뒤의 물건이 눌린다 */
  function thingAt(p, finger) {
    const who = under(p, finger), pad = who ? 0 : finger ? 6 : 1, [best] = things().filter(usable).map(o => ({ o, far: offBy(o, p) })).filter(x => x.far <= pad).sort((a, b) => a.far - b.far || (b.o.z ?? b.o.y) - (a.o.z ?? a.o.y)); if (!best) return null;
    return !who || (who.y < (best.o.z ?? best.o.y) && !(drag?.o === who)) || !who.item && !drawnAt(who, p) ? best.o : null;
  }
  const seenAt = x => { const at = (x - cam.x) * s / dpr; return at >= -30 && at <= W / dpr + 30; };
  /* 지금 쓸 수 있는 것 하나: 마우스를 올린 것, 없으면 내 캐릭터에서 스무 칸 안에 있는 가장 가까운 것. 쓰러 가는 중이면 그것 */
  function seek() {
    const c = mine(), l = things(), to = c?.then?.o, end = atEdge(c); if (hover && !l.includes(hover)) hover = null; if (to && l.includes(to)) return to; if (hover && usable(hover)) return hover; if (c && c.where === view && !seenAt(c.x)) return null; if (end) return end;
    if (c && view === 'club' && cb.touch() && !folk().length) return l[0];                // 폰에는 올려 볼 마우스가 없다. 불 꺼진 방에서 드럼만 켜 두어 누를 수 있는 것을 알린다
    if (!c || c.where !== view || c.pass || c.dive || c.to || c.moving || c.held || drag?.on || keys.size || c.act === 'sit' || Core.holds(c)) return null;
    const far = o => Math.hypot(Math.max(0, Math.abs(c.x - o.x) - o.art.w / 4), c.y - (o.foot ?? o.y)); return l.filter(o => o.part !== 'cat' && far(o) <= (o.near || NEAR) && usable(o)).sort((a, b) => far(a) - far(b))[0] || null;
  }
  /* 방의 양옆 끝에 서 있으면 그 자리에서 옆방으로 건너갈 수 있다. 표지판을 누르면 그 끝까지 걸어가서 건너간다 */
  const EDGE = { part: 'edge', box: [0, 0, 0, 0], art: { w: 1, h: 1 }, x: 0, y: 0 }, atEdge = c => { if (!c || view === 'club' || c.where !== view || c.pass || c.to || c.moving || c.held || c.dive || pit || drag?.on || keys.size) return null; const [a, b] = Core.edgesOf(view), to = Core.sidesOf(view, guest)[c.x <= a + 6 ? 0 : c.x >= b - 6 ? 1 : 2]; return to ? Object.assign(EDGE, { x: c.x, y: c.y, to }) : null; };
  /* 그 방의 양옆에 서 있는 표지판 */
  const signsHere = () => (view === 'club' ? [] : signs[view] ||= Core.sidesOf(view, guest).flatMap((to, side) => { if (!to) return []; const a = Art.drawSign(to, side), r = Core.roomOf(view); return [{ part: 'edge', side, to, x: side ? r.x + r.w - 36 : r.x + 36, y: 168, art: a, cv: toCanvas(a) }]; }));
  /* 읽거나 쓰는 사람은 가만히 있는 것이 아니다. 자리의 때를 가끔 새로 적어 무대로 돌아가지 않게 한다 */
  const stayOn = () => { const c = mine(); if (c && c.where === view && !c.seat && Date.now() - (Core.parseAt(c.last)?.when || 0) > 300e3) push(c); };
  /* 읽거나 쓰는 창을 연다. 옆방으로 걸어가던 중이면 건너가지 않고 이 방에 머문다 */
  const linger = () => { const c = mine(); if (c?.where === view && exitOf(c.then?.o)) c.then = null; stayOn(); };
  /* 표지판과 문이 데려가는 곳 */
  const exitOf = o => (o?.part === 'door' ? 'stage' : o?.part === 'edge' ? o.to : '');
  /* 연주를 누른 것이 소리를 허락한 것이다. 한 번 껐으면 그대로 둔다 */
  const listen = () => { if (!loud && cb.pref('sound') !== 'off') { loud = true; band.start(); bar(); } else unlock(); };
  function use(o) {
    hover = null; if (o.part === 'edge') { const { to } = o; if (mine()?.where !== view) turn(to); else if (o === EDGE) cross(to); else if (!mine().dive) { goTo({ x: Core.edgesOf(view)[o.side], y: o.y + 4 }); Object.assign(mine(), { rush: 1.7, then: { o, run: () => cross(to) } }); } return; }
    if (o.wide) { linger(); if (o.part === 'note') cb.wall.open(o.id); else if (o.part === 'wall') cb.wall.box(!!o.verb); else cb.card(o.id, false, o.part === 'pod' ? 'ice' : 'intro'); return; } if (o.part === 'cat') { meow = performance.now(); wake(); return; }
    const here = mine()?.where === 'club', then = run => { const c = mine(); if (c) c.then = { o, run }; wake(); };
    if (o.part === 'door') { if (here) { goTo(Core.CLUB.door); then(() => { const back = left; turn('stage'); if (hero() && !back) goTo(Core.freeSpot(me, folk().filter(x => x.mid !== me))); }); } else turn('stage'); return; }
    if (!mine()) return; const act = o.part === 'sofa' ? 'sit' : 'play', seat = act === 'sit' ? Core.openSeat('sit', doers('sit'), 0, 2) : Core.seatFor(me, o.part, doers('play'), o.wall ? 1 : 0); if (!seat) return;
    if (act === 'play') listen(); goTo(seat); then(() => { const c = mine(); c.act = act; push(c); bar(); wake(); });
  }
  /* 쓸 수 있는 것 밑에 할 일을 적는다. 내 캐릭터가 앞에 서 있으면 이름표 밑으로 내린다 */
  function hint(w, h, u, snap) {
    const c = mine(), o = aim && c?.then?.o !== aim ? aim : null, text = o && !(o.wide && o === hover) ? verbOf(o) : '';   // 벽에 붙은 것은 마우스를 올리면 테두리만 켠다. 단추가 밑의 것을 가려 엉뚱한 것이 열린다
   
    if (text !== (useEl?.dataset.text || '')) { useEl?.remove(); useEl = null; $('plNow').style.visibility = ''; if (text) { useEl = document.createElement('button'); useEl.type = 'button'; useEl.className = 'pl-use'; useEl.dataset.pl = 'use'; useEl.dataset.text = text; useEl.innerHTML = text + (cb.touch() ? '' : '<kbd>E</kbd>'); over.append(useEl); useEl.w = useEl.offsetWidth; useEl.h = useEl.offsetHeight; useEl.low = $('plNow').offsetTop; } }
    if (!useEl) return; const [l, t, r, b] = o.box ||= Art.boundsOf(o.art), left = o.x - Math.floor(o.art.w / 2), top = o.y - o.art.h + 1, x = (left + (l + r + 1) / 2 - cam.x) * u, tags = [c, o.by].filter(c => c && inView(c) && Math.abs((c.x - cam.x) * u - x) < useEl.w / 2 + 30 && Math.abs(c.y - top - b) < 26).map(c => (c.y + 4 - cam.y) * u + 21), under = Math.max((top + b + 3 - cam.y) * u, ...tags), at = under + useEl.h > h - padH - 6 ? Math.max(6, (top + t - 3 - cam.y) * u - useEl.h) : under;
    const foot = o.wide && c ? (c.y + 4 - cam.y) * u + 21 : 0, low = foot && foot + useEl.h > h - 6, mx = foot && (c.x - cam.x) * u, away = Math.max(15 * u, c ? c.name.length * 6 + 8 : 0) + useEl.w / 2, X = !foot ? x : !low ? mx : mx + (mx + away + useEl.w / 2 > w - 6 ? -away : away), Y = !foot ? at : low ? h - useEl.h - 6 : foot;   // 벽에 붙은 것은 내 캐릭터의 발밑에 적고, 자리가 없으면 옆에 적는다
    useEl.style.transform = `translate(${snap(Math.max(6, Math.min(w - useEl.w - 6, X - useEl.w / 2)))}px,${snap(Y)}px)`; $('plNow').style.visibility = useEl.low > 60 && Y + useEl.h > useEl.low - 4 ? 'hidden' : '';   // 폰에서는 일정을 적은 줄이 아래에 있다. 겹치면 그 줄이 비킨다. 일정은 화이트보드에도 있다
  }

  /* ---- 손으로 치기 ---- */
  /* 동방에서 연주하는 동안 내가 들고 있는 파트. 이때 무대 아래에 칸이 나온다 */
  const playing = () => { const c = mine(); if (c) dress(c); if (!c || view !== 'club' || c.where !== 'club' || c.pass || c.act !== 'play' || c.held || drag?.o === c && drag.on) return ''; const k = Art.soundOf(wearing(c), ownOf(c.look)); return Core.SEATS[k] ? k : ''; };
  const recoil = (c, now) => { const h = c.hit, ms = h ? now - h.at : 1e9; return ms > 120 || c.act !== 'play' || h.part === 'drum' && h.note || still() ? 0 : (h.part === 'guitar' || h.part === 'bass' ? 2 : 1) * (1 - ms / 120); };
  /* 누가 쳤든 똑같이 들리고 보인다. 그 사람의 파트가 저절로 나오던 것을 먼저 끊고 친 음을 낸다 */
  function ring(c, part, note, late = 0) {
    const pad = Sound.padsOf(part, song)[note], now = performance.now(), side = c.dir === 'l' ? -1 : 1, drum = part === 'drum'; if (!pad) return; c.hit = { part, note, at: now }; crowd(); if (band.on && (c.mid === me || band.ctx.state === 'running')) band.tap(pad.track, pad.n, late && band.ctx.currentTime + late, part === 'mic' ? 0.34 : 0.28, Sound.kindOf(c.tone, part));
    sparks.push({ note, drum, at: now, x: c.x + (drum ? side * Art.PIECE[note][0] : (note - 6) * 3), y: drum ? c.y + Art.PIECE[note][1] : c.y - c.tall + 2 }); if (sparks.length > 40) sparks.shift(); wake();
  }
  function strike(note, late) {
    const part = playing(), c = mine(), b = padEl?.children[note]; if (!part || !pads[note]) return; listen(); ring(c, part, note, late); handAt = performance.now(); stayOn();
    if (count < 0) count = Core.parseHit(heard?.get(me))?.count ?? 0; count = (count + 1) % 100; post(['hit/' + me, Core.formatHit(part, note, count)]); if (b) { b.classList.add('on'); clearTimeout(b.off); b.off = setTimeout(() => b.classList.remove('on'), 130); }
  }
  /* 다른 사람이 친 것. 처음 받은 것은 전에 쳐 둔 것이라 소리 내지 않고, 내가 방금 보낸 것이 돌아온 것도 넘긴다 */
  function hits(raw, from = 'open') {
    heard ||= new Map(); const first = !heard.has(from), now = performance.now(), was = heard.get(from) || []; heard.set(from, Object.keys(raw || {})); for (const mid of was) if (!raw?.[mid]) heard.delete(mid);   // 자리가 바뀌면 앞사람이 친 것은 잊는다
    for (const [mid, text] of Object.entries(raw || {})) {
      if (heard.get(mid) === text) continue; heard.set(mid, text); const h = Core.parseHit(text), c = people.get(mid); if (first || !h || !root || view !== 'club' || !c || c.where !== 'club' || c.pass || mid === me && now - handAt < 3000) continue; ring(c, h.part, h.note);
    }
  }
  /* 치는 칸. 드럼은 북 넷, 나머지는 한 옥타브의 건반이고 왼쪽이 낮다. 검은 건반은 흰 건반 사이의 위쪽에 얹힌다 */
  function padRow() {
    const part = playing(), l = part ? Sound.padsOf(part, song) : [], key = part && [part, W, ...l.map(p => p.name + (p.fit || ''))].join(); if (key === padKey) return; padKey = key; pads = l; whites = l.flatMap((p, i) => (p.black ? [] : [i])); for (const [id, f] of fingers) if (f.r) fingers.delete(id);
    padEl.hidden = !part; stage.classList.toggle('jam', !!part); padEl.innerHTML = l.map((p, i) => { const k = whites.filter(w => w < i).length; return `<button type="button" data-n="${i}"${p.black ? ` class="sharp" style="left:${k / whites.length * 100}%"` : ''}>${p.fit ? '<i></i>' : ''}${p.name}${cb.touch() || p.black ? '' : `<kbd>${k + 1}</kbd>`}</button>`; }).join(''); padH = part ? padEl.offsetHeight : 0; cam.follow = true; bar();
  }
  /* 들고 있는 악기의 소리를 고르는 줄. 칸이 나와 있는 동안 도움말 앞이나 칸 바로 밑에 나온다(seatTone). 단추라서 숫자 자판은 그대로 칸을 친다 */
  function toneRow(el) {
    const part = guest || !pads.length ? '' : playing(); let row = el.querySelector('.pl-tone'); if ((row?.dataset.part || '') !== part) {
      const acts = el.querySelector('.pl-acts'), was = acts?.getBoundingClientRect().top;
      row?.remove(); el.querySelector('.pl-how').style.minHeight = ''; if (part) { el.querySelector('.pl-how').insertAdjacentHTML('beforebegin', `<div class="pl-tone" data-part="${part}"><span aria-hidden="true">소리</span><div class="seg" role="group" aria-label="${Sound.TONE_NAME[part]}">${Sound.KINDS[part].map(([k, name]) => `<button type="button" data-tone="${k}">${name}</button>`).join('')}</div></div>`); row = el.querySelector('.pl-tone'); }
      toneAt = performance.now(); if (part) seatTone(el, row, acts, was); else if (!desk()) fit();
    }
    if (part) for (const b of row.querySelectorAll('button')) { const on = b.dataset.tone === Sound.kindOf(mine().tone, part); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }
  /* 줄이 나오면 무대가 그만큼 줄어 단추들이 밀려 올라간다. 그러면 연주를 한 번 더 눌러 멈추려던 손가락이 소리를 바꾼다. 그럴 때는 줄을 칸 바로 밑, 단추들 위에 둔다.
     무대가 더 줄지 못하는 낮은 화면에서는 거꾸로 단추 밑에 있어야 단추가 제자리에 있다. 폭과 높이로 가르지 않고 재어 보아 덜 움직이는 쪽에 둔다 */
  function seatTone(el, row, acts, was) {
    const how = el.querySelector('.pl-how'), moved = () => { if (!desk()) fit(); return acts.getBoundingClientRect().top - was; }, low = Math.abs(moved()); if (low <= 16) return;   // 이만큼은 움직여도 누르던 단추가 손가락 밑에 있다
    el.prepend(row); row.classList.add('top'); let d = moved();
    if (d > 0 && !desk()) { how.style.minHeight = how.offsetHeight + d + 'px'; const left = moved(); if (left < d) d = left; else { how.style.minHeight = ''; moved(); } }   // 도움말이 두 줄에서 한 줄로 짧아졌으면 그 자리를 비워 둔다
    if (Math.abs(d) > low) { row.classList.remove('top'); how.style.minHeight = ''; how.before(row); moved(); }
  }
  /* 고르면 저장하고 그 소리를 잠깐 들려준다. 그동안 저절로 나오던 내 파트는 쉰다. 줄이 막 나왔을 때 닿은 손가락은 다른 단추를 누르던 것이라 넘긴다 */
  function chooseTone(e) {
    const b = e.target.closest('[data-tone]'), part = playing(), c = mine(); if (!b || !part || e.detail && performance.now() - toneAt < 400) return; if (e.detail) b.blur(); listen();
    const now = performance.now(), text = Sound.formatTone({ ...c.tone, [part]: b.dataset.tone }); if (text !== Sound.formatTone(c.tone)) cb.send('tone/' + me, text || null); c.tone = Sound.parseTone(text);
    c.hit = { part, note: 0, at: now }; crowd(); band.taste(part, b.dataset.tone); stayOn(); bar(); wake();
  }
  /* 손가락마다 따로 센다. 밀면 지나간 칸이 차례로 울리고, 빨리 밀어 건너뛴 흰 건반도 빠뜨리지 않는다 */
  function slide(f, n) { if (n === f.n) return; if (n < 0 || f.n < 0 || !f.r && playing() === 'drum') { if (n >= 0) strike(n); } else for (let i = f.n, k = 0; i !== n;) { i += Math.sign(n - i); if (i === n || !pads[i].black) strike(i, k++ * 0.03); } f.n = n; }
  const padOf = (e, r) => { const x = (e.clientX - r.left) / r.width * whites.length, near = Math.round(x), up = whites[near] - 1; return e.clientY < r.top + r.height * SHARP_AT[1] && Math.abs(x - near) < SHARP_AT[0] / 2 && pads[up]?.black ? up : whites[Math.max(0, Math.min(whites.length - 1, Math.floor(x)))]; }, drop = () => { if (document.activeElement?.closest?.('.pl-bar,.tb')) document.activeElement.blur(); };
  function padDown(e) { if (e.button > 0 || !pads.length) return; e.preventDefault(); drop(); const r = padEl.getBoundingClientRect(), n = padOf(e, r); fingers.set(e.pointerId, { r, n }); strike(n); try { padEl.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } }
  const padMove = e => { const f = fingers.get(e.pointerId); if (f) slide(f, padOf(e, f.r)); }, padUp = e => { fingers.delete(e.pointerId); unlock(); };
  /* 들고 있는 악기를 직접 눌러도 소리가 난다. 앞에 다른 사람이 서 있으면 그 사람이 눌린다 */
  function noteUnder(p, finger) { const c = mine(), part = playing(); if (!part || c.to || c.moving) return -1; const n = whites[Art.noteOn(part, p.x - c.x, p.y - c.y, c.dir === 'l', finger ? 4 : 1)] ?? -1, who = n < 0 ? null : under(p, finger); return n >= 0 && who && who !== c && (who.item || drawnAt(who, p)) ? -1 : n; }

  /* ---- 손과 자판 ---- */
  const pointOf = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { cx: x, cy: y, x: x * dpr / s + cam.x, y: y * dpr / s + cam.y }; };
  function under(p, finger) {
    const now = performance.now(), pad = finger ? 5 : 1;
    return [...folk().filter(c => !c.guest && !c.pass && (guest ? c.mid === me : !c.visitor)).map(c => ({ o: c, at: shown(c, now) })).filter(({ o, at }) => Math.abs(p.x - at.x) <= 12 + pad && p.y <= at.y - at.up + 3 + pad && p.y >= at.y - at.up - o.tall - pad).map(({ o, at }) => ({ o, y: at.gy })),
      ...(guest ? [] : [...items.values()]).filter(o => o.where === view && Math.abs(p.x - o.x) <= o.art.w / 2 + pad && p.y <= o.y + 1 + pad && p.y >= o.y - o.art.h - pad).map(o => ({ o, y: o.y }))].sort((a, b) => b.y - a.y)[0]?.o || null;
  }
  const hold = () => {
    const x = drag.cx * dpr / s + cam.x + drag.gx, y = drag.cy * dpr / s + cam.y + drag.gy; if (drag.o.item) { const q = Core.place(x, y, view); drag.x = q.x; drag.y = q.y; return; }
    const q = Core.spot(x, y, view), room = Core.roomOf(view), [top, bottom] = flat() ? [Core.CLUB.top - 26, Core.CLUB.bottom + 4] : [Core.FLOOR.top - 24, Core.FLOOR.bottom + 4]; drag.rx = Math.max(room.x + 6, Math.min(room.x + room.w - 6, x)); drag.ry = Math.max(top, Math.min(bottom, y)); if (Math.abs(q.x - drag.x) > 0.8) drag.o.dir = q.x < drag.x ? 'l' : 'r'; drag.x = q.x; drag.y = q.y;
  };
  function down(e) {
    const n = e.button > 0 || drag ? -1 : noteUnder(pointOf(e), e.pointerType !== 'mouse'); if (n >= 0) { drop(); fingers.set(e.pointerId, { n }); strike(n); try { cv.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } return; }
    unlock(); if (e.button > 0 || drag) return;
    const p = pointOf(e), thing = thingAt(p, e.pointerType !== 'mouse'), o = thing && !thing.by ? null : under(p, e.pointerType !== 'mouse'); if (document.activeElement?.closest?.('.pl-bar,.tb')) document.activeElement.blur();
    if (bug.tap(p, e.pointerType !== 'mouse', s / dpr, !!o)) return;   // 잡았으면 걷거나 끌지 않는다
    try { cv.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } const busy = o?.dive || o?.carry; if (o && !busy) quit(o);   // 뛰어든 사람과 받는 사람은 끝날 때까지 건드리지 않는다
    drag = { id: e.pointerId, thing, o: busy ? null : o, ...p, sx: p.cx, sy: p.cy, on: false, gx: o ? o.x - p.x : 0, gy: o ? o.y - p.y : 0, from: { ...cam }, x: o?.x, y: o?.y };
  }
  function move(e) {
    const f = fingers.get(e.pointerId); if (f) { slide(f, noteUnder(pointOf(e), true)); return; }
    if (!drag) { if (e.pointerType === 'mouse') point(pointOf(e)); return; }
    if (e.pointerId !== drag.id) return;
    const p = pointOf(e); drag.cx = p.cx; drag.cy = p.cy;
    if (!drag.on) { if (Math.hypot(p.cx - drag.sx, p.cy - drag.sy) < (e.pointerType === 'mouse' ? 4 : 9)) return; drag.on = true; cv.style.cursor = 'grabbing'; if (drag.o) { drag.o.to = null; drag.o.goal = ''; drag.o.held = false; } }
    if (drag.o) hold(); else { cam.follow = false; cam.x = drag.from.x - (p.cx - drag.sx) * dpr / s; cam.y = drag.from.y - (p.cy - drag.sy) * dpr / s; }
    wake();
  }
  /* 마우스가 가리키는 것. 이름을 누르러 내려가는 동안 꺼지지 않게 조금 벗어나도 그대로 둔다 */
  function point(p) { const was = hover; hover = thingAt(p) || (was && !under(p) && usable(was) && offBy(was, p) < 6 ? was : null); cv.style.cursor = hover || noteUnder(p) >= 0 ? 'pointer' : under(p) ? 'grab' : ''; if (hover !== was) wake(); }
  /* 치다가 빗나간 것은 걸으라는 뜻이 아니다: 방금까지 치고 있었거나, 내 악기 둘레와 칸 바로 위를 눌렀을 때 */
  const slip = p => { const c = mine(); return !!playing() && !c.to && !c.moving && (performance.now() - handAt < 600 || p.cy > H / dpr - padH - 16 || Math.abs(p.x - c.x) < 24 && p.y > c.y - c.tall && p.y < c.y + 18); };
  function up(e) {
    if (fingers.delete(e.pointerId)) { unlock(); return; }
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag, now = performance.now(); drag = null; cv.style.cursor = '';
    if (d.on) { if (d.o) { d.o.x = d.x; d.o.y = d.y; if (!d.o.item) { d.o.held = false; d.o.hopAt = now - Core.HOP.ms * 0.62; } push(d.o, d.o.act, d.o); } }
    else if (e.type === 'pointerup') { if (d.o?.item) pick(picked === d.o.id ? '' : d.o.id); else if (d.o && !d.thing) { pick(''); hop(d.o); } else if (picked) pick(''); else if (d.thing) use(d.thing); else if (mine() && !slip(pointOf(e))) goTo(pointOf(e)); }
    wake();
  }
  const busyElsewhere = t => document.querySelector('.modal') || t?.closest?.('input,textarea,select,[contenteditable]');
  function keyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || busyElsewhere(e.target)) return; unlock(); if (!mine()) { if (e.code === 'KeyE' && !e.repeat && aim && (aim.wide || /^(edge|door)$/.test(aim.part))) { e.preventDefault(); use(aim); } return; }   // 이름을 고르지 않아도 표지판과 문은 쓰고, 벽에 붙은 것은 읽는다
    const k = KEYS[e.code], onButton = e.target.closest?.('button,a,summary');
    if (k) { e.preventDefault(); if (!keys.has(k)) { hero(); keys.add(k); cam.follow = true; mark = null; wake(); } return; }
    if (e.repeat || onButton && (e.code === 'Space' || e.key === 'Enter')) { if (e.repeat && e.code === 'Space' && !onButton) e.preventDefault(); return; }
    if (e.code === 'KeyE' && aim && view !== 'club') { e.preventDefault(); use(aim); return; }
    if (view === 'club') { const n = /^(?:Digit|Numpad)([1-8])$/.exec(e.code), go = e.code !== 'KeyE' ? null : aim ? () => use(aim) : Core.holds(mine()) ? () => perform('play') : null; if (n && playing() || go) { e.preventDefault(); if (go) go(); else strike(e.shiftKey && pads[whites[n[1] - 1]].track !== 'kick' ? Math.min(pads.length - 1, whites[n[1] - 1] + 1) : whites[n[1] - 1]); return; } }
    const run = { Space: () => hop(hero()), KeyZ: () => perform('play'), KeyX: () => perform('cheer'), KeyC: () => perform('sit'), KeyV: dive, Digit1: () => effect('fire'), Digit2: () => effect('smoke'), KeyB: () => perform('mosh'), KeyN: slam, Digit3: () => effect('paper'), Digit4: () => effect('wall'), Digit5: () => effect('pit'), Digit6: () => effect('disco'), KeyM: () => perform('dance'), Enter: () => $('plSay')?.focus() }[e.code]; if (run) { e.preventDefault(); run(); }
  }
  function settle() { const c = mine(); if (c && !c.dive) push(c, c.act, c); wake(); }
  function letGo() { if (keys.size) { keys.clear(); settle(); } }
  function keyUp(e) { const k = KEYS[e.code]; if (k && keys.delete(k)) { if (!keys.size) settle(); else wake(); } }
  function speak() { const t = $('plSay'), text = Core.cleanSay(t?.value); if (!t) return; t.value = ''; t.blur(); if (text) cb.say(me, text); }
  function click(e) {
    const b = e.target.closest('[data-pl]'); if (!b) return; unlock();
    if (e.detail) b.blur();                                          // 마우스로 누른 단추에 자판이 남아 있으면 스페이스가 점프가 되지 않는다
    const o = items.get(picked);
    if (b.dataset.pl === 'use') { if (aim) use(aim); return; }
    ({ say: speak, play: () => perform('play'), cheer: () => perform('cheer'), sit: () => perform('sit'), hop: () => hop(hero()), stage: () => turn('stage'), club: () => turn('club'), board: () => turn('board'), intro: () => turn('intro'), ice: () => turn('ice'), write() { linger(); cb.wall?.box(true); }, read() { linger(); cb.wall?.box(false); }, mycard() { linger(); cb.card?.(me, true); }, dive, sound: () => sound(), fire: () => effect('fire'), smoke: () => effect('smoke'), paper: () => effect('paper'), wall: () => effect('wall'), pit: () => effect('pit'), disco: () => effect('disco'), dance: () => perform('dance'), mosh: () => perform('mosh'), slam, hush: () => cb.say(me, null),
      flip() { if (!o) return; o.dir = o.dir === 'l' ? 'r' : 'l'; push(o); wake(); }, redraw() { if (o) cb.redraw(o.id); pick(''); }, away() { if (o) cb.away(o.id); pick(''); } })[b.dataset.pl]?.();
  }
  function sayKey(e) { if (e.target.id !== 'plSay') return; if (e.key === 'Escape') { e.target.blur(); e.stopPropagation(); return; } if (e.key !== 'Enter') return; if (e.isComposing) e.target.addEventListener('compositionend', () => setTimeout(speak, 0), { once: true }); else { e.preventDefault(); speak(); } }
  /* 브라우저는 화면을 한 번 누른 뒤에야 소리를 내준다. 전에 켜 두었으면 처음 누를 때 이어서 켠다 */
  function unlock() { if (loud && !document.hidden && (!band.on || band.ctx?.state === 'suspended')) band.start(); }

  /* ---- 열고 닫기 ---- */
  const desk = () => matchMedia('(min-width: 1000px)').matches;   // 폰에서는 무대의 높이를 fit이 정한다. 크기가 바뀌었다는 알림 안에서 또 바꾸면 사파리가 오류로 적으므로 다음 장에 한다
  function fit() {
    if (!root) return;
    const room = window.innerHeight - (stage.getBoundingClientRect().top + window.scrollY); stage.style.height = desk() ? '' : Math.max(200, Math.min(300, room - 64), room - $('plBar').offsetHeight) + 'px';   // 폰을 눕히면 낮아서, 발밑과 단추 한 줄은 보이게 무대를 줄인다
    const r = stage.getBoundingClientRect(); dpr = Math.max(1, window.devicePixelRatio || 1); W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const z = s; s = Core.zoomFor(r.width, r.height, dpr, view); cam.set = cam.set && z === s && performance.now() - toneAt < 400; if (art) { art.board = null; if (!hang.at.size) art.intro = null; } tagH = 0; for (const c of people.values()) c.bw = 0; if (seen !== W + 'x' + H) { seen = W + 'x' + H; if (raf) { cancelAnimationFrame(raf); raf = 0; } clearTimeout(timer); tick(performance.now()); } else wake();
  }
  function mount(el) {
    root = el; openedAt = performance.now(); el.innerHTML = stageHTML(guest); stage = $('plStage'); cv = $('plCanvas'); ctx = cv.getContext('2d'); over = $('plOver'); barMine = null; seen = null; cam = { x: 0, y: 0, follow: true, set: false }; clock = ''; led.strip = null; picked = ''; pickEl = call = null;
    art ||= { room: toCanvas(Art.drawRoom()), lights: [0, 1].map(i => toCanvas(Art.drawLights(i))), colors: Art.LIGHTS.slice(1).map(c => [0, 1].map(i => toCanvas(Art.drawLights(i, c)))), cat: [true, false].map(a => toCanvas(Art.drawCat(a))), notes: [0, 1].map(i => toCanvas(Art.drawNote(i))), shadow: [18, 40].map(w => toCanvas(Art.drawShadow(w))), puffs: [14, 20, 26].map(w => toCanvas(Art.drawPuff(w))) };
    props.forEach(o => { o.cv ||= toCanvas(o.art); }); for (const c of people.values()) c.tag = c.bub = null;
    const on = (t, k, fn, o) => { t.addEventListener(k, fn, o); off.push(() => t.removeEventListener(k, fn, o)); };
    on(cv, 'pointerdown', down); on(cv, 'pointermove', move); on(cv, 'pointerup', up); on(cv, 'pointercancel', up); on(cv, 'contextmenu', e => e.preventDefault());
    on(document, 'keydown', keyDown); on(document, 'keyup', keyUp); on(window, 'blur', letGo); on(root, 'click', click); on(root, 'click', chooseTone); on(root, 'keydown', sayKey); on(document, 'visibilitychange', () => { if (document.hidden) band.stop(); else if (loud) band.start(); });
    on(root, 'change', e => { if (e.target.id !== 'plGen') return; const gen = Number(e.target.value); e.target.value = ''; e.target.blur(); toGen(gen); });
    if (!guest) on($('plSong'), 'change', e => { cb.send('show/song', e.target.value); e.target.blur(); });
    padEl = document.createElement('div'); padEl.className = 'pl-pads'; padEl.hidden = true; padEl.setAttribute('role', 'group'); padEl.setAttribute('aria-label', '손으로 치기'); stage.append(padEl); padKey = ''; pads = []; padH = 0; hover = aim = useEl = heard = null; sparks = []; fingers.clear(); count = -1;
    on(padEl, 'pointerdown', padDown); on(padEl, 'pointermove', padMove); on(padEl, 'pointerup', padUp); on(padEl, 'pointercancel', padUp); on(padEl, 'mousedown', e => e.preventDefault()); on(padEl, 'contextmenu', e => e.preventDefault()); on(padEl, 'click', e => { const b = e.target.closest('button'); if (b && !e.detail) strike(Number(b.dataset.n)); });
    on(stage, 'pointerleave', () => { if (hover) { hover = null; wake(); } });
    if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => { if (desk()) fit(); else requestAnimationFrame(fit); }); ro.observe(stage); off.push(() => ro.disconnect()); } on(window, 'resize', fit); document.fonts?.load("12px Galmuri11", '가나다').then(() => { for (const c of people.values()) c.bw = 0; led.strip = null; if (art.club) art.club.text = ''; art.board = art.intro = art.ice = art.empty = null; wake(); }, () => {});
    band.setSong(song); labels(); songs(); bar(); fit();
  }
  function unmount() { letGo(); if (mine()?.dive) land(mine(), performance.now()); band.stop(); root = null; off.forEach(f => f()); off = []; cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0; drag = null; mark = null; for (const c of people.values()) { c.tag = c.bub = null; } }
  const bug = Bug.createBug({ toCanvas, still, folk, shown, wake, band, me: mine, name: mid => cb.nameOf(mid), guest, club: () => !!root && view === 'club', sign: () => $('plNow'), eye: () => ({ x: cam.x, y: cam.y, w: W / s, h: H / s }) });
  return {
    bug,
    hits, update, mount, unmount, band, pick, photo, get root() { return root; }, get me() { return me; }, get look() { const c = mine(); return c && wearing(c); }, get shelf() { return shelf; }, get song() { return song; }, get full() { return full; }, get crew() { return crew; }, get view() { return view; }, turn, loud: () => loud, wake,
    where: id => { const c = people.get(id) || items.get(id); return c ? { x: c.x, y: c.y, act: c.act, dir: c.dir, place: c.where, part: c.part, pass: !!c.pass, held: !!c.held, moving: !!c.moving, dive: !!c.dive, surf: !!c.dive?.surf } : null; },
    screenOf: id => { const c = people.get(id) || items.get(id), r = cv?.getBoundingClientRect(); return c && r ? { x: r.left + (c.x - cam.x) * s / dpr, y: r.top + (c.y - cam.y) * s / dpr, dot: s / dpr } : null; },
    middle: () => ({ x: Math.round(cam.x + W / s / 2), y: flat() ? 190 : 226, where: view }), here: () => NAME[view],
    notes(fresh) { if (art) art.board = null; if (view !== 'board') return; if (fresh) { cam.follow = false; cam.x = 1e4; cam.y = 0; } wake(); }, wallOrder: () => hang.order, get frozen() { return shelf2.order.map(id => frozen.find(o => o.id === id)); },
  };
}
