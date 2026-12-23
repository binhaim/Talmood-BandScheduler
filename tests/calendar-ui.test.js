import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
function createApp({ mobile = false, storedView = '' } = {}) {
  const storage = new Map(storedView ? [['aggView', storedView]] : []);
  const context = vm.createContext({
    document: { getElementById: () => null, querySelector: () => null },
    window: { matchMedia: q => ({ matches: /min-width/.test(q) ? !mobile : mobile }) },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    setTimeout: fn => fn(),
  });
  vm.runInContext(`${source}\nrender=()=>{}; globalThis.app={state,openPersonalEdit,viewAggregateEdit,viewPop,aggregateSelection,viewAggSchedule,viewLanding,aggBoardAnchor,weekLanes,hueVars,projectHue,HUES,renderAggTimeline,renderAggAgenda,handleCalendarAction,handleCalendarChange,aggCurrentFocus,aggRelativeTime,wkMonday};`, context);
  const app = context.app;
  Object.assign(app.state, { index: {}, allSched: {}, roomBoardData: {}, aggMonth: '2026-09', aggDay: '2026-09-11', aggWeek: '2026-09-07' });
  return { ...app, storage };
}
function project(app, pid = 'BAND', name = '민준') {
  app.state.index[pid] = { name: pid, createdAt: 1 };
  app.state.allSched[pid] = {
    config: { name: pid, startDate: '2026-09-01', endDate: '2026-10-02', slotMinutes: 30,
      people: { u: { name } }, songs: { s: { name: '합주곡' } }, matrix: { s: { u: true } } },
    schedule: { s: { '2026-09-11|20:00': true } },
  };
}
function personal(app, date, time, name = '민준') {
  const day = app.state.roomBoardData[date] ??= {};
  const slots = day.d ??= {};
  slots[time] = { [name]: { name, ts: 1 } };
}

test('mobile defaults to an agenda, desktop to a week, and stored view always wins', () => {
  for (const [mobile, storedView, expected] of [[true, '', 'agenda'], [false, '', 'week'], [true, 'month', 'month'], [false, 'agenda', 'agenda']]) {
    const app = createApp({ mobile, storedView });
    app.viewAggSchedule();
    assert.equal(app.state.aggView, expected);
  }
});

test('personal-only calendars remain visible without projects and enable PNG in every view', () => {
  for (const view of ['month', 'week', 'day', 'agenda']) {
    const app = createApp(); app.state.aggView = view;
    personal(app, '2026-09-11', '12:00');
    const result = app.viewAggSchedule();
    assert.match(result, /id="agg-calendar-export" data-count="1"/);
    assert.match(result, /data-act="aggpng" >PNG 저장/);
    assert.match(result, /data-act="personaledit"/);
  }
});

test('name filters include personal practice and project filters leave personal scope explicit', () => {
  const app = createApp(); project(app); project(app, 'OTHER', '서연');
  personal(app, '2026-09-11', '12:00'); personal(app, '2026-09-11', '13:00', '서연');
  Object.assign(app.state, { aggView: 'agenda', aggProject: 'BAND', aggMember: '민준' });
  let sel = app.aggregateSelection();
  assert.equal(sel.allFiltered.length, 1);
  assert.equal(sel.personalByDate['2026-09-11'].length, 1);
  assert.deepEqual(Array.from(sel.personalByDate['2026-09-11'][0].names), ['민준']);
  assert.match(app.viewAggSchedule(), /개인 연습은 프로젝트와 관계없이/);
  app.state.aggKind = 'personal';
  assert.equal(app.aggregateSelection().allFiltered.length, 0);
  app.state.aggKind = 'reh';
  assert.equal(Object.keys(app.aggregateSelection().personalByDate).length, 0);
});

test('overlap lane width resets for independent clusters and adjacent events', () => {
  const app = createApp();
  const blocks = app.weekLanes([{ a: 600, b: 660 }, { a: 630, b: 690 }, { a: 1200, b: 1260 }, { a: 1260, b: 1320 }]);
  assert.deepEqual(Array.from(blocks, b => b.w), [50, 50, 100, 100]);
  assert.deepEqual(Array.from(blocks, b => b.left), [0, 50, 0, 0]);
});

test('rehearsals always take the left side of a day even when practice starts earlier', () => {
  const app = createApp();
  const [practice, rehearsal] = app.weekLanes([{ a: 600, b: 780, side: true }, { a: 660, b: 720 }]);
  assert.equal(rehearsal.left, 0);
  assert.ok(practice.left >= rehearsal.left + rehearsal.w - 0.01);
  assert.ok(rehearsal.w > practice.w);
});

test('project colors stay put when others are added or trashed, and every block color is readable', () => {
  const app = createApp();
  app.state.index = { B: { name: 'B', createdAt: 2 }, A: { name: 'A', createdAt: 1 } };
  const hue = app.projectHue('B');
  app.state.index.C = { name: 'C', createdAt: 3 }; app.state.index.A.trashedAt = 9;
  assert.equal(app.projectHue('B'), hue);
  assert.equal(new Set(Array.from('ABC', p => app.projectHue(p))).size, 3);
  const luminance = hex => { const [r, g, b] = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255).map(s => s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4); return r * 0.2126 + g * 0.7152 + b * 0.0722; };
  const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const h of app.HUES) {
    const c = Object.fromEntries([...app.hueVars(h).matchAll(/--(\w+):(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));   // html2canvas는 hex만 읽는다
    assert.ok(contrast(c.pc, c.pcb) >= 7, `${h} 옅은 블록 ${contrast(c.pc, c.pcb)}`);
    assert.ok(contrast(c.pct, c.pcd) >= 4, `${h} 진한 블록 ${contrast(c.pct, c.pcd)}`);
  }
});

test('actual-date early morning agenda links to the previous board date and correct minute', () => {
  const app = createApp();
  personal(app, '2026-09-11', '28:30');
  Object.assign(app.state, { aggView: 'agenda', aggDay: '2026-09-12' });
  assert.match(app.viewAggSchedule(), /data-src-date="2026-09-11" data-col="d" data-start-min="1710" data-end-min="1740"/);
  app.openPersonalEdit({ dataset: { srcDate: '2026-09-11', col: 'd', startMin: '1710', endMin: '1740' } });
  assert.match(app.viewAggregateEdit(), /data-act="agggotoday" data-date="2026-09-11" data-min="1710"/);
  app.state.aggEdit = null;
  // 합주는 눌렀을 때 뜨는 상세에서 그날 시간표로 간다
  project(app); app.state.allSched.BAND.schedule.s = { '2026-09-11|28:30': true };
  const id = /data-b="(BAND~s~[^"]+)"/.exec(app.viewAggSchedule())[1];
  app.state.pop = { id };
  assert.match(app.viewPop(), /data-act="agggotoday" data-date="2026-09-11" data-min="1710"/);
  app.handleCalendarAction('agggotoday', { dataset: { date: '2026-09-11', min: '1710' } });
  assert.equal(app.state.aggDay, '2026-09-11');
  assert.equal(app.state.aggView, 'day');
  assert.match(app.viewAggSchedule(), /다음날 04:30/);
});

test('month early event navigation and Monday week anchors preserve a selected instant', () => {
  const app = createApp();
  app.state.aggView = 'month'; personal(app, '2026-09-11', '28:30');
  assert.match(app.viewAggSchedule(), /data-date="2026-09-11" data-min="1710">새벽 시간표/);
  assert.equal(app.wkMonday('2026-09-13'), '2026-09-07');
  app.handleCalendarChange('aggdate', { value: '2026-09-13' });
  assert.equal(app.aggCurrentFocus(), '2026-09-13');
  app.handleCalendarAction('aggview', { dataset: { v: 'week' } });
  assert.equal(app.state.aggWeek, '2026-09-07');
  assert.equal(app.aggCurrentFocus(), '2026-09-13');
  assert.equal(app.storage.get('aggView'), 'week');
});

test('timeline includes the portion of an event crossing the 09:00 board boundary', () => {
  const app = createApp(); app.state.aggView = 'day';
  const start = new Date('2026-09-11T08:30:00').getTime(),end = new Date('2026-09-11T10:00:00').getTime();
  const sel = { data: {}, idx: {}, allFiltered: [{ pid: 'P', sid: 's', s: start, e: end }], personalByDate: {} };
  const result = app.renderAggTimeline(sel);
  assert.equal(result.count, 1);
  assert.match(result.html, /top:0px;height:58px/);
});

test('home opens on the calendar and each area has its own screen', () => {
  const app = createApp(); project(app);
  assert.match(app.viewLanding(), /calendar-card/);
  assert.doesNotMatch(app.viewLanding(), /projects-card|wb-wall/);
  app.state.homeTab = 'projects';
  const list = app.viewLanding();
  assert.match(list, /projects-card/);
  assert.match(list, /data-act="open" data-pid="BAND"/);
  assert.match(list, /시간 낸 사람 0\/1, 합주 1번/);
  app.state.homeTab = 'members';
  assert.match(app.viewLanding(), /연습기수[\s\S]*실기수[\s\S]*OB/);
});
