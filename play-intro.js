// 놀이터의 소개 창: 한 사람의 카드를 보여 주고, 내 카드면 고친다. 냉동 창고의 사람은 부원 누구나 이름과 소개글을 적어 줄 수 있다.
// 저장과 되돌리기는 cb.save가 맡는다. 여기 적는 글은 부원끼리만 보는 것이라 게스트가 읽는 open에는 적지 않는다.
import * as Art from './play-art.js?v=2026123109';
import { coldName, coldPart, hash } from './play-core.js?v=2026123109';
import { esc, still, toCanvas } from './play-ui.js?v=2026123109';

export const INTRO_MAX = 500;                // 소개글 하나의 길이. database.rules.json의 play/intro/text와 같다
/* 처음에는 칸이 여섯이었다. 그때 적은 것은 버리지 않고 소개글 뒤에 이어서 보여 주고, 고쳐서 저장하면 소개글 하나로 합친다 */
export const OLD = [['line', ''], ['music', '좋아하는 음악'], ['song', '같이 하고 싶은 곡'], ['food', '좋아하는 음식'], ['now', '요즘 빠진 것'], ['tmi', 'TMI']];
export const NAME_MAX = 20;                  // 냉동 창고에 적는 이름의 길이. play/ice/name과 같다
const PLAY_MS = 3840, STEP_MS = 120;         // 누르면 두 마디를 연주한다
const SHAKE_MS = 1100;                       // 얼어 있는 사람은 누르면 눈을 뜨고 떤다

/* 줄은 그대로 두고 보이지 않는 글자와 넘치는 빈 줄만 걷는다. 붙여 넣다가 잘리면 이모지 반쪽이 남을 수 있는데, 글자가 아니라서 저장되지 않는다 */
export function tidy(text) {
  if (typeof text !== 'string') return '';
  const t = text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
  return [...t].filter(c => !/^[\ud800-\udfff]$/.test(c)).join('').replace(/ +$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}
/* 저장된 것에서 소개글을 꺼낸다. 적은 것이 없으면 빈 글이다 */
export function introText(raw) {
  return [tidy(raw?.text), ...OLD.map(([k, name]) => { const t = tidy(raw?.[k]).replace(/\s+/g, ' '); return t && name ? `${name}: ${t}` : t; })].filter(Boolean).join('\n');
}

export function createIntro(cb) {
  let root = null, box = null, off = [], timer = 0, text = '', drawn = '', from = 0, until = 0, saving = '', worn = {}, writing = false, ready = false;
  /* 고친 글만 사람마다 {text, seen}으로 남겨 둔다. 손대지 않았으면 저장된 것을 따라간다. seen은 고치기 시작할 때 저장되어 있던 것이다 */
  const kept = new Map(), $ = s => root?.querySelector(s), raw = mid => cb.data()[store()]?.[mid], saved = mid => introText(raw(mid));
  /* 냉동 창고의 카드인가. 사람을 찾는 곳과 저장하는 곳, 고칠 수 있는 사람만 다르다 */
  const cold = () => box?.view === 'ice', store = () => (cold() ? 'ice' : 'intro'), iced = () => cb.stage?.frozen || [], one = id => iced().find(o => o.id === id);
  const who = mid => { if (!cold()) { const name = cb.nameOf(mid); return { name, sub: cb.subOf(mid), own: !!name && mid === cb.me() }; } const o = one(mid); return o ? { name: o.name || '?', sub: `${o.gen}기 ${coldName(o.part)}`.trim(), own: true, blank: !o.name } : { name: '', sub: '', own: false }; };
  const came = () => !!cb.data().came?.[store()], order = () => { if (cold()) return iced().map(o => o.id); const all = cb.roster(), l = (cb.wall?.() || []).filter(mid => all.includes(mid)); return l.length ? l : all; };

  /* ---------------- 카드 ---------------- */
  function card() {
    box.edit = box.direct = false; text = drawn = ''; until = 0;
    root.innerHTML = `<div class="it${cold() ? ' cold' : ''}" tabindex="-1"><button type="button" class="it-pic" data-it="play"><canvas width="${Art.FRAME.w}" height="${Art.FRAME.h}"></canvas></button><div class="it-text" aria-live="polite"></div><div class="it-foot"><button type="button" class="sq it-go" data-it="prev" aria-label="이전 사람">‹</button><button type="button" class="sq it-go" data-it="next" aria-label="다음 사람">›</button><span class="sp"></span><button type="button" class="btn" data-it="edit"></button></div></div>`;
    cardFresh(); $('.it').focus({ preventScroll: true });
  }
  /* 달라진 것만 바꾼다. 누가 옷을 갈아입었다고 읽던 카드가 다시 그려지지 않는다 */
  function cardFresh() {
    const mid = box.mid, { name, sub, own, blank } = who(mid), it = saved(mid);
    const none = cold() ? (!came() ? '불러오는 중입니다.' : !name ? '지금은 창고에 없습니다. 활동하러 나갔습니다.' : blank ? '누구인지 모르는 자리입니다. 아는 분이 이름을 적어 주세요.' : '아직 적은 소개가 없습니다. 아는 분이 적어 주세요.') : !name ? '명부에 없는 사람입니다.' : !came() ? '불러오는 중입니다.' : own ? '아직 소개를 적지 않았습니다. 한 줄만 적어도 됩니다.' : '아직 적은 소개가 없습니다.';
    const html = `${name ? `<p class="it-name"><b>${esc(name)}</b><span>${esc(sub)}</span></p>` : ''}${it ? `<p class="it-about">${esc(it)}</p>` : `<p class="mut">${none}</p>`}`;
    if (html !== text) { text = html; $('.it-text').innerHTML = html; }
    cb.title(name ? `${name} 소개` : '소개', false); $('.it-pic').setAttribute('aria-label', cold() ? `얼어 있는 ${name === '?' || !name ? '모르는 사람' : name}. 누르면 눈을 뜹니다` : `${name || '모르는 사람'}의 캐릭터. 누르면 연주합니다`);
    const go = order().filter(x => x !== mid).length > 0, edit = $('[data-it="edit"]'); root.querySelectorAll('.it-go').forEach(b => { b.hidden = !go; });
    edit.hidden = !own || !came(); edit.textContent = kept.has(mid) ? '이어서 적기' : it ? '고치기' : blank ? '이름 적기' : '소개 적기'; $('.it-foot').classList.toggle('own', !edit.hidden); draw();
  }
  function step(n) {
    const l = order(), i = l.indexOf(box.mid), to = l[i < 0 ? (n > 0 ? 0 : l.length - 1) : (i + n + l.length) % l.length]; if (!to || to === box.mid) return;
    box.mid = to; until = 0; cardFresh(); const page = root.closest('.modal-backdrop'); if (page) page.scrollTop = 0;
  }
  function wearing(mid) { const raw = cb.data().looks?.[mid], part = cb.part(mid); if (worn.mid !== mid || worn.raw !== raw || worn.part !== part) worn = { mid, raw, part, look: Art.parseLook(raw) || Art.plainLook(hash(mid || ''), part) }; return worn.look; }   // 꾸미지 않았으면 무대에 서 있는 처음 모습이다
  /* 가만히 숨 쉬다가 누르면 연주한다. 움직임을 줄인 기기에서는 자세만 바뀐다 */
  function draw() {
    const cv = $('.it-pic canvas'); if (!cv) return; if (cold()) { chill(cv); return; }
    const mid = box.mid, now = performance.now(), calm = still(), play = now < until, seed = hash(mid || ''), look = wearing(mid), own = look.inst === 'my' ? cb.stage?.shelf.get(look.shape)?.art || null : null;
    const n = play ? (calm ? 1 : Math.floor((now - from) / STEP_MS) % 16) : calm ? 0 : Math.floor((now + seed % 1040) / 520) % 2 * 2, blink = !play && !calm && (now + seed % 9000) % 3900 < 140, key = [mid, play, n, blink, worn.raw, worn.part, own && cb.data().art?.[look.shape]?.px].join('|');
    if (key === drawn) return; drawn = key;
    const ctx = cv.getContext('2d'), { ox, oy } = Art.FRAME; ctx.clearRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#d2d2d2'; ctx.fillRect(ox + 2, oy + Art.ROWS - 2, Art.COLS - 4, 3); ctx.drawImage(toCanvas(Art.drawFrame(look, play ? 'play' : 'idle', n, { blink, own })), 0, 0);
  }

  /* 얼음 속에서 눈을 감고 있다. 누르면 눈을 뜨고 잠깐 떤다 */
  function chill(cv) {
    const o = one(box.mid), now = performance.now(), awake = now < until, dx = awake && !still() ? [0, 1, 0, -1][Math.floor((now - from) / 55) % 4] : 0, key = ['ice', box.mid, o?.part, !o?.name, awake, dx].join('|'); if (key === drawn) return; drawn = key;
    const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, cv.width, cv.height); if (!o) return; ctx.drawImage(toCanvas(Art.drawIce(Art.drawFrame(Art.plainLook(hash(o.id), coldPart(o.part)), 'idle', 0, { blink: !awake }), { unknown: !o.name })), dx, 0);
  }

  /* ---------------- 적기 ---------------- */
  function form() {
    const mid = box.mid = cold() ? box.mid : cb.me(), was = saved(mid); box.edit = true; cb.title(cold() ? who(mid).sub : was ? '소개 고치기' : '소개 적기', !box.direct);
    root.innerHTML = `<div class="it-form"><p class="mut" id="it-why" role="status"></p><fieldset>${cold() ? `<input type="text" id="it-name" maxlength="${NAME_MAX}" placeholder="이름" aria-label="이름" autocomplete="off">` : ''}<textarea id="it-text" rows="7" maxlength="${INTRO_MAX}" aria-label="소개글" aria-describedby="it-why it-count"></textarea><p class="it-count mut" id="it-count"></p></fieldset><div class="agg-edit-actions"><span class="sp"></span><button type="button" class="btn ghost" data-it="cancel">취소</button><button type="button" class="btn" data-it="save">저장</button></div></div>`;
    $('#it-text').value = kept.get(mid)?.text ?? was; if (cold()) $('#it-name').value = kept.get(mid)?.name ?? nameIn(mid); lock(); if (!cb.touch()) (cold() && !nameIn(mid) ? $('#it-name:not(:disabled)') : $('textarea:not(:disabled)'))?.focus({ preventScroll: true });   // 폰에서는 자판이 카드를 가리니, 눌렀을 때부터 적는다
  }
  const nameIn = mid => (typeof raw(mid)?.name === 'string' ? raw(mid).name : '');
  /* 저장된 소개를 받기 전에는 적지 못한다. 받기 전에 적으면 이미 적어 둔 것을 모르고 덮는다 */
  function lock() {
    const on = !!saving, t = $('#it-text'), put = (el, s) => { if (el.textContent !== s) el.textContent = s; }, k = kept.get(box.mid), other = !on && k && (tidy(raw(box.mid)?.text) !== tidy(k.seen.text) || cold() && nameIn(box.mid) !== (k.seen.name || ''));
    $('fieldset').disabled = $('[data-it="save"]').disabled = on || !came(); $('[data-it="cancel"]').disabled = on; put($('[data-it="save"]'), on ? '저장 중' : '저장'); put($('#it-count'), `${t.value.length} / ${INTRO_MAX}`);
    t.placeholder = came() ? '자유롭게 적어 주세요' : '불러오는 중입니다.'; put($('#it-why'), other ? (cold() ? '그 사이 다른 사람이 고쳤습니다. 저장하면 여기 적은 것으로 바뀝니다.' : '그 사이 다른 기기에서 소개를 고쳤습니다. 저장하면 이 글로 바뀝니다.') : '초대 링크가 있는 부원에게만 보이고, 게스트에게는 보이지 않습니다.');
  }
  /* 다른 기기에서 고친 것은 손대지 않았을 때만 채운다. 적고 있는 칸을 건드리면 한글이 끊긴다 */
  function formFresh() { const t = $('#it-text'), now = saved(box.mid); if (!kept.has(box.mid) && !writing) { if (t.value !== now) t.value = now; const n = $('#it-name'); if (n && n.value !== nameIn(box.mid)) n.value = nameIn(box.mid); } lock(); }
  function typed(e) { if (!/^it-(text|name)$/.test(e.target.id)) return; const v = $('#it-text').value, name = $('#it-name')?.value; if (v === saved(box.mid) && (name === undefined || name === nameIn(box.mid))) kept.delete(box.mid); else kept.set(box.mid, { text: v, name, seen: kept.get(box.mid)?.seen || { ...raw(box.mid) } }); lock(); }
  /* 얼어 있는 사람의 것. 고친 칸만 저장해서, 그 사이 남이 적은 다른 칸을 덮지 않는다 */
  async function saveCold() {
    const id = box.mid, k = kept.get(id), name = tidy(k?.name ?? nameIn(id)).replace(/\s+/g, ' '), text = tidy(k?.text ?? saved(id)), up = {}; if (saving || !came()) return; if (!one(id)) { cb.tell('지금은 창고에 없는 사람이라 저장하지 못했습니다'); return; }
    if (text.length > INTRO_MAX || name.length > NAME_MAX) { cb.tell(name.length > NAME_MAX ? `이름은 ${NAME_MAX}자까지 적을 수 있습니다` : `${INTRO_MAX}자까지 적을 수 있습니다`); return; }
    if (k && name !== tidy(k.seen.name)) up[`ice/${id}/name`] = name || null; if (k && text !== tidy(k.seen.text)) up[`ice/${id}/text`] = text || null; if (!Object.keys(up).length) { kept.delete(id); card(); return; }
    saving = id; lock(); const ok = await cb.save(up, '저장했습니다'); saving = ''; if (ok) kept.delete(id); if (!root) return; if (!box.edit) cardFresh(); else if (ok && box.mid === id) card(); else lock();
  }
  async function save() {
    if (cold()) { await saveCold(); return; }
    const mid = box.mid, was = saved(mid), k = kept.get(mid), next = tidy(k?.text ?? was); if (saving || !came()) return; if (!mid || mid !== cb.me()) { cb.tell('명부에 없는 이름이라 저장하지 못했습니다'); return; }
    if (!next && !was) { cb.tell('소개글을 적어 주세요'); $('#it-text').focus(); return; }
    if (next.length > INTRO_MAX) { cb.tell(`${INTRO_MAX}자까지 적을 수 있습니다`); $('#it-text').focus(); return; }
    if (next === was) { kept.delete(mid); card(); return; }
    const now = raw(mid), up = { [`intro/${mid}/text`]: next || null }; for (const [o] of OLD) if (now?.[o] != null && now[o] === k.seen[o]) up[`intro/${mid}/${o}`] = null;   // 예전 칸에 적은 것은 이 글에 들어 있다. 고치는 사이에 새로 들어온 것은 들어 있지 않으니 남겨 둔다
    saving = mid; lock(); const ok = await cb.save(up, next ? '소개를 저장했습니다' : '소개를 지웠습니다'); saving = '';
    if (ok) kept.delete(mid); if (!root) return; if (!box.edit) cardFresh(); else if (ok && box.mid === mid) card(); else lock();   // 저장하는 사이에 다른 사람의 칸을 열었으면 그대로 둔다
  }

  /* ---------------- 열고 닫기 ---------------- */
  const press = {
    play() { const now = performance.now(); if (now >= until) from = now; until = now + (cold() ? SHAKE_MS : PLAY_MS); draw(); }, prev() { step(-1); }, next() { step(1); }, edit() { form(); }, save,
    cancel() { kept.delete(box.mid); if (box.direct) cb.close(); else card(); },
  };
  function key(e) {
    if (box.edit || e.metaKey || e.ctrlKey || e.altKey) return;
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); step(n); }
  }
  const show = () => { ready = came(); if (box.edit && (cold() || cb.me())) form(); else card(); };   // 받기 전에 열었으면 받고 나서 다시 그린다
  function mount(el, b) {
    unmount(); root = el; box = b; box.direct ??= !!b.edit; box.mid ||= !cold() && cb.me() || order()[0];
    const on = (t, k, fn) => { t.addEventListener(k, fn); off.push(() => t.removeEventListener(k, fn)); };
    on(root, 'click', e => { const x = e.target.closest('[data-it]'); if (x && !x.disabled) press[x.dataset.it](); }); on(root, 'input', typed); on(root, 'compositionstart', () => { writing = true; }); on(root, 'compositionend', () => { writing = false; }); on(document, 'keydown', key);
    timer = setInterval(() => { if (!ready && came()) show(); if (!document.hidden) draw(); }, STEP_MS / 2); show();
  }
  function unmount() { if (!root) return; off.forEach(f => f()); off = []; clearInterval(timer); root = null; writing = false; }
  /* 카드에서 고치러 온 것이면 카드로 돌아간다. 적던 것은 남아 있다 */
  function back() { if (!box?.edit || box.direct) return false; card(); return true; }
  return { mount, unmount, back, refresh() { if (!root) return; if (!ready && came()) show(); else if (box.edit) formFresh(); else cardFresh(); }, get kept() { return kept; } };
}
