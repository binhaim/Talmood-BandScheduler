// 동방의 바퀴벌레. 언제 어디로 다니는지는 시계와 몇 번째 칸인지로만 정해서, 알리지 않아도 모두의 화면에 같은 것이 보인다.
// 저장하는 것은 누가 잡았는지뿐이다. 앞쪽은 화면 없이 돌아가서 시험할 수 있다.
import { hash, HOP } from './play-core.js?v=2026123101';

/* ---------------- 언제, 어디로 ---------------- */
export const WINDOW = 330e3;                 // 5분 반에 한 번. database.rules.json의 330000과 같아야 한다
const EDGE = 45e3, PEEK = 1300, REST = 260;  // 칸의 앞뒤로 비워 두는 만큼, 나오기 전에 머리만 내밀고 살피는 만큼, 가장 짧은 멈춤
export const windowOf = now => Math.floor(now / WINDOW);
/* 드나드는 틈: x, y는 틈 앞, base는 그 가구 바로 밑의 바닥이 시작되는 줄 */
export const HOLES = { fridge: { x: 70, y: 112, base: 102 }, amp: { x: 109, y: 114, base: 105 }, stack: { x: 272, y: 114, base: 105 }, locker: { x: 390, y: 112, base: 102 }, sofa: { x: 345, y: 147, base: 137 } };
/* 다니는 길목. 벽 밑, 깔개 가장자리, 소파와 탁자 둘레. 문 앞에는 길을 내지 않는다 */
const SPOTS = { ...HOLES, rugA: { x: 120, y: 114 }, rugB: { x: 281, y: 116 }, rugC: { x: 281, y: 212 }, rugD: { x: 119, y: 212 }, left: { x: 119, y: 168 }, right: { x: 281, y: 168 }, sofaL: { x: 303, y: 144 }, sofaR: { x: 388, y: 146 }, tableL: { x: 317, y: 176 }, tableR: { x: 375, y: 176 }, wallR: { x: 388, y: 196 }, endR: { x: 384, y: 220 }, low: { x: 200, y: 211 }, wallL: { x: 16, y: 158 }, endL: { x: 16, y: 220 }, stand: { x: 47, y: 213 } };
const ROADS = 'fridge-amp fridge-wallL amp-rugA amp-stack rugA-left left-rugD left-wallL left-right right-rugB right-rugC rugB-stack rugB-sofaL stack-sofaL sofaL-sofa sofa-sofaR sofaR-locker sofaL-tableL right-tableL tableL-tableR tableR-sofaR tableR-wallR wallR-endR endR-rugC rugC-low low-rugD rugD-stand stand-endL endL-wallL'.split(' ').map(t => t.split('-'));
const next = Object.fromEntries(Object.keys(SPOTS).map(k => [k, ROADS.flatMap(([a, b]) => (a === k ? [b] : b === k ? [a] : []))])), far = (a, b) => Math.hypot(SPOTS[a].x - SPOTS[b].x, SPOTS[a].y - SPOTS[b].y);
/* 여기서 가장 가까운 틈까지 가는 길. 나온 틈으로는 들어가지 않는다 */
function home(from, not) {
  const seen = new Map([[from, { d: 0, way: [] }]]), open = new Set([from]);
  while (open.size) { const k = [...open].sort((a, b) => seen.get(a).d - seen.get(b).d)[0], at = seen.get(k); open.delete(k); if (HOLES[k] && k !== not && k !== from) return at; for (const n of next[k]) { const d = at.d + far(k, n); if (!(seen.get(n)?.d <= d)) { seen.set(n, { d, way: [...at.way, n] }); open.add(n); } } }
  return { d: 0, way: [] };
}
const FACES = 8, heading = (dx, dy) => Math.round(Math.atan2(dy, dx) / Math.PI * 4 + FACES) % FACES;   // 0은 오른쪽, 2는 아래, 4는 왼쪽, 6은 위
const keep = (n, a, z) => Math.max(a, Math.min(z, n)), behindDrum = p => p.x > 174 && p.x < 226 && p.y < 134;                                           // 드럼에 가려 안 보이는 데서는 쉬지 않는다
let last = null;
/* w번째 칸에 나오는 바퀴벌레의 처음부터 끝까지: {start, end, legs}. legs는 이어지는 토막이고 시각은 나온 때부터 센다 */
export function plan(w) {
  if (last?.w === w) return last;
  let h = hash('바퀴벌레' + w) || 1; const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return h / 4294967296; }, life = Math.round(20e3 + r() * 5e3), start = Math.round(w * WINDOW + EDGE + r() * (WINDOW - EDGE * 2 - life));
  const from = Object.keys(HOLES)[Math.floor(r() * 5)], way = [from], want = 760 + r() * 260; let cur = from, was = '', gone = 0;
  while (gone + home(cur, from).d < want) { const l = next[cur].filter(k => k !== was), to = l[Math.floor(r() * l.length)] || was; gone += far(cur, to); was = cur; cur = to; way.push(cur); }
  way.push(...home(cur, from).way);
  /* 길목 사이를 짧은 달음박질로 나눈다. 곧게만 가지 않고 조금씩 비틀거린다 */
  const mouth = HOLES[from], end = HOLES[way.at(-1)], run = [{ x: mouth.x, y: mouth.y }];
  way.slice(1).forEach((k, i) => { const a = SPOTS[way[i]], b = SPOTS[k], d = far(way[i], k), n = Math.max(1, Math.round(d / (30 + r() * 30))), done = i === way.length - 2; for (let j = 1; j <= n; j++) { const t = j / n, off = j < n ? (r() - 0.5) * 7 : (r() - 0.5) * 3; run.push(done && j === n ? { x: b.x, y: b.y } : { x: a.x + (b.x - a.x) * t - (b.y - a.y) / d * off, y: a.y + (b.y - a.y) * t + (b.x - a.x) / d * off }); } });
  const dash = run.slice(1).map((b, i) => { const a = run[i]; return { a, b, ms: Math.hypot(b.x - a.x, b.y - a.y) / (112 + r() * 60) * 1000, face: heading(b.x - a.x, b.y - a.y), rest: behindDrum(b) || r() < 0.24 ? 0 : 0.3 + r() ** 2 * 1.2, look: r() < 0.55 ? (r() < 0.5 ? 1 : 7) : 0 }; });
  /* 멈춰 있는 시간을 늘이고 줄여 보이는 시간을 맞춘다 */
  const hide = 9, out = { x: mouth.x, y: mouth.base - hide }, peek = { x: mouth.x, y: mouth.base + 1 }, inn = { x: end.x, y: end.base - hide }, SLIP = 150, IN = 190; dash.at(-1).rest = 0; let sum = dash.reduce((n, d) => n + d.rest, 0); if (!sum) sum = dash[0].rest = 1;
  const rests = dash.filter(d => d.rest).length, spare = Math.max(0, life - PEEK - SLIP * 2 - IN - dash.reduce((n, d) => n + d.ms, 0) - rests * REST), legs = []; let t = 0;
  const leg = (a, b, ms, face, more) => { legs.push({ a, b, t, ms, face, ...more }); t += ms; };
  leg(out, peek, SLIP, 2, { cut: mouth.base }); leg(peek, peek, PEEK, 2, { cut: mouth.base, peek: true }); leg(peek, mouth, SLIP, 2, { cut: mouth.base });
  for (const d of dash) { leg(d.a, d.b, d.ms, d.face, { run: true }); if (d.rest) { const ms = REST + spare * d.rest / sum; if (d.look && ms > 620) { leg(d.b, d.b, ms * 0.55, d.face); leg(d.b, d.b, ms * 0.45, (d.face + d.look) % FACES); } else leg(d.b, d.b, ms, d.face); } }
  leg(end, inn, IN, 6, { run: true, cut: end.base });
  return last = { w, start, end: start + Math.round(t), from, to: way.at(-1), legs };
}
/* 지금 바퀴벌레: {w, ms, x, y, face, run, cut}. 나와 있지 않으면 null. cut은 가구 밑이라 안 보이는 줄의 끝이다 */
export function bugAt(now) {
  const p = plan(windowOf(now)), ms = now - p.start; if (ms < 0 || now >= p.end) return null;
  const l = p.legs.findLast(l => l.t <= ms), t = l.ms ? Math.min(1, (ms - l.t) / l.ms) : 1; return { w: p.w, ms, x: l.a.x + (l.b.x - l.a.x) * t, y: l.a.y + (l.b.y - l.a.y) * t, face: l.face, run: !!l.run, peek: !!l.peek, cut: l.cut ?? null };
}
/* 다음에 나오는 때. 지금 나와 있으면 그것을 알려 준다 */
export function nextBug(now) { const p = plan(windowOf(now)); return now < p.end ? p : plan(p.w + 1); }

/* ---------------- 잡기 ---------------- */
export const REACH = { walk: [9, 7], land: [15, 10], mouse: 11, finger: 18 };   // 밟기는 도트로, 누르기는 화면의 크기로 잰다. 손가락은 넉넉하게 봐준다
/* 발이 닿았나. 뛰어서 내려앉으면 더 넓게 밟는다 */
export const stepped = (b, c, land = false) => { const [x, y] = land ? REACH.land : REACH.walk; return !!b && !b.peek && Math.abs(b.x - c.x) <= x && Math.abs(b.y - c.y) <= y; };
/* 누른 자리에 있나. dot은 도트 하나가 화면에서 차지하는 크기. 눈에 보인 다음 손이 닿기까지 그 사이에 지나간 자리도 맞은 것으로 친다 */
export function tapped(now, p, finger, dot, crowded = false) {
  const r = Math.max(7, (finger ? REACH.finger : REACH.mouse) / dot) * (crowded ? 0.6 : 1); for (let ago = 0; ago <= (finger ? 100 : 70); ago += 10) { const b = bugAt(now - ago); if (b && Math.hypot(b.x - p.x, b.y - p.y) <= r) return true; } return false;
}
/* 납작해져 놓이는 자리. 가구 밑에서 머리만 내밀었을 때 잡았으면 가구 앞의 바닥으로, 밟았으면 몸과 이름표에 가리지 않게 발 옆으로 비켜 놓는다 */
const BULKY = [[308, 381, 108, 136], [323, 368, 150, 171]];   // 소파와 탁자가 차지하는 칸
export function laid(b, c) {
  const low = b.cut === null ? 0 : b.cut + 7; if (!c) return { x: b.x, y: Math.max(b.y, low) };
  const side = Math.sign(Math.round(b.x - c.x)) || (c.dir === 'l' ? 1 : -1), l = [Math.min(b.y, c.y - 3), b.y].flatMap(y => [side, -side].map(k => ({ x: Math.max(8, Math.min(392, c.x + k * 16)), y: Math.max(112, low, y) })));
  const bad = f => BULKY.reduce((n, [x0, x1, y0, y1], i) => n + (i ? 1 : 3) * Math.max(0, Math.min(f.x + 9, x1) - Math.max(f.x - 9, x0) + 1) * Math.max(0, Math.min(f.y + 6, y1) - Math.max(f.y - 6, y0) + 1), Math.abs(f.x - c.x) > 10 ? 0 : 99); return l.reduce((a, f) => (bad(f) < bad(a) ? f : a));   // 가구에 가장 덜 걸치는 쪽. 탁자 뒤로는 가려져도 되지만 소파 위에 얹히면 이상하다
}
/* 저장하는 것. 한 번에 적어야 하고, 먼저 적은 사람이 잡은 것이 된다 */
export const record = (w, mid, had) => ({ now: { w, m: mid }, ['n/' + mid]: (Number(had) || 0) + 1 });
/* 잡은 다음에 띄우는 한 줄. 두 사람 넘게 잡아 본 다음부터는 혼자 앞선 사람에게 1위라고 적는다 */
export function caughtLine(name, mid, counts = {}, nameOf = () => 'x') {
  const n = Number(counts[mid]) || 1, rest = Object.keys(counts).filter(k => k !== mid && counts[k] > 0 && nameOf(k)); return name ? `${name} 님이 바퀴벌레를 잡았습니다. ${n}마리째${rest.length && rest.every(k => counts[k] < n) ? ', 1위' : ''}` : '';
}

/* ---------------- 그림 ----------------
   바닥에 붙어 있어서 위에서 본 모습이다. 1과 2는 번갈아 딛는 다리, a와 b는 더듬이의 두 모습 */
const INK = 0x17141c, PAINT = { k: INK, n: 0x8a4a24, N: 0x5b2e16, o: 0xc0733a, w: 0xffffff, r: 0xd8321f, B: 0x28438a, b: 0x3b62c4, s: 0x6d7180, S: 0x565a68 };
const ART = {
  side: ['...............aa', '.1.2.21.2.1..aabb', '..12.12.21..kbb..', '..kkkkkkkkkk.....', '.koooonnkwnk.....', 'knNNNNNNkNnnk....', '.knnnnnnkwnk.....', '..kkkkkkkkkk.....', '..21.21.12..kaa..', '.2.1.12.1.2..bbaa', '...............bb'],
  slant: ['...........ab...', '...........ab...', '..........ab....', '..........k...aa', '....2.1.kkkk.abb', '.....21kwnnkkb..', '...2..kknnnk....', '..112konknwk....', '..1.kooNnkk.....', '2.1kooNnnk22....', '.2konNnnk.1.....', '.konNnnk1..1....', '.knNnnk.21......', '.kNnnk222.......', '..kkk1..........', '......1.........'],
  flat: ['k...k....k...k.....', '.k..k....k..k....k.', '..kkkkkkkkkkkkk.k..', '.koooonnnnkkwkkk...', 'kooonnnnnnkwkwk....', 'konnnnnnnnkkwkk....', 'kNNNNNNNNNknnnk....', 'knnnnnnnnnkkwkk....', 'knnnnnnnnNkwkwk....', '.knnnnnNNNkkwkkk...', '..kkkkkkkkkkkkk.k..', '.k..k....k..k....k.', 'k...k....k...k.....'],
  slipper: ['...kkkkkk...', '..kssssssk..', '.kssssssssk.', '.ksSssssSsk.', 'kkkkkkkkkkkk', 'kbbbbbbbbbBk', 'kwwwwwwwwwwk', 'kbbbbbbbbbBk', 'kwwwwwwwwwwk', 'kbbbbbbbbbBk', 'kwwwwwwwwwwk', 'kBBBBBBBBBBk', 'kkkkkkkkkkkk', '.ksSSSSSSsk.', '.kssssssssk.', '.kssssssssk.', '..kssssssk..', '..kssssssk..', '..kssssssk..', '.kssssssssk.', '.ksSssssSsk.', '.kssssssssk.', '..kssssssk..', '...kkkkkk...'],
  bang: ['.kkk.', 'krrrk', 'krrrk', 'krrrk', 'krrrk', '.krk.', '.kkk.', 'krrrk', 'krrrk', '.kkk.'],
};
const drawn = (rows, on = '') => { const w = Math.max(...rows.map(t => t.length)), data = new Int32Array(w * rows.length).fill(-1); rows.forEach((t, y) => [...t].forEach((ch, x) => { const v = on.includes(ch) ? INK : PAINT[ch]; if (v !== undefined) data[y * w + x] = v; })); return { w, h: rows.length, data }; };
const turned = (a, w, h, from) => ({ w, h, data: Int32Array.from({ length: w * h }, (_, i) => a.data[from(i % w, Math.floor(i / w))]) });
/* face는 여덟 방향, leg와 feel은 0과 1. 오른쪽과 오른쪽 위 두 장을 돌리고 뒤집어 쓴다 */
export function drawBug(face, leg = 0, feel = 0) {
  const rows = face % 2 ? ART.slant : ART.side, on = '12'[leg] + 'ab'[feel], a = drawn(rows.map(t => t.replace(/[12ab]/g, ch => (on.includes(ch) ? 'k' : '.')))), { w, h } = a, up = () => turned(a, h, w, (x, y) => x * w + (w - 1 - y));
  const flipX = b => turned(b, b.w, b.h, (x, y) => y * b.w + b.w - 1 - x), flipY = b => turned(b, b.w, b.h, (x, y) => (b.h - 1 - y) * b.w + x); return [() => a, () => flipY(a), () => flipY(up()), () => flipX(flipY(a)), () => flipX(a), () => flipX(a), up, () => a][face]();
}
export const drawExtra = kind => drawn(ART[kind]);
/* 위쪽 n줄을 잘라 낸다. 가구 밑으로 들어간 만큼이다 */
export const below = (a, n) => (n <= 0 ? a : { w: a.w, h: Math.max(0, a.h - n), data: a.data.slice(Math.min(a.h, n) * a.w) });

/* ---------------- 소리 ---------------- */
/* 짝 하고 때리는 소리 */
function slap(ctx) {
  const t = ctx.currentTime + 0.005, n = Math.round(ctx.sampleRate * 0.1), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), o = ctx.createOscillator(), v = ctx.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.7; g.gain.value = 0.7; s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(t);
  o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.07); v.gain.setValueAtTime(0.4, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); o.connect(v); v.connect(ctx.destination); o.start(t); o.stop(t + 0.1);
}

/* ---------------- 무대에 얹기 ----------------
   play-ui.js가 부른다. h는 그쪽에서 빌려 쓰는 것이고, save는 index.html이 끼운다 */
const FLAT_MS = 6000, SAY_MS = 5500, HINT_MS = 5700, BANG_MS = 1300, WAVE = 420;
export function createBug(h) {
  let data = null, flat = null, claim = null, mute = -1, label = null, spotted = null; const art = new Map(), looks = new Map(), clock = h.clock || (() => Date.now());
  const cv = (key, make) => { let x = art.get(key); if (!x) { const a = make(); x = a.h ? { art: { w: a.w, h: a.h }, cv: h.toCanvas(a) } : null; art.set(key, x); } return x; };
  let seenCrush = {}; const honest = c => { if (seenCrush.w !== c.w || seenCrush.t !== c.t) seenCrush = { w: c.w, t: c.t, ok: c.t >= plan(c.w).start - 3000 }; return seenCrush.ok; };
  const over = w => data?.now?.w >= w || claim?.w === w, live = (now = clock()) => { const b = data && bugAt(now); return b && !over(b.w) ? b : null; };
  const eye = h.eye || (() => ({ x: 0, y: 0, w: 400, h: 240 })), inSight = (b, v = eye()) => b.x > v.x + 6 && b.x < v.x + v.w - 6 && b.y > v.y + 6 && b.y < v.y + v.h - 6;   // 폰에는 방이 다 보이지 않는다
  /* 납작하게 만든다. 걸어가 밟은 사람은 제자리에서 한 번 뛴다 */
  function squash(b, m, c, at = c) { const now = performance.now(); flat = { w: b.w, m, ...laid(b, at), at: now, foot: !!c, z: c ? at.y + 0.5 : 0 }; if (c && !h.still() && !c.slam && now - c.hopAt > HOP.ms) c.hopAt = now; noise(); }
  const countOf = mid => Math.max(claim?.m === mid && claim.w === flat?.w ? claim.n : 0, data?.n?.[mid] || 0);
  /* 잡았다. 먼저 내 화면에서 납작해지고, 저장하다가 늦은 것으로 드러나면 먼저 잡은 사람의 이름으로 바뀐다 */
  function grab(b, foot) {
    const c = h.me(), w = b.w; claim = { w, m: c.mid, n: (data.n?.[c.mid] || 0) + 1 }; squash(b, c.mid, foot && c);
    Promise.resolve(api.save?.(record(w, c.mid, data.n?.[c.mid]))).catch(() => { if (claim?.w === w) claim = null; if (data?.now?.w !== w) { mute = w; if (flat?.w === w) flat = null; } h.wake(); }); h.wake(); return true;   // 저장이 막힌 화면에서는 바퀴벌레가 다시 달아난다
  }
  /* 게스트는 이름이 없다. 게스트의 화면에서는 부원의 이름도 모른다 */
  const line = () => {
    if (h.guest && claim?.w === flat.w) return `바퀴벌레를 잡았습니다. ${claim.n}마리째`; if (flat.m === 'guest') return `${h.guest ? '다른 ' : ''}게스트가 바퀴벌레를 잡았습니다.`; if (h.guest) return '부원이 바퀴벌레를 잡았습니다.';
    return caughtLine(h.name(flat.m), flat.m, { ...data?.n, [flat.m]: countOf(flat.m) }, h.name);
  };
  const noise = () => { if (h.club() && h.band.on && h.band.ctx) slap(h.band.ctx); }, can = b => b && mute !== b.w && h.me();
  function say(text) {
    const near = h.sign(); if (label && (!text || !label.isConnected)) { label.remove(); label = null; } if (!text || !near) return;
    if (!label) { label = document.createElement('p'); label.id = 'plBug'; label.className = 'pl-now'; label.setAttribute('role', 'status'); near.after(label); } if (label.textContent !== text) label.textContent = text;
    const under = near.offsetTop + near.offsetHeight, at = near.hidden || near.offsetTop > near.parentNode.clientHeight / 2 ? '4px' : under + 4 + 'px'; if (label.style.top !== at) Object.assign(label.style, { top: at, bottom: 'auto' });   // 일정 밑에 한 줄 더. 폰에서는 일정이 밑에 있으니 바닥을 가리지 않게 위에 띄운다
  }
  const api = {
    save: null,
    /* crush는 게스트가 마지막으로 잡은 것이다: {w, t}. 나오기도 전에 잡았다는 것은 화면에서 보낸 것이 아니므로 버린다. 저장된 것: {now: {w, m}, n: {사람: 마리}}. 아직 모르면 null이고, 그다음에 처음 온 것은 전에 잡힌 것이라 알리지 않는다 */
    feed(d, crush) {
      if (!d) { data = null; return; } const first = !data, was = data?.now?.w; const w = crush?.w > (d.now?.w || 0) && honest(crush) ? crush.w : 0; data = w ? { ...d, now: { w, m: 'guest' } } : d; const x = data.now; if (first || !x) { h.wake(); return; }
      if (flat?.w === x.w) flat.m = x.m; else if (x.w !== was) { const now = clock(), p = plan(x.w), b = now < p.end + 5000 && bugAt(Math.max(p.start, Math.min(now, p.end - 1))); if (b) { const c = h.folk().find(c => (x.m === 'guest' ? c.visitor && c !== h.me() : c.mid === x.m) && Math.abs(c.x - b.x) < 36 && Math.abs(c.y - b.y) < 26 && (c.to || c.slam || performance.now() - c.seen < 700)); squash(b, x.m, c, c && { x: keep(c.x, b.x - 9, b.x + 9), y: keep(c.y, b.y - 7, b.y + 7), dir: c.dir }); } }   // 남이 걷는 모습은 조금 늦게 따라오므로, 가까이서 움직이고 있었으면 밟은 것으로 본다. 시계가 늦은 화면에서는 나오기 전에 잡힌 것이 되지만, 그래도 누가 잡았는지는 보인다
      h.wake();
    },
    /* 한 장마다. 움직이는 것이 있으면 참 */
    step(now) {
      if (flat && now - flat.at > FLAT_MS) flat = null; if (!h.club()) { say(''); return false; }
      const b = live(), c = can(b); if (c && !c.guest && !c.pass && !c.held && c.where === 'club') { const air = now - c.hopAt, land = air > HOP.ms / 2 && air < HOP.ms + 80; if ((land || c.moving || c.slam) && stepped(b, c, land)) grab(b, true); }
      if (b && b.ms > PEEK && spotted?.w !== b.w && inSight(b)) spotted = { w: b.w, ms: b.ms };   // 안내는 바퀴벌레가 화면에 들어온 때부터 띄운다
      const told = flat && now - flat.at < SAY_MS; say(told ? line() : live() && c && !countOf(c.mid) && spotted?.w === b.w && b.ms - spotted.ms < HINT_MS ? '바퀴벌레입니다. 누르거나 밟으면 잡습니다.' : '');
      return !!live() || !!flat && now - flat.at < 700;
    },
    /* 화면을 눌렀다. 잡았으면 참이고, 그때는 걷거나 끌지 않는다 */
    tap(p, finger, dot, crowded) { const t = clock(), b = live(t); return h.club() && can(b) && tapped(t, p, finger, dot, crowded) ? grab(b, false) : false; },
    /* 가구와 사람 사이의 알맞은 자리에 끼워 넣는다 */
    into(things, now, posing) {
      if (posing || !h.club()) return; const put = (y, o) => { if (!o) return; const i = things.findIndex(t => t.y > y); things.splice(i < 0 ? things.length : i, 0, { y, o }); }, calm = h.still();
      const at = (key, make, x, y, z) => { const a = cv(key, make); if (a) put(z, { ...a, x: Math.round(x), y: Math.round(y) + Math.floor(a.art.h / 2) }); };
      if (flat) { const ms = now - flat.at; if (calm || ms < FLAT_MS - 700 || Math.floor(ms / 120) % 2) at('flat', () => drawExtra('flat'), flat.x, flat.y, Math.max(flat.y - 6, flat.z)); if (!flat.foot && ms < 420) at('slipper', () => drawExtra('slipper'), flat.x + 1, flat.y - (calm ? 0 : ms < 50 ? 9 : ms < 250 ? 0 : (ms - 250) / 9), flat.y + 7); return; }
      const b = live(); if (!b) return; const t = clock(), leg = b.run ? Math.floor(t / 45) % 2 : 0, feel = !b.run && !calm && (t % 900 < 90 || t % 900 > 180 && t % 900 < 270) ? 1 : 0, key = [b.face, leg, feel].join(), a = looks.get(key) || looks.set(key, drawBug(b.face, leg, feel)).get(key), y = Math.round(b.y), n = b.cut === null ? 0 : Math.max(0, b.cut - (y - Math.floor(a.h / 2)));
      const s = cv(key + n, () => below(a, n)); if (s) put(b.cut === null ? b.y : b.cut - 0.5, { ...s, x: Math.round(b.x), y: y + a.h - 1 - Math.floor(a.h / 2) });
    },
    /* 사람들 머리 옆, 음표가 뜨지 않는 쪽의 느낌표와, 맞은 자리에서 튀는 먼지. 바퀴벌레가 화면 밖에 있으면 그쪽 가장자리에도 느낌표를 붙인다 */
    over(now, paint, speck) {
      const calm = h.still(); if (flat && !calm) { const ms = now - flat.at - 40; if (ms > 0 && ms < 260) for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.4, d = 11 + ms / 24; speck(flat.x + Math.cos(a) * d, flat.y + Math.sin(a) * d * 0.7, i % 2 ? 2 : 1, 1, '#17141c'); } }
      const b = live(); if (!b || b.ms < PEEK) return; const bang = cv('bang', () => drawExtra('bang')), v = eye();
      if (!inSight(b, v)) paint(bang.cv, keep(b.x - 2, v.x + 3, v.x + v.w - 8), keep(b.y - 5, v.y + 3, v.y + v.h - 38)); if (b.ms > PEEK + WAVE + BANG_MS) return;
      for (const c of h.folk()) { const ms = b.ms - PEEK - c.seed % WAVE; if (c.pass || ms < 0 || ms > BANG_MS) continue; const at = h.shown(c, now); paint(bang.cv, Math.round(at.x) + ((at.dir || c.dir) === 'l' ? 14 : -19), Math.round(at.y - at.up - c.tall - 2 - (calm || ms > 160 ? 0 : 4 * Math.sin(ms / 160 * Math.PI)))); }
    },
    /* 시험에서 본다 */
    get now() { return live(); }, get flat() { return flat; },
  };
  return api;
}
