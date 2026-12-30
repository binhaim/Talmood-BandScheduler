// 놀이터의 도트 그림. 화면 없이도 돌아가서 시험할 수 있다.
// 몸은 24×32칸이고 부위마다 따로 그린 다음, 자세에 맞춰 부위를 움직여 붙이고 마지막에 바깥 선을 두른다.
// 그래서 칸마다 직접 찍은 그림도 그 부위를 따라 함께 움직인다.

export const COLS = 24, ROWS = 32;
export const FRAME = { w: 52, h: 50, ox: 14, oy: 14 };   // 악기와 뻗은 팔까지 들어가는 한 장의 크기. ox, oy는 몸의 왼쪽 위
const INK = '#17141c';

/* ---------------- 색 ---------------- */
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const light = h => { const [r, g, b] = rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
/* 검은 옷은 더 어둡게 할 수 없다. 주름과 솔기가 보이게 거꾸로 밝힌다 */
const shade = h => (light(h) < 0.22 ? mix(h, '#ffffff', 0.17) : mix(h, '#1b1030', 0.27));
const glow = h => mix(h, '#ffffff', light(h) < 0.22 ? 0.32 : 0.42);
const num = h => parseInt(h.slice(1), 16);

/* ---------------- 고를 수 있는 것 ---------------- */
export const PARTS = {
  hair: [['pomp', '리젠트'], ['mohawk', '모히칸'], ['long', '장발'], ['curly', '곱슬 장발'], ['spiky', '뾰족'], ['wolf', '울프컷'], ['emo', '한쪽 덮기'], ['bowl', '바가지'], ['bob', '단발'], ['bangs', '긴 생머리'], ['twin', '양갈래'], ['pony', '높이 묶기'], ['buzz', '삭발'], ['none', '민머리']],
  eyes: [['round', '또렷한'], ['cool', '시크한'], ['fierce', '매서운'], ['happy', '웃는'], ['wink', '찡긋'], ['dot', '점']],
  mouth: [['smile', '미소'], ['flat', '무심'], ['smirk', '씩'], ['fang', '송곳니'], ['tongue', '메롱'], ['shout', '함성']],
  face: [['none', '없음'], ['shades', '선글라스'], ['glasses', '뿔테'], ['smoky', '스모키'], ['star', '별 분장'], ['bolt', '번개 분장'], ['patch', '안대'], ['beard', '수염'], ['tape', '반창고']],
  hat: [['none', '없음'], ['bandana', '반다나'], ['tophat', '실크햇'], ['beanie', '비니'], ['cap', '거꾸로 캡'], ['phones', '헤드폰'], ['horns', '악마 뿔'], ['cat', '고양이 귀'], ['crown', '왕관']],
  neck: [['none', '없음'], ['choker', '가시 초커'], ['chain', '체인'], ['scarf', '스카프']],
  top: [['leather', '가죽 재킷'], ['tee', '밴드 티'], ['tank', '민소매'], ['flannel', '체크 셔츠'], ['vest', '징 조끼'], ['stripe', '줄무늬'], ['hood', '후드'], ['suit', '수트']],
  legs: [['skinny', '스키니'], ['ripped', '찢어진 청바지'], ['tartan', '체크 바지'], ['flare', '나팔바지'], ['shorts', '반바지'], ['skirt', '치마']],
  shoes: [['boots', '워커'], ['sneaker', '운동화'], ['platform', '통굽']],
  inst: [['none', '맨손'], ['guitar', '기타'], ['bass', '베이스'], ['drum', '드럼'], ['mic', '보컬'], ['keys', '키보드'], ['my', '직접 그린 것']],
};
/* 악기마다 고를 수 있는 모양. 첫 번째가 기본이다 */
export const SHAPES = {
  none: [['x', '']], guitar: [['s', '스트랫'], ['v', '플라잉 V'], ['lp', '레스폴']], bass: [['j', '재즈'], ['hof', '바이올린']],
  drum: [['kit', '드럼 세트']], mic: [['hand', '손 마이크'], ['stand', '스탠드']], keys: [['synth', '신시사이저'], ['keytar', '키타']], my: [['', '']],
};
export const ART_ID = /^[a-z0-9_]{3,24}$/;
export const COLORS = {
  skin: ['#ffe0c4', '#f6c9a2', '#e3a877', '#b9764a', '#7c4a2d', '#f3efe9', '#9fd08a', '#8fb7e8'],
  hair: ['#1d1a22', '#4a2f22', '#8a5a34', '#e8c35a', '#f3ead2', '#c93a2b', '#f0702c', '#ff5fa2', '#8e4fd6', '#2f7de0', '#2fb873', '#b9bcc6'],
  wear: ['#1d1b22', '#4b4a55', '#8d8f99', '#f4f2ee', '#c8322b', '#e9762b', '#f2c230', '#3c8f4e', '#2f9aa8', '#3b5fa8', '#7a4cc0', '#e85d9a', '#7a4a2a'],
  inst: ['#c8322b', '#1d1b22', '#f4f2ee', '#e08a2c', '#f2c230', '#2f9a5c', '#4fb8c4', '#3b62c4', '#7a4cc0', '#ff6fa8', '#8a5228'],
};
/* 두 번째 색이 무엇을 칠하는지 */
export const ACCENT = { leather: '안에 입은 티', tee: '그림', tank: '그림', flannel: '줄', vest: '안에 입은 티', stripe: '줄', hood: '끈', suit: '넥타이' };

const BASE = {
  skin: '#f6c9a2', hair: 'pomp', hairC: '#1d1a22', eyes: 'round', mouth: 'smile', face: 'none', faceC: '#c8322b', hat: 'none', hatC: '#c8322b', neck: 'none',
  top: 'leather', topC: '#1d1b22', topD: '#f4f2ee', legs: 'skinny', legsC: '#3b5fa8', shoes: 'boots', shoesC: '#1d1b22', inst: 'none', shape: 'x', instC: '#c8322b', dots: {},
};
export const TEMPLATES = [
  ['로큰롤', { hair: 'pomp', hairC: '#1d1a22', face: 'shades', mouth: 'smirk', top: 'leather', topC: '#1d1b22', topD: '#f4f2ee', legs: 'skinny', legsC: '#3b5fa8', shoes: 'boots', shoesC: '#1d1b22', inst: 'guitar', shape: 'lp', instC: '#c8322b' }],
  ['펑크', { hair: 'mohawk', hairC: '#ff5fa2', eyes: 'fierce', mouth: 'fang', neck: 'choker', top: 'vest', topC: '#1d1b22', topD: '#f4f2ee', legs: 'tartan', legsC: '#c8322b', shoes: 'boots', shoesC: '#1d1b22', inst: 'bass', shape: 'j', instC: '#f4f2ee' }],
  ['메탈', { hair: 'long', hairC: '#1d1a22', skin: '#ffe0c4', eyes: 'cool', mouth: 'flat', top: 'tee', topC: '#1d1b22', topD: '#f4f2ee', legs: 'ripped', legsC: '#4b4a55', shoes: 'boots', shoesC: '#1d1b22', inst: 'guitar', shape: 'v', instC: '#1d1b22' }],
  ['글램', { hair: 'curly', hairC: '#e8c35a', face: 'star', faceC: '#7a4cc0', mouth: 'shout', neck: 'scarf', top: 'tank', topC: '#e85d9a', topD: '#f2c230', legs: 'flare', legsC: '#7a4cc0', shoes: 'platform', shoesC: '#f2c230', inst: 'mic', shape: 'stand', instC: '#f2c230' }],
  ['하드록', { hair: 'curly', hairC: '#1d1a22', skin: '#e3a877', hat: 'tophat', hatC: '#1d1b22', face: 'shades', mouth: 'flat', neck: 'chain', top: 'tank', topC: '#f4f2ee', topD: '#c8322b', legs: 'skinny', legsC: '#1d1b22', shoes: 'boots', shoesC: '#7a4a2a', inst: 'guitar', shape: 'lp', instC: '#e08a2c' }],
  ['그런지', { hair: 'wolf', hairC: '#e8c35a', eyes: 'cool', mouth: 'flat', face: 'beard', top: 'flannel', topC: '#c8322b', topD: '#1d1b22', legs: 'ripped', legsC: '#3b5fa8', shoes: 'sneaker', shoesC: '#1d1b22', inst: 'guitar', shape: 's', instC: '#4fb8c4' }],
  ['브릿팝', { hair: 'bowl', hairC: '#4a2f22', eyes: 'round', mouth: 'smile', top: 'suit', topC: '#4b4a55', topD: '#c8322b', legs: 'skinny', legsC: '#4b4a55', shoes: 'boots', shoesC: '#1d1b22', inst: 'bass', shape: 'hof', instC: '#e08a2c' }],
  ['고스', { hair: 'bangs', hairC: '#1d1a22', skin: '#f3efe9', face: 'smoky', eyes: 'cool', mouth: 'flat', neck: 'choker', top: 'tee', topC: '#1d1b22', topD: '#7a4cc0', legs: 'skirt', legsC: '#1d1b22', shoes: 'platform', shoesC: '#1d1b22', inst: 'keys', shape: 'keytar', instC: '#7a4cc0' }],
  ['라이엇걸', { hair: 'bob', hairC: '#c93a2b', eyes: 'fierce', mouth: 'shout', face: 'tape', top: 'leather', topC: '#1d1b22', topD: '#c8322b', legs: 'skirt', legsC: '#c8322b', shoes: 'boots', shoesC: '#1d1b22', inst: 'drum', shape: 'kit', instC: '#c8322b' }],
  ['이모', { hair: 'emo', hairC: '#1d1a22', skin: '#ffe0c4', face: 'smoky', mouth: 'flat', top: 'stripe', topC: '#1d1b22', topD: '#f4f2ee', legs: 'skinny', legsC: '#1d1b22', shoes: 'sneaker', shoesC: '#c8322b', inst: 'mic', shape: 'hand', instC: '#1d1b22' }],
  ['일렉트로', { hair: 'spiky', hairC: '#2f7de0', eyes: 'happy', hat: 'phones', hatC: '#c8322b', mouth: 'smile', top: 'hood', topC: '#f2c230', topD: '#1d1b22', legs: 'shorts', legsC: '#1d1b22', shoes: 'sneaker', shoesC: '#f4f2ee', inst: 'keys', shape: 'synth', instC: '#1d1b22' }],
  ['악동', { hair: 'twin', hairC: '#2fb873', eyes: 'wink', mouth: 'tongue', hat: 'horns', hatC: '#c8322b', neck: 'choker', top: 'stripe', topC: '#c8322b', topD: '#1d1b22', legs: 'tartan', legsC: '#4b4a55', shoes: 'platform', shoesC: '#1d1b22', inst: 'bass', shape: 'j', instC: '#2f9a5c' }],
].map(([name, look]) => ({ name, look: { ...BASE, ...look, dots: {} } }));

/* ---------------- 저장하는 글 ----------------
   데이터베이스에는 한 줄로 적는다: 1;skin=f6c9a2;hair=pomp.1d1a22;…;pal=c8322b-ffffff;dots=0a0…
   dots는 직접 찍은 칸만 세 글자씩: 칸 번호 두 글자(36진수), 색 번호 한 글자. '-'는 지운 칸이다.
   모르는 값은 기본값으로 읽는다. 남이 무엇을 적어 두었든 화면이 깨지지 않는다 */
const COLOR = /^#[0-9a-f]{6}$/, FIELDS = [['skin', null, 'skin'], ['hair', 'hair', 'hairC'], ['eyes', 'eyes'], ['mouth', 'mouth'], ['face', 'face', 'faceC'], ['hat', 'hat', 'hatC'], ['neck', 'neck'], ['top', 'top', 'topC', 'topD'], ['legs', 'legs', 'legsC'], ['shoes', 'shoes', 'shoesC'], ['inst', 'inst', 'instC']];
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const MAX_COLORS = DIGITS.length, MAX_TEXT = 4000;
export function normalizeLook(raw = {}) {
  const out = { ...BASE, dots: {} };
  for (const [, part, ...colors] of FIELDS) {
    if (part && PARTS[part].some(([k]) => k === raw?.[part])) out[part] = raw[part];
    for (const c of colors) { const v = String(raw?.[c] || '').toLowerCase(); if (COLOR.test(v)) out[c] = v; }
  }
  if (out.inst === 'my') { if (ART_ID.test(raw?.shape || '')) out.shape = raw.shape; else out.inst = 'none'; }
  if (out.inst !== 'my') out.shape = SHAPES[out.inst].some(([k]) => k === raw?.shape) ? raw.shape : SHAPES[out.inst][0][0];
  const used = new Set();
  for (const [k, v] of Object.entries(raw?.dots || {})) {
    const at = Number(k), c = v === '-' ? '-' : String(v || '').toLowerCase();
    if (!Number.isInteger(at) || at < 0 || at >= COLS * ROWS || c !== '-' && !COLOR.test(c)) continue;
    if (c !== '-' && !used.has(c)) { if (used.size >= MAX_COLORS) continue; used.add(c); }
    out.dots[at] = c;
  }
  return out;
}
export function formatLook(raw) {
  const l = normalizeLook(raw), cut = c => l[c].slice(1);
  const out = ['1', ...FIELDS.map(([name, part, ...colors]) => `${name}=${[part && (part === 'inst' ? `${l.inst}-${l.shape}` : l[part]), ...colors.map(cut)].filter(Boolean).join('.')}`)];
  const cells = Object.keys(l.dots).map(Number).sort((a, b) => a - b);
  if (cells.length) {
    const pal = [...new Set(cells.map(i => l.dots[i]).filter(c => c !== '-'))];
    if (pal.length) out.push(`pal=${pal.map(c => c.slice(1)).join('-')}`);
    out.push(`dots=${cells.map(i => i.toString(36).padStart(2, '0') + (l.dots[i] === '-' ? '-' : DIGITS[pal.indexOf(l.dots[i])])).join('')}`);
  }
  return out.join(';');
}
export function parseLook(text) {
  if (typeof text !== 'string' || !text || text.length > MAX_TEXT) return null;
  const got = Object.fromEntries(text.split(';').slice(1).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; })), raw = { dots: {} };
  if (!got.skin) return null;
  for (const [name, part, ...colors] of FIELDS) {
    const l = String(got[name] || '').split('.');
    if (part === 'inst') [raw.inst, raw.shape] = l.shift().split('-'); else if (part) raw[part] = l.shift();
    colors.forEach((c, i) => { raw[c] = '#' + (l[i] || ''); });
  }
  const pal = (got.pal || '').split('-').filter(Boolean).map(c => '#' + c);
  for (const [, at, c] of (got.dots || '').matchAll(/([0-9a-z]{2})([0-9a-z-])/g)) raw.dots[parseInt(at, 36)] = c === '-' ? '-' : pal[DIGITS.indexOf(c)];
  return normalizeLook(raw);
}

/* ---------------- 그림 ----------------
   [줄, 칸, 글자들]. 글자 하나가 한 칸의 색이고 점은 비운 칸, x는 아래 것을 지우는 칸이다 */
const HEAD = [[6, 8, 'ssssssss'], [7, 6, 'ssssssssssss'], [8, 5, 'ssssssssssssss'], [9, 4, 'ssssssssssssssss'], [10, 4, 'ssssssssssssssss'], [11, 4, 'ssssssssssssssss'], [12, 3, 'Sssssssssssssssss' + 'S'], [13, 3, 'Sssssssssssssssss' + 'S'], [14, 4, 'ssssssssssssssss'], [15, 4, 'ssssssssssssssss'], [16, 5, 'ssssssssssssss'], [17, 6, 'SssssssssssS'], [18, 9, 'SSSSSS']];
const EYES = {
  round: [[12, 7, 'wk......wk'], [13, 7, 'kk......kk'], [14, 7, 'kk......kk']],
  cool: [[12, 6, 'kkkk....kkkk'], [13, 7, 'wk......wk'], [14, 7, 'kk......kk']],
  fierce: [[11, 6, 'k..........k'], [12, 6, 'kkk......kkk'], [13, 7, 'kw......wk'], [14, 7, 'kk......kk']],
  happy: [[12, 7, 'kk......kk'], [13, 6, 'k..k....k..k']],
  wink: [[12, 7, 'wk........'], [13, 7, 'kk.....kkk'], [14, 7, 'kk........']],
  dot: [[13, 8, 'k......k'], [14, 8, 'k......k']],
  shut: [[13, 6, 'kkk......kkk']],
  wide: [[11, 7, 'ww......ww'], [12, 6, 'wkkw....wkkw'], [13, 6, 'wkkw....wkkw'], [14, 7, 'ww......ww']],
};
const MOUTH = {
  smile: [[15, 10, 'm..m'], [16, 11, 'mm']], flat: [[16, 10, 'mmmm']], smirk: [[16, 10, 'mmm'], [15, 13, 'm']], fang: [[15, 9, 'mmmmmm'], [16, 10, 'w']],
  tongue: [[15, 10, 'mmmm'], [16, 11, 'rr'], [17, 11, 'rr']], shout: [[15, 10, 'mmmm'], [16, 10, 'mrrm']],
  sing: [[15, 10, 'mmmm'], [16, 10, 'mrrm'], [17, 10, 'mmmm']], hum: [[16, 11, 'mm']],
};
const HAIR = {
  pomp: { f: [[1, 10, 'hhhhhhh'], [2, 7, 'hhhhiiihhhhh'], [3, 5, 'hhhhiiihhhhhhhh'], [4, 4, 'hhhhiihhhhhhhhhhh'], [5, 4, 'hhhhhhhhhhhhhhhHh'], [6, 4, 'hhhhhhhhhhhhhhHHh'], [7, 4, 'hhHhhhhhhhhhhHHhh'], [8, 4, 'hhHHHHHHHHHHHHhh'], [9, 4, 'hh............hh'], [10, 4, 'hh............hh'], [11, 4, 'h..............h'], [12, 4, 'h..............h'], [13, 4, 'h..............h']] },
  mohawk: { f: [[0, 9, 'h..h..h'], [1, 7, 'h.hh.hh.hh.h'], [2, 7, 'hhhihhihhihh'], [3, 7, 'hhhihhihhihh'], [4, 8, 'hhhhhhhhhh'], [5, 8, 'hhHhhHhhHh'], [6, 9, 'hhhhhhhh'], [7, 9, 'HhhHhhH'], [8, 10, 'hhhh'], [9, 11, 'hh'], [7, 6, 'SSS'], [7, 16, 'SS'], [8, 5, 'SSSSS'], [8, 14, 'SSSSS'], [9, 4, 'SSSS'], [9, 16, 'SSSS'], [10, 4, 'SS'], [10, 18, 'SS']] },
  long: { b: [[8, 3, 'HHHHHHHHHHHHHHHHHH'], ...Array.from({ length: 15 }, (_, i) => [9 + i, 2, 'HHHHHHHHHHHHHHHHHHHH']), [24, 3, 'HHHHHH....HHHHHHHH'], [25, 3, 'HH.H........H.HH']],
    f: [[4, 8, 'hhhhhhhh'], [5, 6, 'hhhihhhhihhh'], [6, 5, 'hhhihhhhhhihhh'], [7, 4, 'hhhihhhhhhhhihhh'], [8, 3, 'hhhihhhhHHhhhhihhh'], [9, 3, 'hhhhhhh....hhhhhhh'], [10, 3, 'hhhhh........hhhhh'], [11, 3, 'hhhh..........hhhh'], [12, 2, 'hhhH............Hhhh'], ...Array.from({ length: 5 }, (_, i) => [13 + i, 2, 'hihH............Hhih']), [18, 2, 'hihh............hhih'], [19, 2, 'hhhhH..........Hhhhh'], [20, 2, 'hihhH..........Hhhih'], [21, 2, 'hihh............hhih'], [22, 2, 'hhhh............hhhh'], [23, 3, 'hhh............hhh'], [24, 3, 'h.h............h.h']] },
  curly: { b: [...Array.from({ length: 11 }, (_, i) => [8 + i, 1, 'HHHHHHHHHHHHHHHHHHHHHH']), [19, 2, 'HHHHHHHHHHHHHHHHHHHH'], [20, 2, 'HHHHHHHHHHHHHHHHHHHH'], [21, 3, 'HHHH..........HHHH']],
    f: [[2, 6, 'hhh.hhhh.hhh'], [3, 4, 'hhhhhhhhhhhhhhhh'], [4, 3, 'hhihhhhihhhhihhhhh'], [5, 2, 'hhhhhHhhhhHhhhhhHhhh'], [6, 2, 'hihhhhhihhhhhihhhhih'], [7, 1, 'hhhhHhhhhhHhhhhHhhhhhh'], [8, 1, 'hihhhhHhhihhhHhhhhihhh'], [9, 1, 'hhhhHhhh......hhhHhhhh'], [10, 1, 'hhihhhh........hhhhihh'], [11, 0, 'hhhhhHh..........hHhhhhh'], [12, 0, 'hihhhh............hhhhih'], [13, 0, 'hhhHhh............hhHhhh'], [14, 0, 'hhhhhh............hhhhhh'], [15, 0, 'hihhHh............hHhhih'], [16, 0, 'hhhhhh............hhhhhh'], [17, 1, 'hhHhhh..........hhhHhh'], [18, 1, 'hhhhih..........hihhhh'], [19, 1, 'hihhhh..........hhhhih'], [20, 2, 'hhHhh..........hhHhh'], [21, 3, 'hhh............hhh']] },
  spiky: { f: [[0, 8, 'h.....h'], [1, 5, 'h..hh...hh...h'], [2, 5, 'hh.hhh.hhhh.hhh'], [3, 3, 'h.hhhhhihhhhhhhh.h'], [4, 3, 'hhhhihhihhhhhihhhh'], [5, 3, 'hhhhihhhhhhihhhhhh'], [6, 2, 'hhhhhhhhhhhhhhhhhhhh'], [7, 3, 'hhhhhhhhhhhhhhhhhh'], [8, 2, 'hhhhhHhhhHhhhHhhhhhh'], [9, 3, 'hhhh.hh.hh.hh.hhhh'], [10, 3, 'hhh..h..h..h...hhh'], [11, 2, 'hhh..............hhh'], [12, 3, 'hh..............hh'], [13, 3, 'h................h']] },
  wolf: { b: [[14, 3, 'HHHHHHHHHHHHHHHHHH'], [15, 3, 'HHHHHHHHHHHHHHHHHH'], [16, 2, 'HHHHHHHHHHHHHHHHHHHH'], [17, 2, 'HHHHHHHHHHHHHHHHHHHH'], [18, 3, 'HHHHHHHHHHHHHHHHHH'], [19, 3, 'HH.HHHHHHHHHHHH.HH'], [20, 3, 'H..HH.H....H.HH..H']],
    f: [[3, 9, 'hhhhhh'], [4, 6, 'hhhhihhhhhhh'], [5, 5, 'hhihhhhhihhhhh'], [6, 4, 'hhihhhhihhhhhhhh'], [7, 3, 'hhhihhhhihhhhhihhh'], [8, 3, 'hhhhhhhHhhhhHhhhhh'], [9, 3, 'hhhhhHhh.hhHhhhhhh'], [10, 3, 'hhhh.hh...hh.hhhhh'], [11, 3, 'hhh..h.....h..hhhh'], [12, 2, 'hhhh.............hhh'], [13, 3, 'hhH............Hhh'], [14, 3, 'hhh............hhh'], [15, 2, 'hhhH............Hhhh'], [16, 2, 'hh.h............h.hh'], [17, 2, 'h..h............h..h'], [18, 3, 'h.................h'].slice(0, 2).concat('hh..............hh'), [19, 3, 'h................h']] },
  emo: { b: [[13, 3, 'HHHHHHHHHHHHHHHHHH'], [14, 3, 'HHHHHHHHHHHHHHHHHH'], [15, 3, 'HHHHHHHHHHHHHHHHHH'], [16, 3, 'HHHHHHHHHHHHHHHHHH'], [17, 3, 'HHHH..........HHHH'], [18, 3, 'H.H............H.H']],
    f: [[3, 8, 'hhhhhhhh'], [4, 6, 'hhhhhhiihhhh'], [5, 5, 'hhhhhhiihhhhhh'], [6, 4, 'hhhhhhiihhhhhhhh'], [7, 4, 'hhhhhiihhhhhhhhh'], [8, 3, 'hhhhhiihhhhhhhhhhh'], [9, 3, 'hhhhiihhhhhhhhHhhh'], [10, 3, 'hhhhhhhhhhhhH..Hhh'], [11, 3, 'hhhhhhhhhhH.....hh'], [12, 3, 'hhhhhhhhhH......hh'], [13, 3, 'hhhhhhhH........hh'], [14, 3, 'hhhhhhH.........hh'], [15, 3, 'hhhhhH..........hh'], [16, 3, 'hhhH............hh'], [17, 3, 'hh...............h'], [18, 3, 'h................h']] },
  bowl: { f: [[4, 8, 'hhhhhhhh'], [5, 6, 'hhhhhhhhhhhh'], [6, 5, 'hhhiiihhhhhhhh'], [7, 4, 'hhhiiihhhhhhhhhh'], [8, 3, 'hhhhhhhhhhhhhhhhhh'], [9, 3, 'hhhhhhhhhhhhhhhhhh'], [10, 3, 'hhhhhhhhhhhhhhhhhh'], [11, 3, 'hhhHhhHhhHhhHhhHhh'], [12, 3, 'hhh............hhh'], [13, 3, 'hhh............hhh'], [14, 3, 'hhH............Hhh'], [15, 4, 'h..............h']] },
  bob: { b: [...Array.from({ length: 9 }, (_, i) => [9 + i, 2, 'HHHHHHHHHHHHHHHHHHHH']), [18, 3, 'HHHHHHHHHHHHHHHHHH']],
    f: [[4, 8, 'hhhhhhhh'], [5, 6, 'hhhhhhhhhhhh'], [6, 5, 'hhhhiihhhhhhhh'], [7, 4, 'hhhhiiihhhhhhhhh'], [8, 3, 'hhhhhiihhhhhhhhhhh'], [9, 2, 'hhhhhhhhhhhhhhhhhhhh'], [10, 2, 'hhhhHhhHhhhHhhHhhhhh'], [11, 2, 'hhhh.hh.hh.hh.hhhhhh'], [12, 2, 'hhhh............hhhh'], ...Array.from({ length: 4 }, (_, i) => [13 + i, 2, 'hihH............Hhih']), [17, 2, 'hhhh............hhhh'], [18, 3, 'hhh............hhh']] },
  bangs: { b: [...Array.from({ length: 17 }, (_, i) => [8 + i, 2, 'HHHHHHHHHHHHHHHHHHHH'])],
    f: [[4, 8, 'hhhhhhhh'], [5, 6, 'hhhhhhhhhhhh'], [6, 5, 'hhhiiiihhhhhhh'], [7, 4, 'hhhiiiihhhhhhhhh'], [8, 3, 'hhhhhhhhhhhhhhhhhh'], [9, 3, 'hhhhhhhhhhhhhhhhhh'], [10, 2, 'hhhhHhhHhhHhhHhhhhhh'], [11, 2, 'hhhhhhhhhhhhhhhhhhhh'], ...Array.from({ length: 9 }, (_, i) => [12 + i, 2, 'hihH............Hhih']), ...Array.from({ length: 4 }, (_, i) => [21 + i, 2, 'hih..............hih']), [25, 2, 'hhh..............hhh']] },
  twin: { b: [[8, 0, 'hhh..................hhh'], [9, -2, 'hhhhh..................hhhhh'], [10, -3, 'hhihhh..................hhhihh'], [11, -3, 'hihhhh..................hhhhih'], [12, -3, 'hihhh....................hhhih'], [13, -3, 'hhhhh....................hhhhh'], [14, -3, 'hihhh....................hhhih'], [15, -3, 'hihhh....................hhhih'], [16, -3, 'hhhh......................hhhh'], [17, -3, 'hihh......................hhih'], [18, -3, 'hhh........................hhh'], [19, -3, 'hh..........................hh'], [20, -3, 'h............................h']],
    f: [[4, 8, 'hhhhhhhh'], [5, 6, 'hhhhhHhhhhhh'], [6, 5, 'hhiihhHhhhhhhh'], [7, 4, 'hhiihhhHhhhhhhhh'], [8, 3, 'hhhhhhhHhhhhhhhhhh'], [9, 3, 'rhhhhhhhhhhhhhhhhr'], [10, 4, 'hhhhH.hhhh.Hhhhh'], [11, 4, 'hhh....hh....hhh'], [12, 4, 'hh............hh'], [13, 4, 'h..............h']] },
  pony: { b: [[1, 14, 'hhhhh'], [2, 13, 'hhhihhhh'], [3, 13, 'hhihhhhhh'], [4, 15, 'hhhhihhhh'], [5, 17, 'hhhihhh'], [6, 18, 'hhhihhh'], [7, 19, 'hhhihh'], [8, 20, 'hhihh'], [9, 20, 'hhihh'], [10, 20, 'hhihh'], [11, 20, 'hhhhh'], [12, 20, 'hhih'], [13, 21, 'hih'], [14, 21, 'hh'], [15, 21, 'h']],
    f: [[3, 12, 'rrr'], [4, 8, 'hhhhhhhh'], [5, 6, 'hhhhihhhhhhh'], [6, 5, 'hhhhihhhhhhhhh'], [7, 4, 'hhhhihhhhhhhhhhh'], [8, 4, 'hhhhhhhhhhhhhhhh'], [9, 4, 'hhhhH.......Hhhh'], [10, 4, 'hhH...........hh'], [11, 4, 'hh............hh'], [12, 4, 'h..............h'], [13, 4, 'h..............h'], [14, 4, 'h..............h']] },
  buzz: { f: [[5, 8, 'HHHHHHHH'], [6, 6, 'HhHhHhHhHhHh'], [7, 5, 'HhHhHhHhHhHhHH'], [8, 4, 'HhHhHhHhHhHhHhHH'], [9, 4, 'Hh............HH'], [10, 4, 'H..............H']] },
  none: { f: [[7, 7, 'www'], [8, 6, 'ww']] },
};
const FACE = {
  shades: [[11, 5, 'kkkkkkkkkkkkkk'], [12, 5, 'kkwkkk..kkwkkk'], [13, 5, 'kkkkkk..kkkkkk'], [14, 6, 'kkkk....kkkk']],
  glasses: [[11, 5, 'kkkkk....kkkkk'], [12, 5, 'k...k....k...k'], [13, 5, 'k...kkkkkk...k'], [14, 5, 'k...k....k...k'], [15, 5, 'kkkkk....kkkkk']],
  smoky: [[11, 6, 'dddd....dddd'], [15, 6, 'dddd....dddd'], [16, 7, 'd........d']],
  star: [[10, 16, 'v'], [11, 15, 'vvv'], [12, 13, 'vvvvvvv'], [13, 14, 'vvkkvv'], [14, 14, 'vvkkvv'], [15, 14, 'vv.vv'], [16, 13, 'v....v']],
  bolt: [[8, 8, 'vv'], [9, 7, 'vv'], [10, 7, 'vvv'], [11, 8, 'vv'], [12, 9, 'v'], [13, 9, 'v'], [14, 9, 'v'], [15, 7, 'vvv'], [16, 7, 'vv'], [17, 7, 'v']],
  patch: [[9, 5, 'k'], [10, 6, 'kk'], [9, 18, 'k'], [10, 8, 'kkkkkkkkkk'], [11, 14, 'kkkk'], [12, 14, 'kkkk'], [13, 14, 'kkkk'], [14, 15, 'kk']],
  beard: [[14, 4, 'H..............H'], [15, 4, 'HH............HH'], [16, 5, 'HHH.HHHHHH.HHH'], [17, 6, 'HHHHHHHHHHHH'], [18, 8, 'HHHHHHHH']],
  tape: [[10, 5, 'w'], [15, 15, 'wGw'], [16, 14, 'wGw'], [9, 5, '.w'], [10, 6, 'w']],
};
const HAT = {
  bandana: [[6, 5, 'aaaaaaaaaaaaaa'], [7, 4, 'aaacaaacaaacaaaa'], [8, 4, 'acaaacaaacaaacaa'], [9, 4, 'AAAAAAAAAAAAAAAA'], [8, 20, 'aa'], [9, 20, 'aAa'], [10, 20, 'Aa.a'], [11, 21, 'a'], [12, 21, 'A']],
  tophat: [[-6, 7, 'aaaaaaaaaa'], [-5, 7, 'aAaaaaaaaa'], [-4, 7, 'aAaaaaaaaa'], [-3, 7, 'aAaaaaaaaa'], [-2, 7, 'aAaaaaaaaa'], [-1, 7, 'aAaaaaaaaa'], [0, 7, 'aAaaaaaaaa'], [1, 7, 'aAaaaaaaaa'], [2, 7, 'ccyccyccyc'], [3, 7, 'cccccccccc'], [4, 7, 'aaaaaaaaaa'], [5, 3, 'aaaaaaaaaaaaaaaaaa'], [6, 3, 'AAAAAAAAAAAAAAAAAA']],
  beanie: [[2, 10, 'aaaa'], [3, 7, 'aaaaaaaaaa'], [4, 6, 'aAaaAaaAaaAa'], [5, 5, 'aaAaaAaaAaaAaa'], [6, 4, 'aaaAaaAaaAaaAaaa'], [7, 4, 'AAAAAAAAAAAAAAAA'], [8, 3, 'aaaaaaaaaaaaaaaaaa'], [9, 3, 'aAaAaAaAaAaAaAaAaA']],
  cap: [[3, 8, 'aaaaaaaa'], [4, 6, 'aaaaaaaaaaaa'], [5, 5, 'aaaaaaaaaaaaaa'], [6, 4, 'aaaaaaaaaaaaaaaa'], [7, 4, 'aaaaaaccccaaaaaa'], [8, 4, 'aaaaac....caaaaa'], [9, 3, 'AAAAA......AAAAAAA']],
  phones: [[3, 8, 'aaaaaaaa'], [4, 6, 'aa........aa'], [5, 4, 'aa............aa'], [6, 3, 'aa..............aa'], [7, 3, 'a................a'], [8, 2, 'aa................aa'], [9, 2, 'aa................aa'], [10, 1, 'aaa................aaa'], [11, 1, 'aAa................aAa'], [12, 1, 'aAa................aAa'], [13, 1, 'aAa................aAa'], [14, 1, 'aaa................aaa']],
  horns: [[1, 4, 'a..............a'], [2, 4, 'aa............aa'], [3, 5, 'aa..........aa'], [4, 5, 'aaA........Aaa'], [5, 6, 'aAA......AAa']],
  cat: [[1, 5, 'a............a'], [2, 4, 'aaa..........aaa'], [3, 4, 'aqqa........aqqa'], [4, 4, 'aqqaa......aaqqa'], [5, 4, 'aaaaa......aaaaa']],
  crown: [[1, 6, 'y....yy....y'], [2, 6, 'yy..yyyy..yy'], [3, 6, 'yyyyyyyyyyyy'], [4, 6, 'yyryywwyyryy'], [5, 6, 'YYYYYYYYYYYY']],
};
const NECK = { choker: [[18, 8, 'kkkkkkkk'], [18, 9, 'g'], [18, 11, 'gg'], [18, 14, 'g'], [19, 8, 'g......g']], chain: [[19, 8, 'g......g'], [20, 9, 'g....g'], [21, 10, 'g..g'], [22, 11, 'yy']], scarf: [[18, 7, 'vvvvvvvvvv'], [19, 7, 'vVvvvvvvVv'], [20, 13, 'vvv'], [21, 14, 'vV'], [22, 14, 'vV'], [23, 14, 'v']] };
/* 몸통. 팔은 따로 적는다: long 긴소매, short 반소매, bare 맨팔 */
const TOP = {
  leather: { arm: 'long', p: [[19, 7, 'tttuuuuttt'], [20, 8, 'gttuuttg'], [21, 8, 'ttTuuTtt'], [22, 8, 'tttgtttt'], [23, 8, 'tttgttTt'], [24, 8, 'TttgttTt'], [25, 8, 'TTTgTTTT']] },
  tee: { arm: 'short', p: [[19, 7, 'tttttttttt'], [20, 8, 'ttuuuutt'], [21, 8, 'tukuukut'], [22, 8, 'tuuuuuut'], [23, 8, 'ttukkutt'], [24, 8, 'tttttttt'], [25, 8, 'TTTTTTTT']] },
  tank: { arm: 'bare', p: [[19, 7, 'sttSssttss'], [20, 8, 'ttttttt' + 't'], [21, 8, 'tttuuttt'], [22, 8, 'ttuuuutt'], [23, 8, 'tttuuttt'], [24, 8, 'tttttttt'], [25, 8, 'TTTTTTTT']] },
  flannel: { arm: 'check', p: [[19, 7, 'tutwwwwtut'], [20, 8, 'uuuwwuuu'], [21, 8, 'tutwwtut'], [22, 8, 'tutwwtut'], [23, 8, 'uuuwwuuu'], [24, 8, 'tutwwtut'], [25, 8, 'tutwwtut']] },
  vest: { arm: 'inner', p: [[19, 7, 'gttuuuuttg'], [20, 8, 'gtuuuutg'], [21, 8, 'ttuuuutt'], [22, 8, 'tytuutrt'], [23, 8, 'tttuuttt'], [24, 8, 'gttuuttg'], [25, 8, 'TTTuuTTT']] },
  stripe: { arm: 'stripe', p: [[19, 7, 'tttttttttt'], [20, 8, 'uuuuuuuu'], [21, 8, 'tttttttt'], [22, 8, 'uuuuuuuu'], [23, 8, 'tttttttt'], [24, 8, 'uuuuuuuu'], [25, 8, 'tttttttt']] },
  hood: { arm: 'long', p: [[18, 6, 'TTTTTTTTTTTT'], [19, 7, 'ttTTTTTTtt'], [20, 8, 'ttuttutt'], [21, 8, 'ttuttutt'], [22, 8, 'tttttttt'], [23, 8, 'tTTTTTTt'], [24, 8, 'tTttttTt'], [25, 8, 'TTTTTTTT']] },
  suit: { arm: 'long', p: [[19, 7, 'ttTwuuwTtt'], [20, 8, 'tTwuuwTt'], [21, 8, 'ttTuuTtt'], [22, 8, 'ttTuuTtt'], [23, 8, 'tttTTttt'], [24, 8, 'tttyTttt'], [25, 8, 'ttttTttt']] },
};
const ARM = { long: 'tttttss', short: 'ttTssss', bare: 'sssssss', check: 'tuttuss', inner: 'uuUssss', stripe: 'tututss' };   // 어깨에서 손끝까지
const LEGS = {
  skinny: { hip: [[26, 8, 'kgkkgkkg'], [26, 11, 'yy']], l: ['bbb', 'bbB', 'bbB'], r: ['bbb', 'Bbb', 'Bbb'] },
  ripped: { hip: [[26, 8, 'kgkkgkkg'], [26, 11, 'yy']], l: ['bbb', 'wsw', 'bbB'], r: ['bbB', 'Bbb', 'wsw'] },
  tartan: { hip: [[26, 8, 'kgkkgkkg'], [26, 11, 'yy']], l: ['bkb', 'yby', 'bkb'], r: ['bkb', 'yby', 'bkb'] },
  flare: { hip: [[26, 8, 'bbbbbbbb'], [26, 11, 'yy']], l: ['bbb', '.bbb'.slice(1), 'bbbB'], r: ['bbb', 'bbb', 'Bbbb'], wide: true },
  shorts: { hip: [[26, 8, 'bbbbbbbb']], l: ['bbB', 'sss', 'wws'], r: ['Bbb', 'sss', 'sww'] },
  skirt: { hip: [[26, 7, 'bbbbbbbbbb'], [27, 6, 'bBbbBbbBbbBb'], [28, 6, 'bBbbBbbBbbBb']], l: ['', '', 'kkd'], r: ['', '', 'dkk'] },
};
const SHOES = {
  boots: { up: 1, l: ['fgf', 'ffff', 'FFFF'], r: ['fgf', 'ffff', 'FFFF'] },
  sneaker: { up: 0, l: ['ffff', 'wwww'], r: ['ffff', 'wwww'] },
  platform: { up: 1, l: ['fff', 'ffff', 'FfFf'], r: ['fff', 'ffff', 'fFfF'] },
};
/* 악기. 몸의 칸을 그대로 쓰고, 몸통과 함께 움직인다. z 몸, Z 그늘, q 빛 */
const GUITAR = {
  s: [[17, 23, 'zz'], [18, 21, 'gzgzg'], [19, 19, 'nnnzz'], [20, 16, 'nnnn'], [21, 13, 'nnnn'], [22, 12, 'nnn'], [20, 5, 'zz...zz'], [21, 4, 'zqzzzzzz'], [22, 3, 'zqzzwwwwzz'], [23, 3, 'zzzwwkwkzz'], [24, 3, 'zzzwkwkwzz'], [25, 3, 'ZzzzwwwwzzZ'.slice(0, 10)], [26, 4, 'ZzzzzzzzZ'], [27, 5, 'ZZZ..ZZ']],
  v: [[16, 24, 'zz'], [17, 22, 'gzzz'], [18, 21, 'zzzg'], [19, 18, 'nnnn'], [20, 15, 'nnnn'], [21, 13, 'nnn'], [18, 0, 'zzz'], [19, 1, 'zqzzz'], [20, 3, 'zqzzzz'], [21, 5, 'zzzzzkzz'], [22, 6, 'zzgkzkzz'], [23, 6, 'zzgzkzz'], [24, 4, 'zzzzzzz'], [25, 3, 'zzzzzz'], [26, 2, 'zzzzZ'], [27, 1, 'zzzZ'], [28, 1, 'ZZ']],
  lp: [[17, 23, 'kkk'], [18, 21, 'gkkkg'], [19, 19, 'nnnkk'], [20, 16, 'nnnn'], [21, 13, 'nnnn'], [22, 12, 'nn'], [20, 5, 'zzzz'], [21, 4, 'zqzzzzz'], [22, 3, 'zqzzzyyzzz'], [23, 3, 'zzzkkzkkzz'], [24, 3, 'zygkkzkkzz'], [25, 3, 'zzzzzzzyzz'], [26, 4, 'Zzzzzzzy'], [27, 5, 'ZZZZZZ']],
};
const BASS = {
  j: [[16, 28, 'zz'], [17, 26, 'gzgz'], [18, 24, 'nnzzg'], [19, 20, 'nnnnn'], [20, 16, 'nnnnn'], [21, 13, 'nnnn'], [22, 12, 'nnn'], [19, 9, 'zz'], [20, 5, 'zz..zzz'], [21, 4, 'zqzzzzzz'], [22, 3, 'zqzkkkkzzz'], [23, 3, 'zzzkwwkkzz'], [24, 3, 'zzzkkwwkzz'], [25, 3, 'Zzzzkkkzzz'], [26, 4, 'ZzzzzzzZ'], [27, 5, 'ZZZZ.ZZ']],
  hof: [[17, 27, 'nn'], [18, 24, 'nngng'], [19, 20, 'nnnnn'], [20, 16, 'nnnnn'], [21, 14, 'nnn'], [19, 10, 'zzz'], [20, 5, 'zz.zzzzz'], [21, 4, 'zqzzzwkzz'], [22, 3, 'zqzkzwkzzz'], [23, 3, 'zzkkzwkzz'], [24, 3, 'zzzkzwzzz'], [25, 4, 'zzz.zzzz'], [26, 4, 'ZZZ..ZZZ']],
};
const KEYTAR = [[16, 25, 'kk'], [17, 22, 'gkkk'], [18, 20, 'dddk'], [19, 17, 'dddd'], [20, 14, 'zzzz'], [21, 11, 'zwwzzz'], [22, 8, 'zwkwwzz'], [23, 5, 'zwwkwkwz'], [24, 3, 'zkwkwwwzz'], [25, 2, 'zzwwwwzz'], [26, 2, 'ZZzzzz'], [27, 3, 'ZZZ']];
const SYNTH = [[22, -1, 'zzzzzzzzzzzzzzzzzzzzzzzzzz'], [23, -1, 'zrzyzgggzkkkkkkzgzgzgzgzzz'], [24, -1, 'zwwwwwwwwwwwwwwwwwwwwwwwwz'], [25, -1, 'zwkwkwwkwkwkwwkwkwwkwkwkwz'], [26, -1, 'ZZZZZZZZZZZZZZZZZZZZZZZZZZ']];
const SYNTH_LEGS = [[27, 2, 'dd................dd'], [28, 4, 'dd............dd'], [29, 6, 'ddd......ddd'], [30, 4, 'ddd............ddd'].map((v, i) => (i === 2 ? 'ddd..........ddd' : v)), [31, 1, 'dddd..............dddd']];
const SNARE = [[21, 7, 'GGGGGGGGGG'], [22, 6, 'gwwwwwwwwwwg'], [23, 6, 'gzqzzzzzzzzg'], [24, 6, 'gzqzzzzzzzzg'], [25, 6, 'gzzzzzzzzZZg'], [26, 7, 'gggggggggg']];
const KIT = [
  [21, 5, 'GGGGG....GGGGG'], [22, 4, 'gwwwwwg..gwwwwwg'], [23, 4, 'zqzzzzz..zqzzzzz'], [24, 5, 'ZZZZZZ..ZZZZZZ'],
  [23, 8, 'zzzzzzzz'], [24, 6, 'zzwwwwwwwwzz'], [25, 5, 'zzwwwwwwwwwwzz'], [26, 5, 'zwwwkkkkkkwwwz'], [27, 5, 'zwwwwwkkwwwwwz'], [28, 5, 'zwwwwwkkwwwwwz'], [29, 5, 'zwwwwwkkwwwwwz'], [30, 5, 'zzwwwwkkwwwwzz'], [31, 6, 'zzwwwwwwwwzz'], [32, 7, 'ZzzzzzzzzZ'],
  [24, -3, 'gwwwwwg'], [25, -3, 'gzqzzZg'], [26, -3, 'ggggggg'], [27, 0, 'd'], [28, 0, 'd'], [29, 0, 'd'], [30, -1, 'ddd'], [31, -2, 'd.d.d'], [32, -3, 'd.....d'],
  [24, 19, 'gwwwwwwg'], [25, 19, 'zqzzzzZz'], [26, 19, 'zqzzzzZz'], [27, 19, 'zqzzzzZz'], [28, 19, 'zqzzzzZz'], [29, 19, 'gggggggg'], [30, 19, 'd......d'], [31, 19, 'd......d'], [32, 19, 'd......d'],
];
const CYMBALS = { hat: [[20, -8, 'yyyyyyyy'], [21, -7, 'YYYYYY'], [22, -4, 'd'], [23, -4, 'd']], hatStand: Array.from({ length: 9 }, (_, i) => [23 + i, -5, i < 8 ? 'd' : 'ddd']), crash: [[15, 22, 'yyyyyyyyyy'], [16, 24, 'YYYYYY']], crashStand: Array.from({ length: 16 }, (_, i) => [17 + i, 28, 'd']) };

/* ---------------- 부위로 나눠 그리기 ---------------- */
const at = (r, c) => r * COLS + c;
const LAYERS = ['back', 'legL', 'legR', 'body', 'armL', 'armR', 'head'];
const WIDE = 12;   // 몸의 칸을 벗어나는 머리칼과 모자까지 담는 여백
class Sheet {   // 여백까지 있는 종이 한 장. 줄과 칸은 몸의 칸을 그대로 쓰고 음수도 된다
  constructor() { this.w = COLS + WIDE * 2; this.h = ROWS + WIDE + 4; this.d = new Int32Array(this.w * this.h).fill(-1); }
  i(r, c) { return r < -WIDE || c < -WIDE || c >= COLS + WIDE || r >= ROWS + 4 ? -1 : (r + WIDE) * this.w + c + WIDE; }
  get(r, c) { const i = this.i(r, c); return i < 0 ? -1 : this.d[i]; }
  set(r, c, v) { const i = this.i(r, c); if (i >= 0) this.d[i] = v; }
  draw(rows, ink) { for (const [r, c, text] of rows) for (let k = 0; k < text.length; k++) { const ch = text[k]; if (ch === 'x') this.set(r, c + k, -1); else if (ch !== '.' && ch !== ' ') this.set(r, c + k, ink[ch]); } return this; }
}
function inkOf(l) {
  const warm = mix(l.skin, '#e0504a', 0.42);
  const c = {
    s: l.skin, S: shade(l.skin), p: warm, h: l.hairC, H: shade(l.hairC), i: glow(l.hairC), t: l.topC, T: shade(l.topC), u: l.topD, U: shade(l.topD), b: l.legsC, B: shade(l.legsC), f: l.shoesC, F: shade(l.shoesC),
    a: l.hatC, A: shade(l.hatC), c: light(l.hatC) > 0.55 ? INK : '#f4f2ee', q: '#f59ab5', v: l.faceC, V: shade(l.faceC), k: INK, w: '#fbfaf6', g: '#a9adb8', G: '#d9dbe2', d: '#4a4852', y: '#f0b93a', Y: '#b97f1c', r: '#d8453c', m: '#5a1f26', e: INK,
  };
  if (l.hat === 'tophat') c.c = '#c8322b';
  if (l.neck === 'scarf') { c.v = l.faceC; }
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, num(v)]));
}
const instInk = l => Object.fromEntries(Object.entries({ z: l.instC, Z: shade(l.instC), q: glow(l.instC), n: '#c58a4a', N: '#7d4f27', k: INK, w: '#fbfaf6', g: '#a9adb8', G: '#d9dbe2', d: '#4a4852', y: '#f0b93a', Y: '#b97f1c', r: '#d8453c' }).map(([k, v]) => [k, num(v)]));

/* 부위가 없는 빈 칸에 찍은 점은 자리로 부위를 정한다: 위는 머리, 옆은 몸통, 아래는 다리 */
function placeOf(r, c) {
  if (r <= 18) return 'head';
  if (r <= 25) return c >= 6 && c <= 7 ? 'armL' : c >= 16 && c <= 17 ? 'armR' : 'body';
  return c < 5 || c > 18 ? 'body' : c < 12 ? 'legL' : 'legR';
}
/* face={eyes, mouth, dx}: 눈을 감거나 노래하는 얼굴은 머리만 새로 그린다 */
function layersOf(look, face = {}) {
  const ink = inkOf(look), S = Object.fromEntries(LAYERS.map(k => [k, new Sheet()])), hair = HAIR[look.hair];
  if (hair.b) S.back.draw(hair.b, ink);
  const g = LEGS[look.legs], shoe = SHOES[look.shoes], legs = { legL: ['l', 8], legR: ['r', 13] };
  for (const [k, [side, c]] of Object.entries(legs)) {
    g[side].forEach((t, i) => { if (t) S[k].draw([[27 + i, side === 'l' && t.length > 3 ? c - 1 : c, t]], ink); });
    if (look.legs === 'skirt') S[k].draw([[29, c, side === 'l' ? 'kkd' : 'dkk']], ink);
    const n = shoe[side].length; shoe[side].forEach((t, i) => S[k].draw([[32 - n + i, side === 'l' ? c + 3 - t.length : c, t]], ink));
  }
  const top = TOP[look.top]; S.body.draw(g.hip, ink).draw(top.p, ink);
  const arm = ARM[top.arm]; for (let i = 0; i < 7; i++) { const main = ink[arm[i]], dark = ink[{ t: 'T', s: 'S', u: 'U' }[arm[i]] || arm[i]]; S.armL.set(19 + i, 6, main); S.armL.set(19 + i, 7, dark); S.armR.set(19 + i, 16, dark); S.armR.set(19 + i, 17, main); }
  if (NECK[look.neck]) S.body.draw(NECK[look.neck], ink);
  const dx = face.dx || 0, slide = rows => (face.back ? [] : dx ? rows.map(([r, c, t]) => [r, c + dx, t.slice(0, Math.max(0, 20 - c - dx))]) : rows);   // 돌아선 머리에는 얼굴이 없고, 옆으로 돌린 얼굴은 머리 밖으로 나가지 않는다
  S.head.draw(HEAD, face.back && look.hair !== 'none' ? { ...ink, s: ink.h, S: ink.H } : ink).draw(slide([[15, 5, 'pp..........pp']]), ink).draw(slide(MOUTH[face.mouth] || MOUTH[look.mouth]), ink);
  if (look.face === 'smoky' || look.face === 'beard') S.head.draw(slide(FACE[look.face]), ink);
  if (look.face === 'beard') S.head.draw(slide(MOUTH[face.mouth] || MOUTH[look.mouth]), ink);
  S.head.draw(slide(EYES[face.eyes] || EYES[look.eyes]), ink);
  if (['star', 'bolt', 'patch', 'tape', 'glasses', 'shades'].includes(look.face) && !['shades', 'glasses'].includes(look.face)) S.head.draw(slide(FACE[look.face]), ink);
  if (look.face === 'star' && face.eyes) S.head.draw(slide([[13, 16, 'vv'], [14, 16, 'kk']]), ink);
  const hatty = look.hat === 'beanie' || look.hat === 'cap' || look.hat === 'tophat' || look.hat === 'bandana';
  S.head.draw(hatty ? hair.f.filter(([r]) => r >= (look.hat === 'tophat' ? 5 : 6)) : hair.f, ink);   // 모자를 쓰면 솟은 머리가 눌린다
  if (look.face === 'shades' || look.face === 'glasses') S.head.draw(slide(FACE[look.face]), ink);
  if (HAT[look.hat]) S.head.draw(HAT[look.hat], ink);
  const dots = Object.entries(look.dots || {});
  if (dots.length) {
    const own = {}; for (const [k] of dots) { const r = Math.floor(k / COLS), c = k % COLS; own[k] = [...LAYERS].reverse().find(n => S[n].get(r, c) >= 0) || placeOf(r, c); }
    for (const [k, v] of dots) { const r = Math.floor(k / COLS), c = k % COLS; if (face.back && r > 9 && r < 18 && c > 4 && c < 19) continue; if (v === '-') LAYERS.forEach(n => S[n].set(r, c, -1)); else S[own[k]].set(r, c, num(v)); }
  }
  return S;
}

/* ---------------- 자세 ---------------- */
/* 팔은 어깨-팔꿈치-손을 잇는 길을 따라 놓는다. 소매와 손, 찍어 둔 무늬가 길을 따라간다 */
const L0 = [6, 19], R0 = [16, 19];
const REST = { L: null, R: null };
const HORNS = (side, up) => (side === 'L' ? [L0, [3, 17], [1, 12 - up]] : [R0, [19, 17], [21, 12 - up]]);
/* 직접 그린 악기를 드는 법 세 가지. 비슷한 악기의 팔 움직임을 빌려 쓴다 */
export const HOLDS = [['strum', '메고'], ['hand', '한 손에'], ['stand', '앞에 놓고']];
const AS = { strum: ['guitar', 's'], hand: ['mic', 'hand'], stand: ['keys', 'synth'] };
/* 파트마다 기본으로 드는 악기. 다른 파트를 맡으면 이것을 든다 */
export const GEAR = { drum: ['drum', 'kit'], bass: ['bass', 'j'], guitar: ['guitar', 's'], keys: ['keys', 'synth'], mic: ['mic', 'stand'] };
export const soundOf = (look, art) => (look.inst === 'my' ? (art ? AS[art.hold]?.[0] || 'guitar' : 'none') : look.inst);
/* 춤 그림. 언제 어느 것이 나오는지는 play-core.js의 danceAt이 정한다. 차례는 거기의 STEP과 같다 */
const HIP = [[2, 22], [6, 25]], STEPS = [
  { head: [1, 0], body: [1, 0], legs: [[-1, 0], [3, 0]], L: [[2, 21], [-1, 18]], R: [[20, 21], [23, 18]], flare: 1 },                                         // 옆으로 디디며 팔을 벌린다
  { head: [0, 1], legs: [[1, 0], [-1, 0]], L: [[4, 23], [9, 21]], R: [[18, 23], [13, 21]], face: { mouth: 'shout' } },                                       // 짝
  { head: [-1, 0], body: [-1, 0], legs: [[-2, 0], [2, 0]], L: HIP, R: [[20, 14], [23, 8]], face: { mouth: 'shout', dx: 1 } },                                 // 하늘을 찌른다
  { head: [1, 2], body: [1, 1], legs: [[-2, 0], [1, 0]], L: HIP, R: [[15, 23], [6, 27]], face: { dx: -1 }, flare: 1 },                                        // 반대쪽 땅을 찌른다
  { head: [0, 2], body: [0, 1], legs: [[-1, 0], [1, 0]], L: [[3, 23], [4, 27]], R: [[19, 23], [18, 27]] },                                                    // 팔을 내리고 무릎을 굽힌다
  { head: [0, 0], legs: [[-1, 0], [1, 0]], L: [[1, 19], [-3, 18]], R: [[21, 19], [25, 18]] },                                                                // 팔을 옆으로
  { head: [0, -1], body: [0, -1], legs: [[-1, 0], [1, 0]], L: [[2, 13], [1, 6]], R: [[20, 13], [21, 6]], face: { mouth: 'shout' } },                          // 팔을 위로
  { head: [0, 0], legs: [[-2, -2], [2, -2]], L: [[2, 14], [0, 8]], R: [[20, 14], [22, 8]], face: { mouth: 'shout' }, flare: 2, horns: [[0, 8], [22, 8]] },    // 뛴다
  { head: [0, 0], legs: [[1, 0], [-1, 0]], L: [[2, 21], [-1, 19]], R: [[20, 21], [23, 19]], face: { dx: 2 }, flare: 1 },                                      // 도는 중: 앞
  { head: [0, 0], legs: [[2, 0], [-2, 0]], L: [[7, 22], [11, 20]], R: [[16, 22], [17, 24]], face: { dx: 4 }, flare: 2 },                                      // 옆
  { head: [0, 0], legs: [[1, 0], [-1, 0]], L: [[2, 21], [-1, 19]], R: [[20, 21], [23, 19]], face: { back: true }, flare: 1 },                                 // 뒤
  { head: [1, 0], body: [0, 1], legs: [[-3, 0], [3, 0]], L: HIP, R: [[21, 13], [23, 7]], face: { mouth: 'shout', dx: 1 }, flare: 2, horns: [[23, 7]] },       // 끝 자세
];
export const DANCE_FRAMES = STEPS.length;
function poseOf(look, act, n, own) {
  const p = { head: [0, 0], body: [0, 0], legL: [0, 0], legR: [0, 0], arms: { ...REST }, front: [], behind: [], late: [], face: {}, flare: 0 }, q = ((n % 16) + 16) % 16, b = q % 4; let { inst, shape } = look;
  if (inst === 'my') [inst, shape] = own ? AS[own.hold] || AS.strum : ['none', 'x'];
  if (act === 'cheer') { inst = 'none'; act = 'play'; own = null; } else if (act === 'mosh' || act === 'slam' || act === 'dance') { inst = 'none'; own = null; }
  const ink = instInk(look), put = (list, rows, dx = 0, dy = 0) => { if (own) { if (list === p.front && !p.own) p.own = { art: own, dx, dy }; } else list.push({ rows, ink, dx, dy }); };
  const carry = () => {   // 연주하지 않을 때 악기를 드는 모습
    if (inst === 'guitar' || inst === 'bass') { put(p.front, (inst === 'guitar' ? GUITAR : BASS)[shape]); p.arms.L = [L0, [4, 22], [8, 23]]; p.arms.R = [R0, [18, 22], [19, 20]]; }
    if (inst === 'keys' && shape === 'keytar') { put(p.front, KEYTAR); p.arms.L = [L0, [4, 22], [7, 22]]; p.arms.R = [R0, [18, 21], [18, 19]]; }
    if (inst === 'keys' && shape === 'synth') { put(p.front, SYNTH, 0, 0); p.arms.L = [L0, [3, 21], [1, 23]]; p.arms.R = [R0, [19, 21], [21, 23]]; }
    if (inst === 'drum') { put(p.front, SNARE); p.arms.L = [L0, [3, 21], [4, 20]]; p.arms.R = [R0, [19, 21], [18, 20]]; p.late.push(['stick', 5, 20, 9, 18], ['stick', 18, 20, 14, 18]); }
    if (inst === 'mic' && shape === 'hand') { p.arms.R = [R0, [19, 22], [16, 23]]; p.late.push(['mic', 15, 22, 13, 20]); }
    if (inst === 'mic' && shape === 'stand') { p.arms.R = [R0, [18, 21], [20, 22]]; p.late.push(['stand', 21, 31, 21, 16]); }
  };
  if (act === 'sit') { carry(); p.head[1] = p.body[1] = 5; p.legL = [-2, 0]; p.legR = [2, 0]; if (b >= 2) p.head[1] = 6; if (inst === 'none') { p.arms.L = [L0, [3, 22], [4, 25]]; p.arms.R = [R0, [19, 22], [18, 25]]; } }
  else if (act === 'idle') { carry(); if (b >= 2) { p.head[1] = 1; if (inst === 'none') p.body[1] = 0; } }
  else if (act === 'walk') {
    carry(); const s = q % 4;
    if (s === 0) { p.legL = [-1, 0]; p.legR = [1, -1]; } else if (s === 1) { p.legL = [0, 0]; p.legR = [0, -2]; p.head[1] = p.body[1] = -1; }
    else if (s === 2) { p.legL = [-1, -1]; p.legR = [1, 0]; } else { p.legL = [0, -2]; p.legR = [0, 0]; p.head[1] = p.body[1] = -1; }
    if (inst === 'none') { const k = s === 0 ? 1 : s === 2 ? -1 : 0; p.arms.L = [L0, [5, 22], [5 + k, 24]]; p.arms.R = [R0, [17, 22], [17 + k, 24]]; }
    p.face.dx = 1;
  } else if (act === 'mosh') {   // 풍차 돌리기 두 박, 투스텝 한 박, 돌려차기 한 박
    const bang = [0, 2, 3, 1][b], spin = ([x, y], a) => [[x, y], [x + Math.round(Math.cos(a) * 4), y + Math.round(Math.sin(a) * 4)], [x + Math.round(Math.cos(a) * 8), y + Math.round(Math.sin(a) * 8)]]; p.face = { mouth: 'shout', dx: 1 };
    if (q < 8) { const a = q / 8 * Math.PI * 2; p.arms.L = spin(L0, a + Math.PI); p.arms.R = spin(R0, a); p.head = [1, bang]; p.body = [0, 1]; p.legL = [-2, 0]; p.legR = [2, 0]; p.flare = bang; }
    else if (q < 12) { const k = b % 2; p.legL = k ? [-2, -3] : [0, 0]; p.legR = k ? [1, 0] : [3, -3]; p.arms.L = k ? [L0, [3, 21], [4, 16]] : [L0, [3, 22], [0, 24]]; p.arms.R = k ? [R0, [19, 22], [22, 24]] : [R0, [19, 21], [18, 16]]; p.head = [k ? 1 : -1, k ? 2 : 0]; p.body = [0, k ? 0 : -1]; p.flare = k * 2; }
    else { p.legL = [-1, 0]; p.legR = [[1, 0], [3, -2], [4, -3], [2, 0]][b]; p.body = [[0, 1], [-1, 0], [-1, 0], [0, 0]][b]; p.head = [[0, 2], [-2, 0], [-3, 0], [0, 1]][b]; p.arms.L = b ? [L0, [2, 18], [-1, 16]] : [L0, [3, 22], [6, 24]]; p.arms.R = b ? [R0, [18, 16], [21, 13]] : [R0, [19, 22], [16, 24]]; p.flare = b ? 3 : 1; }
  } else if (act === 'dance') { const { head, body = [0, 0], legs = [[0, 0], [0, 0]], L, R, face = {}, flare = 0, horns = [] } = STEPS[q % STEPS.length]; p.head = head; p.body = body; [p.legL, p.legR] = legs; p.arms.L = [L0, ...L]; p.arms.R = [R0, ...R]; p.face = { ...face }; p.flare = flare; for (const [x, y] of horns) p.late.push(['horns', x, y]); }
  else if (act === 'slam') {   // 어깨부터 들이받는다
    const s = q % 4; p.head = [3, 2]; p.body = [2, s % 2 ? 0 : 1]; p.legL = [[-3, 0], [0, -2], [3, -1], [0, 0]][s]; p.legR = [[3, -1], [0, 0], [-3, 0], [0, -2]][s]; p.arms.L = [L0, [3, 21], [1, 17]]; p.arms.R = [R0, [19, 21], [20, 16]]; p.face = { mouth: 'shout', dx: 1 }; p.flare = 2;
  } else if (act === 'lift') { const s = q % 2; p.arms.L = [L0, [1, 13], [2, 1 + s]]; p.arms.R = [R0, [21, 13], [20, 2 - s]]; p.face = { mouth: 'shout' }; p.legL = [-1, s ? -1 : 0]; p.legR = [1, s ? 0 : -1]; }   // 머리 위로 든다
  else if (act === 'catch') { p.arms.L = [L0, [3, 15], [3, 10]]; p.arms.R = [R0, [18, 15], [18, 10]]; p.face.mouth = 'shout'; p.legL = [-1, 0]; p.legR = [1, 0]; }
  else if (act === 'held') { const s = q % 4; p.arms.L = [L0, [3, 16], [2 + (s % 2), 12]]; p.arms.R = [R0, [19, 16], [20 - (s % 2), 12]]; p.legL = [s % 2 ? -1 : 0, s % 2 ? 0 : -1]; p.legR = [s % 2 ? 0 : 1, s % 2 ? -1 : 0]; p.face = { eyes: 'wide', mouth: 'shout' }; p.late = []; }
  else if (act === 'jump') { carry(); p.legL = [-2, -1]; p.legR = [2, -1]; p.face = { mouth: 'shout' }; if (inst === 'none') { p.arms.L = HORNS('L', 0); p.arms.R = HORNS('R', 0); p.late.push(['horns', 1, 12], ['horns', 21, 12]); } p.flare = 2; }
  else if (act === 'play') {
    const bang = [0, 2, 3, 1][b], long = q >= 12;   // 마지막 박에는 큰 동작을 한다
    p.legL = [-1, 0]; p.legR = [1, 0]; p.face.dx = 1;
    if (inst === 'none') { const up = q < 8 ? 'L' : 'R'; p.head[1] = bang; p.flare = bang; p.arms[up] = HORNS(up, b < 2 ? 0 : -2); p.late.push(['horns', up === 'L' ? 1 : 21, 12 + (b < 2 ? 0 : 2)]); p.arms[up === 'L' ? 'R' : 'L'] = up === 'L' ? [R0, [18, 22], [15, 24]] : [L0, [4, 22], [8, 24]]; p.face.mouth = 'shout'; }
    if (inst === 'guitar' || inst === 'keys' && shape === 'keytar') {
      const map = inst === 'guitar' ? GUITAR[shape] : KEYTAR; put(p.front, map); p.head[1] = bang; p.flare = bang; p.arms.R = [R0, [18, 22], [b % 2 ? 18 : 20, b % 2 ? 20 : 19]];
      if (inst === 'guitar' && long) { p.arms.L = [[L0, [2, 17], [0, 13]], [L0, [4, 15], [4, 10]], [L0, [1, 19], [-2, 19]], [L0, [4, 22], [8, 24]]][[0, 1, 2, 3][b]]; p.legL = [-2, 0]; p.legR = [2, 0]; p.head[1] = b === 3 ? 2 : 0; p.flare = b === 3 ? 3 : 0; p.face.mouth = 'shout'; }   // 풍차 돌리기
      else p.arms.L = [L0, [3, 22], [8, b % 2 ? 25 : 21]];
      if (inst === 'keys') p.arms.L = [L0, [3, 21], [[5, 7, 9, 6][b], 22]];
    }
    if (inst === 'bass') { put(p.front, BASS[shape]); const sway = q < 8 ? 0 : 1; p.head = [sway ? 1 : -1, b < 2 ? 0 : 1]; p.body[0] = 0; p.arms.L = [L0, [3, 22], [8, 22 + (b % 2)]]; p.arms.R = [R0, [18, 22], [[21, 21, 19, 18][q >> 2], [19, 19, 20, 20][q >> 2]]]; p.legL = sway ? [-1, 0] : [-2, 0]; p.legR = sway ? [2, 0] : [1, 0]; p.flare = b < 2 ? 0 : 1; }
    if (inst === 'keys' && shape === 'synth') { put(p.behind, SYNTH_LEGS); put(p.front, SYNTH); p.head = [q < 8 ? -1 : 1, b < 2 ? 0 : 1]; p.legL = p.legR = [0, 0]; p.arms.L = [L0, [3, 20], [[2, 4, 3, 6][b], b % 2 ? 22 : 21]]; p.arms.R = [R0, [19, 20], [[18, 16, 19, 17][b], b % 2 ? 21 : 22]]; }
    if (inst === 'mic') {
      p.face.mouth = b === 3 ? 'hum' : 'sing'; p.face.eyes = q < 6 ? 'shut' : ''; p.head[1] = b >= 2 ? 1 : 0; p.flare = b >= 2 ? 1 : 0;
      const up = b < 2 ? 0 : -1;
      if (shape === 'hand') { p.arms.R = [R0, [20, 20], [17, 17]]; p.late.push(['mic', 17, 18, 13, 15 + p.head[1]]); }
      else { p.arms.R = [R0, [19, 20], [17, 18]]; p.late.push(['stand', 22 - (q < 8 ? 0 : 2), 31, 14, 16 + p.head[1]]); }
      p.arms.L = q < 8 ? HORNS('L', up) : [L0, [2, 20], [-1, 17 + (b < 2 ? 0 : 1)]]; if (q < 8) p.late.push(['horns', 1, 12 - up]);
    }
    if (inst === 'drum') {
      p.legL = p.legR = [0, 0]; const crash = q >= 14, hatUp = b === 0 || b === 2; p.head = [crash ? 1 : 0, crash ? 0 : b % 2 ? 2 : 0]; p.flare = b % 2 ? 2 : 1;
      put(p.behind, CYMBALS.hatStand); put(p.behind, CYMBALS.crashStand); put(p.behind, CYMBALS.crash, 0, crash && b === 3 ? 1 : 0); put(p.front, CYMBALS.hat, 0, hatUp ? 1 : 0); put(p.front, KIT);
      p.arms.L = hatUp ? [L0, [2, 20], [1, 21]] : [L0, [2, 18], [2, 16]]; p.late.push(hatUp ? ['stick', 1, 21, -4, 19] : ['stick', 2, 16, -1, 11]);
      if (crash) { p.arms.R = [R0, [20, 18], [21, 15]]; p.late.push(['stick', 22, 15, 26, b === 2 ? 11 : 14]); }
      else { p.arms.R = b === 2 ? [R0, [19, 20], [17, 20]] : [R0, [20, 18], [19, 15]]; p.late.push(b === 2 ? ['stick', 17, 20, 13, 21] : ['stick', 20, 15, 17, 10]); }
      p.face.mouth = crash ? 'shout' : p.face.mouth;
    }
  }
  return p;
}
const line = (x0, y0, x1, y1, fn) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) fn(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), i / n); };

/* 한 장을 그린다. blink면 눈을 감는다 */
export function drawFrame(look, act = 'idle', n = 0, { blink = false, outline = true, own = null } = {}) {
  const { w, h, ox, oy } = FRAME, out = new Int32Array(w * h).fill(-1), p = poseOf(look, act, n, own), face = { ...p.face }; if (blink && !face.eyes) face.eyes = 'shut';
  const S = layersOf(look, face), ink = inkOf(look), tool = instInk(look);
  const dot = (c, r, v) => { const x = c + ox, y = r + oy; if (v >= 0 && x >= 0 && y >= 0 && x < w && y < h) out[y * w + x] = v; }, has = (c, r) => { const x = c + ox, y = r + oy; return x >= 0 && y >= 0 && x < w && y < h && out[y * w + x] >= 0; };
  const lay = (sheet, [dx, dy], flare = 0) => { for (let i = 0; i < sheet.d.length; i++) if (sheet.d[i] >= 0) { const r = Math.floor(i / sheet.w) - WIDE, c = i % sheet.w - WIDE; let x = c + dx, y = r + dy; if (flare && r >= 16 && (c < 6 || c > 17)) { x += Math.sign(c - 11.5) * Math.round(flare * (r - 14) / 8); y -= Math.round(flare * (r - 15) / 6); } dot(x, y, sheet.d[i]); } };
  const things = list => list.forEach(({ rows, ink: k, dx, dy }) => rows.forEach(([r, c, t]) => [...t].forEach((ch, i) => { if (ch !== '.' && ch !== ' ') dot(c + i + dx + p.body[0], r + dy + p.body[1], k[ch]); })));
  const limb = (side, path) => {
    const s = S[side === 'L' ? 'armL' : 'armR'], outer = side === 'L' ? 6 : 17, inner = side === 'L' ? 7 : 16, len = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1])), total = len.reduce((a, b) => a + b, 0), cells = [];
    for (let k = 0; k < 7; k++) { let d = total * k / 6, i = 0; while (i < len.length - 1 && d > len[i]) d -= len[i++]; const t = Math.min(1, d / (len[i] || 1)), [x0, y0] = path[i], [x1, y1] = path[i + 1]; cells.push([Math.round(x0 + (x1 - x0) * t) + p.body[0], Math.round(y0 + (y1 - y0) * t) + p.body[1], s.get(19 + k, outer), s.get(19 + k, inner)]); }
    const edge = num(INK); for (const [x, y] of cells) for (const [a, b] of [[-1, 0], [-1, 1], [2, 0], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]]) if (has(x + a, y + b)) dot(x + a, y + b, edge);
    for (const [x, y, v, d] of cells) if (v >= 0 || d >= 0) { dot(x, y, v); dot(x + 1, y, v); dot(x, y + 1, v); dot(x + 1, y + 1, d); }
  };
  const mine = (dx, dy) => { const { art } = p.own; for (let i = 0; i < art.data.length; i++) if (art.data[i] >= 0) dot(i % art.w + OWN.x + dx, Math.floor(i / art.w) + OWN.y + dy, art.data[i]); };
  const extra = ([kind, a, b, c, d]) => {
    const dx = p.body[0], dy = p.body[1];
    if (own && ['mic', 'stand', 'stick'].includes(kind)) { if (kind !== 'stick' && !p.own) { p.own = { art: own }; mine(act === 'play' ? c - 13 + dx : dx, act === 'play' ? d - 20 + dy : dy); } return; }
    if (kind === 'stick') { line(a, b, c, d, (x, y) => dot(x + dx, y + dy, tool.n)); dot(c + dx, d + dy, num('#f4e2bf')); }
    if (kind === 'horns') for (const [x, y] of [[a - 1, b - 2], [a - 1, b - 1], [a + 2, b - 2], [a + 2, b - 1], [a - 1, b], [a + 2, b]]) dot(x + dx, y + dy, ink.s);
    if (kind === 'mic' || kind === 'stand') {
      if (kind === 'stand') { line(a, b, c + 2, d + 1, (x, y) => { dot(x, y, tool.d); }); for (let i = -3; i <= 3; i++) dot(a + i, b, tool.d); for (let i = -2; i <= 2; i++) dot(a + i, b - 1, i ? -1 : tool.d); }
      else line(a, b, c + 1, d + 1, (x, y) => { dot(x, y, tool.z); dot(x + 1, y, tool.Z); });
      for (const [x, y, v] of [[0, -1, 'G'], [1, -1, 'g'], [-1, 0, 'G'], [0, 0, 'g'], [1, 0, 'g'], [2, 0, 'd'], [-1, 1, 'g'], [0, 1, 'g'], [1, 1, 'd'], [2, 1, 'd'], [0, 2, 'd'], [1, 2, 'd']]) dot(c + x, d + y, tool[v]);
      if (kind === 'stand') dot(c + 2, d + 2, tool.z);
    }
  };
  things(p.behind); lay(S.back, p.head, p.flare); lay(S.legL, p.legL); lay(S.legR, p.legR); lay(S.body, p.body);
  for (const side of ['L', 'R']) if (!p.arms[side]) lay(S[side === 'L' ? 'armL' : 'armR'], p.body);
  things(p.front); if (p.own) mine(p.own.dx + p.body[0], p.own.dy + p.body[1]);
  const lift = path => path && path[path.length - 1][1] <= 18, low = [], high = []; for (const side of ['L', 'R']) if (p.arms[side]) (lift(p.arms[side]) ? high : low).push(side);
  low.forEach(side => limb(side, p.arms[side])); lay(S.head, p.head, p.flare); high.forEach(side => limb(side, p.arms[side])); p.late.forEach(extra);
  if (high.includes('R') && (look.inst === 'mic' || own?.hold === 'hand')) { const [x, y] = p.arms.R[2]; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) dot(x + a + p.body[0], y + b + p.body[1], S.armR.get(25, 17)); }   // 마이크를 쥔 손은 마이크 앞에 있다
  if (outline) {
    const edge = num(INK), solid = out.map(v => (v >= 0 ? 1 : 0));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!solid[i] && (x && solid[i - 1] || x < w - 1 && solid[i + 1] || y && solid[i - w] || y < h - 1 && solid[i + w])) out[i] = edge; }
  }
  return { w, h, ox, oy, data: out };
}
/* 직접 찍는 판에 보여 줄 그림: 가만히 선 모습 24×32칸. 악기와 바깥 선은 뺀다 */
export function drawFlat(look) {
  const S = layersOf(look), out = new Int32Array(COLS * ROWS).fill(-1);
  for (const n of LAYERS) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const v = S[n].get(r, c); if (v >= 0) out[at(r, c)] = v; }
  return out;
}
export const colorText = v => '#' + v.toString(16).padStart(6, '0');

/* 아무거나 섞기. 색은 어울리게 몇 가지만 골라 돌려 쓴다 */
export function randomLook(rand = Math.random, keep = {}) {
  const one = l => l[Math.floor(rand() * l.length)], [main, sub] = [one(COLORS.wear), one(COLORS.wear)], often = (l, p) => (rand() < p ? 'none' : one(l.filter(([k]) => k !== 'none'))[0]);
  return normalizeLook({ skin: one(COLORS.skin.slice(0, 5)), hair: one(PARTS.hair.slice(0, 12))[0], hairC: one(COLORS.hair), eyes: one(PARTS.eyes)[0], mouth: one(PARTS.mouth)[0], face: often(PARTS.face, 0.45), faceC: one(COLORS.wear.slice(4)), hat: often(PARTS.hat, 0.62), hatC: rand() < 0.5 ? main : one(COLORS.wear), neck: often(PARTS.neck, 0.5),
    top: one(PARTS.top)[0], topC: rand() < 0.45 ? '#1d1b22' : main, topD: sub === main ? '#f4f2ee' : sub, legs: one(PARTS.legs)[0], legsC: one(['#1d1b22', '#3b5fa8', '#4b4a55', main]), shoes: one(PARTS.shoes)[0], shoesC: one(['#1d1b22', '#1d1b22', main]), inst: keep.inst || one(PARTS.inst.slice(1, -1))[0], shape: keep.shape, instC: keep.instC || one(COLORS.inst) });
}

const dice = r => () => { r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return r / 4294967296; };
/* 아직 캐릭터를 만들지 않은 부원의 모습. seed가 같으면 늘 같다 */
export const plainLook = (seed, part) => { const [inst, shape] = GEAR[part] || ['none', 'x']; return randomLook(dice(seed), { inst, shape }); };

/* 관객은 흑백이다. 색이 있는 캐릭터는 모두 우리 부원이다 */
export const EXTRA_KINDS = 10;
export function extraLook(i) {
  const l = randomLook(dice(7919 * (i + 3)), { inst: 'none' });
  for (const k of Object.keys(l)) if (typeof l[k] === 'string' && COLOR.test(l[k])) { const v = Math.round((k === 'skin' ? 0.8 : 0.2 + light(l[k]) * 0.55) * 255); l[k] = hex([v, v, v]); } return l;
}
/* 입이나 장식에 남은 색까지 뺀다 */
export const drain = art => ({ ...art, data: art.data.map(v => { if (v < 0) return v; const g = Math.round(0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)); return g << 16 | g << 8 | g; }) });

/* ---------------- 방 ----------------
   공연장은 흑백이다. 색은 캐릭터에만 있다. 방 좌표 그대로 그리고, 화면이 넓으면 벽과 바닥이 옆으로 이어진다 */
export const ROOM = { w: 1120, h: 760, ox: 360, oy: 260 }, LED = { y: 142, h: 15, base: 13 };   // LED는 무대 턱의 전광판. 글자는 열한 줄이라 위에 두 줄을 비우고 앉힌다. 아래에는 g나 y의 꼬리가 들어간다
const LOGO = {
  T: ['##########', '##########', '#...##...#', '....##....', '....##....', '....##....', '....##....', '....##....', '....##....', '....##....', '....##....', '.....#....', '.....#....'],
  A: ['....##....', '....##....', '...####...', '...#..#...', '..##..##..', '..##..##..', '..#....#..', '.########.', '.########.', '.##....##.', '##......##', '#........#', '#........#'],
  L: ['##........', '##........', '##........', '##........', '##........', '##........', '##........', '##........', '##........', '##.......#', '##########', '##########', '#.........'],
  M: ['##......##', '###....###', '####..####', '##########', '##.####.##', '##..##..##', '##..##..##', '##......##', '##......##', '##......##', '##......##', '#........#', '#........#'],
  O: ['...####...', '.########.', '.##....##.', '##......##', '##..##..##', '##.####.##', '##.####.##', '##..##..##', '##......##', '.##....##.', '.########.', '...####...', '..........'],
  D: ['#######...', '#########.', '##.....##.', '##......##', '##......##', '##......##', '##......##', '##......##', '##......##', '##.....##.', '#########.', '#######...', '#.........'],
};
const NUMBER = { 0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'], 3: ['###', '..#', '.##', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'], 6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '..#', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'], 9: ['###', '#.#', '###', '..#', '###'], ':': ['.', '#', '.', '#', '.'] };
/* 글씨를 두 배로 키운다. 계단진 모서리는 도트 하나씩 채우거나 깎아서 큰 글씨도 도트가 고르게 보인다 */
function twice(rows) {
  const at = (x, y) => rows[y]?.[x] === '#', out = [];
  rows.forEach((row, y) => { const up = [], low = []; [...row].forEach((_, x) => { const p = at(x, y), a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1); up.push(c === a && c !== d && a !== b ? a : p, a === b && a !== c && b !== d ? b : p); low.push(d === c && d !== b && c !== a ? c : p, b === d && b !== a && d !== c ? d : p); }); out.push(up, low); });
  return out.map(r => r.map(v => (v ? '#' : '.')).join(''));
}
const POSTERS = [['..####..', '.######.', '##.##.##', '##.##.##', '.######.', '..####..', '..#..#..', '........', '########', '..####..'], ['....###.', '...###..', '..###...', '.######.', '...###..', '..###...', '.###....', '.#......', '........', '########']];
const CAT = [['.#.......#...', '.##.....##...', '.#########...', '##.##.##.##..', '###########.#', '.##########.#', '.###########.', '.##########..'], ['.............', '.#.......#...', '.##.....##...', '.#########...', '###########..', '############.', '.###########.', '.##########..']];
function paper(w, h, ox = 0, oy = 0) {
  const data = new Int32Array(w * h).fill(-1);
  const rect = (x, y, rw, rh, c) => { const v = num(c); for (let b = Math.max(0, y + oy); b < Math.min(h, y + oy + rh); b++) for (let a = Math.max(0, x + ox); a < Math.min(w, x + ox + rw); a++) data[b * w + a] = v; };
  const map = (x, y, rows, c, size = 1) => rows.forEach((t, r) => [...t].forEach((ch, i) => { if (ch === '#') rect(x + i * size, y + r * size, size, size, c); }));
  return { w, h, ox, oy, data, rect, map };
}
function amp(p, x, y) {   // 앰프 한 무더기: 스피커 두 통 위에 머리 하나
  p.rect(x, y, 30, 11, '#262626'); p.rect(x + 2, y + 2, 26, 3, '#4d4d4d'); for (let i = 0; i < 6; i++) p.rect(x + 4 + i * 4, y + 7, 2, 2, '#e6e6e6');
  for (const top of [y + 11, y + 29]) { p.rect(x, top, 30, 18, '#262626'); p.rect(x + 2, top + 2, 26, 14, '#e6e6e6'); p.rect(x + 3, top + 3, 24, 12, '#4f4f4f'); for (let b = 0; b < 12; b++) for (let a = b % 2; a < 24; a += 2) p.rect(x + 3 + a, top + 3 + b, 1, 1, '#3d3d3d'); }
  p.rect(x, y + 47, 30, 1, '#111111');
}
export function drawRoom() {
  const p = paper(ROOM.w, ROOM.h, ROOM.ox, ROOM.oy), L = -ROOM.ox, T = -ROOM.oy, { w } = ROOM;
  p.rect(L, T, w, ROOM.h, '#c9c9c9');
  for (let y = T; y < 64; y += 8) { p.rect(L, y, w, 1, '#bdbdbd'); for (let x = L + ((y - T) / 8 % 2 ? 9 : 0); x < L + w; x += 18) p.rect(x, y, 1, 8, '#bdbdbd'); }                      // 벽돌
  p.rect(L, 61, w, 3, '#8f8f8f'); p.rect(L, 64, w, 76, '#b0b0b0');                                                                                                                       // 무대 바닥
  for (let y = 64, i = 0; y < 140; y += 8, i++) { p.rect(L, y, w, 1, '#a3a3a3'); for (let x = L + i * 37 % 61; x < L + w; x += 61) p.rect(x, y, 1, 8, '#a3a3a3'); }
  p.rect(L, LED.y - 2, w, 2, '#f4f4f4'); p.rect(L, LED.y, w, LED.h, '#1c1c1c');                                                   // 무대 턱은 전광판이다
  p.rect(L, 157, w, ROOM.h, '#e4e4e4'); for (let y = 157, r = 0; y < ROOM.h; y += 9, r++) for (let x = L + (r % 2) * 18; x < L + w; x += 36) p.rect(x, y, 18, 9, '#dadada'); p.rect(L, 157, w, 2, '#c4c4c4');
  for (const x of [-52, -19, 389, 422]) amp(p, x, 21);
  for (const [x, y, n] of [[14, 69, 36], [352, 70, 36]]) for (let i = 0; i < n; i++) p.rect(x + i, y + Math.round(Math.sin(i / 4) * 2), 2, 1, '#6a6a6a');                                 // 케이블
  p.rect(78, -21, 1, 8, '#6f6f6f'); p.rect(321, -21, 1, 8, '#6f6f6f');                                                                                 // 현수막
  p.rect(77, -14, 246, 45, '#161616'); for (let i = 0; i < 20; i++) { const x = 80 + i * 12; p.rect(x, 31, 12, 3, '#161616'); p.rect(x + 3, 34, 6, 3, '#161616'); p.rect(x + 4, 37, 4, 1, '#161616'); } p.rect(77, 31, 3, 3, '#161616'); p.rect(320, 31, 3, 3, '#161616');
  [...'TALMOOD'].forEach((ch, i) => p.map(96 + i * 31, -4, twice(LOGO[ch]), '#ffffff'));
  POSTERS.forEach((m, i) => { const x = [35, 347][i]; p.rect(x, 20, 18, 25, '#f3f3f3'); p.rect(x, 20, 18, 1, '#ffffff'); p.rect(x + 1, 45, 18, 1, '#aeaeae'); p.map(x + 5, 26, m, '#2a2a2a'); });
  p.rect(L, -31, w, 1, '#8a8a8a'); p.rect(L, -22, w, 1, '#8a8a8a'); for (let x = L, i = 0; x < L + w; x += 9, i++) for (let k = 0; k < 9; k++) p.rect(x + k, i % 2 ? k - 30 : -23 - k, 1, 1, '#8a8a8a');   // 조명 틀
  for (const x of LAMPS) { p.rect(x - 1, -21, 2, 3, '#555555'); p.rect(x - 5, -18, 10, 8, '#262626'); p.rect(x - 4, -10, 8, 2, '#f7f7f7'); }
  for (const [from, to] of [[L, -106], [506, L + w]]) { p.rect(from, T, to - from, 157 - T, '#4a4a4a'); for (let x = from; x < to; x += 9) { p.rect(x, T, 3, 157 - T, '#414141'); if (x + 5 < to) p.rect(x + 5, T, 1, 157 - T, '#565656'); } p.rect(from, 155, to - from, 2, '#2d2d2d'); }   // 옆 커튼
  return p;
}
const LAMPS = [-72, -14, 44, 142, 258, 356, 414, 472];
/* 박자에 맞춰 번갈아 켜지는 조명 두 벌 */
export const LIGHTS = ['#ffffff', '#ff4470', '#35b8ff', '#ffc933', '#57e08a'];                                     // 다섯 파트가 거의 다 모이면 흰 조명에 색이 들어온다
export function drawLights(odd, color = LIGHTS[0]) {
  const p = paper(ROOM.w, ROOM.h, ROOM.ox, ROOM.oy);
  LAMPS.forEach((x, i) => { if (i % 2 !== odd) return; const to = 200 + (x - 200) * 0.55; for (let y = -8; y < 140; y++) { const t = (y + 8) / 148, c = x + (to - x) * t, r = 4 + t * 30; p.rect(Math.round(c - r), y, Math.round(r * 2), 1, color); } });
  return p;
}
/* 사람보다 앞이나 뒤에 놓이는 것. y는 바닥에 닿는 자리다 */
export function drawProps() {
  const wedge = () => { const p = paper(26, 13); for (let y = 0; y < 12; y++) { const cut = Math.max(0, 5 - y); p.rect(cut, y, 26 - cut * 2, 1, '#1f1f1f'); } p.rect(5, 3, 16, 6, '#5d5d5d'); for (let y = 0; y < 6; y++) for (let x = y % 2; x < 16; x += 2) p.rect(5 + x, 3 + y, 1, 1, '#454545'); p.rect(0, 12, 26, 1, '#111111'); return p; };
  const tower = () => { const p = paper(32, 96); p.rect(0, 0, 32, 96, '#1f1f1f'); for (const y of [3, 34, 65]) { p.rect(2, y, 28, 28, '#383838'); for (let b = 0; b < 28; b++) for (let a = 0; a < 28; a++) { const d = Math.hypot(a - 13.5, b - 13.5); if (d < 12) p.rect(2 + a, y + b, 1, 1, d < 4 ? '#8d8d8d' : d < 10 ? '#565656' : '#c9c9c9'); } } return p; };
  return [...[0, 82, 161, 239, 318, 400].map(x => ({ x, y: 139.5, art: wedge() })), ...[-88, 488].map(x => ({ x, y: 155, art: tower() }))];
}
/* 옆방을 가리키는 표지판. 화살표가 바깥을 가리킨다. 앞에 선 사람 위로 보이게 판을 높이 단다. 글자가 많으면 판이 넓다 */
const TO = { ice: '냉동창고', intro: '소개', board: '게시판', stage: '무대', club: '동방' };
export function drawSign(to, side) {
  const name = [...TO[to]], w = 16 + name.length * 11, p = paper(w, 54), m = w / 2; p.rect(m - 2, 17, 4, 35, '#4a4a4a'); p.rect(m - 1, 17, 1, 35, '#8d8d8d'); p.rect(m - 8, 51, 16, 3, '#2b2b2b'); p.rect(0, 0, w, 18, '#161616'); p.rect(1, 1, w - 2, 16, '#f4f4f4'); p.rect(2, 2, w - 4, 14, '#161616');
  name.forEach((ch, i) => p.map((side ? 4 : 13) + i * 11, 4, LETTER[ch], '#ffffff')); for (let i = 0; i < 4; i++) p.rect(side ? w - 6 - i : 5 + i, 9 - i, 1, 1 + i * 2, '#ffffff'); return p;
}
export const drawSigns = () => [-54, 454].map((x, side) => ({ part: 'edge', side, x, y: 168, art: drawSign('club', side) }));
export function drawClock(text) { const p = paper(27, 11); p.rect(0, 0, 27, 11, '#161616'); let x = 4; for (const ch of text) { const m = NUMBER[ch]; if (!m) continue; p.map(x, 3, m, '#ffffff'); x += m[0].length + 1; } return p; }
export const CLOCK = { x: 407, y: 3 }, CAT_AT = { x: -43, y: 13 };
export function drawCat(awake, look = 0) { const p = paper(13, 8); p.map(0, 0, CAT[awake ? 0 : 1], '#161616'); if (awake) { p.rect(2, 3, 1, 1, '#ffffff'); p.rect(5, 3, 1, 1, '#ffffff'); p.rect(8, 3, 1, 1, '#ffffff'); p.rect(2, 3, 1, 1, '#161616'); p.rect(8, 3, 1, 1, '#161616'); } if (look) { p.rect(5, 3, 1, 1, '#161616'); for (const x of [3, 7]) p.rect(x + look, 3, 1, 2, '#ffffff'); } return p; }   // look은 부르면 쳐다보는 쪽(-1, 1)
/* ---------------- 동방 ----------------
   무대처럼 흑백이다. 칠판의 글, 창밖, 열린 문처럼 그때그때 다른 것은 따로 그려서 위에 얹는다 */
export const CLUB_AT = { door: { x: 20, y: 42 }, clock: { x: 56, y: 27 }, board: { x: 92, y: 19, w: 116, h: 57 }, sky: { x: 322, y: 25 }, beat: { x: 352, y: 63 }, cat: { x: 325, y: 107 }, hang: { guitar: 229, bass: 251 } };
const LETTER = {   // 표지판과 문패의 글자. 9×10칸이고 획은 한 칸이다
  동: ['.#######.', '.#.......', '.#.......', '.#######.', '....#....', '#########', '.........', '..#####..', '.#.....#.', '..#####..'],
  방: ['#...#..#.', '#...#..#.', '#####..##', '#...#..#.', '#####..#.', '.......#.', '..#####..', '.#.....#.', '.#.....#.', '..#####..'],
  게: ['####..#.#', '...#..#.#', '...#..#.#', '...#..#.#', '...####.#', '..#...#.#', '..#...#.#', '.#....#.#', '#.....#.#', '......#.#'],
  시: ['..#.....#', '..#.....#', '..#.....#', '..#.....#', '.#.#....#', '.#.#....#', '#...#...#', '#...#...#', '........#', '........#'],
  판: ['#####..#.', '.#.#...#.', '.#.#...##', '.#.#...#.', '#####..#.', '.......#.', '..#......', '..#......', '..#......', '..######.'],
  소: ['....#....', '....#....', '...#.#...', '..#...#..', '.#.....#.', '.........', '....#....', '....#....', '....#....', '#########'],
  개: ['####..#.#', '...#..#.#', '...#..#.#', '...#..#.#', '...#..###', '..#...#.#', '..#...#.#', '.#....#.#', '#.....#.#', '......#.#'],
  무: ['.#######.', '.#.....#.', '.#.....#.', '.#.....#.', '.#######.', '.........', '#########', '....#....', '....#....', '....#....'],
  냉: ['#...#..#.', '#...#..#.', '#...#..#.', '#...####.', '#...#..#.', '####...#.', '..#####..', '.#.....#.', '.#.....#.', '..#####..'],
  창: ['..##...#.', '.......#.', '#####..#.', '..#....##', '.#.#...#.', '#...#..#.', '..#####..', '.#.....#.', '.#.....#.', '..#####..'],
  고: ['.#######.', '.......#.', '.......#.', '.......#.', '.......#.', '....#..#.', '....#....', '....#....', '#########', '.........'],
  대: ['####..#.#', '#.....#.#', '#.....#.#', '#.....#.#', '#.....###', '#.....#.#', '#.....#.#', '#####.#.#', '......#.#', '......#.#'],
}, SIGN = [LETTER.동, LETTER.방];
const BODY = [5, 7, 9, 9, 8, 7, 7, 8, 9, 11, 11, 11, 11, 10, 9, 6];   // 세워 둔 기타 몸통의 폭
const AXE = { guitar: ['#e4e4e4', '#2b2b2b', 0], bass: ['#2b2b2b', '#e8e8e8', 7] };   // 몸통, 픽가드, 기타보다 긴 목. 밝은 것이 기타이고 어둡고 긴 것이 베이스다
function axe(p, x, y, part) {
  const [body, plate, long] = AXE[part]; p.rect(x - 2, y, 4, 5, '#3a3a3a'); p.rect(x - 1, y + 5, 2, 15 + long, '#6e6e6e'); p.rect(x - 1, y + 5, 1, long, '#c9c9c9'); y += long; BODY.forEach((w, i) => { p.rect(x - Math.floor(w / 2) - 1, y + 19 + i, w + 2, 1, '#1b1b1b'); p.rect(x - Math.floor(w / 2), y + 19 + i, w, 1, body); });
  p.rect(x - 2, y + 24, 5, 7, plate); p.rect(x - 2, y + 25, 5, 1, '#1b1b1b'); p.rect(x - 2, y + 28, 5, 1, '#1b1b1b'); p.rect(x - 1, y + 5, 1, 26, '#c9c9c9');
}
function combo(p, x, y, w = 26, h = 25) { p.rect(x, y, w, h, '#262626'); p.rect(x + 2, y + 2, w - 4, 4, '#5a5a5a'); for (let i = 0; i < 4; i++) p.rect(x + 4 + i * 5, y + 3, 2, 2, '#f0f0f0'); p.rect(x + 2, y + 8, w - 4, h - 11, '#d8d8d8'); for (let b = 0; b < h - 13; b++) for (let a = 0; a < w - 6; a++) p.rect(x + 3 + a, y + 9 + b, 1, 1, (a + b) % 2 ? '#3d3d3d' : '#4f4f4f'); p.rect(x, y + h, w, 1, '#111111'); }
/* 건물의 벽돌. 방 밖은 모두 이것이다 */
function bricks(p) { const L = -ROOM.ox, T = -ROOM.oy, { w, h } = ROOM; p.rect(L, T, w, h, '#8c8c8c'); for (let y = T, r = 0; y < h; y += 8, r++) { p.rect(L, y, w, 1, '#7f7f7f'); for (let x = L + (r % 2 ? 9 : 0); x < L + w; x += 18) p.rect(x, y, 1, 8, '#7f7f7f'); } }
export function drawClub() {
  const p = paper(ROOM.w, ROOM.h, ROOM.ox, ROOM.oy), { h } = ROOM, foam = (x, y, cols, rows) => { for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = x + c * 11, b = y + r * 11; p.rect(a, b, 11, 11, '#9a9a9a'); p.rect(a, b, 10, 10, '#b4b4b4'); p.rect(a + 1, b + 1, 8, 4, '#c6c6c6'); p.rect(a + 1, b + 5, 8, 4, '#a5a5a5'); p.rect(a + 3, b + 3, 4, 4, '#b9b9b9'); } };
  bricks(p);
  p.rect(-14, -2, 428, h, '#4a4a4a'); p.rect(-9, 3, 418, 97, '#d3d3d3'); for (let x = -9; x < 409; x += 38) p.rect(x, 3, 1, 94, '#cacaca'); p.rect(-9, 94, 418, 6, '#a9a9a9'); p.rect(-9, 94, 418, 1, '#bcbcbc');   // 벽과 걸레받이
  p.rect(-9, 100, 418, h, '#dfdfdf'); for (let y = 100, r = 0; y < h; y += 10, r++) { p.rect(-9, y, 418, 1, '#d0d0d0'); for (let x = -9 + r * 47 % 74; x < 409; x += 74) p.rect(x, y, 1, 10, '#d0d0d0'); }   // 마루
  foam(214, 9, 9, 7);
  for (const x of [66, 246]) { p.rect(x, 3, 1, 4, '#6f6f6f'); p.rect(x + 61, 3, 1, 4, '#6f6f6f'); p.rect(x - 4, 7, 70, 3, '#8b8b8b'); p.rect(x - 2, 10, 66, 2, '#ffffff'); }   // 형광등
  const { door, board } = CLUB_AT; p.rect(door.x + 2, door.y - 16, 24, 14, '#161616'); SIGN.forEach((m, i) => p.map(door.x + 4 + i * 11, door.y - 14, m, '#ffffff')); p.rect(door.x + 32, 68, 4, 6, '#f7f7f7'); p.rect(door.x + 33, 69, 2, 2, '#8a8a8a');   // 문패와 스위치
  p.rect(board.x - 2, board.y - 2, board.w + 4, board.h + 4, '#8a8a8a'); p.rect(board.x, board.y, board.w, board.h, '#fcfcfc'); p.rect(board.x + 6, board.y + board.h + 2, board.w - 12, 2, '#6f6f6f'); p.rect(board.x + 14, board.y + board.h + 1, 9, 1, '#2a2a2a'); p.rect(board.x + 26, board.y + board.h + 1, 9, 1, '#9b9b9b');
  p.rect(57, 65, 25, 37, '#6f6f6f'); p.rect(58, 66, 23, 35, '#f4f4f4'); p.rect(58, 77, 23, 1, '#b5b5b5'); p.rect(61, 70, 1, 5, '#8a8a8a'); p.rect(61, 81, 1, 8, '#8a8a8a'); p.rect(70, 83, 6, 5, '#3a3a3a'); p.rect(68, 91, 5, 4, '#a9a9a9'); p.rect(62, 58, 13, 7, '#3a3a3a'); p.rect(65, 55, 7, 3, '#5a5a5a'); p.rect(75, 60, 3, 1, '#3a3a3a');   // 냉장고와 냄비
  combo(p, 96, 79); combo(p, 240, 79, 24); amp(p, 272, 57);
  for (const x of Object.values(CLUB_AT.hang)) p.rect(x - 3, 15, 6, 2, '#2a2a2a');                       // 기타 걸이. 걸려 있는 것은 누가 들고 가기도 해서 따로 그린다
  p.rect(319, 22, 54, 43, '#7d7d7d'); p.rect(320, 23, 52, 41, '#f6f6f6'); p.rect(317, 65, 58, 3, '#ececec'); p.rect(317, 68, 58, 1, '#a0a0a0');   // 창틀
  p.rect(318, 74, 56, 28, '#7a7a7a'); p.rect(319, 75, 54, 26, '#b2b2b2'); p.rect(345, 75, 1, 26, '#7a7a7a'); p.rect(341, 86, 2, 4, '#4a4a4a'); p.rect(348, 86, 2, 4, '#4a4a4a'); p.rect(316, 73, 60, 2, '#8e8e8e');   // 수납장
  p.rect(322, 64, 19, 9, '#262626'); p.rect(324, 66, 6, 5, '#8d8d8d'); p.rect(333, 66, 6, 5, '#8d8d8d'); p.rect(326, 62, 11, 1, '#262626');   // 라디오
  p.rect(381, 34, 24, 68, '#6f6f6f'); p.rect(382, 35, 22, 66, '#bdbdbd'); p.rect(393, 35, 1, 66, '#8d8d8d'); for (const x of [385, 396]) { for (let i = 0; i < 3; i++) p.rect(x, 40 + i * 3, 5, 1, '#8d8d8d'); p.rect(x + 2, 66, 1, 5, '#4a4a4a'); } p.rect(384, 78, 7, 8, '#f3f3f3'); p.map(384, 79, ['..#....', '.##.#..', '#####..', '.###...'], '#2a2a2a');   // 사물함
  p.rect(126, 114, 148, 104, '#a2a2a2'); p.rect(129, 116, 142, 100, '#c3c3c3'); p.rect(132, 118, 136, 96, '#b3b3b3'); for (let y = 122; y < 210; y += 12) for (let x = 138 + (y - 122) / 12 % 2 * 8; x < 262; x += 16) { p.rect(x, y + 2, 5, 1, '#9d9d9d'); p.rect(x + 1, y + 1, 3, 3, '#9d9d9d'); p.rect(x + 2, y, 1, 5, '#9d9d9d'); } for (let y = 115; y < 217; y += 3) { p.rect(122, y, 4, 1, '#c9c9c9'); p.rect(274, y, 4, 1, '#c9c9c9'); }   // 깔개
  for (const [x, y, n] of [[108, 107, 30], [262, 108, 22], [98, 224, 44]]) for (let i = 0; i < n; i++) p.rect(x + i, y + Math.round(Math.sin(i / 4) * 2), 2, 1, '#6a6a6a');
  return p;
}
/* 문. 누가 드나들 때는 열린다 */
export function drawDoor(open) {
  const p = paper(28, 59); p.rect(0, 0, 28, 59, '#6b6b6b'); if (open) { p.rect(2, 2, 24, 57, '#1a1a1a'); p.rect(2, 2, 5, 57, '#e6e6e6'); p.rect(7, 2, 1, 57, '#8d8d8d'); return p; }
  p.rect(2, 2, 24, 57, '#ededed'); p.rect(6, 7, 16, 17, '#8d8d8d'); p.rect(7, 8, 14, 15, '#c4c4c4'); p.rect(7, 8, 5, 15, '#d6d6d6'); p.rect(21, 32, 3, 2, '#3a3a3a'); p.rect(22, 31, 1, 5, '#3a3a3a'); p.rect(4, 50, 20, 7, '#cfcfcf'); return p;
}
/* 창밖. 실제 시각에 맞춰 낮, 저녁, 밤으로 바뀐다 */
export function drawSky(hour) {
  const p = paper(48, 37), night = hour >= 19 || hour < 6, dusk = !night && (hour >= 17 || hour < 8); p.rect(0, 0, 48, 37, night ? '#262626' : dusk ? '#a6a6a6' : '#f4f4f4');
  if (night) { for (const [x, y] of [[5, 5], [14, 12], [21, 4], [9, 20], [30, 17], [42, 9], [17, 24], [39, 22]]) p.rect(x, y, 1, 1, '#e8e8e8'); p.rect(33, 5, 6, 8, '#f2f2f2'); p.rect(32, 6, 8, 6, '#f2f2f2'); p.rect(31, 5, 5, 6, '#262626'); }
  else if (dusk) { p.rect(27, 15, 12, 12, '#f4f4f4'); p.rect(25, 17, 16, 8, '#f4f4f4'); for (const [x, y, w] of [[3, 9, 17], [8, 11, 20], [20, 5, 14]]) p.rect(x, y, w, 2, '#bebebe'); }
  else for (const [x, y] of [[5, 9], [27, 14], [33, 4]]) { p.rect(x, y + 3, 14, 4, '#d2d2d2'); p.rect(x + 3, y, 7, 4, '#d2d2d2'); }
  for (const [x, w, t] of [[0, 9, 27], [9, 7, 23], [16, 12, 29], [28, 8, 25], [36, 12, 28]]) { p.rect(x, t, w, 37 - t, night ? '#161616' : dusk ? '#6f6f6f' : '#b0b0b0'); for (let y = t + 2; y < 36; y += 3) for (let a = x + 1; a < x + w - 1; a += 3) if ((a * 7 + y * 5) % 3) p.rect(a, y, 1, 1, night ? '#d9d9d9' : dusk ? '#a9a9a9' : '#cfcfcf'); }   // 건너편 건물
  p.rect(23, 0, 2, 37, '#f6f6f6'); return p;
}
/* 메트로놈. 0, 1은 좌우로 흔들릴 때, 2는 멈춰 있을 때 */
export function drawBeat(i) { const p = paper(11, 11); for (let y = 0; y < 9; y++) { const r = 1 + Math.floor(y / 2.4); p.rect(5 - r, 1 + y, r * 2 + 1, 1, '#2b2b2b'); } p.rect(0, 10, 11, 1, '#2b2b2b'); for (let y = 0; y < 7; y++) p.rect(5 + (i === 2 ? 0 : Math.round((6 - y) * (i ? 0.7 : -0.7))), 1 + y, 1, 1, '#ffffff'); return p; }
/* 벽에 걸린 기타와 베이스 */
export function drawHung(part) { const p = paper(13, 35 + AXE[part][2]); axe(p, 6, 0, part); return p; }
/* 아무도 치지 않을 때 놓여 있는 악기 */
export function drawSpare(part) {
  if (AXE[part]) { const h = 39 + AXE[part][2], p = paper(17, h); axe(p, 8, 0, part); p.rect(1, h - 3, 15, 2, '#4a4a4a'); p.rect(1, h - 6, 2, 4, '#4a4a4a'); p.rect(14, h - 6, 2, 4, '#4a4a4a'); p.rect(2, h - 1, 3, 1, '#4a4a4a'); p.rect(12, h - 1, 3, 1, '#4a4a4a'); return p; }
  const p = paper(40, 33, 8, 0), ink = instInk({ instC: '#8f8f8f' }), draw = rows => { for (const [r, c, t] of rows) [...t].forEach((ch, i) => { const v = ink[ch]; if (v === undefined) return; const g = Math.round(0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)); p.rect(c + i, r, 1, 1, hex([g, g, g])); }); };
  if (part === 'drum') [CYMBALS.hatStand, CYMBALS.crashStand, CYMBALS.crash, CYMBALS.hat, KIT].forEach(draw);
  if (part === 'keys') [SYNTH_LEGS, SYNTH].forEach(draw);
  if (part === 'mic') { p.rect(12, 6, 1, 25, '#4a4a4a'); p.rect(8, 31, 9, 1, '#3a3a3a'); p.rect(10, 30, 5, 1, '#3a3a3a'); p.rect(11, 3, 3, 4, '#2a2a2a'); p.rect(11, 3, 3, 1, '#8d8d8d'); }
  return p;
}
/* 동방의 가구. 사람보다 앞이나 뒤에 놓인다 */
export function drawFurniture() {
  const sofa = paper(74, 32), table = paper(46, 22);
  sofa.rect(3, 0, 68, 24, '#5a5a5a'); sofa.rect(4, 1, 66, 14, '#747474'); sofa.rect(36, 1, 1, 14, '#5a5a5a'); sofa.rect(0, 7, 9, 22, '#4c4c4c'); sofa.rect(1, 8, 7, 3, '#7c7c7c'); sofa.rect(65, 7, 9, 22, '#4c4c4c'); sofa.rect(66, 8, 7, 3, '#7c7c7c'); sofa.rect(9, 15, 56, 8, '#8a8a8a'); sofa.rect(36, 15, 1, 8, '#5a5a5a'); sofa.rect(9, 23, 56, 6, '#565656'); sofa.rect(4, 29, 5, 3, '#2a2a2a'); sofa.rect(65, 29, 5, 3, '#2a2a2a'); sofa.rect(50, 5, 13, 11, '#c9c9c9'); sofa.rect(51, 6, 11, 9, '#dcdcdc');
  table.rect(0, 9, 46, 3, '#e9e9e9'); table.rect(0, 12, 46, 1, '#8a8a8a'); table.rect(3, 13, 2, 9, '#5a5a5a'); table.rect(41, 13, 2, 9, '#5a5a5a'); table.rect(7, 3, 9, 6, '#f7f7f7'); table.rect(8, 5, 7, 2, '#5a5a5a'); table.rect(7, 2, 9, 1, '#8a8a8a'); table.rect(13, 0, 1, 3, '#4a4a4a'); table.rect(15, 0, 1, 3, '#4a4a4a'); table.rect(22, 3, 4, 6, '#3a3a3a'); table.rect(22, 3, 4, 1, '#c9c9c9'); table.rect(30, 7, 11, 2, '#c4c4c4'); table.rect(31, 6, 9, 1, '#ffffff');
  return [{ part: 'sofa', x: 345, y: 139, art: sofa }, { x: 346, y: 171, art: table }];
}
/* ---------------- 게시판과 소개 ----------------
   무대 왼쪽으로 이어지는 두 방. 동방과 같은 건물이라 벽돌, 자른 벽, 마루가 같다. 벽은 y 112까지이고 그 아래가 바닥이다 */
export const BOARD_AT = { wall: { x: -62, y: 4, w: 524, h: 98 }, note: { w: 82, h: 46 }, slots: Array.from({ length: 12 }, (_, i) => [374 - (i >> 1) * 86, i % 2 ? 54 : 6]), text: { x: 5, y: 5, w: 72, line: 13 } };   // slots는 새 글부터 붙는 자리다. 들어오는 오른쪽부터 채워서 폰에서도 새 글이 먼저 보인다. text는 쪽지에서 글이 들어가는 자리
export const INTRO_AT = { label: -54, rows: [-38, 9, 56], cell: 44, frame: { w: 34, h: 32 }, name: 33, side: 24 };   // side는 양 끝의 벽에 비워 둘 폭
const planks = (p, x, y, w, face, line) => { p.rect(x, y, w, ROOM.h, face); for (let r = 0; y < ROOM.h; y += 10, r++) { p.rect(x, y, w, 1, line); for (let a = x + r * 47 % 74; a < x + w; a += 74) p.rect(a, y, 1, 10, line); } };
/* 옆방으로 난 길. 문짝 없이 뚫려 있고 멀어질수록 어두워진다. x는 방이 끝나는 자리, dir은 나가는 쪽(-1 왼쪽, 1 오른쪽), top은 방의 천장, hint는 저쪽 벽에 어렴풋이 보이는 것 */
const DIM = [[0, 0.52, 0.86], [16, 0.42, 0.72], [44, 0.33, 0.58], [90, 0.25, 0.45], [150, 0.18, 0.33]];   // 거리, 벽의 밝기, 바닥의 밝기
function way(p, x, dir, top, hint) {
  const far = dir < 0 ? -ROOM.ox : ROOM.w - ROOM.ox, long = Math.abs(far - x), left = (d, n) => (dir < 0 ? x - d - n : x + d), rect = (d, y, n, h, c) => p.rect(left(d, n), y, n, h, c);
  rect(0, 14, long, 98, '#d3d3d3'); for (let d = 34; d < long; d += 38) rect(d, 14, 1, 92, '#cacaca'); rect(0, 106, long, 6, '#a9a9a9'); rect(0, 106, long, 1, '#bcbcbc'); hint(rect, left);
  for (let d = 0; d < long; d++) { const [, wall, floor] = DIM.filter(([from]) => d >= from).pop(); for (let i = left(d, 1) + ROOM.ox + (14 + ROOM.oy) * ROOM.w, y = 14; i < p.data.length; i += ROOM.w, y++) { const v = Math.round((p.data[i] & 255) * (y < 112 ? wall : floor)); p.data[i] = v << 16 | v << 8 | v; } }
  rect(0, 9, long, 5, '#4a4a4a'); rect(0, top, 5, 14 - top, '#4a4a4a');
}
const tube = (p, x, y) => { p.rect(x + 4, y, 1, 4, '#6f6f6f'); p.rect(x + 65, y, 1, 4, '#6f6f6f'); p.rect(x, y + 4, 70, 3, '#8b8b8b'); p.rect(x + 2, y + 7, 66, 2, '#ffffff'); };   // 동방과 같은 형광등
export function drawBoardRoom() {
  const p = paper(ROOM.w, ROOM.h, ROOM.ox, ROOM.oy), L = -ROOM.ox, { wall: b } = BOARD_AT, low = b.y + b.h; bricks(p);
  p.rect(-84, -44, 568, 156, '#4a4a4a'); p.rect(-79, -39, 558, 151, '#d3d3d3'); for (let x = -79; x < 479; x += 38) p.rect(x, -39, 1, 145, '#cacaca'); p.rect(-79, 106, 558, 6, '#a9a9a9'); p.rect(-79, 106, 558, 1, '#bcbcbc');
  planks(p, L, 112, ROOM.w, '#dfdfdf', '#d0d0d0');
  way(p, -79, -1, -44, rect => { for (const d of [26, 60]) { rect(d, 40, 22, 26, '#2b2b2b'); rect(d + 1, 41, 20, 24, '#ffffff'); rect(d + 4, 44, 14, 18, '#a9a9a9'); } });              // 소개 방의 액자
  way(p, 479, 1, -44, (rect, left) => { amp(p, left(24, 30), 61); });                                                                                                                 // 무대의 앰프
  for (let i = 0; i < 5; i++) tube(p, -55 + i * 110, -39);
  POSTERS.forEach((m, i) => { const x = [26, 356][i]; p.rect(x, -31, 18, 25, '#f3f3f3'); p.rect(x + 1, -6, 18, 1, '#aeaeae'); p.map(x + 5, -25, m, '#2a2a2a'); });
  for (const x of [-72, 459]) { p.rect(x + 4, -31, 5, 3, '#6f6f6f'); p.rect(x, -28, 13, 19, '#262626'); p.rect(x + 2, -26, 9, 9, '#4f4f4f'); p.rect(x + 4, -24, 5, 5, '#8d8d8d'); p.rect(x + 4, -15, 5, 3, '#6a6a6a'); }          // 벽에 단 스피커
  p.rect(78, -25, 46, 15, '#8a8a8a'); p.rect(79, -24, 44, 13, '#f4f4f4'); p.rect(79, -15, 44, 1, '#c4c4c4'); p.rect(82, -13, 38, 1, '#8a8a8a'); p.rect(116, -21, 4, 2, '#4a4a4a'); p.rect(124, -20, 9, 2, '#c4c4c4'); p.rect(131, -18, 2, 18, '#c4c4c4');   // 에어컨
  const sag = i => Math.round(4 - ((i - 52) / 52) ** 2 * 4) - 28; for (let i = 0; i < 105; i++) p.rect(196 + i, sag(i), 1, 1, '#6a6a6a');                                              // 줄에 집어 둔 사진
  for (let i = 0; i < 6; i++) { const at = 6 + i * 17, x = 196 + at, y = sag(at + 5) + 1, a = 1 + i % 2, dark = i % 3 === 1; p.rect(x, y, 11, 13, '#f7f7f7'); p.rect(x + 1, y + 13, 10, 1, '#b5b5b5'); p.rect(x + 1, y + 1, 9, 9, dark ? '#4a4a4a' : '#a9a9a9'); for (const [b, up, c] of [[a, 4, dark ? '#d8d8d8' : '#3a3a3a'], [a + 4, 3 + i % 2 * 2, dark ? '#9b9b9b' : '#6a6a6a']]) { p.rect(x + 1 + b, y + up, 2, 2, c); p.rect(x + b, y + up + 3, 4, 7 - up, c); } p.rect(x + 5, y - 2, 1, 3, '#2b2b2b'); }
  p.rect(b.x - 2, b.y - 2, b.w + 4, b.h + 4, '#8a8a8a'); p.rect(b.x, b.y, b.w, b.h, '#fcfcfc');                                                                                       // 화이트보드
  for (const [x, y, n] of [[-24, 22, 52], [92, 62, 60], [226, 20, 46], [338, 70, 56]]) for (let i = 0; i < 3; i++) p.rect(x + i * 7 % 10, y + i * 5, n - i * 6, 4, '#f7f7f7');   // 지운 자국
  p.rect(b.x + 6, low + 2, b.w - 12, 2, '#c4c4c4'); p.rect(b.x + 6, low + 4, b.w - 12, 2, '#6f6f6f');
  for (const [x, c, cap] of [[14, '#2a2a2a', '#8d8d8d'], [30, '#f4f4f4', '#2a2a2a'], [46, '#f4f4f4', '#7a7a7a'], [340, '#2a2a2a', '#8d8d8d'], [356, '#f4f4f4', '#5a5a5a']]) { p.rect(x - 1, low - 1, 15, 4, '#6f6f6f'); p.rect(x, low, 13, 2, c); p.rect(x + 9, low, 4, 2, cap); }
  p.rect(184, low - 3, 19, 6, '#2b2b2b'); p.rect(185, low - 2, 17, 2, '#6a6a6a'); p.rect(185, low + 1, 17, 1, '#e6e6e6');                                                                 // 지우개
  for (const y of [74, 80, 86, 92]) { p.rect(458, y, 3, 3, '#2b2b2b'); p.rect(458, y, 1, 1, '#8a8a8a'); }                                                                               // 남는 자석
  p.rect(102, 210, 196, 94, '#a9a9a9'); p.rect(104, 212, 192, 90, '#c6c6c6'); for (let y = 216; y < 300; y += 12) p.rect(107, y, 186, 6, '#bababa'); for (let y = 211; y < 303; y += 3) { p.rect(98, y, 4, 1, '#c9c9c9'); p.rect(298, y, 4, 1, '#c9c9c9'); }   // 깔개
  for (const [x, c, d] of [[155, '#c9c9c9', '#dcdcdc'], [225, '#7c7c7c', '#8d8d8d']]) { p.rect(x + 1, 245, 18, 9, c); p.rect(x, 247, 20, 7, c); p.rect(x + 2, 246, 16, 7, d); }
  p.rect(136, 260, 128, 24, '#4c4c4c'); p.rect(138, 258, 124, 2, '#4c4c4c'); p.rect(138, 259, 9, 1, '#7c7c7c'); p.rect(253, 259, 9, 1, '#7c7c7c'); p.rect(146, 253, 108, 28, '#5a5a5a'); p.rect(148, 251, 104, 2, '#5a5a5a'); p.rect(148, 252, 104, 2, '#7c7c7c'); p.rect(147, 254, 106, 25, '#686868'); p.rect(200, 254, 1, 25, '#565656'); for (const x of [173, 227]) p.rect(x, 262, 2, 2, '#565656'); p.rect(136, 279, 128, 5, '#565656'); p.rect(140, 284, 5, 3, '#2a2a2a'); p.rect(255, 284, 5, 3, '#2a2a2a'); axe(p, 278, 249, 'guitar');   // 칠판을 보고 놓은 소파의 등. 걸어 다니는 데보다 앞이라 아무도 가리지 않는다
  p.rect(-73, 56, 4, 6, '#f7f7f7'); p.rect(-72, 57, 2, 2, '#8a8a8a');                                                                                                                   // 스위치
  return p;
}
const PAPER = { butter: ['#ffe9a6', '#4a3600'], pink: ['#ffdcdc', '#5c1a1d'], mint: ['#cdf3d5', '#07401c'], lilac: ['#e7deff', '#3a1d73'] };   // 게시판 창의 네 가지 종이와 글씨 색
/* 자석으로 붙인 쪽지 한 장. 글은 화면에서 쓴다 */
export function drawNote2(color) {
  const { w, h } = BOARD_AT.note, p = paper(w, h), [face, ink] = PAPER[color] || PAPER.butter; p.rect(1, 2, w - 1, h - 2, '#cfcfcf'); p.rect(0, 1, w - 1, h - 2, face); p.rect(0, h - 2, w - 1, 1, mix(face, ink, 0.16));
  p.map(w / 2 - 3, 0, ['.###.', '#####', '#####', '.###.'], '#2b2b2b'); p.rect(w / 2 - 2, 1, 1, 1, '#9b9b9b'); return p;
}
export function drawIntroRoom(w) {
  const p = paper(ROOM.w, ROOM.h, ROOM.ox, ROOM.oy), x0 = 200 - Math.floor(w / 2), l = x0 + 11, r = x0 + w - 11, wide = r - l; bricks(p);
  p.rect(l - 5, -78, wide + 10, ROOM.h, '#4a4a4a'); p.rect(l, -73, wide, 185, '#e9e9e9');
  const many = Math.round(wide / 88), lamp = i => Math.round(l + wide * (i + 0.5) / many), half = wide / many / 2;
  for (let i = 0; i < many; i++) for (let d = -Math.ceil(half); d <= half; d++) { const x = lamp(i) + d; if (x >= l && x < r) p.rect(x, -73, 1, Math.round(16 + (d / half) ** 2 * 34), '#dadada'); }   // 조명이 비추지 못하는 벽의 위쪽
  p.rect(l, -67, wide, 2, '#3a3a3a'); for (let i = 0; i < many; i++) { const x = lamp(i); p.rect(x - 1, -65, 2, 2, '#6f6f6f'); p.rect(x - 4, -63, 8, 6, '#262626'); p.rect(x - 3, -57, 6, 2, '#ffffff'); }   // 레일 조명
  p.rect(l, -41, wide, 1, '#fbfbfb'); p.rect(l, -40, wide, 1, '#a9a9a9'); p.rect(l, 106, wide, 6, '#bdbdbd'); p.rect(l, 106, wide, 1, '#d3d3d3');                                    // 액자를 거는 몰딩과 걸레받이
  planks(p, l, 112, ROOM.w, '#d6d6d6', '#c8c8c8');
  for (let i = 0; i < many; i++) for (let y = 116; y < 146; y++) { const n = Math.round(half * 0.8 * Math.sqrt(1 - ((y - 131) / 15.5) ** 2)); for (let x = Math.max(l, lamp(i) - n); x < Math.min(r, lamp(i) + n); x++) p.rect(x, y, 1, 1, p.data[(y + ROOM.oy) * ROOM.w + x + ROOM.ox] === 0xc8c8c8 ? '#d2d2d2' : '#dfdfdf'); }   // 바닥에 비친 조명
  p.rect(l + 30, 154, ROOM.w, 50, '#b0b0b0'); p.rect(l + 32, 156, ROOM.w, 46, '#cacaca'); p.rect(l + 35, 159, ROOM.w, 40, '#bfbfbf'); for (let y = 155; y < 203; y += 3) p.rect(l + 26, y, 4, 1, '#c3c3c3');   // 긴 깔개
  for (let i = 0, n = Math.max(1, Math.round(w / 400)); i < n; i++) { const x = Math.round(x0 + w * (i + 0.5) / n) - 38; p.rect(x, 247, 76, 6, '#2b2b2b'); p.rect(x + 1, 247, 74, 2, '#6a6a6a'); for (const a of [5, 68]) p.rect(x + a, 253, 3, 11, '#4a4a4a'); p.rect(x + 8, 257, 60, 1, '#8d8d8d'); p.rect(x + 2, 264, 72, 1, '#c0c0c0'); }   // 걸어 다니는 데보다 앞에 놓은 긴 의자
  p.rect(l + 5, 98, 11, 14, '#8a8a8a'); p.rect(l + 4, 97, 13, 3, '#6f6f6f'); p.rect(l + 6, 111, 9, 1, '#5a5a5a'); p.rect(l + 11, 82, 1, 15, '#4a4a4a'); for (const [a, b, m, c] of [[10, 78, ['.#.', '###', '###', '###'], '#4a4a4a'], [3, 84, ['##....', '####..', '.####.', '..####', '...###', '....##', '.....#', '.....#'], '#5a5a5a'], [12, 82, ['....##', '..####', '.####.', '####..', '###...', '##....', '#.....'], '#6a6a6a'], [4, 91, ['.##...', '####..', '..###.', '...###', '.....#'], '#6a6a6a'], [12, 90, ['...##.', '.#####', '####..', '##....'], '#4a4a4a']]) p.map(l + a, b, m, c);   // 화분
  way(p, l, -1, -78, rect => { for (const d of [20, 58]) { rect(d, 40, 26, 48, '#3a3f42'); rect(d + 2, 42, 22, 38, '#ffffff'); rect(d + 8, 50, 10, 28, '#8d8d8d'); } });   // 냉동 창고의 캡슐
  way(p, r, 1, -78, rect => { for (const [d, y, c] of [[22, 34, '#ffffff'], [44, 38, '#dcdcdc'], [24, 62, '#dcdcdc'], [47, 65, '#ffffff']]) rect(d, y, 18, 20, c); });                       // 게시판의 쪽지
  return p;
}
/* 액자에 든 한 사람. frame은 가만히 선 그림이고 머리와 어깨만 쓴다. 모자가 높으면 그만큼 내려서 자르지 않고, 넓은 머리는 안쪽 종이를 살짝 넘긴다. 자기소개를 적은 사람은 액자 귀퉁이에 카드가 꽂혀 있다 */
export function drawPortrait(frame, card) {
  const { w, h } = INTRO_AT.frame, p = paper(w, h), low = h - 4, top = boundsOf(frame)[1], neck = low - frame.oy - 20, up = Math.min(neck, Math.max(neck - 4, 1 - top)), left = frame.ox - 5;
  p.rect(0, 0, w, h, '#2b2b2b'); p.rect(1, 1, w - 2, h - 2, '#f4f4f4'); p.rect(3, 3, w - 6, h - 6, '#cfcfcf');
  for (let y = 1; y <= low; y++) { const r = y - up, cut = r - frame.oy > 20 ? 3 : 1; for (let x = cut; r >= 0 && x < w - cut; x++) { const v = frame.data[r * frame.w + x + left]; if (v >= 0) p.data[y * w + x] = v; } }
  if (card) { p.rect(w - 12, h - 9, 11, 8, '#2b2b2b'); p.rect(w - 11, h - 8, 10, 7, '#ffffff'); p.rect(w - 9, h - 6, 6, 1, '#8a8a8a'); p.rect(w - 9, h - 4, 4, 1, '#8a8a8a'); }
  return p;
}
/* ---------------- 냉동 창고 ----------------
   기수마다 선반 하나씩, 캡슐에 한 사람씩 얼어 있다. 푸른 것은 얼음뿐이다. 방은 폭 120칸의 무늬를 되풀이해서 사람 수만큼 왼쪽으로 길어진다 */
export const ICE_AT = { rows: [-56, -2, 52], pod: { w: 34, h: 41 }, shelf: 13, top: -72, tile: { from: 30, w: 120 } }, COLD = '#a4d8ee';
/* 얼린다. 색은 남기고 얼음 빛을 섞는다 */
export const freeze = (art, much = 0.52) => ({ ...art, data: art.data.map(v => (v < 0 ? v : num(mix(colorText(v), COLD, much)))) });
const TINY = { V: ['#.#', '#.#', '#.#', '#.#', '.#.'], G: ['###', '#..', '#.#', '#.#', '###'], B: ['##.', '#.#', '##.', '#.#', '##.'], D: ['##.', '#.#', '#.#', '#.#', '##.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], E: ['###', '#..', '##.', '#..', '###'], '/': ['..#', '..#', '.#.', '#..', '#..'] };
const WHO = ['.#####.', '##...##', '##...##', '.....##', '....##.', '...##..', '...##..', '.......', '...##..', '...##..'];
/* 캡슐 하나. frame은 그 사람의 가만히 선 그림이고, 누구인지 모르면 그림자에 물음표를 쓴다. 발은 서리에 묻혀 있다. 소개를 적은 사람은 소개 방의 액자처럼 귀퉁이에 카드가 꽂혀 있다 */
export function drawPod(frame, { part = '', unknown = false, card = false, seed = 0 } = {}) {
  const { w, h } = ICE_AT.pod, p = paper(w, h), cold = unknown ? null : freeze(frame), top = boundsOf(frame)[1], down = 6 - top, left = frame.ox + COLS / 2 - w / 2;
  p.rect(1, 0, w - 2, h, '#363b3e'); p.rect(0, 1, w, h - 1, '#363b3e'); p.rect(2, 2, w - 4, 31, '#d6eef8'); p.rect(2, 2, w - 4, 1, '#f4fbfe');
  for (let y = 3; y < 33; y++) for (let x = 2; x < w - 2; x++) { const v = frame.data[(y - down) * frame.w + x + left]; if (y >= down && v >= 0) p.rect(x, y, 1, 1, unknown ? '#97cbe2' : colorText(cold.data[(y - down) * frame.w + x + left])); }
  if (unknown) p.map(w / 2 - 4, 14, WHO, '#ffffff');
  for (let x = 2; x < w - 2; x++) { const n = (seed >>> x % 13) % 3 + (x % 5 ? 2 : 3); p.rect(x, 33 - n, 1, n, '#f2fafd'); if (((seed >>> x % 11) + x) % 4 === 0) p.rect(x, 3, 1, 1 + (seed >>> x % 7) % 3, '#f2fafd'); }        // 발밑에 쌓인 서리와 위에 낀 성에
  for (const [x, y, n] of [[4, 20, 9], [7, 13, 5], [w - 6, 27, 6]]) for (let i = 0; i < n; i++) p.rect(x + (i >> 1), y - i, 1, 1, '#ffffff');                                                                                             // 유리에 비친 빛
  p.rect(2, 33, w - 4, 1, '#22272a'); p.rect(2, 34, w - 4, 1, '#596165'); const l = [...String(part)].filter(c => TINY[c]).slice(0, 3); l.forEach((c, i) => p.map(w / 2 - l.length * 2 + i * 4, 35, TINY[c], '#ffffff'));
  if (card) { p.rect(w - 12, h - 9, 11, 8, '#22272a'); p.rect(w - 11, h - 8, 10, 7, '#ffffff'); p.rect(w - 9, h - 6, 6, 1, '#8a8a8a'); p.rect(w - 9, h - 4, 4, 1, '#8a8a8a'); }
  return p;
}
/* 한 기수의 선반. 캡슐은 따로 얹고, 이름은 턱에 쓴다. 왼쪽 위의 점은 선반의 왼쪽 끝과 ICE_AT.top이다 */
export function drawShelf(w) {
  const A = ICE_AT, p = paper(w + 8, 112 - A.top); p.rect(0, 16, w + 8, 112 - A.top - 16, '#b9c1c5'); for (let x = 12; x < w + 4; x += 8) p.rect(x, 16, 1, 112 - A.top - 22, '#b0b8bc');
  for (const y of A.rows) { const at = y - A.top + A.pod.h; p.rect(0, at, w + 8, A.shelf, '#eef1f2'); p.rect(0, at, w + 8, 1, '#ffffff'); p.rect(0, at + A.shelf - 1, w + 8, 1, '#8d969b'); }
  for (const x of [0, w + 5]) { p.rect(x, 14, 3, 112 - A.top - 14, '#6b7479'); p.rect(x, 14, 1, 112 - A.top - 14, '#8b9499'); } p.rect(0, 14, w + 8, 2, '#6b7479'); p.rect(0, 112 - A.top - 6, w + 8, 1, '#8d969b'); return p;
}
export function drawIceRoom() {
  const p = paper(ROOM.w, ROOM.h, ROOM.ox, ROOM.oy), l = -79, r = 479, wide = r - l, L = -ROOM.ox; bricks(p); const mod = (x, n) => (x % n + n) % n;
  p.rect(l - 5, -93, wide + 10, ROOM.h, '#4a4a4a'); p.rect(l, -88, wide, 200, '#dfe3e5'); for (let x = l; x < r; x++) { if (mod(x, 40) === 30) { p.rect(x, -88, 1, 194, '#ccd2d5'); p.rect(x + 1, -88, 1, 194, '#eceff0'); } }
  for (let x = l; x < r; x++) { const k = mod(x - 30, 120), n = [5, 3, 2, 4, 7, 3, 2, 1, 3, 5, 9, 4, 2, 2, 3][k % 15] + (k % 7 === 3 ? 3 : 0); p.rect(x, -88, 1, n, '#fafcfd'); if (k % 15 === 10) p.rect(x, -88, 1, n + 3, '#fafcfd'); }                          // 천장에 매달린 고드름
  for (let x = -30; x < r; x += 120) { tube(p, x - 35 + 60, -88); }
  p.rect(l, 106, wide, 6, '#aab1b5'); p.rect(l, 106, wide, 1, '#c3cacd');
  p.rect(L, 112, ROOM.w, ROOM.h, '#e3e8ea'); for (let y = 112, i = 0; y < ROOM.h; y += 24, i++) { p.rect(L, y, ROOM.w, 1, '#d3d9dc'); for (let x = L; x < L + ROOM.w; x++) if (mod(x - 30 - i % 2 * 30, 60) === 0) p.rect(x, y, 1, 24, '#d3d9dc'); }
  for (let y = 0; y < 14; y++) for (let x = L + y % 2; x < L + ROOM.w; x += 2) if (y < 5 + [2, 5, 7, 6, 3, 1, 0, 3, 6, 8, 5, 2][Math.floor(mod(x - 30, 120) / 10)]) p.rect(x, 113 + y, 1, 1, '#f3f7f8');                                                                 // 선반 밑으로 흘러내린 냉기
  for (let y = 0; y < 400; y += 72) for (const [a, b, n] of [[14, 40, 13], [18, 42, 8], [77, 21, 16], [101, 62, 10], [55, 70, 7]]) for (let x = L; x < L + ROOM.w; x++) if (mod(x - 30, 120) === a + y % 5) for (let i = 0; i < n; i++) p.rect(x + i, 118 + y + b - (i >> 1), 1, 1, '#f1f5f6');   // 바닥의 긁힌 자국
  p.rect(l + 7, 24, 40, 40, '#8d969b'); p.rect(l + 8, 25, 38, 38, '#c3cacd'); for (let b = 0; b < 32; b++) for (let a = 0; a < 32; a++) { const d = Math.hypot(a - 15.5, b - 15.5), t = Math.atan2(b - 15.5, a - 15.5); if (d < 16) p.rect(l + 11 + a, 28 + b, 1, 1, d < 3 ? '#eceff0' : d > 14.6 ? '#59616a' : Math.sin(t * 4 + d / 5) > 0.1 ? '#7a8388' : '#4a5156'); } for (let i = 0; i < 9; i++) p.rect(l + 10 + i * 4, 64, 2, 3 + i * 5 % 7, '#fafcfd');   // 맨 안쪽의 냉각기
  way(p, r, 1, -93, rect => { for (const [d, y] of [[24, 26], [62, 26], [24, 64], [62, 64]]) { rect(d, y, 26, 26, '#2b2b2b'); rect(d + 1, y + 1, 24, 24, '#f4f4f4'); rect(d + 4, y + 4, 18, 18, '#a9a9a9'); } });   // 소개 방의 액자
  return p;
}
/* 창에 크게 띄우는 얼음 한 덩이. 크기는 캐릭터 한 장과 같다. awake면 눈을 떴다 */
export function drawIce(frame, { unknown = false } = {}) {
  const { w, h, ox, oy } = frame, p = paper(w, h), cold = unknown ? null : freeze(frame, 0.42), low = oy + ROWS + 2;
  p.rect(4, 7, w - 8, low - 7, '#8cc6e0'); p.rect(3, 8, w - 6, low - 9, '#8cc6e0'); p.rect(4, 8, w - 8, low - 9, '#d6eef8'); p.rect(5, 8, w - 10, 1, '#f4fbfe');
  for (let i = 0; i < p.data.length; i++) { const v = frame.data[i], x = i % w, y = Math.floor(i / w); if (v >= 0 && x > 3 && x < w - 4 && y > 7 && y < low - 1) p.data[i] = unknown ? 0x97cbe2 : cold.data[i]; }
  if (unknown) p.map(ox + COLS / 2 - 7, oy + 6, WHO, '#ffffff', 2);
  for (const [x, y, n] of [[7, 28, 16], [11, 20, 8], [w - 14, low - 4, 12]]) for (let i = 0; i < n; i++) p.rect(x + (i >> 1), y - i, 1, 1, '#ffffff'); for (let x = 5; x < w - 5; x++) { const n = [2, 3, 3, 4, 3, 2, 2, 3, 5, 4, 3][x % 11]; p.rect(x, low - 1 - n, 1, n, '#f2fafd'); } return p;
}
/* 고른 물건에 두르는 한 칸짜리 테두리. 그림보다 사방으로 한 칸 크고 속은 비어 있다 */
export function edge(art, ink = INK) {
  const p = paper(art.w + 2, art.h + 2), solid = (x, y) => x >= 0 && y >= 0 && x < art.w && y < art.h && art.data[y * art.w + x] >= 0;
  for (let y = -1; y <= art.h; y++) for (let x = -1; x <= art.w; x++) if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) p.rect(x + 1, y + 1, 1, 1, ink); return p;
}
/* 그림에서 실제로 칠해진 데: [왼쪽, 위, 오른쪽, 아래] */
export function boundsOf(art) { let l = art.w, t = art.h, r = -1, b = -1; art.data.forEach((v, i) => { if (v < 0) return; const x = i % art.w, y = Math.floor(i / art.w); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }); return [l, t, r, b]; }

/* ---------------- 손으로 치기 ----------------
   연주하는 열여섯 장에서 골라 쓴다. 친 순간에는 때리는 장, 그 뒤에는 손을 들고 다음을 기다리는 장이다 */
export function strikeFrame(part, note, hit) {
  if (part === 'drum') return hit ? [1, 2, 0, 15][note % 4] : 1; note = Math.min(7, Math.floor(note * 8 / 13));   // 건반 열셋을 여덟 자리에 나눈다
  if (part === 'guitar') return hit ? (note > 5 ? 15 : 1) : 0;
  if (part === 'bass') return (note >> 1) * 4 + (hit ? 1 : 0);
  if (part === 'keys') return hit ? [1, 1, 3, 3, 8, 8, 10, 10][note] : note < 4 ? 0 : 9;
  return note < 4 ? (hit ? 9 : 11) : hit ? 1 : 7;                    // 노래는 소리가 나는 동안 입을 벌린다
}
/* 드럼의 북이 있는 데. 발끝에서 잰 칸으로 [킥 0 · 스네어 1 · 하이햇 2 · 크래시 3, 왼쪽, 위, 오른쪽, 아래]. 큰 북 옆의 북은 소리가 가까운 것으로 친다 */
const KIT_AT = [[0, -7, -9, 15, 1], [1, -16, -9, -8, 1], [1, -8, -13, 6, -10], [2, -21, -16, -12, -10], [3, 10, -21, 20, -10]];
export const PIECE = [[0, -5], [-12, -9], [-17, -13], [15, -18]];                                 // 북마다 소리가 튀어나오는 데
/* 들고 있는 악기의 몇 번째를 눌렀나. x, y는 발끝에서 잰 칸이다. 드럼은 누른 북이, 나머지는 왼쪽부터 몇 번째 흰 건반인지다. 머리나 악기 밖이면 -1 */
export function noteOn(part, x, y, flip, pad = 1) {
  if (Math.abs(x) < 10 && y < -15 || y > 1 + pad) return -1;
  if (part !== 'drum') return Math.abs(x) <= 13 + pad && y >= -17 ? Math.max(0, Math.min(7, Math.floor((x + 13) / 26 * 8))) : -1;
  const far = ([, l, t, r, b]) => Math.max(l - (flip ? -x : x), (flip ? -x : x) - r, t - y, y - b, 0), [best] = [...KIT_AT].sort((a, b) => far(a) - far(b)); return far(best) <= pad ? best[0] : -1;
}
/* 연주할 때 떠오르는 음표 */
export const NOTES = [['.##', '.#.', '.#.', '##.', '##.'], ['.####', '.#..#', '.#..#', '##.##', '##.##']];
export function drawNote(i) { const m = NOTES[i % NOTES.length], p = paper(m[0].length + 2, m.length + 2); for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) p.map(x, y, m, '#ffffff'); p.map(1, 1, m, '#141414'); return p; }
export function drawShadow(w = 18) { const p = paper(w, 5); for (let y = 0; y < 5; y++) { const r = Math.round(w / 2 * Math.sqrt(1 - ((y - 2) / 2.6) ** 2)); p.rect(w / 2 - r, y, r * 2, 1, '#000000'); } return p; }

/* ---------------- 직접 그린 것 ----------------
   소품, 포스터, 악기를 한 줄로 적는다: 1;32x32;pal=c8322b-ffffff;px=…
   px는 왼쪽 위부터 색 번호 한 글자씩이고('-'는 빈 칸), 같은 칸이 이어지면 뒤에 대문자로 몇 칸 더인지 적는다(A=1 … Z=26, 겹치면 더한다) */
export const OWN = { x: -6, y: 0, w: 36, h: 32 };          // 악기를 그리는 판. 몸의 칸에 맞춘 자리다
export const SIZES = [16, 24, 32, 48], MAX_SIDE = 48, ART_TEXT = 4000;
export function formatArt({ w, h, data }) {
  const pal = [], px = []; let was = null, run = 0;
  const flush = () => { if (was === null) return; px.push(was); while (run > 0) { const k = Math.min(26, run); px.push(String.fromCharCode(64 + k)); run -= k; } };
  for (let i = 0; i < w * h; i++) {
    let ch = '-'; if (data[i] >= 0) { let k = pal.indexOf(data[i]); if (k < 0 && pal.length < MAX_COLORS) k = pal.push(data[i]) - 1; ch = k < 0 ? DIGITS[nearest(pal, data[i])] : DIGITS[k]; }
    if (ch === was) run++; else { flush(); was = ch; run = 0; }
  }
  flush(); return `1;${w}x${h};pal=${pal.map(v => colorText(v).slice(1)).join('-')};px=${px.join('')}`;
}
const nearest = (pal, v) => { let best = 0, far = Infinity; pal.forEach((c, i) => { const d = [16, 8, 0].reduce((a, k) => a + ((c >> k & 255) - (v >> k & 255)) ** 2, 0); if (d < far) { far = d; best = i; } }); return best; };
export function parseArt(text) {
  const m = typeof text === 'string' && text.length <= ART_TEXT && /^1;([0-9]+)x([0-9]+);pal=([0-9a-f-]*);px=([0-9a-zA-Z-]*)$/.exec(text); if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]); if (!(w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE)) return null;
  const pal = m[3].split('-').filter(c => /^[0-9a-f]{6}$/.test(c)).map(c => parseInt(c, 16)), data = new Int32Array(w * h).fill(-1); let i = 0, now = -1;
  for (const ch of m[4]) { if (ch >= 'A' && ch <= 'Z') { for (let k = ch.charCodeAt(0) - 64; k > 0 && i < data.length; k--) data[i++] = now; continue; } now = ch === '-' ? -1 : pal[DIGITS.indexOf(ch)] ?? -1; if (i < data.length) data[i++] = now; }
  return { w, h, data };
}
export const blank = art => !art || art.data.every(v => v < 0);
/* 빈 테두리를 잘라 낸다. 놓았을 때 발밑이 바닥에 닿고, 눌러지는 자리도 그림과 같아진다 */
export function trim(art) {
  let l = art.w, r = -1, t = art.h, b = -1; art.data.forEach((v, i) => { if (v < 0) return; const x = i % art.w, y = Math.floor(i / art.w); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); });
  if (r < 0) return art; const w = r - l + 1, h = b - t + 1, data = new Int32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = art.data[(y + t) * art.w + x + l]; return { w, h, data };
}

/* ---------------- 처음부터 있는 소품 ----------------
   놓으면 사본이 만들어져서, 직접 그린 것처럼 고칠 수 있다 */
const PAL = { k: '#17141c', w: '#fbfaf6', g: '#a9adb8', G: '#6d7180', r: '#d8453c', R: '#9c2b2b', y: '#f2c230', Y: '#b97f1c', o: '#e9762b', b: '#3b62c4', B: '#28438a', c: '#4fb8c4', n: '#8a5228', N: '#5b3418', p: '#ff6fa8', v: '#7a4cc0', e: '#2f9a5c', E: '#1f6b3f', s: '#f6c9a2', t: '#f3ead2' };
const STOCK = [
  ['소파', ['..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk..', '.krrrrrrrrrrrrrrrrrrrrrrrrrrrrrrk.', '.krrrrrrrrrrrrrrkkrrrrrrrrrrrrrrk.', '.krrrrRrrrrrRrrrkkrrrRrrrrrRrrrrk.', '.krrrrrrrrrrrrrrkkrrrrrrrrrrrrrrk.', 'kkkkrrrrrrrrrrrrkkrrrrrrrrrrrrkkkk', 'krrrkrrrrrrrrrrrkkrrrrrrrrrrrkrrrk', 'krrrkkkkkkkkkkkkkkkkkkkkkkkkkkrrrk', 'krrrkrrrrrrrrrrrkkrrrrrrrrrrrkrrrk', 'krrrkrrrrrrrrrrrkkrrrrrrrrrrrkrrrk', 'krrrkkkkkkkkkkkkkkkkkkkkkkkkkkrrrk', 'kRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRk', 'kRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRk', '.kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.', '..kk..........................kk..']],
  ['앰프', ['kkkkkkkkkkkkkkkkkkkkkk', 'kGGGGGGGGGGGGGGGGGGGGk', 'kGyyyyyyyyyyyyyyyyyyGk', 'kGykyykyykyykyykyyrrGk', 'kGyyyyyyyyyyyyyyyyyyGk', 'kkkkkkkkkkkkkkkkkkkkkk', 'kwwwwwwwwwwwwwwwwwwwwk', 'kwGkGkGkGkGkGkGkGkGkwk', 'kwkGkGkGkGkGkGkGkGkGwk', 'kwGkGkwwwwwwwwGkGkGkwk', 'kwkGkGkGkGkGkGkGkGkGwk', 'kwGkGkGkGkGkGkGkGkGkwk', 'kwkGkGkGkGkGkGkGkGkGwk', 'kwGkGkGkGkGkGkGkGkGkwk', 'kwwwwwwwwwwwwwwwwwwwwk', 'kkkkkkkkkkkkkkkkkkkkkk', '.kk................kk.']],
  ['피자', ['....kkkkkkkkkk....', '..kkttttttttttkk..', '.kttyyyyyyyyyyttk.', 'kttyyrryyyyrryyttk', 'ktyyyrryyeyrryyytk', 'ktyyyyyyyyyyyyyytk', 'ktyyeyyrryyyyeyytk', 'kttyyyyrryyyyyyttk', '.kttyyyyyyrryyttk.', '..kkttttttrrttkk..', '....kkkkkkkkkk....']],
  ['콜라', ['..kkkkkk..', '.kggggggk.', 'kgGGkkGGgk', 'krrrrrrrrk', 'krwrrrrRrk', 'krwrrwwRrk', 'krwrwwrRrk', 'krwwwrrRrk', 'krwwrrrRrk', 'krwrrrrRrk', 'krwrrrwRrk', 'krrrrrrrrk', 'kgGGGGGGgk', '.kggggggk.', '..kkkkkk..']],
  ['트로피', ['.kkkkkkkkkkkk.', 'kkyywyyyyyyykk', 'kykywyyyyyykyk', 'kykywyyyyyykyk', 'kykywyyyyyykyk', '.kkyywyyyyykk.', '...kyywyyyk...', '....kyyyyk....', '.....kyyk.....', '.....kyyk.....', '....kyyyyk....', '...kNNNNNNk...', '...kNNyyNNk...', '...kkkkkkkk...']],
  ['화분', ['......k.k.....', '....kkekek....', '...keekeeekk..', '.kkekeeekeeek.', 'keeekeekeeekk.', '.kkeekEkeekeek', '...kekEkkeeekk', '....kkEkkkkk..', '...kkkEkkkkk..', '...knnnnnnnk..', '...kNNNNNNNk..', '....knnnnnk...', '....knnnnnk...', '.....kkkkk....']],
  ['강아지', ['..kk....kk....', '.knnkkkknnk...', '.knnttttnnk...', '.knttttttnk.kk', '..ktkttktk.knk', '..ktttkttk.knk', '..kttpptkkknk.', '...kkkkkttttk.', '...ktttttttk..', '...ktttttttk..', '...ktkkkktk...', '...kk....kk...']],
  ['통기타', ['.......kkk........', '.......knk........', '......kknkk.......', '......kknkk.......', '.......knk........', '.......knk........', '.......knk........', '.......knk........', '.......knk........', '....kkkknkkkk.....', '...kooooknooook...', '...koooooooooook..', '....kooooooook....', '...koookkkkooook..', '..kooookkkkoooook.', '..kooookkkkoooook.', '..koooookkoooooook', '..koooooooooooook.', '..koookkkkkkooook.', '...koooooooooook..', '....kkkkkkkkkkk...']],
  ['스케이트보드', ['kk..................kk', 'krkkkkkkkkkkkkkkkkkkrk', '.krrryrrrryrrrryrrrrk.', '..kkkkkkkkkkkkkkkkkk..', '...kwwk........kwwk...', '...kwwk........kwwk...', '....kk..........kk....']],
  ['공연 포스터', ['kkkkkkkkkkkkkkkkkk', 'kyyyyyyyyyyyyyyyyk', 'kykyyykykykykkkyyk', 'kykyyykykykykyyyyk', 'kykyyykykykykkyyyk', 'kykyyykykykykyyyyk', 'kykkkykyykyykkkyyk', 'kyyyyyyyyyyyyyyyyk', 'kyyyyyyykkyyyyyyyk', 'kyyyyyykkyyyyyyyyk', 'kyyyyykkyyyyyyyyyk', 'kyyyykkkkkkyyyyyyk', 'kyyyyyyykkyyyyyyyk', 'kyyyyyykkyyyyyyyyk', 'kyyyyykkyyyyyyyyyk', 'kyyyyykyyyyyyyyyyk', 'kyyyyyyyyyyyyyyyyk', 'krrrrrrrrrrrrrrrrk', 'krwrwwrwrwwrwrwwrk', 'krrrrrrrrrrrrrrrrk', 'kkkkkkkkkkkkkkkkkk']],
  ['네온 사인', ['..pppppppppppppppppppp..', '.p....................p.', 'p..ccc..ccc..ccc..c.c..p', 'p..c.c..c.c..c....c.c..p', 'p..cc...c.c..c....cc...p', 'p..c.c..c.c..c....c.c..p', 'p..c.c..ccc..ccc..c.c..p', '.p....................p.', '..pppppppppppppppppppp..']],
  ['교통콘', ['......kk......', '.....kook.....', '.....kook.....', '....kwwwwk....', '....kwwwwk....', '...kooooook...', '...kooooook...', '..kwwwwwwwwk..', '..kwwwwwwwwk..', '.kooooooooook.', 'kkkkkkkkkkkkkk', 'kooooooooooook', 'kkkkkkkkkkkkkk']],
];
export const STARTERS = STOCK.map(([name, rows]) => { const w = Math.max(...rows.map(r => r.length)), p = paper(w, rows.length); rows.forEach((t, r) => [...t].forEach((ch, i) => { if (PAL[ch]) p.rect(i, r, 1, 1, PAL[ch]); })); return { name, art: { w: p.w, h: p.h, data: p.data } }; });
/* 미러볼. i를 바꾸면 반짝이는 조각이 옆으로 돈다 */
export function drawBall(i) {
  const p = paper(19, 21); p.rect(8, 0, 3, 2, '#2b2b2b');
  for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) { const dx = x - 8, dy = y - 8, far = Math.hypot(dx, dy); if (far > 8.4) continue; const wide = Math.sqrt(Math.max(1, 70 - dy * dy)), col = Math.floor((Math.asin(Math.max(-1, Math.min(1, dx / wide))) / Math.PI + 0.5) * 9 + i / 2), row = Math.floor(y / 3), h = (col * 7 + row * 13 + (col * row) % 5) % 11, lit = dx + dy < 1; p.rect(1 + x, 2 + y, 1, 1, far > 7.4 ? '#3a3d45' : h < 2 ? '#ffffff' : h < 5 ? (lit ? '#dfe5ee' : '#aab2c0') : h < 8 ? (lit ? '#b9c2d0' : '#838b9b') : lit ? '#959eae' : '#666d7c'); }
  return p;
}
export function drawPuff(d) { const p = paper(d, d), r = d / 2; for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) { const far = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r; if (far < 0.72 || far < 1 && (x + y) % 2) p.rect(x, y, 1, 1, '#ffffff'); } return p; }
