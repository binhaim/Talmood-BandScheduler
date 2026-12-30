// 놀이터의 리듬 게임. 지금 트는 곡에서 내 악기의 줄을 네 칸짜리 악보로 바꾸고, 맞게 치면 그 음이 난다.
// 5칸 펌프를 고르면 같은 음을 두 발로 밟는 다섯 칸으로 바꾸고, 화살표가 아래에서 올라온다. 고르는 음과 판정과 점수는 같고, 순위와 키는 따로다.
// 나머지 파트는 밴드가 연주한다. 기록은 cb.save로 넘긴다.
import * as Art from './play-art.js?v=2026123109';
import * as Sound from './play-sound.js?v=2026123109';
import { bestKey, hash } from './play-core.js?v=2026123109';
import { esc, toCanvas, songById, still } from './play-ui.js?v=2026123109';

export const PARTS = [['drum', '드럼'], ['bass', '베이스'], ['guitar', '기타'], ['keys', '키보드'], ['mic', '보컬']];
const INKS = ['#ff4470', '#ffc933', '#35b8ff', '#57e08a'], LANES = 4;
/* 칸마다 치는 키. 글자가 아니라 자판의 자리(e.code)로 적어서, 한글로 놓여 있어도 같은 키다. 고른 것은 그 기기에만 남는다.
   Esc, Tab, Enter, Shift 같은 키는 창을 닫거나 단추를 누르는 데 쓰여서 고를 수 없다 */
export const KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const ARROWS = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'], SIGN = new Map(Object.entries({ Space: 'Space', ArrowLeft: '←', ArrowDown: '↓', ArrowUp: '↑', ArrowRight: '→', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' }));
export const keyName = code => { const m = /^(?:Key([A-Z])|Digit(\d)|Numpad(\d))$/.exec(code); return m ? m[1] || m[2] || 'Num ' + m[3] : SIGN.get(code) || ''; };
export function parseKeys(text, first = KEYS) { const l = typeof text === 'string' ? text.split(',') : [], n = first.length; return l.length === n && new Set(l).size === n && l.every(keyName) ? l : [...first]; }
/* 그 칸의 키를 바꾼다. 다른 칸이 쓰던 키면 두 칸이 서로 바꾼다 */
export function swapKey(keys, lane, code) { const l = [...keys], other = l.indexOf(code); if (other >= 0) l[other] = l[lane]; l[lane] = code; return l; }
/* 펌프의 처음 키. 자판에 놓인 모양이 발판과 같다: Z는 왼쪽 아래, Q는 왼쪽 위, S는 가운데, E는 오른쪽 위, C는 오른쪽 아래. 숫자 키패드의 1 7 5 9 3도 같은 모양이다 */
export const KEYS5 = ['KeyZ', 'KeyQ', 'KeyS', 'KeyE', 'KeyC'];
const NUMPAD = ['Numpad1', 'Numpad7', 'Numpad5', 'Numpad9', 'Numpad3'], extraOf = keys => (keys.length > LANES ? NUMPAD : ARROWS);
/* 방향키(펌프는 숫자 키패드)는 따로 고르지 않아도 된다. 방향키는 하나라도 고르면 고른 대로만 듣는다. 숫자 키패드는 키마다 제 발판이 정해져 있어서, 고르지 않은 것은 언제나 제 발판을 친다 */
const extraOn = keys => (keys.length > LANES ? NUMPAD.some(k => !keys.includes(k)) : !keys.some(k => ARROWS.includes(k)));
export const laneOf = (keys, code) => { const l = keys.indexOf(code); return l >= 0 || !extraOn(keys) ? l : extraOf(keys).indexOf(code); };
const TRACK = { drum: ['kick', 'snare', 'hat', 'crash'], bass: ['bass'], guitar: ['guitar'], keys: ['keys'], mic: ['voice'] };
/* 난이도 열 단계. 올라갈수록 음이 많아지고, 빨리 내려오고, 딱 맞게 쳐야 하고, 나중에는 곡까지 빨라진다.
   [이름, 1초에 칠 음의 수, 음이 내려오는 시간, 완벽과 좋음의 폭(ms), 곡의 빠르기, 음과 음 사이의 최소 시간] */
export const LEVELS = [
  ['쉬움', 1.5, 1900, 80, 160, 1, 400], ['보통', 2.3, 1700, 70, 140, 1, 280], ['어려움', 3.2, 1500, 62, 125, 1, 200], ['매우 어려움', 4.3, 1350, 55, 115, 1, 150], ['손목 시큰', 5.5, 1200, 50, 105, 1, 110],
  ['물집 터짐', 6.8, 1080, 46, 96, 1.05, 80], ['줄 끊어짐', 8.2, 970, 42, 88, 1.1, 0], ['앰프 폭발', 9.8, 880, 38, 80, 1.16, 0], ['경찰 출동', 11.6, 800, 34, 72, 1.23, 0], ['록의 신', 13.5, 720, 30, 64, 1.3, 0],
].map(([name, rate, fall, great, good, speed, gap], i) => ({ no: i + 1, name, rate, fall, great, good, speed, gap }));
export const levelOf = no => LEVELS[Math.max(1, Math.min(LEVELS.length, Math.round(Number(no)) || 2)) - 1];
const ROUND_MS = 34000, FULL = 100;                               // 한 판의 길이, 난이도 한 칸의 만점

/* 악보 만들기. 칠 수 있는 자리를 중요한 순서로 줄 세우고, 난이도가 바라는 수만큼 앞에서부터 고른다. 그래서 어려운 악보에는 쉬운 악보의 음이 그대로 들어 있다.
   순서: 원래 있는 음 → 쉬는 자리를 채우는 음 → 같이 누르는 음. 같은 종류끼리는 큰 박이 먼저다 */
const PULSE = [0, 40, 28, 44, 18, 42, 32, 46, 10, 41, 30, 45, 20, 43, 34, 47];   // 한 마디 열여섯 칸이 얼마나 센 박인지. 작을수록 세다
const spread = n => { let r = 0; for (let b = 0; b < 6; b++) if (n >> b & 1) r |= 32 >> b; return r; };                 // 모자랄 때 한쪽 마디에 몰리지 않게 고르는 순서
export function chartOf(song, part, no = 2, five = false) {
  const lv = levelOf(no), ms = Sound.stepMs(song) / lv.speed, lead = Math.max(12, Math.ceil(1500 / ms / 4) * 4), len = Sound.songSteps(song), rounds = Math.max(1, Math.round(ROUND_MS / (ms * len))), steps = len * rounds, drum = part === 'drum', track = TRACK[part][0], pool = [];
  const add = (i, rank, h) => pool.push({ i, w: (five && rank > 70 && rank < 90 && leapAt(i, lv.no) ? 1 : rank) + PULSE[i % 16], h: { track, n: 0, len: 1, ...h } });
  if (!TRACK[part].some(t => song[t])) return { notes: [], steps, ms, lead, mine: new Set() };
  let last = null, since = 0; if (!drum) for (let i = 0; i < len && !last; i++) { last = Sound.noteAt(song[track], i); since = i - 999; }
  for (let i = 0; i < steps; i++) {
    if (five && drum && !TRACK.drum.some(k => Sound.noteAt(song[k], i))) add(i, 92, { track: '', with: true });   // 느린 곡의 높은 단계에서도 두 발을 다 쓴다
    if (drum) {
      const hit = ['crash', 'snare', 'kick', 'hat'].filter(k => Sound.noteAt(song[k], i)); hit.forEach((k, j) => add(i, j ? 72 : k === 'hat' ? 8 : 0, { lane: TRACK.drum.indexOf(k), track: k, own: true }));
      if (!hit.length) add(i, 50, { track: '' }); else if (hit.length < 2) add(i, 74, { track: '', with: true }); continue;
    }
    const x = Sound.noteAt(song[track], i); if (x) { last = x; since = i; } const held = i - since < last.len, up = [0, 7, 12, 7][i % 4];
    if (x) add(i, 0, { n: x.n, end: i + x.len, own: true }); else if (held && (i - since) % 4 === 0) add(i, 4, { n: last.n, end: since + last.len }); else add(i, held ? 54 : 50, { n: last.n + up });   // 길게 끄는 음은 박마다 다시 칠 수 있다
    add(i, x ? 72 : 90, { n: last.n + 12, with: true });
  }
  pool.sort((a, b) => a.w - b.w || spread(a.i >> 4) - spread(b.i >> 4) || a.i - b.i);
  const want = Math.round(lv.rate * steps * ms / 1000), at = new Map(); let count = 0; const near = Math.ceil(lv.gap / ms) - 1;
  for (const { i, h } of pool) {
    if (count >= want) break; const here = at.get(i); if (h.with && (!here || lv.no < 4) || drum && here && lv.no < 4) continue;
    if (five && here?.length > 1) continue;   // 발은 둘이다
    if (!here) { let tight = false; for (let d = 1; d <= near && !tight; d++) tight = at.has(i - d) || at.has(i + d); if (tight) continue; at.set(i, [h]); } else here.push(h); count++;
  }
  if (five) { const notes = tread(at, song, ms, steps, drum); return { notes, steps, ms, lead, mine: new Set(notes.filter(n => n.own).map(n => n.i + n.track)) }; }
  /* 칸 정하기. 음이 오르내리는 쪽으로 옮겨 가고, 빠르게 이어질 때는 같은 손가락을 두 번 쓰지 않고 두 손을 번갈아 쓴다 */
  const order = [...at.keys()].sort((a, b) => a - b), notes = []; let lane = 1, was = null, prev = [], before = -99;
  order.forEach((i, j) => {
    const gap = (i - before) * ms, used = [], l = at.get(i).sort((a, b) => (a.lane === undefined) - (b.lane === undefined) || !!a.with - !!b.with);
    for (const { end, with: along, own, ...h } of l) {
      if (drum && h.track && (used.includes(h.lane) || gap < 130 && prev.includes(h.lane))) delete h.lane;   // 빠른 킥은 페달 두 개를 밟듯 다른 칸과 나눠 친다
      if (h.lane === undefined) {
        const way = along ? 2 : was === null || h.n === was ? 0 : h.n > was ? 1 : -1, aim = along ? 3 - lane : lane + way < 0 ? 1 : lane + way > 3 ? 2 : lane + way; let best = 9;
        for (let k = 0; k < LANES; k++) { if (used.includes(k)) continue; const cost = Math.abs(k - aim) + (gap < 230 && prev.includes(k) ? 4 : 0) + (gap < 140 && !along && k < 2 === lane < 2 ? 0.7 : 0) + (k + i & 1) * 0.1; if (cost < best) { best = cost; h.lane = k; } }
        if (drum) h.track ||= TRACK.drum[h.lane]; else if (!along) was = h.n;
      }
      if (!along) lane = h.lane; used.push(h.lane); if (end) h.len = Math.max(1, Math.min(end, order[j + 1] ?? steps) - i);
      notes.push({ t: i * ms + (song.swing && i % 4 === 2 ? ms * 0.66 : 0), i, own: !!own, ...h });
    }
    prev = used; before = i;
  });
  return { notes, steps, ms, lead, mine: new Set(notes.filter(n => n.own).map(n => n.i + n.track)) };
}
/* 펌프에서 두 발로 같이 뛰는 자리: 네 단계부터 마디의 첫 박, 여섯 단계부터 반 마디마다, 아홉 단계부터 박마다. 거기서 음이 새로 날 때만이다 */
const leapAt = (i, no) => no >= 4 && i % 16 === 0 || no >= 6 && i % 8 === 0 || no >= 9 && i % 4 === 0;
/* 펌프의 칸 정하기. 칸은 기계의 차례대로 ↙ ↖ ● ↗ ↘. 두 발로 밟는다고 치고 왼발과 오른발을 번갈아 쓴다. 왼발은 왼쪽 둘과 가운데, 오른발은 오른쪽 둘과 가운데만 밟아서 다리가 꼬이지 않고, 둘이 같이 나올 때도 한 발에 하나씩이다.
   북은 소리마다 자리가 있고(킥은 가운데, 스네어는 아래, 하이햇과 크래시는 위), 나머지 파트는 음이 올라가면 위, 내려가면 아래를 밟는다 */
const FEET = [[0, 1, 2], [2, 3, 4]], ROW = [-1, 1, 0, 1, -1], DRUM_ROW = { kick: 0, snare: -1, hat: 1, crash: 1 }, DRUM_AT = ['snare', 'hat', 'kick', 'hat', 'snare'];
function tread(at, song, ms, steps, drum) {
  const order = [...at.keys()].sort((a, b) => a - b), notes = [], seen = [-1e9, -1e9, -1e9, -1e9, -1e9], tired = [0, 0, 0, 0, 0]; let foot = -1, was = null, prev = [], before = -1e9, mid = 0;
  order.forEach((i, j) => {
    const t = i * ms + (song.swing && i % 4 === 2 ? ms * 0.66 : 0), gap = t - before, l = at.get(i).sort((a, b) => !!a.with - !!b.with);
    const rows = l.map(h => (drum ? DRUM_ROW[h.track] : h.with ? undefined : was === null ? 0 : Math.sign(h.n - was))), taste = lane => (hash(i % 64 + '.' + lane) % 8) / 16;
    const cost = (lane, row) => (row === undefined ? 0 : Math.abs(ROW[lane] - row)) + (t - seen[lane] < 125 ? 99 : prev.includes(lane) ? 1.5 : 0) + tired[lane] * 0.5 + taste(lane) - (lane === 2 ? Math.min(1.5, Math.max(0, notes.length * 0.22 - mid) * 0.5) : 0);   // 가운데를 한동안 안 밟았으면 그리로 부른다
    let best = 1e9, lanes = [], next = -1; const take = (c, on, f) => { if (c < best) { best = c; lanes = on; next = f; } };
    if (l.length > 1) { for (const a of FEET[0]) for (const b of FEET[1]) { if (a === b) continue; const c = a + b === 4 ? 0 : 0.4; take(c + cost(a, rows[0]) + cost(b, rows[1]), [a, b], -1); take(c + cost(b, rows[0]) + cost(a, rows[1]), [b, a], -1); } }   // 양쪽이 마주 보는 짝을 조금 더 좋아한다
    else for (const f of [0, 1]) { if (f === foot && gap < 350) continue; for (const lane of FEET[f]) take(cost(lane, rows[0]) + (f === foot ? 0.7 : 0), [lane], f); }   // 느릴 때는 같은 발로 두 번 디뎌도 된다
    const beat = l.map(h => h.track); l.forEach(({ end, with: along, own, ...h }, k) => {
      const lane = lanes[k]; if (drum) h.track = beat[k] ||= [DRUM_AT[lane], 'kick', 'hat'].find(d => !beat.includes(d)); else if (!along) was = h.n; if (end) h.len = Math.max(1, Math.min(end, order[j + 1] ?? steps) - i);
      notes.push({ t, i, own: !!own, ...h, lane });
    });
    for (let k = 0; k < 5; k++) tired[k] *= 0.8; for (const k of lanes) { tired[k]++; seen[k] = t; if (k === 2) mid++; } foot = next; prev = lanes; before = t;
  });
  return notes;
}
export const judge = (off, no = 2) => { const l = levelOf(no); return Math.abs(off) <= l.great ? 'great' : Math.abs(off) <= l.good ? 'good' : ''; };
/* 백분율 점수. 완벽 1, 좋음 0.6이고, 음이 없는데 누르면 0.25를 깎는다. 안 그러면 마구 누르는 쪽이 이긴다 */
export const percent = (great, good, all, stray = 0) => (all ? Math.max(0, Math.round((great + good * 0.6 - stray * 0.25) / all * 100)) : 0);
export const scoreOf = (p, no) => Math.round(p * levelOf(no).no * FULL / 100);
export const rankOf = p => (p >= 95 ? '전설의 록스타' : p >= 85 ? '헤드라이너' : p >= 70 ? '무대 체질' : p >= 50 ? '합주실 단골' : p >= 25 ? '연습이 필요해' : '일단 튜닝부터');
/* 기록 한 줄: '점수,이어 친 수,파트,난이도,시각' */
export const formatBest = b => [b.score, b.combo, b.part, b.level, Math.round(b.ts)].join(',');
export function parseBest(text) { const m = /^(\d{1,4}),(\d{1,4}),([a-z]{3,6}),(\d{1,2}),(\d{10,15})$/.exec(typeof text === 'string' ? text : ''), no = Number(m?.[4]); return m && no >= 1 && no <= LEVELS.length && Number(m[1]) <= no * FULL && PARTS.some(([k]) => k === m[3]) ? { score: Number(m[1]), combo: Number(m[2]), part: m[3], level: no, ts: Number(m[5]) } : null; }

/* ---- 펌프의 그림. 왼쪽 아래를 보는 화살표 하나를 뒤집어 네 칸에 쓰고, 가운데는 발자국이 찍힌 판이다 ---- */
const INKS5 = [INKS[2], INKS[0], INKS[1], INKS[0], INKS[2]], SPOTS = ['왼쪽 아래', '왼쪽 위', '가운데', '오른쪽 위', '오른쪽 아래'], CELL = 17;   // 기계처럼 아래는 파랑, 위는 빨강, 가운데는 노랑. 그림은 테두리까지 열일곱 칸이다
const ARROW = ['...............', '...........##..', '..........####.', '.##......#####.', '####....#####..', '####...#####...', '####..#####....', '####.#####.....', '#########......', '########.......', '#######........', '###########....', '############...', '############...', '###########....'];
const STEP = ['.#############.', '###############', '###oo#####oo###', '##oooo###oooo##', '##oooo###oooo##', '##oooo###oooo##', '###ooo###ooo###', '####oo###oo####', '####oo###oo####', '###############', '###ooo###ooo###', '###ooo###ooo###', '###############', '###############', '.#############.'];
const shade = (ink, to, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(ink.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
/* edge는 테두리의 색, fill은 (위가, 아래가, 옆이 비었나) => 안쪽의 색, mark는 발자국의 색 */
function stamp(lane, edge, fill, mark = '') {
  let rows = lane === 2 ? STEP : lane > 2 ? ARROW.map(r => [...r].reverse().join('')) : ARROW; if (lane === 1 || lane === 3) rows = [...rows].reverse();
  const at = (x, y) => (rows[y]?.[x] || '.') !== '.', cv = document.createElement('canvas'); cv.width = cv.height = CELL; const ctx = cv.getContext('2d');
  for (let y = -1; y < 16; y++) for (let x = -1; x < 16; x++) { const beside = !at(x - 1, y) || !at(x + 1, y), ink = at(x, y) ? rows[y][x] === 'o' && mark || fill(!at(x, y - 1), !at(x, y + 1), beside) : at(x, y - 1) || at(x, y + 1) || at(x - 1, y) || at(x + 1, y) ? edge : ''; if (ink) { ctx.fillStyle = ink; ctx.fillRect(x + 1, y + 1, 1, 1); } }
  return cv;
}
let art5 = null;
/* 올라오는 화살표, 위의 빈 자리(록의 신은 금색 테두리), 밟았을 때의 자리 */
const pumpArt = () => (art5 ||= { note: INKS5.map((ink, l) => stamp(l, '#0e0e0e', (up, down) => (up ? shade(ink, 255, 0.5) : down ? shade(ink, 0, 0.35) : ink), shade(ink, 0, 0.62))), well: INKS5.map((_, l) => stamp(l, '', (...open) => (open.includes(true) ? '#a8a8a8' : '#101010'))), gold: INKS5.map((_, l) => stamp(l, '', (...open) => (open.includes(true) ? '#ffc933' : '#101010'))), lit: INKS5.map((ink, l) => stamp(l, '', (...open) => (open.includes(true) ? '#ffffff' : ink))), white: INKS5.map((_, l) => stamp(l, '', () => '#ffffff')) });

export function createGame(cb) {
  let root = null, off = [], raf = 0, timer = 0, band = null, part = '', level = levelOf(cb.pref('level')).no, late = Number(cb.pref('late')) || 0, keys = parseKeys(cb.pref('keys')), wait = -1, eaten = '', ended = -1e9, songId = '', g = null, W = 0, H = 0, dpr = 1, resume = false, faces = [], fingers = new Map();
  let five = cb.pref('style') === '5'; const slot = () => bestKey(songId, five), firstKeys = () => (five ? KEYS5 : KEYS), myKeys = () => parseKeys(cb.pref(five ? 'keys5' : 'keys'), firstKeys()); keys = myKeys();   // 5칸 펌프인가. 순위와 키는 4칸과 따로다
  const $ = id => root?.querySelector('#' + id), song = () => songById(songId, cb.stage.shelf), me = () => cb.me(), look = () => cb.look?.() || Art.parseLook(cb.data().looks[me()]) || (me() ? Art.plainLook(hash(me()), cb.part(me())) : Art.TEMPLATES[0].look);
  const mine = () => { const l = look(), own = l.inst === 'my' ? cb.stage.shelf.get(l.shape)?.art : null, k = Art.soundOf(l, own); return PARTS.some(([p]) => p === k) ? k : 'guitar'; };
  const songName = () => cb.stage.shelf.get(songId)?.name || Sound.SONGS.find(s => s.id === songId)?.name || Sound.SONGS[0].name, parts = () => PARTS.filter(([k]) => TRACK[k].some(t => song()[t]));

  function board() {
    const l = Object.entries(cb.data().best?.[slot()] || {}).map(([mid, v]) => ({ mid, name: cb.nameOf(mid), ...parseBest(v) })).filter(x => x.name && x.score !== undefined).sort((a, b) => b.score - a.score || b.combo - a.combo || a.ts - b.ts).slice(0, 10);
    return l.length ? `<ol class="gm-best">${l.map((x, i) => `<li class="${x.mid === me() ? 'me' : ''}"><i>${i + 1}</i><b>${esc(x.name)}</b><span>${PARTS.find(([k]) => k === x.part)[1]} · ${x.level} ${LEVELS[x.level - 1].name}</span><em>${x.score}점</em></li>`).join('')}</ol>` : '<p class="mut">아직 기록이 없습니다. 첫 기록을 남겨 보세요.</p>';
  }
  const ranks = () => `<h3>${esc(songName())}${five ? ' 5칸 펌프' : ''} 순위</h3>${board()}`;
  /* 난이도는 키가 커지는 막대 열 개. 누르거나 끌어서 고른다 */
  const levelText = () => { const c = chartOf(song(), part, level, five), n = c.notes.length / (c.steps * c.ms / 1000), { speed } = levelOf(level); return `1초에 ${n < 4 ? n.toFixed(1) : Math.round(n)}번쯤 칩니다${speed > 1 ? `. 곡도 ${speed}배 빨라집니다` : ''}`; };
  function setLevel(no) {
    no = levelOf(no).no; if (no !== level) { level = no; cb.pref('level', String(no)); } const el = $('gmLv'); if (!el) return; const { name } = levelOf(level);
    [...el.children].forEach((b, i) => b.classList.toggle('on', i < level)); el.setAttribute('aria-valuenow', level); el.setAttribute('aria-valuetext', name); $('gmLvN').textContent = `${level} ${name}`; $('gmLvT').textContent = levelText();
  }
  const levelAt = e => { const r = $('gmLv').getBoundingClientRect(); setLevel(Math.max(1, Math.min(LEVELS.length, Math.ceil((e.clientX - r.left) / r.width * LEVELS.length)))); };
  /* 고르는 화면. 끝난 뒤에도 여기로 돌아와 점수를 보여 준다 */
  function lobby(end = null) {
    cancelAnimationFrame(raf); clearInterval(timer); g = null; const l = parts(); if (!l.some(([k]) => k === part)) part = l.some(([k]) => k === mine()) ? mine() : l[0]?.[0] || 'guitar'; const own = [...cb.stage.shelf.values()].filter(x => x.song);
    cb.title('리듬 게임', false); root.innerHTML = `<div class="gm"><div class="gm-l">${end ? `<div class="gm-end"><strong>${end.score}<small>점</small></strong><p><b>${rankOf(end.rate)}</b>${level} ${levelOf(level).name}에서 ${end.rate}% 쳤습니다${end.fresh ? '. 내 최고 기록입니다' : ''}<br>완벽 ${end.great} · 좋음 ${end.good} · 놓침 ${end.miss}${end.stray ? ` · 헛침 ${end.stray}` : ''} · 최대 ${end.combo} 연속</p></div>` : ''}
      <div class="gm-row"><label class="gm-f">곡<select id="gmSong"><optgroup label="기본">${Sound.SONGS.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</optgroup>${own.length ? `<optgroup label="우리가 만든 곡">${own.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>` : ''}</select></label>
      <div class="gm-f">방식<div class="seg" role="group" aria-label="방식">${[['4', '4칸'], ['5', '5칸 펌프']].map(([k, t]) => `<button type="button" class="${five === (k === '5') ? 'on' : ''}" data-gm="style" data-v="${k}" aria-pressed="${five === (k === '5')}">${t}</button>`).join('')}</div></div></div>
      <div class="gm-f">파트<div class="seg" role="group" aria-label="파트">${l.map(([k, t]) => `<button type="button" class="${k === part ? 'on' : ''}" data-gm="part" data-v="${k}" aria-pressed="${k === part}">${t}</button>`).join('')}</div></div>
      <div class="gm-f"><span>난이도 <b id="gmLvN"></b></span><div class="gm-lv" id="gmLv" role="slider" tabindex="0" aria-label="난이도" aria-valuemin="1" aria-valuemax="${LEVELS.length}">${LEVELS.map((l, i) => `<i style="height:${22 + i * 78 / (LEVELS.length - 1)}%"></i>`).join('')}</div><small id="gmLvT"></small></div>
      ${end && end.rate >= 75 && level < LEVELS.length ? `<button type="button" class="btn gm-go" data-gm="next">다음 단계: ${levelOf(level + 1).name}</button><button type="button" class="btn ghost gm-go" data-gm="start">한 번 더</button>` : `<button type="button" class="btn gm-go" data-gm="start">${end ? '한 번 더' : '시작'}</button>`}<p class="mut">${five ? `올라오는 화살표가 위의 자리에 겹칠 때 그 발판${cb.touch() ? '을' : '의 키를'} 누릅니다.` : cb.touch() ? '내려오는 음이 아래 줄에 닿을 때 그 칸을 누릅니다.' : '내려오는 음이 아래 줄에 닿을 때 그 칸의 키를 누릅니다.'} 맞게 쳐야 내 악기 소리가 나고, 음이 없는데 누르면 조금 깎입니다. 만점은 난이도 한 단계에 100점씩 올라갑니다.</p>${cb.touch() ? '' : `<div class="gm-keys${five ? ' p5' : ''}"><span>키</span><div id="gmKeys" role="group" aria-label="${five ? '발판' : '칸'}마다 치는 키">${(five ? INKS5 : INKS).map((c, i) => `<button type="button" data-gm="key" data-v="${i}" style="--k:${five ? `url(${pumpArt().note[i].toDataURL()})` : c}"></button>`).join('')}</div><button type="button" class="linkish" id="gmKeyR" data-gm="keys0">처음대로</button><small id="gmKeyN" role="status"></small></div>`}<label class="gm-late">소리가 늦게 들리면<input type="range" id="gmLate" min="0" max="320" step="10" value="${late}"><output id="gmLateN">${late ? late + 'ms' : '그대로'}</output></label></div>
      <div class="gm-r">${ranks()}</div></div>`; $('gmSong').value = songId; setLevel(level); ask(-1); if (end) root.querySelector('.gm-go').focus({ preventScroll: true });
  }

  /* ---- 키 바꾸기: 칸을 누르고 새 키를 누른다 ---- */
  function ask(lane, note = '') {
    wait = lane; const el = $('gmKeys'); if (!el) return; [...el.children].forEach((b, i) => { const on = i === lane, name = keyName(keys[i]); b.textContent = on ? '?' : name; b.classList.toggle('on', on); const where = five ? SPOTS[i] + ' 발판' : `${i + 1}번째 칸`; b.setAttribute('aria-label', on ? `${where}, 새 키를 기다리는 중` : `${where}의 키 ${name}`); });
    $('gmKeyR').hidden = keys.join() === firstKeys().join(); $('gmKeyN').textContent = note || (lane >= 0 ? '새 키를 누르세요. 그대로 두려면 Esc를 누르세요.' : `${five ? '발판' : '칸'}을 누르고 새 키를 누르면 바뀝니다.${!extraOn(keys) ? '' : five ? ' 숫자 키패드로도 칩니다.' : ' 방향키로도 칩니다.'}`); if (lane >= 0 || note) $('gmKeyN').scrollIntoView({ block: 'nearest' });   // 점수가 위에 있으면 안내가 접힌다
  }
  function setKeys(l, note) { keys = l; cb.pref(five ? 'keys5' : 'keys', keys.join(',')); ask(-1, note); }
  /* 기다리는 동안에는 자판을 먼저 받는다. Esc가 창을 닫거나 Space가 단추를 누르지 않는다. 브라우저의 단축키는 그대로 둔다 */
  function grab(e) {
    if (e.repeat && (eaten && e.code === eaten || e.key === 'Enter' && e.target.closest?.('[data-gm]'))) { e.preventDefault(); e.stopImmediatePropagation(); return; }   // 꾹 누르고 있어도 한 번만 듣는다
    if (wait < 0 || e.metaKey || e.ctrlKey || e.altKey || /^(Control|Meta|Alt|AltGraph|F\d+)$/.test(e.key)) return; if (e.key === 'Tab') { ask(-1); return; }
    e.preventDefault(); e.stopImmediatePropagation(); eaten = e.code; if (e.key === 'Escape') { ask(-1); return; }
    const lane = wait, other = keys.indexOf(e.code); if (!keyName(e.code)) { ask(lane, '그 키는 쓸 수 없습니다. 글자, 숫자, 기호, 방향키, Space 가운데 하나를 누르세요.'); return; }
    setKeys(swapKey(keys, lane, e.code), other >= 0 && other !== lane ? five ? '다른 발판에서 쓰던 키라서 두 발판을 서로 바꿨습니다.' : '다른 칸에서 쓰던 키라서 두 칸을 서로 바꿨습니다.' : '');
  }
  function letGo(e) { if (!eaten || e.code !== eaten) return; eaten = ''; e.preventDefault(); e.stopImmediatePropagation(); }

  /* ---- 한 판 ---- */
  function start() {
    wait = -1; band ||= Sound.createBand(); if (!band.start()) { cb.tell('이 브라우저에서는 소리를 낼 수 없습니다'); return; } band.manual(true); const lv = levelOf(level), s = { ...song(), bpm: song().bpm * lv.speed }, chart = chartOf(song(), part, level, five); if (!chart.notes.length) { cb.tell('이 곡에는 그 파트가 없습니다'); return; }
    band.setSong(s); const crew = {}; for (const [k] of PARTS) if (k !== part) crew[k] = 1; band.setCrew(crew);
    g = { s, lv, chart, stray: 0, notes: chart.notes.map(n => ({ ...n, done: '' })), great: 0, good: 0, miss: 0, combo: 0, best: 0, next: 0, at: null, press: [-1e9, -1e9, -1e9, -1e9, -1e9], pop: [], say: null, first: 0 };
    g.kind = Sound.kindOf(Sound.parseTone(cb.data().tone?.[cb.me()]), part);   // 내 파트는 내가 고른 소리로 난다
    cb.title(songName(), true); root.innerHTML = `<div class="gm on${five ? ' p5' : ''}"><div class="gm-top"><b id="gmScore">0점</b><span id="gmCombo"></span><i id="gmLeft"></i></div><canvas id="gmCanvas" role="img" tabindex="-1" aria-label="${five ? '올라오는 화살표' : '내려오는 음'}"></canvas></div>`; const cv = $('gmCanvas'); cv.focus({ preventScroll: true });   // Space로 칠 때 단추가 눌리지 않게
    cv.addEventListener('pointerdown', e => { e.preventDefault(); if (five) { const l = panelAt(e); if (l >= 0) hit(l); return; } const r = cv.getBoundingClientRect(), l = Math.max(0, Math.min(3, Math.floor((e.clientX - r.left) / r.width * LANES))); hit(l); }); cv.addEventListener('contextmenu', e => e.preventDefault()); cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    const l = look(), own = l.inst === 'my' ? cb.stage.shelf.get(l.shape)?.art : null, inst = Art.GEAR[part], wear = mine() === part ? l : { ...l, inst: inst[0], shape: inst[1] };
    faces = Array.from({ length: 16 }, (_, n) => toCanvas(Art.drawFrame(wear, 'play', n, { own: mine() === part ? own : null }))); faces.idle = toCanvas(Art.drawFrame(wear, 'idle', 0, { own: mine() === part ? own : null })); faces.sad = toCanvas(Art.drawFrame({ ...wear, mouth: 'flat' }, 'sit', 0, { own: mine() === part ? own : null }));
    size(); clearInterval(timer); timer = setInterval(pump, 30); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  /* 소리가 실제로 나는 시각을 기준으로 센다. 화면이 밀려도 박은 어긋나지 않는다. 소리의 시계는 띄엄띄엄 가는 기기가 있어서 사이를 부드럽게 잇는다 */
  function clock() { const c = band.ctx; if (!c || c.state !== 'running') return null; g.at ??= c.currentTime + 0.35 + g.chart.lead * g.chart.ms / 1000; const lag = c.outputLatency || c.baseLatency || 0; const now = performance.now(), off = now - ((c.currentTime - lag - g.at) * 1000 - late); g.sync = g.sync === undefined || Math.abs(off - g.sync) > 60 ? off : g.sync + (off - g.sync) * 0.05; return now - g.sync; }
  function pump() {
    if (!g || clock() === null) return; const c = band.ctx, ms = g.chart.ms / 1000;
    if (!g.counted) { g.counted = true; for (let i = 0; i < g.chart.lead; i += 4) band.tap('hat', 0, g.at - (g.chart.lead - i) * ms); }
    while (g.next < g.chart.steps && g.at + g.next * ms < c.currentTime + 0.16) { const at = Math.max(c.currentTime, g.at + g.next * ms); band.render(g.next, 1, at); for (const k of TRACK[part]) { const x = Sound.noteAt(g.s[k], g.next); if (x && !g.chart.mine.has(g.next + k)) band.tap(k, x.n, at, x.len * ms, g.kind); } g.next++; }
  }
  function hit(lane) {
    if (!g) return; const t = clock(), now = performance.now(); g.press[lane] = now; if (t === null) return;
    const n = g.notes.find(x => !x.done && x.lane === lane && Math.abs(x.t - t) <= g.lv.good); if (!n) { if (t > -200 && g.notes.some(x => !x.done && Math.abs(x.t - t) < 260)) { g.stray++; g.combo = 0; g.say = { text: '삑', at: now }; } return; }
    const how = judge(n.t - t, g.lv.no); n.done = how; g[how]++; g.combo++; g.best = Math.max(g.best, g.combo); g.last = now; g.pop.push({ lane, at: now, how }); g.say = { text: how === 'great' ? '완벽' : '좋음', at: now }; band.tap(n.track, n.n, 0, n.len * g.chart.ms / 1000, g.kind);
  }
  function tick(now) {
    raf = 0; if (!g || !root) return; const t = clock();
    if (t !== null) { for (const n of g.notes) { if (n.t > t) break; if (!n.done && t - n.t > g.lv.good) { n.done = 'miss'; g.miss++; g.combo = 0; g.sad = now; g.say = { text: '놓침', at: now }; } } if (t > g.chart.steps * g.chart.ms + 500) { finish(); return; } }
    paint(t ?? -g.chart.lead * g.chart.ms, now); raf = requestAnimationFrame(tick);
  }
  function size() { const cv = $('gmCanvas'); if (!cv) return; const r = cv.getBoundingClientRect(); dpr = Math.min(3, window.devicePixelRatio || 1); W = Math.round(r.width * dpr); H = Math.round(r.height * dpr); cv.width = W; cv.height = H; }
  function paint(t, now) {
    if (five) { paint5(t, now); return; }
    const cv = $('gmCanvas'); if (!cv || !W) return; const ctx = cv.getContext('2d'), touch = cb.touch(), lw = Math.min(W / LANES, 116 * dpr), left = Math.round((W - lw * LANES) / 2), line = H - Math.round((touch ? 92 : 62) * dpr), nh = Math.round(17 * dpr), fall = g.lv.fall, y = n => line - (n.t - t) / fall * line, px = dpr;
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H);
    for (let l = 0; l < LANES; l++) { const on = now - g.press[l] < 110; ctx.fillStyle = on ? '#3a3a3a' : l % 2 ? '#1d1d1d' : '#222222'; ctx.fillRect(left + l * lw, 0, lw, H); if (on) { ctx.fillStyle = INKS[l]; ctx.globalAlpha = 0.3; ctx.fillRect(left + l * lw, line - 10 * px, lw, 20 * px); ctx.globalAlpha = 1; } }
    const beat = g.chart.ms * 4; ctx.fillStyle = '#343434'; for (let b = Math.ceil(t / beat); b * beat < t + fall; b++) ctx.fillRect(left, Math.round(line - (b * beat - t) / fall * line), lw * LANES, px);
    show(ctx, now, left, lw * LANES, line, px); ctx.fillStyle = g.lv.no === 10 ? '#ffc933' : '#f4f4f4'; ctx.fillRect(left, line - px, lw * LANES, 3 * px);
    /* 내 캐릭터는 줄 뒤에서 같이 연주한다. 놓치면 주저앉는다 */
    const f = face(t, now), room = (W - lw * LANES) / 2, z = Math.floor(Math.min(room / 54, H / 74)); if (z >= 2) { ctx.drawImage(f, Math.round(left / 2 - f.width * z / 2), line - 46 * z, f.width * z, f.height * z); }
    for (const n of g.notes) { if (n.done && n.done !== 'miss') continue; const yy = Math.round(y(n)); if (yy < -nh) break; if (yy > H) continue; ctx.globalAlpha = n.done ? 0.25 : 1; ctx.fillStyle = INKS[n.lane]; const x = Math.round(left + n.lane * lw + 7 * px), w = Math.round(lw - 14 * px); ctx.fillRect(x, yy - nh, w, nh); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(x, yy - nh, w, 3 * px); ctx.globalAlpha = 1; }
    burst(ctx, now, left, lw, line, px, INKS);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; for (let l = 0; l < LANES; l++) if (!touch) { const name = keyName(keys[l]); ctx.font = `${Math.round((name.length > 1 ? 17 : 24) * dpr)}px Galmuri11,'Pretendard Variable',sans-serif`; ctx.fillStyle = now - g.press[l] < 110 ? INKS[l] : '#8d8d8d'; ctx.fillText(name, left + (l + 0.5) * lw, line + 32 * px); } else { ctx.fillStyle = INKS[l]; ctx.globalAlpha = now - g.press[l] < 110 ? 0.95 : 0.4; ctx.fillRect(left + l * lw + 8 * px, line + 16 * px, lw - 16 * px, 62 * px); ctx.globalAlpha = 1; }
    words(ctx, t, now, left + lw * 2, H, px); meter(t);
  }
  const face = (t, now) => (t < 0 ? faces.idle : g.sad && now - g.sad < 420 ? faces.sad : faces[Sound.stepAt(g.s, t) % 16 < 0 ? 0 : Sound.stepAt(g.s, Math.max(0, t)) % 16]);
  function burst(ctx, now, left, lw, line, px, inks) {
    g.pop = g.pop.filter(p => now - p.at < 260); for (const p of g.pop) { const k = (now - p.at) / 260; ctx.fillStyle = inks[p.lane]; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, r = (10 + k * 44) * px; ctx.globalAlpha = 1 - k; ctx.fillRect(Math.round(left + (p.lane + 0.5) * lw + Math.cos(a) * r), Math.round(line + Math.sin(a) * r * 0.8), 5 * px, 5 * px); } ctx.globalAlpha = 1; }
  }
  function words(ctx, t, now, mid, high, px) {
    /* 내려오는 음 위에 겹쳐도 읽히게 검은 테두리를 두른다 */
    const word = (text, size, ink, at) => { ctx.font = `${Math.round(size * dpr)}px Galmuri11,'Pretendard Variable',sans-serif`; ctx.lineJoin = 'round'; ctx.lineWidth = 9 * px; ctx.strokeStyle = '#161616'; ctx.strokeText(text, mid, at); ctx.fillStyle = ink; ctx.fillText(text, mid, at); };
    if (t < 0) { const n = Math.ceil(-t / (g.chart.ms * 4)); if (n <= 3) word(String(n), 72, '#ffffff', high * 0.4); }
    else if (g.say && now - g.say.at < 480) word(g.say.text, 36, g.say.text === '완벽' ? '#ffffff' : g.say.text === '좋음' ? '#c8c8c8' : '#ff7a5c', high * 0.36 - (now - g.say.at) / 480 * 10 * px);
  }
  function meter(t) {
    const seen = g.great + g.good + g.miss, score = scoreOf(percent(g.great, g.good, seen, g.stray), level), put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; }; put('gmScore', score + '점'); put('gmCombo', g.combo > 2 ? g.combo + ' 연속' : ''); $('gmLeft').style.transform = `scaleX(${Math.max(0, Math.min(1, t / (g.chart.steps * g.chart.ms)))})`;
  }
  /* ---- 펌프: 화살표가 아래에서 위의 자리로 올라온다 ---- */
  /* 자리 재기. 폰에서는 아래쪽이 밟는 판이고, 눕히면 줄의 양옆이 판이다. panels는 [칸, 가로, 세로, 너비, 높이]의 조각들이고 네 귀퉁이는 가운데 판만큼 안쪽이 파인다 */
  function yard() {
    const px = dpr, touch = cb.touch(), aside = touch && W > H * 1.1, deep = !touch || aside ? 0 : Math.round(Math.min(H * 0.42, 310 * px)), end = H - deep, lw = Math.floor(Math.min(W * (aside ? 0.42 : 1) / 5, 100 * px)), left = Math.round((W - lw * 5) / 2), z = Math.max(1, Math.floor(lw * 0.88 / CELL)), line = Math.round((touch ? 12 : 46) * px + CELL * z / 2), panels = [], gap = Math.round(6 * px);
    if (deep) {
      const wide = Math.min(W, 560 * px) - 2 * gap, tall = deep - 2 * gap, x = Math.round((W - wide) / 2), y = end + gap, w = Math.round((wide - gap) / 2), h = Math.round((tall - gap) / 2), cw = Math.round(wide * 0.36), ch = Math.round(tall * 0.38), dw = Math.round((cw + gap) / 2), dh = Math.round((ch + gap) / 2);
      panels.push([2, Math.round(x + (wide - cw) / 2), Math.round(y + (tall - ch) / 2), cw, ch]);
      for (const [l, right, low] of [[0, 0, 1], [1, 0, 0], [3, 1, 0], [4, 1, 1]]) { const px0 = right ? x + wide - w : x, py = low ? y + tall - h : y; panels.push([l, px0, low ? py + dh : py, w, h - dh], [l, right ? px0 + dw : px0, low ? py : py + h - dh, w - dw, dh]); }
    } else if (aside) {
      const side = left - 2 * gap, cw = Math.round(side * 0.36), w = side - cw - gap, h = Math.round((H - 3 * gap) / 2), far = left + lw * 5 + gap;
      for (const [l, x, y] of [[1, gap, gap], [0, gap, 2 * gap + h], [3, far + cw + gap, gap], [4, far + cw + gap, 2 * gap + h]]) panels.push([l, x, y, w, h]); panels.push([2, gap + w + gap, gap, cw, H - 2 * gap], [2, far, gap, cw, H - 2 * gap]);
    }
    return { px, touch, aside, end, lw, left, z, line, panels };
  }
  /* 누른 곳의 판. 판 사이의 틈을 눌러도 가장 가까운 판이 받는다. 판이 없는 컴퓨터에서는 그 줄을 누른다 */
  function panelAt(e) {
    const r = $('gmCanvas').getBoundingClientRect(), x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr, { panels, end, left, lw, aside } = yard(), l = Math.floor((x - left) / lw); if (!panels.length) return l >= 0 && l < 5 ? l : -1;
    if (aside ? l >= 0 && l < 5 : y < end) return -1; const off = ([, a, b, w, h]) => Math.hypot(Math.max(a - x, 0, x - a - w), Math.max(b - y, 0, y - b - h)); return panels.reduce((a, b) => (off(b) < off(a) ? b : a))[0];
  }
  function paint5(t, now) {
    const cv = $('gmCanvas'); if (!cv || !W) return; const ctx = cv.getContext('2d'), art = pumpArt(), { px, touch, aside, end, lw, left, z, line, panels } = yard(), wide = lw * 5, size = CELL * z, fall = g.lv.fall, lit = l => now - g.press[l] < 110, y = n => line + (n - t) / fall * (end - line), put = (pic, l, at) => ctx.drawImage(pic, Math.round(left + (l + 0.5) * lw - size / 2), Math.round(at - size / 2), size, size);
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H);
    for (let l = 0; l < 5; l++) { ctx.fillStyle = lit(l) ? '#3a3a3a' : l % 2 ? '#1d1d1d' : '#222222'; ctx.fillRect(left + l * lw, 0, lw, end); }
    const beat = g.chart.ms * 4; ctx.fillStyle = '#343434'; for (let b = Math.ceil(t / beat); b * beat < t + fall; b++) ctx.fillRect(left, Math.round(y(b * beat)), wide, px);
    for (let l = 0; l < 5; l++) put(lit(l) ? art.lit[l] : (g.lv.no === 10 ? art.gold : art.well)[l], l, line);
    const f = face(t, now), s = aside ? 0 : Math.floor(Math.min(left / 54, end / 74));
    for (const n of g.notes) { if (n.done && n.done !== 'miss') continue; const at = y(n.t); if (at > end + size) break; if (at < -size) continue; ctx.globalAlpha = n.done ? 0.25 : 1; put(art.note[n.lane], n.lane, at); } ctx.globalAlpha = 1;
    if (panels.length) { ctx.fillStyle = '#121212'; if (aside) { ctx.fillRect(0, 0, left, H); ctx.fillRect(left + wide, 0, W - left - wide, H); } else ctx.fillRect(0, end, W, H - end); }
    show(ctx, now, left, wide, end, px); if (s >= 2) ctx.drawImage(f, Math.round(left / 2 - f.width * s / 2), end - Math.round((touch ? 12 : 62) * px) - 46 * s, f.width * s, f.height * s);
    pads(ctx, panels, lit, art, px);
    burst(ctx, now, left, lw, line, px, INKS5);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if (!touch) for (let l = 0; l < 5; l++) { const name = keyName(keys[l]); ctx.font = `${Math.round((name.length > 1 ? 15 : 20) * dpr)}px Galmuri11,'Pretendard Variable',sans-serif`; ctx.fillStyle = lit(l) ? INKS5[l] : '#8d8d8d'; ctx.fillText(name, left + (l + 0.5) * lw, 24 * px); }
    words(ctx, t, now, left + wide / 2, end * 1.35, px); meter(t);   // 곧 밟을 화살표를 가리지 않게 가운데쯤에 적는다
  }
  function pads(ctx, panels, lit, art, px) {
    for (const [l, x, y, w, h] of panels) { ctx.fillStyle = lit(l) ? INKS5[l] : 'rgba(60,60,60,.62)'; ctx.fillRect(x, y, w, h); }
    const seen = new Set(); for (const [l, x, y, w, h] of panels) { if (seen.has(l) && l !== 2) continue; seen.add(l); const z = Math.max(1, Math.floor(Math.min(w, h, 84 * px) * 0.8 / CELL)), size = z * CELL; ctx.drawImage((lit(l) ? art.white : art.note)[l], Math.round(x + (w - size) / 2), Math.round(y + (h - size) / 2), size, size); }
  }
  /* 이름값을 한다: 앰프 폭발부터는 불이 붙고, 경찰 출동에는 경광등이 돈다. 폰은 옆자리가 없어서 누르는 칸 뒤에 그린다 */
  function show(ctx, now, left, wide, line, px) {
    const no = g.lv.no; if (no < 8 || still()) return; const pc = left > 60 * px, areas = pc ? [[0, 0, left, H], [left + wide, 0, W - left - wide, H]] : [[0, line, W / 2, H - line], [W / 2, line, W / 2, H - line]], turn = Math.floor(now / 480) % 2;
    areas.forEach(([x, y, w, h], i) => {
      if (no === 9) { ctx.globalAlpha = turn === i ? 0.62 : 0.14; ctx.fillStyle = i ? '#35b8ff' : '#ff4470'; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1; return; }
      const u = (pc ? 5 : 4) * px, high = pc ? h * (no === 10 ? 0.62 : 0.42) : h; for (let k = 0; k < (no === 10 ? 64 : 42); k++) { const life = 480 + k * 53 % 420, t = ((now + k * 97) % life) / life, z = t < 0.5 ? u * 2 : u; ctx.fillStyle = t < 0.16 ? '#fff6d6' : t < 0.4 ? '#ffd23f' : t < 0.7 ? '#ff7a1a' : '#d8321f'; ctx.fillRect(Math.round(x + (k * 61 % 97) / 97 * (w - z)), Math.round(y + h - t * high * (0.55 + k * 29 % 45 / 100) - z), z, z); }
    });
  }
  async function finish() {
    const end = { great: g.great, good: g.good, miss: g.miss, stray: g.stray, combo: g.best, rate: percent(g.great, g.good, g.notes.length, g.stray) }, was = parseBest(cb.data().best?.[slot()]?.[me()]); end.score = scoreOf(end.rate, level); hush(); ended = performance.now(); end.fresh = !!me() && end.score > 0 && (!was || end.score > was.score || end.score === was.score && end.combo > was.combo); lobby(end);
    if (end.fresh && await cb.save({ [`best/${slot()}/${me()}`]: formatBest({ score: end.score, combo: end.combo, part, level, ts: Date.now() }) }, '') && root && !g) rank();
  }
  const rank = () => { const el = root.querySelector('.gm-r'); if (el) el.innerHTML = ranks(); };   // 순위만 다시 그린다. 키를 고르던 중이어도 끊기지 않는다
  function hush() { clearInterval(timer); cancelAnimationFrame(raf); raf = 0; band?.stop(); }
  function key(e) { if (!g || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'Tab') { e.preventDefault(); $('gmCanvas').focus({ preventScroll: true }); return; } const l = laneOf(keys, e.code); if (l < 0) return; e.preventDefault(); if (!e.repeat) hit(l); }
  function click(e) {
    const b = e.target.closest('[data-gm]'), { gm, v } = b?.dataset || {}; if (gm === 'key') { ask(wait === Number(v) ? -1 : Number(v)); return; } if (wait >= 0) ask(-1); if (!b) return; if (gm === 'keys0') { setKeys([...firstKeys()]); $('gmKeys').firstElementChild.focus({ preventScroll: true }); return; }
    if (gm === 'style') { five = v === '5'; cb.pref('style', v); keys = myKeys(); lobby(); root.querySelector(`[data-gm="style"][data-v="${v}"]`).focus({ preventScroll: true }); return; }
    if (gm !== 'part' && !e.detail && performance.now() - ended < 900) return;   // Space로 치던 손이 끝난 줄 모르고 한 번 더 누른 것이다
    if (gm === 'next') setLevel(level + 1); if (gm !== 'part') { start(); return; } part = v; lobby(); root.querySelector(`[data-gm="${gm}"][data-v="${v}"]`)?.focus({ preventScroll: true });
  }
  function mount(el) {
    unmount(); root = el; part = ''; const now = cb.data().show.song; songId = cb.stage.shelf.get(now)?.song || Sound.SONGS.some(s => s.id === now) ? now : Sound.SONGS[0].id; if (cb.stage.band.on) { cb.stage.band.stop(); resume = true; }
    const on = (t, k, fn, first = false) => { t.addEventListener(k, fn, first); off.push(() => t.removeEventListener(k, fn, first)); }; on(window, 'keydown', grab, true); on(window, 'keyup', letGo, true); on(root, 'click', click); on(document, 'click', e => { if (wait >= 0 && !root.contains(e.target)) ask(-1); }, true); let held = false; on(root, 'pointerdown', e => { const el = e.target.closest('#gmLv'); if (!el) return; held = true; try { el.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } levelAt(e); }); on(root, 'pointermove', e => { if (held && $('gmLv')) levelAt(e); }); for (const k of ['pointerup', 'pointercancel']) on(root, k, () => { held = false; });
    on(root, 'keydown', e => { if (e.target.id !== 'gmLv') return; const to = { ArrowRight: level + 1, ArrowUp: level + 1, ArrowLeft: level - 1, ArrowDown: level - 1, Home: 1, End: LEVELS.length }[e.key]; if (to === undefined) return; e.preventDefault(); setLevel(Math.max(1, Math.min(LEVELS.length, to))); }); on(root, 'change', e => { if (e.target.id === 'gmSong') { songId = e.target.value; lobby(); } }); on(root, 'input', e => { if (e.target.id === 'gmLate') { late = Number(e.target.value); cb.pref('late', String(late)); $('gmLateN').textContent = late ? late + 'ms' : '그대로'; } }); on(document, 'keydown', key); on(window, 'resize', size); on(document, 'visibilitychange', () => { if (document.hidden && g) { hush(); lobby(); cb.tell('화면을 떠나서 멈췄습니다'); } }); lobby();
  }
  function unmount() { if (!root) return; hush(); g = null; wait = -1; eaten = ''; off.forEach(f => f()); off = []; root = null; if (resume) { resume = false; cb.stage.band.start(); } }
  /* 치는 중이면 먼저 고르는 화면으로 돌아온다 */
  function back() { if (!g) return false; hush(); lobby(); return true; }
  return { mount, unmount, back, refresh() { if (root && !g) rank(); }, hit, get state() { return g; }, get part() { return part; }, clock: () => (g ? clock() : null) };
}
