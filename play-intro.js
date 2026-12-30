// 놀이터의 소개 창: 한 사람의 카드를 보여 주고, 내 카드면 고친다.
// 저장과 되돌리기는 cb.save가 맡는다. 여기 적는 글은 부원끼리만 보는 것이라 게스트가 읽는 open에는 적지 않는다.
import * as Art from './play-art.js?v=2026123104';
import { SAY_MAX, cleanSay, hash } from './play-core.js?v=2026123104';
import { esc, still, toCanvas } from './play-ui.js?v=2026123104';

/* 적는 칸: [저장하는 이름, 보이는 이름, 보기]. 한마디는 카드의 제목이 되고 나머지는 이 차례로 나온다 */
export const FIELDS = [
  ['line', '한마디', '예: 떨려도 무대는 좋습니다'], ['music', '좋아하는 음악', '예: 90년대 록, 요즘은 시티팝'], ['song', '같이 하고 싶은 곡', '예: 후렴을 다 같이 부르는 곡'],
  ['food', '좋아하는 음식', '예: 학교 앞 순두부찌개'], ['now', '요즘 빠진 것', '예: 필름 카메라, 새벽 달리기'], ['tmi', 'TMI', '예: 기타만 오른손으로 치는 왼손잡이'],
];
export const INTRO_MAX = SAY_MAX;            // database.rules.json의 play/intro와 같은 길이다
const PLAY_MS = 3840, STEP_MS = 120;         // 누르면 두 마디를 연주한다

/* 아는 칸만 다듬어 남긴다. 남는 것이 없으면 null이고, 그대로 저장하면 지워진다.
   붙여 넣다가 60자에서 잘리면 이모지 반쪽이 남을 수 있다. 글자가 아니라서 저장되지 않는다 */
export function cleanIntro(raw) {
  const out = {};
  for (const [k] of FIELDS) { const t = typeof raw?.[k] === 'string' ? [...cleanSay(raw[k])].filter(c => !/^[\ud800-\udfff]$/.test(c)).join('').trim() : ''; if (t) out[k] = t; }
  return Object.keys(out).length ? out : null;
}

export function createIntro(cb) {
  let root = null, box = null, off = [], timer = 0, text = '', drawn = '', from = 0, until = 0, saving = '', worn = {}, writing = null, composed = -1e9;
  /* 고친 칸만 사람마다 남겨 둔다. 손대지 않은 칸은 저장된 것을 따라가서, 다른 기기에서 고친 것을 옛것으로 덮지 않는다 */
  const kept = new Map(), $ = s => root?.querySelector(s), inputs = () => [...root.querySelectorAll('input[data-it-f]')];
  const saved = mid => cleanIntro(cb.data().intro?.[mid]), same = (a, b) => FIELDS.every(([k]) => (a?.[k] || '') === (b?.[k] || '')), working = mid => Object.keys(kept.get(mid) || {}).length > 0;
  const came = () => !!cb.data().came?.intro, order = () => { const all = cb.roster(), l = (cb.wall?.() || []).filter(mid => all.includes(mid)); return l.length ? l : all; };

  /* ---------------- 카드 ---------------- */
  function card() {
    box.edit = box.direct = false; text = drawn = ''; until = 0;
    root.innerHTML = `<div class="it" tabindex="-1"><button type="button" class="it-pic" data-it="play"><canvas width="${Art.FRAME.w}" height="${Art.FRAME.h}"></canvas></button><div class="it-text" aria-live="polite"></div><div class="it-foot"><button type="button" class="sq it-go" data-it="prev" aria-label="이전 사람">‹</button><button type="button" class="sq it-go" data-it="next" aria-label="다음 사람">›</button><span class="sp"></span><button type="button" class="btn" data-it="edit"></button></div></div>`;
    cardFresh(); $('.it').focus({ preventScroll: true });
  }
  /* 달라진 것만 바꾼다. 누가 옷을 갈아입었다고 읽던 카드가 다시 그려지지 않는다 */
  function cardFresh() {
    const mid = box.mid, name = cb.nameOf(mid), own = !!name && mid === cb.me(), it = saved(mid), rest = FIELDS.slice(1).filter(([k]) => it?.[k]);
    const none = !name ? '명부에 없는 사람입니다.' : !came() ? '불러오는 중입니다.' : own ? '아직 소개를 적지 않았습니다. 한 줄만 적어도 됩니다.' : '아직 적은 소개가 없습니다.';
    const html = `${name ? `<p class="it-name"><b>${esc(name)}</b><span>${esc(cb.subOf(mid))}</span></p>` : ''}${it?.line ? `<p class="it-line">${esc(it.line)}</p>` : ''}${rest.length ? `<dl>${rest.map(([k, t]) => `<dt>${t}</dt><dd>${esc(it[k])}</dd>`).join('')}</dl>` : ''}${it ? '' : `<p class="mut">${none}</p>`}`;
    if (html !== text) { text = html; $('.it-text').innerHTML = html; }
    cb.title(name ? `${name} 소개` : '소개', false); $('.it-pic').setAttribute('aria-label', `${name || '모르는 사람'}의 캐릭터. 누르면 연주합니다`);
    const go = order().filter(x => x !== mid).length > 0, edit = $('[data-it="edit"]'); root.querySelectorAll('.it-go').forEach(b => { b.hidden = !go; });
    edit.hidden = !own || !came(); edit.textContent = working(mid) ? '이어서 적기' : it ? '고치기' : '소개 적기'; $('.it-foot').classList.toggle('own', !edit.hidden); draw();
  }
  function step(n) {
    const l = order(), i = l.indexOf(box.mid), to = l[i < 0 ? (n > 0 ? 0 : l.length - 1) : (i + n + l.length) % l.length]; if (!to || to === box.mid) return;
    box.mid = to; until = 0; cardFresh(); const page = root.closest('.modal-backdrop'); if (page) page.scrollTop = 0;
  }
  function wearing(mid) { const raw = cb.data().looks?.[mid], part = cb.part(mid); if (worn.mid !== mid || worn.raw !== raw || worn.part !== part) worn = { mid, raw, part, look: Art.parseLook(raw) || Art.plainLook(hash(mid || ''), part) }; return worn.look; }   // 꾸미지 않았으면 무대에 서 있는 처음 모습이다
  /* 가만히 숨 쉬다가 누르면 연주한다. 움직임을 줄인 기기에서는 자세만 바뀐다 */
  function draw() {
    const cv = $('.it-pic canvas'); if (!cv) return;
    const mid = box.mid, now = performance.now(), calm = still(), play = now < until, seed = hash(mid || ''), look = wearing(mid), own = look.inst === 'my' ? cb.stage?.shelf.get(look.shape)?.art || null : null;
    const n = play ? (calm ? 1 : Math.floor((now - from) / STEP_MS) % 16) : calm ? 0 : Math.floor((now + seed % 1040) / 520) % 2 * 2, blink = !play && !calm && (now + seed % 9000) % 3900 < 140, key = [mid, play, n, blink, worn.raw, worn.part, own && cb.data().art?.[look.shape]?.px].join('|');
    if (key === drawn) return; drawn = key;
    const ctx = cv.getContext('2d'), { ox, oy } = Art.FRAME; ctx.clearRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#d2d2d2'; ctx.fillRect(ox + 2, oy + Art.ROWS - 2, Art.COLS - 4, 3); ctx.drawImage(toCanvas(Art.drawFrame(look, play ? 'play' : 'idle', n, { blink, own })), 0, 0);
  }

  /* ---------------- 적기 ---------------- */
  function form() {
    const mid = box.mid = cb.me(), was = saved(mid), draft = kept.get(mid) || {}; kept.set(mid, draft); box.edit = true; cb.title(was ? '소개 고치기' : '소개 적기', !box.direct);
    root.innerHTML = `<div class="it-form"><p class="mut">적고 싶은 것만 적으면 됩니다. 초대 링크가 있는 부원에게만 보이고, 게스트에게는 보이지 않습니다.</p><fieldset>${FIELDS.map(([k, name, eg], i) => `<div class="q-f"><label for="it-${k}">${name}</label><input type="text" id="it-${k}" data-it-f="${k}" maxlength="${INTRO_MAX}" value="${esc(draft[k] ?? was?.[k] ?? '')}" placeholder="${esc(eg)}" autocomplete="off" enterkeyhint="${i < FIELDS.length - 1 ? 'next' : 'done'}"></div>`).join('')}</fieldset><div class="agg-edit-actions"><span class="sp"></span><button type="button" class="btn ghost" data-it="cancel">취소</button><button type="button" class="btn" data-it="save">저장</button></div></div>`;
    lock(); if (!cb.touch()) $('input:not(:disabled)')?.focus({ preventScroll: true });   // 폰에서는 자판이 카드를 가리니, 누른 칸부터 적는다
  }
  function lock() { const on = !!saving; $('fieldset').disabled = $('[data-it="cancel"]').disabled = on; $('[data-it="save"]').disabled = on || !came(); $('[data-it="save"]').textContent = on ? '저장 중' : '저장'; }
  /* 다른 기기에서 고친 것은 손대지 않은 칸에만 채운다. 적고 있는 칸을 건드리면 한글이 끊긴다 */
  function formFresh() { const now = saved(box.mid), draft = kept.get(box.mid) || {}; for (const t of inputs()) { const k = t.dataset.itF, v = now?.[k] || ''; if (!(k in draft) && t !== writing && t.value !== v) t.value = v; } lock(); }
  function typed(e) { const t = e.target, k = t.dataset?.itF, draft = kept.get(box.mid); if (!k || !draft) return; if (t.value === (saved(box.mid)?.[k] || '')) delete draft[k]; else draft[k] = t.value; }
  async function save() {
    const mid = box.mid, was = saved(mid), next = cleanIntro({ ...was, ...kept.get(mid) }); if (saving) return; if (!mid || mid !== cb.me()) { cb.tell('명부에 없는 이름이라 저장하지 못했습니다'); return; }
    if (!next && !was) { cb.tell('한 칸은 적어 주세요'); inputs()[0].focus(); return; }
    if (same(next, was)) { kept.delete(mid); card(); return; }
    const up = Object.fromEntries(FIELDS.filter(([k]) => (next?.[k] || '') !== (was?.[k] || '')).map(([k]) => [`intro/${mid}/${k}`, next?.[k] ?? null]));   // 바뀐 칸만 보낸다. 다른 기기에서 방금 고친 칸을 덮지 않는다
    saving = mid; lock(); const ok = await cb.save(up, next ? '소개를 저장했습니다' : '소개를 지웠습니다'); saving = '';
    if (ok) kept.delete(mid); if (!root) return; if (!box.edit) cardFresh(); else if (ok) card(); else lock();
  }
  function after(t) { const l = inputs(), i = l.indexOf(t); if (i < 0) return; if (l[i + 1]) l[i + 1].focus(); else save(); }

  /* ---------------- 열고 닫기 ---------------- */
  const press = {
    play() { const now = performance.now(); if (now >= until) from = now; until = now + PLAY_MS; draw(); }, prev() { step(-1); }, next() { step(1); }, edit() { form(); }, save,
    cancel() { kept.delete(box.mid); if (box.direct) cb.close(); else card(); },
  };
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!box.edit) { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); step(n); } return; }
    const t = e.target; if (e.key !== 'Enter' || !t.dataset?.itF) return;
    if (e.isComposing) { composed = e.timeStamp; t.addEventListener('compositionend', () => setTimeout(() => { if (root) after(t); }, 0), { once: true }); return; }   // 한글은 Enter가 글자 완성에 먼저 쓰인다. 완성된 다음에 넘어간다
    e.preventDefault(); if (!e.repeat && e.timeStamp - composed > 60) after(t);   // 완성한 Enter가 한 번 더 오는 브라우저에서 두 칸을 넘어가지 않게
  }
  function mount(el, b) {
    unmount(); root = el; box = b; box.direct ??= !!b.edit; box.mid ||= cb.me() || order()[0];
    const on = (t, k, fn) => { t.addEventListener(k, fn); off.push(() => t.removeEventListener(k, fn)); };
    on(root, 'click', e => { const x = e.target.closest('[data-it]'); if (x && !x.disabled) press[x.dataset.it](); }); on(root, 'input', typed); on(root, 'compositionstart', e => { writing = e.target; }); on(root, 'compositionend', () => { writing = null; }); on(document, 'keydown', key);
    timer = setInterval(() => { if (!document.hidden) draw(); }, STEP_MS / 2); if (box.edit && cb.me()) form(); else card();
  }
  function unmount() { if (!root) return; off.forEach(f => f()); off = []; clearInterval(timer); root = writing = null; for (const mid of [...kept.keys()]) if (!working(mid) && mid !== saving) kept.delete(mid); }
  /* 카드에서 고치러 온 것이면 카드로 돌아간다. 적던 것은 남아 있다 */
  function back() { if (!box?.edit || box.direct) return false; card(); return true; }
  return { mount, unmount, back, refresh() { if (!root) return; if (box.edit) formFresh(); else cardFresh(); }, get kept() { return kept; } };
}
