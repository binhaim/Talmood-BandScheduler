// 실제 브라우저로 화면을 처음부터 끝까지 눌러 본다. 가상의 데이터만 쓰고 바깥 요청은 모두 막는다.
//   npm run test:browser            전부
//   npm run test:browser -- 배정     이름에 '배정'이 들어간 것만
//   BROWSER=webkit npm run test:browser   사파리 엔진으로. 처음 한 번 npx playwright install webkit
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium, webkit } from 'playwright';
import * as Core from '../play-core.js';
import * as Art from '../play-art.js';
import { keyed, startPreview } from './preview-server.mjs';
import * as Bug from '../play-bug.js';
import { formatSong, SONGS } from '../play-sound.js';

const TODAY = '2026-09-09';   // 수요일. 화면의 시계도 이 날 오후 3시에 멈춰 둔다
const day = n => new Date(Date.UTC(2026, 8, 7 + n)).toISOString().slice(0, 10);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.BROWSER_EXECUTABLE_PATH || (existsSync(CHROME) ? CHROME : undefined);
const canvasScript = await readFile(createRequire(import.meta.url).resolve('html2canvas/dist/html2canvas.min.js'), 'utf8');
const artifacts = new URL('../test-results/browser/', import.meta.url).pathname;
await mkdir(artifacts, { recursive: true });
const safari = process.env.BROWSER === 'webkit';
const browser = await (safari ? webkit.launch() : chromium.launch({ headless: true, executablePath }));

/* 화면 하나를 새 서버와 새 브라우저 창에서 연다 */
async function open(width, path = '', userAgent) {
  const server = await startPreview({ sample: true, badge: false, port: 0, today: TODAY });
  const phone = width < 600;
  const outside = [], errors = [], rooms = [], person = async () => {   // 쿠키도 저장된 것도 따로인 다른 사람
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 950 }, isMobile: phone, hasTouch: phone, userAgent, timezoneId: 'Asia/Seoul', locale: 'ko-KR', permissions: safari ? [] : ['clipboard-read', 'clipboard-write'] });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost' || url.protocol === 'blob:') return route.continue();
    if (url.href.includes('/html2canvas@1.4.1/')) return route.fulfill({ contentType: 'application/javascript', body: canvasScript });
    outside.push(url.hostname); return route.abort();
  }); rooms.push(context); return context; };
  const context = await person(), newPage = async (where = context) => {
    const page = await where.newPage(); page.setDefaultTimeout(6000);
    page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
    page.on('console', m => { if (m.type() === 'error' && (/^\w*Error: [^]*ClockController/.test(m.text()) || m.text().startsWith('play failed'))) errors.push(m.text()); });   // 멈춰 둔 시계는 타이머 안의 오류를 던지지 않고 적기만 한다
    await page.clock.setFixedTime(new Date(`${TODAY}T15:00:00+09:00`));
    return page;
  };
  const page = await newPage();
  const t = {
    page, data: server.data, outer: server.outer, url: server.url, key: server.key, width, phone, newPage, other: async () => newPage(await person()),
    until: async (check, message) => { for (let i = 0; i < 100; i++) { if (await check()) return; await page.waitForTimeout(30); } assert.fail(typeof message === 'function' ? message() : message); },
    remote: updates => fetch(`${server.url}__preview/write`, { method: 'POST', body: JSON.stringify({ updates: Object.fromEntries(Object.entries(updates).map(([path, value]) => [`b/${server.key}/${path}`, value])) }) }),   // 다른 기기가 바꾼 것처럼
    offline: on => (on ? page.route('**/__preview/{write,swap}', r => r.abort()) : page.unroute('**/__preview/{write,swap}')),
    undo: async () => { await page.waitForTimeout(200); await page.keyboard.press('Meta+z'); },   // 서버에 적힌 뒤 화면이 저장이 끝난 것을 알 때까지 잠깐 걸린다. 그 전에 누르면 앞의 것을 되돌린다
    box: async locator => {   // 다시 그려지는 중이 아닌, 자리를 잡은 뒤의 위치
      for (let i = 0, last = ''; i < 60; i++) {
        const box = await locator.boundingBox({ timeout: 6000 }).catch(() => null), now = JSON.stringify(box);
        if (box && now === last) return box;
        last = now; await page.waitForTimeout(40);
      }
      assert.fail('자리를 잡지 못했다');
    },
    toast: () => page.locator('.toast').last().textContent(),
    point: (date, minutes) => page.evaluate(([date, minutes]) => {   // 시간표 위의 한 시각
      const col = document.querySelector(`.wk-day[data-date="${date}"]`), tl = col.closest('.tl'), r = col.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + (minutes - tl.dataset.from) * tl.dataset.ppm];
    }, [date, minutes]),
    drag: async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 6, from[1] + 6); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up(); },
    hold: async (from, to, stay = 0, during) => {   // 손가락으로 길게 눌러 끌기. during은 누르고 기다리는 사이에 일어나는 일
      const cdp = await context.newCDPSession(page), send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
      await send('touchStart', from); await during?.(); await page.waitForTimeout(420);
      for (let i = 1; i <= 8; i++) { await send('touchMove', from.map((v, k) => v + (to[k] - v) * i / 8)); await page.waitForTimeout(16); }
      if (stay) await page.waitForTimeout(stay);
      await send('touchEnd');
    },
    flick: async (from, to) => {   // 손가락으로 빠르게 넘기기. to가 없으면 잠깐 대기만
      const cdp = await context.newCDPSession(page), send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
      await send('touchStart', from); await page.waitForTimeout(to ? 0 : 40);
      if (to) for (let i = 1; i <= 6; i++) { await send('touchMove', from.map((v, k) => v + (to[k] - v) * i / 6)); await page.waitForTimeout(10); }
      await send('touchEnd');
    },
    show: l => l.evaluate(x => x.scrollIntoView({ block: 'nearest' })),   // 화면이 다시 그려지는 중이어도 놓치지 않는다
    fits: async name => { assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px ${name}: 가로로 넘친다`); },
    aligned: async name => {   // 머리글이 아래 칸과 어긋나지 않는다
      const [heads, cols] = await page.evaluate(() => ['.tl-hs > *', '.wk-day'].map(s => [...document.querySelectorAll(s)].map(x => Math.round(x.getBoundingClientRect().left))));
      assert.ok(cols.length && heads.length === cols.length && heads.every((x, i) => Math.abs(x - cols[i]) <= 1), `${width}px ${name}: 머리글 ${heads} 칸 ${cols}`);
    },
    shot: name => page.screenshot({ path: `${artifacts}${width}-${name}.png`, animations: 'disabled' }),
    close: async () => { for (const room of rooms) await room.close(); server.close(); assert.deepEqual(errors, [], '화면 오류'); },
  };
  await page.goto(path === null ? server.url : keyed(server.url + path, server.key));   // null: 열쇠 없이 처음 온 사람
  await page.locator('main .main, main section').first().waitFor();
  await page.waitForTimeout(250);   // 처음 읽어 온 값들이 다 그려질 때까지
  return t;
}
const starts = (schedule, date) => Object.keys(schedule || {}).filter(k => k.startsWith(date)).sort().map(k => k.slice(11));
const halves = (away, only = '') => Object.entries(away || {}).filter(([d]) => d.startsWith(only)).reduce((n, [, h]) => n + [...h].reduce((s, x) => s + parseInt(x, 16).toString(2).replaceAll('0', '').length, 0), 0);   // 적어 둔 30분 칸의 수

/* 5칸 펌프를 끝까지 친다: 올라온 화살표가 위의 자리에 겹치는 순간을 캔버스의 색으로 보고 그 칸을 밟는다. step은 [왼쪽 아래, 왼쪽 위, 가운데, 오른쪽 위, 오른쪽 아래]의 키이거나, 칸을 받아 손가락으로 누르는 함수 */
const PUMP_INK = [[53, 184, 255], [255, 68, 112], [255, 201, 51], [255, 68, 112], [53, 184, 255]];
async function pumpAlong(page, step) {
  if (typeof step === 'function') await page.exposeFunction('pumpStep', step);
  await page.evaluate(([ink, keys]) => {
    const was = [], loop = () => {
      const c = document.querySelector('#gmCanvas'); if (!c) return; const x = c.getContext('2d'), d = devicePixelRatio, lw = Math.floor(Math.min(c.width / 5, 100 * d)), left = Math.round((c.width - lw * 5) / 2), z = Math.floor(lw * 0.88 / 17), line = Math.round((keys ? 46 : 12) * d + 17 * z / 2);
      for (let l = 0; l < 5; l++) { const q = x.getImageData(Math.round(left + (l + 0.5) * lw), line - (l === 0 || l === 4 ? 1 : 6) * z, 1, 1).data, on = ink[l].every((v, i) => Math.abs(v - q[i]) < 12); if (on && !was[l]) { if (keys) document.dispatchEvent(new KeyboardEvent('keydown', { code: keys[l], bubbles: true, cancelable: true })); else window.pumpStep(l); } was[l] = on; }
      requestAnimationFrame(loop); }; loop(); }, [PUMP_INK, typeof step === 'function' ? null : step]);
}
const seg = (page, k, v) => page.locator(`[data-gm="${k}"][data-v="${v}"]`), rankText = async page => (await page.locator('.gm-r').innerText()).replace(/\s+/g, ' ').trim();

const flows = {
  '모든 화면': { widths: [1440, 390, 320], path: '', async run(t) {
    const { page } = t;
    for (const view of ['agenda', 'month', 'week', 'day']) {
      await page.locator(`[data-act="aggview"][data-v="${view}"]`).click();
      await page.locator('.wk-ev,.agg-event,.agenda-event,.agg-cell .ch').first().waitFor(); await t.fits(view); await t.shot(`home-${view}`);
      if (view === 'week' || view === 'day') await t.aligned(view);
    }
    if (t.phone) {   // 폰에서 내리고 넘겨도 요일 줄이 따라온다
      await page.locator('[data-act="aggview"][data-v="week"]').click(); await page.evaluate(() => { window.scrollBy(0, 300); document.querySelector('.tl-sc').scrollLeft = 224; }); await page.waitForTimeout(300); await t.aligned('넘긴 뒤');
      assert.ok(await page.evaluate(() => Math.abs(document.querySelector('.tl-pin').getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom) <= 1), '내려도 요일 줄이 위에 붙어 있다');
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    for (const tab of ['mine', 'projects', 'play', 'members']) { await page.locator(`[data-act="hometab"][data-tab="${tab}"]`).first().click(); await t.fits(tab); await t.shot(tab); }
    await page.goto(`${t.url}?p=WINTER#results`); await page.locator('.tile').first().waitFor(); await t.fits('배정'); await t.shot('results');
    for (const tab of ['participate', 'detail', 'setup']) { await page.locator(`[data-act="tab"][data-tab="${tab}"]`).first().click(); await page.waitForTimeout(60); await t.fits(tab); await t.shot(tab); if (tab === 'detail') { await t.aligned(tab); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.seen .zone')].map(x => x.textContent).filter(x => /됨|\d:\d/.test(x))), [], '가능 현황의 칸에는 안 되는 사람 이름만 있다'); } }
    await page.locator('[data-act="help"]').filter({ visible: true }).first().click(); await page.locator('#modal-host .modal').waitFor(); await page.goBack(); await page.locator('#modal-host .modal').waitFor({ state: 'detached' }); assert.match(page.url(), /#setup$/, '창이 떠 있으면 뒤로 가기는 창부터 닫는다');
    await page.goBack(); await page.waitForTimeout(60); assert.match(page.url(), /#detail$/, '뒤로 가기는 앞서 본 탭으로 간다');
    if (t.phone) return;   // 컴퓨터에서 창만 좁힌 때에는 메뉴가 단추 바로 밑에 뜨고, 다른 단추는 한 번에 눌린다
    await page.setViewportSize({ width: 850, height: 900 }); await page.goto(`${t.url}#week/${TODAY}`); await page.locator('.wk-ev').first().waitFor(); await page.waitForTimeout(200); const menu = page.locator('details.menu').first(); await menu.locator('summary').click();
    assert.ok(await menu.evaluate(x => x.querySelector('div').getBoundingClientRect().top - x.querySelector('summary').getBoundingClientRect().bottom) < 12, '메뉴가 단추 밑에 있다'); await page.locator('[data-act="aggview"][data-v="month"]').click(); await page.locator('.agg-cell').first().waitFor({ timeout: 2000 });
  } },

  '일정 추가': { widths: [1440, 390], async run(t) {
    const { page } = t, find = title => Object.values(t.data.events).find(e => e.title === title);
    await page.locator('[data-act="aggadd"]').click();
    await page.locator('#qTitle').fill('여름 엠티 회의'); await page.keyboard.press('Enter');
    await page.locator('#pp-q').fill('ㄱㄹ'); assert.equal(await page.locator('#ppl-q .pi b').first().textContent(), '가람', '초성으로 찾는다');
    await page.keyboard.press('Enter');
    await page.locator('#pp-q').fill('나래, 다온결 '); await page.waitForTimeout(80);
    assert.equal(await page.locator('#ppc-q .pc').count(), 3, '여러 이름을 한 번에 넣는다');
    await page.locator('#pp-q').fill('43'); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
    assert.equal(await page.locator('#ppc-q .pc').count(), 7, '기수를 치면 그 기수를 모두 넣는다');
    await page.locator('#qNote').fill('회비 이야기');
    await page.evaluate(() => { window.kept = document.querySelector('#qTitle'); }); await t.remote({ 'members/m_ga/part': 'k' }); await page.waitForTimeout(120);
    assert.ok(await page.evaluate(() => window.kept === document.querySelector('#qTitle')), '다른 사람이 무언가 바꿔도 쓰던 창은 그대로다');
    await t.fits('일정 추가'); await t.shot('quick');
    await t.offline(true); await page.locator('[data-act="qsave"]').click(); await page.locator('.agg-edit-error').waitFor();
    assert.equal(await page.locator('#qTitle').inputValue(), '여름 엠티 회의', '저장에 실패해도 적은 것이 남는다'); assert.equal(find('여름 엠티 회의'), undefined);
    await t.offline(false); await page.locator('[data-act="qsave"]').click(); await t.until(() => find('여름 엠티 회의'), '다시 누르면 저장된다');
    assert.deepEqual([Object.keys(find('여름 엠티 회의').people).length, find('여름 엠티 회의').note], [7, '회비 이야기']);
    await page.locator('#modal-host .modal').waitFor({ state: 'detached' });   // 창이 닫힌 뒤에야 ⌘Z가 일정을 되돌린다
    if (!t.phone) { await t.undo(); await t.until(() => !find('여름 엠티 회의'), '⌘Z로 되돌린다'); }
  } },

  '합주와 개인 연습 넣기': { widths: [1440, 390], async run(t) {
    const { page } = t, song = () => t.data.projects.WINTER.schedule.s8;
    await page.locator('[data-act="aggadd"]').click(); await page.locator('#qTitle').fill('막차'); await page.locator('#qTitleList button').first().click();
    await page.locator('#qDate').fill(day(4)); await page.locator('#qFrom').selectOption('1380'); await page.waitForTimeout(60);
    await page.locator('[data-act="qsave"]').click(); await t.until(song, '곡 이름을 고르면 그 프로젝트의 합주로 들어간다');
    assert.deepEqual(starts(song(), day(4)), ['23:00', '23:30', '24:00', '24:30']);
    await page.locator('[data-act="aggadd"]').click(); await page.locator('#qTitle').fill('개인 연습'); await page.keyboard.press('Enter');
    await page.locator('#pp-q').fill('라온'); await page.keyboard.press('Enter');
    await page.locator('#qDate').fill(day(6)); await page.locator('#qFrom').selectOption('600'); await page.locator('#qTo').selectOption('690');
    await page.locator('[data-act="qsave"]').click(); await t.until(() => t.data.roomBoard[day(6)]?.d, '개인 연습은 동방 사용표의 자기 세션 칸에 적힌다');
    assert.deepEqual(Object.keys(t.data.roomBoard[day(6)].d), ['10:00', '10:30', '11:00']);
    await page.locator('.modal').waitFor({ state: 'detached' }); await page.waitForTimeout(300); await page.goto(t.url); await page.locator(`[data-act="aggview"][data-v="week"]`).click();
    const mine = page.locator('.wk-ev.per', { hasText: '보라별' }).first(); await t.show(mine); await mine.click();
    await page.locator('#aggPFrom').selectOption('1500'); await page.locator('#aggPTo').selectOption('1560');
    assert.match(await page.locator('#aggPersonalActual').textContent(), /9\/8 \(화\) 01:00~02:00/, '자정을 넘기면 실제 날짜를 알려 준다');
    await page.locator('[data-act="aggeditsave"]').click(); await t.until(() => t.data.roomBoard[day(0)].v['25:00'], '연습 시간을 고친다');
    assert.equal(t.data.roomBoard[day(0)].v['19:00'], undefined);
  } },

  '홈에서 끌기': { widths: [1440], async run(t) {
    const { page } = t, event = () => t.data.events.e1, block = page.locator('.wk-ev', { hasText: '운영진 회의' });
    const before = structuredClone(event()), box = await t.box(block), [x, y] = await t.point(day(4), 14 * 60);
    await t.drag([box.x + 30, box.y + 8], [x, y + 8]); await t.until(() => event().start !== before.start, '일정을 끌어 옮긴다');
    assert.equal(event().end - event().start, before.end - before.start);
    await t.undo(); await t.until(() => event().start === before.start, '되돌린다');
    const b = await t.box(block); await t.drag([b.x + 60, b.y + b.height - 3], [b.x + 60, b.y + b.height + 22]);
    await t.until(() => event().end > before.end, '아래 끝을 끌면 길어진다'); assert.equal(event().start, before.start);
    await block.click(); await page.locator('[data-act="popdel"]').click(); await t.until(() => !event(), '지운다');
    await page.locator('.toast button').last().click(); await t.until(event, '알림에서 되돌린다');
    await page.keyboard.press('/'); await page.keyboard.type('ㅍㄹ'); await page.waitForTimeout(80);
    assert.match(await page.locator('#findList button').first().textContent(), /파란 우산/, '어디서든 /로 찾는다');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.locator('[data-act="hometab"][data-tab="members"]').first().click(); await page.locator('.mb-col').first().waitFor(); await page.locator('[data-act="miniday"]:not(.today)').nth(20).click(); await page.waitForURL(u => !u.hash.startsWith('#members'));
    await page.waitForTimeout(150); await page.goBack(); await page.waitForURL(u => u.hash === '#members');   // 작은 달력으로 옮겨 간 뒤에도 뒤로 가면 보던 곳으로
  } },

  '배정 보드': { widths: [1440, 390], path: '?p=WINTER#results', async run(t) {
    const { page } = t, schedule = () => t.data.projects.WINTER.schedule;
    if (t.phone) {
      await page.locator('.tile', { hasText: '막차' }).click({ position: { x: 24, y: 20 } }); const zone = page.locator('.zone[data-act="zone"]').first(); await zone.waitFor();
      await zone.scrollIntoViewIfNeeded(); await zone.click(); await t.until(() => schedule().s8, '곡을 누르고 자리를 누르면 놓인다'); await t.shot('placed'); return;
    }
    const tile = page.locator('.tile', { hasText: '막차' }); await tile.scrollIntoViewIfNeeded();
    const from = await t.box(tile), [x, y] = await t.point(day(4), 23 * 60);
    await page.mouse.move(from.x + 24, from.y + 30); await page.mouse.down(); await page.mouse.move(from.x + 50, from.y + 20, { steps: 3 });
    assert.ok(await page.locator('.zone').count() > 0, '집으면 되는 시간이 보인다'); await t.shot('drag');
    await page.mouse.move(x, y + 4, { steps: 8 }); await page.mouse.up(); await t.until(() => schedule().s8, '곡을 시간표로 끌어 놓는다');
    await t.undo(); await t.until(() => !schedule().s8, '되돌린다');
    const last = page.locator('.wk-ev', { hasText: '종이비행기' }), size = await t.box(last);
    await t.drag([size.x + 60, size.y + size.height - 3], [size.x + 60, size.y + size.height - 29]); await t.until(() => Object.keys(schedule().s5).length === 1, '끝을 끌어 줄인다');
    const other = await t.newPage(); await other.goto(`${t.url}?p=WINTER#results`); await other.locator('.wk-ev', { hasText: '유성' }).waitFor();
    await page.locator('.wk-ev', { hasText: '유성' }).click(); await page.locator('[data-act="poplen"]').selectOption('90'); await t.until(() => Object.keys(schedule().s4).length === 3, '길이를 골라 바꾼다');
    await other.locator('.wk-ev', { hasText: '20:00~21:30' }).first().waitFor();   // 다른 창에도 바로 보인다
  } },

  '모든 곡 한눈에': { widths: [1440, 390, 320], path: '?p=WINTER#results', async run(t) {
    const { page } = t, schedule = () => t.data.projects.WINTER.schedule, menu = async act => { await page.locator('details.menu summary', { hasText: '보기' }).click(); await page.locator(`.menu[open] [data-act="${act}"]`).click(); await page.keyboard.press('Escape'); };
    const minutes = () => page.evaluate(() => [...document.querySelectorAll('.strip')].reduce((n, x) => n + (x.dataset.b - x.dataset.a), 0)), modes = v => page.locator(`[data-act="resultsmode"][data-v="${v}"]`);
    const spot = (sid, date, min) => page.evaluate(([sid, date, min]) => { const el = [...document.querySelectorAll(`.wk-day[data-date="${date}"] .strip[data-sid="${sid}"]`)].find(x => +x.dataset.a <= min && +x.dataset.b > min), tl = el.closest('.tl'), r = el.getBoundingClientRect(); return [r.left + r.width / 2, el.closest('.wk-day').getBoundingClientRect().top + (min - tl.dataset.from) * tl.dataset.ppm + 4]; }, [sid, date, min]);
    const look = (date, top) => t.phone && page.evaluate(([d, y]) => { const sc = document.querySelector('.tl-sc'); sc.scrollLeft = document.querySelector(`.wk-day[data-date="${d}"]`).offsetLeft - 60; scrollTo(0, y); }, [date, top]).then(() => page.waitForTimeout(300));
    await page.locator('.strip').first().waitFor(); assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.strip')].map(x => x.dataset.sid)).size), 8, '여덟 곡의 되는 시간이 모두 보인다'); await t.aligned('모든 곡'); await t.fits('모든 곡'); await t.shot('every');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.wk-day')].flatMap(d => { const l = [...d.querySelectorAll('.strip,.wk-ev')].map(x => [x, x.getBoundingClientRect()]); return l.flatMap(([a, p], i) => l.slice(i + 1).filter(([, q]) => p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1).map(([b]) => `${d.dataset.date} ${a.textContent} / ${b.textContent}`)); })), [], '띠와 합주가 서로 덮지 않는다');
    if (!t.phone) {
      assert.ok(await page.evaluate(() => { const x = document.querySelector('.tl-sc'); return x.scrollWidth <= x.clientWidth + 1; }), '한 주가 옆으로 넘기지 않고 다 보인다');
      const at = await spot('s8', day(1), 19 * 60); await page.mouse.move(...at); assert.equal(await page.locator('#tip').textContent(), '막차19:00~21:00', '대면 곡 이름과 놓일 시각이 보인다'); assert.equal(await page.locator('.strip .band').count(), 1); await t.shot('every-hover');
      await page.mouse.click(...at); await t.until(() => schedule().s8, '누르면 거기부터 곡 길이만큼 잡힌다'); assert.deepEqual(starts(schedule().s8, day(1)), ['19:00', '19:30', '20:00', '20:30']); await page.locator('.wk-ev', { hasText: '막차' }).waitFor(); assert.match(await t.toast(), /‘막차’/);
      assert.equal(await page.locator('#tip').count(), 0); assert.ok(await page.evaluate(d => [...document.querySelectorAll(`.wk-day[data-date="${d}"] .strip`)].every(x => x.dataset.b <= 1140 || x.dataset.a >= 1260), day(1)), '잡힌 시간에는 다른 곡의 띠도 없다');
      await t.undo(); await t.until(() => !schedule().s8, '되돌린다'); await page.locator('.wk-ev', { hasText: '막차' }).waitFor({ state: 'detached' });
      const a = await spot('s8', day(1), 18 * 60), b = await spot('s8', day(1), 19 * 60); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(b[0], b[1], { steps: 6 }); await page.locator('#tip', { hasText: '막차18:00~19:30' }).waitFor(); await page.mouse.up();
      await t.until(() => schedule().s8, '끌면 끈 만큼 잡힌다'); assert.deepEqual(starts(schedule().s8, day(1)), ['18:00', '18:30', '19:00']); assert.equal(await page.locator('.modal').count(), 0); await t.undo(); await t.until(() => !schedule().s8, '되돌린다');
      const nine = page.locator('.wk-ev', { hasText: 'Highway 9' }), keys9 = () => Object.keys(schedule().s3).sort().join(), was9 = keys9(), box9 = await t.box(nine), day9 = await t.box(page.locator(`.wk-day[data-date="${day(4)}"]`)); await t.drag([box9.x + 30, box9.y + 40], [day9.x + 50, box9.y + 40]); await t.until(() => keys9() !== was9, '잡힌 합주를 다른 날로 옮긴다');
      assert.deepEqual(starts(schedule().s3, day(4)), ['21:30', '22:00', '22:30', '23:00'], '옆으로만 끌면 시각은 그대로다. 집을 때 표가 움직이지 않는다'); await t.undo(); await t.until(() => keys9() === was9, '되돌린다');
      const long = () => page.locator('.tile', { hasText: '막차' }).locator('select').inputValue(), usual = await long(), tiny = await spot('s8', day(5), 17 * 60 + 30); await page.mouse.click(...tiny); await t.until(() => schedule().s8, '짧은 띠를 누른다'); assert.deepEqual(starts(schedule().s8, day(5)), ['17:30']); await page.locator('.wk-ev', { hasText: '막차' }).waitFor(); assert.equal(await long(), usual, '짧은 띠에 한 번 놓아도 그 곡의 길이는 그대로다'); await t.undo(); await t.until(() => !schedule().s8, '되돌린다'); await page.locator('.wk-ev', { hasText: '막차' }).waitFor({ state: 'detached' });
      await page.locator('.fold').first().click(); await page.waitForTimeout(200); const seen = await spot('s8', day(1), 19 * 60); await page.mouse.move(...seen); await page.locator('#tip').waitFor(); await page.mouse.wheel(0, 60); await page.waitForTimeout(300); const tip = (await page.locator('#tip').textContent()).slice(2); await page.mouse.click(...seen); await t.until(() => schedule().s8, '바퀴를 굴린 뒤 누른다'); assert.equal(starts(schedule().s8, day(1))[0], tip.slice(0, 5), '보이던 시각에 놓인다'); await t.undo(); await t.until(() => !schedule().s8, '되돌린다'); await page.locator('.wk-ev', { hasText: '막차' }).waitFor({ state: 'detached' });
      const top = await spot('s7', day(0), 17 * 60), floor = await page.evaluate(() => document.querySelector('.tl-sc').getBoundingClientRect().bottom - 6); await page.mouse.move(...top); await page.mouse.down(); await page.mouse.move(top[0], floor, { steps: 8 }); await page.waitForTimeout(700); assert.match(await page.locator('#tip').textContent(), /17:00~/, '화면이 저절로 넘어가도 끌기 시작한 시각은 그대로다'); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(150); assert.ok(!starts(schedule().s7 || {}, day(0)).length); await page.reload(); await page.locator('.strip').first().waitFor();
      await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(250); await page.locator('details.menu summary', { hasText: '보기' }).click(); assert.ok(await page.evaluate(() => [...document.querySelectorAll('.menu[open] button')].every(b => { const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(x); })), '좁은 창에서도 메뉴가 다른 것에 가리지 않는다'); await page.keyboard.press('Escape'); await page.setViewportSize({ width: t.width, height: 900 }); await page.waitForTimeout(250);
      await page.locator('.tile', { hasText: '막차' }).hover(); assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('.strip:not(.dim)')].map(x => x.dataset.sid))]), ['s8'], '곡에 대면 그 곡의 띠만 남는다'); await page.mouse.move(700, 20); assert.equal(await page.locator('.strip.dim').count(), 0);
      await t.drag(await spot('s8', day(1), 22 * 60), [at[0], 5]); await t.until(() => schedule().s8, '띠 밖까지 끌면'); assert.equal(starts(schedule().s8, day(1))[0], '18:00', '띠의 끝까지만 잡힌다'); await t.undo(); await t.until(() => !schedule().s8, '되돌린다');
    } else {
      assert.ok(await page.evaluate(() => Math.min(...[...document.querySelectorAll('.strip')].map(x => x.getBoundingClientRect().width))) >= 16, '폰에서도 줄이 누를 만큼 넓다'); assert.ok(await page.evaluate(() => [...document.querySelectorAll('.wk-day')].every(x => x.getBoundingClientRect().width <= innerWidth - 50)), '하루가 한 화면에 들어온다'); await look(day(1), 260);
      const place = () => page.evaluate(() => Math.round(document.querySelector('.tl-sc').scrollLeft)), before = await place(), line = () => page.evaluate(() => Math.round(document.querySelector('.wk-day').getBoundingClientRect().top)), high = await line();
      const at = await spot('s8', day(1), 20 * 60); await page.touchscreen.tap(...at); await page.locator('.picking .zone[data-act="zone"]').first().waitFor(); assert.equal(await line(), high, '곡을 집어도 표가 위아래로 움직이지 않는다');
      assert.ok(await page.evaluate(d => { const l = [...document.querySelectorAll('.wk-day')].filter(x => { const r = x.getBoundingClientRect(); return r.right > 70 && r.left < innerWidth - 30; }); return l.length >= 2 && l.some(x => x.dataset.date === d); }, day(1)), '집은 뒤에는 누른 날과 그 옆날이 함께 보인다'); await page.locator('[data-act="unpick"]').click(); await page.locator('.strip').first().waitFor(); assert.ok(Math.abs(await place() - before) < 3, '그만두면 보던 자리로 돌아간다'); await page.waitForTimeout(400); await page.touchscreen.tap(...at); await page.locator('.picking .zone[data-act="zone"]').first().waitFor(); assert.match(await page.locator('.tb .info,.info').first().textContent(), /막차/, '누르면 그 곡을 집은 것이다'); assert.equal(await page.locator('.strip').count(), 0); assert.equal(schedule().s8, undefined);
      await page.goBack(); await page.locator('.strip').first().waitFor();
      if (!safari) {
        await look(day(1), 260); const a = await spot('s8', day(1), 19 * 60), b = await spot('s8', day(1), 20 * 60); await t.hold(a, b); await t.until(() => schedule().s8, '길게 눌러 끌면 끈 만큼 잡힌다'); assert.deepEqual(starts(schedule().s8, day(1)), ['19:00', '19:30', '20:00']);
        await page.locator('.toast button', { hasText: '되돌리기' }).click(); await t.until(() => !schedule().s8, '되돌린다'); await page.waitForTimeout(900); await look(day(1), 200); const c = await spot('s8', day(1), 20 * 60), was = await page.evaluate(() => scrollY); await t.flick(c, [c[0], c[1] - 160]); await page.waitForTimeout(500); assert.ok(await page.evaluate(() => scrollY) > was + 60, '띠 위에서 밀어도 화면이 넘어간다'); assert.equal(schedule().s8, undefined); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
      }
    }
    await page.locator('.wk-ev', { hasText: '막차' }).waitFor({ state: 'detached' });   // 되돌린 것이 화면에도 닿은 뒤에 잰다
    const full = await minutes(); await menu('seeone'); await page.locator('.strip.one').first().waitFor(); assert.ok(await minutes() > full); assert.match(await page.locator('.strip.one').first().getAttribute('aria-label'), /빠짐$/); await t.fits('한 명 빠지는 시간'); await t.shot('every-one'); await page.waitForTimeout(300); await page.reload();   // 메뉴가 닫히며 기록을 걷는 순간에 새로고침하면 새로고침이 취소된다
    await page.locator('.strip.one').first().waitFor(); await menu('seeone'); await page.locator('.strip.one').first().waitFor({ state: 'detached' });
    await page.locator('[data-act="roommode"][data-v="ext"]').click(); assert.ok(await minutes() > full, '외부에서 하면 동방이 찬 시간에도 된다'); await page.locator('[data-act="roommode"][data-v="in"]').click(); assert.equal(await minutes(), full);
    await t.remote({ [`away/m_ar/${day(1)}`]: 'ffffffffffff' }); await page.waitForFunction(d => !document.querySelector(`.wk-day[data-date="${d}"] .strip[data-sid="s8"]`), day(1)); await modes('final').click(); await page.locator('.fs-row').first().waitFor();
    await modes('assign').click(); assert.equal(await page.locator('.strip').count(), 0); await page.locator('.tile', { hasText: '유성' }).click({ position: { x: 24, y: 20 } }); await page.locator('.picking .zone').first().waitFor(); if (t.phone) await page.goBack(); else await page.keyboard.press('Escape'); await page.locator('.picking').waitFor({ state: 'detached' }); await page.waitForTimeout(300); await page.reload(); await page.locator('.wk-ev').first().waitFor(); assert.equal(await page.locator('.strip').count(), 0, '마지막에 쓴 보기로 열린다'); await modes('all').click(); await page.locator('.strip').first().waitFor(); await page.reload(); await page.locator('.strip').first().waitFor();
  } },

  '내 시간 한 번에': { widths: [1440, 390, 320], path: '#mine', async run(t) {
    const { page } = t, n = only => halves(t.data.away.m_sa, only), nav = d => page.locator(`[data-act="myweek"][data-d="${d}"]`).click();
    await page.locator('#meQ').fill('ㅅㅁ'); await page.locator('#meList .mc:not(.dim)').first().click(); await page.locator('.my .wk-day').first().waitFor(); assert.equal(await page.locator('.my .wk-day').count(), 7); await t.fits('내 시간'); await t.aligned('내 시간');
    if (t.phone) assert.ok(await page.evaluate(() => { const l = [...document.querySelectorAll('.m-tabs .tab')].map(x => x.getBoundingClientRect()); return l.length === 5 && l.every(r => r.left >= 0 && r.right <= innerWidth + 1 && r.top === l[0].top); }), '다섯 탭이 한 줄에 다 보인다');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.tab')].every(x => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().height < 50)), '탭 글자가 잘리거나 접히지 않는다');
    if (t.phone) { const at = await t.point(day(2), 12 * 60 + 5); await page.touchscreen.tap(...at); await t.until(() => n() === 52, '한 번 누르면 매주 한 시간'); }
    else { await t.drag(await t.point(day(2), 12 * 60 + 5), await t.point(day(2), 12 * 60 + 50)); await t.until(() => n() === 52, '끌면 매주'); }
    assert.match(await t.toast(), /앞으로 반년 동안 매주/); await page.locator('.my .run').first().waitFor(); assert.match(await page.locator('.my .run').first().textContent(), t.phone ? /12:00~13:00/ : /12:00~13:00매주/); await t.shot('mine-home');
    await nav(1); await page.locator(`.my .wk-day[data-date="${day(9)}"] .run`).waitFor(); await page.locator('[data-act="paintall"][data-v="0"]').click();
    if (t.phone) { await page.evaluate(d => { document.querySelector('.tl-sc').scrollLeft = document.querySelector(`.wk-day[data-date="${d}"]`).offsetLeft - 60; }, day(9)); await page.waitForTimeout(900); await page.touchscreen.tap(...await t.point(day(9), 12 * 60 + 5)); } else await t.drag(await t.point(day(9), 12 * 60 + 5), await t.point(day(9), 12 * 60 + 50));
    await t.until(() => n() === 50, '이 주만 지운다'); assert.equal(n(day(9)), 0); await nav(0); await page.locator(`.my .wk-day[data-date="${day(2)}"] .run`).waitFor(); assert.equal(await page.locator('[data-act="myweek"][data-d="0"]').count(), 0, '이번 주에서는 이번 주 단추가 없다');
    const done = () => t.data.projects.WINTER.done.sa; assert.ok(await page.locator('.tab-dot').count() > 0, '아직 다 적었다고 알리지 않았다'); await page.locator('[data-act="alldone"]').click(); await t.until(() => done() === true, '들어 있는 프로젝트에 다 적었다고 알린다'); await page.locator('[data-act="alldone"]').waitFor({ state: 'detached' }); assert.equal(await page.locator('.tab-dot').count(), 0);
    await page.locator('.toast button', { hasText: '되돌리기' }).click(); await t.until(() => !done(), '되돌린다'); await page.locator('[data-act="alldone"]').waitFor();
    await page.goto(`${t.url}?p=WINTER#participate`); await page.locator(`.my .wk-day[data-date="${day(2)}"] .run`).waitFor(); assert.match(await page.locator(`.my .wk-day[data-date="${day(2)}"] .run`).first().textContent(), /12:00~13:00/, '프로젝트에서도 그대로 보인다');
    await page.goto(`${t.url}?p=WINTER#detail`); await page.locator('.dt .bars').waitFor(); await page.goto(`${t.url}#mine`); await page.locator('.my .run').first().waitFor();   // 한 번 고른 이름은 묻지 않는다
    await t.offline(true); if (t.phone) { await page.evaluate(d => { document.querySelector('.tl-sc').scrollLeft = document.querySelector(`.wk-day[data-date="${d}"]`).offsetLeft - 60; }, day(3)); await page.waitForTimeout(900); await page.touchscreen.tap(...await t.point(day(3), 15 * 60 + 5)); } else await t.drag(await t.point(day(3), 15 * 60 + 5), await t.point(day(3), 15 * 60 + 50)); await page.locator('.toast', { hasText: '저장하지 못했습니다' }).waitFor(); await page.locator(`.my .wk-day[data-date="${day(3)}"] .run`).waitFor({ state: 'detached' }); await t.offline(false); assert.equal(n(), 50, '저장에 실패하면 화면에서도 지운다');
    await page.goto(`${t.url}?p=WINTER#participate`); await page.locator('select[data-act="pickme"]').selectOption('na'); await page.locator('.notice', { hasText: '나래 님' }).waitFor(); await page.goto(`${t.url}#mine`); await page.locator('.notice', { hasText: '나래 님' }).waitFor(); assert.equal(await page.locator('select[data-act="setwho"]').inputValue(), '#m_na', '프로젝트에서 바꾼 이름이 홈에서도 나다');
    await page.locator('select[data-act="setwho"]').selectOption('#m_sa'); await page.locator('.notice', { hasText: '새미 님' }).waitFor(); await page.goto(`${t.url}?p=WINTER#participate`); await page.locator('.notice', { hasText: '새미 님' }).waitFor(); await page.goto(`${t.url}#mine`); await page.locator('.my .run').first().waitFor();
    const other = await t.newPage(); await other.goto(`${t.url}#mine`); await other.locator('.my .run').first().waitFor(); await t.remote({ [`away/m_sa/${day(4)}`]: '000000000fff' }); await other.locator(`.my .wk-day[data-date="${day(4)}"] .run`).waitFor(); await page.locator(`.my .wk-day[data-date="${day(4)}"] .run`).waitFor();
  } },

  '안 되는 시간 적기': { widths: [1440, 390], path: '?p=WINTER#participate', async run(t) {
    const { page } = t, away = () => t.data.away.m_sa || {}, n = () => halves(away()), before = JSON.stringify(t.data.projects.WINTER.avail);   // 명부에 있는 사람은 한곳에 적고, 매주면 26주다
    await page.locator('#meQ').fill('ㅅㅁ'); await page.locator('#meList .mc:not(.dim)').first().click(); await page.locator('.wk-day').first().waitFor();
    assert.equal(n(), 0);
    if (!t.phone) {
      const a = await t.point(day(1), 18 * 60 + 5), b = await t.point(day(2), 19 * 60 + 20);
      await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up();
      await t.until(() => n() === 156, '끌어서 이틀치를 매주 칠한다');
      await t.drag(await t.point(day(1), 18 * 60 + 5), await t.point(day(1), 20 * 60 + 10)); await t.until(() => n() === 78, '마우스로 칠한 곳에서 끌면 끝을 넘겨도 지운다'); await t.undo(); await t.until(() => n() === 156, '지운 것을 되돌린다');
      await t.undo(); await t.until(() => n() === 0, '되돌린다');
    }
    else {
      const at = await t.point(day(2), 10 * 60 + 5), top = () => page.evaluate(() => Math.round(document.querySelector('.my .wk-day').getBoundingClientRect().top)), was = await top(); await page.touchscreen.tap(...at); await t.until(() => n() === 52, '한 번 누르면 매주 한 시간씩');
      await page.waitForTimeout(300); assert.equal(await top(), was, '처음 적어도 표가 움직이지 않는다'); await page.touchscreen.tap(...at); await t.until(() => n() === 0, '같은 자리를 다시 누르면 적은 것이 그대로 지워진다'); await page.waitForTimeout(300); await page.touchscreen.tap(...at); await t.until(() => n() === 52, '또 누르면 다시 적힌다');
      if (!safari) {
        await t.hold(await t.point(day(2), 10 * 60 + 5), await t.point(day(2), 11 * 60 + 35)); await t.until(() => n() === 104, '칠한 곳에서 시작해도 밖까지 끌면 늘어난다');
        await page.locator('.toast button', { hasText: '이 주만' }).click(); await t.until(() => n() === 54, '이 주에만 늘린다'); await t.undo(); await t.until(() => n() === 104, '되돌린다');
        await t.hold(await t.point(day(2), 10 * 60 + 5), await t.point(day(2), 11 * 60 + 35)); await t.until(() => n() === 0, '그 안에서 끌면 지운다');
        const cdp = await page.context().newCDPSession(page), fingers = (type, ...l) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l.map(([x, y, id]) => ({ x, y, id })) });
        await fingers('touchStart', [...at, 1]); await page.waitForTimeout(420); await fingers('touchMove', [at[0], at[1] + 20, 1]); await fingers('touchStart', [at[0], at[1] + 20, 1], [300, 650, 2]); await page.waitForTimeout(60); await fingers('touchEnd', [300, 650, 2]); await page.waitForTimeout(40); await fingers('touchEnd'); await page.waitForTimeout(900);
        assert.equal(n(), 0, '두 번째 손가락이 닿으면 그만둔다'); await page.touchscreen.tap(...at); await t.until(() => n() === 52, '두 손가락으로 만진 뒤에도 첫 누름부터 적힌다'); await page.waitForTimeout(300); await page.touchscreen.tap(...at); await t.until(() => n() === 0, '지운다');
        await page.locator('.tl-sc').evaluate(x => { x.scrollLeft = 130; }); await page.waitForTimeout(900); const edge = await page.evaluate(() => document.querySelector('.my .wk-time-col').getBoundingClientRect().right), under = await page.evaluate(x => [...document.querySelectorAll('.my .wk-day')].filter(c => c.getBoundingClientRect().right <= x).map(c => c.dataset.date), edge), from = await t.point(day(3), 10 * 60 + 5);
        assert.ok(under.length, '옆으로 넘기면 가려진 요일이 있다'); await t.hold(from, [edge / 2, from[1]]); await t.until(() => n() > 0, '왼쪽 끝까지 끌어 칠한다'); await page.waitForTimeout(200); assert.deepEqual(under.filter(d => halves(away(), d)), [], '시각 줄에 가려진 요일은 칠하지 않는다'); await t.undo(); await t.until(() => n() === 0, '되돌린다');
      } else { await page.locator('.toast button', { hasText: '되돌리기' }).click(); await t.until(() => n() === 0, '되돌린다'); }
    }
    if (t.phone) await page.locator('[data-act="paintall"][data-v="0"]').click();
    await page.locator('.range-input summary').click(); await page.locator('#availabilityDate').selectOption(day(4));
    await page.locator('#availabilityFrom').selectOption('28:30'); await page.locator('#availabilityTo').selectOption('33:00');
    assert.equal(await page.locator('#availabilityFrom option:checked').textContent(), '다음날 04:30');
    await page.locator('[data-act="availrange"][data-mode="add"]').click(); await t.until(() => n() === (t.phone ? 9 : 234), '시각으로도 넣는다. 칠하기처럼 매주나 이 주만'); assert.equal(halves(away(), day(5)), 9, '다음날 새벽은 다음 날짜에 적는다');
    assert.equal(JSON.stringify(t.data.projects.WINTER.avail), before, '프로젝트 안에는 따로 적지 않는다');
    await t.fits('내 시간'); await t.shot('mine');
  } },

  '명부': { widths: [1440, 390], path: '#members', async run(t) {
    const { page } = t, who = name => Object.values(t.data.members).find(m => m.name === name);
    await page.locator('[data-mbadd="train"]').fill('별하, 은가비 도담'); await page.keyboard.press('Enter'); await page.locator('.mc', { hasText: '도담' }).waitFor({ timeout: 1000 }); await t.until(() => who('도담'), '이름 여러 개를 한 번에 넣는다'); assert.equal(await page.evaluate(() => document.activeElement.id), 'mbadd-train', '넣은 이름이 바로 보이고, 이어서 쓸 수 있다');
    assert.deepEqual(['별하', '은가비', '도담'].map(n => who(n).tier), ['train', 'train', 'train']);
    await page.locator('.mc', { hasText: '서우빛' }).click(); await page.locator('#mGen').fill('44'); await page.keyboard.press('Enter'); await t.until(() => who('서우빛').gen === 44, '기수를 고친다'); await t.shot('member');
    await page.keyboard.press('Escape');
    if (!t.phone) {
      const a = await t.box(page.locator('.mc', { hasText: '보라별' })), b = await t.box(page.locator('.mb-col[data-tier="ob"]'));
      await t.drag([a.x + 20, a.y + 12], [b.x + b.width / 2, b.y + 80]); await t.until(() => who('보라별').tier === 'ob', '끌어서 구분을 바꾼다');
      await t.undo(); await t.until(() => who('보라별').tier === 'main', '되돌린다');
    }
    const gen = (tier, n) => page.locator(`.mb-col[data-tier="${tier}"] .mb-gen[data-gen="${n}"]`), mid = b => [b.x + b.width / 2, b.y + b.height / 2];
    await page.locator('[data-act="gennew"][data-tier="ob"]').click(); await page.locator('#genNum').fill('39'); await page.locator('[data-act="genmake"]').click(); await t.until(() => t.data.gens?.ob_39, 'OB에 기수를 만든다');
    await t.show(gen('ob', 39)); await t.shot('gens');
    if (!safari || !t.phone) {
      const move = t.phone ? t.hold : t.drag, chip = page.locator('.mc', { hasText: '하늘샘' });
      await move(mid(await t.box(chip)), mid(await t.box(gen('ob', 39)))); await t.until(() => who('하늘샘').gen === 39, '이름을 끌어 다른 기수에 넣는다'); assert.equal(who('하늘샘').tier, 'ob');
      await page.locator('.toast button').last().click(); await t.until(() => who('하늘샘').gen === 40, '알림에서 되돌린다');
      const head = page.locator('.gh', { hasText: '42기' }), ob = page.locator('.mb-col[data-tier="ob"] .mb-h'); await t.show(ob); await t.show(head);
      await move(mid(await t.box(head)), mid(await t.box(ob))); await t.until(() => who('가람').tier === 'ob' && who('마루').tier === 'ob', '기수를 통째로 옮긴다'); assert.equal(who('가람').gen, 42);
      await page.locator('.toast button').last().click(); await t.until(() => who('가람').tier === 'main', '한 번에 되돌린다');
    }
    const people = Object.keys(t.data.members).length, name = page.locator('#mbadd-ob');
    await name.fill('37기'); await page.keyboard.press('Enter'); await t.until(() => t.data.gens.ob_37, '이름 칸에 기수만 쓰면 기수가 생긴다'); assert.equal(Object.keys(t.data.members).length, people);
    await name.fill('37하늘샘'); await page.keyboard.press('Enter'); await t.until(() => who('하늘샘').gen === 37, '이미 있는 이름 앞에 기수를 쓰면 그 사람의 기수가 바뀐다'); await page.locator('.toast button').last().click(); await t.until(() => who('하늘샘').gen === 40, '되돌린다');
    await name.fill('적던 이름'); await page.locator('[data-act="gennew"][data-tier="ob"]').click(); assert.equal(await name.inputValue(), '적던 이름', '적던 이름은 다시 그려도 남는다'); await page.keyboard.press('Escape'); await name.fill('');
    await page.locator('.mc', { hasText: '별하' }).click(); await page.locator('#mGen').fill('46'); await page.locator('.mc', { hasText: '도담' }).click(); await t.until(() => who('별하').gen === 46, '다른 이름을 누르면 적던 기수가 저장된다'); await page.waitForTimeout(80); assert.equal(await page.locator('#mName').inputValue(), '도담', '누른 사람이 한 번에 열린다'); await page.keyboard.press('Escape');
    await page.locator('.mc', { hasText: '별하' }).click(); await page.locator('#mGen').fill('45'); await name.click(); await page.keyboard.type('abc'); await t.until(() => who('별하').gen === 45, '이름 칸을 눌러도 적던 기수가 저장된다'); assert.equal(await name.inputValue(), 'abc', '이어서 친 글자가 사라지지 않는다'); assert.equal(await page.locator('.pop').count(), 0); await name.fill('');
    await page.locator('.mc', { hasText: '별하' }).click(); await page.locator('[data-act="memberdel"]').click(); await t.until(() => !who('별하'), '명부에서 지운다'); await page.locator('.toast button').last().click(); await t.until(() => who('별하')?.gen === 45, '지운 사람을 되돌린다');
    await t.offline(true); await name.fill('37별하 새얼굴'); await page.keyboard.press('Enter'); await page.waitForTimeout(250); assert.equal(await name.inputValue(), '37별하 새얼굴', '저장하지 못하면 적은 이름이 남는다'); assert.equal(await gen('ob', 37).locator('.mb-chips .mc').count(), 0, '저장되지 않은 것은 화면에도 없다'); await t.offline(false); await name.fill('');
    if (!t.phone) {   // 창 아래 끝에 걸쳐 보이는 기수에도 바로 놓인다
      const low = gen('ob', 37), chip = page.locator('.mc', { hasText: '하늘샘' }), size = page.viewportSize(), b = await t.box(low); await page.setViewportSize({ width: t.width, height: Math.round(b.y + b.height) + 12 }); await page.waitForTimeout(250);
      await t.drag(mid(await t.box(chip)), mid(await t.box(low))); await t.until(() => who('하늘샘').gen === 37, '끝에 대자마자 밀려나지 않는다'); await page.locator('.toast button').last().click(); await t.until(() => who('하늘샘').gen === 40, '되돌린다'); await page.setViewportSize(size); await page.waitForTimeout(250);
    }
    await page.locator('[data-gk="ob_37"]').click(); await t.until(() => !t.data.gens.ob_37, '빈 기수를 지운다');
    await gen('ob', 39).locator('.gh').click(); await page.locator('#gNum').fill('38'); await page.keyboard.press('Enter'); await t.until(() => t.data.gens.ob_38 && !t.data.gens.ob_39, '기수 번호를 눌러 고친다'); await page.keyboard.press('Escape');
    await page.locator('[data-act="gendel"]').click(); await t.until(() => !t.data.gens, '빈 기수를 지운다');
    await page.locator('[data-act="promote"]').click(); await t.until(() => who('타래').tier === 'main' && who('가람').tier === 'ob', '기수를 한 번에 올린다');
    await t.fits('명부');
  } },

  '곡과 참여 인원': { widths: [1440, 390], path: '?p=WINTER#setup', async run(t) {
    const { page } = t, config = () => t.data.projects.WINTER.config, song = name => Object.keys(config().songs).find(s => config().songs[s].name === name);
    const members = sid => Object.keys(config().matrix[sid] || {}).map(u => config().people[u].name).sort();
    await page.locator('[data-addsong="g1"]').fill('밤 산책'); await page.keyboard.press('Enter'); await t.until(() => song('밤 산책'), '곡을 넣는다');
    const input = page.locator(`#pp-s-${song('밤 산책')}`); await input.fill('가람 ㅁㄹ'); await page.waitForTimeout(80); await page.keyboard.press('Enter');
    await t.until(() => members(song('밤 산책')).length === 2, '이름을 치면 참여 인원으로 들어간다'); assert.deepEqual(members(song('밤 산책')), ['가람', '마루']);
    await page.evaluate(() => {
      const target = document.querySelector('[data-addsong="g2"]'), clipboardData = new DataTransfer(); target.focus();
      clipboardData.setData('text/plain', '곡\t보컬\t기타\n작은 불빛\t아라솔\t새미\n겨울 바다\t보라별\t나래'); target.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    await t.until(() => song('겨울 바다') && members(song('겨울 바다')).length === 2, '시트에서 복사한 표를 그대로 붙여 넣는다');
    assert.deepEqual(members(song('작은 불빛')), ['새미', '아라솔']); assert.equal(song('곡'), undefined, '제목 줄은 곡이 아니다'); await t.fits('설정');
    // 표는 처음부터 펼쳐져 있다. 접으면 다시 그려도, 다시 들어와도 접힌 채다
    const table = page.locator('.mx-w').first(), fold = page.locator('[data-act="tablefold"]').first(), cell = page.locator('.mx-w td.mx').first(), redraw = async name => { await t.remote({ 'projects/WINTER/config/name': name }); await page.waitForFunction(n => document.querySelector('[data-act="cfgname"]').value === n, name); };
    await page.evaluate(() => document.activeElement.blur()); assert.ok(await table.isVisible(), '표가 바로 보인다'); const [sid, uid] = await cell.evaluate(x => [x.dataset.sid, x.dataset.uid]), on = () => !!config().matrix[sid]?.[uid], was = on(); await cell.click(); await t.until(() => on() !== was, '표에서 눌러 넣고 뺀다');
    await fold.click(); assert.ok(!await table.isVisible(), '접힌다'); await redraw('겨울 공연 둘째 날'); assert.ok(!await table.isVisible(), '다시 그려도 접힌 채다'); await page.reload(); await fold.waitFor(); assert.ok(!await table.isVisible(), '다시 들어와도 접힌 채다'); await fold.click(); assert.ok(await table.isVisible(), '다시 펼친다'); await redraw('겨울 공연'); assert.ok(await table.isVisible());
  } },

  '동방 사용표': { widths: [1440, 390], async run(t) {
    const { page } = t, guitar = () => t.data.roomBoard[TODAY]?.g || {}, cell = time => page.locator(`[data-act="bdcell"][data-col="g"][data-time="${time}"]`);
    await page.locator('summary[aria-label="더 보기"]').first().click(); await page.locator('[data-act="dayboard"]').click(); await page.locator('#bdName').fill('가람');
    await cell('20:00').scrollIntoViewIfNeeded(); const top = await page.locator('.bd-scroll').evaluate(x => x.scrollTop);
    if (t.phone) await cell('20:00').click();
    else { const a = await t.box(cell('20:00')), b = await t.box(cell('21:30')); await t.drag([a.x + 20, a.y + 10], [b.x + 20, b.y + 10]); }
    await t.until(() => guitar()[t.phone ? '20:00' : '21:30']?.['가람'], '누르거나 훑어서 적는다'); await page.waitForTimeout(350);
    assert.equal(await page.locator('.bd-scroll').evaluate(x => x.scrollTop), top, '저장한 뒤에도 보던 자리에 있다'); await t.shot('board');
    await page.locator('[data-act="bderase"]').click(); await cell('20:00').click(); await t.until(() => !guitar()['20:00'], '지우개로 칸을 비운다');
    await page.locator('[data-act="bdundo"]').click(); await t.until(() => guitar()['20:00'], '되돌린다'); await t.fits('동방 사용표');
    await page.locator('[data-act="bderase"]').click(); await page.locator('#bdName').fill('나래'); await page.locator('[data-act="dayboardnav"][data-d="1"]').click(); await page.locator('.toast').waitFor({ state: 'detached' }).catch(() => {}); assert.equal(await page.locator('#bdName').inputValue(), '나래', '이름을 고쳐 적고 날짜를 넘겨도 그 이름이다');
    await cell('20:00').click(); await t.until(() => t.data.roomBoard[day(3)]?.g?.['20:00'], '다음 날에 적는다'); assert.deepEqual(Object.keys(t.data.roomBoard[day(3)].g['20:00']), ['나래'], '적힌 이름도 고쳐 적은 이름이다');
  } },

  '게시판에 글과 사진 올리기': { widths: [1440, 390], path: '#board', async run(t) {
    const { page } = t, posts = () => Object.entries(t.data.whiteboard.posts), n = posts().length;
    /* 화이트보드 탭은 없다. 그 탭의 주소로 들어오면 놀이터의 게시판이 열린다 */
    await page.locator('.pl-where [data-pl="board"].on').waitFor(); await page.waitForURL(u => u.hash === '#play'); assert.equal(await page.locator('[data-act="hometab"][data-tab="board"]').count(), 0); assert.equal(await page.locator('[data-act="hometab"].on').first().getAttribute('data-tab'), 'play'); await page.waitForTimeout(500); assert.equal(await page.locator('.pl-where [data-pl="board"].on').count(), 1, '캐릭터가 무대에 있어도 게시판을 보여 준다');
    /* 못 불러왔을 때: 주소에 가려던 방이 남아 새로고침하면 게시판이 열린다. 막고 푸는 것은 한 규칙 안에서 바꾼다 */
    let cut = true, release; const other = await t.newPage(), held = new Promise(ok => { release = ok; }), tab = k => other.locator(`[data-act="hometab"][data-tab="${k}"]`).first().click();
    await other.route('**/play-ui.js*', async r => { if (cut === 'hold') await held; return cut === true ? r.abort() : r.fallback(); });
    await other.goto('about:blank'); await other.goto(keyed(`${t.url}#board`, t.key)); await other.locator('#playBox .empty').waitFor(); assert.equal(new URL(other.url()).hash, '#board', '못 불러왔으면 새로고침해도 게시판이다'); cut = false; await other.reload(); await other.locator('.pl-where [data-pl="board"].on').waitFor(); await other.waitForURL(u => u.hash === '#play');
    /* 불러오는 사이 다른 탭에 갔다 오면 그냥 놀이터다 */
    cut = 'hold'; await other.goto('about:blank'); await other.goto(keyed(`${t.url}#board`, t.key), { waitUntil: 'commit' }); await other.locator('#playBox').waitFor({ state: 'attached' }); await tab('projects'); await other.locator('.project-open').first().waitFor(); release(); await tab('play'); await other.locator('.pl-where .on').waitFor(); await other.waitForTimeout(400); assert.equal(await other.locator('.pl-where [data-pl="stage"].on').count(), 1, '다른 데로 갔다 오면 그냥 놀이터다'); await other.close();
    await page.locator('.pl-room [data-pl="read"]').click(); await page.locator('.wb-box').waitFor(); assert.equal(await page.locator('#wb-title').innerText(), '게시판'); await page.locator('.wb-open').click(); await page.locator('#wbName').fill('하늘'); await page.locator('#wbText').fill('오늘도 합주 잘하고 갑니다 :)');
    await page.evaluate(() => { window.kept = document.querySelector('#wbText'); }); await t.remote({ 'whiteboard/posts/later': { name: '새미', text: '저도요', color: 'mint', createdAt: 1 } }); await page.waitForTimeout(120);
    assert.ok(await page.evaluate(() => window.kept === document.querySelector('#wbText')), '새 글이 올라와도 쓰던 글은 그대로다');
    /* 한글을 만드는 사이에 남의 글이나 댓글이 올라와도 글자가 끊기지 않는다 */
    const cdp = safari ? null : await page.context().newCDPSession(page), compose = async (field, send, seen) => {
      await page.locator(field).focus(); await page.locator(field).evaluate(x => { x.setSelectionRange(2, 2); window.kept = x; window.broke = 0; for (const k of ['blur', 'compositionend']) x.addEventListener(k, () => { window.broke++; }); }); await cdp?.send('Input.imeSetComposition', { text: '구', selectionStart: 1, selectionEnd: 1 });
      await t.remote(send); await page.locator(seen[0], { hasText: seen[1] }).waitFor(); assert.deepEqual(await page.evaluate(() => [window.kept === document.activeElement, window.kept.isConnected, window.broke]), [true, true, 0], `${field}을 건드리지 않는다`); if (cdp) await cdp.send('Input.insertText', { text: '국' }); else await page.keyboard.type('국');
    };
    await compose('#wbText', { 'whiteboard/posts/while': { name: '새미', text: '쓰는 사이에', color: 'pink', createdAt: 2 } }, ['.wb-post', '쓰는 사이에']); assert.equal(await page.locator('#wbText').inputValue(), '오늘국도 합주 잘하고 갑니다 :)'); assert.equal(await page.locator('.wb-composer,#wb-composer').count(), 1); await page.locator('#wbText').fill('오늘도 합주 잘하고 갑니다 :)');
    await t.offline(true); await page.locator('[data-act="wbsave"]').click(); await page.locator('#wb-composer [role="alert"]').waitFor();
    assert.equal(await page.locator('#wbText').inputValue(), '오늘도 합주 잘하고 갑니다 :)'); assert.equal(posts().length, n + 2);
    await t.offline(false); await page.locator('[data-act="wbsave"]').click(); await t.until(() => posts().length === n + 3, '다시 누르면 올라간다');
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#ad728b'; x.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; });
    await page.locator('.wb-open').click(); await page.locator('#wbFile').setInputFiles({ name: 'band.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.locator('#wb-composer img').first().waitFor(); await page.locator('#wbText').fill('오늘의 한 장'); await page.locator('[data-act="wbcolor"][data-color="pink"]').click(); await page.locator('[data-act="wbsave"]').click();
    await t.until(() => posts().length === n + 4, '사진을 올린다'); const [photo] = posts().find(([, p]) => p.text === '오늘의 한 장'); assert.ok(t.data.whiteboard.images[photo]);
    await page.locator('[data-act="wbfilter"][data-filter="photo"]').click(); assert.equal(await page.locator('.wb-post').count(), 1); await t.fits('게시판 창'); await t.shot('whiteboard');
    await page.locator('[data-act="wbphoto"]').click(); await page.locator('.wb-full-photo').waitFor(); await page.locator('.wb-photo-modal [data-act="wbcomments"]').click();
    await page.locator('#wbCommentText').fill('사진 좋다!'); await compose('#wbCommentText', { [`whiteboard/comments/${photo}/other`]: { name: '새미', text: '그 사이에', createdAt: 5 } }, ['.wb-comment', '그 사이에']); assert.equal(await page.locator('#wbCommentText').inputValue(), '사진국 좋다!'); await page.locator('[data-act="wbcommentsave"]').click(); await t.until(() => Object.keys(t.data.whiteboard.comments?.[photo] || {}).length === 2, '댓글을 단다');
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); assert.ok(await page.evaluate(() => !!document.activeElement.closest('.modal')), '창 안에서만 Tab이 돈다'); }
    await page.keyboard.press('Escape'); await page.locator('[data-act="wbdelete"]').first().click();
    await t.until(() => !t.data.whiteboard.posts[photo] && !t.data.whiteboard.images?.[photo] && !t.data.whiteboard.comments?.[photo], '글을 지우면 사진과 댓글도 함께 지워진다');
  } },

  '놀이터 위의 게시판 창': { widths: [1440, 390, 320], path: null, async run(t) {
    const { page } = t, box = page.locator('.wb-box'), thread = page.locator('.wb-thread-modal'), photo = page.locator('.wb-photo-modal'), text = page.locator('#wbText'), gone = l => l.waitFor({ state: 'detached' }), posts = () => Object.entries(t.data.whiteboard.posts), at = () => box.locator('.modal-body').evaluate(x => x.scrollTop), focus = () => page.evaluate(() => { const a = document.activeElement; return [a.id || a.dataset.act || a.tagName, a.dataset.id || ''].filter(Boolean).join(' '); }), settle = () => page.waitForTimeout(250), tab = name => page.locator(`[data-act="hometab"][data-tab="${name}"]`).first().click(), key = path => `whiteboard/${path}`;
    /* 무대에서 부르는 함수를 바깥에 꺼내 둔다. 바깥에서 부르는 것 말고는 앱 그대로다 */
    await page.route(u => u.pathname === '/', async r => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(/\nstart\(\);\s*(?=<\/script>)/, '\nwindow.wall={openBoardBox,openWallPost,openWhiteboardComments,wallPosts,wallPhoto,get play(){return Play;}};\nstart();\n') }); });
    await page.reload(); await page.locator('#plStage').waitFor(); await settle(); assert.deepEqual(await page.evaluate(() => { wall.openBoardBox(true); wall.openWallPost('p1'); return [wall.wallPosts(), document.querySelectorAll('.modal,.wb-wall').length]; }), [[], 0], '링크 없이 온 사람에게는 글도 창도 나오지 않는다'); assert.equal(await page.evaluate(() => wall.wallPhoto('p1')), '');
    await page.goto(keyed(`${t.url}#play`, t.key)); await page.locator('#plStage').waitFor(); await settle(); assert.deepEqual(await page.evaluate(() => wall.wallPosts().map(p => [p.id, p.name, p.color, p.hasImage])), [['p3', '익명', 'lilac', false], ['p2', '라온', 'mint', false], ['p1', '마루', 'butter', false]], '새 글부터');
    await page.evaluate(() => { window.told = 0; wall.play.notes = () => { window.told++; }; });

    /* 무대를 누른 손을 떼는 순간에 열려도, 그 누르기가 창 바깥을 눌러 닫지 않는다. 말 칸에 있던 초점은 무대로 돌아온다 */
    if (await page.locator('#plSay').count()) await page.locator('#plSay').focus(); else await page.locator('[data-act="hometab"][data-tab="play"]').first().focus();
    const press = async run => { await page.evaluate(run => document.querySelector('#plCanvas').addEventListener('pointerup', new Function(`(${run})()`), { once: true }), String(run)); const floor = await t.box(page.locator('#plCanvas')), spot = [floor.x + 12, floor.y + 40]; if (t.phone) await page.touchscreen.tap(...spot); else await page.mouse.click(...spot); };
    await press(() => wall.openBoardBox()); await box.waitFor(); await page.waitForTimeout(450); assert.equal(await box.count(), 1, '누르며 연 창이 바로 닫히지 않는다'); assert.ok(await page.evaluate(() => !!document.activeElement.closest('.wb-box')), '초점이 창 안에 있다'); assert.deepEqual([await page.locator('#wb-title').count(), await box.locator('h2').count(), await text.count()], [1, 1, 0], '제목은 하나고 쓰는 칸은 접혀 있다');
    assert.equal((await box.locator('.wb-grid').evaluate(x => getComputedStyle(x).gridTemplateColumns)).split(' ').length, { 1440: 3, 390: 2, 320: 1 }[t.width], '칸의 수'); await t.fits('게시판 창');

    /* 글을 쓰는 사이에 남의 글이 올라와도 글자도 커서도 그대로고, 완성하던 한글도 끊기지 않는다 */
    await box.locator('.wb-open').click(); assert.equal(await focus(), 'wbText'); await page.keyboard.type('합주실 불은'); for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
    await page.evaluate(() => { window.kept = document.querySelector('#wbText'); window.broke = 0; for (const k of ['blur', 'compositionend']) kept.addEventListener(k, () => { window.broke++; }); }); const cdp = safari ? null : await page.context().newCDPSession(page); await cdp?.send('Input.imeSetComposition', { text: '구', selectionStart: 1, selectionEnd: 1 });
    const told = await page.evaluate(() => window.told); await t.remote({ [key('posts/later')]: { name: '새미', text: '저도요', color: 'mint', createdAt: Date.parse(`${TODAY}T10:00:00+09:00`) } }); await box.locator('.wb-post', { hasText: '저도요' }).waitFor(); assert.deepEqual(await page.evaluate(() => [window.kept === document.activeElement, window.kept.isConnected, window.broke]), [true, true, 0], '쓰던 칸을 건드리지 않는다'); assert.ok(await page.evaluate(() => window.told) > told, '벽에도 알린다');
    if (cdp) await cdp.send('Input.insertText', { text: '국' }); else await page.keyboard.type('국'); assert.equal(await text.inputValue(), '합주실 국불은', '이어서 완성된다'); assert.equal(await text.evaluate(x => x.selectionStart), 5); await t.shot('board-write');

    /* 올리면 쓰는 칸이 접히고 맨 위에 붙는다. 저장하지 못하면 칸에 남는다 */
    await text.fill('합주실 불은 끄고 갑시다'); await t.offline(true); await box.locator('[data-act="wbsave"]').click(); await box.locator('#wb-composer [role="alert"]').waitFor(); assert.equal(await text.inputValue(), '합주실 불은 끄고 갑시다'); await t.offline(false); await box.locator('[data-act="wbsave"]').click(); await gone(text); assert.equal(await box.count(), 1, '창은 그대로 있다'); assert.match(await box.locator('.wb-post').first().innerText(), /합주실 불은 끄고 갑시다/); assert.equal(await at(), 0); assert.equal(await page.evaluate(() => wall.wallPosts()[0].text), '합주실 불은 끄고 갑시다');

    /* 댓글이나 사진을 열었다 닫으면 보던 자리로 돌아온다. 폰에서는 뒤로 가기로 하나씩 닫힌다 */
    const picture = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#ad728b'; x.fillRect(0, 0, 800, 600); return c.toDataURL('image/jpeg'); });
    await t.remote(Object.fromEntries([...Array(18)].map((_, i) => [key(`posts/old${i + 10}`), { name: '나래', text: `지난 글 ${i + 10}`, color: 'pink', createdAt: 1000 - i, hasImage: i === 15 }]))); await t.remote({ [key('images/old25')]: { dataUrl: picture, width: 800, height: 600 }, ...Object.fromEntries([...Array(20)].map((_, i) => [key(`comments/old25/c${i + 10}`), { name: '라온', text: `댓글 ${i + 10}`, createdAt: 2000 + i }])) });
    const open = async l => { if (t.phone) await l.tap(); else { await l.focus(); await page.keyboard.press('Enter'); } }, back = () => (t.phone ? page.goBack() : page.keyboard.press('Escape')), low = box.locator('.wb-post', { hasText: '지난 글 25' }); await low.waitFor(); assert.ok(await box.locator('.wb-post').count() > 18, '모두 보기는 접지 않고 다 보여 준다'); await low.locator('[data-wb-image]').scrollIntoViewIfNeeded(); await low.locator('img').waitFor(); await low.locator('[data-act="wbcomments"]').scrollIntoViewIfNeeded(); await settle(); const down = await at(); assert.ok(down > 100, `내려 본다 ${down}`);
    await open(low.locator('[data-act="wbcomments"]')); await thread.waitFor(); await thread.locator('.wb-comment').nth(19).waitFor(); assert.equal(await page.locator('#modal-host .modal').count(), 1, '한 번에 창 하나'); const size = await thread.evaluate(x => { const s = x.querySelector('.wb-thread-scroll'); return [s.scrollHeight > s.clientHeight, x.getBoundingClientRect().bottom <= innerHeight + 1, x.scrollHeight <= x.clientHeight + 1]; }); assert.deepEqual(size, [true, true, true], '긴 댓글은 창 안에서 넘어간다'); await page.locator('#wbCommentText').fill('적다 만 댓글');
    await thread.locator('.wb-thread-scroll').evaluate(x => { x.scrollTop = 12; }); await open(thread.locator('.wb-thread-photo')); await photo.waitFor(); await photo.locator('img').waitFor(); await t.shot('board-photo'); await settle(); await back(); await thread.waitFor(); await gone(photo); assert.deepEqual([await page.locator('#wbCommentText').inputValue(), await thread.locator('.wb-thread-scroll').evaluate(x => x.scrollTop)], ['적다 만 댓글', 12], '댓글에서 연 사진을 닫으면 그 댓글이다'); if (!t.phone) assert.equal(await focus(), 'wbphoto old25');
    await t.remote({ [key('posts/p1/text')]: '키보드 페달은 앰프 앞에 있어요' }); await settle(); await back(); await box.waitFor(); await gone(thread); assert.ok(Math.abs(await at() - down) < 2, `목록에서 보던 자리 ${down} ${await at()}`); if (!t.phone) assert.equal(await focus(), 'wbcomments old25'); await settle(); await t.shot('board-low');
    await low.locator('[data-act="wbphoto"]').click(); await photo.waitFor(); await photo.locator('.modal-x').click(); await box.waitFor(); assert.ok(Math.abs(await at() - down) < 2, '사진을 닫아도 같다'); await settle();
    await back(); await gone(box); assert.equal(await focus(), 'plCanvas', '창을 닫으면 무대로 돌아온다. 로고가 아니다'); await settle(); if (!t.phone) for (const k of ['Space', 'Enter']) await page.keyboard.press(k); await settle(); assert.equal(new URL(page.url()).hash, '#play'); assert.equal(await page.locator('.modal').count(), 0); assert.equal(await page.evaluate(() => history.state?.layer ?? null), null, '기록에 남는 칸이 없다'); await page.evaluate(() => document.activeElement.blur());

    /* 벽에서 바로 연 글도 닫으면 무대다. 사진은 크게 먼저 보이고 거기서 댓글로 간다 */
    assert.ok((await page.evaluate(() => wall.wallPhoto('old25'))).startsWith('data:image/jpeg')); await page.evaluate(() => wall.openWallPost('p2')); await thread.waitFor(); await settle(); await back(); await gone(thread); assert.deepEqual([await focus(), await box.count()], ['plCanvas', 0]); await settle();
    await page.evaluate(() => wall.openWhiteboardComments('p3')); await thread.waitFor(); await settle(); await thread.locator('.modal-x').click(); await gone(thread); await settle(); await t.remote({ [key('posts/shot')]: { name: '라온', text: '', color: 'pink', createdAt: Date.parse(`${TODAY}T14:00:00+09:00`), hasImage: true }, [key('images/shot')]: { dataUrl: picture, width: 800, height: 600 } }); await t.until(() => page.evaluate(() => wall.wallPosts().some(p => p.id === 'shot')), '새 사진'); assert.equal(await page.evaluate(() => wall.wallPosts().length), 12);
    await page.evaluate(() => wall.openWallPost('shot')); await photo.locator('img').waitFor(); await photo.locator('[data-act="wbcomments"]').click(); await thread.waitFor(); await gone(photo); await settle(); await back(); await gone(thread); assert.equal(await focus(), 'plCanvas'); await settle();

    /* 받지 못한 사진은 까만 화면 대신 댓글로 연다. 눕힌 폰에서도 댓글을 읽으며 적을 수 있다 */
    await t.remote({ [key('posts/lost')]: { name: '라온', text: '사진이 없는 글', color: 'pink', createdAt: Date.parse(`${TODAY}T14:10:00+09:00`), hasImage: true } }); await t.until(() => page.evaluate(() => wall.wallPosts().some(p => p.id === 'lost')), '사진이 없는 글'); assert.equal(await page.evaluate(() => wall.wallPhoto('lost')), ''); await page.evaluate(() => wall.openWallPost('lost')); await thread.waitFor(); assert.match(await thread.innerText(), /사진이 없는 글/); await settle();
    if (t.phone) { const was = page.viewportSize(); await page.setViewportSize({ width: 844, height: 390 }); await settle(); const fit = () => thread.evaluate(x => { const l = ['.wb-thread-scroll', '#wbCommentText', '[data-act="wbcommentsave"]'].map(s => x.querySelector(s).getBoundingClientRect()); return l[0].height > 120 && l.every(r => r.top >= 0 && r.bottom <= innerHeight); }); assert.ok(await fit(), '눕혀도 댓글과 적는 칸이 같이 보인다'); await thread.locator('#wbCommentText').fill('눕혀서 쓴 댓글'); await thread.locator('[data-act="wbcommentsave"]').click(); await thread.locator('.wb-comment', { hasText: '눕혀서 쓴 댓글' }).waitFor(); assert.ok(await fit(), '올린 뒤에도 그대로다'); await t.shot('board-side'); await t.fits('눕힌 댓글 창'); await page.setViewportSize(was); await settle(); }
    await back(); await gone(thread); await settle(); await t.remote({ [key('posts/lost')]: null });
    /* 두 칸을 한꺼번에 뒤로 가도 창이 다 닫히고, 앱을 나가지 않는다 */
    if (t.phone) { await page.evaluate(() => wall.openBoardBox()); await box.waitFor(); await settle(); await open(box.locator('[data-act="wbcomments"]').first()); await thread.waitFor(); await settle(); assert.equal(await page.evaluate(() => history.state.layer), 2); await page.evaluate(() => history.go(-2)); await gone(thread); await settle(); assert.deepEqual([await page.locator('.modal').count(), await page.evaluate(() => history.state?.layer ?? null), new URL(page.url()).hash], [0, null, '#play']); }

    /* 쓰다 만 글은 다른 탭에 다녀와도 남는다. 취소한 글은 다시 나오지 않는다 */
    await press(() => wall.openBoardBox(true)); await box.waitFor(); await page.waitForTimeout(450); assert.deepEqual([await focus(), await box.count()], ['wbText', 1], '쓰는 칸을 연 채로 연다'); await t.shot('board-new'); await page.keyboard.type('기타 줄 '); await settle(); await back(); await gone(box); await settle(); await tab('projects'); await page.locator('.project-open').first().waitFor(); await settle(); await tab('play'); await page.locator('#plStage').waitFor(); await page.evaluate(() => wall.openBoardBox()); assert.equal(await text.inputValue(), '기타 줄 ', '쓰다 만 글'); assert.equal(await page.locator('#wbText').count(), 1); await box.locator('[data-act="wbclose"]').click(); await gone(text); await box.locator('.modal-x').click(); await gone(box); await page.evaluate(() => wall.openBoardBox()); await box.waitFor(); assert.equal(await text.count(), 0);
    /* 탭을 옮기면 창도 닫힌다 */
    await page.evaluate(() => document.querySelector('[data-act="hometab"][data-tab="projects"]').click()); await gone(box); await page.locator('.project-open').first().waitFor(); await settle(); await tab('play'); await page.locator('#plStage').waitFor(); await settle(); assert.equal(await box.count(), 0); assert.equal(posts().filter(([, p]) => p.text === '합주실 불은 끄고 갑시다').length, 1);
    if (t.phone) { await page.goto('about:blank'); await page.goto(`${t.url}#play`); await page.locator('#plStage').waitFor(); await settle(); await press(() => wall.openBoardBox()); await box.waitFor(); await page.waitForTimeout(450); await box.locator('[data-act="wbcomments"]').first().tap(); await thread.waitFor(); await settle(); await page.reload(); await page.locator('#plStage').waitFor(); await settle(); assert.equal(await page.locator('.modal').count(), 0); await page.goBack(); await page.waitForURL('about:blank'); }   // 창을 둘 연 채 새로 고쳐도 남는 칸이 없다
  } },

  '폰의 뒤로 가기': { widths: [390], async run(t) {
    const { page } = t, modal = page.locator('#modal-host .modal'), pop = page.locator('.pop'), gone = l => l.waitFor({ state: 'detached' });
    const inApp = message => assert.ok(page.url().startsWith(t.url), message);
    await page.goto('about:blank'); await page.goto(t.url); await page.locator('.agenda-event').first().waitFor();   // 단체방에서 링크를 막 연 상태
    await page.locator('[data-act="aggadd"]').click(); await modal.waitFor(); await page.goBack(); await gone(modal); inApp('창이 떠 있으면 앱을 나가지 않고 창만 닫는다');
    await page.locator('.agenda-event').first().click(); await pop.waitFor(); await page.goBack(); await gone(pop); inApp('아래에서 올라온 작은 창도 같다');
    await page.locator('.agenda-event').first().click(); await pop.locator('[data-act="popedit"]').click(); await modal.waitFor(); await gone(pop); await page.goBack(); await gone(modal); inApp('작은 창에서 연 큰 창도 한 번에 닫힌다');
    await page.locator('[data-act="aggadd"]').click(); await modal.locator('.modal-x').click(); await gone(modal); await page.waitForTimeout(200);
    await page.locator('[data-act="hometab"][data-tab="projects"]').click(); await page.locator('.project-open').first().waitFor(); await page.goBack(); await page.locator('.agenda-event').first().waitFor(); inApp('탭은 앞서 본 곳으로');
    const view = v => page.locator(`[data-act="aggview"][data-v="${v}"]`).click(), at = async (hash, message) => { await page.waitForURL(u => u.hash.startsWith(hash), { timeout: 3000 }).catch(() => {}); assert.ok(new URL(page.url()).hash.startsWith(hash), `${message}: ${page.url()}`); };
    await view('week'); await page.locator('.tl-pin [data-act="agggotoday"]').first().click(); await at('#day', '요일을 누르면 그날로 간다'); await page.goBack(); await at('#week', '하루에서 뒤로 가면 보던 주로'); await page.goBack(); await at('#agenda', '보기를 바꾼 것도 뒤로 가기로 돌아온다');
    await page.locator('.agenda-event').first().click(); await pop.locator('[data-act="agggotoday"]').click(); await gone(pop); await at('#day', '작은 창에서 시간표로'); await page.waitForTimeout(150); await page.reload(); await page.locator('.tl .wk-day').first().waitFor(); await page.waitForTimeout(200); await at('#day', '새로고침해도 보던 하루가 나온다'); await page.goBack(); await at('#agenda', '작은 창을 거쳐 가도 한 번에 돌아온다'); assert.equal(await pop.count(), 0);
    await page.goBack(); await page.waitForURL('about:blank');   // 직접 닫은 창은 기록에 남지 않아서 한 번에 나간다
    await page.goto(t.url); await page.locator('.agenda-event').first().waitFor(); await page.locator('[data-act="aggadd"]').click(); await page.locator('#qTitle').fill('회식'); await page.goBack(); await gone(modal);
    await page.locator('.toast button', { hasText: '다시 열기' }).click(); await modal.waitFor(); assert.equal(await page.locator('#qTitle').inputValue(), '회식', '적던 창을 실수로 닫아도 되살린다');
    const asks = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), saving = '**/__preview/{write,swap}'; assert.equal(await asks(), false, '저장하는 것이 없으면 그냥 나간다');
    await page.route(saving, async r => { await new Promise(ok => setTimeout(ok, 700)); await r.continue(); }); await page.locator('[data-act="qsave"]').click(); await page.waitForTimeout(150); assert.equal(await asks(), true, '저장하는 중에 나가려 하면 묻는다'); await gone(modal); await page.waitForTimeout(150); assert.equal(await asks(), false, '저장이 끝나면 묻지 않는다'); await page.unroute(saving); await page.locator('[data-act="aggadd"]').click(); await modal.waitFor();
    await page.reload(); await page.locator('.agenda-event').first().waitFor(); await page.waitForTimeout(200); await page.goBack(); await page.waitForURL('about:blank');   // 창을 연 채 새로 고쳐도 남는 칸이 없다
    // 창을 닫으며 기록을 걷는 사이에 다른 것을 누른다. 이름을 고치다 바로 다른 이름을 누르면 그렇게 된다
    const chip = page.locator('.mc[data-act="memberedit"]:not(.gh)').first(), edit = page.locator('#mName'), num = page.locator('#genNum'), meanwhile = sel => page.evaluate(q => { history.back = () => { delete history.back; history.back(); document.querySelector(q).click(); }; }, sel);
    await page.goto(`${t.url}#members`); await chip.click(); await edit.waitFor(); await meanwhile('[data-act="gennew"]'); await page.keyboard.press('Escape'); await num.waitFor(); await page.waitForTimeout(250);
    await page.keyboard.press('Escape'); await gone(num); await page.waitForTimeout(250); inApp('닫는 사이에 연 창을 닫아도 앱을 나가지 않는다'); await page.goBack(); await page.waitForURL('about:blank');
    await page.goto(`${t.url}#members`); await chip.click(); await edit.waitFor(); await meanwhile('[data-act="hometab"][data-tab="projects"]'); await page.keyboard.press('Escape'); await page.locator('.project-open').first().waitFor(); await page.waitForTimeout(250); await at('#projects', '닫는 사이에 누른 탭'); await page.goBack(); await chip.waitFor(); await at('#members', '닫는 사이에 탭을 눌러도 뒤로 가면 보던 곳으로');
    const settle = () => page.waitForTimeout(250), fresh = async hash => { await page.goto('about:blank'); await page.goto(t.url + hash); await page.locator('main .main, main section').first().waitFor(); await settle(); };
    await fresh('#members'); await page.locator('header [data-act="find"]').first().click(); await page.locator('#findIn').fill('새벽'); await page.locator('#findList .pi').first().click(); await at('#agenda', '찾은 곡이 있는 날로 간다'); await settle(); await page.goBack(); await at('#members', '찾기로 옮겨 간 뒤에도 뒤로 가면 보던 곳으로');
    await fresh(`#agenda/${TODAY}`); await page.locator('.agenda-event').first().click(); await pop.waitFor(); await settle(); await page.mouse.click(195, 6); await gone(pop); await settle(); assert.equal(await page.evaluate(() => history.state?.layer ?? null), null, '바깥을 눌러 닫은 작은 창도 기록에 남지 않는다');
    await fresh('?p=WINTER#results'); const block = page.locator('.wk-ev[data-act="blk"]').first(); await block.click(); await pop.locator('[data-act="popmove"]').click(); await page.locator('.picking').waitFor(); await page.locator('header [data-act="help"]').click(); await modal.waitFor(); await settle(); await page.goBack(); await gone(modal); assert.equal(await page.locator('.picking').count(), 0, '겹쳐 열린 것은 뒤로 가기 한 번에 모두 닫힌다'); inApp('겹쳐 열린 것을 닫고도 앱에 있다');
    await settle(); await block.click(); await pop.waitFor(); await settle(); const front = u => u.pathname === '/' && u.search === `?k=${t.key}`; await page.route(front, async r => { await new Promise(ok => setTimeout(ok, 900)); await r.continue().catch(() => {}); }, { times: 1 });
    await page.locator('header [data-act="home"]').first().click({ noWaitAfter: true }); await page.waitForTimeout(250); await t.remote({ [`roomBoard/${TODAY}/k/12:00/마루`]: 1 }); await page.waitForURL(front, { timeout: 5000 }).catch(() => {}); assert.equal(new URL(page.url()).search, `?k=${t.key}`, '넘어가는 사이에 다른 사람이 고쳐도 홈으로 간다');
  } },

  '폰에서 길게 누르기': { widths: [390], path: '#week/' + TODAY, async run(t) {
    const { page } = t, event = () => t.data.events.e1, block = page.locator('.wk-ev', { hasText: '운영진 회의' }), was = event().start, last = day(6);
    const look = (left, top) => page.evaluate(([l, y]) => { document.querySelector('.tl-sc').scrollLeft = l; scrollTo(0, y); }, [left, top]).then(() => page.waitForTimeout(250)), y = () => page.evaluate(() => scrollY);
    await block.waitFor(); if (safari) return;
    const hour = new Date(was).getHours() * 60; await t.remote({ 'events/e1/start': new Date(`${last}T20:00`).getTime(), 'events/e1/end': new Date(`${last}T21:00`).getTime() }); await page.locator(`.wk-day[data-date="${last}"] .wk-ev`, { hasText: '운영진 회의' }).waitFor(); assert.ok(hour);
    await look(9999, 220); const top = await y(), from = await t.box(block), c = [from.x + 20, from.y + 12];
    await t.hold(c, [c[0] + 2, c[1] + 2]); await page.waitForTimeout(150); assert.equal(event().start, new Date(`${last}T20:00`).getTime(), '꾹 누르기만 하면 그 자리에 있다'); assert.equal(await y(), top, '누르는 동안 화면이 튀지 않는다');
    await t.remote({ 'events/later': { title: '새로 생긴 일정', start: new Date(`${day(1)}T10:00`).getTime(), end: new Date(`${day(1)}T11:00`).getTime(), place: 'ext', people: {} } }); await page.waitForTimeout(150); assert.equal(await y(), top, '다른 사람이 바꿔도 화면이 튀지 않는다');
    // 끝 요일에 놓은 일정은 놓은 뒤에도 보인다
    await t.remote({ 'events/e1/start': new Date(`${day(4)}T20:00`).getTime(), 'events/e1/end': new Date(`${day(4)}T21:00`).getTime() }); await page.locator(`.wk-day[data-date="${day(4)}"] .wk-ev`, { hasText: '운영진 회의' }).waitFor();
    await look(await page.evaluate(d => document.querySelector(`.wk-day[data-date="${d}"]`).offsetLeft - 60, day(4)), 220); const b = await t.box(block); await t.hold([b.x + 20, b.y + 12], [384, b.y + 12], 1300);
    await t.until(() => new Date(event().start).getDate() === new Date(`${last}T00:00`).getDate(), '오른쪽 끝에 대고 있으면 끝 요일까지 넘어가 놓인다'); await page.waitForTimeout(250);
    const seen = await block.boundingBox(); assert.ok(seen.x > 40 && seen.x + seen.width <= 391, `놓은 일정이 화면 안에 있다 ${JSON.stringify(seen)}`);
    // 넘기는 도중에 다른 사람이 바꿔도 넘기던 것이 끊기지 않는다
    const swipe = async change => {
      await look(0, 220); const cdp = await page.context().newCDPSession(page), send = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y: 400 }] });
      await send('touchStart', 340); for (let i = 1; i <= 12; i++) { await send('touchMove', 340 - i * 20); await page.waitForTimeout(16); if (i === 4 && change) await t.remote({ 'events/later/title': '바뀐 이름' }); }
      await send('touchEnd'); await page.waitForTimeout(600); return page.evaluate(() => Math.round(document.querySelector('.tl-sc').scrollLeft));
    };
    const quiet = await swipe(false); assert.ok(quiet > 150, `넘어간다 ${quiet}`); assert.equal(await swipe(true), quiet, '넘기던 만큼 넘어간다'); await page.locator('.wk-ev', { hasText: '바뀐 이름' }).waitFor({ timeout: 2000 });
  } },

  '폰의 프로젝트': { widths: [390, 320], path: '?p=WINTER#results', async run(t) {
    const { page } = t, rect = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, sel), avail = () => JSON.stringify(t.data.away);
    await page.locator('.tile').first().waitFor(); assert.ok(await page.evaluate(() => Math.max(...[...document.querySelectorAll('.tiles>*')].map(x => x.getBoundingClientRect().height))) < 140, '곡 줄이 한 줄 높이다');
    const board = '[data-act="resultsmode"][data-v="assign"]', was = await rect(board); await page.locator('[data-act="resultsmode"][data-v="final"]').click(); await page.locator('.fs-row').first().waitFor(); const now = await rect(board); assert.ok(now.every((v, i) => Math.abs(v - was[i]) < 1), `한 곡씩 단추는 바꿔도 제자리에 있다 ${was} / ${now}`);
    await page.goto(`${t.url}?p=WINTER#detail`); await page.locator('.dt .bars').waitFor(); await page.evaluate(() => { document.querySelector('.tl-sc').scrollLeft = 9999; });
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.dtl-mbar')].every(x => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), '표를 옆으로 넘겨도 이름과 비율이 보인다');
    // 곡을 넣은 뒤에도 커서는 넣던 그룹에 있다
    await page.goto(`${t.url}?p=WINTER#setup`); const add = page.locator('[data-addsong]').first(), group = await add.getAttribute('data-addsong'); await add.click(); await page.keyboard.type('봄비'); await page.keyboard.press('Enter');
    await t.until(() => Object.values(t.data.projects.WINTER.config.songs).some(s => (s.name || s) === '봄비'), '곡이 들어간다'); await page.waitForTimeout(200); assert.equal(await page.evaluate(() => document.activeElement?.dataset?.addsong), group, '넣던 그룹에 커서가 남는다');
    // 미끄러지는 화면을 멈추려고 댄 손가락은 안 되는 시간을 적거나 지우지 않는다
    await page.goto(`${t.url}?p=WINTER#participate`); await page.locator('#meList .mc').first().click(); await page.locator('.wk-day').first().waitFor(); if (safari) return;
    await page.setViewportSize({ width: t.width, height: 460 }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(250); const before = avail(), stops = [];
    for (let i = 0; i < 3; i++) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(250); await t.flick([200, 400], [200, 160]); await page.waitForTimeout(40); await t.flick([200, 300]); stops.push(await page.evaluate(() => scrollY)); await page.waitForTimeout(300); }
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight); assert.ok(stops.every(y => y > 100 && y < end - 20), `미끄러지는 도중에 멈춘다 ${stops} / ${end}`);
    assert.equal(avail(), before, `멈추기만 했는데 적혔다 ${stops}`);
    // 칠하고 바로 또 칠한다. 누르는 사이에 앞의 저장이 끝나거나 다른 사람이 바꿔도 끊기지 않는다
    await page.setViewportSize({ width: t.width, height: 640 }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); const uid = await page.evaluate(() => localStorage.getItem('me_WINTER')), mine = () => JSON.stringify(t.data.away['m_' + uid] || {});
    const cols = await page.evaluate(() => [...document.querySelectorAll('.my .wk-day:not(.out):not(.ro)')].map(x => x.getBoundingClientRect()).filter(r => r.left > 40 && r.right < innerWidth).map(r => [r.left + r.width / 2, r.top + 30])), top = await page.evaluate(() => scrollY);
    for (const [i, [x, y]] of [...cols, ...cols].slice(0, 4).entries()) { const last = mine(); await t.hold([x, y], [x, y + 60], 0, () => t.remote({ 'projects/WINTER/config/name': `겨울 공연 ${i}` })); await t.until(() => mine() !== last, `이어서 칠한 ${i + 1}번째가 적힌다`); }
    assert.equal(await page.evaluate(() => scrollY), top, '칠하는 동안 화면이 넘어가지 않는다'); await page.locator('header', { hasText: '겨울 공연 3' }).waitFor({ timeout: 2000 });
    // 눕힌 폰에서는 시간표가 화면 아래에 있다. 곡을 집어 아래 끝에 대면 거기까지 내려간다
    await page.setViewportSize({ width: 704, height: 330 }); await page.goto(`${t.url}?p=WINTER&land=1#results`); const tile = page.locator('.tile', { hasText: '막차' }); await tile.waitFor(); await page.waitForTimeout(500);   // 처음에는 자료가 들어오는 대로 여러 번 다시 그린다
    await tile.evaluate(x => x.scrollIntoView({ block: 'nearest', inline: 'center' })); await page.waitForTimeout(150);
    const from = await t.box(tile); await t.hold([from.x + 24, from.y + 20], [300, 322], 900); assert.ok(await page.evaluate(() => scrollY) > 200, '집은 채 아래 끝에 대면 시간표로 내려간다');
  } },

  '폰의 동방 사용표': { widths: [390, 320], path: '#day/' + TODAY, async run(t) {
    const { page } = t, drums = () => Object.keys(t.data.roomBoard[TODAY]?.d || {}).filter(time => t.data.roomBoard[TODAY].d[time]['가람']).sort(), cell = time => page.locator(`[data-act="bdcell"][data-col="d"][data-time="${time}"]`), mid = b => [b.x + b.width / 2, b.y + b.height / 2];
    await page.locator('summary[aria-label="더 보기"]').first().click(); await page.locator('.menu[open] [data-act="dayboard"]').click(); await page.locator('#bdName').fill('가람'); await page.evaluate(() => document.activeElement.blur());
    await cell('21:00').scrollIntoViewIfNeeded(); await page.waitForTimeout(150);
    if (safari) await cell('16:00').click(); else await t.hold(mid(await t.box(cell('15:00'))), mid(await t.box(cell('20:00'))));
    await t.until(() => drums().length, '적힌다'); if (!safari) assert.equal(drums().length, 11, `빠르게 훑어도 사이 칸이 빠지지 않는다 ${drums()}`);
    const title = await page.locator('.dayboard-modal h2').textContent(), got = drums(), next = await t.box(page.locator('.dayboard-nav button').last()); await page.locator('.toast').waitFor(); assert.ok((await page.locator('.toast').boundingBox()).y > 420, '알림이 창 머리를 가리지 않는다'); await page.mouse.click(...mid(next)); await page.waitForTimeout(300);
    assert.notEqual(await page.locator('.dayboard-modal h2').textContent(), title, '알림이 떠 있어도 다음 날로 넘어간다'); assert.deepEqual(drums(), got, '적고 바로 다음 날을 눌러도 적은 것이 남는다');
    await page.setViewportSize({ width: 667, height: 320 }); await page.waitForTimeout(200); const x = await page.locator('.dayboard-modal .modal-x').boundingBox(); assert.ok(x.y >= 0 && x.y + x.height <= 320, '폰을 눕혀도 닫기 단추가 보인다');
    const seen = () => page.evaluate(() => { const top = document.querySelector('.bd-th').getBoundingClientRect().bottom; return [Math.round(document.querySelector('.dayboard-modal').scrollTop), [...document.querySelectorAll('.bd-table tbody tr')].filter(r => { const q = r.getBoundingClientRect(); return q.top >= top - 1 && q.bottom <= innerHeight; }).length]; });
    const spot = await seen(), rooms = JSON.stringify(t.data.roomBoard); assert.ok(spot[1] >= 5, `폰을 눕혀도 시간 줄이 여러 줄 보인다 ${spot}`); await cell('18:00').click(); await t.until(() => JSON.stringify(t.data.roomBoard) !== rooms, '눕혀서도 적힌다'); await page.waitForTimeout(150); assert.deepEqual(await seen(), spot, '칸을 눌러도 보던 자리에 있다');
  } },

  '폰에서 적던 것': { widths: [390, 320], path: '#members', async run(t) {
    const { page } = t, who = name => Object.values(t.data.members).find(m => m.name === name), tab = k => page.locator(`.m-tabs [data-tab="${k}"]`).click(), q = page.locator('#memberQ'), put = id => page.locator(`[data-for="${id}"]`);
    await q.click(); await page.keyboard.type('하늘샘'); const chips = page.locator('.mb .mc:not(.gh)').filter({ visible: true }); await page.waitForTimeout(80);
    assert.deepEqual([await chips.count(), await chips.first().locator('b').textContent()], [1, '하늘샘'], '맞는 사람만 남는다'); assert.ok((await t.box(chips.first())).y < 400, '자판 위에 보인다'); await t.fits('이름 찾기'); await t.shot('finding');
    await page.keyboard.press('Enter'); assert.notEqual(await page.evaluate(() => document.activeElement.id), 'memberQ', '자판의 찾기를 누르면 자판이 닫힌다');
    await q.fill('없는이름'); await page.locator('#memberNone').waitFor(); await q.fill('');
    await page.locator('#mbadd-train').click(); await page.keyboard.type('김하나, 김두리'); await page.evaluate(() => document.activeElement.blur()); await put('mbadd-train').waitFor(); await t.fits('넣기 단추'); await t.shot('typed');
    await tab('projects'); await tab('members'); assert.equal(await page.locator('#mbadd-train').inputValue(), '김하나, 김두리', '다른 탭에 다녀와도 적던 이름이 남는다');
    await put('mbadd-train').click(); await t.until(() => who('김하나') && who('김두리'), '넣기를 누르면 들어간다'); await put('mbadd-train').waitFor({ state: 'hidden' });
    await page.locator('[data-act="gennew"]').first().click(); await page.locator('#genNum').waitFor(); await page.goBack(); await page.locator('#genNum').waitFor({ state: 'detached' }); assert.match(page.url(), /#members$/);
    const write = async k => { await page.locator('.pl-where [data-pl="board"]').click(); await page.locator(`.pl-room [data-pl="${k}"]`).click(); await page.locator('.wb-box').waitFor(); }; await tab('play'); await write('write'); await page.locator('#wbText').fill('합주실 열쇠는 서랍에'); await page.reload(); await write('read'); await page.locator('#wbText').waitFor(); assert.equal(await page.locator('#wbText').inputValue(), '합주실 열쇠는 서랍에', '쓰던 글은 새로 불러와도 남는다');
    await page.locator('[data-act="wbclose"]').click(); await page.reload(); await write('read'); assert.equal(await page.locator('#wbText').count(), 0, '그만둔 글은 다시 나오지 않는다');
    await page.goto(`${t.url}?p=WINTER#setup`); const song = page.locator('[data-addsong]').first(); await song.fill('적다 만 곡'); await page.evaluate(() => document.activeElement.blur()); await t.remote({ 'members/m_ga/part': 'k' }); await page.waitForTimeout(150);
    assert.equal(await song.inputValue(), '적다 만 곡', '곡 이름도 남는다'); await t.fits('곡 넣기'); await t.shot('song'); await put(await song.getAttribute('id')).click(); await t.until(() => Object.values(t.data.projects.WINTER.config.songs).some(x => x.name === '적다 만 곡'), '넣기를 누르면 곡이 들어간다');
  } },

  '폰의 메뉴와 긴 창': { widths: [320, 360, 390], path: '#week/' + TODAY, async run(t) {
    const { page } = t, shown = page.locator('details.menu[open] > div'), gone = l => l.waitFor({ state: 'detached' });
    const inside = async (l, name) => { const b = await t.box(l), v = page.viewportSize(); assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height, `${t.width}px ${name}: 화면 밖 ${JSON.stringify(b)}`); };
    const menus = async where => { const l = page.locator('.main details.menu > summary'); for (let i = 0; i < await l.count(); i++) { const name = `${where} ${await l.nth(i).textContent()}`; await l.nth(i).click(); await shown.waitFor(); await inside(shown, name); await page.goBack(); await gone(shown); } };
    await page.locator('.wk-day').first().waitFor(); await menus('홈');
    await page.locator('.main details.menu > summary').first().click(); await shown.waitFor(); await t.shot('menu'); const b = await t.box(shown); await page.touchscreen.tap(t.width / 2, b.y - 12); await gone(shown); assert.equal(await page.locator('.modal').count(), 0, '바깥을 누르면 메뉴만 닫힌다');
    const x = page.locator('.modal .modal-x'), end = () => page.evaluate(() => { const b = document.querySelector('.modal-backdrop'); b.scrollTop = b.scrollHeight; });
    await page.locator('[data-act="help"]').first().click(); await inside(x, '도움말 닫기'); await end(); await inside(x, '끝까지 내린 도움말 닫기'); await x.click(); await gone(page.locator('.modal'));
    await page.locator('[data-act="aggadd"]').click(); for (const g of ['연습기수', '실기수', 'OB']) await page.locator('.q-groups button', { hasText: g }).click(); await page.evaluate(() => document.querySelector('.modal-backdrop').scrollTo(0, 0)); await inside(x, '사람이 많은 일정 창'); await page.goBack();
    for (const tab of ['results', 'participate', 'detail', 'setup']) {
      await page.goto(`${t.url}?p=WINTER#${tab}`); await page.locator('.main').first().waitFor(); const me = page.locator('#meList .mc').first(); if (await me.count()) { await me.click(); await page.locator('.tl.my').waitFor(); }
      await menus(tab); await t.fits(tab);
    }
  } },

  '폰의 하루': { widths: [390, 320], path: '#day/' + TODAY, async run(t) {
    const { page } = t; await page.locator('.wk-day').first().waitFor(); await t.aligned('하루'); await t.fits('하루'); await t.shot('day');
    assert.ok(await page.evaluate(() => { const l = [...document.querySelectorAll('.wk-day')]; return l.length === 6 && l.every(x => x.getBoundingClientRect().right <= innerWidth + 1); }), '합주와 다섯 연습 칸이 한 화면에 들어온다');
  } },

  '카톡 안에서': { widths: [390], userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410530', path: '?p=WINTER#results', async run(t) {
    const { page } = t, modal = page.locator('.modal'), more = async act => { await page.locator('summary[aria-label="더 보기"]').first().click(); await page.locator(`[data-act="${act}"]`).click(); await modal.waitFor({ timeout: 15000 }); };
    await page.locator('.tile').first().waitFor(); await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined }); Object.defineProperty(navigator, 'canShare', { value: undefined }); Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false; });
    const outside = modal.locator('a[href^="kakaotalk://web/openExternal?url="]');
    await more('exportics'); assert.equal(decodeURIComponent((await outside.getAttribute('href')).split('url=')[1]), page.url(), '받았다고 하지 않고 이 화면을 바깥 브라우저로 넘긴다'); await page.goBack();
    await more('exportpng'); await page.locator('.pic[src^="data:image/png"]').waitFor(); assert.equal(await modal.locator('[data-act="picsave"]').count(), 0); assert.equal(await outside.count(), 1); await page.goBack();
    await more('projtext'); assert.match(await page.locator('#handText').inputValue(), /새벽 세 시/, '복사가 막히면 글을 보여 준다'); await t.fits('카톡');
  } },

  '폰의 한 달': { widths: [390, 320], path: '#month/2026-09', async run(t) {
    const { page } = t, cells = page.locator('.agg-cell');
    await cells.first().waitFor(); await t.fits('월'); await t.shot('month');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.agg-cell')].slice(0, 7).every(x => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })), '일곱 요일이 한 화면에 들어온다');
    await page.locator(`.agg-cell[data-date="${day(4)}"]`).click(); await page.locator('.agenda-day').first().waitFor();
    assert.match(await page.locator('.agenda-day-head').first().textContent(), /9\/11/, '날짜를 누르면 그날 목록이 열린다');
    await page.goBack(); await cells.first().waitFor(); assert.match(page.url(), /#month\/2026-09$/, '뒤로 가면 다시 달력');
  } },

  '폰에서 그림 보내기': { widths: [390], async run(t) {
    const { page } = t, pic = page.locator('.pic');
    for (const [path, act, wide] of [['#month/2026-09', 'aggpng', 2000], ['?p=WINTER#results', 'exportpng', 1000]]) {
      await page.goto(t.url + path); await page.locator('.agg-cell,.tile').first().waitFor();
      await page.evaluate(() => { navigator.canShare = x => x.files?.[0]?.type === 'image/png'; navigator.share = async x => { window.sent = [x.files[0].name, x.files[0].size]; }; });
      await page.locator('summary[aria-label="더 보기"]').first().click(); await page.locator(`[data-act="${act}"]`).click(); await pic.waitFor({ timeout: 15000 });
      await page.waitForFunction(() => document.querySelector('.pic')?.naturalWidth > 0); const w = await pic.evaluate(x => x.naturalWidth); assert.ok(w >= wide, `${act}: 폰에서도 넓은 그림이다 ${w}`);
      await page.locator('[data-act="picshare"]').click(); const [name, size] = await page.waitForFunction(() => window.sent).then(x => x.jsonValue()); assert.match(name, /\.png$/); assert.ok(size > 10000, '그림 파일을 그대로 넘긴다');
      const wait = page.waitForEvent('download', { timeout: 8000 }); await page.locator('[data-act="picsave"]').click(); assert.match((await wait).suggestedFilename(), /\.png$/);
      await t.fits('그림 창'); if (act === 'aggpng') await t.shot('picture'); await page.goBack(); await pic.waitFor({ state: 'detached' });
    }
  } },

  '우리만 아는 링크': { widths: [1440, 390, 320], path: null, async run(t) {
    const { page } = t, gate = page.locator('.gate'), home = page.locator('[data-act="aggview"]').first(), here = () => new URL(page.url()), box = page.locator('#keyText'), other = 'otherotherotherotherother2', settle = () => page.waitForTimeout(400), copied = async () => { await page.waitForFunction(() => window.copied); return page.evaluate(() => { const x = window.copied; window.copied = ''; return x; }); };
    await page.addInitScript(() => { navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text; } } }); });   // 클립보드는 함께 도는 다른 창과 같이 쓰므로 가로채서 본다
    const asked = []; page.on('request', r => { if (r.url().includes('/__preview/')) asked.push(r.url()); }); await page.reload();
    /* 링크가 없으면 놀이터만 보인다. 부원이면 거기서 링크를 넣는다 */
    await page.locator('#plStage').waitFor(); assert.equal(await page.locator('.tab').count(), 0); await page.waitForTimeout(400); assert.ok(asked.length && asked.every(u => /\/__preview\/(firebase\.js|events|write|rest\/(open|guest)\.json|read\?path=(open|guest)(%2F\w+)*)$/.test(u)), `열쇠가 없으면 게스트에게 보이는 것만 묻는다 ${asked}`);
    await page.locator('[data-act="enter"]').click(); await gate.waitFor(); assert.match(await gate.locator('h1').textContent(), /^링크로 들어와 주세요$/); await t.fits('열쇠 없는 화면'); await t.shot('gate'); assert.equal(await page.locator('.tab').count(), 0); assert.doesNotMatch(await page.locator('body').innerText(), /WINTER|합주|나래|새미/, '안에 무엇이 있는지 보이지 않는다');
    await box.fill('https://example.com'); await page.locator('[data-act="usekey"]').click(); await page.locator('#keyNo').waitFor(); await box.fill(`${t.url}?k=${t.key.slice(0, 20)}`); assert.ok(await page.locator('#keyNo').isHidden()); await page.keyboard.press('Enter'); await page.locator('#keyNo').waitFor(); assert.equal(here().search, '', '잘린 링크로는 넘어가지 않는다');
    const depth = await page.evaluate(() => history.length); await box.fill(`우리 시간표 ${t.url}?k=${t.key}로 들어와`); await home.waitFor(); assert.equal(here().search, `?k=${t.key}`, '붙여 넣으면 바로 열린다. 뒤에 붙은 글자는 버린다'); assert.equal(await page.evaluate(() => history.length), depth, '뒤로 가도 링크를 물어보는 화면이 다시 나오지 않는다');
    await page.goto(`${t.url}?p=WINTER#results`); await page.locator('.tile').first().waitFor(); assert.equal(here().search + here().hash, `?p=WINTER&k=${t.key}#results`, '한 번 연 뒤에는 예전 주소로 들어와도 열리고, 주소에 열쇠가 붙는다');
    await page.locator('[data-act="copylink"]').first().click(); assert.equal(await copied(), `${t.url}?p=WINTER&k=${t.key}`, '초대 링크에도 열쇠가 있다');
    await page.locator('header [data-act="home"]').first().click(); await home.waitFor(); assert.equal(here().search, `?k=${t.key}`); if (t.phone) await page.locator('header [data-act="help"]').click();
    await page.locator('[data-act="copylink"]').first().click(); assert.equal(await copied(), `${t.url}?k=${t.key}`, '홈에서도 초대할 수 있다');
    await page.keyboard.press('Escape'); await page.locator('summary[aria-label="더 보기"]').first().click(); await page.locator('[data-act="aggsubscribe"]').click(); const who = page.locator('#calendarSubMember'), feed = page.locator('#calendarSubUrl'), feeds = [];
    for (const name of ['가람', '나래']) { await who.selectOption({ label: name }); await page.locator('.calendar-sub-person', { hasText: name }).waitFor(); feeds.push(await feed.inputValue()); assert.match(feeds.at(-1), /\/calendars\/[0-9a-f]{32}\.ics$/); }
    assert.notEqual(feeds[0], feeds[1], '캘린더 주소는 사람마다 다르고, 열쇠나 이름이 드러나지 않는다'); assert.ok(!feeds.join().includes(t.key)); await t.fits('캘린더 연동 창'); await t.shot('feed');
    await page.goto(`${t.url}?p=WINTER&k=${other}#results`); await page.locator('.tile').first().waitFor(); assert.equal(here().search + here().hash, `?p=WINTER&k=${t.key}#results`, '옛 링크를 눌러도 이 기기가 아는 새 열쇠로 연다');
    await settle(); await page.evaluate(() => localStorage.removeItem('talendarKey')); await page.goto(`${t.url}?k=${other}`);   // 데이터가 오면 앱이 열쇠를 다시 적어 두므로, 온 뒤에 지운다
    await gate.waitFor(); await page.locator('.gate h1', { hasText: '이제 쓰지 않습니다' }).waitFor(); await t.shot('gate-old'); assert.equal(await page.evaluate(() => localStorage.getItem('talendarKey')), null, '맞지 않는 열쇠는 남기지 않는다'); assert.equal(await page.locator('.tab').count(), 0);
    await box.fill(t.key); await home.waitFor(); assert.equal(await page.evaluate(() => localStorage.getItem('talendarKey')), t.key);
    await settle(); await page.evaluate(() => { history.replaceState(null, '', location.pathname + '#projects'); }); await page.evaluate(k => history.pushState(null, '', `${location.pathname}?k=${k}#cal`), t.key); await page.goBack(); await page.waitForFunction(() => location.hash === '#projects'); await page.waitForTimeout(100); assert.equal(here().search + here().hash, `?k=${t.key}#projects`, '열쇠를 받기 전에 쌓인 칸으로 돌아가도 주소에 열쇠가 붙는다');
    await settle(); await page.evaluate(() => localStorage.removeItem('talendarKey')); await page.goto('about:blank'); await page.goto(t.url); await page.locator('#plStage').waitFor(); await page.evaluate(k => { localStorage.setItem('talendarKey', k); document.dispatchEvent(new Event('visibilitychange')); }, t.key); await home.waitFor(); assert.equal(here().search, `?k=${t.key}`, '다른 창에서 링크를 열고 돌아오면 이 창도 열린다');
    await settle(); const refuse = r => r.fulfill({ status: 401 }), writes = '**/__preview/{write,swap}'; await page.locator('[data-act="aggadd"]').click(); await page.locator('#qTitle').fill('회식'); await page.route(writes, refuse); await page.locator('[data-act="qsave"]').click(); await page.locator('.agg-edit-error', { hasText: '새 링크가 있는지' }).waitFor();
    assert.match(await t.toast(), /새 링크가 있는지/, '링크가 바뀌는 중이면 네트워크를 탓하지 않는다'); assert.equal(await page.locator('#qTitle').inputValue(), '회식'); await page.unroute(writes, refuse); await page.locator('[data-act="qsave"]').click(); await t.until(() => Object.values(t.data.events).some(e => e.title === '회식'), '다시 누르면 저장된다');
    await settle(); await page.evaluate(k => localStorage.setItem('talendarKey', k), other); await page.goto('about:blank'); await page.goto(`${t.url}#mine`); await page.locator('.gate h1', { hasText: '이제 쓰지 않습니다' }).waitFor(); assert.equal(await page.evaluate(() => localStorage.getItem('talendarKey')), null, '남아 있던 열쇠가 바뀌었으면 지우고 링크를 물어본다');
  } },

  '링크 없이 놀이터 구경하기': { widths: [1440, 390, 320], path: null, async run(t) {
    const { page } = t, me = page.locator('.pl-tag.me'), names = Object.values(t.data.members).map(m => m.name), asked = [], mine = () => Object.entries(t.outer.guest || {}).filter(([, v]) => v.at), at = i => (mine()[i]?.[1].at || '').split(','), on = p => p.locator('.pl-where .on').innerText().then(x => x.slice(0, 2)), clean = async (p, what) => { const text = await p.locator('body').innerText(); for (const name of [...names, 'WINTER', '겨울', '합주', '연습']) assert.ok(!text.includes(name), `${what}에 ${name}이 보인다`); }; page.on('request', r => asked.push(r.url()));
    /* 아직 아무 부원도 연 적이 없어도 무대는 열리고, 들어와 있다 */
    await me.waitFor(); assert.equal(await me.innerText(), '게스트'); assert.equal(mine().length, 1); assert.equal(await page.locator('.tab').count(), 0, '탭이 없다'); assert.deepEqual((await page.locator('.pl-where button').allInnerTexts()).map(x => x.replace(/\s?\d+$/, '')), ['무대', '동방'], '게시판과 소개는 부원만 본다'); await t.fits('게스트의 놀이터');
    /* 부원이 놀이터를 열면 캐릭터들이 나타난다. 나가는 것에 이름도 제목도 말도 없다 */
    const member = await t.other(); await member.addInitScript(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await member.goto(keyed(`${t.url}#play`, t.key)); await member.locator('#plSay').waitFor();
    for (let i = 0; i < 3 && !t.outer.open?.who; i++) await page.waitForTimeout(1500); await t.until(() => t.outer.open?.who && t.outer.open.play?.at?.m_bo && t.outer.open.club, '부원의 화면이 몇 초 안에 사본을 적는다'); const out = JSON.stringify(t.outer.open); assert.deepEqual(Object.keys(t.outer.open).sort(), ['club', 'play', 'who']); assert.ok(Object.keys(t.outer.open.play).every(k => ['looks', 'at', 'art', 'put', 'show', 'hit', 'bug'].includes(k))); for (const word of [...names, '소리 질러', 'title', 'name', 'text']) assert.ok(!out.includes(word), `사본에 ${word}이 있다`); assert.doesNotMatch(out, /[가-힣]/);
    await page.waitForTimeout(500); await clean(page, '게스트의 화면'); assert.equal(await page.locator('.pl-tag:visible').count(), 1, '부원의 이름표는 없다'); assert.equal(await page.locator('.pl-bub').count(), 0, '게스트가 본다고 알리기 전에 한 말은 나가지 않는다'); await t.shot('guest');
    /* 부원이 새로 한 말은 게스트에게도 보인다. 누가 했는지는 나오지 않고, 지우면 사라진다 */
    const say = member.locator('#plSay'), bub = page.locator('.pl-bub'), said = async text => { await say.fill(text); await say.press('Enter'); await bub.filter({ hasText: text }).waitFor(seen); }, seen = { state: t.phone ? 'attached' : 'visible' }; assert.match(await say.getAttribute('placeholder'), /게스트도 봄/); await say.fill('<b>한 곡만</b> 더!'); await say.press('Enter'); await bub.waitFor(seen); assert.deepEqual([await bub.count(), await bub.locator('span').textContent()], [1, '<b>한 곡만</b> 더!'], '글자 그대로'); assert.deepEqual(t.outer.open.play.say, { m_ga: t.data.play.say.m_ga }); await said('소리 질러 주세요 여러분 오늘은 정말 끝까지 갑니다 준비됐나요'); assert.equal(await bub.count(), 1, '새로 말하면 바뀐다'); assert.equal(await bub.locator('button').count(), 0, '게스트는 지우지 못한다'); await clean(page, '말풍선'); await t.fits('말풍선이 있는 무대'); await page.waitForTimeout(300); await t.shot('guest-say'); await member.screenshot({ path: `${artifacts}${t.width}-guest-say-member.png` });
    const late = await t.other(); await late.goto(t.url); await late.locator('.pl-tag.me').waitFor(); await late.locator('.pl-bub').waitFor({ state: 'attached' }); await late.waitForTimeout(600); await late.close(); await t.until(() => mine().length === 1, '나중에 들어온 게스트도 본다'); await member.locator('[data-pl="hush"]').click(); await t.until(() => !t.outer.open.play.say, '지우면 사본에서도 지워진다'); await bub.waitFor({ state: 'detached' });
    await say.fill('잘못 적은 글'); await say.press('Enter'); await member.locator('[data-pl="hush"]').click(); await page.waitForTimeout(700); assert.deepEqual([t.data.play.say.m_ga, t.outer.open.play.say, await bub.count()], [undefined, undefined, 0], '말하자마자 지워도 밖에 남지 않는다');
    /* 무엇을 해도 부원이 가진 데이터는 그대로다 */
    const before = JSON.stringify(t.data), was = at(0), canvas = await t.box(page.locator('#plCanvas'));
    if (t.phone) await page.touchscreen.tap(canvas.x + (Number(was[0]) > 200 ? 30 : canvas.width - 30), canvas.y + canvas.height * .9); else { const key = Number(was[0]) > 200 ? 'ArrowLeft' : 'ArrowRight'; await page.keyboard.down(key); await page.waitForTimeout(500); await page.keyboard.up(key); }
    await t.until(() => Math.abs(at(0)[0] - was[0]) > 15 && at(0)[3] === 'idle', `걸어간다 ${was} ${at(0)}`); await member.locator('.pl-tag', { hasText: '게스트' }).waitFor({ state: 'attached' });
    if (!t.phone) for (const key of ['KeyZ', 'KeyX', 'KeyB', 'KeyN', 'Digit1', 'Enter', 'Space']) await page.keyboard.press(key); else await page.locator('[data-pl="hop"]').tap(); await page.waitForTimeout(400); assert.deepEqual([await page.locator('#plSay').count(), await page.locator('#plSong').count()], [0, 0], '글과 곡은 없다'); assert.deepEqual(await page.locator('.play button').evaluateAll(l => l.filter(x => x.checkVisibility()).map(x => x.dataset.pl || x.dataset.act || x.id).filter(x => !['stage', 'club', 'sound', 'plSound', 'enter', 'look'].includes(x))), ['playgame', 'play', 'cheer', 'sit', 'dive', 'mosh', 'slam', 'dance', 'hop', 'fire', 'smoke', 'paper', 'wall', 'pit', 'disco'], '노는 단추만 있다');
    /* 남의 캐릭터는 끌리지 않는다. 다른 게스트도 마찬가지다 */
    const second = await t.other(); await second.goto(t.url); await second.locator('.pl-tag.me').waitFor(); await t.until(() => mine().length === 2, '둘째 게스트의 자리'); await page.locator('.pl-tag', { hasText: '게스트' }).nth(1).waitFor({ state: 'attached' }); if (!t.phone) for (const x of [.3, .45, .6, .75]) await t.drag([canvas.x + canvas.width * x, canvas.y + canvas.height * .55], [canvas.x + canvas.width * x + 90, canvas.y + canvas.height * .7]); await page.waitForTimeout(300);
    assert.equal(JSON.stringify(t.data), before, '게스트는 아무것도 바꾸지 못한다');
    /* 부원이 움직이면 게스트에게도 움직인다 */
    const stood = t.data.play.at.m_ga, floor = await member.locator('#plCanvas').boundingBox(), step = [floor.x + floor.width * (t.phone ? .7 : .3), floor.y + floor.height * .93]; if (t.phone) await member.touchscreen.tap(...step); else await member.mouse.click(...step); await t.until(() => !/,(walk|held),/.test(t.data.play.at.m_ga) && t.data.play.at.m_ga !== stood && t.outer.open.play.at.m_ga === t.data.play.at.m_ga, `부원의 자리가 사본에도 간다 ${stood} ${t.data.play.at.m_ga} ${t.outer.open.play.at.m_ga}`);
    /* 동방도 볼 수 있다. 누가 무엇을 하는지는 나오지 않는다 */
    await page.locator('.pl-where [data-pl="club"]').click(); await t.until(async () => await on(page) === '동방', '동방으로 간다'); await page.waitForTimeout(500); await clean(page, '동방'); await t.fits('게스트의 동방'); await t.shot('guest-club'); await member.screenshot({ path: `${artifacts}${t.width}-guest-member.png` }); await page.locator('.pl-where [data-pl="stage"]').click(); await t.until(async () => await on(page) === '무대', '무대로 돌아온다');
    assert.ok(asked.filter(u => u.includes('/__preview/read')).every(u => /path=(open|guest)(%2F|$|&)/.test(u)), '열쇠가 있어야 하는 것은 묻지도 않는다');
    /* 창을 닫으면 자리가 빈다. 부원이면 링크를 넣고 들어간다 */
    await second.close(); await t.until(() => mine().length === 1, '나가면 자리가 빈다'); await page.locator('[data-act="enter"]').click(); await page.locator('#keyText').waitFor(); await page.locator('[data-act="lookin"]').click(); await page.locator('#plStage').waitFor(); await page.locator('[data-act="enter"]').click(); await page.locator('#keyText').waitFor(); await page.goBack(); await page.locator('#plStage').waitFor(); await page.locator('[data-act="enter"]').click(); await page.locator('#keyText').fill(`${t.url}?k=${t.key}`); await page.locator('[data-act="aggview"]').first().waitFor(); await t.until(() => mine().length === 0, '부원이 되면 게스트의 자리를 비운다');
    /* 부원도 게스트의 화면을 볼 수 있고, 거기서 바로 돌아온다 */
    await page.goto(`${t.url}?k=${t.key}?guest`); await me.waitFor(); assert.equal(new URL(page.url()).search, '?guest', '게스트로 보는 주소에는 열쇠가 남지 않는다'); await clean(page, '미리 보기'); assert.equal(await page.locator('.tab').count(), 0); await page.locator('[data-act="enter"]').click(); await page.locator('[data-act="hometab"][data-tab="play"]').waitFor(); assert.equal(new URL(page.url()).search, `?k=${t.key}`);
  } },

  '게스트도 같이 놀기': { widths: [1440, 390], path: null, async run(t) {
    const { page } = t, first = Bug.nextBug(new Date(`${TODAY}T15:00:00+09:00`).getTime()), seat = id => t.outer.guest?.[id] || {}, mine = () => (seat('g' + id).at || '').split(','), act = k => page.locator(`.pl-bar [data-pl="${k}"]`), call = p => p.locator('.pl-call'), press = async ([x, y], p = page) => (t.phone ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)), until = async (get, want, message = '') => { let v; await t.until(async () => (v = await get()) === want, message).catch(() => assert.equal(v, want, message)); };
    const spot = async (p, x, y, eye, where = 'club') => { const b = await t.box(p.locator('#plCanvas')), under = await p.locator('.pl-pads').evaluate(e => e.offsetHeight), u = Core.zoomFor(b.width, b.height, 1, where), r = Core.ROOMS[where], w = b.width / u, h = b.height / u, seen = h - under / u, ry = where === 'club' ? Core.riseRange(h, seen) : Core.cameraRange(h, r.h, r.y); return [b.x + (x - Core.keepIn(eye.x - w / 2, Core.cameraRange(w, r.w, r.x))) * u, b.y + (y - Core.keepIn(eye.y - 20 - seen / 2, ry)) * u]; };
    const ago = new Date(`${TODAY}T12:00:00+09:00`).getTime(); let id = 0; await page.locator('.pl-tag.me').waitFor(); await page.goto('about:blank'); t.outer.guest = { fx: { v: `pit,${ago},77`, t: ago } }; await page.goto(t.url);   // 세 시간 전에 누가 누른 것이 남아 있다
    await page.locator('.pl-tag.me').waitFor(); id = Number(Object.keys(t.outer.guest).find(k => seat(k).at).slice(1));
    const member = await t.other(); await member.addInitScript(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await member.goto(keyed(`${t.url}#play`, t.key)); await member.locator('#plSay').waitFor(); await member.locator('.pl-tag', { hasText: '게스트' }).waitFor({ state: 'attached' }); await t.until(() => t.outer.open?.play?.at?.m_bo, '사본'); const kept = () => JSON.stringify({ ...t.data, open: 0 }), before = kept();   // open은 사본을 적은 때다
    await page.waitForTimeout(700); for (const p of [page, member]) assert.equal(await call(p).count(), 0, '지난 효과는 다시 나오지 않는다');
    /* 연주와 동작. 효과는 모두에게 보이고, 하는 동안에는 또 눌러도 겹치지 않는다 */
    await act('play').click(); await until(() => mine()[3], 'play'); assert.equal(await act('play').getAttribute('aria-pressed'), 'true'); await act('mosh').click(); await until(() => mine()[3], 'mosh'); await act('mosh').click(); await until(() => mine()[3], 'idle'); await t.fits('게스트의 단추'); await t.shot('guest-play');
    await act('pit').click(); await until(() => t.outer.guest.fx.t > ago && /^pit,/.test(t.outer.guest.fx.v), true, '모쉬핏을 알린다'); const cue = t.outer.guest.fx.v; for (const p of [page, member]) await p.locator('.pl-call').waitFor(); await act('fire').click(); await page.waitForTimeout(300); assert.equal(t.outer.guest.fx.v, cue, '하는 중에는 겹치지 않는다'); await t.shot('guest-pit');
    /* 모쉬핏이 끝나기를 기다리는 동안, 표지판을 눌러 동방으로 걸어간다 */
    await until(() => call(page).count(), 0); await page.waitForTimeout(Core.PIT.pit); if (t.phone) { const b = await t.box(page.locator('#plCanvas')); for (let i = 0; i < 6 && Number(mine()[0]) > -20; i++) { const was = mine()[0]; await press([b.x + 12, b.y + b.height * .8]); await t.until(() => mine()[0] !== was && mine()[3] === 'idle', '왼쪽으로 걷는다'); await page.waitForTimeout(1500); } }
    const [x, y] = [Number(mine()[0]), Number(mine()[1])]; await press(await spot(page, -54, 122, { x, y }, 'stage')); await t.until(() => mine()[5]?.[0] === 'c' && mine()[0] === '34', `표지판을 누르면 동방으로 간다 ${mine()}`); await page.locator('.pl-where [data-pl="club"].on').waitFor(); await page.waitForTimeout(900);
    /* 악기를 누르면 그 자리에서 치고, 친 것이 부원에게도 들린다. 부원이 같은 악기를 누르면 게스트가 옆으로 간다 */
    const pads = page.locator('.pl-pads button'), here = () => ({ x: Number(mine()[0]), y: Number(mine()[1]) }), go = async (x, y) => { while (Math.hypot(here().x - x, here().y - y) > 9) { const p = here(), to = [Math.max(p.x - 80, Math.min(p.x + 80, x)), Math.max(p.y - 60, Math.min(p.y + 60, y))]; await press(await spot(page, ...to, p)); await t.until(() => Math.hypot(here().x - to[0], here().y - to[1]) < 3 && mine()[3] === 'idle', `바닥을 누르면 걷는다 ${to} ${mine()}`); await page.waitForTimeout(1500); } };
    if (t.phone) { await go(90, 170); await go(150, 170); } await press(await spot(page, 200, 122, here())); await until(() => mine().slice(0, 4).join(), '200,131,r,play'); await until(() => pads.count(), 4); await page.waitForTimeout(400); await pads.nth(1).click(); await t.until(() => /^drum,1,/.test(seat('g' + id).hit || ''), '친 음을 알린다'); await t.fits('게스트의 드럼'); await t.shot('guest-drum');
    await member.locator('.pl-where [data-pl="club"]').click(); await member.locator('.pl-tag', { hasText: '게스트' }).waitFor(); await member.waitForTimeout(500); assert.equal(kept(), before, '게스트는 부원의 것을 바꾸지 못한다');
    await press(await spot(member, 200, 122, { x: 200, y: 140 }), member); await until(() => t.data.play.at.m_ga.slice(0, 14), '200,131,r,play'); await until(() => mine().slice(0, 4).join(), '306,158,l,play', '게스트가 다음 드럼으로 비킨다'); await until(() => pads.count(), 4, '비킨 자리에서도 친다');
    /* 게임도 된다. 기록은 이 기기에만 남는다 */
    await page.locator('[data-act="playgame"]').click(); await page.locator('.gm-go').waitFor(); await t.fits('게스트의 게임'); await t.shot('guest-game'); await page.locator('[data-gm="start"]').click(); await page.locator('#gmCanvas').waitFor(); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.locator('.gm-go').waitFor(); await page.goBack(); await page.locator('#plBox').waitFor({ state: 'detached' }); await page.locator('#plCanvas').waitFor();
    /* 바퀴벌레는 게스트가 잡아도 잡힌 것이다 */
    const stop = first.legs.find(l => !l.run && l.ms > 300 && l.t > 1500 && l.b.x > 115 && l.b.x < 285 && l.b.y > 125), when = first.start + stop.t + 100, minute = Math.floor(when / 60e3); await act('play').click(); await until(() => pads.count(), 0); await page.waitForTimeout(700); await go(300, 225); await go(stop.b.x + (stop.b.x > 200 ? -46 : 46), 225);
    await page.clock.setFixedTime(new Date(when)); await member.clock.setFixedTime(new Date(when)); await t.remote({ 'play/at/m_ga': `16,220,r,idle,0,c${minute}` }); await page.waitForTimeout(1200); await press(await spot(page, stop.b.x, stop.b.y, here())); await until(() => t.outer.guest.bug?.w, first.w, '게스트가 잡았다'); await page.locator('#plBug', { hasText: '바퀴벌레를 잡았습니다. 1마리째' }).waitFor(); await member.locator('#plBug', { hasText: '게스트가 바퀴벌레를 잡았습니다' }).waitFor(); assert.equal(t.data.play.bug, undefined);
  } },

  '춤추다가 부딪히고 바꾸기': { widths: [1440], path: '#play', async run(t) {
    const { page } = t, spot = mid => { const [x, y, , act] = (t.data.play.at[mid] || ',,,').split(','); return { x: Number(x), y: Number(y), act }; }, call = p => p.locator('.pl-call', { hasText: '다 같이 춤' }), tags = () => page.locator('.pl-tag').evaluateAll(l => Object.fromEntries(l.filter(e => !e.hidden).map(e => { const r = e.getBoundingClientRect(); return [e.textContent, [r.x + r.width / 2, r.y]]; })));
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ma', name: '마루' }))); await page.reload(); await page.locator('.pl-tag.me').waitFor(); const id = 'm_ma', names = Object.fromEntries(Object.entries(t.data.members).map(([k, m]) => [m.name, k]));
    /* 폰이 자다가 깨면 한참 전에 누른 것이 온다. 그때는 벌이지 않는다 */
    await page.waitForTimeout(3200); const now = await page.evaluate(() => Date.now()); await t.remote({ 'play/show/fx': `disco,${now - 3600e3},3` }); await page.waitForTimeout(900); assert.equal(await page.locator('.pl-call').count(), 0, '한 시간 전의 춤은 추지 않는다');
    /* 무대 턱을 넘은 다음에도 혼자 추는 춤은 옆으로 디딘다 */
    await t.remote({ 'play/at/m_ma': '200,130,r,idle,0' }); await page.waitForTimeout(1500); await page.keyboard.press('ArrowDown', { delay: 420 }); await t.until(() => spot(id).y > 150 && spot(id).act === 'idle', `턱을 뛰어내린다 ${t.data.play.at.m_ma}`); await page.keyboard.press('KeyM'); await t.until(() => spot(id).act === 'dance', '춤춘다');
    const wide = await page.evaluate(async () => { const e = document.querySelector('.pl-tag.me'), l = [], far = () => Math.max(...l) - Math.min(...l); for (const end = performance.now() + 14000; performance.now() < end && !(far() > 16); await new Promise(requestAnimationFrame)) { const r = e.getBoundingClientRect(); l.push(r.x + r.width / 2); } return far(); });   // 여섯 동작 가운데 둘이 옆으로 간다 assert.ok(wide > 12, `옆으로 디딘다 ${wide}`); await page.keyboard.press('KeyM'); await t.until(() => spot(id).act === 'idle');
    /* 게스트가 눌러도 모두 같이 춘다. 줄에서 던지면 옆에 보이는 사람이 맞고, 멀리 보이는 사람은 맞지 않는다 */
    const guest = await t.other(); await guest.goto(t.url); await guest.locator('.pl-tag.me').waitFor(); await guest.locator('.pl-bar [data-pl="disco"]').click(); for (const x of [page, guest]) await call(x).waitFor(); await page.waitForTimeout(3300); const was = { ...t.data.play.at }, seen = await tags(), mine = Object.keys(names).find(n => names[n] === id); await page.keyboard.press('KeyN'); await page.waitForTimeout(1100);
    for (const [name, k] of Object.entries(names)) if (k !== id && t.data.play.at[k] !== was[k]) assert.ok(Math.abs(seen[name][0] - seen[mine][0]) < 200 && Math.abs(seen[name][1] - seen[mine][1]) < 40, `${name}은 옆에 있던 사람이 아니다 ${seen[name]} ${seen[mine]}`);
    /* 춤추는 중에 모쉬핏을 벌여도 누구도 순간이동하지 않는다. 끼지 않는 사람은 걸어서 돌아간다 */
    const far = page.evaluate(async () => { let was = new Map(), top = [0, '']; for (const end = performance.now() + 2600; performance.now() < end; await new Promise(requestAnimationFrame)) for (const e of document.querySelectorAll('.pl-tag')) { if (e.hidden) { was.delete(e); continue; } const r = e.getBoundingClientRect(), p = [r.x + r.width / 2, r.y], q = was.get(e); if (q) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > top[0]) top = [d, e.textContent]; } was.set(e, p); } return top; }); await page.waitForTimeout(300); await page.keyboard.press('Digit5'); await page.locator('.pl-call', { hasText: '모쉬핏' }).waitFor(); const [jump, who] = await far; assert.ok(jump < 45, `${who}이 한 번에 ${jump} 뛴다`);
  } },

  '새로 생긴 놀이터 알리기': { widths: [1440, 390, 360, 320], async run(t) {
    const { page } = t, tab = name => page.locator(`[data-act="hometab"][data-tab="${name}"]`), mark = page.locator('.tab.new'), got = [], again = async () => { await page.reload(); await tab('play').waitFor(); }; page.on('request', r => got.push(r.url()));
    const fresh = () => page.evaluate(() => { for (const k of ['play_seen', 'play_came']) localStorage.removeItem(k); }), start = () => page.evaluate(() => { const a = document.querySelector('.nw b').getAnimations()[0]; return Number(a.startTime) + a.effect.getTiming().delay; });
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_sa', name: '새미' }))); await fresh(); await again(); await page.locator('.tab-dot').waitFor(); assert.equal(await tab('play').getAttribute('aria-label'), '놀이터, 새 기능');
    /* 누가 무엇을 바꿔서 탭을 새로 그려도 다시 걸어오지 않는다 */
    const was = await start(), since = Date.now(); await page.waitForTimeout(700); await mark.evaluate(x => { x.dataset.old = 1; }); await t.remote({ 'members/m_ga/part': 'k' }); await page.locator('.tab.new:not([data-old])').waitFor(); await page.waitForTimeout(100);
    const off = await start() - was, gone = Date.now() - since; assert.ok(Math.abs(off) < gone / 2, `${gone}ms 뒤에 다시 그렸더니 ${off}ms 어긋난다`);
    /* 폰에서도 2초쯤이면 판을 들고 서 있다. 걸어오는 것은 하루에 한 번이고, 그 뒤에는 처음부터 서 있다 */
    const came = await page.evaluate(() => { const l = document.querySelector('.nw b').getAnimations(), a = l.find(x => x.animationName === 'nw-jump').effect.getTiming(), b = l[0].effect.getTiming(); return a.delay - b.delay; }); assert.ok(came <= (t.phone ? 1301 : 3001), `${came}ms`);
    await again(); assert.equal(await page.evaluate(() => document.querySelector('.nw b').getAnimations().length), 0, '같은 날 다시 열면 벌써 와 있다');
    /* 내 시간에 점이 붙어 탭이 가장 좁을 때도 글자와 친구가 겹치지 않고, 탭이 다 보인다. 친구가 가고 난 뒤에도 그렇다 */
    const room = () => page.evaluate(() => { const row = document.querySelector('.m-tabs,.rail-nav'), R = row.getBoundingClientRect(), words = [...row.children].map(b => { const r = document.createRange(); r.selectNodeContents(b.querySelector('.nw-w') || b.firstChild); return r.getBoundingClientRect(); }), nw = row.querySelector('.nw b')?.getBoundingClientRect(); return { over: row.scrollWidth - row.clientWidth, inside: words.every(r => r.left >= R.left - .1 && r.right <= R.right + .1), hit: nw ? words.some(r => r.right > nw.left + 2 && r.left < nw.right - 2 && r.bottom > nw.top && r.top < nw.bottom) : false }; });
    assert.deepEqual(await room(), { over: 0, inside: true, hit: false }); await t.fits('새 탭'); await t.shot('new-tab'); assert.deepEqual(got.filter(u => /play-|galmuri/i.test(u)), [], '열기 전에는 놀이터의 파일도 글꼴도 받지 않는다');
    for (const name of ['mine', 'cal']) { await tab(name).click(); assert.equal(await mark.count(), 1); }
    await tab('play').click(); await page.locator('#playBox').waitFor(); assert.equal(await mark.count(), 0); await tab('cal').click(); await page.locator('#playBox').waitFor({ state: 'detached' }); assert.equal(await mark.count(), 0); await again(); assert.equal(await mark.count(), 0, '한 번 열면 다시 나오지 않는다'); assert.deepEqual(await room(), { over: 0, inside: true, hit: false });
    await fresh(); await page.clock.setFixedTime(new Date('2027-01-31T23:00:00+09:00')); await again(); assert.equal(await mark.count(), 1); await page.clock.setFixedTime(new Date('2027-02-01T09:00:00+09:00')); await again(); assert.equal(await mark.count(), 0, '1월이 지나면 열지 않았어도 나오지 않는다');
  } },
  '놀이터에서 놀기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, spot = mid => { const [x, y, dir, act] = (t.data.play.at[mid] || '').split(','); return { x: Number(x), y: Number(y), dir, act }; }, press = (key, name) => (t.phone ? page.locator(`[data-pl="${name}"]`).tap() : page.keyboard.press(key)), tag = name => page.locator('.pl-tag', { hasText: new RegExp(`^${name}$`) });
    await tag('보라별').waitFor(); assert.equal(await page.locator('.pl-tag').count(), Object.keys(t.data.members).length, '명부에 있는 사람이 모두 나와 있다'); assert.equal(await tag('마루').count(), 1); assert.equal(t.data.play.looks.m_ma || t.data.play.at.m_ma, undefined, '나와 있기만 한 사람은 저장하지 않는다'); await t.fits('놀이터'); assert.equal(await page.locator('.pl-bub').innerText(), '소리 질러!');
    await page.locator('[data-act="playmake"]').click(); await page.locator('.mc', { hasText: '마루' }).click(); await page.locator('#plSay').waitFor();   // 이름을 고르면 바로 움직일 수 있다
    await page.locator('#plEdit').click(); await page.locator('#mkSee').waitFor(); await t.fits('꾸미기'); await t.shot('play-look'); await page.locator('[data-mk="tpl"]').nth(2).click(); await page.locator('[data-mk="savelook"]').click(); await t.until(() => t.data.play.looks.m_ma, '모습을 저장한다'); await tag('마루').waitFor();
    await t.remote(Object.fromEntries(Object.keys(t.data.members).filter(m => !['m_ma', 'm_bo'].includes(m)).map((m, i) => [`play/at/${m}`, `${40 + i * 27},112,r,idle,0`])));   // 부딪히고 끌 때 다른 사람이 끼지 않게 무대 뒤로 물린다
    await t.remote({ 'play/at/m_ma': '150,200,r,idle,0', 'play/at/m_bo': '40,226,r,idle,0' }); await page.waitForTimeout(2600);
    const canvas = await page.locator('#plCanvas').boundingBox();
    if (t.phone) { await page.touchscreen.tap(canvas.x + canvas.width * 0.7, canvas.y + canvas.height * 0.93); await t.until(() => spot('m_ma').x > 165, '바닥을 누르면 그리로 걸어간다'); }
    else { await page.keyboard.down('ArrowRight'); await page.waitForTimeout(500); await page.keyboard.up('ArrowRight'); await t.until(() => spot('m_ma').x > 170 && spot('m_ma').act === 'idle', '방향키로 걷는다'); await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height - 12); await t.until(() => spot('m_ma').y > 225 && Math.abs(spot('m_ma').x - 200) < 8, '바닥을 누르면 그리로 걸어간다'); }
    await page.waitForTimeout(900); await page.locator('#plSay').fill('  한 곡만  더! '); await page.locator('#plSay').press('Enter'); await t.until(() => t.data.play.say.m_ma?.text === '한 곡만 더!', '말풍선이 저장된다'); await page.locator('.pl-bub', { hasText: '한 곡만 더!' }).locator('button').click(); await t.until(() => !t.data.play.say.m_ma, '말풍선을 지운다');
    for (const [key, name] of [['KeyZ', 'play'], ['KeyX', 'cheer'], ['KeyC', 'sit'], ['KeyB', 'mosh'], ['KeyM', 'dance']]) { await press(key, name); await t.until(() => spot('m_ma').act === name, name); assert.equal(await page.locator(`[data-pl="${name}"]`).getAttribute('aria-pressed'), 'true'); } await press('KeyM', 'dance'); await t.until(() => spot('m_ma').act === 'idle', '다시 누르면 멈춘다');
    /* 슬램: 앞에 있던 사람이 밀려난다 */
    await t.remote({ 'play/at/m_ma': '90,200,r,idle,0' }); await page.waitForTimeout(2300); await t.remote({ 'play/at/m_bo': '122,200,l,idle,0' }); await page.waitForTimeout(1600); await press('KeyN', 'slam'); await t.until(() => spot('m_bo').x >= 150 && spot('m_bo').act === 'idle', `밀려난다 ${t.data.play.at.m_bo}`); await t.until(() => spot('m_ma').x === 154 && spot('m_ma').act === 'idle', `몸을 던진 만큼 간다 ${t.data.play.at.m_ma}`);
    /* 끌어서 옮기기 */
    await t.remote({ 'play/at/m_bo': '250,226,r,idle,0' }); await page.waitForTimeout(2300); const at = await t.box(tag('보라별')), from = [at.x + at.width / 2, at.y - 14], was = spot('m_bo'), to = [from[0] + 60, from[1] + 20]; if (t.phone && !safari) await t.flick(from, to); else await t.drag(from, to); await t.until(() => spot('m_bo').x > was.x + 8 && spot('m_bo').act === 'idle', '남의 캐릭터도 끌어서 옮긴다');
    await press('Digit4', 'wall'); await t.until(() => /^wall,\d+,\d+$/.test(t.data.play.show.fx || ''), '월 오브 데스가 모두에게 알려진다'); await page.locator('.pl-call', { hasText: '월 오브 데스' }).waitFor(); await page.locator('.pl-call', { hasText: '2' }).waitFor(); await t.shot('play-wall');
    const back = t.data.play.at.m_ma; await page.locator('.pl-call').waitFor({ state: 'detached', timeout: 9000 }); assert.equal(t.data.play.at.m_ma, back, '같이 뛰는 동안 자리를 저장하지 않는다');
    /* 다 같이 춤: 무대 위까지 줄을 맞춘다. 자리는 저장하지 않고, 걸으면 줄에서 빠져나온다 */
    const rows = async () => new Set(await page.locator('.pl-tag:visible').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().top / 4)))).size, before = await rows(); await press('Digit6', 'disco'); await t.until(() => /^disco,\d+,\d+$/.test(t.data.play.show.fx || ''), '춤이 모두에게 알려진다'); await page.locator('.pl-call', { hasText: '다 같이 춤' }).waitFor(); await page.waitForTimeout(2600); assert.ok(await rows() < Math.max(5, before), `줄을 맞춘다 ${before} ${await rows()}`); await t.fits('춤추는 놀이터'); await t.shot('play-disco'); assert.equal(t.data.play.at.m_ma, back, '춤추는 동안 자리를 저장하지 않는다');
    if (!t.phone) { await page.keyboard.press('ArrowLeft', { delay: 150 }); await t.until(() => t.data.play.at.m_ma !== back && spot('m_ma').act === 'idle', '스스로 움직이면 빠져나온다'); }
    await page.locator('[data-act="playphoto"]').click(); await page.locator('.pic').waitFor(); await t.fits('사진'); const all = await page.locator('.pic').evaluate(x => [x.naturalWidth, x.naturalHeight]); assert.ok(all[0] > 1400 && all[1] > 1100, String(all));
    await page.locator('[data-act="picgather"][data-v="0"]').click(); await page.locator('[data-act="picgather"][data-v="0"].on').waitFor(); if (!t.phone && !safari) { await page.locator('[data-act="piccopy"]').click(); await page.locator('.toast', { hasText: '복사했습니다' }).waitFor(); }
    await page.keyboard.press('Escape'); await page.locator('.pic').waitFor({ state: 'detached' });
    await page.locator('[data-act="hometab"][data-tab="mine"]').first().click(); await page.locator('#playBox').waitFor({ state: 'detached' }); await page.locator('[data-act="hometab"][data-tab="play"]').first().click(); await tag('마루').waitFor();
  } },

  '무대에서 다이빙': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, spot = mid => { const [x, y, dir, act] = (t.data.play.at[mid] || '').split(','); return [Number(x), Number(y), act, dir]; }, press = () => (t.phone ? page.locator('[data-pl="dive"]').tap() : page.keyboard.press('KeyV')), others = Object.keys(t.data.members).filter(m => m !== 'm_ga').sort((a, b) => (a === 'm_bo') - (b === 'm_bo'));
    const crowd = Object.fromEntries(others.slice(0, 5).map((m, i) => [`play/at/${m}`, `${150 + i * 24},${i % 2 ? 236 : 212},r,idle,0,s1`])), rest = Object.fromEntries(others.slice(5).map((m, i) => [`play/at/${m}`, `${40 + i * 30},90,r,idle,0,s1`])), end = Core.surfEnd(Core.diveSpot(200)), name = t.data.members[others[2]].name;
    await t.remote({ ...crowd, ...rest, 'play/at/m_ga': '200,132,r,idle,0,s1' }); await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor();
    const other = await t.newPage(); await other.addInitScript(() => localStorage.setItem('who', JSON.stringify({ key: '#m_bo', name: '보라별' }))); await other.goto(keyed(t.url + '#play', t.key)); await other.locator('#plSay').waitFor(); await page.waitForTimeout(500);
    /* 사람들이 모여서 받고, 이름표는 몸을 따라가고, 다른 창에서도 같이 보인다 */
    const far = p => p.evaluate(names => { const [a, b] = names.map(n => [...document.querySelectorAll('.pl-tag')].find(x => x.textContent === n).getBoundingClientRect()); return [Math.abs(a.x + a.width / 2 - b.x - b.width / 2), a.y - b.y]; }, ['가람', name]); await press(); await t.until(() => spot('m_ga')[2] === 'dive', '뛰었다고 알린다'); await page.waitForTimeout(1500); await t.shot('play-dive');
    for (const p of [page, other]) { const [dx, dy] = await far(p); assert.ok(dx < 90 && dy < -20, `이름표가 받는 사람들 위에 있다 ${dx} ${dy}`); } assert.equal(await page.locator('.pl-use:not([hidden])').count(), 0);
    /* 받고 있는 사람을 눌러도 그 사람의 자리는 그대로다 */
    const on = await other.evaluate(n => { const r = [...document.querySelectorAll('.pl-tag')].find(x => x.textContent === n).getBoundingClientRect(); return [r.x + r.width / 2, r.y - 16]; }, name), held = t.data.play.at[`${others[2]}`]; if (t.phone) await other.touchscreen.tap(...on); else await other.mouse.click(...on);
    await t.until(() => spot('m_ga')[2] === 'idle', '내려놓는다'); assert.deepEqual(spot('m_ga').slice(0, 2), [Math.round(end.x), Math.round(end.y)]); assert.equal(t.data.play.at[others[2]], held); await page.waitForTimeout(1800); for (const [k, v] of Object.entries({ ...crowd, ...rest })) if (k !== 'play/at/m_bo') assert.equal(t.data.play.at[k.slice(8)], v, '받아 준 사람들의 자리는 바뀌지 않는다');
    /* 객석에서 누르면 무대 끝까지 달려가서 뛴다. 받을 사람이 없으면 엎어졌다가 일어난다 */
    await t.remote(Object.fromEntries(others.map((m, i) => [`play/at/${m}`, `${40 + i * 20},90,r,idle,0,s1`]))); await page.waitForTimeout(2600); await press(); await t.until(() => spot('m_ga')[2] === 'dive', '달려가서 뛴다'); await t.until(() => spot('m_ga')[2] === 'idle', '일어난다'); assert.equal(spot('m_ga')[1], Core.DIVE.flop);
  } },
  '동방에서 합주하기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, clock = hm => page.clock.setFixedTime(new Date(`${TODAY}T${hm}+09:00`)), at = mid => (t.data.play.at[mid] || '').split(','), go = name => page.locator(`.pl-where [data-pl="${name}"]`).click(), counts = () => page.locator('.pl-where :is([data-pl="stage"],[data-pl="club"])').evaluateAll(l => l.map(b => [b.firstChild.data, b.lastChild.textContent].join(' ').trim()).join(' ')), seen = async () => (await page.locator('.pl-tag:not([hidden])').allInnerTexts()).sort().join(' '), now = page.locator('#plNow');
    const until = async (read, want, message) => { let got; for (let i = 0; i < 160; i++) { got = await read(); if (got === want) return; await page.waitForTimeout(30); } assert.equal(got, want, message); }, minute = hm => Math.floor(new Date(`${TODAY}T${hm}:00+09:00`).getTime() / 60e3);
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor(); await until(counts, '무대 14 동방', '아무도 잡지 않은 시간에는 동방이 비어 있다'); const before = JSON.stringify(t.data.play.at);
    await go('club'); await until(() => now.innerText(), '지금은 비어 있습니다. 다음은 오늘 18:00 모닥불'); assert.equal(await seen(), ''); await t.fits('동방'); assert.equal(await page.locator('[data-pl="wall"]').count(), 0, '월 오브 데스는 무대에서 한다'); await page.locator('[data-act="playphoto"]').click(); await page.locator('.toast', { hasText: '동방에 아무도 없습니다' }).waitFor();
    const now3 = new Date(`${TODAY}T15:00:00+09:00`).getTime(); await t.remote({ 'events/jam': { title: '번개 잼', people: { m_sa: true, m_ar: true }, start: now3, end: now3 + 18e5, place: 'room', ts: 1 } }); await until(counts, '무대 12 동방 2', '방금 잡은 일정도 바로 보인다'); await t.remote({ 'events/jam': null }); await until(counts, '무대 14 동방', '지우면 바로 나간다'); await until(seen, '');
    /* 시간이 되면 저절로 들어온다. 화면만 바뀌고 저장하지는 않는다 */
    await clock('18:00:05'); await until(counts, '무대 10 동방 4', '합주 시간이 되면 네 명이 들어온다'); await until(() => now.innerText(), '모닥불 합주 18:00~20:00'); await until(seen, '나래 다온결 보라별 이든찬'); assert.equal(await page.locator('#plSong').isDisabled(), true); assert.equal(await page.locator('#plSong').evaluate(x => x.selectedOptions[0].textContent), '모닥불'); assert.equal(JSON.stringify(t.data.play.at), before, '저절로 들어온 자리는 저장하지 않는다'); await page.waitForTimeout(1500); await t.shot('play-club');
    await go('stage'); await until(async () => { const l = (await seen()).split(' '); return l.length > 3 && !l.some(x => ['나래', '다온결', '보라별', '이든찬'].includes(x)); }, true, '무대에는 나머지가 남아 있다'); assert.equal(await now.isVisible(), false); await go('club');
    /* 내 캐릭터도 들어간다 */
    await page.locator('[data-pl="play"]').click(); await t.until(() => at('m_ga')[3] === 'play' && at('m_ga')[5]?.[0] === 'c', `연주를 누르면 들어와서 연주한다 ${t.data.play.at.m_ga}`); assert.equal(Number(at('m_ga')[5].slice(1)), minute('18:00')); await until(counts, '무대 9 동방 5'); assert.ok((await seen()).includes('가람'));
    const box = await page.locator('#plCanvas').boundingBox(), x = Number(at('m_ga')[0]); if (t.phone) await page.touchscreen.tap(box.x + box.width * 0.86, box.y + box.height * 0.72); else { await page.keyboard.down('ArrowRight'); await page.waitForTimeout(400); await page.keyboard.up('ArrowRight'); } await t.until(() => Number(at('m_ga')[0]) > x + 12 && at('m_ga')[5][0] === 'c', '동방 안에서도 걷는다');
    /* 소품을 동방에 놓는다 */
    await page.locator('[data-act="playshelf"]').click(); await page.locator('.mk-shelf li', { hasText: '강아지' }).first().locator('[data-mk="put"]').click(); await t.until(() => /,c$/.test(t.data.play.put.a_dog001 || ''), `동방에 놓인다 ${t.data.play.put.a_dog001}`); await page.locator('.toast', { hasText: '동방에 놓았습니다' }).waitFor(); if (await page.locator('#plBox').count()) await page.keyboard.press('Escape'); await page.locator('#plBox').waitFor({ state: 'detached' });
    await page.locator('[data-act="playphoto"]').click(); await page.locator('.pic').waitFor(); await t.fits('동방 사진'); await page.keyboard.press('Escape'); await page.locator('.pic').waitFor({ state: 'detached' });
    /* 스스로 움직인 사람은 간 곳에 있다. 끝나면 모두 나간다 */
    await t.remote({ 'play/at/m_na': `120,200,r,idle,1,s${minute('18:01')}` }); await clock('18:02:00'); await until(counts, '무대 10 동방 4', '나래는 무대로 나갔다'); await clock('19:59:00'); await until(counts, '무대 11 동방 3', '놀러 온 가람은 무대로 돌아갔다'); await clock('20:00:05'); await until(counts, '무대 14 동방', '끝나면 모두 나간다'); await until(() => now.innerText(), '지금은 비어 있습니다. 다음은 오늘 23:00 유나래 연습');
    /* 꾸미지 않은 사람도 잡혀 있으면 와 있고, 끝나면 무대로 돌아간다. 명부에 없는 사람은 그동안만 보인다 */
    await t.remote({ 'roomBoard': { [TODAY]: { g: { '20:30': { 바람결: 1 } }, k: { '20:30': { 마루: 1 } } } } }); await clock('20:31:00'); await until(counts, '무대 13 동방 2'); await until(seen, '마루 바람결'); assert.equal(await now.innerText(), '바람결 20:30~21:00 외 1개'); await clock('21:01:00'); await until(counts, '무대 14 동방'); await until(seen, '');
    /* 동방에 있던 채로 다시 열면 동방부터 보인다 */
    await page.locator('[data-pl="cheer"]').click(); await t.until(() => at('m_ga')[3] === 'cheer' && at('m_ga')[5][0] === 'c', '다시 들어간다'); await page.reload(); await page.locator('.pl-where [data-pl="club"].on').waitFor(); await until(seen, '가람'); assert.equal(await page.locator('[data-pl="cheer"]').getAttribute('aria-pressed'), 'true');
  } },

  '무대와 동방을 걸어서 오가기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, at = () => (t.data.play.at.m_ga || '').split(','), on = async () => (await page.locator('.pl-where .on').innerText()).slice(0, 2), use = page.locator('.pl-use'), walk = async (key, want) => { await page.keyboard.down(key); await t.until(async () => await on() === want, `${want}으로 건너간다`); await page.waitForTimeout(400); assert.equal(await on(), want, '누르고 있어도 도로 넘어가지 않는다'); await page.keyboard.up(key); };
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await t.remote({ 'play/at/m_ga': '-30,200,l,idle,0' }); await page.reload(); await page.locator('#plSay').waitFor(); assert.equal(await on(), '무대'); assert.equal(await use.count(), 0);
    const sign = async (x, eye) => { const b = await t.box(page.locator('#plCanvas')), u = Core.zoomFor(b.width, b.height, 1, 'stage'), r = Core.ROOMS.stage, w = b.width / u, h = b.height / u; return [b.x + (x - Core.keepIn(eye[0] - w / 2, Core.cameraRange(w, r.w, r.x))) * u, b.y + (122 - Core.keepIn(eye[1] - 20 - h / 2, Core.cameraRange(h, r.h, r.y))) * u]; };
    /* 표지판을 누르면 그 옆까지 걸어가서 옆방으로 들어간다. 왼쪽은 게시판, 오른쪽은 동방이다 */
    const stand = async (x, n = 2) => { await t.remote({ 'play/at/m_ga': `${x},200,l,idle,${n}` }); await page.reload(); await page.locator('#plSay').waitFor(); await page.waitForTimeout(400); }, press = async (p, name) => { if (t.phone) await page.touchscreen.tap(...p); else { await page.mouse.move(...p); await use.filter({ hasText: name }).waitFor(); await page.mouse.click(...p); await page.mouse.move(p[0] > 700 ? p[0] - 300 : p[0] + 300, p[1] + 200); } };
    await page.waitForTimeout(300); await press(await sign(-54, [-30, 200]), '게시판으로 가기'); await t.shot('play-sign'); await t.until(() => at()[5]?.[0] === 'b' && at()[0] === '475', `표지판으로 간다 ${at()}`); assert.equal(await on(), '게시');
    await page.waitForTimeout(400); await use.filter({ hasText: '무대로 가기' }).waitFor(); await use.click(); await t.until(() => at()[5]?.[0] === 's' && at()[0] === '-75', `나갔던 쪽으로 돌아온다 ${at()}`); assert.equal(await on(), '무대');
    await stand(430); await press(await sign(454, [430, 200]), '동방으로 가기'); await t.until(() => at()[5]?.[0] === 'c' && at()[0] === '34', `문으로 들어간다 ${at()}`); assert.equal(await on(), '동방'); await use.filter({ hasText: '무대로 나가기' }).waitFor(); await use.click(); await t.until(() => at()[5]?.[0] === 's' && at()[0] === '475', `무대로 나온다 ${at()}`); assert.equal(await on(), '무대');
    if (t.phone) { await stand(-75, 3); await use.filter({ hasText: '게시판으로 가기' }).waitFor(); await t.fits('끝에 선 때'); await use.tap(); await t.until(() => at()[5]?.[0] === 'b' && at()[0] === '475', `끝에서 눌러도 간다 ${at()}`); return; }
    /* 끝까지 걸어가서 잠깐 더 밀어야 넘어간다. 돌아오면 나갔던 쪽이다 */
    await stand(-40, 4); await walk('ArrowLeft', '게시'); await t.until(() => at()[5]?.[0] === 'b' && at()[0] === '475', `오른쪽 끝에 선다 ${at()}`); assert.match(await use.innerText(), /^무대로 가기\s*E$/);
    await walk('ArrowRight', '무대'); await t.until(() => at()[5]?.[0] === 's' && at()[0] === '-75' && at()[1] === '200', `나갔던 데로 돌아온다 ${at()}`); assert.match(await use.innerText(), /^게시판으로 가기\s*E$/);
    await page.keyboard.press('KeyE'); await t.until(async () => await on() === '게시', 'E로도 간다'); await t.remote({ 'play/at/m_ga': `-70,190,l,idle,5,b${Math.floor(new Date(`${TODAY}T15:00:00+09:00`).getTime() / 60e3)}` }); await page.waitForTimeout(500); await use.filter({ hasText: '소개로 가기' }).waitFor({ timeout: 9000 }); await walk('ArrowLeft', '소개'); await t.until(() => at()[5]?.[0] === 'i', `소개까지 간다 ${at()}`); await use.filter({ hasText: '게시판으로 가기' }).waitFor(); await page.keyboard.press('KeyE'); await t.until(async () => at()[5]?.[0] === 'b' && at()[0] === '-75', `게시판의 왼쪽 끝으로 돌아온다 ${at()}`);
    await page.locator('.pl-where [data-pl="stage"]').click(); await stand(440, 6); await walk('ArrowRight', '동방'); await t.until(() => at()[5]?.[0] === 'c' && at()[0] === '34', `문 앞에 선다 ${at()}`); await walk('ArrowUp', '무대'); await t.until(() => at()[5]?.[0] === 's' && at()[0] === '475', `나갔던 데로 돌아온다 ${at()}`);
    await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(500); await page.keyboard.up('ArrowLeft'); await t.until(() => Number(at()[0]) < 450 && at()[3] === 'idle', '안쪽으로는 그냥 걷는다'); assert.equal(await on(), '무대'); assert.equal(await use.count(), 0);
  } },

  '동방에서 악기 치기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, at = mid => t.data.play.at[mid] || '', hit = mid => t.data.play.hit?.[mid] || '', now = Math.floor(new Date(`${TODAY}T15:00:00+09:00`).getTime() / 60e3), tag = name => page.locator('.pl-tag', { hasText: new RegExp(`^${name}$`) }), pads = page.locator('.pl-pads button'), use = page.locator('.pl-use'), sound = page.locator('#plSound'), names = async () => (await pads.allInnerTexts()).map(x => x.replace(/\s?\d$/, '')).join(' ');
    const until = async (read, want, message) => { let got; for (let i = 0; i < 200; i++) { got = await read(); if (got === want) return; await page.waitForTimeout(30); } assert.equal(got, want, message); }, stands = (x, y, when = now) => until(() => at('m_ga'), [x, y, Object.values(Core.SEATS).flat().find(p => p[0] === x && p[1] === y)[2], 'play', 0, 'c' + when].join());
    /* 방 안의 한 점이 화면의 어디인가. eye는 내 캐릭터가 선 자리이고, 카메라가 따라다니므로 다 움직인 다음에 부른다 */
    const spot = async (x, y, eye = { x: 200, y: 140 }) => { const b = await t.box(page.locator('#plCanvas')), under = await page.locator('.pl-pads').evaluate(e => e.offsetHeight), u = Core.zoomFor(b.width, b.height, 1), w = b.width / u, h = b.height / u, seen = h - under / u; return [b.x + (x - Core.keepIn(eye.x - w / 2, Core.cameraRange(w, 400))) * u, b.y + (y - Core.keepIn(eye.y - 20 - seen / 2, Core.riseRange(h, seen))) * u, u]; }, press = async ([x, y]) => (t.phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)), pad = async n => { const b = await t.box(pads.nth(n)); return [b.x + b.width / 2, b.y + b.height / 2]; };
    /* 울린 음을 '모양 높이'로 적는다. 킥은 sine 170, 스네어는 triangle 210이다. 베이스의 D#은 이 곡에 나오지 않는 triangle 78이고, 저절로 나오는 베이스는 모두 그보다 낮다 */
    await page.context().addInitScript(() => { const set = AudioParam.prototype.setValueAtTime, start = OscillatorNode.prototype.start; window.tones = []; AudioParam.prototype.setValueAtTime = function (v, when) { this.first ??= Math.round(v); return set.call(this, v, when); }; OscillatorNode.prototype.start = function (...a) { window.tones.push(`${this.type} ${this.frequency.first}`); return start.apply(this, a); }; window.low = () => window.tones.some(x => /^triangle ([3-6]\d|7[0-7])$/.test(x)); }); const tones = () => page.evaluate(() => window.tones), clear = () => page.evaluate(() => { window.tones.length = 0; }), low = () => page.evaluate(() => window.low()), sent = []; page.on('request', r => { if (r.url().endsWith('/write') && r.postData().includes('play/hit/m_ga')) sent.push(performance.now()); });
    await t.remote({ 'play/hit/m_na': 'bass,11,3' }); await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor(); await page.locator('.pl-where [data-pl="club"]').click(); if (t.phone) { await use.waitFor(); assert.equal(await use.innerText(), '드럼 치기', '마우스가 없어도 빈 방에서 누를 것이 보인다'); }
    await t.remote({ 'play/at/m_na': `146,148,r,play,0,c${now}` }); await tag('나래').waitFor(); await page.waitForTimeout(500); assert.equal(await page.locator('.pl-pads').isVisible(), false);
    /* 악기를 한 번 누르면 걸어 들어가서 그 악기로 연주한다 */
    const drum = await spot(200, 122); if (!t.phone) { await page.mouse.move(...drum.slice(0, 2)); await use.waitFor(); assert.match(await use.innerText(), /^드럼 치기\s*E$/); } await t.shot('play-club-empty'); await page.evaluate(() => { const el = document.querySelector('.pl-pads'), me = document.querySelector('.pl-tag.me'), l = window.seen = { rows: [], step: 0 }; let was; new MutationObserver(() => l.rows.push(el.innerText)).observe(el, { childList: true }); const go = () => { const y = me.getBoundingClientRect().top; if (!el.hidden && was !== undefined) l.step = Math.max(l.step, Math.abs(y - was)); was = el.hidden ? undefined : y; requestAnimationFrame(go); }; go(); });
    await press(await spot(200, 122)); await stands(200, 131); await until(names, '킥 스네어 하이햇 크래시'); await t.fits('치는 칸'); assert.equal(await page.locator('#plNow').isVisible(), !t.phone, '폰에서는 칸이 나오면 일정을 적은 줄이 비킨다'); assert.equal(await sound.innerText(), '소리 끄기', '악기를 누르면 소리가 켜진다'); assert.ok(!(await tones()).includes('triangle 78'), '전에 쳐 둔 음은 울리지 않는다');
    if (!t.phone) { await press(drum); await t.until(() => /^drum,[01],/.test(hit('m_ga')), '칸이 나와도 방이 그대로여서 같은 데를 또 누르면 소리가 난다'); }
    await page.waitForTimeout(700); const { rows, step } = await page.evaluate(() => window.seen); assert.ok(rows.length === 1 && rows[0].startsWith('킥'), `다른 악기의 칸이 스치지 않는다 ${rows}`); assert.ok(step < 12, `칸이 나올 때 방이 튀지 않는다 ${step}`);
    await press(await pad(1)); await t.until(() => /^drum,1,\d+$/.test(hit('m_ga')), `칸을 누르면 알린다 ${hit('m_ga')}`); const first = hit('m_ga'); await page.waitForTimeout(300); await clear(); await press(await pad(1)); assert.ok((await tones()).includes('triangle 210'), '내가 친 스네어가 들린다'); await t.until(() => /^drum,1,\d+$/.test(hit('m_ga')) && hit('m_ga') !== first, '같은 북을 또 쳐도 알린다'); await t.shot('play-jam');
    await clear(); for (let i = 0; i < 4; i++) { await press(await pad(2)); await page.waitForTimeout(250); } assert.ok(!(await tones()).some(x => x === 'sine 170' || x === 'triangle 210'), '치는 동안 내 파트가 저절로 나오지 않는다'); await until(async () => (await tones()).includes('sine 170'), true, '2초가 지나면 다시 들어간다');
    sent.length = 0; await page.evaluate(() => { for (let i = 0; i < 24; i++) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit' + (i % 4 + 1), bubbles: true })); }); await t.until(() => /^drum,3,/.test(hit('m_ga')), '마지막에 친 것은 꼭 보낸다'); await page.waitForTimeout(150); assert.ok(sent.length <= 3, `한꺼번에 ${sent.length}번 보냈다`);
    await press(await spot(200, 145, { x: 200, y: 131 })); const [px, py, u] = await spot(200, 131, { x: 200, y: 131 }), top = await t.box(page.locator('.pl-pads')); await press([px + 60 * u * (t.phone ? 1 : 2), top.y - 8]); await page.waitForTimeout(250); await stands(200, 131);   // 치다가 조금 빗나가도 걸어 나가지 않는다
    await press(await spot(215, 113, { x: 200, y: 131 })); await t.until(() => /^drum,3,/.test(hit('m_ga')), `심벌을 직접 누른다 ${hit('m_ga')}`); if (!t.phone) { await page.keyboard.press('Digit3'); await t.until(() => /^drum,2,/.test(hit('m_ga')), '숫자 자판으로 친다'); } await stands(200, 131);
    /* 멈추면 악기가 놓이고, 가까이에 서 있으면 할 일이 나온다 */
    if (t.phone) await page.locator('.pl-bar [data-pl="play"]').tap(); else await page.keyboard.press('KeyE'); await t.until(() => at('m_ga').split(',')[3] === 'idle', '멈춘다'); await until(() => page.locator('.pl-pads').isVisible(), false, '멈추면 칸이 없어진다'); await until(async () => (await use.count() ? (await use.innerText()).replace(/\s*E$/, '') : ''), '드럼 치기'); await page.waitForTimeout(700); if (t.phone) await use.tap(); else await page.keyboard.press('KeyE'); await stands(200, 131);
    /* 다른 악기로 옮긴다. 칸을 밀면 이어서 울린다 */
    await page.waitForTimeout(900); await press(await spot(256, 138, { x: 200, y: 131 })); await stands(256, 148); await until(names, 'E F F# G G# A A# B C C# D D# E', '으뜸음부터 샵까지 한 옥타브다'); assert.equal(await page.locator('.pl-pads .sharp').count(), 5); const black = async n => { const b = await t.box(pads.nth(n)); return [b.x + b.width / 2, b.y + 14]; };
    for (const [n, message] of [[2, '검은 건반'], [4, '그 옆의 검은 건반'], [3, '그 사이의 흰 건반']]) { await press(n === 3 ? await pad(n).then(([x, y]) => [x, y + 24]) : await black(n)); await t.until(() => hit('m_ga').startsWith(`guitar,${n},`), `${message} ${hit('m_ga')}`); }
    if (!t.phone) for (const [keys, n] of [['Digit3', 3], ['Shift+Digit3', 4], ['Shift+Digit1', 1], ['Digit8', 12]]) { await page.keyboard.press(keys); await t.until(() => hit('m_ga').startsWith(`guitar,${n},`), `${keys} ${hit('m_ga')}`); }
    /* 치면 몸이 움직이고, 곧 도로 기다리는 모습이 된다 */
    await page.waitForTimeout(900); await press(await pad(0)); await page.waitForTimeout(500); const [bx, by, dot] = await spot(256, 148, { x: 256, y: 148 }), cv = await t.box(page.locator('#plCanvas')), moved = await page.evaluate(async ([x, y, w, h]) => { const g = document.querySelector('#plCanvas').getContext('2d'), look = () => g.getImageData(x, y, w, h).data.join(), raf = () => new Promise(requestAnimationFrame), rest = look(); document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', bubbles: true })); await raf(); await raf(); const hit = look(); await new Promise(r => setTimeout(r, 500)); return [hit !== rest, look() === rest]; }, [bx - cv.x - 12 * dot, by - cv.y - 20 * dot, 24 * dot, 20 * dot].map(Math.round)); assert.deepEqual(moved, [true, true], '친 순간에만 모습이 바뀐다'); const foot = async n => { const b = await t.box(pads.nth(n)); return [b.x + b.width / 2, b.y + b.height - 12]; }, from = await foot(0), to = await foot(12); if (t.phone && !safari) await t.flick(from, to); else await t.drag(from, to); await t.until(() => /^guitar,12,/.test(hit('m_ga')), `끝까지 밀었다 ${hit('m_ga')}`); await stands(256, 148);
    /* 다른 사람이 친 음이 들리고, 그동안 그 사람의 파트는 쉰다 */
    await until(low, true, '나래의 베이스가 저절로 나온다'); await t.remote({ 'play/hit/m_na': 'bass,11,4' }); await until(async () => (await tones()).includes('triangle 78'), true, '나래가 친 음이 들린다'); await clear(); await page.waitForTimeout(1000); assert.equal(await low(), false, '손으로 치는 동안 저절로 나오지 않는다'); await until(low, true, '2초가 지나면 다시 들어온다');
    /* 같은 자리에 온 사람은 이 화면에서도 옆자리로 간다. 남의 자리를 대신 저장하지는 않는다 */
    await t.remote({ 'play/at/m_da': `256,148,l,play,0,c${now + 1}` }); await page.waitForTimeout(1800); const [a, b] = [await t.box(tag('가람')), await t.box(tag('다온결'))]; assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 24, '한 자리에 겹쳐 서지 않는다'); assert.equal(at('m_da'), `256,148,l,play,0,c${now + 1}`); await stands(256, 148);
    /* 악기로 걸어가는 사이에 남이 먼저 앉으면 그 파트의 다음 자리로 간다. 내가 비킨 자리에는 밀렸던 사람이 돌아온다 */
    const quit = async () => { await page.locator('.pl-bar [data-pl="play"]').click(); await until(() => page.locator('.pl-pads').isVisible(), false); await page.waitForTimeout(700); };
    await quit(); await press(await spot(200, 122, { x: 256, y: 148 })); await t.until(() => at('m_ga').startsWith('200,131,'), '드럼으로 걸어간다'); await t.remote({ 'play/at/m_ra': `200,131,r,play,0,c${now}` }); await stands(306, 158); await until(names, '킥 스네어 하이햇 크래시'); assert.equal(at('m_ra'), `200,131,r,play,0,c${now}`); await page.waitForTimeout(900);
    const middle = async () => { const b = await t.box(tag('다온결')), [x] = await spot(256, 148, { x: 306, y: 158 }); return Math.abs(b.x + b.width / 2 - x) < 5; }; await until(middle, true, '비켜 있던 사람이 저장된 자리로 돌아온다');
    /* 남이 연주하는 악기를 누르면 같은 파트의 다음 자리에서 같이 연주한다 */
    await quit(); const axe = await spot(256, 138, { x: 306, y: 158 }); if (!t.phone) { await page.mouse.move(...axe.slice(0, 2)); await until(async () => (await use.innerText()).replace(/\s*E$/, ''), '기타 들기'); } await press(axe); await stands(286, 180); assert.equal(at('m_da'), `256,148,l,play,0,c${now + 1}`);
    /* 다른 탭에 갔다 와도 전에 쳐 둔 음은 울리지도, 그 사람의 파트를 막지도 않는다 */
    const came = await page.evaluate(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-act="hometab"][data-tab="mine"]').click(); await wait(200); document.querySelector('[data-act="hometab"][data-tab="play"]').click(); while (!document.querySelector('.pl-pads:not([hidden])')) await wait(20); await wait(300); window.tones.length = 0; const at = performance.now(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })); while (performance.now() - at < 3000 && !window.low()) await wait(20); return performance.now() - at; }); assert.ok(came < 1200, `나래의 베이스가 바로 나온다 ${came}`);
    /* 치고 있는 사람은 가만히 있는 것이 아니다. 자리의 때를 새로 적어서 20분이 지나도 쫓겨나지 않는다 */
    await page.clock.setFixedTime(new Date(`${TODAY}T15:06:00+09:00`)); await press(await pad(3)); await stands(286, 180, now + 6);
    /* 브라우저가 아직 소리를 막고 있으면 남이 친 음을 쌓아 두지 않는다. 이 창에는 숫자를 읽을 때까지 손대지 않는다: 살피기만 해도 사람이 누른 것으로 친다 */
    if (!t.phone && !safari) { const other = await t.newPage(); await other.addInitScript(() => { localStorage.setItem('play_sound', 'on'); window.piled = 0; for (const K of [OscillatorNode, AudioBufferSourceNode]) { const was = K.prototype.start; K.prototype.start = function (...a) { if (this.context.state !== 'running') window.piled++; return was.apply(this, a); }; } const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(...a) { super(...a); setTimeout(() => { window.state = this.state; }, 300); } }; setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), 1200); }); await other.goto(keyed(`${t.url}#play`, t.key)); await other.waitForTimeout(1600); for (let i = 5; i < 11; i++) { await t.remote({ 'play/hit/m_na': `bass,11,${i}` }); await other.waitForTimeout(70); } assert.deepEqual(await other.evaluate(() => [window.state, window.piled]), ['suspended', 0], '막혀 있는 동안 쌓인 소리가 없다'); await other.keyboard.press('Shift'); await other.waitForTimeout(300); assert.ok(!(await other.evaluate(() => window.tones)).includes('triangle 110'), '풀려도 지난 음은 나지 않는다'); await other.close(); }
    /* 일부러 끈 소리는 악기를 쳐도 켜지지 않는다. 문으로 나간다 */
    await sound.click(); const quiet = hit('m_ga'); await press(await pad(2)); await t.until(() => hit('m_ga') !== quiet, '소리를 꺼도 친 것은 알린다'); assert.equal(await sound.innerText(), '소리 켜기'); if (!t.phone) { await page.mouse.move(...(await spot(34, 80, { x: 286, y: 180 })).slice(0, 2)); assert.match(await use.innerText(), /^무대로 나가기/); await use.click(); await t.until(() => /,s\d+$/.test(at('m_ga')), '문을 누르면 무대로 나간다'); await page.locator('.pl-where [data-pl="stage"].on').waitFor(); }
  } },

  '악기 소리 고르기': { widths: [1440, 390, 320], path: '#play', async run(t) {
    const { page } = t, now = Math.floor(new Date(`${TODAY}T15:00:00+09:00`).getTime() / 60e3), tone = mid => t.data.play.tone?.[mid] ?? null, row = page.locator('.pl-tone'), kind = name => row.locator('button', { hasText: new RegExp(`^${name}$`) }), on = async (l = row) => (await l.locator('[aria-pressed="true"]').allInnerTexts()).join(), press = l => (t.phone ? l.tap() : l.click());
    /* 울린 음을 '모양 높이'로 적는다. 킥은 기본이 sine 170, 808이 sine 210, 메탈이 triangle 1100이고, 스네어는 기본이 triangle 210, 808이 sine 500이다 */
    const spy = () => { const set = AudioParam.prototype.setValueAtTime, start = OscillatorNode.prototype.start; window.tones = []; AudioParam.prototype.setValueAtTime = function (v, when) { this.first ??= Math.round(v); return set.call(this, v, when); }; OscillatorNode.prototype.start = function (...a) { window.tones.push(`${this.type} ${this.frequency.first}`); return start.apply(this, a); }; };
    const heard = p => p.evaluate(() => window.tones), clear = p => p.evaluate(() => { window.tones.length = 0; }), hears = async (p, want, never, message) => { await clear(p); let l = []; for (let i = 0; i < 150 && !l.includes(want); i++) { await p.waitForTimeout(30); l = await heard(p); } assert.ok(l.includes(want), `${message}: ${want}`); for (const x of never) assert.ok(!l.includes(x), `${message}: ${x}도 난다`); };
    const enter = async p => { await p.locator('#plSay, .pl-tag.me').first().waitFor(); await p.locator('.pl-where [data-pl="club"]').click(); }, member = async (p, who, name) => { await p.addInitScript(spy); await p.addInitScript(([who, name]) => localStorage.setItem('who', JSON.stringify({ key: '#' + who, name })), [who, name]); };
    await member(page, 'm_ga', '가람'); await page.reload(); await enter(page); assert.equal(await row.count(), 0, '칠 것이 없으면 고르는 줄도 없다');
    await t.remote({ 'play/at/m_ga': `200,131,r,play,0,c${now}` }); await row.waitFor(); assert.deepEqual(await row.locator('button').allInnerTexts(), ['오락실', '생드럼', '808', '메탈', '깡통']); assert.equal(await on(), '오락실'); assert.equal(await row.locator('.seg').getAttribute('aria-label'), '드럼 소리');
    const layout = async name => { await page.waitForTimeout(500); await t.fits(name); const [pads, box, l] = [await t.box(page.locator('.pl-pads')), await t.box(row), await row.locator('button').evaluateAll(l => l.map(b => { const r = b.getBoundingClientRect(); return { cut: b.scrollWidth > b.clientWidth, w: r.width, h: r.height, right: r.right, top: Math.round(r.top) }; }))]; assert.ok(box.y >= pads.y + pads.height, `${name}: 칸을 가린다`); assert.ok(l.every(b => !b.cut && b.w >= 30 && b.h >= 32 && b.right <= t.width && b.top === l[0].top), `${name}: 단추가 눌리거나 잘린다 ${JSON.stringify(l)}`); if (t.phone) assert.ok(box.y + box.height <= 844, `${name}: 내리지 않아도 보인다`); }; await layout('드럼 소리'); await t.shot('play-tone');
    /* 누르면 그 소리를 바로 들려주고, 저장하고, 다음에 치는 것부터 그 소리로 난다. 숫자 자판은 그대로 칸을 친다 */
    await clear(page); await press(kind('808')); await t.until(() => tone('m_ga') === 'drum=808;', '고른 것을 저장한다'); await t.until(async () => (await on()) === '808', '고른 것이 보인다'); await page.waitForTimeout(200); let l = await heard(page); assert.ok(l.includes('sine 210') && l.includes('sine 500'), `잠깐 들려준다 ${l}`); assert.ok(!l.includes('sine 170') && !l.includes('triangle 210'), '들려주는 동안 하던 것은 쉰다');
    await clear(page); if (t.phone) await page.locator('.pl-pads button').first().tap(); else await page.keyboard.press('Digit1'); await t.until(() => t.data.play.hit?.m_ga?.startsWith('drum,0,'), '칸은 그대로 친다'); assert.ok((await heard(page)).includes('sine 210')); assert.equal(await page.locator('.pl-pads').isVisible(), true); await page.waitForTimeout(2100); await hears(page, 'sine 210', ['sine 170', 'triangle 210'], '저절로 나오는 것도');
    /* 다른 부원과 링크 없이 온 게스트에게도 같은 소리로 들린다. 게스트에게는 고르는 줄이 없다 */
    const other = await t.other(), guest = await t.other(); await member(other, 'm_na', '나래'); await other.goto(keyed(`${t.url}#play`, t.key)); await guest.addInitScript(spy); await guest.goto(t.url); for (const p of [other, guest]) { await enter(p); await p.locator('#plSound', { hasText: '소리 켜기' }).click(); }
    await t.until(() => t.outer.open?.play?.tone?.m_ga === 'drum=808;', '밖에 적는 사본'); assert.deepEqual(Object.keys(t.outer.open.play.tone), ['m_ga']); for (const [p, who] of [[other, '부원'], [guest, '게스트']]) await hears(p, 'sine 210', ['sine 170', 'triangle 210'], who); assert.equal(await guest.locator('.pl-tone').count(), 0);
    await clear(other); if (t.phone) await page.locator('.pl-pads button').nth(1).tap(); else await page.keyboard.press('Digit2'); await t.until(async () => (await heard(other)).includes('sine 500'), '친 것도 그 소리로 들린다'); assert.ok(!(await heard(other)).includes('triangle 210'));
    /* 다시 열어도 남아 있다. 단추에 자판이 있어도 숫자는 칸을 치고, Enter는 그 소리만 고른다 */
    await page.reload(); await enter(page); await row.waitFor(); assert.equal(await on(), '808'); if (!t.phone) { await kind('깡통').focus(); await page.keyboard.press('Enter'); await t.until(() => tone('m_ga') === 'drum=can;', 'Enter로 고른다'); assert.equal(await page.evaluate(() => document.activeElement.dataset.tone), 'can', '자판 자리가 남는다'); const was = t.data.play.hit.m_ga; await page.keyboard.press('Digit3'); await t.until(() => t.data.play.hit.m_ga !== was && t.data.play.hit.m_ga.startsWith('drum,2,'), '숫자는 칸을 친다'); await page.keyboard.press('Space'); await page.waitForTimeout(200); assert.equal(t.data.play.at.m_ga.split(',')[4], '0', 'Space로 뛰지 않는다'); assert.equal(await page.locator('#plSay').evaluate(e => e === document.activeElement), false); }
    /* 기본으로 돌아가면 적어 둔 것도 없어진다. 같은 파트가 둘이면 따로 고른 사람의 소리로 난다 */
    await page.waitForTimeout(450);   // 줄이 막 나왔을 때 누른 것은 세지 않는다
    await press(kind('오락실')); await t.until(() => tone('m_ga') === null, '기본은 적지 않는다'); await t.until(() => !t.outer.open.play.tone, '밖에서도 지운다'); await hears(other, 'sine 170', ['sine 210'], '기본으로 돌아온다'); await t.remote({ 'play/tone/m_ra': 'drum=metal;', 'play/at/m_ra': `306,158,l,play,0,c${now}` }); await hears(other, 'triangle 1100', [], '들어와서 앉으면'); await other.waitForTimeout(300); await hears(other, 'triangle 1100', ['sine 170'], '둘 가운데 고른 사람'); await t.remote({ 'play/at/m_ra': null, 'play/tone/m_ra': '<b>모르는 것' }); await other.close(); await guest.close();
    /* 악기를 바꾸면 그 악기의 소리가 나온다. 이름이 가장 긴 건반도 한 줄에 들어간다 */
    for (const [part, look, seat, first] of [['keys', 'k', Core.SEATS.keys[0], '오락실'], ['mic', 'v', Core.SEATS.mic[0], '아']]) { await t.remote({ 'members/m_ga/part': look, 'play/looks/m_ga': null, 'play/at/m_ga': `${seat.join()},play,0,c${now}` }); await page.locator(`.pl-tone[data-part="${part}"]`).waitFor(); assert.equal(await on(), first); await layout(part); } await t.shot('play-tone-mic');
    /* 꾸미기에서도 고른다. 저장해야 남고, 소리만 고쳤으면 모습은 적지 않는다 */
    const seg = page.locator('.mk-tone'), saved = async text => { await page.locator('[data-mk="savelook"]').click(); await t.until(() => tone('m_ga') === text, `저장한다 ${tone('m_ga')}`); await page.locator('#plBox').waitFor({ state: 'detached' }); }, dress = async () => { await page.locator('[data-act="playedit"]').click(); await page.locator('[data-mk="tab"][data-v="inst"]').click(); await seg.waitFor(); };
    await dress(); assert.equal(await seg.locator('.seg').getAttribute('aria-label'), '목소리'); await clear(page); await seg.locator('button', { hasText: '로봇' }).click(); await t.until(async () => (await heard(page)).includes('square 32'), '여기서도 잠깐 들려준다'); assert.equal(await on(seg), '로봇'); assert.equal(tone('m_ga'), null, '저장하기 전에는 적지 않는다'); await t.fits('꾸미기의 소리'); await t.show(seg); await t.shot('play-tone-look'); await saved('mic=robot;'); assert.equal(t.data.play.looks.m_ga, undefined, '모습은 그대로다'); await t.until(async () => (await on()) === '로봇', '무대에서도 바뀌어 있다');
    await dress(); await page.locator('[data-mk="inst"][data-v="bass-j"]').click(); assert.equal(await on(seg), '둥근 소리'); await seg.locator('button', { hasText: '슬랩' }).click(); await page.locator('[data-mk="random"]').click(); assert.equal(await on(seg), '슬랩', '옷을 갈아입어도 고른 소리는 남는다'); await page.locator('[data-mk="undo"]').click(); await page.locator('[data-mk="undo"]').click(); assert.equal(await on(seg), '둥근 소리', '하나씩 되돌린다'); await page.locator('[data-mk="redo"]').click(); await saved('bass=slap;mic=robot;'); assert.ok(t.data.play.looks.m_ga); await t.undo(); await t.until(() => tone('m_ga') === 'mic=robot;' && !t.data.play.looks.m_ga, '모습과 소리를 함께 되돌린다');
    /* 리듬 게임에서도 내 파트는 내 소리로 난다. 남은 음은 저절로 나온다 */
    await t.remote({ 'play/tone/m_ga': 'drum=808;mic=oo;' }); await t.until(async () => (await on()) === '우', '바뀐 소리가 들어왔다'); await page.locator('[data-act="playgame"]').click(); await page.locator('.gm-go').waitFor(); await page.locator('[data-gm="part"][data-v="drum"]').click(); await page.locator('[data-gm="start"]').click(); await page.locator('#gmCanvas').waitFor(); await hears(page, 'sine 210', ['sine 170', 'triangle 210'], '리듬 게임'); await page.keyboard.press('Escape'); await page.locator('.gm-go').waitFor();
  } },

  '들어 본 소리와 두 번 누르기': { widths: [1440, 1000, 390, 360, 320], path: '#play', async run(t) {
    const { page } = t, now = Math.floor(new Date(`${TODAY}T15:00:00+09:00`).getTime() / 60e3), tone = () => t.data.play.tone?.m_ga ?? null, row = page.locator('.pl-tone'), seg = page.locator('.mk-tone'), kind = (l, name) => l.locator('button', { hasText: new RegExp(`^${name}$`) }), on = async l => (await l.locator('[aria-pressed="true"]').allInnerTexts()).join(), press = l => (t.phone ? l.tap() : l.click()), act = () => t.data.play.at.m_ga.split(',')[3];
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await t.remote({ 'members/m_ga/part': 'd', 'play/looks/m_ga': null, 'play/tone/m_ga': 'drum=808;', 'play/at/m_ga': `200,131,r,idle,0,c${now}` }); await page.reload(); await page.locator('#plSay').waitFor(); await page.locator('.pl-where [data-pl="club"]').click();
    /* 연주를 누르고 같은 자리를 또 누르면 멈춘다. 그 사이에 나온 줄이 단추를 밀어내거나 소리를 바꾸지 않는다. 낮은 화면에서도 같다 */
    const play = page.locator('.pl-bar [data-pl="play"]');
    for (const height of t.phone ? [568, 664, 844] : [700, 950]) {
      await page.setViewportSize({ width: t.width, height }); await page.waitForTimeout(300); await t.show(play); const was = await t.box(play), at = [was.x + was.width / 2, was.y + was.height / 2], tap = () => (t.phone ? page.touchscreen.tap(...at) : page.mouse.click(...at));
      await tap(); await row.waitFor(); const to = await t.box(play); assert.ok(Math.abs(to.x - was.x) < 1 && Math.abs(to.y - was.y) < was.height / 2 - 2, `${height}: 연주 단추가 밀린다 ${was.y} ${to.y}`); await t.fits(`${height} 소리 줄`); await tap(); await row.waitFor({ state: 'detached' }); await t.until(() => act() === 'idle', `${height}: 또 누르면 멈춘다`); assert.equal(tone(), 'drum=808;', `${height}: 고른 소리는 그대로다`); const back = await t.box(play); assert.ok(Math.abs(back.y - was.y) < 4, `${height}: 멈추면 제자리다`);
    }
    /* 줄이 나오자마자 닿은 손가락은 세지 않는다. 조금 뒤에 누르면 고른다 */
    await page.evaluate(() => new Promise(done => { new MutationObserver((_, o) => { const b = document.querySelector('.pl-tone [data-tone="live"]'); if (b) { o.disconnect(); b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); done(); } }).observe(document.querySelector('#plBar'), { childList: true }); document.querySelector('.pl-bar [data-pl="play"]').click(); })); assert.equal(await on(row), '808'); await page.waitForTimeout(500); assert.equal(tone(), 'drum=808;'); await press(kind(row, '생드럼')); await t.until(() => tone() === 'drum=live;', '조금 뒤에는 고른다');
    /* 꾸미기에서 들어만 보고 닫은 소리는 남지 않는다. 그 뒤에 동방에서 고른 것을 모자만 고친 저장이 덮지 않는다 */
    const tab = v => page.locator(`[data-mk="tab"][data-v="${v}"]`).click(), dress = async () => { await page.locator('[data-act="playedit"]').click(); await tab('inst'); await seg.waitFor(); }, shut = async () => { await page.locator('.modal-x').first().click(); await page.locator('#plBox').waitFor({ state: 'detached' }); }, undo = page.locator('#mkFoot [data-mk="undo"]'), save = async () => { await page.locator('[data-mk="savelook"]').click(); await page.locator('#plBox').waitFor({ state: 'detached' }); }, hat = n => page.locator('.mk-grid [data-mk="part"][data-k="hat"]').nth(n);
    await t.until(async () => (await on(row)) === '생드럼', '고른 것이 보인다'); await dress(); for (const name of ['808', '메탈']) await kind(seg, name).click(); assert.equal(await on(seg), '메탈'); await shut(); assert.equal(tone(), 'drum=live;'); await t.until(async () => (await on(row)) === '생드럼', '무대의 소리도 그대로다');
    await press(kind(row, '깡통')); await t.until(() => tone() === 'drum=can;', '동방에서 고른다'); await dress(); await t.until(async () => (await on(seg)) === '깡통', '다시 열면 지금 소리다'); assert.equal(await undo.isEnabled(), false, '들어만 본 것은 고친 것이 아니다'); await tab('hat'); await hat(2).click(); await save(); await t.until(() => t.data.play.looks.m_ga, '모자를 저장한다'); assert.equal(tone(), 'drum=can;', '모자만 고쳤으면 소리는 그대로다');
    /* 고치던 모습은 닫아도 이어진다. 소리만 고른 걸음은 되돌릴 것에 남지 않는다 */
    const look = t.data.play.looks.m_ga; await t.until(async () => { await dress(); await tab('hat'); const got = await hat(2).getAttribute('aria-pressed') === 'true'; if (!got) await shut(); return got; }, '저장한 모자가 들어왔다'); await tab('inst'); await kind(seg, '메탈').click(); await tab('hat'); await hat(3).click(); await shut(); await dress(); assert.equal(await on(seg), '깡통'); await tab('hat'); assert.equal(await hat(3).getAttribute('aria-pressed'), 'true', '고르던 모자가 남아 있다'); await undo.click(); assert.equal(await undo.isEnabled(), false); assert.equal(await hat(2).getAttribute('aria-pressed'), 'true'); await page.locator('#mkFoot [data-mk="redo"]').click(); await save(); await t.until(() => t.data.play.looks.m_ga !== look, '이어서 저장한다'); assert.equal(tone(), 'drum=can;');
  } },

  '놀이터에서 만들기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, made = name => Object.entries(t.data.play.art || {}).find(([, v]) => v.name === name), shelf = async () => { await page.locator('[data-act="playshelf"]').click(); await page.locator('.mk-new').waitFor(); }, card = name => page.locator('.mk-shelf li', { hasText: name }).first();
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor();
    const line = async (x0, y0, x1, y1) => { const b = await t.box(page.locator('#mkBoard')), n = await page.evaluate(() => { const c = document.querySelector('#mkBoard'); return c.width / c.height > 1 ? [36, 32] : [24, 24]; }), p = (x, y) => [b.x + (x + 0.5) * b.width / n[0], b.y + (y + 0.5) * b.height / n[1]]; if (t.phone && !safari) await t.flick(p(x0, y0), p(x1, y1)); else await t.drag(p(x0, y0), p(x1, y1)); };
    await shelf(); await t.fits('만들기'); await t.shot('play-shelf'); await card('강아지').locator('[data-mk="put"]').click(); await t.until(() => t.data.play.put.a_dog001, '만들어 둔 소품을 놓는다'); await card('강아지').locator('[data-mk="away"]').click(); await t.until(() => !t.data.play.put.a_dog001, '치운다');
    await page.locator('.mk-new [data-kind="prop"]').click(); await line(4, 20, 4, 8); await line(4, 8, 18, 8); assert.equal(await page.locator('#mkUndo [data-mk="undo"]').isEnabled(), true); await t.fits('그리기');
    await page.keyboard.press('Escape'); await page.locator('.mk-new').waitFor(); await page.keyboard.press('Escape'); await page.locator('#plBox').waitFor({ state: 'detached' });   // 닫아도 그리던 것은 남는다
    await shelf(); await page.locator('.mk-new [data-kind="prop"]').click(); assert.equal(await page.locator('#mkUndo [data-mk="undo"]').isEnabled(), true, '그리던 것이 남아 있다'); await page.locator('#mkName').fill('노란 집'); await page.locator('[data-mk="savedraw"]').click(); await t.until(() => made('노란 집') && t.data.play.put[made('노란 집')[0]], '그린 소품이 무대에 놓인다');
    const [id, art] = made('노란 집'); assert.equal(art.by, 'm_ga'); assert.ok(art.px.length < 200, art.px); await page.locator('#plBox').waitFor({ state: 'detached' }); await t.undo(); await t.until(() => !t.data.play.art[id] && !t.data.play.put[id], '되돌리면 사라진다'); await t.remote({ [`play/art/${id}`]: art, [`play/put/${id}`]: '200,200,r' });
    await shelf(); await card('노란 집').locator('[data-view="draw"]').click(); await line(6, 12, 14, 12); await page.locator('#mkName').fill('파란 집'); await page.locator('[data-mk="savedraw"]').click(); await t.until(() => t.data.play.art[id]?.name === '파란 집' && t.data.play.art[id].px !== art.px, '고치면 같은 것이 바뀐다'); assert.equal(t.data.play.put[id], '200,200,r', '놓은 자리는 그대로다');
    await shelf(); await card('파란 집').locator('[data-mk="drop"]').click(); await t.until(() => !t.data.play.art[id] && !t.data.play.put[id], '지우면 무대에서도 사라진다'); await page.keyboard.press('Escape'); await page.locator('#plBox').waitFor({ state: 'detached' }); await t.undo(); await t.until(() => t.data.play.art[id] && t.data.play.put[id], '지운 것도 되돌린다');
    /* 남이 만든 것은 그대로 두고 내 것을 따로 만든다 */
    await shelf(); await card('소파').locator('[data-view="draw"]').click(); await line(3, 3, 9, 3); await page.locator('#mkName').fill('내 소파'); await page.locator('[data-mk="savedraw"]').click(); await t.until(() => made('내 소파'), '내 것이 생긴다'); assert.equal(t.data.play.art.a_sofa01.name, '소파');
    await shelf(); await page.locator('.mk-new [data-kind="inst"]').click(); await line(10, 24, 18, 24); await line(18, 23, 30, 17); await t.shot('play-inst'); await page.locator('#mkName').fill('번개 기타'); await page.locator('[data-mk="savedraw"]').click(); await t.until(() => made('번개 기타') && t.data.play.looks.m_ga.includes(made('번개 기타')[0]), '그린 악기를 바로 든다'); assert.equal(made('번개 기타')[1].hold, 'strum');
    /* 곡: 바탕을 고르고 칸 하나를 바꿔 저장하면 그 곡이 나온다 */
    await shelf(); await page.locator('.mk-new [data-view="song"]').click(); await page.locator('[data-song="from"]').selectOption('punk'); const grid = await t.box(page.locator('#mkGrid')); if (t.phone) await page.touchscreen.tap(grid.x + grid.width - 14, grid.y + 14); else await page.mouse.click(grid.x + grid.width - 14, grid.y + 14); await t.fits('곡'); await t.shot('play-song'); await page.locator('#mkName').fill('합주실 비'); await page.locator('[data-mk="savesong"]').click();
    await t.until(() => made('합주실 비') && t.data.play.show.song === made('합주실 비')[0], '만든 곡이 나온다'); await page.locator('#plBox').waitFor({ state: 'detached' }); assert.equal(await page.locator('#plSong').evaluate(x => x.selectedOptions[0].textContent), '합주실 비');
    await shelf(); await card('합주실 비').locator('[data-mk="drop"]').click(); await t.until(() => !made('합주실 비') && !t.data.play.show?.song, '지운 곡은 멈춘다'); await page.keyboard.press('Escape');
    /* 꾸미기: 고친 것을 창 안에서 되돌리고, 템플릿으로 나눈다 */
    const look = t.data.play.looks.m_ga; await page.locator('[data-act="playedit"]').click(); await page.locator('[data-mk="tab"][data-v="hair"]').click(); await page.locator('[data-mk="part"][data-k="hair"]:not(.on)').first().click(); await page.locator('#mkFoot [data-mk="undo"]').click(); assert.equal(await page.locator('#mkFoot [data-mk="undo"]').isEnabled(), false); await page.locator('[data-mk="part"][data-k="hair"]:not(.on)').first().click();
    await page.locator('[data-mk="tab"][data-v="base"]').click(); await page.locator('[data-mk="share"]').click(); await t.until(() => made('가람 스타일')?.[1].kind === 'look', '템플릿으로 나눈다'); await page.locator('[data-mk="savelook"]').click(); await t.until(() => t.data.play.looks.m_ga !== look, '모습이 저장된다');
    await page.locator('#plBox').waitFor({ state: 'detached' }); await page.locator('[data-act="playedit"]').click(); await page.locator('[data-mk="leave"]').click(); await t.until(() => !t.data.play.looks.m_ga, '처음 모습으로 돌아간다'); await page.locator('#plBox').waitFor({ state: 'detached' }); await page.locator('.pl-tag.me').waitFor(); await t.undo(); await t.until(() => t.data.play.looks.m_ga, '되돌리면 꾸민 모습이다');
  } },

  '리듬 게임': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t; await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor(); await page.locator('[data-act="playgame"]').click(); await page.locator('.gm-go').waitFor(); await t.fits('게임'); await t.shot('play-game');
    assert.match((await page.locator('.gm-best').innerText()).replace(/\s+/g, ' '), /1 라온 드럼 · 5 손목 시큰 440점 2 나래 기타 · 2 보통 142점/); const bars = await t.box(page.locator('#gmLv')), at = n => [bars.x + bars.width * (n - 0.5) / 10, bars.y + bars.height - 6], level = () => page.locator('#gmLvN').innerText();
    if (t.phone) await page.touchscreen.tap(...at(10)); else await t.drag(at(3), at(10)); assert.equal(await level(), '10 록의 신', '막대를 끌거나 눌러서 고른다'); await t.shot('play-game-10'); if (t.phone) await page.touchscreen.tap(...at(1)); else { await page.locator('#gmLv').focus(); await page.keyboard.press('Home'); } assert.equal(await level(), '1 쉬움'); await page.locator('[data-gm="part"][data-v="bass"]').click();
    /* 키 바꾸기: 칸을 누르고 새 키를 누른다. 기다리는 동안에는 Esc도 Space도 창이나 단추로 가지 않는다 */
    const caps = page.locator('#gmKeys button'), names = () => caps.allInnerTexts(), note = page.locator('#gmKeyN'), first = page.locator('#gmKeyR'), kept = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.endsWith('play_keys')).map(([, v]) => v)[0]);
    if (t.phone) assert.equal(await caps.count(), 0, '폰에서는 칸을 직접 누른다'); else {
      assert.deepEqual(await names(), ['D', 'F', 'J', 'K']); assert.equal(await first.isVisible(), false, '바꾼 것이 없으면 되돌릴 것도 없다'); assert.match(await note.innerText(), /방향키로도/);
      await caps.nth(0).click(); assert.equal(await caps.nth(0).innerText(), '?'); assert.match(await note.innerText(), /새 키를 누르세요/); await t.fits('키 바꾸기'); await t.shot('play-game-key'); await page.keyboard.press('Escape'); assert.deepEqual(await names(), ['D', 'F', 'J', 'K'], 'Esc는 그대로 둔다'); assert.equal(await page.locator('#plBox').count(), 1, '창은 닫히지 않는다');
      await caps.nth(0).click(); await page.keyboard.press('Enter'); assert.match(await note.innerText(), /쓸 수 없습니다/); await page.keyboard.press('Shift'); assert.equal(await caps.nth(0).innerText(), '?', '쓸 수 없는 키면 계속 기다린다'); await page.keyboard.press('KeyA'); assert.deepEqual(await names(), ['A', 'F', 'J', 'K']); assert.equal(await kept(), 'KeyA,KeyF,KeyJ,KeyK');
      await caps.nth(1).click(); await page.keyboard.press('KeyK'); assert.deepEqual(await names(), ['A', 'K', 'J', 'F'], '다른 칸의 키를 누르면 서로 바꾼다'); assert.match(await note.innerText(), /서로 바꿨습니다/); await first.click(); assert.deepEqual(await names(), ['D', 'F', 'J', 'K']); assert.equal(await first.isVisible(), false);
      /* 바깥을 누르거나, 같은 칸을 다시 누르거나, Tab으로 가면 그만둔다. 그 뒤에 누른 키는 듣지 않는다 */
      for (const leave of [() => page.locator('.gm-r h3').click(), () => page.locator('#plBoxT').click(), () => caps.nth(2).click(), () => page.keyboard.press('Tab')]) { await caps.nth(2).click(); assert.equal(await caps.nth(2).innerText(), '?'); await leave(); assert.equal(await caps.nth(2).innerText(), 'J'); await page.keyboard.press('KeyQ'); assert.deepEqual(await names(), ['D', 'F', 'J', 'K']); }
      /* 꾹 눌러도 한 번만 듣는다. Esc를 누르고 있어도 창이 닫히지 않고, 처음대로에서 Enter를 누르고 있어도 다음 단추로 넘어가지 않는다 */
      await caps.nth(0).click(); for (let i = 0; i < 4; i++) await page.keyboard.down('Escape'); await page.keyboard.up('Escape'); assert.equal(await page.locator('#plBox').count(), 1); await caps.nth(2).click(); await page.keyboard.press('ArrowUp'); assert.deepEqual(await names(), ['D', 'F', '↑', 'K']); assert.doesNotMatch(await note.innerText(), /방향키로도/, '방향키를 하나라도 골랐으면 나머지는 듣지 않는다');
      await first.focus(); for (let i = 0; i < 4; i++) await page.keyboard.down('Enter'); await page.keyboard.up('Enter'); assert.deepEqual(await names(), ['D', 'F', 'J', 'K']); assert.equal(await page.locator('#gmKeys .on').count(), 0);
      for (const [i, code] of ['KeyA', 'KeyS', 'Semicolon', 'Space'].entries()) { await caps.nth(i).focus(); await page.keyboard.press('Enter'); assert.equal(await caps.nth(i).innerText(), '?', '자판으로도 고른다'); await page.keyboard.press(code); } assert.deepEqual(await names(), ['A', 'S', ';', 'Space']); await page.waitForTimeout(80); assert.equal(await page.locator('#gmKeys .on').count(), 0, 'Space를 골라도 단추가 다시 눌리지 않는다'); await t.shot('play-game-keys');
      await page.reload(); await page.locator('#plSay').waitFor(); await page.locator('[data-act="playgame"]').click(); await page.locator('.gm-go').waitFor(); assert.deepEqual(await names(), ['A', 'S', ';', 'Space'], '다시 열어도 그대로다'); assert.equal(await level(), '1 쉬움'); await page.locator('[data-gm="part"][data-v="bass"]').click();
    }
    await page.locator('[data-gm="start"]').click(); await page.locator('#gmCanvas').waitFor();
    if (t.phone) { await page.waitForTimeout(700); await page.touchscreen.tap(200, 700); await page.keyboard.press('Escape'); await page.locator('.gm-go').waitFor(); await page.keyboard.press('Escape'); await page.locator('#plBox').waitFor({ state: 'detached' }); assert.equal(t.data.play.best.rock.m_ga, undefined, '치다가 나가면 남지 않는다'); return; }
    await page.evaluate(() => {   // 음이 줄에 닿는 순간의 색을 보고 그 칸을 누른다
      const ink = [[255, 68, 112], [255, 201, 51], [53, 184, 255], [87, 224, 138]], was = [0, 0, 0, 0], loop = () => {
        const c = document.querySelector('#gmCanvas'); if (!c) return; const x = c.getContext('2d'), d = devicePixelRatio, lw = Math.min(c.width / 4, 116 * d), left = Math.round((c.width - lw * 4) / 2), line = c.height - Math.round(62 * d);
        for (let l = 0; l < 4; l++) { const q = x.getImageData(Math.round(left + (l + 0.5) * lw), line - 6 * d, 1, 1).data, on = ink[l].every((v, i) => Math.abs(v - q[i]) < 12); if (on && !was[l]) document.dispatchEvent(new KeyboardEvent('keydown', { code: ['KeyA', 'KeyS', 'Semicolon', 'Space'][l], bubbles: true, cancelable: true })); was[l] = on; }
        requestAnimationFrame(loop); }; loop(); });
    await page.waitForTimeout(2500); await page.keyboard.down('Space'); await page.waitForTimeout(40); await t.shot('play-game-own'); await page.keyboard.up('Space'); await page.waitForTimeout(60); assert.equal(await page.locator('#gmCanvas').count(), 1, 'Space로 쳐도 다른 단추가 눌리지 않는다'); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.id), 'gmCanvas', '치는 동안 Tab을 눌러도 창 밖으로 나가지 않는다');
    await page.locator('.gm-end').waitFor({ timeout: 55000 }); await page.keyboard.press('Space'); await page.waitForTimeout(100); assert.equal(await page.locator('.gm-end').count(), 1, '치던 손으로 한 번 더 눌러도 새 판이 시작되지 않는다'); await t.until(() => /^\d+,\d+,bass,1,\d+$/.test(t.data.play.best.rock.m_ga || ''), '기록이 남는다'); const score = Number(t.data.play.best.rock.m_ga.split(',')[0]); assert.ok(score >= 60 && score <= 100, `1단계의 만점은 100점이다: ${score}`); await page.locator('[data-gm="next"]', { hasText: '보통' }).waitFor(); await page.locator('.gm-best li.me', { hasText: `${score}점` }).waitFor();
    await page.waitForTimeout(900); await caps.nth(1).click(); assert.ok(await note.evaluate(el => { const a = el.getBoundingClientRect(), b = el.closest('.modal-body,.modal').getBoundingClientRect(); return a.bottom <= Math.min(b.bottom, innerHeight) + 1; }), '점수가 떠 있어도 안내가 보인다'); await t.shot('play-game-after'); await page.keyboard.press('KeyW'); assert.deepEqual(await names(), ['A', 'W', ';', 'Space']);
  } },

  '5칸 펌프로 치기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, open = async () => { await page.locator('#plSay').waitFor(); await page.locator('[data-act="playgame"]').click(); await page.locator('.gm-go').waitFor(); }, on = k => page.locator(`[data-gm="${k}"].on`).innerText(), kept = k => page.evaluate(k => localStorage.getItem('play_' + k), k);
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await open(); assert.equal(await on('style'), '4칸', '처음에는 4칸이다'); assert.match(await page.locator('.gm-l .mut').innerText(), /^내려오는 음이 아래 줄에/); assert.match(await rankText(page), /^하드록 순위 1 라온/);
    await seg(page, 'style', 5).click(); assert.equal(await on('style'), '5칸 펌프'); assert.equal(await rankText(page), '하드록 5칸 펌프 순위 아직 기록이 없습니다. 첫 기록을 남겨 보세요.'); assert.match(await page.locator('.gm-l .mut').innerText(), /^올라오는 화살표가 위의 자리에/); await t.fits('펌프 고르기'); await t.shot('pump');
    await page.locator('#gmLv').focus(); await page.keyboard.press('Home'); await seg(page, 'part', 'bass').click(); assert.equal(await on('style'), '5칸 펌프');
    const caps = page.locator('#gmKeys button'), names = () => caps.allInnerTexts(), note = page.locator('#gmKeyN'), first = page.locator('#gmKeyR');
    if (t.phone) assert.equal(await caps.count(), 0, '폰에서는 발판을 직접 누른다'); else {
      /* 키는 발판이 놓인 모양대로 있고, 4칸의 키와 따로 바꾼다 */
      assert.deepEqual(await names(), ['Z', 'Q', 'S', 'E', 'C']); const at = await caps.evaluateAll(l => l.map(b => { const r = b.getBoundingClientRect(); return [r.x, r.y]; })); assert.ok(at[0][0] === at[1][0] && at[3][0] === at[4][0] && at[1][1] === at[3][1] && at[0][1] === at[4][1] && at[2][0] > at[0][0] && at[2][0] < at[4][0] && at[2][1] > at[1][1] && at[2][1] < at[0][1], `X 모양이다 ${JSON.stringify(at)}`);
      assert.equal(await caps.nth(3).getAttribute('aria-label'), '오른쪽 위 발판의 키 E'); assert.match(await note.innerText(), /숫자 키패드로도/); assert.equal(await first.isVisible(), false); await caps.nth(2).click(); assert.equal(await caps.nth(2).innerText(), '?'); await t.shot('pump-key'); await page.keyboard.press('Escape'); assert.deepEqual(await names(), ['Z', 'Q', 'S', 'E', 'C']); assert.equal(await page.locator('#plBox').count(), 1);
      await caps.nth(2).click(); await page.keyboard.press('Enter'); assert.match(await note.innerText(), /쓸 수 없습니다/); await page.keyboard.press('KeyC'); assert.deepEqual(await names(), ['Z', 'Q', 'C', 'E', 'S'], '다른 발판의 키를 누르면 서로 바꾼다'); assert.match(await note.innerText(), /두 발판을 서로 바꿨습니다/); await first.click(); assert.deepEqual(await names(), ['Z', 'Q', 'S', 'E', 'C']); assert.equal(await first.isVisible(), false);
      await caps.nth(1).click(); await page.keyboard.press('Numpad8'); assert.deepEqual(await names(), ['Z', 'Num 8', 'S', 'E', 'C']); await t.fits('긴 이름의 키'); assert.ok(await caps.nth(1).evaluate(b => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), c = b.getBoundingClientRect(); return t.left >= c.left + 27 && t.right <= c.right - 4; }), '긴 이름도 칸에 들어간다'); await caps.nth(1).click(); await page.keyboard.press('KeyW'); await caps.nth(4).click(); await page.keyboard.press('Space'); assert.equal(await kept('keys5'), 'KeyZ,KeyW,KeyS,KeyE,Space'); assert.equal(await kept('keys'), null); await t.shot('pump-keys');
      await caps.nth(2).click(); await page.keyboard.press('Numpad5'); assert.deepEqual(await names(), ['Z', 'W', 'Num 5', 'E', 'Space']); assert.match(await note.innerText(), /숫자 키패드로도/, '하나를 골라도 나머지 숫자 키패드는 그대로 된다');
      /* 좁은 창에서는 안내가 발판 밑으로 내려간다. 한 글자씩 꺾이거나 옆으로 넘치지 않는다 */
      for (const w of [320, 360, 440, 600]) {
        await page.setViewportSize({ width: w, height: 800 }); await t.fits(`좁은 창 ${w}`); await t.show(page.locator('#gmKeyR')); const at = await page.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), g = document.querySelector('.gm'); return { over: g.scrollWidth - g.clientWidth, row: r('.gm-keys').height, note: r('#gmKeyN').width, below: r('#gmKeyN').top >= r('#gmKeys').bottom && r('#gmKeyR').top >= r('#gmKeyN').bottom, cut: [...document.querySelectorAll('#gmKeys button')].some(b => b.scrollWidth > b.clientWidth) }; });
        assert.ok(at.over <= 0 && at.row < 240 && at.note > 200 && at.below === (w < 520) && !at.cut, `${w}px ${JSON.stringify(at)}`); await t.shot(`pump-keys-${w}`);
      }
      await page.setViewportSize({ width: 1440, height: 950 });
      await seg(page, 'style', 4).click(); assert.deepEqual(await names(), ['D', 'F', 'J', 'K'], '4칸의 키는 그대로다'); await caps.nth(0).click(); await page.keyboard.press('KeyA'); await seg(page, 'style', 5).click(); assert.deepEqual(await names(), ['Z', 'W', 'Num 5', 'E', 'Space']); assert.deepEqual([await kept('keys'), await kept('style')], ['KeyA,KeyF,KeyJ,KeyK', '5']);
    }
    await page.reload(); await open(); assert.equal(await on('style'), '5칸 펌프', '고른 방식을 기억한다'); if (!t.phone) assert.deepEqual(await names(), ['Z', 'W', 'Num 5', 'E', 'Space']); await seg(page, 'part', 'bass').click(); const start = () => page.locator('[data-gm="start"]').click();
    const canvas = page.locator('#gmCanvas'), box = () => canvas.boundingBox(), color = (x, y) => canvas.evaluate((c, [x, y]) => [...c.getContext('2d').getImageData(Math.round(x * devicePixelRatio), Math.round(y * devicePixelRatio), 1, 1).data].slice(0, 3), [x, y]), near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 14);
    /* 발판 다섯은 X 모양이고, 네 귀퉁이와 가운데의 한복판이다 */
    const spots = b => { const h = Math.min(b.height * 0.42, 310), top = b.height - h; return [[b.width * 0.12, b.height - h * 0.12], [b.width * 0.12, top + h * 0.12], [b.width * 0.5, top + h * 0.35], [b.width * 0.88, top + h * 0.12], [b.width * 0.88, b.height - h * 0.12]]; };
    if (t.phone) for (const [w, h] of [[320, 640], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h }); await t.fits(`펌프 ${w}`); await start(); await canvas.waitFor(); await page.waitForTimeout(250); const b = await box(), at = spots(b); await t.fits(`펌프 판 ${w}`); assert.ok(b.x >= 0 && b.x + b.width <= w + 1 && b.y + b.height <= h + 1, `판이 화면 안에 있다 ${JSON.stringify(b)}`);
      for (let l = 0; l < 5; l++) { await page.touchscreen.tap(b.x + at[l][0], b.y + at[l][1]); await page.waitForTimeout(25); assert.ok(near(await color(...at[l]), PUMP_INK[l]), `${w}px ${l}번째 판이 켜진다 ${await color(...at[l])}`); await page.waitForTimeout(150); assert.ok(!near(await color(...at[l]), PUMP_INK[l]), '떼면 꺼진다'); }
      if (!safari) {   // 두 엄지로 같이 누른다
        const cdp = await page.context().newCDPSession(page), send = (type, l) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l.map((k, id) => ({ x: b.x + at[k][0], y: b.y + at[k][1], id })) }); await send('touchStart', [0]); await send('touchStart', [0, 3]); await page.waitForTimeout(25); assert.ok(near(await color(...at[0]), PUMP_INK[0]) && near(await color(...at[3]), PUMP_INK[3]), '두 판이 같이 켜진다'); await t.shot(`pump-pad-${w}`);
        await send('touchMove', [0, 3].map(k => k)); await send('touchEnd', []); await page.touchscreen.tap(b.x + 195 * w / 390, b.y + 60); await page.waitForTimeout(25); assert.ok(!near(await color(...at[2]), PUMP_INK[2]), '줄을 눌러도 밟히지 않는다');
      }
      assert.deepEqual(await page.evaluate(() => [scrollX, scrollY, Math.round(visualViewport.scale * 100)]), [0, 0, 100], '화면이 밀리거나 커지지 않는다'); await page.keyboard.press('Escape'); await page.locator('.gm-go').waitFor();
    }
    if (!t.phone) {   // 고른 키와, 고르지 않은 숫자 키패드가 다 제 줄을 친다
      await start(); await canvas.waitFor(); await page.waitForTimeout(250); const codes = ['Numpad1', 'Numpad7', 'Numpad5', 'Numpad9', 'Numpad3', 'KeyZ', 'KeyW', 'KeyE', 'Space', 'KeyS'], lit = await canvas.evaluate(async (c, codes) => {
        const x = c.getContext('2d'), d = devicePixelRatio, lw = Math.floor(Math.min(c.width / 5, 100 * d)), left = Math.round((c.width - lw * 5) / 2), wait = ms => new Promise(r => setTimeout(r, ms)), out = [];
        for (const code of codes) { document.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); await wait(45); out.push([0, 1, 2, 3, 4].filter(l => [4, 9].some(up => x.getImageData(left + l * lw + 2, c.height - up * d, 1, 1).data[0] === 0x3a)).join()); await wait(130); } return out; }, codes);
      assert.deepEqual(lit, ['0', '1', '2', '3', '4', '0', '1', '3', '4', '']); await page.keyboard.press('Escape'); await page.locator('.gm-go').waitFor();
    }
    await start(); await canvas.waitFor(); const b = await box(), at = spots(b); await pumpAlong(page, t.phone ? l => page.touchscreen.tap(b.x + at[l][0], b.y + at[l][1]) : ['KeyZ', 'Numpad7', 'Numpad5', 'Numpad9', 'Space']);
    /* 화살표는 아래에서 위로 올라온다 */
    const top = () => canvas.evaluate((c, ink) => { const x = c.getContext('2d'), d = devicePixelRatio, lw = Math.floor(Math.min(c.width / 5, 100 * d)), left = Math.round((c.width - lw * 5) / 2), out = []; for (let l = 0; l < 5; l++) { const col = x.getImageData(Math.round(left + (l + 0.5) * lw), Math.round(150 * d), 1, Math.round(230 * d)).data; for (let y = 0; y < col.length; y += 4) if (ink[l].every((v, i) => Math.abs(v - col[y + i]) < 12)) { out.push([l, y / 4 / d]); break; } } return out; }, PUMP_INK);
    let rose = 0; for (let i = 0; i < 60 && rose < 3; i++) { const a = await top(); await page.waitForTimeout(60); const z = await top(); for (const [l, y] of a) { const now = z.find(q => q[0] === l); if (now && y > 60 && Math.abs(now[1] - y) < 60) { assert.ok(now[1] < y, `위로 올라온다 ${y} → ${now[1]}`); rose++; } } } assert.ok(rose >= 3, '화살표가 올라오는 것을 보았다'); await t.shot('pump-play');
    if (!t.phone) { await page.keyboard.press('Space'); assert.equal(await canvas.count(), 1, 'Space로 쳐도 다른 단추가 눌리지 않는다'); }
    await page.locator('.gm-end').waitFor({ timeout: 55000 }); await t.until(() => /^\d+,\d+,bass,1,\d+$/.test(t.data.play.best.pump_rock?.m_ga || ''), '펌프의 기록이 남는다'); const score = Number(t.data.play.best.pump_rock.m_ga.split(',')[0]); assert.ok(score >= 60 && score <= 100, `1단계의 만점은 100점이다: ${score}`); assert.equal(t.data.play.best.rock.m_ga, undefined, '4칸의 기록은 그대로다');
    await page.locator('.gm-best li.me', { hasText: `${score}점` }).waitFor(); assert.match(await rankText(page), /^하드록 5칸 펌프 순위 1 가람/); await t.fits('펌프의 점수'); await t.shot('pump-after'); await page.waitForTimeout(900); await seg(page, 'style', 4).click(); assert.match(await rankText(page), /^하드록 순위 1 라온 드럼 · 5 손목 시큰 440점 2 나래/); assert.doesNotMatch(await rankText(page), /가람/);
    await page.setViewportSize({ width: t.phone ? 320 : 1440, height: t.phone ? 640 : 950 }); await t.fits('4칸으로 돌아온 화면');
  } },
  '펌프의 순위를 지우고 되돌리기': { widths: [1440, 390], path: '#play', async run(t) {
    /* 이름이 긴 곡도 펌프의 순위가 따로 있다. 곡이나 사람을 지우면 함께 지우고, 되돌리면 돌아온다 */
    const { page } = t, long = 'a_' + 'x'.repeat(22), key = Core.bestKey(long, true), ts = 1790000000000, best = () => t.data.play.best, rows = { [long]: { m_na: `90,40,bass,1,${ts}` }, [key]: { m_na: `150,40,drum,2,${ts}`, m_ra: `80,20,drum,1,${ts}` }, pump_rock: { m_na: `260,90,guitar,3,${ts}` } }; assert.match(key, /^pumpx_a_x{8}_[a-z0-9]+$/); assert.ok(key.length <= 24);
    await t.remote({ [`play/art/${long}`]: { kind: 'song', name: '이름이 긴 곡', by: 'm_ga', px: formatSong(SONGS[1].score), ts: 5 }, ...Object.fromEntries(Object.entries(rows).map(([k, v]) => [`play/best/${k}`, v])) });
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor(); await page.locator('[data-act="playgame"]').click(); await page.locator('#gmSong').selectOption(long); assert.equal(await rankText(page), '이름이 긴 곡 순위 1 나래 베이스 · 1 쉬움 90점'); await seg(page, 'style', 5).click(); assert.equal(await rankText(page), '이름이 긴 곡 5칸 펌프 순위 1 나래 드럼 · 2 보통 150점 2 라온 드럼 · 1 쉬움 80점');
    await page.locator('#gmSong').selectOption('rock'); assert.equal(await rankText(page), '하드록 5칸 펌프 순위 1 나래 기타 · 3 어려움 260점'); await page.keyboard.press('Escape'); await page.locator('#plBox').waitFor({ state: 'detached' });
    await page.locator('[data-act="playshelf"]').click(); await page.locator('.mk-shelf li', { hasText: '이름이 긴 곡' }).locator('[data-mk="drop"]').click(); await t.until(() => !t.data.play.art[long] && !best()[long] && !best()[key], '곡을 지우면 두 순위가 다 지워진다'); assert.deepEqual(best().pump_rock, rows.pump_rock); await page.keyboard.press('Escape'); await page.locator('#plBox').waitFor({ state: 'detached' }); await page.locator('.toast button').last().click(); await t.until(() => t.data.play.art[long] && best()[key], '되돌린다'); assert.deepEqual([best()[long], best()[key]], [rows[long], rows[key]]);
    await page.locator('[data-act="hometab"][data-tab="members"]').first().click(); await page.locator('.mc[data-mid="m_na"]').click(); await page.locator('[data-act="memberdel"]').click(); await t.until(() => !t.data.members.m_na, '명부에서 지운다'); assert.deepEqual([best()[long], best()[key], best().pump_rock, best().rock.m_na], [undefined, { m_ra: rows[key].m_ra }, undefined, undefined], '펌프의 기록도 함께 지운다');
    await page.locator('.toast button').last().click(); await t.until(() => best().pump_rock?.m_na, '되돌리면 기록도 돌아온다'); assert.deepEqual([best()[long], best()[key], best().pump_rock], [rows[long], rows[key], rows.pump_rock]);
  } },
  '게스트의 5칸 펌프': { widths: [390], path: null, async run(t) {
    const { page } = t, kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('play_best') || '{}')); await page.locator('.pl-tag.me').waitFor(); const before = JSON.stringify(t.data.play); await page.evaluate(() => localStorage.setItem('play_best', JSON.stringify({ rock: '120,30,drum,2,1790000000000' })));
    await page.locator('[data-act="playgame"]').click(); await page.locator('.gm-go').waitFor(); await page.locator('#gmSong').selectOption('rock'); assert.match(await rankText(page), /^하드록 순위 1 나 드럼 · 2 보통 120점$/); await seg(page, 'style', 5).click(); assert.match(await rankText(page), /^하드록 5칸 펌프 순위 아직/); await t.fits('게스트의 펌프'); await page.locator('#gmLv').focus(); await page.keyboard.press('Home');
    await page.locator('[data-gm="start"]').click(); const b = await t.box(page.locator('#gmCanvas')), h = Math.min(b.height * 0.42, 310); await pumpAlong(page, l => page.touchscreen.tap(b.x + b.width * [0.2, 0.2, 0.5, 0.8, 0.8][l], b.y + b.height - h * [0.15, 0.85, 0.5, 0.85, 0.15][l])); await page.locator('.gm-end').waitFor({ timeout: 55000 });
    await page.locator('.gm-best li.me').waitFor(); const best = await kept(); assert.equal(best.rock, '120,30,drum,2,1790000000000'); assert.match(best.pump_rock, /^\d+,\d+,[a-z]+,1,\d+$/); assert.ok(Number(best.pump_rock.split(',')[0]) >= 60, best.pump_rock); assert.equal(JSON.stringify(t.data.play), before, '부원의 순위에는 들어가지 않는다'); await seg(page, 'style', 4).click(); assert.match(await rankText(page), /120점$/);
  } },

  '동방의 바퀴벌레 잡기': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, first = Bug.nextBug(new Date(`${TODAY}T15:00:00+09:00`).getTime()), next = Bug.plan(first.w + 1), rest = p => p.legs.find(l => !l.run && l.ms > 300 && l.t > 1500 && l.b.x > 115 && l.b.x < 285 && l.b.y > 125), stop = rest(first), again = rest(next), now = p => p.start + rest(p).t + 100, min = Math.floor(now(first) / 60e3);
    /* 양옆에 선 두 사람의 이름표로 방의 자리가 화면의 어디인지 알아낸다 */
    const stand = { m_ga: [stop.b.x - 45, stop.b.y + 9], m_bo: [stop.b.x + 45, stop.b.y + 9] }, side = { m_ga: '가람', m_bo: '보라별' }, room = async p => { await p.locator('.pl-tag:not([hidden])').nth(1).waitFor(); const [a, b] = await Promise.all(Object.keys(stand).map(mid => t.box(p.locator('.pl-tag', { hasText: side[mid] })))), dot = Math.round((b.x + b.width / 2 - a.x - a.width / 2) / (Math.round(stand.m_bo[0]) - Math.round(stand.m_ga[0]))); return at => ({ x: a.x + a.width / 2 + (at.x - Math.round(stand.m_ga[0])) * dot, y: a.y + (at.y - Math.round(stand.m_ga[1]) - 4) * dot }); };
    const brown = (p, at) => p.locator('#plCanvas').evaluate((cv, at) => { const r = cv.getBoundingClientRect(), k = cv.width / r.width, d = cv.getContext('2d').getImageData((at.x - r.left) * k - 24, (at.y - r.top) * k - 24, 48, 48).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 0x8a && d[i + 1] === 0x4a && d[i + 2] === 0x24) n++; return n; }, at), press = at => (t.phone ? page.touchscreen.tap(at.x + 9, at.y - 8) : page.mouse.click(at.x + 4, at.y - 3));
    await t.remote(Object.fromEntries(Object.entries(stand).map(([mid, [x, y]]) => [`play/at/${mid}`, `${Math.round(x)},${Math.round(y)},r,idle,0,c${min}`]))); await page.clock.setFixedTime(new Date(now(first))); await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('.pl-where [data-pl="club"].on').waitFor();
    const other = await t.newPage(); await other.clock.setFixedTime(new Date(now(first))); await other.addInitScript(() => localStorage.setItem('who', JSON.stringify({ key: '#m_bo', name: '보라별' }))); await other.goto(keyed(t.url + '#play', t.key)); await other.locator('.pl-where [data-pl="club"].on').waitFor();
    const note = p => p.locator('#plBug'), here = (await room(page))(stop.b), there = (await room(other))(stop.b), label = await page.locator('#plNow').innerText(); await note(page).filter({ hasText: '누르거나 밟으면 잡습니다' }).waitFor(); assert.ok(await brown(page, here) > 8, '바퀴벌레가 보인다'); assert.ok(await brown(other, there) > 8, '다른 창에서도 같은 자리에 있다'); await t.fits('바퀴벌레'); await t.shot('play-bug');
    /* 누르면 잡힌다. 걸어가지 않고, 다른 창에도 누가 잡았는지 나온다 */
    const was = t.data.play.at.m_ga; await press(here); await t.until(() => t.data.play.bug?.now.w === first.w, '잡으면 저장된다'); assert.deepEqual(t.data.play.bug, { now: { w: first.w, m: 'm_ga' }, n: { m_ga: 1 } }); for (const p of [page, other]) await note(p).filter({ hasText: '가람 님이 바퀴벌레를 잡았습니다. 1마리째' }).waitFor(); assert.equal(await page.locator('#plNow').innerText(), label, '일정은 그대로 보인다'); await t.shot('play-bug-flat'); await t.fits('잡은 뒤'); assert.ok(await brown(other, there) > 8, '납작해져 있다');
    await press(here); await page.waitForTimeout(300); assert.equal(t.data.play.bug.n.m_ga, 1, '한 마리는 한 번만 잡는다'); for (const p of [page, other]) await note(p).waitFor({ state: 'detached', timeout: 9000 }); await page.waitForTimeout(700); assert.equal(await brown(page, here), 0, '치워진다'); assert.ok(t.data.play.at.m_ga !== was, '빈 바닥을 누르면 다시 걷는다');
    /* 다음 것은 다른 사람이 잡고, 누구인지 고르지 않은 화면에서는 구경만 한다 */
    await page.addInitScript(() => localStorage.removeItem('who')); await t.remote({ 'play/at/m_ga': null, 'play/at/m_bo': `200,${again.b.y > 170 ? 150 : 215},r,idle,0,c${Math.floor(now(next) / 60e3)}` }); await page.clock.setFixedTime(new Date(now(next))); await other.clock.setFixedTime(new Date(now(next))); await page.reload(); await page.locator('[data-act="playmake"]').waitFor(); await page.locator('.pl-where [data-pl="club"]').click(); await page.waitForTimeout(1600);
    const box = await page.locator('#plStage').boundingBox(), tag = await t.box(page.locator('.pl-tag', { hasText: '보라별' })), dot = t.phone ? 2 : Math.floor(Math.min(box.width / 400, box.height / 240)), at = { x: tag.x + tag.width / 2 + (again.b.x - 200) * dot, y: tag.y + (again.b.y - (again.b.y > 170 ? 150 : 215) - 4) * dot }; assert.ok(await brown(page, at) > 8, '다음 바퀴벌레가 보인다'); await press(at); await page.waitForTimeout(250); assert.equal(t.data.play.bug.now.w, first.w); assert.equal(await note(page).count(), 0);
    await t.remote({ 'play/bug': { now: { w: next.w, m: 'm_bo' }, n: { m_ga: 1, m_bo: 2 } } }); await note(page).filter({ hasText: '보라별 님이 바퀴벌레를 잡았습니다. 2마리째, 1위' }).waitFor();
    /* 다른 탭에 가 있는 사이에 잡힌 것은, 돌아왔을 때 방금 잡힌 것처럼 알리지 않는다 */
    const third = Bug.plan(next.w + 1); await note(page).waitFor({ state: 'detached', timeout: 9000 }); await page.clock.setFixedTime(new Date(third.start + 9000)); await page.locator('[data-act="hometab"][data-tab="mine"]:visible').first().click(); await page.locator('#plCanvas').waitFor({ state: 'detached' }); await t.remote({ 'play/bug': { now: { w: third.w, m: 'm_bo' }, n: { m_ga: 1, m_bo: 3 } } }); await other.waitForTimeout(200);
    await page.locator('[data-act="hometab"][data-tab="play"]:visible').first().click(); await page.locator('#plNow:not([hidden])').waitFor(); await page.waitForTimeout(500); assert.deepEqual(await note(page).allInnerTexts(), [], '지난 일은 알리지 않는다');
  } },
  '게시판과 소개 방': { widths: [1440, 390], path: '#play', async run(t) {
    const { page } = t, minute = Math.floor(new Date(`${TODAY}T15:00:00+09:00`).getTime() / 60e3), tab = async k => { await page.locator(`.pl-where [data-pl="${k}"]`).click(); await page.waitForTimeout(500); }, on = async () => (await page.locator('.pl-where .on').innerText()).replace(/\s?\d+$/, ''), use = page.locator('.pl-use'), thread = page.locator('.wb-thread-modal'), box = page.locator('.wb-box'), gone = l => l.waitFor({ state: 'detached' }), key = p => `whiteboard/${p}`;
    /* 방 안의 한 점이 화면의 어디인가. eye는 내 캐릭터가 선 자리이고, 없으면 들어오는 오른쪽 위를 본다 */
    const spot = async (where, x, y, eye) => { const b = await t.box(page.locator('#plCanvas')), u = Core.zoomFor(b.width, b.height, 1, where), r = where === 'intro' ? wall : Core.ROOMS[where], w = b.width / u, h = b.height / u, top = eye ? eye[1] + 12 - h : r.y; return [b.x + (x - Core.keepIn((eye ? eye[0] : r.x + r.w) - w / 2, Core.cameraRange(w, r.w, r.x))) * u, b.y + (y - Core.keepIn(top, Core.cameraRange(h, r.h, r.y))) * u]; };
    const press = async p => { if (t.phone) await page.touchscreen.tap(...p); else await page.mouse.click(...p); }, note = (i, eye) => spot('board', Art.BOARD_AT.slots[i][0] + 40, Art.BOARD_AT.slots[i][1] + 24, eye), stand = async (x, y, letter, n) => { await t.remote({ 'play/at/m_ga': `${x},${y},r,idle,${n},${letter}${minute}` }); await page.reload(); await page.locator('#plSay').waitFor(); await page.waitForTimeout(500); };
    const tier = { main: 0, train: 1, ob: 2 }, M = t.data.members, hang = Core.hangUp(Object.keys(M).sort((a, b) => tier[M[a].tier] - tier[M[b].tier] || M[b].gen - M[a].gen || M[a].name.localeCompare(M[b].name, 'ko')).map(id => ({ id, gen: M[id].gen }))), wall = { x: 200 - hang.w / 2, y: Core.ROOMS.intro.y, w: hang.w, h: Core.ROOMS.intro.h }, frame = (mid, eye) => { const p = hang.at.get(mid); return spot('intro', p.x, Art.INTRO_AT.rows[p.row] + 16, eye); };
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor(); assert.deepEqual((await page.locator('.pl-where button').allInnerTexts()).map(x => x.replace(/\s?\d+$/, '')), ['냉동 창고', '소개', '게시판', '무대', '동방'], '왼쪽에 있는 방부터');

    /* 벽의 메모를 누르면 그 글이 열린다. 새 글은 들어오는 오른쪽 위에 붙고, 남이 붙인 것도 바로 보인다 */
    await tab('board'); assert.equal(await on(), '게시판'); await t.fits('게시판'); await t.shot('room-board'); await press(await note(0)); await thread.waitFor(); assert.match(await thread.innerText(), new RegExp(t.data.whiteboard.posts.p3.text.slice(0, 8))); await thread.locator('.modal-x').click(); await gone(thread); assert.equal(await on(), '게시판');
    await t.remote({ [key('posts/new')]: { name: '새미', text: '금요일 합주 여섯 시로 옮겼어요', color: 'pink', createdAt: Date.parse(`${TODAY}T14:30:00+09:00`) } }); await page.waitForTimeout(500); await press(await note(0)); await thread.waitFor(); assert.match(await thread.innerText(), /여섯 시로/); await thread.locator('.modal-x').click(); await gone(thread); await press(await note(1)); await thread.waitFor(); assert.match(await thread.innerText(), new RegExp(t.data.whiteboard.posts.p3.text.slice(0, 8)), '하나씩 밀린다'); await thread.locator('.modal-x').click(); await gone(thread);
    /* 빈 데를 누르면 모두 보기다. 글 남기기로 쓴 글은 벽에 바로 붙는다 */
    await press(await spot('board', Art.BOARD_AT.slots[0][0] - 2, 30)); await box.waitFor(); assert.equal(await page.locator('#wbText').count(), 0); await box.locator('.modal-x').click(); await gone(box); await page.locator('.pl-room [data-pl="read"]').click(); await box.waitFor(); await box.locator('.modal-x').click(); await gone(box);
    await stand(-15, 130, 'b', 0); await page.locator('.pl-room [data-pl="write"]').click(); await box.waitFor(); assert.equal(await page.evaluate(() => document.activeElement.id), 'wbText'); await page.locator('#wbText').fill('방에서 쓴 글'); await box.locator('[data-act="wbsave"]').click(); await t.until(() => Object.values(t.data.whiteboard.posts).some(p => p.text === '방에서 쓴 글'), '저장한다'); await box.locator('.modal-x').click(); await gone(box); await page.waitForTimeout(300); await press(await note(0)); await thread.waitFor(); assert.match(await thread.innerText(), /방에서 쓴 글/, '왼쪽에 있었어도 방금 쓴 글을 보여 준다'); await thread.locator('.modal-x').click(); await gone(thread);

    /* 가까이 가면 할 일이 나온다. 여기서 놀던 사람은 새로고침해도 여기 있다 */
    await stand(415, 130, 'b', 1); assert.equal(await on(), '게시판', '있던 방이 열린다'); assert.equal(await page.locator('.pl-tag.me').isVisible(), true); await use.filter({ hasText: '읽기' }).waitFor(); if (t.phone) await use.tap(); else await page.keyboard.press('KeyE'); await thread.waitFor(); if (!t.phone) await page.keyboard.press('Escape'); else await page.goBack(); await gone(thread);
    await t.remote({ 'play/at/m_na': `90,170,l,idle,3,b${minute}`, 'play/at/m_bo': `120,150,l,idle,3,i${minute}` }); await page.locator('.pl-tag', { hasText: /^나래$/ }).waitFor({ state: 'attached' }); await page.waitForTimeout(1600); await t.until(async () => (await page.locator('.pl-where [data-pl="board"]').innerText()).endsWith('2') || t.phone && t.width < 380, '있는 사람을 센다'); await t.shot('room-board-two');
    if (!t.phone) { await page.locator('#plCanvas').hover({ position: { x: 5, y: 5 } }); await page.keyboard.press('Space'); await page.waitForTimeout(100); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(400); await page.keyboard.up('ArrowRight'); await t.until(() => /^\d+,130,r,idle,\d,b/.test(t.data.play.at.m_ga), `걸어 다닌다 ${t.data.play.at.m_ga}`); }

    /* 소개: 액자를 누르면 그 사람의 카드가 열리고, 벽에 걸린 차례로 넘어간다 */
    await tab('intro'); assert.equal(await on(), '소개'); await t.fits('소개'); await t.shot('room-intro'); const near = hang.order.filter(id => wall.x + wall.w - hang.at.get(id).x < 90)[0], next = hang.order[(hang.order.indexOf(near) + 1) % hang.order.length], card = page.locator('.pl-card'), name = page.locator('.it-name b'); await press(await frame(near)); await name.waitFor(); assert.equal(await name.innerText(), M[near].name); await card.locator('[data-it="next"]').click(); assert.equal(await name.innerText(), M[next].name, '벽의 차례'); await card.locator('.modal-x').click(); await gone(card);
    const mine = page.locator('.pl-room [data-pl="mycard"]'); assert.equal(await mine.innerText(), '내 소개 적기'); await mine.click(); await page.locator('#it-text').fill('떡볶이를 좋아합니다'); await card.locator('[data-it="save"]').click(); await t.until(() => t.data.play.intro.m_ga?.text === '떡볶이를 좋아합니다', '소개를 저장한다'); await card.locator('.modal-x').click(); await gone(card); await t.until(async () => await mine.innerText() === '내 소개 고치기', '적은 다음에는 고치기다');
    const me = hang.at.get('m_ga'); await stand(me.x, [130, 160, 200][me.row], 'i', 4); assert.equal(await on(), '소개'); await use.filter({ hasText: '소개 보기' }).waitFor(); await t.shot('room-intro-near'); if (t.phone) await use.tap(); else await page.keyboard.press('KeyE'); await card.waitFor(); await card.locator('.modal-x').click(); await gone(card);
    /* 두 방에서도 다 같이 사진을 찍는다. 찍힌 사진에는 글과 이름표가 없다 */
    for (const [k, letter] of [['intro', 'i'], ['board', 'b']]) { await stand(200, 170, letter, 5); assert.equal(await on(), { intro: '소개', board: '게시판' }[k]); await page.locator('[data-act="playphoto"]').click(); await page.locator('.modal img').waitFor(); await t.shot('room-photo-' + k); await page.locator('.modal .modal-x').click(); await gone(page.locator('.modal')); }
    /* 표지판으로 걸어가다가 다른 곳을 보거나 글을 읽으면, 다 걸은 뒤에도 보던 화면이 그대로다 */
    if (!t.phone) for (const [go, want] of [[async () => tab('club'), '동방'], [async () => { await press(await note(0)); await thread.waitFor(); }, '게시판']]) { await stand(200, 170, 'b', 6); await press(await spot('board', 454, 160)); await page.waitForTimeout(150); await go(); await t.until(() => t.data.play.at.m_ga.startsWith('475,'), '끝까지 걷는다'); await page.waitForTimeout(3200); assert.equal(await on(), want); if (want === '게시판') { await page.keyboard.press('Escape'); await gone(thread); } }
    /* 가려던 곳을 탭으로 먼저 보고 있으면 캐릭터도 걸어서 그리 온다 */
    if (!t.phone) { await stand(200, 170, 'b', 7); await press(await spot('board', 454, 160)); await page.waitForTimeout(150); await tab('stage'); await t.until(() => t.data.play.at.m_ga.split(',')[5][0] === 's', '무대로 들어온다'); assert.equal(await on(), '무대'); }
    /* 이름을 고르지 않고 읽다가 고르면 그 방에 머문다. 글이 하나도 없으면 벽을 눌러 첫 글을 쓴다 */
    await page.evaluate(() => localStorage.removeItem('who')); await page.reload(); await page.locator('[data-act="playmake"]').waitFor(); await tab('board'); await page.locator('[data-act="playmake"]').click(); await page.locator('.mc', { hasText: '다온' }).click(); await page.locator('#plSay').waitFor({ state: 'attached' }); await page.waitForTimeout(400); assert.equal(await on(), '게시판'); while (await page.locator('.modal').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
    await t.remote({ [key('posts')]: null }); await page.waitForTimeout(400); await t.shot('room-board-empty'); await press(await note(0)); await page.locator('#wbText').waitFor(); await box.locator('.modal-x').click(); await gone(box);
    /* 이십 분이 넘게 움직이지 않은 사람은 무대에 있다 */
    await t.remote({ 'play/at/m_na': `90,170,l,idle,4,b${minute - 25}` }); await t.until(async () => (await page.locator('.pl-where [data-pl="board"]').innerText()).endsWith('1') || t.width < 380, '오래 가만히 있으면 무대로 간다');
  } },

  '냉동 창고': { widths: [1440, 390, 360], path: '#play', async run(t) {
    const { page } = t, minute = Math.floor(new Date(`${TODAY}T15:00:00+09:00`).getTime() / 60e3), M = t.data.members, ice = () => t.data.play.ice, cold = () => Core.frozenOf(ice(), Object.entries(t.data.members).map(([id, m]) => ({ id, ...m }))), rack = () => { const h = Core.hangUp(cold(), Core.SHELF); Core.widen(h.w, 'ice'); return h; }, one = id => cold().find(o => o.id === id);
    const card = page.locator('.pl-card'), name = page.locator('.it-name b'), sub = page.locator('.it-name span'), act = k => card.locator(`[data-it="${k}"]`), jump = page.locator('#plGen'), use = page.locator('.pl-use'), press = async el => { if (t.phone) await el.tap(); else await el.click(); }, shut = async () => { await press(card.locator('.modal-x')); await card.waitFor({ state: 'detached' }); await page.waitForTimeout(300); }, at = () => Core.parseAt(t.data.play.at.m_ga), tab = async k => { await page.locator(`.pl-where [data-pl="${k}"]`).click(); await page.waitForTimeout(500); };
    /* 캡슐 하나가 화면의 어디인가. eye는 내 캐릭터가 선 자리이고, 없으면 들어오는 오른쪽 끝을 본다 */
    const pod = async (id, eye) => { const h = rack(), p = h.at.get(id), b = await t.box(page.locator('#plCanvas')), u = Core.zoomFor(b.width, b.height, 1, 'ice'), r = { ...Core.ROOMS.ice, x: Core.SHELF.right - h.w, w: h.w }, w = b.width / u, high = b.height / u, x = Core.keepIn((eye ? eye.x : r.x + r.w) - w / 2, Core.cameraRange(w, r.w, r.x)), y = Core.keepIn(eye ? eye.y + 12 - high : r.y, Core.cameraRange(high, r.h, r.y)); return [b.x + (p.x - x) * u, b.y + (Art.ICE_AT.rows[p.row] + 20 - y) * u]; };
    const poke = async (id, eye) => { const p = await pod(id, eye); if (t.phone) await page.touchscreen.tap(...p); else await page.mouse.click(...p); await card.waitFor(); await name.waitFor(); }, go = async gen => { await jump.selectOption(String(gen)); const x = rack().labels.find(l => l.gen === gen).x; await t.until(() => at().where === 'ice' && at().x === x, () => `${gen}기 앞에 선다 ${x} ${t.data.play.at.m_ga}`); await page.waitForTimeout(900); return at(); };
    await page.evaluate(() => localStorage.setItem('who', JSON.stringify({ key: '#m_ga', name: '가람' }))); await page.reload(); await page.locator('#plSay').waitFor();

    /* 소개의 왼쪽 옆방이다. 지금 명부에 없는 사람만 기수별로 얼어 있고, 누르면 카드가 열려 옆 사람으로 넘어간다 */
    await tab('ice'); assert.equal(await page.locator('.pl-where .on').getAttribute('data-pl'), 'ice'); await t.fits('냉동 창고'); await t.shot('room-ice'); if (t.phone) assert.equal(await page.locator('.play .tb').evaluate(el => new Set([...el.querySelectorAll('button,select')].filter(x => x.offsetParent).map(x => Math.round((x.getBoundingClientRect().top + x.getBoundingClientRect().bottom) / 20))).size), 2, '도구는 두 줄이다'); const list = rack(), last = list.labels.at(-1); assert.ok(!cold().some(o => ['i4000', 'i4100'].includes(o.id)), '명부에 있는 사람은 나와 있다');
    assert.deepEqual(await jump.locator('option').allInnerTexts(), ['기수로 가기', ...[...list.labels].reverse().map(l => `${l.gen}기 ${l.ids.length}명`)]); const first = [...last.ids].filter(id => list.at.get(id).row === 1).sort((a, b) => list.at.get(b).x - list.at.get(a).x)[0], next = list.order[(list.order.indexOf(first) + 1) % list.order.length];
    await poke(first); assert.equal(await name.innerText(), one(first).name || '?'); assert.match(await sub.innerText(), /^43기 /); await press(act('next')); assert.equal(await name.innerText(), one(next).name || '?', '선반의 차례로 넘어간다'); await shut();

    /* 기수로 가면 내 캐릭터가 그 앞에 선다. 적힌 소개는 그대로 보이고, 이름이 같은 다른 기수도 여기 있다 */
    await go(1); await t.shot('room-ice-old'); await use.filter({ hasText: '소개 보기' }).waitFor(); if (t.phone) await use.tap(); else await page.keyboard.press('KeyE'); await name.waitFor(); assert.match(await sub.innerText(), /^1기 /); await shut();
    await poke('i0100', at()); assert.equal(await page.locator('.it-about').innerText(), ice().i0100.text); await t.fits('얼어 있는 사람의 카드'); await t.shot('ice-card'); await act('play').click(); await page.waitForTimeout(150); await t.shot('ice-card-awake'); await shut(); await poke('i0700', await go(7)); assert.equal(await name.innerText(), '가람'); assert.equal(await sub.innerText(), '7기 보컬'); await shut();

    /* 물음표는 이름을 모르는 자리다. 누구나 이름과 소개를 적고, 명단에서 온 기수와 세션은 그대로다. 되돌리면 다시 물음표다 */
    const blank = cold().find(o => !o.name && o.gen > 20), was = structuredClone(ice()[blank.id]), row = ice()[blank.id]; assert.equal(row.name, undefined); await poke(blank.id, await go(blank.gen)); assert.equal(await name.innerText(), '?'); assert.match(await card.innerText(), /아는 분이 이름을 적어 주세요/); assert.equal(await act('edit').innerText(), '이름 적기'); await t.shot('ice-unknown'); await press(act('edit'));
    const who = page.locator('#it-name'), about = page.locator('#it-text'); assert.equal(await page.locator('.it-form :is(input,textarea,select)').count(), 2); if (!t.phone) assert.equal(await page.evaluate(() => document.activeElement.id), 'it-name'); assert.ok((await page.locator('.it-form').innerText()).includes('게스트에게는 보이지 않습니다')); await who.fill('  겨 울  잠 '); await about.fill('<b>봄</b>에\n깨워 주세요'); await t.fits('창고에서 적기'); await t.shot('ice-form'); await press(act('save'));
    await t.until(() => ice()[blank.id].name === '겨 울 잠' && ice()[blank.id].text === '<b>봄</b>에\n깨워 주세요', '이름과 소개를 저장한다'); assert.deepEqual(ice()[blank.id], { ...was, name: '겨 울 잠', text: '<b>봄</b>에\n깨워 주세요' }); await t.until(async () => await name.innerText() === '겨 울 잠', '카드가 바뀐다'); assert.equal(await page.locator('.it-about b').count(), 0); assert.equal(await act('edit').innerText(), '고치기');
    await press(page.locator('.toast', { hasText: '저장했습니다' }).getByText('되돌리기')); await t.until(async () => !ice()[blank.id].name && !ice()[blank.id].text && await name.innerText() === '?', '되돌린다'); assert.deepEqual(ice()[blank.id], was);
    /* 고친 칸만 저장한다. 그 사이 남이 적은 이름은 덮지 않는다 */
    await press(act('edit')); await about.fill('드럼을 쳤던 사람'); await t.remote({ [`play/ice/${blank.id}/name`]: '먼저 적은 이름' }); await page.locator('#it-why', { hasText: '그 사이 다른 사람이 고쳤습니다' }).waitFor(); assert.equal(await about.inputValue(), '드럼을 쳤던 사람'); await press(act('save')); await t.until(() => ice()[blank.id].text === '드럼을 쳤던 사람', '소개만 저장한다'); assert.equal(ice()[blank.id].name, '먼저 적은 이름');
    /* 지우고 저장하면 다시 물음표다 */
    await press(act('edit')); await who.fill(''); await about.fill(' '); await press(act('save')); await t.until(() => ice()[blank.id].name === undefined && ice()[blank.id].text === undefined, '비우면 지운다'); assert.deepEqual(ice()[blank.id], was); await shut();

    /* 활동을 시작해 명부에 들어오면 나오고, 명부에서 빠지면 얼어 있다. 보고 있던 카드도 알려 준다 */
    const back = cold().find(o => o.gen === 30 && o.name), count = async gen => Number((await jump.locator(`option[value="${gen}"]`).innerText()).match(/ (\d+)명/)[1]), n = await count(30); await poke(back.id, await go(30)); await t.remote({ 'members/m_back': { name: back.name, gen: 30, tier: 'main' } }); await page.locator('.it', { hasText: '활동하러 나갔습니다' }).waitFor(); assert.equal(await act('edit').isVisible(), false); await shut(); await t.until(async () => await count(30) === n - 1, '명부에 들어온 사람은 나온다'); await t.fits('한 사람이 나온 창고');
    const forty = await count(40); await t.remote({ 'members/m_back': null, 'members/m_ha': null }); await t.until(async () => await count(30) === n && await count(40) === forty + 1, '명부에서 빠지면 다시 얼어 있다'); await poke('i4000', await go(40)); assert.equal(await name.innerText(), '하늘샘'); await shut();

    /* 이름으로도 찾는다. 스스로 적은 소개는 명부에서 빠질 때 따라오고, 되돌리면 돌아간다 */
    const seek = async q => { await page.locator('[data-act="find"]:visible').first().click(); await page.locator('#findIn').fill(q); await page.waitForTimeout(150); }, found = page.locator('#findList .pi'), lost = cold().find(o => o.gen === 12 && o.name && cold().filter(q => q.name === o.name).length < 5); await seek(lost.name); await press(found.filter({ hasText: '12기, 냉동 창고' })); await name.waitFor(); assert.equal(await name.innerText(), lost.name); assert.match(await sub.innerText(), /^12기 /); await shut();
    await t.remote({ 'members/m_ha': M.m_ha || { name: '하늘샘', tier: 'main', gen: 40, part: 'g' }, 'play/intro/m_ha': { line: '안녕하세요', food: '귤' } }); await t.until(async () => await count(40) === forty, '다시 명부에 있다');
    /* 한 사람을 저장하는 사이에 다른 사람의 칸을 열어도 그대로 열려 있다 */
    const [one1, two2] = cold().filter(o => o.gen === 24); let free; const held = new Promise(ok => { free = ok; }); await poke(one1.id, await go(24)); await press(act('edit')); await about.fill('먼저 적은 사람'); await page.route('**/__preview/write', async r => { await held; await r.continue(); }); await press(act('save')); await shut(); await poke(two2.id, at()); await press(act('edit')); free(); await t.until(() => ice()[one1.id].text === '먼저 적은 사람', '앞의 것이 저장된다'); await page.unrouteAll({ behavior: 'wait' }); await t.until(() => about.isEnabled(), '이제 적을 수 있다'); assert.equal(await page.locator('.it-form').count(), 1); await press(act('cancel')); await shut();
    /* 놀이터를 떠난 뒤에 되돌려도, 그 사이 남이 고친 것은 덮지 않는다 */
    if (!t.phone) { await poke(two2.id, at()); await press(act('edit')); await about.fill('내가 적은 것'); await press(act('save')); await t.until(() => ice()[two2.id].text === '내가 적은 것', '저장한다'); await shut(); await page.locator('[data-act="hometab"][data-tab="cal"]:visible').first().click(); await page.waitForTimeout(300); await t.remote({ [`play/ice/${two2.id}/text`]: '남이 고친 것' }); await t.undo(); await page.locator('.toast', { hasText: '되돌리지 않았습니다' }).waitFor(); assert.equal(ice()[two2.id].text, '남이 고친 것'); await page.locator('[data-act="hometab"][data-tab="play"]:visible').first().click(); await page.locator('#plSay').waitFor(); await page.waitForTimeout(500); if (at().where !== 'ice') await tab('ice'); }

    /* 멀리 끌어서 보다가 바닥을 누르면 보고 있던 데로 바로 온다. 막 들어와서 춤을 눌러도 그 자리에서 춘다. 남이 먼 기수로 가도 곧 보인다 */
    const floor = async () => { const b = await t.box(page.locator('#plCanvas')), p = [b.x + b.width * 0.3, b.y + b.height - 30]; if (t.phone) await page.touchscreen.tap(...p); else await page.mouse.click(...p); }, pull = async () => { const b = await t.box(page.locator('#plCanvas')); for (let i = 0; i < 6; i++) await t.drag([b.x + 20, b.y + b.height - 60], [b.x + b.width - 20, b.y + b.height - 60]); await page.waitForTimeout(200); };
    await go(43); const from = at().x; await pull(); await floor(); await t.until(() => at().x < from - 900, `보고 있던 데로 온다 ${from}`); const far = at().x; await page.waitForTimeout(1500); await t.shot('room-ice-far'); assert.equal(at().x, far); assert.ok(await page.locator('.pl-tag.me').isVisible());
    await t.remote({ 'play/at/m_ga': `200,190,r,idle,8,s${minute}` }); await page.reload(); await page.locator('#plSay').waitFor(); await tab('ice'); await page.locator('.pl-acts [data-pl="dance"]').click(); await t.until(() => /,dance,\d,f/.test(t.data.play.at.m_ga), '막 들어온 자리에서 춘다'); assert.ok(at().x > 250, String(at().x));
    await go(5); await t.remote({ 'play/at/m_na': `${at().x + 30},200,l,idle,3,f${minute}` }); const tag = page.locator('.pl-tag', { hasText: /^나래$/ }); await t.until(async () => { const b = await tag.boundingBox().catch(() => null); return b && b.x > 0 && b.x < t.width; }, '먼 데로 온 사람도 곧 보인다');

    /* 새로고침해도 서 있던 자리다. 사진도 찍고, 게스트가 읽는 데에는 아무것도 나가지 않는다 */
    const here = at(); await page.reload(); await page.locator('#plSay').waitFor(); await page.waitForTimeout(500); assert.equal(await page.locator('.pl-where .on').getAttribute('data-pl'), 'ice'); assert.deepEqual([at().x, at().where], [here.x, 'ice']); await page.locator('[data-act="playphoto"]').click(); await page.locator('.modal img').waitFor(); await t.shot('room-photo-ice'); await page.locator('.modal .modal-x').click(); await page.locator('.modal').waitFor({ state: 'detached' });
    /* 소개의 왼쪽 끝에서 더 걸으면 여기이고, 오른쪽 끝에서 더 걸으면 소개다 */
    if (!t.phone) { await t.remote({ 'play/at/m_ga': `-999,190,l,idle,8,i${minute}` }); await page.reload(); await page.locator('#plSay').waitFor(); await page.waitForTimeout(500); await page.locator('#plCanvas').hover({ position: { x: 5, y: 5 } }); const walk = async (k, to) => { await page.keyboard.down(k); await t.until(() => at().where === to, `${to}로 걸어간다 ${t.data.play.at.m_ga}`); await page.keyboard.up(k); await page.waitForTimeout(500); assert.equal(await page.locator('.pl-where .on').getAttribute('data-pl'), to); }; await walk('ArrowLeft', 'ice'); assert.ok(at().x > 380, '오른쪽 끝으로 들어온다'); await walk('ArrowRight', 'intro'); }
    /* 스스로 소개를 적은 사람을 명부에서 지우면, 그 소개가 창고로 따라온다. 되돌리면 명부의 소개로 돌아간다 */
    if (!t.phone) {
      const own = structuredClone(t.data.play.intro.m_ha), says = '안녕하세요\n좋아하는 음식: 귤'; await page.locator('[data-act="hometab"][data-tab="members"]:visible').first().click(); await page.locator('.mc', { hasText: '하늘샘' }).click(); await page.locator('[data-act="memberdel"]').click(); await t.until(() => !t.data.members.m_ha && ice().i4000.text === says, '소개가 따라온다'); assert.equal(t.data.play.intro.m_ha, undefined);
      await page.locator('.toast button').last().click(); await t.until(() => t.data.members.m_ha && ice().i4000.text === undefined, '되돌린다'); assert.deepEqual(t.data.play.intro.m_ha, own); await page.locator('[data-act="hometab"][data-tab="play"]:visible').first().click(); await page.locator('#plSay').waitFor();
    }
    /* 명단이 아직 없으면 비어 있다고 알린다 */
    await t.remote({ 'play/ice': null }); await tab('ice'); assert.equal(await jump.locator('option').count(), 1); await t.shot('room-ice-empty');
  } },

  '자기소개 카드': { widths: [1440, 390, 320], path: '#play', async run(t) {
    const { page } = t, press = async el => { if (t.phone) await el.tap(); else await el.click(); }, act = k => page.locator(`.pl-card [data-it="${k}"]`), field = page.locator('#it-text'), about = page.locator('.it-about'), name = page.locator('.it-name b'), count = page.locator('#it-count'), mine = () => t.data.play.intro.m_ga, shut = () => page.locator('.pl-card').waitFor({ state: 'detached' });
    const open = (mid = '', edit = '') => page.evaluate(([mid, edit]) => { const x = document.createElement('button'); Object.assign(x.dataset, { act: 'playintro', mid, edit }); document.querySelector('#screen-content').append(x); x.click(); x.remove(); }, [mid, edit]);
    /* 이름을 고르지 않았으면 이름부터 묻고, 고르면 적는 창이 바로 열린다. 적는 칸은 소개글 하나뿐이다 */
    await page.locator('[data-act="playmake"]').waitFor(); await open('', '1'); await page.locator('.mc', { hasText: '가람' }).click(); await field.waitFor(); await t.fits('소개 적기'); await t.shot('intro-form'); assert.equal(await page.locator('.it-form :is(input,textarea,select)').count(), 1);
    assert.ok((await page.locator('.it-form').innerText()).includes('게스트에게는 보이지 않습니다')); assert.equal(await page.locator('#plBack').isVisible(), false, '바로 적으러 왔으면 돌아갈 카드가 없다'); assert.equal(await count.innerText(), '0 / 500');
    /* 손대지 않았으면 다른 기기에서 적은 것이 들어온다. 적기 시작하면 남이 무엇을 바꿔도 적던 글과 자판이 그대로다 */
    await press(field); await t.remote({ 'play/intro/m_ga': { text: '다른 기기' } }); await t.until(async () => await field.inputValue() === '다른 기기', '손대지 않았으면 새것이다'); assert.equal(await count.innerText(), '5 / 500');
    await field.fill(''); await page.keyboard.type('hello'); await page.keyboard.press('Enter'); await page.keyboard.type('  <b>loud</b>  '); await t.remote({ 'play/intro/m_ga/text': '또 고쳤다', 'play/looks/m_bo': t.data.play.looks.m_na, 'play/intro/m_bo/line': '방금 고쳤다' }); await page.waitForTimeout(150);
    assert.equal(await field.inputValue(), 'hello\n  <b>loud</b>  ', 'Enter는 줄을 바꾼다'); assert.equal(await page.evaluate(() => document.activeElement.id), 'it-text'); await page.locator('#it-why', { hasText: '그 사이 다른 기기에서' }).waitFor(); await t.fits('다른 기기에서 고친 소개'); await t.shot('intro-other');
    if (!safari) {   // 한글을 만드는 중에 다른 것이 바뀌어도 끊기지 않는다
      const cdp = await page.context().newCDPSession(page), compose = text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await page.keyboard.press('Enter'); await compose('시'); await compose('시티파');
      await t.remote({ 'play/intro/m_ga/text': '덮으면 안 되는 글', 'play/looks/m_bo': t.data.play.looks.m_da }); await page.waitForTimeout(200); await compose('시티팝'); await cdp.send('Input.insertText', { text: '시티팝' }); assert.equal(await field.inputValue(), 'hello\n  <b>loud</b>  \n시티팝');
    } else await field.fill('hello\n  <b>loud</b>  \n시티팝');
    /* 저장하지 않고 닫아도 적던 것이 남는다. 저장하지 못해도 그대로다 */
    await page.keyboard.press('Escape'); await shut(); await open('m_ga'); await name.waitFor(); assert.equal(await act('edit').innerText(), '이어서 적기'); const other = mine().text; assert.equal(await about.innerText(), other); await press(act('edit')); assert.equal(await field.inputValue(), 'hello\n  <b>loud</b>  \n시티팝');
    await t.offline(true); await press(act('save')); await page.locator('.toast', { hasText: '저장하지 못했습니다' }).waitFor(); assert.equal(await act('save').isEnabled(), true); assert.equal(await field.inputValue(), 'hello\n  <b>loud</b>  \n시티팝', '저장하지 못해도 적은 것은 그대로다'); assert.equal(mine().text, other); await t.offline(false);
    await press(act('save')); await page.locator('.it').waitFor(); assert.deepEqual(mine(), { text: 'hello\n  <b>loud</b>\n시티팝' }); await t.until(async () => await about.innerText() === 'hello\n  <b>loud</b>\n시티팝', '줄이 그대로 보인다'); assert.equal(await about.locator('b').count(), 0); await t.fits('소개 카드'); await t.shot('intro-card');
    await press(page.locator('.toast', { hasText: '소개를 저장했습니다' }).getByText('되돌리기')); await t.until(async () => mine()?.text === other && await about.innerText() === other, '되돌리면 카드도 돌아온다');
    /* 500자까지다. 취소하면 적던 것을 버리고, 비우고 저장하면 소개가 지워진다 */
    await press(act('edit')); await field.fill('가'.repeat(520)); assert.equal((await field.inputValue()).length, 500); assert.equal(await count.innerText(), '500 / 500'); await press(act('cancel')); await name.waitFor(); assert.equal(await act('edit').innerText(), '고치기'); await press(act('edit')); assert.equal(await field.inputValue(), other);
    await field.fill(' \n '); await press(act('save')); await t.until(() => !mine(), '빈 소개는 남지 않는다'); await act('edit').filter({ hasText: '소개 적기' }).waitFor(); assert.match(await page.locator('.it-text').innerText(), /아직 소개를 적지 않았습니다/);
    await press(act('edit')); await press(act('save')); assert.ok((await page.locator('.toast').last().innerText()).includes('소개글을 적어 주세요')); assert.equal(await page.locator('#plBack').isVisible(), true); await press(page.locator('#plBack')); await name.waitFor();
    /* 예전에 여섯 칸에 적은 것은 이어 붙여 보이고, 고쳐서 저장하면 글 하나가 된다. 되돌리면 예전 칸이 그대로 돌아온다. 손대지 않고 저장하면 아무것도 보내지 않는다 */
    const old = { line: '떨려도 좋습니다', food: '콩국수', tmi: '왼손잡이' }, joined = '떨려도 좋습니다\n좋아하는 음식: 콩국수\nTMI: 왼손잡이', sent = []; page.on('request', r => { if (r.url().endsWith('__preview/write')) sent.push(...Object.keys(JSON.parse(r.postData()).updates).filter(p => p.includes('play/intro')).map(p => p.split('play/')[1])); });
    await t.remote({ 'play/intro/m_ga': old }); await t.until(async () => await about.count() === 1 && await about.innerText() === joined, '예전 칸이 이어져 보인다'); await press(act('edit')); assert.equal(await field.inputValue(), joined); await press(act('save')); await name.waitFor(); assert.deepEqual([sent, mine()], [[], old]);
    await press(act('edit')); await field.fill(joined + '\n끝'); await press(act('save')); await name.waitFor(); await t.until(() => mine().text, '저장한다'); assert.deepEqual(mine(), { text: joined + '\n끝' }); assert.deepEqual(sent.sort(), ['food', 'line', 'text', 'tmi'].map(k => 'intro/m_ga/' + k)); await t.until(async () => await about.innerText() === joined + '\n끝', '고친 글이 보인다');
    await press(page.locator('.toast', { hasText: '소개를 저장했습니다' }).getByText('되돌리기').last()); await t.until(() => !mine()?.text, '되돌린다'); assert.deepEqual(mine(), old);
    /* 고치는 사이에 새로고침하지 않은 화면에서 예전 칸에 적은 것은 이 글에 없으니, 저장해도 지우지 않고 뒤에 붙여 보여 준다 */
    await press(act('edit')); await field.fill('새로 적는 글'); await page.keyboard.press('Escape'); await name.waitFor(); await page.waitForTimeout(200); await page.keyboard.press('Escape'); await shut(); await t.remote({ 'play/intro/m_ga/line': '예전 화면에서 방금', 'play/intro/m_ga/song': '느린 곡' }); await open('m_ga'); await about.filter({ hasText: '느린 곡' }).waitFor(); await press(act('edit')); assert.equal(await field.inputValue(), '새로 적는 글'); await press(act('save')); await about.filter({ hasText: '새로 적는 글' }).waitFor(); assert.deepEqual(mine(), { text: '새로 적는 글', line: '예전 화면에서 방금', song: '느린 곡' }); await t.until(async () => await about.innerText() === '새로 적는 글\n예전 화면에서 방금\n같이 하고 싶은 곡: 느린 곡', '새로 들어온 것은 뒤에 붙는다');
    /* 글을 끌어 고르다가 창 밖에서 놓아도 창은 그대로다. 바깥을 누르면 닫힌다 */
    if (!t.phone) { await press(act('edit')); const b = await field.boundingBox(); await page.mouse.move(b.x + 200, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x - 120, b.y + 40, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150); assert.equal(await field.count(), 1, '끌어 고르다 놓았다고 닫히지 않는다'); await page.mouse.click(b.x - 120, b.y + 40); await shut(); await open('m_ga'); await name.waitFor(); }
    await page.keyboard.press('Escape'); await shut();
    /* 저장된 소개를 받기 전에는 적지 못한다. 받으면 채워지고 그때부터 적는다. 놀이터의 것 가운데 무엇이 마지막에 와도 같다 */
    for (const last of ['bug', 'intro']) {
      let free; const wait = new Promise(ok => { free = ok; }), late = '**/__preview/read?*', slow = async r => { const path = decodeURIComponent(r.request().url()); if (path.endsWith('/play/' + last)) await wait; return r.fallback(); }; await page.route(late, slow); await page.reload(); await page.locator('.pl-where [data-pl="intro"]').click(); await page.locator('.pl-room [data-pl="mycard"]').click(); await field.waitFor();
      if (last === 'intro') { assert.equal(await field.isDisabled(), true, '받기 전에는 적지 못한다'); assert.equal(await field.getAttribute('placeholder'), '불러오는 중입니다.'); assert.equal(await act('save').isDisabled(), true); await t.shot('intro-late'); free(); } await t.until(() => field.isEnabled(), '받으면 적는다'); assert.match(await field.inputValue(), /^새로 적는 글\n/); assert.equal(await page.locator('#plBoxT').innerText(), '소개 고치기'); if (!t.phone) assert.equal(await page.evaluate(() => document.activeElement.id), 'it-text'); free(); await page.waitForTimeout(150); await page.unroute(late, slow); await page.keyboard.press('Escape'); await shut();
    }
    /* 남의 카드: 고칠 수 없다. 옆 사람으로 넘기고, 데이터가 와도 보던 사람에 머문다 */
    await open('m_da'); await name.waitFor(); assert.equal(await name.innerText(), '다온결'); assert.equal(await act('edit').isVisible(), false); const go = async n => { if (t.phone) await press(act(n > 0 ? 'next' : 'prev')); else await page.keyboard.press(n > 0 ? 'ArrowRight' : 'ArrowLeft'); };
    const seen = [await name.innerText()], many = Object.keys(t.data.members).length, at = t.phone && await act('next').boundingBox(); for (let i = 1; i < many; i++) { await go(1); seen.push(await name.innerText()); if (at) assert.deepEqual(await act('next').boundingBox(), at, '카드가 길어져도 단추는 같은 자리에 있다'); await t.fits(seen.at(-1)); if ((await page.locator('.it-text').innerText()).length > 400) await t.shot('intro-long'); } assert.equal(new Set(seen).size, many, '모두 한 번씩 나온다'); await go(1); assert.equal(await name.innerText(), seen[0], '끝에서 처음으로 이어진다');
    await go(-1); assert.equal(await name.innerText(), seen.at(-1)); await go(1); await t.remote({ 'play/intro/m_da': { text: '새 소개글' }, 'play/looks/m_ga': t.data.play.looks.m_na, 'play/intro/m_ma': { text: '남의 것' } }); await about.filter({ hasText: '새 소개글' }).waitFor(); assert.equal(await name.innerText(), '다온결');
    const still = page.locator('.it-pic canvas'), look = () => still.evaluate(c => c.toDataURL()), calm = new Set(); for (let i = 0; i < 6; i++) { calm.add(await look()); await page.waitForTimeout(110); } await press(page.locator('.it-pic')); await t.until(async () => !calm.has(await look()), '누르면 연주한다');
    await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(150); const pose = await look(); await page.waitForTimeout(600); assert.equal(await look(), pose, '움직임을 줄이면 자세만 바뀐다');
    if (t.phone) await page.locator('.pl-card .modal-x').tap(); else await page.mouse.click(20, 400); await shut(); assert.doesNotMatch(JSON.stringify(t.outer.open || {}), /[가-힣]|intro/, '소개는 게스트에게 나가지 않는다');
  } },
  '글과 그림으로 내보내기': { widths: [1440], async run(t) {
    const { page } = t, more = () => page.locator('summary[aria-label="더 보기"]').first().click();
    const download = async act => { await more(); const wait = page.waitForEvent('download', { timeout: 15000 }); await page.locator(`[data-act="${act}"]`).click(); const path = `${artifacts}${act}.png`; await (await wait).saveAs(path); const png = await readFile(path); assert.equal(png.subarray(1, 4).toString(), 'PNG'); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
    await page.locator('.wk-ev').first().waitFor(); await more(); await page.locator('[data-act="aggtext"]').click(); await page.waitForTimeout(100);
    if (safari) assert.match(await t.toast(), /복사했습니다/); else assert.match(await page.evaluate(() => navigator.clipboard.readText()), /모닥불/);   // 사파리는 테스트가 클립보드를 읽게 두지 않는다
    const [w, h] = await download('aggpng'); assert.ok(w > 1500 && h > 1000, `시간표 전체가 들어간다 ${w}x${h}`);
    await page.goto(`${t.url}?p=WINTER#results`); await page.locator('.tile').first().waitFor(); await download('exportpng');
  } },
};

const only = process.argv[2], jobs = Object.entries(flows).filter(([name]) => !only || name.includes(only)).flatMap(([name, flow]) => flow.widths.map(width => ({ name, width, ...flow })));
let failed = 0;
async function worker() {
  for (let job; (job = jobs.shift());) {
    const started = Date.now(); let t;
    try { t = await open(job.width, job.path, job.userAgent); await job.run(t); await t.close(); console.log(`PASS ${job.name} ${job.width}px (${((Date.now() - started) / 1000).toFixed(1)}s)`); }
    catch (error) { failed++; console.error(`FAIL ${job.name} ${job.width}px\n  ${String(error.stack || error).split('\n').slice(0, 24).join('\n  ')}`); await t?.shot(`실패-${job.name.replaceAll(' ', '-')}`).catch(() => {}); await t?.close().catch(() => {}); }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();
if (failed) { console.error(`${failed}개 실패`); process.exit(1); }
