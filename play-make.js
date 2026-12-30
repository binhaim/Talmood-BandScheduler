// 놀이터의 만들기 창: 캐릭터 꾸미기, 직접 찍기, 소품과 악기 그리기, 곡 만들기, 우리가 만든 것.
// 여기서는 고르고 그리는 일만 한다. 저장은 cb.save로 넘기고, 되돌리기도 그쪽이 맡는다.
import * as Art from './play-art.js?v=2026123109';
import * as Sound from './play-sound.js?v=2026123109';
import { bestKey, formatPut, hash } from './play-core.js?v=2026123109';
import { esc, still, toCanvas, songById } from './play-ui.js?v=2026123109';

const TABS = [['base', '기본'], ['hair', '머리'], ['face', '얼굴'], ['hat', '모자'], ['top', '옷'], ['legs', '하의'], ['inst', '악기'], ['dots', '직접 찍기']];
/* 탭마다 고르는 것: [부위, 이름, [[색 자리, 이름, 색 묶음]]] */
const PICK = {
  hair: [['hair', '머리 모양', [['hairC', '머리 색', 'hair']]]],
  face: [['eyes', '눈'], ['mouth', '입'], ['face', '분장', [['faceC', '분장 색', 'wear']]]],
  hat: [['hat', '모자', [['hatC', '모자 색', 'wear']]], ['neck', '목', [['faceC', '스카프 색', 'wear']]]],
  top: [['top', '윗옷', [['topC', '옷 색', 'wear'], ['topD', '', 'wear']]]],
  legs: [['legs', '아래옷', [['legsC', '아래옷 색', 'wear']]], ['shoes', '신발', [['shoesC', '신발 색', 'wear']]]],
};
const INSTS = [['none', 'x', '맨손'], ['guitar', 's', '스트랫 기타'], ['guitar', 'v', '플라잉 V'], ['guitar', 'lp', '레스폴 기타'], ['bass', 'j', '재즈 베이스'], ['bass', 'hof', '바이올린 베이스'], ['drum', 'kit', '드럼 세트'], ['mic', 'hand', '손 마이크'], ['mic', 'stand', '스탠드 마이크'], ['keys', 'synth', '신시사이저'], ['keys', 'keytar', '키타']];
/* 작은 그림에 담을 자리: 몸의 칸으로 [왼쪽, 위, 폭, 높이, 몇 배] */
const CROP = { hair: [-3, -5, 30, 27, 2], hat: [-3, -9, 30, 31, 2], eyes: [3, 5, 18, 14, 3], mouth: [3, 5, 18, 14, 3], face: [2, 3, 20, 16, 3], neck: [2, 11, 20, 16, 3], top: [1, 13, 22, 17, 3], legs: [2, 22, 20, 12, 3], shoes: [2, 24, 20, 10, 3], inst: [-9, -6, 43, 41, 2], all: [-5, -8, 34, 42, 2] };
const PALETTE = ['#17141c', '#4b4a55', '#8d8f99', '#c9ccd4', '#fbfaf6', '#9c2b2b', '#d8453c', '#ff7a5c', '#e9762b', '#f2c230', '#ffe58a', '#1f6b3f', '#2f9a5c', '#8fd06a', '#28438a', '#3b62c4', '#4fb8c4', '#a9def0', '#5a2e91', '#a56bff', '#ff6fa8', '#8a5228', '#f6c9a2'];
const ACTS = [['idle', '가만히'], ['walk', '걷기'], ['play', '연주']], TOOLS = [['pen', '연필'], ['wipe', '지우개'], ['fill', '채우기'], ['pick', '색 집기']];
const MANY = 120;
const KIND = { prop: '소품', inst: '악기', song: '곡', look: '템플릿' };
/* 곡 만들기 */
const PARTS = [['drum', '드럼'], ['bass', '베이스'], ['guitar', '기타'], ['keys', '키보드'], ['voice', '보컬']], DRUMS = [['crash', '크래시'], ['hat', '하이햇'], ['snare', '스네어'], ['kick', '킥']], STEPS = Sound.MAX_STEPS, ALL = { drum: 1, bass: 1, guitar: 1, keys: 1, mic: 1 };
const SCALES = [['minor', '마이너', [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]], ['major', '메이저', [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]], ['all', '모든 음', Array.from({ length: 25 }, (_, i) => i)]];
const NOTE = '0123456789abcdefghijklmnopqrstuvwxyz', NAMES = Sound.NAMES;

/* ---------------- 그림판의 규칙 ---------------- */
const board = (w, h) => ({ w, h, data: new Int32Array(w * h).fill(-1) });
/* 그림을 정사각형 판의 바닥 가운데에 옮겨 놓는다 */
export function onto(art, size) {
  const t = Art.trim(art), out = board(size, size), dx = Math.floor((size - t.w) / 2), dy = size - t.h;
  t.data.forEach((v, i) => { const x = i % t.w + dx, y = Math.floor(i / t.w) + dy; if (v >= 0 && x >= 0 && y >= 0 && x < size && y < size) out.data[y * size + x] = v; }); return out;
}
export const settle = art => { const t = Art.trim(art); return onto(art, Art.SIZES.find(s => s >= Math.max(t.w, t.h)) || Art.MAX_SIDE); };
const num = c => parseInt(c.slice(1), 16);
/* 캐릭터와 그림은 저장하는 모양이 다르다. 판은 이 두 벌의 법으로 똑같이 다룬다.
   캐릭터에서 지우개는 두 가지로 쓰인다: 찍은 칸이면 원래대로 돌리고, 원래 있던 칸이면 뚫는다. 첫 칸이 정한다 */
export const BOARDS = {
  look: { size: () => [Art.COLS, Art.ROWS], seen: Art.drawFlat, copy: l => ({ ...l, dots: { ...l.dots } }), put(l, i, c) { l.dots[i] = c; }, mode: (l, i) => (l.dots[i] ? 'back' : 'hole'), wipe(l, i, mode, seen) { if (mode === 'back') delete l.dots[i]; else if (!l.dots[i] && seen[i] >= 0) l.dots[i] = '-'; }, used: l => new Set(Object.values(l.dots).filter(c => c !== '-')), clear: l => ({ ...l, dots: {} }) },
  art: { size: a => [a.w, a.h], seen: a => a.data, copy: a => ({ ...a, data: a.data.slice() }), put(a, i, c) { a.data[i] = num(c); }, mode: () => '', wipe(a, i) { a.data[i] = -1; }, used: a => new Set([...a.data].filter(v => v >= 0).map(Art.colorText)), clear: a => ({ ...a, data: a.data.slice().fill(-1) }) },
};
/* 이어진 같은 색 칸들. 테두리에 닿은 빈 곳이면 edge */
export function region(seen, w, h, from) {
  const want = seen[from], out = [], done = new Uint8Array(w * h), todo = [from]; let edge = false; done[from] = 1;
  while (todo.length) { const i = todo.pop(), x = i % w, y = Math.floor(i / w); out.push(i); if (!x || !y || x === w - 1 || y === h - 1) edge = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + a, ny = y + b, k = ny * w + nx; if (nx >= 0 && ny >= 0 && nx < w && ny < h && !done[k] && seen[k] === want) { done[k] = 1; todo.push(k); } } }
  return { cells: out, edge: edge && want < 0 };
}
/* ---------------- 악보의 규칙 ---------------- */
/* 판에서는 모든 줄을 네 마디로 펴 두고, 저장할 때 되풀이되는 만큼 접는다 */
export function unfold(raw) { const s = { ...Sound.normalizeSong(raw) }; for (const [t] of Sound.TRACKS) s[t] = s[t] ? s[t].repeat(Math.ceil(STEPS / s[t].length)).slice(0, STEPS) : '.'.repeat(STEPS); return s; }
export function fold(s) { const out = { ...s }; for (const [t] of Sound.TRACKS) { const v = s[t]; for (const n of [16, 32]) if (v === v.slice(0, n).repeat(STEPS / n) && v[0] !== '-') { out[t] = v.slice(0, n); break; } } return Sound.normalizeSong(out); }
/* i번째 칸을 덮고 있는 음의 시작. 없으면 -1 */
export function noteStart(v, i) { while (i >= 0 && v[i] === '-') i--; return i >= 0 && v[i] !== '.' ? i : -1; }
const cut = (a, i) => { for (let k = i; k < a.length && a[k] === '-'; k++) a[k] = '.'; };          // 앞이 끊긴 이음줄을 지운다
export function dropNote(v, start) { const a = [...v]; a[start] = '.'; cut(a, start + 1); return a.join(''); }
/* 한 번에 한 음만 난다. 새 음이 덮은 자리의 옛 음은 잘리거나 사라진다 */
export function putNote(v, i, n, len) { const a = [...v], end = Math.min(a.length, i + Math.max(1, len)); a[i] = NOTE[n]; for (let k = i + 1; k < end; k++) a[k] = '-'; cut(a, end); return a.join(''); }

/* 꾸미기에서 골라 본 소리는 저장하지 않고 닫으면 버린다. 남겨 두면 다음에 모자만 고쳐 저장해도, 그 사이에 동방에서 고른 소리를 덮는다.
   소리만 다른 걸음은 하나로 합쳐서, 되돌리기를 눌렀는데 아무 일도 없는 걸음이 남지 않게 한다 */
export function dropTone(s) {
  const all = [...s.past, s.now, ...[...s.next].reverse()], out = []; if (!all.some(l => l.tone)) return s; let at = 0;
  all.forEach((l, i) => { const { tone, ...bare } = l, last = out.at(-1); if (!last || Object.keys({ ...last, ...bare }).some(k => last[k] !== bare[k])) out.push(tone ? bare : l); if (i === s.past.length) at = out.length - 1; });
  return Object.assign(s, { past: out.slice(0, at), now: out[at], next: out.slice(at + 1).reverse() });
}

export function createMaker(cb) {
  let root = null, box = null, off = [], timer = 0, raf = 0, act = 'idle', tab = 'base', tool = 'pen', ink = PALETTE[6], mirror = false, cur = null, work = null, pad = null, busy = false, thumbs = [];
  let part = 'drum', bar = 0, scale = 'minor', roll = null, band = null, playing = false, resume = false, trail = [];
  const kept = new Map(), $ = id => root?.querySelector('#' + id), now = () => work || cur.now, me = () => cb.me(), data = () => cb.data(), shelf = () => cb.stage.shelf, made = k => [...shelf().values()].filter(x => x.kind === k).sort((a, b) => b.ts - a.ts);

  const it = name => `‘${name}’${cb.josa(name, '을', '를')}`;
  /* 저장하지 않고 닫아도 하던 것은 남아서, 다시 열면 이어서 한다. 고른 소리만 남지 않는다(dropTone). 한 일은 하나씩 되돌린다 */
  function slot(key, make) { cur = kept.get(key); if (!cur) { cur = { key, past: [], next: [], ...make() }; cur.first = cur.now; kept.set(key, cur); } return cur; }
  const dirty = () => !!cur && cur.now !== cur.first;
  function set(next) { work = null; if (cur.now.tone && !next.tone) next = { ...next, tone: cur.now.tone };   // 옷을 통째로 갈아입어도 고른 소리는 남는다
    if (next !== cur.now) { cur.past.push(cur.now); if (cur.past.length > 100) cur.past.shift(); cur.next = []; cur.now = next; } fresh(); }
  function step(from, to) { if (work || !cur?.[from]?.length) return; cur[to].push(cur.now); cur.now = cur[from].pop(); fresh(); }
  const change = o => set({ ...cur.now, ...o });

  /* ---- 조각 ---- */
  const seg = (k, l, v, name) => `<div class="seg" role="group" aria-label="${name}">${l.map(([x, t]) => `<button type="button" class="${x === v ? 'on' : ''}" data-mk="${k}" data-v="${x}" aria-pressed="${x === v}">${t}</button>`).join('')}</div>`;
  const colors = (k, v, l, name) => `<div class="mk-colors" role="group" aria-label="${name}">${l.map(c => `<button type="button" class="${c === v ? 'on' : ''}" style="background:${c}" data-mk="color" data-k="${k}" data-v="${c}" aria-label="${c}" aria-pressed="${c === v}"></button>`).join('')}<label class="${l.includes(v) ? '' : 'on'}" ${l.includes(v) ? '' : `style="background:${v}"`} title="다른 색"><input type="color" value="${v}" data-k="${k}" aria-label="${name} 직접 고르기"><i>+</i></label></div>`;
  const thumb = (draw, [x, y, w, h, k]) => { thumbs.push([draw, x, y]); return `<canvas data-th="${thumbs.length - 1}" width="${w}" height="${h}" style="width:${w * k}px;height:${h * k}px"></canvas>`; };
  const opt = (k, v, name, pic, on, more = '') => `<button type="button" class="mk-opt${on ? ' on' : ''}" data-mk="${k}" data-v="${esc(v)}" ${more} aria-pressed="${!!on}">${pic}<span>${esc(name)}</span></button>`;
  const undoHTML = () => `<button type="button" class="btn ghost" data-mk="undo" ${cur.past.length ? '' : 'disabled'}>되돌리기</button><button type="button" class="btn ghost" data-mk="redo" ${cur.next.length ? '' : 'disabled'}>다시</button>`;
  const ownOf = l => (l.inst === 'my' ? shelf().get(l.shape)?.art || null : null), figure = (l, a = 'idle', n = 0) => { const f = Art.drawFrame(l, a, n, { own: ownOf(l) }); return f; };
  const body = draw => () => { const f = draw(); return { f, x: f.ox, y: f.oy }; };                    // 몸의 칸을 기준으로 자른다
  function paintThumbs() { for (const cv of root.querySelectorAll('canvas[data-th]')) { const [draw, x, y] = thumbs[cv.dataset.th], o = draw(), ctx = cv.getContext('2d'); ctx.drawImage(toCanvas(o.f), -(o.x + x), -(o.y + y)); } }
  /* 안쪽만 새로 만든다. 눌러 둔 단추의 자판 자리는 그대로 둔다 */
  function fill(el, html) {
    const a = document.activeElement, d = el.contains(a) && a.dataset.mk ? { ...a.dataset } : null; el.innerHTML = html;
    if (d) [...el.querySelectorAll('[data-mk]')].find(x => x.dataset.mk === d.mk && x.dataset.v === d.v && x.dataset.k === d.k && x.dataset.id === d.id && !x.disabled)?.focus({ preventScroll: true });
  }
  /* 꾸미지 않았으면 무대에 서 있는 처음 모습에서 시작한다 */
  const startLook = mid => Art.parseLook(data().looks[mid]) || (mid ? Art.plainLook(hash(mid), cb.part(mid)) : Art.TEMPLATES[0].look), myLook = () => startLook(me());

  /* ---------------- 캐릭터 꾸미기 ---------------- */
  function lookView() {
    const mid = me(); slot('look:' + mid, () => ({ now: startLook(mid) })); cb.title('캐릭터 꾸미기', trail.length > 0);
    root.innerHTML = `<div class="mk look"><div class="mk-see"><canvas id="mkSee" role="img" aria-label="내 캐릭터"></canvas><div id="mkActs"></div></div><div class="mk-main"><div class="mk-tabs" id="mkTabs" role="group" aria-label="고칠 곳"></div><div class="mk-body" id="mkBody"></div></div><div class="mk-foot" id="mkFoot"></div></div>`; lookFresh();
  }
  /* 이 색을 바꾸면 보이는 것이 달라질 때만 색을 고르게 한다 */
  function matters(l, k, p) { const a = { ...l, dots: {}, ...(p === 'neck' ? { face: 'none' } : p === 'face' ? { neck: 'none' } : {}) }, x = Art.drawFrame({ ...a, [k]: '#0000ff' }).data, y = Art.drawFrame({ ...a, [k]: '#ff0000' }).data; return x.some((v, i) => v !== y[i]); }
  const partHTML = (l, [p, name, cs = []]) => `<h3>${name}</h3><div class="mk-grid ${p}">${Art.PARTS[p].map(([v, t]) => opt('part', v, t, thumb(body(() => figure({ ...l, [p]: v, inst: 'none', shape: 'x', dots: {} })), CROP[p]), l[p] === v, `data-k="${p}"`)).join('')}</div>${cs.filter(([k]) => matters(l, k, p)).map(([k, t, set]) => { const label = t || Art.ACCENT[l.top]; return `<h4>${label}</h4>${colors(k, l[k], Art.COLORS[set], label)}`; }).join('')}`;
  const wear = t => ({ ...t, dots: { ...t.dots }, ...(now().inst === 'none' ? {} : { inst: now().inst, shape: now().shape, instC: now().instC }) }), sameWear = (a, b) => Art.formatLook({ ...a, inst: 'none', instC: '#000000' }) === Art.formatLook({ ...b, inst: 'none', instC: '#000000' });
  const lookBody = {
    base(l) {
      const ours = made('look');
      return `<h3>템플릿</h3><div class="mk-grid all">${Art.TEMPLATES.map((t, i) => opt('tpl', i, t.name, thumb(body(() => figure(wear(t.look))), CROP.all), sameWear(t.look, l))).join('')}</div>
        ${ours.length ? `<h3>우리가 만든 템플릿</h3><div class="mk-grid all">${ours.map(x => opt('tpl', x.id, x.name, thumb(body(() => figure(wear(x.look))), CROP.all), sameWear(x.look, l))).join('')}</div>` : ''}
        <h3>피부</h3>${colors('skin', l.skin, Art.COLORS.skin, '피부 색')}
        <p class="mk-more"><button type="button" class="linkish" data-mk="share">지금 모습을 템플릿으로 나누기</button>${data().looks[me()] ? '<button type="button" class="linkish" data-mk="leave">처음 모습으로</button>' : ''}</p>`;
    },
    inst(l) {
      const own = made('inst');
      return `<h3>악기</h3><div class="mk-grid inst">${INSTS.map(([k, s, t]) => opt('inst', k + '-' + s, t, thumb(body(() => figure({ ...l, inst: k, shape: s }, k === 'drum' || s === 'synth' ? 'play' : 'idle', 1)), CROP.inst), l.inst === k && l.shape === s)).join('')}</div>${l.inst !== 'my' && l.inst !== 'none' && matters(l, 'instC', 'inst') ? `<h4>악기 색</h4>${colors('instC', l.instC, Art.COLORS.inst, '악기 색')}` : ''}${toneHTML(l)}
        <h3>직접 그린 악기</h3><div class="mk-grid inst">${own.map(x => opt('inst', 'my-' + x.id, x.name, thumb(body(() => figure({ ...l, inst: 'my', shape: x.id })), CROP.inst), l.inst === 'my' && l.shape === x.id)).join('')}<button type="button" class="mk-opt new" data-mk="go" data-view="draw" data-kind="inst"><i>+</i><span>새 악기 그리기</span></button></div>`;
    },
  };
  /* 든 악기의 소리. 이 창에서 고른 것만 now().tone에 담아 두고, 저장할 때 전에 고른 것과 합친다 */
  const toneNow = l => ({ ...Sound.parseTone(data().tone?.[me()]), ...l.tone }), toneHTML = l => { const p = Art.soundOf(l, ownOf(l)), name = Sound.TONE_NAME[p]; return name ? `<h4>${name}</h4><div class="mk-tone">${seg('tone', Sound.KINDS[p], Sound.kindOf(toneNow(l), p), name)}</div>` : ''; };
  /* 고르면 잠깐 들려준다. 곡 만들기처럼 무대의 소리는 멈추고, 꺼 두었어도 여기서는 들린다 */
  function pickTone(kind) {
    const p = Art.soundOf(cur.now, ownOf(cur.now)); if (!Sound.KINDS[p]) return; if (Sound.kindOf(toneNow(cur.now), p) !== kind) change({ tone: { ...cur.now.tone, [p]: kind } });
    if (cb.stage.band.on) { cb.stage.band.stop(); resume = true; } band ||= Sound.createBand(); if (!band.on) { band.setCrew({}); band.setSong(cb.stage.song); band.start(); } band.taste(p, kind);
  }
  function lookFresh() {
    const l = now(); thumbs = []; $('mkActs').innerHTML = seg('act', ACTS, act, '움직임'); fill($('mkTabs'), TABS.map(([k, t]) => `<button type="button" class="${k === tab ? 'on' : ''}" data-mk="tab" data-v="${k}" aria-pressed="${k === tab}">${t}</button>`).join(''));
    const dots = tab === 'dots', el = $('mkBody'); root.firstElementChild.classList.toggle('paint', dots);
    if (dots) { if (!$('mkPad')) { el.innerHTML = padHTML(); openPad('look'); } else { fill($('mkTools'), toolsHTML()); drawPad(); } }
    else { pad = null; fill(el, `<div class="mk-list">${lookBody[tab] ? lookBody[tab](l) : PICK[tab].map(p => partHTML(l, p)).join('')}</div>`); paintThumbs(); }
    fill($('mkFoot'), `${undoHTML()}<button type="button" class="btn ghost" data-mk="random">아무거나</button><span class="sp"></span><button type="button" class="btn" data-mk="savelook" ${busy ? 'disabled' : ''}>저장</button>`); see();
  }
  async function saveLook() {
    const mid = me(), up = { ['looks/' + mid]: Art.formatLook(cur.now) }; if (!mid) return;
    if (up['looks/' + mid].length > Art.MAX_TEXT) { cb.tell('찍은 점이 너무 많아 저장할 수 없습니다. 색을 조금 줄여 주세요'); return; }
    if (cur.now.tone) { if (up['looks/' + mid] === Art.formatLook(cur.first)) delete up['looks/' + mid]; up['tone/' + mid] = Sound.formatTone(toneNow(cur.now)) || null; }   // 소리만 고쳤으면 모습은 건드리지 않는다
    if (await save(up, '캐릭터를 저장했습니다')) { kept.delete('look:' + mid); cb.close(); }
  }

  /* ---- 움직이는 모습 ---- */
  function see() {
    const cv = $('mkSee'); if (!cv || !cur || box.view === 'song') return; const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.round(r.width * dpr), H = Math.round(r.height * dpr); if (!W || !H) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d'), t = performance.now(), n = act === 'play' ? Math.floor(t / 130) % 16 : act === 'walk' ? Math.floor(t / 110) % 4 : still() ? 0 : Math.floor(t / 520) % 2 * 2, o = now(), prop = box.view === 'draw' && cur.kind === 'prop' ? Art.trim(o) : null;
    const l = box.view === 'look' ? o : cur.kind === 'inst' ? { ...myLook(), inst: 'my' } : { ...myLook(), inst: 'none' }, own = box.view === 'look' ? ownOf(l) : cur.kind === 'inst' ? o : null, f = Art.drawFrame(l, prop ? 'idle' : act, n, { own });
    const wide = prop ? prop.w + 32 : 46, tall = Math.max(prop?.h || 0, 42), z = Math.max(1, Math.floor(Math.min(W / (wide + 4), H / (tall + 8)))), floor = Math.round(H / 2 + (tall / 2 + 1) * z), mid = Math.round(W / 2) - (prop ? Math.round((prop.w + 4) / 2) * z : 0);
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#d2d2d2'; ctx.fillRect(mid - 10 * z, floor - 2 * z, 20 * z, 3 * z);
    ctx.drawImage(toCanvas(f), mid - (Art.FRAME.ox + 12) * z, floor - (Art.FRAME.oy + 32) * z, f.w * z, f.h * z); if (prop && !Art.blank(prop)) ctx.drawImage(toCanvas(prop), mid + 15 * z, floor - prop.h * z, prop.w * z, prop.h * z);
  }

  /* ---------------- 판에 찍기 ---------------- */
  const toolsHTML = () => `${seg('tool', TOOLS, tool, '도구')}<button type="button" class="chip${mirror ? ' on' : ''}" data-mk="mirror" aria-pressed="${mirror}">좌우 같이</button><button type="button" class="linkish" data-mk="clear">모두 지우기</button>`;
  const padHTML = () => `<div class="mk-pad" id="mkPad"><canvas id="mkBoard" role="img" aria-label="그리는 판"></canvas></div><div class="mk-tools" id="mkTools">${toolsHTML()}</div><div id="mkInk">${colors('ink', ink, PALETTE, '색')}</div>`;
  function openPad(kind) {
    const cv = $('mkBoard'); pad = { kind, laws: BOARDS[kind], cv, ctx: cv.getContext('2d'), hover: -1, id: null };
    const l = cur.kind === 'inst' ? { ...myLook(), inst: 'none', shape: 'x' } : null; pad.under = l && toCanvas(Art.drawFrame(l, 'idle', 0));   // 악기를 그릴 때는 몸이 비쳐 보인다
    cv.addEventListener('pointerdown', padDown); cv.addEventListener('pointermove', padMove); cv.addEventListener('pointerup', padUp); cv.addEventListener('pointercancel', padUp); cv.addEventListener('pointerleave', () => { if (pad?.hover >= 0) { pad.hover = -1; drawPad(); } }); cv.addEventListener('contextmenu', e => e.preventDefault()); fitPad();
  }
  function fitPad() {
    if (!pad || !$('mkPad')) return; const r = $('mkPad').getBoundingClientRect(), dpr = window.devicePixelRatio || 1, [w, h] = pad.laws.size(now()), z = Math.max(2, Math.floor(Math.min(r.width / w, r.height / h) * dpr)); if (!r.width) return;
    Object.assign(pad, { w, h, z, dpr }); pad.cv.width = w * z; pad.cv.height = h * z; pad.cv.style.width = w * z / dpr + 'px'; pad.cv.style.height = h * z / dpr + 'px'; drawPad();
  }
  function drawPad() {
    if (!pad?.z) return; const { w, h, z, ctx, laws } = pad, o = now(); if (laws.size(o)[0] !== w || laws.size(o)[1] !== h) { fitPad(); return; }
    const seen = pad.seen = laws.seen(o); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
    for (let i = 0; i < w * h; i++) { const x = i % w, y = Math.floor(i / w); ctx.fillStyle = seen[i] < 0 || pad.under ? ((x + y) % 2 ? '#f1f1f1' : '#ffffff') : Art.colorText(seen[i]); ctx.fillRect(x * z, y * z, z, z); }
    if (pad.under) { ctx.globalAlpha = 0.3; ctx.drawImage(pad.under, -(Art.FRAME.ox + Art.OWN.x) * z, -(Art.FRAME.oy + Art.OWN.y) * z, pad.under.width * z, pad.under.height * z); ctx.globalAlpha = 1; for (let i = 0; i < w * h; i++) if (seen[i] >= 0) { ctx.fillStyle = Art.colorText(seen[i]); ctx.fillRect(i % w * z, Math.floor(i / w) * z, z, z); } }
    const px = Math.max(1, Math.round(pad.dpr / 2)); ctx.fillStyle = 'rgba(0,0,0,.07)'; for (let x = 1; x < w; x++) ctx.fillRect(x * z, 0, px, h * z); for (let y = 1; y < h; y++) ctx.fillRect(0, y * z, w * z, px);
    if (mirror) { ctx.fillStyle = 'rgba(207,61,30,.75)'; ctx.fillRect(Math.round(w * z / 2) - px, 0, px * 2, h * z); }
    if (pad.hover >= 0) for (const i of both(pad.hover)) { const x = i % w * z, y = Math.floor(i / w) * z; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = px * 4; ctx.strokeRect(x, y, z, z); ctx.strokeStyle = '#141414'; ctx.lineWidth = px * 2; ctx.strokeRect(x, y, z, z); }
  }
  const both = i => (mirror ? [...new Set([i, Math.floor(i / pad.w) * pad.w + pad.w - 1 - i % pad.w])] : [i]);
  function cellAt(e, clamp) { const r = pad.cv.getBoundingClientRect(); let x = Math.floor((e.clientX - r.left) / r.width * pad.w), y = Math.floor((e.clientY - r.top) / r.height * pad.h); if (clamp) return [x, y]; return x >= 0 && y >= 0 && x < pad.w && y < pad.h ? [x, y] : null; }
  function dab(x, y) { if (x < 0 || y < 0 || x >= pad.w || y >= pad.h) return; for (const i of both(y * pad.w + x)) if (pad.wipe) pad.laws.wipe(work, i, pad.mode, pad.base); else pad.laws.put(work, i, ink); }
  /* 저장할 수 있는 색은 서른여섯 가지다 */
  const room = () => { const used = pad.laws.used(cur.now); if (used.has(ink) || used.size < Art.MAX_COLORS) return true; cb.tell(`색은 ${Art.MAX_COLORS}가지까지 쓸 수 있습니다`); return false; };
  function padDown(e) {
    if (pad.id !== null) { if (e.pointerId !== pad.id) { work = null; pad.id = null; drawPad(); see(); } return; }                          // 두 번째 손가락이 닿으면 긋던 것을 거둔다
    const at = cellAt(e); if (!at || e.button === 1) return; e.preventDefault(); const i = at[1] * pad.w + at[0], wipe = tool === 'wipe' || e.button === 2; pad.hover = e.pointerType === 'mouse' ? i : -1;
    if (tool === 'pick' && !wipe) { const v = pad.seen[i]; if (v >= 0) { ink = Art.colorText(v); tool = 'pen'; inkFresh(); } return; }
    if (!wipe && !room()) return;
    if (tool === 'fill' && !wipe) {
      const next = pad.laws.copy(cur.now); for (const from of both(i)) { const r = region(pad.seen, pad.w, pad.h, from); if (pad.kind === 'look' && r.edge) { cb.tell('캐릭터 바깥은 채울 수 없습니다'); return; } for (const k of r.cells) pad.laws.put(next, k, ink); } set(next); return;
    }
    pad.cv.setPointerCapture?.(e.pointerId); pad.id = e.pointerId; pad.base = pad.seen; pad.wipe = wipe; pad.mode = wipe ? pad.laws.mode(cur.now, i) : ''; pad.last = at; work = pad.laws.copy(cur.now); dab(...at); drawPad(); see();
  }
  function padMove(e) {
    if (pad.id === null) { if (e.pointerType !== 'mouse') return; const at = cellAt(e), i = at ? at[1] * pad.w + at[0] : -1; if (i !== pad.hover) { pad.hover = i; drawPad(); } return; }
    if (e.pointerId !== pad.id) return; const [x, y] = cellAt(e, true), [a, b] = pad.last, n = Math.max(Math.abs(x - a), Math.abs(y - b)); if (!n) return;
    for (let k = 1; k <= n; k++) dab(Math.round(a + (x - a) * k / n), Math.round(b + (y - b) * k / n)); pad.last = [x, y]; if (pad.hover >= 0) pad.hover = x >= 0 && y >= 0 && x < pad.w && y < pad.h ? y * pad.w + x : -1; drawPad(); see();
  }
  function padUp(e) { if (pad?.id !== e.pointerId || pad.id === null) return; pad.id = null; const next = work; if (next) set(next); }
  const inkFresh = () => { fill($('mkInk'), colors('ink', ink, PALETTE, '색')); fill($('mkTools'), toolsHTML()); drawPad(); };

  /* ---------------- 소품과 악기 그리기 ---------------- */
  function drawView() {
    const { kind = 'prop', id, from } = box, raw = id ? data().art[id] : null, art = raw && Art.parseArt(raw.px), stock = from !== undefined ? Art.STARTERS[from] : null;
    slot(`draw:${id || (stock ? 's' + from : kind)}`, () => {
      if (art) { const own = !raw.by || raw.by === me(); return { kind: raw.kind, name: raw.name, id: own ? id : null, by: own ? '' : raw.by, now: raw.kind === 'prop' ? settle(art) : { ...art, hold: Art.HOLDS.some(([h]) => h === raw.hold) ? raw.hold : 'strum' } }; }
      return { kind, name: stock?.name || '', id: null, by: '', now: stock ? settle(stock.art) : kind === 'inst' ? { ...board(Art.OWN.w, Art.OWN.h), hold: 'strum' } : board(24, 24) };
    });
    const inst = cur.kind === 'inst'; if (!inst) act = 'idle'; else if (act === 'walk') act = 'play'; cb.title(`${KIND[cur.kind]} ${cur.id || art ? '고치기' : '그리기'}`, trail.length > 0);
    root.innerHTML = `<div class="mk draw paint"><div class="mk-see"><canvas id="mkSee" role="img" aria-label="${inst ? '악기를 든 모습' : '무대에 놓은 크기'}"></canvas><div id="mkSide"></div></div><div class="mk-main"><div class="mk-body">${padHTML()}</div></div><div class="mk-foot" id="mkFoot"><span class="mk-un" id="mkUndo"></span><input type="text" id="mkName" maxlength="20" placeholder="${inst ? '악기' : '소품'} 이름" aria-label="이름" autocomplete="off" value="${esc(cur.name)}"><button type="button" class="btn" data-mk="savedraw">${cur.id ? '저장' : inst ? '저장하고 들기' : '무대에 놓기'}</button></div></div>`; openPad('art'); drawFresh();
  }
  function drawFresh() {
    const o = now(), inst = cur.kind === 'inst';
    fill($('mkSide'), `${inst ? `<h4>드는 법</h4>${seg('hold', Art.HOLDS, o.hold, '드는 법')}<h4>움직임</h4>${seg('act', ACTS, act, '움직임')}` : `<h4>크기</h4>${seg('size', Art.SIZES.map(s => [s, s + '칸']), o.w, '크기')}`}${cur.by ? `<p class="mut">${esc(cb.nameOf(cur.by) || '다른 사람')} 님이 그린 것입니다. 저장하면 내 것이 따로 생깁니다.</p>` : inst ? '<p class="mut">비쳐 보이는 몸에 맞춰 그리면 그 자리에 들립니다.</p>' : '<p class="mut">벽에 걸 포스터도, 바닥에 둘 물건도 그릴 수 있습니다.</p>'}`);
    fill($('mkUndo'), undoHTML()); fill($('mkTools'), toolsHTML()); drawPad(); see();
  }
  async function saveDraw() {
    const art = cur.now, inst = cur.kind === 'inst'; if (Art.blank(art)) { cb.tell('먼저 그려 주세요'); return; } if (!cur.id && full()) return;
    const id = cur.id || cb.id(), name = $('mkName').value.trim().slice(0, 20) || (inst ? '새 악기' : '새 소품'), px = Art.formatArt(inst ? art : Art.trim(art)); if (px.length > Art.ART_TEXT) { cb.tell('점이 너무 잘게 나뉘어 저장할 수 없습니다. 조금만 단순하게 그려 주세요'); return; }
    const up = { ['art/' + id]: { kind: cur.kind, name, by: me(), px, ts: Date.now(), ...(inst ? { hold: art.hold } : {}) } }, back = trail.at(-1)?.view === 'look'; let say = `${it(name)} 고쳤습니다`;
    if (!inst && !data().put[id]) { up['put/' + id] = formatPut({ ...cb.stage.middle(), dir: 'r' }); say = `${it(name)} ${cb.stage.here()}에 놓았습니다`; }
    if (inst && !back && me() && !cur.id) { up['looks/' + me()] = Art.formatLook({ ...myLook(), inst: 'my', shape: id }); say = `${it(name)} 들었습니다`; }
    const key = cur.key; if (!await save(up, say)) return; kept.delete(key); kept.delete('look:' + (back ? '' : me()));
    if (back) { goBack(); change({ inst: 'my', shape: id }); } else cb.close();
  }
  const full = () => { if (Object.keys(data().art).length < MANY) return false; cb.tell(`만든 것이 ${MANY}개가 넘습니다. 안 쓰는 것을 지우고 만들어 주세요`); return true; };

  /* ---------------- 우리가 만든 것 ---------------- */
  function shelfView() { cur = null; pad = null; cb.title('만들기', false); root.innerHTML = '<div class="mk shelf"><div class="mk-body" id="mkBody"></div></div>'; shelfFresh(); }
  function shelfFresh() {
    thumbs = []; const d = data(), by = x => { const n = cb.nameOf(x.by); return n ? `<small>${esc(n)}</small>` : ''; };
    const flat = art => thumb(() => ({ f: art, x: 0, y: 0 }), [0, 0, art.w, art.h, Math.max(1, Math.min(3, Math.floor(Math.min(108 / art.w, 72 / art.h))))]);
    const card = (x, pic, [mk, label, on], edit = true) => `<li><div class="mk-pic">${pic}</div><p><b>${esc(x.name)}</b>${by(x)}</p><div class="mk-do"><button type="button" class="${on ? 'on' : ''}" data-mk="${mk}" data-id="${x.id}">${label}</button>${edit ? `<button type="button" data-mk="go" data-view="${x.kind === 'song' ? 'song' : 'draw'}" data-id="${x.id}">고치기</button>` : ''}<button type="button" data-mk="drop" data-id="${x.id}">지우기</button></div></li>`;
    const list = (name, l) => (l.length ? `<h3>${name}</h3><ul class="mk-shelf">${l.join('')}</ul>` : ''), playingId = d.show.song, mine = me() ? myLook() : null;
    fill($('mkBody'), `<div class="mk-list"><div class="mk-new"><button type="button" data-mk="go" data-view="draw" data-kind="prop"><b>소품 그리기</b><span>포스터, 가구, 간식, 마스코트</span></button><button type="button" data-mk="go" data-view="draw" data-kind="inst"><b>악기 그리기</b><span>내 악기를 그려서 들고 연주</span></button><button type="button" data-mk="go" data-view="song"><b>곡 만들기</b><span>칸을 눌러 드럼부터 보컬까지</span></button></div>
      ${list('우리가 만든 소품', made('prop').map(x => card(x, flat(x.art), d.put[x.id] ? ['away', '치우기', 1] : ['put', '놓기'])))}
      ${list('우리가 만든 악기', made('inst').map(x => card(x, thumb(body(() => Art.drawFrame({ ...(mine || Art.TEMPLATES[0].look), inst: 'my', shape: x.id }, 'idle', 0, { own: x.art })), CROP.inst), mine?.inst === 'my' && mine.shape === x.id ? ['lay', '내려놓기', 1] : ['hold', '들기'])))}
      ${list('우리가 만든 곡', made('song').map(x => card(x, `<i class="mk-notes">${bars(x.song)}</i>`, playingId === x.id ? ['tune', '트는 중', 1] : ['tune', '틀기'])))}
      ${list('우리가 만든 템플릿', made('look').map(x => card(x, thumb(body(() => figure(x.look)), CROP.all), ['try', '입어 보기'], false)))}
      <h3>바로 놓는 소품</h3><ul class="mk-shelf">${Art.STARTERS.map((x, i) => `<li><div class="mk-pic">${flat(x.art)}</div><p><b>${x.name}</b></p><div class="mk-do"><button type="button" data-mk="stock" data-v="${i}">놓기</button><button type="button" data-mk="go" data-view="draw" data-kind="prop" data-from="${i}">고쳐서 놓기</button></div></li>`).join('')}</ul></div>`); paintThumbs();
  }
  /* 곡의 생김새: 네 마디 동안 어디에 소리가 있는지 줄마다 짧은 막대로 */
  const bars = s => ['voice', 'keys', 'guitar', 'bass', 'snare', 'kick'].map(t => { const v = s[t]; return `<u>${Array.from({ length: 32 }, (_, i) => `<b${v && (Sound.noteAt(v, i * 2) || v[i * 2 % v.length] === '-') ? ' class="on"' : ''}></b>`).join('')}</u>`; }).join('');
  const shelfDo = {
    put: x => save({ ['put/' + x.id]: formatPut({ ...cb.stage.middle(), dir: 'r' }) }, `${it(x.name)} ${cb.stage.here()}에 놓았습니다`), away: x => save({ ['put/' + x.id]: null }, `${it(x.name)} 치웠습니다`),
    hold: x => wearInst(x.id, `${it(x.name)} 들었습니다`), lay: () => wearInst('', '악기를 내려놓았습니다'), tune: x => save({ 'show/song': x.id }, `${it(x.name)} 틀었습니다`),
    try(x) { if (!me()) { cb.needMe(); return; } go({ view: 'look' }); tab = 'base'; set({ ...wear(x.look) }); },
    drop(x) { const up = { ['art/' + x.id]: null }; if (data().put[x.id]) up['put/' + x.id] = null; for (const k of [x.id, bestKey(x.id, true)]) if (data().best?.[k]) up['best/' + k] = null; if (data().show.song === x.id) up['show/song'] = null; return save(up, `${it(x.name)} 지웠습니다`); },
  };
  function wearInst(id, say) { const mid = me(), l = startLook(mid); if (!mid) { cb.needMe(); return; } const first = INSTS.find(([k]) => k === cb.part(mid)); kept.delete('look:' + mid); return save({ ['looks/' + mid]: Art.formatLook({ ...l, inst: id ? 'my' : first?.[0] || 'none', shape: id || first?.[1] || 'x' }) }, say); }
  async function putStock(i) { if (full()) return; const s = Art.STARTERS[i], id = cb.id(); await save({ ['art/' + id]: { kind: 'prop', name: s.name, by: me(), px: Art.formatArt(s.art), ts: Date.now() }, ['put/' + id]: formatPut({ ...cb.stage.middle(), dir: 'r' }) }, `${it(s.name)} ${cb.stage.here()}에 놓았습니다`); }
  async function shareLook() { if (full()) return; const id = cb.id(), l = cur.now, name = (cb.nameOf(me()) || '우리') + ' 스타일'; await save({ ['art/' + id]: { kind: 'look', name: name.slice(0, 20), by: me(), px: Art.formatLook({ ...l, ...(l.inst === 'my' ? { inst: 'none', shape: 'x' } : {}) }), ts: Date.now() } }, '이제 모두가 이 모습을 입어 볼 수 있습니다'); }
  async function save(up, say) { if (busy) return false; busy = true; try { return await cb.save(up, say); } finally { busy = false; if (root && cur !== undefined) refresh(); } }

  /* ---------------- 곡 만들기 ---------------- */
  function songView() {
    const { id } = box, x = id ? shelf().get(id) : null, own = x && (!x.by || x.by === me());
    slot('song:' + (id || ''), () => ({ now: unfold(x?.song || { bpm: 120, key: 28 }), name: x?.name || '', id: own ? id : null, by: x && !own ? x.by : '' })); cb.title(x ? '곡 고치기' : '곡 만들기', trail.length > 0); bar = Math.min(bar, 3);
    root.innerHTML = `<div class="mk song"><div class="mk-set"><div id="mkSet"></div><span class="mk-un" id="mkUndo"></span></div><div class="mk-tabs" id="mkParts" role="group" aria-label="파트"></div><div class="mk-roll" id="mkRoll"><canvas id="mkGrid" role="img" aria-label="악보"></canvas></div><div class="mk-bars" id="mkBars"></div><div class="mk-foot"><button type="button" class="btn ghost" data-mk="listen" id="mkListen"></button><input type="text" id="mkName" maxlength="20" placeholder="곡 이름" aria-label="곡 이름" autocomplete="off" value="${esc(cur.name)}"><button type="button" class="btn" data-mk="savesong">${cur.id ? '저장' : '저장하고 틀기'}</button></div></div>`;
    const cv = $('mkGrid'); roll = { cv, ctx: cv.getContext('2d'), id: null }; cv.addEventListener('pointerdown', rollDown); cv.addEventListener('pointermove', rollMove); cv.addEventListener('pointerup', rollUp); cv.addEventListener('pointercancel', rollUp);
    if (cb.stage.band.on) { cb.stage.band.stop(); resume = true; } songFresh();
  }
  const lanes = s => { if (part === 'drum') return DRUMS.map(([k, t]) => ({ k, t })); const set = new Set(SCALES.find(([k]) => k === scale)[2]); for (const ch of s[part]) if (NOTE.includes(ch)) set.add(NOTE.indexOf(ch)); return [...set].sort((a, b) => b - a).map(n => ({ n, t: NAMES[(s.key + n) % 12], low: n % 12 === 0 })); };
  function songFresh() {
    const s = now(), full = SCALES.map(([k, t]) => `<option value="${k}" ${k === scale ? 'selected' : ''}>${t}</option>`).join('');
    if (!$('mkSet').contains(document.activeElement)) $('mkSet').innerHTML = `<label>바탕<select data-song="from"><option value="">고르기</option><option value="none">빈 악보</option>${Sound.SONGS.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}${made('song').map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label><label>빠르기<input type="range" min="60" max="200" step="2" value="${s.bpm}" data-song="bpm"><output id="mkBpm">${s.bpm}</output></label><label>키<select data-song="key">${Array.from({ length: 12 }, (_, i) => 28 + i).map(k => `<option value="${k}" ${k === s.key ? 'selected' : ''}>${NAMES[k % 12]}</option>`).join('')}${s.key < 28 || s.key > 39 ? `<option value="${s.key}" selected>${NAMES[s.key % 12]}</option>` : ''}</select></label><label ${part === 'drum' ? 'hidden' : ''}>음계<select data-song="scale">${full}</select></label>`;
    fill($('mkParts'), PARTS.map(([k, t]) => `<button type="button" class="${k === part ? 'on' : ''}" data-mk="partof" data-v="${k}" aria-pressed="${k === part}">${t}</button>`).join('')); fill($('mkBars'), `${'<span>마디</span>'}${seg('bar', [0, 1, 2, 3].map(i => [i, i + 1]), bar, '마디')}<button type="button" class="linkish" data-mk="copybar">${bar ? '앞 마디와 같게' : '모두 똑같이'}</button><button type="button" class="linkish" data-mk="clearbar">비우기</button>`);
    fill($('mkUndo'), undoHTML()); const b = $('mkListen'); b.textContent = playing ? '멈추기' : '들어 보기'; b.setAttribute('aria-pressed', String(playing)); band?.setSong(fold(s)); drawRoll();
  }
  function drawRoll() {
    if (!roll || !$('mkRoll')) return; const r = $('mkRoll').getBoundingClientRect(), dpr = window.devicePixelRatio || 1, s = now(), l = lanes(s), side = part === 'drum' ? 54 : 30, cw = Math.floor((r.width - side) / 16 * dpr), rh = Math.round(Math.max(part === 'drum' ? 34 : 15, Math.min(part === 'drum' ? 74 : 46, r.height / l.length)) * dpr), left = Math.round(side * dpr), ctx = roll.ctx; if (!r.width) return;
    Object.assign(roll, { l, cw, rh, left, dpr }); const W = left + cw * 16, H = rh * l.length; if (roll.cv.width !== W || roll.cv.height !== H) { roll.cv.width = W; roll.cv.height = H; roll.cv.style.width = W / dpr + 'px'; roll.cv.style.height = H / dpr + 'px'; }
    const at = playing ? Sound.stepAt(s) % STEPS : -1, col = Math.floor(at / 16) === bar && at >= 0 ? at % 16 : -1, line = Math.max(1, Math.round(dpr / 2)); roll.at = at; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    l.forEach((o, y) => { ctx.fillStyle = '#696969'; ctx.font = `600 ${Math.round(Math.min(13, rh / dpr * 0.72) * dpr)}px 'Pretendard Variable',Pretendard,sans-serif`; ctx.textBaseline = 'middle'; ctx.fillStyle = o.low ? '#141414' : '#808080'; ctx.fillText(o.t, 0, (y + 0.54) * rh); for (let c = 0; c < 16; c++) { ctx.fillStyle = c === col ? '#dadada' : Math.floor(c / 4) % 2 ? '#ececec' : '#f6f6f6'; ctx.fillRect(left + c * cw, y * rh, cw - line, rh - line); } });
    ctx.fillStyle = '#141414'; const from = bar * 16;
    if (part === 'drum') l.forEach((o, y) => { for (let c = 0; c < 16; c++) if (s[o.k][from + c] === 'x') ctx.fillRect(left + c * cw + line, y * rh + line, cw - line * 3, rh - line * 3); });
    else for (let i = 0; i < STEPS; i++) { const x = Sound.noteAt(s[part], i); if (!x) continue; const a = Math.max(from, i), b = Math.min(from + 16, i + x.len); if (b <= a) continue; const y = l.findIndex(o => o.n === x.n); ctx.fillRect(left + (a - from) * cw + line, y * rh + line, (b - a) * cw - line * 3, rh - line * 3); }
  }
  const rollAt = e => { const r = roll.cv.getBoundingClientRect(), c = Math.floor(((e.clientX - r.left) * roll.dpr - roll.left) / roll.cw), y = Math.floor((e.clientY - r.top) * roll.dpr / roll.rh); return { c: Math.max(0, Math.min(15, c)), y: Math.max(0, Math.min(roll.l.length - 1, y)), out: c < 0 || c > 15 || y < 0 || y >= roll.l.length }; };
  const hear = o => { if (!band) return; if (o.k) band.peek(o.k, 0); else band.peek(part, o.n); };
  /* 한 번 누르면 음이 놓이고, 놓인 음을 누르면 지워진다. 누른 채 오른쪽으로 끌면 길어진다 */
  function rollDown(e) {
    if (roll.id !== null || e.button > 0) return; const p = rollAt(e); if (p.out) return; e.preventDefault(); awake(); roll.cv.setPointerCapture?.(e.pointerId); roll.id = e.pointerId; const o = roll.l[p.y], i = bar * 16 + p.c, s = cur.now;
    if (o.k) { roll.ink = s[o.k][i] === 'x' ? '.' : 'x'; roll.lane = o; work = { ...s, [o.k]: at(s[o.k], i, roll.ink) }; if (roll.ink === 'x') hear(o); }
    else { const st = noteStart(s[part], i), hit = st >= 0 && NOTE.indexOf(s[part][st]) === o.n; Object.assign(roll, { start: hit ? st : i, n: o.n, hit, moved: false }); if (!hit) { const next = Sound.noteAt(s[part], i + 1); work = { ...s, [part]: putNote(s[part], i, o.n, next || p.c === 15 ? 1 : 2) }; hear(o); } else work = { ...s }; }
    drawRoll();
  }
  const at = (v, i, ch) => v.slice(0, i) + ch + v.slice(i + 1);
  function rollMove(e) {
    if (roll?.id !== e.pointerId || roll.id === null) return; const p = rollAt(e), i = bar * 16 + p.c;
    if (part === 'drum') { const k = roll.lane.k; if (work[k][i] !== roll.ink) { work = { ...work, [k]: at(work[k], i, roll.ink) }; drawRoll(); } return; }
    const len = Math.max(1, i - roll.start + 1); if (!roll.moved && i === (roll.last ??= i)) return; roll.moved = true; work = { ...work, [part]: putNote(roll.hit ? dropNote(cur.now[part], roll.start) : cur.now[part], roll.start, roll.n, len) }; drawRoll();
  }
  function rollUp(e) { if (roll?.id !== e.pointerId || roll.id === null) return; roll.id = null; roll.last = undefined; let next = work; if (part !== 'drum' && roll.hit && !roll.moved) next = { ...cur.now, [part]: dropNote(cur.now[part], roll.start) }; if (next) set(next); }
  function awake() { band ||= Sound.createBand(); if (!band.on) { band.setCrew(playing ? ALL : {}); band.setSong(fold(now())); band.start(); } }
  function listen(on = !playing) { playing = on; if (on) awake(); band?.setCrew(on ? ALL : {}); cancelAnimationFrame(raf); if (on) { const loop = () => { if (!root || !playing || box.view !== 'song') return; if (Sound.stepAt(now()) % STEPS !== roll?.at) drawRoll(); raf = requestAnimationFrame(loop); }; loop(); } if (root && box.view === 'song') songFresh(); }
  function hush() { playing = false; cancelAnimationFrame(raf); band?.stop(); if (resume) { resume = false; cb.stage.band.start(); } }
  const eachTrack = fn => { const s = { ...cur.now }; for (const k of part === 'drum' ? DRUMS.map(([k]) => k) : [part]) s[k] = fn(s[k]); return s; }, clean = v => { const a = [...v]; for (let i = 0; i < a.length; i++) if (a[i] === '-' && (i === 0 || a[i - 1] === '.')) a[i] = '.'; return a.join(''); };
  function songSet(k, v) {
    if (k === 'scale') { scale = v; songFresh(); return; } if (k === 'from') { if (!v) return; const s = v === 'none' ? { bpm: cur.now.bpm, key: cur.now.key } : songById(v, shelf()); set(unfold(s)); return; }
    change({ [k]: Number(v) });
  }
  async function saveSong() {
    const s = fold(cur.now); if (!Sound.TRACKS.some(([t]) => s[t])) { cb.tell('먼저 칸을 눌러 소리를 넣어 주세요'); return; } if (!cur.id && full()) return;
    const id = cur.id || cb.id(), name = $('mkName').value.trim().slice(0, 20) || '우리 곡', key = cur.key; if (await save({ ['art/' + id]: { kind: 'song', name, by: me(), px: Sound.formatSong(s), ts: Date.now() }, 'show/song': id }, `${it(name)} 틀었습니다`)) { kept.delete(key); cb.close(); }
  }

  /* ---------------- 열고 닫기 ---------------- */
  const VIEWS = { look: [lookView, lookFresh], draw: [drawView, drawFresh], shelf: [shelfView, shelfFresh], song: [songView, songFresh] };
  function fresh() { if (root) VIEWS[box.view][1](); }
  /* 다른 사람이 무엇을 만들거나 지웠을 때. 긋고 있는 중이면 건드리지 않는다 */
  function refresh() { if (root && !work && document.activeElement?.type !== 'color') fresh(); }
  function show() { work = null; pad = null; roll = null; thumbs = []; if (box.view !== 'song') hush(); VIEWS[box.view][0](); }
  function go(next) { if ($('mkName') && cur) cur.name = $('mkName').value; trail.push({ ...box }); for (const k of Object.keys(box)) delete box[k]; Object.assign(box, next); show(); }
  function goBack() { const was = trail.pop(); if (!was) return false; if ($('mkName') && cur) cur.name = $('mkName').value; for (const k of Object.keys(box)) delete box[k]; Object.assign(box, was); show(); return true; }
  const press = {
    tab(d) { tab = d.v; fresh(); }, act(d) { act = d.v; fresh(); }, part(d) { change({ [d.k]: d.v }); }, tpl(d) { const t = Art.TEMPLATES[d.v]?.look || shelf().get(d.v)?.look; if (t) set(wear(t)); }, inst(d) { const [k, ...s] = d.v.split('-'); change({ inst: k, shape: s.join('-') }); },
    color(d) { if (d.k === 'ink') { ink = d.v; if (tool !== 'fill') tool = 'pen'; inkFresh(); } else change({ [d.k]: d.v }); }, random() { set(Art.randomLook(Math.random, { inst: cur.now.inst, shape: cur.now.shape, instC: cur.now.instC })); }, undo() { step('past', 'next'); }, redo() { step('next', 'past'); },
    tool(d) { tool = d.v; fill($('mkTools'), toolsHTML()); }, mirror() { mirror = !mirror; fill($('mkTools'), toolsHTML()); drawPad(); }, clear() { set(pad.laws.clear(cur.now)); }, hold(d) { change({ hold: d.v }); }, size(d) { const s = Number(d.v); if (s !== cur.now.w) set({ ...cur.now, ...onto(cur.now, s) }); },
    go(d) { if (d.kind === 'inst' && !me()) { cb.needMe(); return; } go({ view: d.view, kind: d.kind, id: d.id, ...(d.from !== undefined ? { from: Number(d.from) } : {}) }); }, savelook: saveLook, savedraw: saveDraw, savesong: saveSong, share: shareLook, stock(d) { putStock(Number(d.v)); },
    tone(d) { pickTone(d.v); },
    async leave() { const mid = me(); if (await save({ ['looks/' + mid]: null }, '처음 모습으로 되돌렸습니다')) { kept.delete('look:' + mid); cb.close(); } },
    partof(d) { part = d.v; fresh(); }, bar(d) { bar = Number(d.v); fresh(); }, listen() { listen(); }, clearbar() { set(eachTrack(v => clean(v.slice(0, bar * 16) + '.'.repeat(16) + v.slice(bar * 16 + 16)))); },
    copybar() { set(eachTrack(v => clean(bar ? v.slice(0, bar * 16) + v.slice(bar * 16 - 16, bar * 16) + v.slice(bar * 16 + 16) : v.slice(0, 16).repeat(4)))); },
  };
  function click(e) { const b = e.target.closest('[data-mk]'); if (!b || b.disabled) return; const d = b.dataset; if (press[d.mk]) press[d.mk](d); else { const x = shelf().get(d.id); if (x) shelfDo[d.mk]?.(x); } }
  /* 색 고르는 창을 끄는 동안에는 미리 보기만 하고, 고르기를 마치면 한 번에 남긴다 */
  function input(e) { const t = e.target; if (t.type === 'color') { if (t.dataset.k === 'ink') ink = t.value; else { work = { ...cur.now, [t.dataset.k]: t.value }; see(); } } else if (t.dataset.song === 'bpm') { $('mkBpm').textContent = t.value; band?.setSong({ ...fold(now()), bpm: Number(t.value) }); } }
  function changed(e) { const t = e.target; if (t.type === 'color') { work = null; if (t.dataset.k === 'ink') { ink = t.value; if (tool !== 'fill') tool = 'pen'; inkFresh(); } else change({ [t.dataset.k]: t.value }); } else if (t.dataset.song) { const v = t.value, k = t.dataset.song; t.blur(); songSet(k, v); } else if (t.id === 'mkName' && cur) cur.name = t.value; }
  function key(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'color' && e.target.type !== 'range'; if (e.key === 'Enter' && e.target.id === 'mkName' && !e.isComposing) { e.preventDefault(); e.target.blur(); return; } if (!cur || typing) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) press.redo(); else press.undo(); } else if (e.code === 'Space' && box.view === 'song' && !e.target.closest?.('button')) { e.preventDefault(); if (!e.repeat) listen(); }
  }
  function mount(el, b) {
    unmount(); root = el; box = b; trail = []; const on = (t, k, fn) => { t.addEventListener(k, fn); off.push(() => t.removeEventListener(k, fn)); };
    on(root, 'click', click); on(root, 'input', input); on(root, 'change', changed); on(document, 'keydown', key); const fit = () => { fitPad(); drawRoll(); see(); }; if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(fit); ro.observe(root); off.push(() => ro.disconnect()); } else on(window, 'resize', fit);
    if (!still()) timer = setInterval(() => { if (!work && !document.hidden) see(); }, 110); show();
  }
  function unmount() {
    if (!root) return; if ($('mkName') && cur) cur.name = $('mkName').value; hush(); off.forEach(f => f()); off = []; clearInterval(timer); root = null; pad = roll = work = null;
    for (const [k, s] of kept) if (k.startsWith('look:')) dropTone(s);
    for (const [k, s] of kept) if (s.now === s.first) kept.delete(k);   // 고치지 않은 것은 남기지 않는다. 다음에 열 때 새로 읽는다
  }
  return { mount, unmount, refresh, back: goBack, get view() { return box?.view; }, get dirty() { return dirty(); }, get now() { return cur ? now() : null; }, get pad() { return pad; }, get roll() { return roll; }, get playing() { return playing; }, get kept() { return kept; } };
}
