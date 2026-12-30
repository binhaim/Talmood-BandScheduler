// 놀이터의 리듬 게임. 지금 트는 곡에서 내 악기의 줄을 네 칸짜리 악보로 바꾸고, 맞게 치면 그 음이 난다.
// 나머지 파트는 밴드가 연주한다. 기록은 cb.save로 넘긴다.
import * as Art from './play-art.js?v=2026123108';
import * as Sound from './play-sound.js?v=2026123108';
import { hash } from './play-core.js?v=2026123108';
import { esc, toCanvas, songById, still } from './play-ui.js?v=2026123108';

export const PARTS = [['drum', '드럼'], ['bass', '베이스'], ['guitar', '기타'], ['keys', '키보드'], ['mic', '보컬']];
const INKS = ['#ff4470', '#ffc933', '#35b8ff', '#57e08a'], LANES = 4;
/* 칸마다 치는 키. 글자가 아니라 자판의 자리(e.code)로 적어서, 한글로 놓여 있어도 같은 키다. 고른 것은 그 기기에만 남는다.
   Esc, Tab, Enter, Shift 같은 키는 창을 닫거나 단추를 누르는 데 쓰여서 고를 수 없다 */
export const KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const ARROWS = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'], SIGN = new Map(Object.entries({ Space: 'Space', ArrowLeft: '←', ArrowDown: '↓', ArrowUp: '↑', ArrowRight: '→', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' }));
export const keyName = code => { const m = /^(?:Key([A-Z])|Digit(\d)|Numpad(\d))$/.exec(code); return m ? m[1] || m[2] || 'Num ' + m[3] : SIGN.get(code) || ''; };
export function parseKeys(text) { const l = typeof text === 'string' ? text.split(',') : []; return l.length === LANES && new Set(l).size === LANES && l.every(keyName) ? l : [...KEYS]; }
/* 그 칸의 키를 바꾼다. 다른 칸이 쓰던 키면 두 칸이 서로 바꾼다 */
export function swapKey(keys, lane, code) { const l = [...keys], other = l.indexOf(code); if (other >= 0) l[other] = l[lane]; l[lane] = code; return l; }
/* 방향키는 따로 고르지 않아도 된다. 방향키를 고른 사람에게는 고른 대로만 듣는다 */
export const laneOf = (keys, code) => { const l = keys.indexOf(code); return l >= 0 || keys.some(k => ARROWS.includes(k)) ? l : ARROWS.indexOf(code); };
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
export function chartOf(song, part, no = 2) {
  const lv = levelOf(no), ms = Sound.stepMs(song) / lv.speed, lead = Math.max(12, Math.ceil(1500 / ms / 4) * 4), len = Sound.songSteps(song), rounds = Math.max(1, Math.round(ROUND_MS / (ms * len))), steps = len * rounds, drum = part === 'drum', track = TRACK[part][0], pool = [];
  const add = (i, rank, h) => pool.push({ i, w: rank + PULSE[i % 16], h: { track, n: 0, len: 1, ...h } });
  if (!TRACK[part].some(t => song[t])) return { notes: [], steps, ms, lead, mine: new Set() };
  let last = null, since = 0; if (!drum) for (let i = 0; i < len && !last; i++) { last = Sound.noteAt(song[track], i); since = i - 999; }
  for (let i = 0; i < steps; i++) {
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
    if (!here) { let tight = false; for (let d = 1; d <= near && !tight; d++) tight = at.has(i - d) || at.has(i + d); if (tight) continue; at.set(i, [h]); } else here.push(h); count++;
  }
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
export const judge = (off, no = 2) => { const l = levelOf(no); return Math.abs(off) <= l.great ? 'great' : Math.abs(off) <= l.good ? 'good' : ''; };
/* 백분율 점수. 완벽 1, 좋음 0.6이고, 음이 없는데 누르면 0.25를 깎는다. 안 그러면 마구 누르는 쪽이 이긴다 */
export const percent = (great, good, all, stray = 0) => (all ? Math.max(0, Math.round((great + good * 0.6 - stray * 0.25) / all * 100)) : 0);
export const scoreOf = (p, no) => Math.round(p * levelOf(no).no * FULL / 100);
export const rankOf = p => (p >= 95 ? '전설의 록스타' : p >= 85 ? '헤드라이너' : p >= 70 ? '무대 체질' : p >= 50 ? '합주실 단골' : p >= 25 ? '연습이 필요해' : '일단 튜닝부터');
/* 기록 한 줄: '점수,이어 친 수,파트,난이도,시각' */
export const formatBest = b => [b.score, b.combo, b.part, b.level, Math.round(b.ts)].join(',');
export function parseBest(text) { const m = /^(\d{1,4}),(\d{1,4}),([a-z]{3,6}),(\d{1,2}),(\d{10,15})$/.exec(typeof text === 'string' ? text : ''), no = Number(m?.[4]); return m && no >= 1 && no <= LEVELS.length && Number(m[1]) <= no * FULL && PARTS.some(([k]) => k === m[3]) ? { score: Number(m[1]), combo: Number(m[2]), part: m[3], level: no, ts: Number(m[5]) } : null; }

export function createGame(cb) {
  let root = null, off = [], raf = 0, timer = 0, band = null, part = '', level = levelOf(cb.pref('level')).no, late = Number(cb.pref('late')) || 0, keys = parseKeys(cb.pref('keys')), wait = -1, eaten = '', ended = -1e9, songId = '', g = null, W = 0, H = 0, dpr = 1, resume = false, faces = [], fingers = new Map();
  const $ = id => root?.querySelector('#' + id), song = () => songById(songId, cb.stage.shelf), me = () => cb.me(), look = () => cb.look?.() || Art.parseLook(cb.data().looks[me()]) || (me() ? Art.plainLook(hash(me()), cb.part(me())) : Art.TEMPLATES[0].look);
  const mine = () => { const l = look(), own = l.inst === 'my' ? cb.stage.shelf.get(l.shape)?.art : null, k = Art.soundOf(l, own); return PARTS.some(([p]) => p === k) ? k : 'guitar'; };
  const songName = () => cb.stage.shelf.get(songId)?.name || Sound.SONGS.find(s => s.id === songId)?.name || Sound.SONGS[0].name, parts = () => PARTS.filter(([k]) => TRACK[k].some(t => song()[t]));

  function board() {
    const l = Object.entries(cb.data().best?.[songId] || {}).map(([mid, v]) => ({ mid, name: cb.nameOf(mid), ...parseBest(v) })).filter(x => x.name && x.score !== undefined).sort((a, b) => b.score - a.score || b.combo - a.combo || a.ts - b.ts).slice(0, 10);
    return l.length ? `<ol class="gm-best">${l.map((x, i) => `<li class="${x.mid === me() ? 'me' : ''}"><i>${i + 1}</i><b>${esc(x.name)}</b><span>${PARTS.find(([k]) => k === x.part)[1]} · ${x.level} ${LEVELS[x.level - 1].name}</span><em>${x.score}점</em></li>`).join('')}</ol>` : '<p class="mut">아직 기록이 없습니다. 첫 기록을 남겨 보세요.</p>';
  }
  /* 난이도는 키가 커지는 막대 열 개. 누르거나 끌어서 고른다 */
  const levelText = () => { const c = chartOf(song(), part, level), n = c.notes.length / (c.steps * c.ms / 1000), { speed } = levelOf(level); return `1초에 ${n < 4 ? n.toFixed(1) : Math.round(n)}번쯤 칩니다${speed > 1 ? `. 곡도 ${speed}배 빨라집니다` : ''}`; };
  function setLevel(no) {
    no = levelOf(no).no; if (no !== level) { level = no; cb.pref('level', String(no)); } const el = $('gmLv'); if (!el) return; const { name } = levelOf(level);
    [...el.children].forEach((b, i) => b.classList.toggle('on', i < level)); el.setAttribute('aria-valuenow', level); el.setAttribute('aria-valuetext', name); $('gmLvN').textContent = `${level} ${name}`; $('gmLvT').textContent = levelText();
  }
  const levelAt = e => { const r = $('gmLv').getBoundingClientRect(); setLevel(Math.max(1, Math.min(LEVELS.length, Math.ceil((e.clientX - r.left) / r.width * LEVELS.length)))); };
  /* 고르는 화면. 끝난 뒤에도 여기로 돌아와 점수를 보여 준다 */
  function lobby(end = null) {
    cancelAnimationFrame(raf); clearInterval(timer); g = null; const l = parts(); if (!l.some(([k]) => k === part)) part = l.some(([k]) => k === mine()) ? mine() : l[0]?.[0] || 'guitar'; const own = [...cb.stage.shelf.values()].filter(x => x.song);
    cb.title('리듬 게임', false); root.innerHTML = `<div class="gm"><div class="gm-l">${end ? `<div class="gm-end"><strong>${end.score}<small>점</small></strong><p><b>${rankOf(end.rate)}</b>${level} ${levelOf(level).name}에서 ${end.rate}% 쳤습니다${end.fresh ? '. 내 최고 기록입니다' : ''}<br>완벽 ${end.great} · 좋음 ${end.good} · 놓침 ${end.miss}${end.stray ? ` · 헛침 ${end.stray}` : ''} · 최대 ${end.combo} 연속</p></div>` : ''}
      <label class="gm-f">곡<select id="gmSong"><optgroup label="기본">${Sound.SONGS.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</optgroup>${own.length ? `<optgroup label="우리가 만든 곡">${own.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>` : ''}</select></label>
      <div class="gm-f">파트<div class="seg" role="group" aria-label="파트">${l.map(([k, t]) => `<button type="button" class="${k === part ? 'on' : ''}" data-gm="part" data-v="${k}" aria-pressed="${k === part}">${t}</button>`).join('')}</div></div>
      <div class="gm-f"><span>난이도 <b id="gmLvN"></b></span><div class="gm-lv" id="gmLv" role="slider" tabindex="0" aria-label="난이도" aria-valuemin="1" aria-valuemax="${LEVELS.length}">${LEVELS.map((l, i) => `<i style="height:${22 + i * 78 / (LEVELS.length - 1)}%"></i>`).join('')}</div><small id="gmLvT"></small></div>
      ${end && end.rate >= 75 && level < LEVELS.length ? `<button type="button" class="btn gm-go" data-gm="next">다음 단계: ${levelOf(level + 1).name}</button><button type="button" class="btn ghost gm-go" data-gm="start">한 번 더</button>` : `<button type="button" class="btn gm-go" data-gm="start">${end ? '한 번 더' : '시작'}</button>`}<p class="mut">${cb.touch() ? '내려오는 음이 아래 줄에 닿을 때 그 칸을 누릅니다.' : '내려오는 음이 아래 줄에 닿을 때 그 칸의 키를 누릅니다.'} 맞게 쳐야 내 악기 소리가 나고, 음이 없는데 누르면 조금 깎입니다. 만점은 난이도 한 단계에 100점씩 올라갑니다.</p>${cb.touch() ? '' : `<div class="gm-keys"><span>키</span><div id="gmKeys" role="group" aria-label="칸마다 치는 키">${INKS.map((c, i) => `<button type="button" data-gm="key" data-v="${i}" style="--k:${c}"></button>`).join('')}</div><button type="button" class="linkish" id="gmKeyR" data-gm="keys0">처음대로</button><small id="gmKeyN" role="status"></small></div>`}<label class="gm-late">소리가 늦게 들리면<input type="range" id="gmLate" min="0" max="320" step="10" value="${late}"><output id="gmLateN">${late ? late + 'ms' : '그대로'}</output></label></div>
      <div class="gm-r"><h3>${esc(songName())} 순위</h3>${board()}</div></div>`; $('gmSong').value = songId; setLevel(level); ask(-1); if (end) root.querySelector('.gm-go').focus({ preventScroll: true });
  }

  /* ---- 키 바꾸기: 칸을 누르고 새 키를 누른다 ---- */
  function ask(lane, note = '') {
    wait = lane; const el = $('gmKeys'); if (!el) return; [...el.children].forEach((b, i) => { const on = i === lane, name = keyName(keys[i]); b.textContent = on ? '?' : name; b.classList.toggle('on', on); b.setAttribute('aria-label', on ? `${i + 1}번째 칸, 새 키를 기다리는 중` : `${i + 1}번째 칸의 키 ${name}`); });
    $('gmKeyR').hidden = keys.join() === KEYS.join(); $('gmKeyN').textContent = note || (lane >= 0 ? '새 키를 누르세요. 그대로 두려면 Esc를 누르세요.' : `칸을 누르고 새 키를 누르면 바뀝니다.${keys.some(k => ARROWS.includes(k)) ? '' : ' 방향키로도 칩니다.'}`); if (lane >= 0 || note) $('gmKeyN').scrollIntoView({ block: 'nearest' });   // 점수가 위에 있으면 안내가 접힌다
  }
  function setKeys(l, note) { keys = l; cb.pref('keys', keys.join(',')); ask(-1, note); }
  /* 기다리는 동안에는 자판을 먼저 받는다. Esc가 창을 닫거나 Space가 단추를 누르지 않는다. 브라우저의 단축키는 그대로 둔다 */
  function grab(e) {
    if (e.repeat && (eaten && e.code === eaten || e.key === 'Enter' && e.target.closest?.('[data-gm]'))) { e.preventDefault(); e.stopImmediatePropagation(); return; }   // 꾹 누르고 있어도 한 번만 듣는다
    if (wait < 0 || e.metaKey || e.ctrlKey || e.altKey || /^(Control|Meta|Alt|AltGraph|F\d+)$/.test(e.key)) return; if (e.key === 'Tab') { ask(-1); return; }
    e.preventDefault(); e.stopImmediatePropagation(); eaten = e.code; if (e.key === 'Escape') { ask(-1); return; }
    const lane = wait, other = keys.indexOf(e.code); if (!keyName(e.code)) { ask(lane, '그 키는 쓸 수 없습니다. 글자, 숫자, 기호, 방향키, Space 가운데 하나를 누르세요.'); return; }
    setKeys(swapKey(keys, lane, e.code), other >= 0 && other !== lane ? '다른 칸에서 쓰던 키라서 두 칸을 서로 바꿨습니다.' : '');
  }
  function letGo(e) { if (!eaten || e.code !== eaten) return; eaten = ''; e.preventDefault(); e.stopImmediatePropagation(); }

  /* ---- 한 판 ---- */
  function start() {
    wait = -1; band ||= Sound.createBand(); if (!band.start()) { cb.tell('이 브라우저에서는 소리를 낼 수 없습니다'); return; } band.manual(true); const lv = levelOf(level), s = { ...song(), bpm: song().bpm * lv.speed }, chart = chartOf(song(), part, level); if (!chart.notes.length) { cb.tell('이 곡에는 그 파트가 없습니다'); return; }
    band.setSong(s); const crew = {}; for (const [k] of PARTS) if (k !== part) crew[k] = 1; band.setCrew(crew);
    g = { s, lv, chart, stray: 0, notes: chart.notes.map(n => ({ ...n, done: '' })), great: 0, good: 0, miss: 0, combo: 0, best: 0, next: 0, at: null, press: [-1e9, -1e9, -1e9, -1e9], pop: [], say: null, first: 0 };
    cb.title(songName(), true); root.innerHTML = `<div class="gm on"><div class="gm-top"><b id="gmScore">0점</b><span id="gmCombo"></span><i id="gmLeft"></i></div><canvas id="gmCanvas" role="img" tabindex="-1" aria-label="내려오는 음"></canvas></div>`; const cv = $('gmCanvas'); cv.focus({ preventScroll: true });   // Space로 칠 때 단추가 눌리지 않게
    cv.addEventListener('pointerdown', e => { e.preventDefault(); const r = cv.getBoundingClientRect(), l = Math.max(0, Math.min(3, Math.floor((e.clientX - r.left) / r.width * LANES))); hit(l); }); cv.addEventListener('contextmenu', e => e.preventDefault()); cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    const l = look(), own = l.inst === 'my' ? cb.stage.shelf.get(l.shape)?.art : null, inst = Art.GEAR[part], wear = mine() === part ? l : { ...l, inst: inst[0], shape: inst[1] };
    faces = Array.from({ length: 16 }, (_, n) => toCanvas(Art.drawFrame(wear, 'play', n, { own: mine() === part ? own : null }))); faces.idle = toCanvas(Art.drawFrame(wear, 'idle', 0, { own: mine() === part ? own : null })); faces.sad = toCanvas(Art.drawFrame({ ...wear, mouth: 'flat' }, 'sit', 0, { own: mine() === part ? own : null }));
    size(); clearInterval(timer); timer = setInterval(pump, 30); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  /* 소리가 실제로 나는 시각을 기준으로 센다. 화면이 밀려도 박은 어긋나지 않는다. 소리의 시계는 띄엄띄엄 가는 기기가 있어서 사이를 부드럽게 잇는다 */
  function clock() { const c = band.ctx; if (!c || c.state !== 'running') return null; g.at ??= c.currentTime + 0.35 + g.chart.lead * g.chart.ms / 1000; const lag = c.outputLatency || c.baseLatency || 0; const now = performance.now(), off = now - ((c.currentTime - lag - g.at) * 1000 - late); g.sync = g.sync === undefined || Math.abs(off - g.sync) > 60 ? off : g.sync + (off - g.sync) * 0.05; return now - g.sync; }
  function pump() {
    if (!g || clock() === null) return; const c = band.ctx, ms = g.chart.ms / 1000;
    if (!g.counted) { g.counted = true; for (let i = 0; i < g.chart.lead; i += 4) band.tap('hat', 0, g.at - (g.chart.lead - i) * ms); }
    while (g.next < g.chart.steps && g.at + g.next * ms < c.currentTime + 0.16) { const at = Math.max(c.currentTime, g.at + g.next * ms); band.render(g.next, 1, at); for (const k of TRACK[part]) { const x = Sound.noteAt(g.s[k], g.next); if (x && !g.chart.mine.has(g.next + k)) band.tap(k, x.n, at, x.len * ms); } g.next++; }
  }
  function hit(lane) {
    if (!g) return; const t = clock(), now = performance.now(); g.press[lane] = now; if (t === null) return;
    const n = g.notes.find(x => !x.done && x.lane === lane && Math.abs(x.t - t) <= g.lv.good); if (!n) { if (t > -200 && g.notes.some(x => !x.done && Math.abs(x.t - t) < 260)) { g.stray++; g.combo = 0; g.say = { text: '삑', at: now }; } return; }
    const how = judge(n.t - t, g.lv.no); n.done = how; g[how]++; g.combo++; g.best = Math.max(g.best, g.combo); g.last = now; g.pop.push({ lane, at: now, how }); g.say = { text: how === 'great' ? '완벽' : '좋음', at: now }; band.tap(n.track, n.n, 0, n.len * g.chart.ms / 1000);
  }
  function tick(now) {
    raf = 0; if (!g || !root) return; const t = clock();
    if (t !== null) { for (const n of g.notes) { if (n.t > t) break; if (!n.done && t - n.t > g.lv.good) { n.done = 'miss'; g.miss++; g.combo = 0; g.sad = now; g.say = { text: '놓침', at: now }; } } if (t > g.chart.steps * g.chart.ms + 500) { finish(); return; } }
    paint(t ?? -g.chart.lead * g.chart.ms, now); raf = requestAnimationFrame(tick);
  }
  function size() { const cv = $('gmCanvas'); if (!cv) return; const r = cv.getBoundingClientRect(); dpr = Math.min(3, window.devicePixelRatio || 1); W = Math.round(r.width * dpr); H = Math.round(r.height * dpr); cv.width = W; cv.height = H; }
  function paint(t, now) {
    const cv = $('gmCanvas'); if (!cv || !W) return; const ctx = cv.getContext('2d'), touch = cb.touch(), lw = Math.min(W / LANES, 116 * dpr), left = Math.round((W - lw * LANES) / 2), line = H - Math.round((touch ? 92 : 62) * dpr), nh = Math.round(17 * dpr), fall = g.lv.fall, y = n => line - (n.t - t) / fall * line, px = dpr;
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H);
    for (let l = 0; l < LANES; l++) { const on = now - g.press[l] < 110; ctx.fillStyle = on ? '#3a3a3a' : l % 2 ? '#1d1d1d' : '#222222'; ctx.fillRect(left + l * lw, 0, lw, H); if (on) { ctx.fillStyle = INKS[l]; ctx.globalAlpha = 0.3; ctx.fillRect(left + l * lw, line - 10 * px, lw, 20 * px); ctx.globalAlpha = 1; } }
    const beat = g.chart.ms * 4; ctx.fillStyle = '#343434'; for (let b = Math.ceil(t / beat); b * beat < t + fall; b++) ctx.fillRect(left, Math.round(line - (b * beat - t) / fall * line), lw * LANES, px);
    show(ctx, now, left, lw * LANES, line, px); ctx.fillStyle = g.lv.no === 10 ? '#ffc933' : '#f4f4f4'; ctx.fillRect(left, line - px, lw * LANES, 3 * px);
    /* 내 캐릭터는 줄 뒤에서 같이 연주한다. 놓치면 주저앉는다 */
    const sad = g.sad && now - g.sad < 420, f = t < 0 ? faces.idle : sad ? faces.sad : faces[Sound.stepAt(g.s, t) % 16 < 0 ? 0 : Sound.stepAt(g.s, Math.max(0, t)) % 16], room = (W - lw * LANES) / 2, z = Math.floor(Math.min(room / 54, H / 74)); if (z >= 2) { ctx.drawImage(f, Math.round(left / 2 - f.width * z / 2), line - 46 * z, f.width * z, f.height * z); }
    for (const n of g.notes) { if (n.done && n.done !== 'miss') continue; const yy = Math.round(y(n)); if (yy < -nh) break; if (yy > H) continue; ctx.globalAlpha = n.done ? 0.25 : 1; ctx.fillStyle = INKS[n.lane]; const x = Math.round(left + n.lane * lw + 7 * px), w = Math.round(lw - 14 * px); ctx.fillRect(x, yy - nh, w, nh); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(x, yy - nh, w, 3 * px); ctx.globalAlpha = 1; }
    g.pop = g.pop.filter(p => now - p.at < 260); for (const p of g.pop) { const k = (now - p.at) / 260; ctx.fillStyle = INKS[p.lane]; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, r = (10 + k * 44) * px; ctx.globalAlpha = 1 - k; ctx.fillRect(Math.round(left + (p.lane + 0.5) * lw + Math.cos(a) * r), Math.round(line + Math.sin(a) * r * 0.8), 5 * px, 5 * px); } ctx.globalAlpha = 1; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; for (let l = 0; l < LANES; l++) if (!touch) { const name = keyName(keys[l]); ctx.font = `${Math.round((name.length > 1 ? 17 : 24) * dpr)}px Galmuri11,'Pretendard Variable',sans-serif`; ctx.fillStyle = now - g.press[l] < 110 ? INKS[l] : '#8d8d8d'; ctx.fillText(name, left + (l + 0.5) * lw, line + 32 * px); } else { ctx.fillStyle = INKS[l]; ctx.globalAlpha = now - g.press[l] < 110 ? 0.95 : 0.4; ctx.fillRect(left + l * lw + 8 * px, line + 16 * px, lw - 16 * px, 62 * px); ctx.globalAlpha = 1; }
    /* 내려오는 음 위에 겹쳐도 읽히게 검은 테두리를 두른다 */
    const word = (text, size, ink, at) => { ctx.font = `${Math.round(size * dpr)}px Galmuri11,'Pretendard Variable',sans-serif`; ctx.lineJoin = 'round'; ctx.lineWidth = 9 * px; ctx.strokeStyle = '#161616'; ctx.strokeText(text, left + lw * 2, at); ctx.fillStyle = ink; ctx.fillText(text, left + lw * 2, at); };
    if (t < 0) { const n = Math.ceil(-t / (g.chart.ms * 4)); if (n <= 3) word(String(n), 72, '#ffffff', H * 0.4); }
    else if (g.say && now - g.say.at < 480) word(g.say.text, 36, g.say.text === '완벽' ? '#ffffff' : g.say.text === '좋음' ? '#c8c8c8' : '#ff7a5c', H * 0.36 - (now - g.say.at) / 480 * 10 * px);
    const seen = g.great + g.good + g.miss, score = scoreOf(percent(g.great, g.good, seen, g.stray), level), put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; }; put('gmScore', score + '점'); put('gmCombo', g.combo > 2 ? g.combo + ' 연속' : ''); $('gmLeft').style.transform = `scaleX(${Math.max(0, Math.min(1, t / (g.chart.steps * g.chart.ms)))})`;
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
    const end = { great: g.great, good: g.good, miss: g.miss, stray: g.stray, combo: g.best, rate: percent(g.great, g.good, g.notes.length, g.stray) }, was = parseBest(cb.data().best?.[songId]?.[me()]); end.score = scoreOf(end.rate, level); hush(); ended = performance.now(); end.fresh = !!me() && end.score > 0 && (!was || end.score > was.score || end.score === was.score && end.combo > was.combo); lobby(end);
    if (end.fresh && await cb.save({ [`best/${songId}/${me()}`]: formatBest({ score: end.score, combo: end.combo, part, level, ts: Date.now() }) }, '') && root && !g) rank();
  }
  const rank = () => { const el = root.querySelector('.gm-r'); if (el) el.innerHTML = `<h3>${esc(songName())} 순위</h3>${board()}`; };   // 순위만 다시 그린다. 키를 고르던 중이어도 끊기지 않는다
  function hush() { clearInterval(timer); cancelAnimationFrame(raf); raf = 0; band?.stop(); }
  function key(e) { if (!g || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'Tab') { e.preventDefault(); $('gmCanvas').focus({ preventScroll: true }); return; } const l = laneOf(keys, e.code); if (l < 0) return; e.preventDefault(); if (!e.repeat) hit(l); }
  function click(e) {
    const b = e.target.closest('[data-gm]'), { gm, v } = b?.dataset || {}; if (gm === 'key') { ask(wait === Number(v) ? -1 : Number(v)); return; } if (wait >= 0) ask(-1); if (!b) return; if (gm === 'keys0') { setKeys([...KEYS]); $('gmKeys').firstElementChild.focus({ preventScroll: true }); return; }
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
