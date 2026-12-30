// 놀이터의 합주 소리. 소리 파일 없이 그 자리에서 8비트로 만든다.
// 곡은 16분음표 한 칸이 글자 하나인 악보다. 연주하는 악기만 소리가 나서, 여럿이 모일수록 곡이 채워진다.

/* 드럼은 x, 음은 으뜸음에서 반음 몇 개 위인지(0~z), '-'는 이어지는 소리, '.'는 쉼 */
export const TRACKS = [['kick', '킥'], ['snare', '스네어'], ['hat', '하이햇'], ['crash', '크래시'], ['bass', '베이스'], ['guitar', '기타'], ['keys', '키보드'], ['voice', '보컬']];
const DRUMS = ['kick', 'snare', 'hat', 'crash'], PART = { kick: 'drum', snare: 'drum', hat: 'drum', crash: 'drum', bass: 'bass', guitar: 'guitar', keys: 'keys', voice: 'mic' };
export const PARTS = ['drum', 'bass', 'guitar', 'keys', 'mic'];
export const MAX_STEPS = 64, SONG_TEXT = 1000;
const rep = (s, n) => s.repeat(n), MIDI = m => 440 * 2 ** ((m - 69) / 12);

export const SONGS = [
  ['punk', '펑크', { bpm: 176, key: 28, kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x' + rep('.', 63), bass: rep('0-', 8) + rep('7-', 8) + rep('9-', 8) + rep('5-', 8), guitar: rep('0-', 8) + rep('7-', 8) + rep('9-', 8) + rep('5-', 6) + '5.5.', keys: '0-4-7-4-0-4-7-4-7-b-e-b-7-b-e-b-9-c-g-c-9-c-g-c-5-9-c-9-5-9-c-9-', voice: '7---7-4-7---9---b-----9-7-------c---c-b-9---7---9---7-5-4-------' }],
  ['rock', '하드록', { bpm: 124, key: 28, kick: 'x.....x.x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x' + rep('.', 31), bass: '0-0-c-a-..0-3-5-0-0-c-a-7-5-3-0-', guitar: '0-0-c-a-..0-3-5-0-0-c-a-7-5-3-0-', keys: '0-------5---3---0-------a---7---', voice: 'c-----a-7---5---7-------....5-7-a-----c-a---7---5-----3-0-------' }],
  ['metal', '메탈', { bpm: 152, key: 28, kick: 'x.xxx.xxx.xxx.xx', snare: '....x.......x...', hat: 'x...x...x...x...', crash: 'x' + rep('.', 31) + 'x' + rep('.', 31), bass: '0-000-000-001-3-0-000-000-006-5-0-000-000-001-3-8-8-8-8-7-7-7-7-', guitar: '0-000-000-001-3-0-000-000-006-5-0-000-000-001-3-8-------7-------', keys: 'c-g-j-g-d-g-j-g-c-g-j-g-i-h-g-f-', voice: 'c-------d---c---a-------8-------c-------f---d---c---------------' }],
  ['roll', '로큰롤', { bpm: 158, key: 33, kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', crash: 'x' + rep('.', 63), bass: '0-4-7-9-a-9-7-4-5-9-c-e-f-e-c-9-0-4-7-9-a-9-7-4-7-b-e-g-h-g-e-b-', guitar: '0.0-..0.0-..0-..5.5-..5.5-..5-..0.0-..0.0-..0-..7.7-..7.5-..5-..', keys: 'c.g.j.g.c.g.j.g.5.9.c.9.5.9.c.9.c.g.j.g.c.g.j.g.7.b.e.b.7.b.h.b.', voice: 'c-c-..f-g---c---h-g-e-c-........c-c-..f-g---j---g---e-b-7-------' }],
  ['blues', '블루스', { bpm: 88, key: 33, swing: 1, kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: rep('.', 32), bass: '0---4---7---9---5---9---c---9---0---4---7---a---7---b---7---5---', guitar: '0-....0-0-....3-5-....5-5-....8-0-....0-0-....3-7---5---0-------', keys: 'c---a-7-........h---f-c-........c---a-7-....f-g-j---h-f-c-------', voice: '....c-f-g-------f-c-........a-c-....c-f-g-j-h-g-f-----c---------' }],
  ['synth', '신스팝', { bpm: 120, key: 33, kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', crash: 'x' + rep('.', 63), bass: rep('0.c.', 4) + rep('8.k.', 4) + rep('3.f.', 4) + rep('a.m.', 4), guitar: '0-..............8-..............3-..............a-..............', keys: '0-3-7-c-7-3-0-3-8-c-f-c-8-c-f-c-3-7-a-f-a-7-3-7-a-e-h-e-a-e-h-e-', voice: 'c---c-f---h-f---c-----8-a-c-----f---f-h---k-h---h-----e-c-a-----' }],
  ['ska', '스카', { bpm: 164, key: 31, kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x' + rep('.', 63), bass: '0---4---7---4---5---9---c---9---7---b---e---b---5---9---7---4---', guitar: rep('..0.', 4) + rep('..5.', 4) + rep('..7.', 4) + '..5...5...7...7.', keys: rep('..c.', 4) + rep('..h.', 4) + rep('..j.', 4) + '..h...h...j...j.', voice: 'g---g-e-c---....h---h-g-e---....j---j-h-g-e-g---h---g---e-------' }],
  ['ballad', '발라드', { bpm: 74, key: 36, kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', crash: 'x' + rep('.', 63), bass: '0-------0---4---7-------7---5---9-------9---7---5-------5---7---', guitar: '0---------------7---------------9---------------5-------7-------', keys: '0-4-7-c-7-4-7-4-7-b-e-j-e-b-e-b-9-c-g-l-g-c-g-c-5-9-c-h-c-9-c-9-', voice: 'g-------e---g---b---------7-b---c-------b---9---9-----c-b-------' }],
].map(([id, name, score]) => ({ id, name, score }));

/* 다 같이 할 때만 나오는 음악. 칸 하나가 한 마디이고, 길이와 박은 play-core.js의 PIT, WALL, RING에 맞춰 두었다.
   월 오브 데스: 한 음으로 열고, 3·2·1마다 때리며 북을 쌓다가, 잠깐 멈춘 다음 부딪히는 순간에 터진다
   모쉬핏: 도는 내내 달리는 하드코어
   다 같이 춤: 네 박을 모두 밟는 디스코 록. 손뼉은 춤에서 손뼉을 치는 박(play-core.js의 danceAt)에 난다 */
const lay = (bpm, key, tracks) => { const n = tracks.kick.length, out = { bpm, key, steps: n * 16 }; for (const t in tracks) out[t] = tracks[t].map(s => s.padEnd(16, '.')).join(''); return out; };
const WALL_RIFF = ['0-----------6-5-', '0-......0-', '1-......3-5-6-', '000.003-000.006-', '000.005-000.003-', '000.003-6-5-3-1-', '0-------------'];
const FOUR = 'x...x...x...x...', BACK = '....x.......x...';
const PIT_RIFF = ['0-------0---3-5-', '0-0-0-3-0-0-5-3-', '0-0-0-3-7-5-3-1-', '0-0-0-3-0-0-5-3-', '0-0-0-3-7-5-3-1-', '8-8-8-8-a-a-a-a-', '7-7-7-7-8-8-7-6-', '0-0-0-3-0-3-5-6-', '0-------------'];
export const SCENES = {
  wall: lay(60000 / 350, 28, {
    kick: ['x...........x.x.', 'x.......x', 'x.......x.x.x', 'x.xx..xxx.xx..xx', 'x.xx..xxx.xx..xx', 'x.xx..xxx.x.x.x.', 'x'], snare: ['', '..x.x.x...x.x.x.', '..x.x.xxxxxxxx', '....x.......x', '....x.......x', '....x.....x.x.xx', ''],
    hat: ['', 'x...x...x...x', 'x...x', 'x...x...x...x', 'x...x...x...x', 'x...x...x...x', ''], crash: ['x', '', '', 'x', 'x', 'x', 'x'], bass: WALL_RIFF, guitar: WALL_RIFF,
    shout: ['', '', '', '....x.......x', '....x.......x', '....x', ''], roar: ['', '', '....x-----------', 'x-------------', '', '', 'x-----------'], thud: ['x', '', '', 'x', '', '', ''],
  }),
  pit: lay(200, 28, {
    kick: ['x...x...x...x', ...Array(7).fill('x...x...x...x'), 'x'], snare: ['....x...x.x.xxxx', ...Array(6).fill('..x...x...x...x.'), '..x...x...xxxxxx', 'x'], hat: ['', ...Array(7).fill('x.x.x.x.x.x.x.x.'), ''],
    crash: ['x', 'x', '', 'x', '', 'x.......x', 'x.......x', 'x', 'x'], bass: PIT_RIFF, guitar: PIT_RIFF, shout: ['', '', '', '....x.......x', '....x.......x', 'x...x...x...x', 'x...x...x...x', '', ''], roar: ['x---------------', '', '', '', '', 'x---------------', '', '', 'x-----------'],
  }),
  disco: lay(125, 28, {
    kick: [...Array(6).fill(FOUR), 'x...x...x...x.x.', 'x'], snare: ['........x.x.xxxx', BACK, BACK, BACK, '....x...x...x.xx', BACK, 'x.x.x.x.x.x.xxxx', 'x'], hat: ['', ...Array(6).fill('..x...x...x...x.'), ''], crash: ['x', 'x', '', 'x', '', 'x', 'x.......x', 'x'],
    bass: ['0-------0-0-3-5-', '0.c.0.c.0.c.a.c.', '3.f.3.f.3.f.5.h.', '5.h.5.h.5.h.5.h.', '8.k.8.k.a.m.a.m.', '0.c.0.c.0.c.a.c.', '8-8-8-8-a-a-a-a-', '0-----------'], guitar: ['0---------------', '..0-..0-..0-0-0-', '..3-..3-..3-3-5-', '..5-..5-..5-5-5-', '..8-..8-..a-..a-', '..0-..0-..0-0-0-', '8-------a-------', '0-----------'],
    keys: ['', 'c-c-f-c-j---h-f-', 'f-f-j-f-m---j-h-', 'h-h-k-h-o---m-k-', 'k---o---m---q---', 'c-c-f-c-j---h-f-', 'o-m-k-o-q-o-m-q-', 'o-----------'], clap: ['', BACK, BACK, '', '........x...x...', '', '', ''], shout: ['............x', '', '............x', '', '........x...x', '', FOUR, 'x'], roar: ['x---------------', '', '', '', '', '', 'x---------------', 'x-----------'],
  }),
};
const LINES = [...TRACKS.map(([t]) => t), 'shout', 'roar', 'thud', 'clap'];

/* ---------------- 악보 ---------------- */
const NOTE = '0123456789abcdefghijklmnopqrstuvwxyz';
export function normalizeSong(raw = {}) {
  const num = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; }, out = { bpm: num(raw.bpm, 60, 200, 120), key: num(raw.key, 24, 43, 28), swing: raw.swing && raw.swing !== '0' ? 1 : 0 };
  for (const [t] of TRACKS) { const s = String(raw[t] || '').slice(0, MAX_STEPS).replace(DRUMS.includes(t) ? /[^x.]/g : /[^0-9a-z.-]/g, '.'); out[t] = /[^.-]/.test(s) ? s : ''; }
  return out;
}
export const formatSong = raw => { const s = normalizeSong(raw); return ['1', `bpm=${s.bpm}`, `key=${s.key}`, ...(s.swing ? ['swing=1'] : []), ...TRACKS.filter(([t]) => s[t]).map(([t]) => `${t}=${s[t]}`)].join(';'); };
export function parseSong(text) {
  if (typeof text !== 'string' || text.length > SONG_TEXT || !/^1;bpm=/.test(text)) return null;
  return normalizeSong(Object.fromEntries(text.split(';').slice(1).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; })));
}
export const stepMs = song => 60000 / song.bpm / 4;
export const songSteps = song => Math.max(16, ...TRACKS.map(([t]) => song[t].length));
/* 모두의 화면과 소리가 같은 박에 맞도록 실제 시각에서 박을 센다 */
export const clockNow = () => performance.timeOrigin + performance.now();
export const stepAt = (song, now = clockNow()) => Math.floor(now / stepMs(song));
/* i번째 칸에서 시작하는 음: {n: 반음, len: 이어지는 칸 수} */
export function noteAt(track, i) {
  if (!track) return null; const at = i % track.length, ch = track[at]; if (ch === '.' || ch === '-') return null;
  let len = 1; while (len < track.length - at && track[at + len] === '-') len++; return { n: ch === 'x' ? 0 : NOTE.indexOf(ch), len };
}

/* 손으로 치는 칸. 드럼은 북 네 개, 나머지는 피아노처럼 흰 건반 여덟과 그 사이의 검은 건반(샵) 다섯이다. 낮은 음부터 {track, n, name, black, fit}.
   곡의 으뜸음에서 한 옥타브이고, 으뜸음이 샵이면 바로 아래 흰 건반에서 시작한다. fit은 지금 곡의 어디에서 쳐도 어울리는 음이다:
   곡 만들기의 마이너와 메이저처럼 으뜸음에서 시작하는 다섯 음 음계이고, 둘 가운데 그 곡의 음이 더 많이 들어가는 쪽을 쓴다 */
export const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MINOR = [0, 3, 5, 7, 10], MAJOR = [0, 2, 4, 7, 9], SHARP = [1, 3, 6, 8, 10], LINE = { bass: 'bass', guitar: 'guitar', keys: 'keys', mic: 'voice' }, scales = new WeakMap();
export function scaleOf(song) {
  if (scales.has(song)) return scales.get(song); let minor = 0, major = 0; for (const t of Object.values(LINE)) for (let i = 0; i < (song[t] || '').length; i++) { const x = noteAt(song[t], i); if (!x) continue; if (MINOR.includes(x.n % 12)) minor += x.len; if (MAJOR.includes(x.n % 12)) major += x.len; }
  const scale = major > minor ? MAJOR : MINOR; scales.set(song, scale); return scale;
}
export const padsOf = (part, song) => (part === 'drum' ? TRACKS.slice(0, 4).map(([track, name]) => ({ track, n: 0, name })) : LINE[part] ? Array.from({ length: 13 }, (_, i) => { const n = i - (SHARP.includes(song.key % 12) ? 1 : 0), at = (song.key + n) % 12; return { track: LINE[part], n, name: NAMES[at], black: SHARP.includes(at), fit: scaleOf(song).includes((n + 12) % 12) }; }) : []);

/* ---------------- 소리의 종류 ---------------- */
/* 파트마다 고를 수 있는 소리. 맨 앞이 처음부터 있던 소리이고, 저장하지 않았거나 모르는 것이면 그것으로 난다.
   여기에 더하거나 빼면 database.rules.json의 play/tone과 open/play/tone도 같이 고친다 */
export const KINDS = {
  drum: [['arcade', '오락실'], ['live', '생드럼'], ['808', '808'], ['metal', '메탈'], ['can', '깡통']],
  bass: [['round', '둥근 소리'], ['slap', '슬랩'], ['fuzz', '퍼즈'], ['synth', '신스']],
  guitar: [['drive', '드라이브'], ['clean', '클린'], ['fuzz', '퍼즈'], ['wah', '와우']],
  keys: [['arcade', '오락실'], ['piano', '피아노'], ['organ', '오르간'], ['ep', '전자피아노'], ['strings', '스트링']],
  mic: [['ah', '아'], ['oo', '우'], ['robot', '로봇'], ['growl', '그로울']],
};
export const TONE_NAME = { drum: '드럼 소리', bass: '베이스 소리', guitar: '기타 소리', keys: '건반 소리', mic: '목소리' };
const chosen = (part, kind) => KINDS[part]?.findIndex(([k]) => k === kind) > 0;
/* 한 사람이 고른 소리. 기본이 아닌 것만 'drum=808;bass=slap;'처럼 PARTS의 차례로 적고, 모두 기본이면 빈 글이다 */
export const formatTone = tone => PARTS.filter(p => chosen(p, tone?.[p])).map(p => `${p}=${tone[p]};`).join('');
export const parseTone = text => Object.fromEntries((typeof text === 'string' && text.length <= 80 ? text.split(';') : []).map(x => x.split('=')).filter(([p, k]) => PARTS.includes(p) && chosen(p, k)));
export const kindOf = (tone, part) => (chosen(part, tone?.[part]) ? tone[part] : KINDS[part]?.[0][0] || '');
/* 고르면 잠깐 들려주는 것: [줄, 음, 언제, 길이] */
const TASTE = { drum: [['kick', 0, 0], ['hat', 0, 0], ['hat', 0, 0.16], ['snare', 0, 0.32], ['hat', 0, 0.48], ['kick', 0, 0.64], ['crash', 0, 0.64]], tune: [[0, 0, 0.19], [7, 0.2, 0.19], [12, 0.4, 0.5]] };
export const tasteOf = part => (part === 'drum' ? TASTE.drum.map(([t, n, at]) => [t, n, at, 0.2]) : LINE[part] ? TASTE.tune.map(([n, at, len]) => [LINE[part], n, at, len]) : []);

/* ---------------- 소리 ---------------- */
export function createBand(make = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)({ latencyHint: 'interactive' })) {
  let ctx = null, bus = null, amp = null, out = null, gut = null, doors = {}, noise = null, timer = 0, next = 0, alone = false, kinds = {}, song = normalizeSong(SONGS[0].score), key = song.key, scene = null, crew = {}, on = false, held = null;
  function open() {
    if (ctx) return; ctx = make(); ctx.onstatechange = () => { if (ctx.state === 'running') { held?.(); held = null; } };
    const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 5; bus = ctx.createGain(); bus.gain.value = 0.5; bus.connect(squash);
    const half = ctx.createGain(), safe = ctx.createWaveShaper(); half.gain.value = 0.5; safe.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 512 - 2, a = Math.abs(x); return a < 0.75 ? x : Math.sign(x) * (0.75 + 0.25 * Math.tanh((a - 0.75) * 4)); }); squash.connect(half); half.connect(safe); safe.connect(ctx.destination);   // 킥과 크래시가 겹치는 순간에도 1을 넘지 않는다. 넘으면 찢어진다
    const drive = ctx.createWaveShaper(), box = ctx.createBiquadFilter(), low = ctx.createBiquadFilter(), level = ctx.createGain(); drive.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 511.5 - 1) * 5)); box.type = 'lowpass'; box.frequency.value = 2900; low.type = 'highpass'; low.frequency.value = 90; level.gain.value = 0.3;
    amp = ctx.createGain(); amp.connect(drive); drive.connect(low); low.connect(box); box.connect(level); level.connect(bus);   // 기타 앰프: 모든 줄이 한 앰프에서 일그러진다
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); let r = 1; for (let i = 0; i < d.length; i++) { r = Math.imul(r, 48271) % 2147483647; d[i] = r / 1073741823.5 - 1; if (d[i] < -1) d[i] += 2; } fresh();
  }
  /* 소리가 지나가는 문을 새로 단다. 먼저 울리던 것은 여기서 뚝 끊긴다 */
  const gate = to => { const g = ctx.createGain(); g.connect(to); return g; }, shut = g => { g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); setTimeout(() => g.disconnect(), 300); };
  function fresh() { for (const g of [out, gut]) if (g) shut(g); out = gate(bus); gut = gate(amp); doors = {}; }
  /* 저절로 나오는 소리는 파트마다 제 문을 지난다. 손으로 치기 시작하면 앞서 걸어 둔 것까지 그 파트만 끊는다 */
  function through(part, sound) { const was = [out, gut]; [out, gut] = doors[part] ||= [gate(out), gate(gut)]; sound(); [out, gut] = was; }
  const tone = (type, f, at, len, vol, to = out, a = 0.004) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + a); g.gain.setValueAtTime(vol, Math.max(at + a, at + len - 0.03)); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g); g.connect(to); o.start(at); o.stop(at + len + 0.02); return { o, g }; };
  const hiss = (at, len, vol, type, f, q = 0.8) => { const s = ctx.createBufferSource(), g = ctx.createGain(), b = ctx.createBiquadFilter(); s.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(b); b.connect(g); g.connect(out); s.start(at, (at * 7.3) % 0.5); s.stop(at + len + 0.02); };
  const VOICES = {
    /* 몸통은 낮아서 폰과 노트북의 작은 스피커에서는 거의 들리지 않는다. 북채가 닿는 소리와 가운데 소리를 얹어 어디서나 킥으로 들리게 한다 */
    kick(at) {
      const drop = (type, from, to, len, vol) => { const { o, g } = tone(type, from, at, len, vol, out, 0.002); o.frequency.exponentialRampToValueAtTime(to, at + len * 0.5); g.gain.cancelScheduledValues(at + 0.004); g.gain.setValueAtTime(vol, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + len); };
      drop('sine', 170, 50, 0.2, 0.9); drop('triangle', 520, 130, 0.09, 0.8); hiss(at, 0.022, 0.65, 'bandpass', 2400, 0.7);
    },
    snare(at) { hiss(at, 0.15, 0.55, 'highpass', 1500); const { o } = tone('triangle', 210, at, 0.09, 0.4); o.frequency.exponentialRampToValueAtTime(140, at + 0.08); },
    hat(at) { hiss(at, 0.04, 0.2, 'highpass', 7500); }, crash(at) { hiss(at, 1.1, 0.32, 'highpass', 4200); },
    fire(at) { hiss(at, 1.2, 0.5, 'lowpass', 900); hiss(at, 0.5, 0.3, 'bandpass', 2200); }, paper(at) { hiss(at, 0.12, 0.6, 'bandpass', 900); const { o } = tone('square', 320, at, 0.12, 0.12); o.frequency.exponentialRampToValueAtTime(1400, at + 0.1); }, smoke(at) { hiss(at, 1.6, 0.16, 'highpass', 3000); },
    dash(at) { hiss(at, 0.16, 0.22, 'bandpass', 1900); }, thud(at) { const { o } = tone('sine', 120, at, 0.24, 0.9); o.frequency.exponentialRampToValueAtTime(38, at + 0.2); hiss(at, 0.12, 0.5, 'lowpass', 700); },
    roar(at, n, len) { for (const [f, v] of [[620, 0.3], [1150, 0.22], [2100, 0.1]]) { const s = ctx.createBufferSource(), g = ctx.createGain(), b = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.frequency.setValueAtTime(f * 0.8, at); b.frequency.linearRampToValueAtTime(f * 1.15, at + len * 0.6); b.Q.value = 2.2; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + len * 0.45); g.gain.linearRampToValueAtTime(0.0001, at + len); s.connect(b); b.connect(g); g.connect(out); s.start(at); s.stop(at + len + 0.02); } },
    shout(at) {                                                        // 여럿이 지르는 '헤이!'
      const mix = ctx.createGain(); for (const f of [147, 196, 233]) tone('sawtooth', f, at, 0.21, 0.42, mix, 0.012).o.frequency.exponentialRampToValueAtTime(f * 0.84, at + 0.2);
      for (const [fr, q, v] of [[560, 5, 0.95], [1750, 8, 0.75], [2500, 9, 0.35]]) { const b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = fr; b.Q.value = q; g.gain.value = v; mix.connect(b); b.connect(g); g.connect(out); } hiss(at, 0.15, 0.2, 'bandpass', 1900);
    },
    tick(at, n) { const { o } = tone('square', n ? 2100 : 1500, at, 0.045, n ? 0.13 : 0.09, out, 0.001); o.frequency.exponentialRampToValueAtTime(n ? 1500 : 1100, at + 0.04); },
    clap(at) { for (const d of [0, 0.012, 0.026]) hiss(at + d, 0.07, 0.24, 'bandpass', 1300, 1.2); },
    bass(at, n, len) { const f = MIDI(key + n); tone('triangle', f, at, len, 0.3); tone('square', f, at, len, 0.085); },
    guitar(at, n, len) { const f = MIDI(key + 12 + n), l = Math.max(len, 0.09); for (const [k, v] of [[1, 0.3], [1.4983, 0.24], [2, 0.16]]) tone('sawtooth', f * k, at, l, v, gut); },
    keys(at, n, len) { const f = MIDI(key + 36 + n); tone('square', f, at, len, 0.1); tone('square', f * 1.006, at, len, 0.06); },
    voice(at, n, len) { sing(at, n, len, [[760, 6, 1.15], [1180, 9, 0.85], [2600, 10, 0.3]]); },   // '아' 소리가 나도록 두 군데만 울린다
  };
  /* 입 모양. [울리는 데, 좁기, 크기]마다 거르는 것을 하나씩 단다 */
  function mouth(l) { const mix = ctx.createGain(); for (const [fr, q, v] of l) { const b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = fr; b.Q.value = q; g.gain.value = v; mix.connect(b); b.connect(g); g.connect(out); } return mix; }
  function sing(at, n, len, l) {
    const f = MIDI(key + 24 + n), long = Math.max(0.12, len), { o } = tone('sawtooth', f, at, long, 0.9, mouth(l), 0.03), wob = ctx.createOscillator(), depth = ctx.createGain(); wob.frequency.value = 5.6; depth.gain.setValueAtTime(0, at); depth.gain.linearRampToValueAtTime(f * 0.016, at + Math.min(0.35, long)); wob.connect(depth); depth.connect(o.frequency); wob.start(at); wob.stop(at + long + 0.02);
  }
  /* ---- 다른 종류의 소리 ----
     줄마다 {종류: 소리}이고, 여기 없는 종류는 VOICES의 기본 소리로 난다. 크기는 작은 스피커에서 기본과 3dB 안쪽이 되게 재서 맞춘 값이다. 킥은 어느 종류에서나 스네어만큼 들린다 */
  const osc = (type, f, at, end, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); o.connect(to); o.start(at); o.stop(end); return o; };
  const cut1 = (type, f, q, to = out) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  /* 음 하나의 크기. a 동안 커지고, fade가 있으면 rest만큼 남을 때까지 사그라지다가, 음이 끝나면 딸깍거리지 않게 바로 닫는다 */
  const level = (at, len, vol, { a = 0.004, fade = 0, rest = 0, off = 0.018, to = out } = {}) => { const g = ctx.createGain(), up = Math.min(a, len * 0.4); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + up); if (fade) g.gain.setTargetAtTime(vol * rest, at + up, fade); g.gain.setTargetAtTime(0, at + len, off); g.connect(to); return g; };
  const LET = 0.12, bend = (p, at, from, to, len) => { p.setValueAtTime(from, at); p.exponentialRampToValueAtTime(to, at + len); };
  const shape = f => Float32Array.from({ length: 1025 }, (_, i) => f(i / 512 - 1)), CLIP = shape(x => Math.max(-1, Math.min(1, x * 9)) * 0.8 + x * 0.2), FOLD = shape(x => Math.tanh(Math.abs(x) * 6) * 2), WARM = shape(x => Math.tanh(x * 6));
  const dirt = (curve, to) => { const w = ctx.createWaveShaper(); w.curve = curve; w.connect(to); return w; };
  const boom = (at, type, from, to, len, vol, fall = len * 0.5) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + len); g.connect(out); bend(osc(type, from, at, at + len + 0.02, g).frequency, at, from, to, fall); };
  /* 쇠붙이처럼 서로 맞지 않는 음이 함께 울린다 */
  const clang = (at, type, l, len, vol, to = out) => { const g = ctx.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len); g.connect(to); for (const f of l) osc(type, f, at, at + len + 0.02, g); };
  const even = (f, by, to = 220) => (to / f) ** by;                     // 귀에는 낮은 음이 작게 들린다. 높은 음을 그만큼 줄여 고르게 한다
  const MORE = {
    kick: {
      live(at) { boom(at, 'sine', 112, 56, 0.22, 0.8); boom(at, 'triangle', 330, 140, 0.16, 1.1); hiss(at, 0.07, 0.9, 'bandpass', 1300, 0.5); },
      808(at) { const g = level(at, 0.5, 1, { a: 0.002, fade: 0.14, to: dirt(WARM, level(at, 0.52, 0.46)) }); bend(osc('sine', 210, at, at + 0.62, g).frequency, at, 210, 52, 0.07); },
      metal(at) { boom(at, 'sine', 180, 58, 0.12, 0.9); boom(at, 'triangle', 1100, 180, 0.045, 0.7); hiss(at, 0.02, 1.1, 'bandpass', 4200, 0.9); },
      can(at) { boom(at, 'triangle', 330, 190, 0.14, 1); clang(at, 'square', [417, 688], 0.08, 0.2); },
    },
    snare: {
      live(at) { hiss(at, 0.2, 0.6, 'bandpass', 3400, 0.4); boom(at, 'triangle', 250, 185, 0.13, 0.45); boom(at, 'sine', 430, 335, 0.07, 0.25); },
      808(at) { hiss(at, 0.1, 0.42, 'highpass', 3800); boom(at, 'sine', 500, 470, 0.07, 0.42); boom(at, 'sine', 250, 236, 0.12, 0.42); },
      metal(at) { hiss(at, 0.13, 0.9, 'bandpass', 2300, 0.7); hiss(at, 0.24, 0.25, 'highpass', 5000); boom(at, 'triangle', 380, 250, 0.06, 0.6); },
      can(at) { clang(at, 'square', [563, 921, 1487], 0.16, 0.135); hiss(at, 0.05, 0.4, 'bandpass', 2600, 1.2); },
    },
    hat: {
      live(at) { hiss(at, 0.07, 0.22, 'bandpass', 9500, 0.9); }, 808(at) { clang(at, 'square', [5230, 7411], 0.05, 0.06, cut1('highpass', 6500, 0.7)); },
      metal(at) { hiss(at, 0.11, 0.12, 'highpass', 6000); }, can(at) { clang(at, 'triangle', [3180, 4870], 0.05, 0.085); },
    },
    crash: {
      live(at) { hiss(at, 1.7, 0.3, 'bandpass', 6200, 0.5); hiss(at, 0.5, 0.2, 'bandpass', 2600, 0.6); }, 808(at) { clang(at, 'square', [2160, 3310, 4770], 0.9, 0.08, cut1('highpass', 3400, 0.7)); hiss(at, 0.7, 0.18, 'highpass', 6000); },
      metal(at) { hiss(at, 0.8, 0.58, 'bandpass', 3300, 0.9); hiss(at, 1.2, 0.23, 'highpass', 6500); }, can(at) { clang(at, 'triangle', [811, 1307, 2179, 3391], 1.1, 0.105); hiss(at, 0.1, 0.35, 'bandpass', 3000, 1); },
    },
    bass: {
      slap(at, n, len) { const f = MIDI(key + n), g = level(at, len, 0.2, { a: 0.002, fade: 0.1, rest: 0.2 }), b = cut1('lowpass', 3000, 2, g); bend(b.frequency, at, 3800, 420, 0.13); osc('sawtooth', f, at, at + len + LET, b); osc('triangle', f, at, at + len + LET, level(at, len, 0.26, { a: 0.002, fade: 0.25, rest: 0.4 })); hiss(at, 0.014, 0.16, 'bandpass', 2600, 1); },
      fuzz(at, n, len) { const f = MIDI(key + n), w = dirt(CLIP, cut1('lowpass', 1500, 1.5, level(at, len, 0.075))); osc('sawtooth', f, at, at + len + LET, w); osc('triangle', f, at, at + len + LET, level(at, len, 0.22)); },
      synth(at, n, len) { const f = MIDI(key + n), g = level(at, len, 0.052, { a: 0.006 }), b = cut1('lowpass', 1800, 11, g); bend(b.frequency, at, 1900, 260, Math.min(0.24, len)); osc('sawtooth', f, at, at + len + LET, b); osc('square', f / 2, at, at + len + LET, b); osc('triangle', f, at, at + len + LET, level(at, len, 0.18)); },
    },
    guitar: {
      clean(at, n, len) { const f = MIDI(key + 12 + n), l = Math.max(len, 0.09), g = level(at, l, 0.275 * even(f, 0.27), { a: 0.006, fade: 0.3, rest: 0.35 }), b = cut1('lowpass', 2600, 0.8, g); bend(b.frequency, at, 4200, 1100, 0.3); osc('triangle', f, at, at + l + LET, b); osc('triangle', f * 1.4983, at, at + l + LET, b); osc('sawtooth', f * 2.004, at, at + l + LET, b); },
      fuzz(at, n, len) { const f = MIDI(key + 12 + n), l = Math.max(len, 0.09), g = level(at, l, 0.43 * even(f, -0.4), { off: 0.008 }), w = dirt(FOLD, cut1('highpass', 380, 0.7, g)); osc('sawtooth', f, at, at + l + LET, w); osc('square', f * 1.004, at, at + l + LET, w); },
      wah(at, n, len) { const f = MIDI(key + 12 + n), l = Math.max(len, 0.09), g = level(at, l, 0.72), b = cut1('bandpass', 500, 4, g); b.frequency.setValueAtTime(420, at); b.frequency.exponentialRampToValueAtTime(2300, at + Math.min(0.11, l * 0.6)); b.frequency.exponentialRampToValueAtTime(600, at + Math.max(0.3, l)); osc('sawtooth', f, at, at + l + LET, b); osc('sawtooth', f * 1.4983, at, at + l + LET, b); },
    },
    keys: {
      piano(at, n, len) { const f = MIDI(key + 36 + n), g = level(at, len, 0.15, { a: 0.002, fade: 0.16, rest: 0.15, off: 0.03 }); osc('triangle', f, at, at + len + LET, g); osc('triangle', f * 1.003, at, at + len + LET, g); osc('sine', f * 2.003, at, at + len + LET, level(at, len, 0.08, { a: 0.002, fade: 0.05 })); hiss(at, 0.012, 0.12, 'bandpass', 1800, 1); },
      organ(at, n, len) { const f = MIDI(key + 36 + n), g = level(at, len, 0.075, { a: 0.008 }), sway = ctx.createGain(); sway.gain.value = 11; osc('sine', 6.6, at, at + len + LET, sway); for (const k of [0.5, 1, 1.5, 2]) sway.connect(osc('sine', f * k, at, at + len + LET, g).detune); },
      ep(at, n, len) { const f = MIDI(key + 36 + n), g = level(at, len, 0.18, { a: 0.003, fade: 0.35, rest: 0.4, off: 0.03 }), o = osc('sine', f, at, at + len + LET, g), m = level(at, len, f * 1.6, { a: 0.001, fade: 0.09, rest: 0.12, to: o.frequency }); osc('sine', f, at, at + len + LET, m); osc('sine', f * 7, at, at + len + LET, level(at, len, 0.035, { a: 0.001, fade: 0.03 })); },
      strings(at, n, len) { const f = MIDI(key + 36 + n), g = level(at, len, 0.11, { a: 0.07, off: 0.035 }), b = cut1('lowpass', 2800, 0.5, g); for (const k of [0.994, 1, 1.0065]) osc('sawtooth', f * k, at, at + len + 0.24, b); },
    },
    voice: {
      oo(at, n, len) { const f = MIDI(key + 24 + n), v = even(f, 0.8, 330); sing(at, n, len, [[Math.max(330, f), 3, 0.78 * v], [Math.max(820, f * 2), 6, 0.5 * v], [2300, 10, 0.08]]); },
      robot(at, n, len) { const f = MIDI(key + 24 + n), l = Math.max(0.12, len), g = level(at, l, 0.85 * even(f, 0.4, 330), { a: 0.006, to: mouth([[Math.max(520, f), 3, 1], [1720, 5, 0.9], [3100, 8, 0.6]]) }), chop = ctx.createGain(), deep = ctx.createGain(); chop.gain.value = 0.55; deep.gain.value = 0.45; chop.connect(g); deep.connect(chop.gain); osc('square', 32, at, at + l + LET, deep); osc('sawtooth', f, at, at + l + LET, chop); },
      growl(at, n, len) { const f = MIDI(key + 24 + n), l = Math.max(0.12, len), g = level(at, l, 0.4 * even(f, 0.2, 330), { a: 0.02, to: mouth([[610, 2, 1], [1150, 3, 0.8], [2500, 4, 0.5]]) }), w = dirt(CLIP, g), s = ctx.createBufferSource(), air = ctx.createGain(); osc('sawtooth', f, at, at + l + LET, w); osc('sawtooth', f / 2, at, at + l + LET, w); s.buffer = noise; s.loop = true; air.gain.value = 0.5; s.connect(air); air.connect(w); s.start(at); s.stop(at + l + LET); },
    },
  };
  const voice = (track, kind) => MORE[track]?.[kind] || VOICES[track];
  function play(i, at) {
    if (scene) { key = scene.key; for (const t of LINES) { const x = scene[t] && noteAt(scene[t], i); if (x) VOICES[t](at, x.n, x.len * stepMs(scene) / 1000 * 0.97); } return; }
    const ms = stepMs(song), late = song.swing && i % 4 === 2 ? ms * 0.00066 : 0; key = song.key;
    for (const [t] of TRACKS) { if (!crew[PART[t]]) continue; const x = noteAt(song[t], i); if (x) through(PART[t], () => voice(t, kinds[PART[t]])(at + late, x.n, x.len * ms / 1000 * 0.97)); }
    if (crew.clap && i % 8 === 4) VOICES.clap(at + 0.01); if (crew.tick && i % 4 === 0) VOICES.tick(at, i % 16 === 0);   // 혼자 연습할 때는 메트로놈을 켠다
  }
  function loop() {
    if (!on || alone || !ctx || ctx.state !== 'running') return;
    const now = clockNow() - (scene?.from || 0), ms = stepMs(scene || song); if (scene && !next && now < 500) { play(0, ctx.currentTime + 0.004); next = 1; }   // 여는 한 방은 조금 늦더라도 꼭 친다
    let i = Math.max(next, Math.ceil((now + 8) / ms)); if (i - now / ms > 64) i = Math.ceil(now / ms);
    for (; i * ms < now + 150 && !(scene && i >= scene.steps); i++) play(i, ctx.currentTime + (i * ms - now) / 1000); next = i;
  }
  /* 하던 곡을 멈추고 이 음악을 튼다. from은 첫 칸의 시각이고, 비우면 하던 곡으로 돌아간다 */
  function cut(s = null) { if (!s && !scene) return; scene = s; next = 0; if (ctx) { fresh(); loop(); } }
  /* 브라우저는 누른 다음에만 소리를 허락한다. 단추를 누른 그 자리에서 부른다 */
  function start() { try { open(); } catch { return false; } on = true; ctx.resume?.(); clearInterval(timer); timer = setInterval(loop, 40); return true; }
  function stop() { on = false; held = null; clearInterval(timer); timer = 0; ctx?.suspend?.(); }
  return { start, stop, cut, get on() { return on; }, get ctx() { return ctx; }, setSong(s) { if (s === song) return; song = s; if (!scene) next = 0; }, setCrew(c) { for (const k of PARTS) if (crew[k] && !c[k] && doors[k]) { doors[k].forEach(shut); delete doors[k]; } crew = c; }, render(from, count, at = 0) { open(); for (let k = 0; k < count; k++) play(from + k, at + k * stepMs(song) / 1000); },
    /* 리듬 게임은 박을 스스로 세서 친다. 브라우저가 아직 소리를 막고 있으면 마지막에 친 음만 들고 있다가 풀릴 때 낸다. 쌓아 두면 한꺼번에 울린다 */
    manual(v) { alone = v; }, tap(track, n, at = 0, len = 0.2, kind = '') { if (!on || !ctx) return; const sound = () => { key = song.key; voice(track, kind)?.(Math.max(ctx.currentTime, at), n || 0, len); }; if (ctx.state === 'running') sound(); else held = sound; },
    /* 저절로 나오는 파트를 어떤 소리로 낼지. {파트: 종류}이고 없는 파트는 기본이다. 다 같이 하는 음악(cut)은 늘 기본 소리다 */
    setKinds(k) { kinds = k || {}; },
    /* 고른 소리를 잠깐 들려준다. 또 고르면 앞의 것은 끊는다 */
    taste(part, kind) { if (!on || !ctx) return; const sound = () => { doors.taste?.forEach(shut); delete doors.taste; key = song.key; through('taste', () => { for (const [t, n, at, len] of tasteOf(part)) voice(t, kind)(ctx.currentTime + 0.02 + at, n, len); }); }; if (ctx.state === 'running') sound(); else held = sound; },
    /* 악보를 그리다 누른 한 음을 바로 들려준다 */
    peek(track, n) { if (!on || !ctx) return; key = song.key; VOICES[track]?.(ctx.currentTime + 0.01, n || 0, 0.22); } };
}
