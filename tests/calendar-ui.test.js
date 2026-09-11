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
    window: { matchMedia: () => ({ matches: mobile }) },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    setTimeout: fn => fn(),
  });
  vm.runInContext(`${source}\nrender=()=>{}; globalThis.app={state,aggregateSelection,viewAggSchedule,viewLanding,aggBoardAnchor,aggProjectColor,aggLayoutOverlaps,renderAggTimeline,renderAggAgenda,handleCalendarAction,handleCalendarChange,aggCurrentFocus,aggRelativeTime,wkMonday};`, context);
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
    assert.match(result, /전체 일정 <span class="count">1개/);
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
  const blocks = [{ relS: 600, relE: 660 }, { relS: 630, relE: 690 }, { relS: 1200, relE: 1260 }, { relS: 1260, relE: 1320 }];
  app.aggLayoutOverlaps(blocks);
  assert.deepEqual(blocks.map(b => b._cols), [2, 2, 1, 1]);
  assert.deepEqual(blocks.map(b => b._col), [0, 1, 0, 0]);
});

test('stable project palette maintains at least 4.5:1 contrast with white', () => {
  const app = createApp();
  const color = app.aggProjectColor('BAND');
  project(app, 'AAA'); project(app, 'ZZZ'); app.state.aggProject = 'ZZZ';
  assert.equal(app.aggProjectColor('BAND'), color);
  for (let i = 0; i < 300; i++) {
    const rgb = app.aggProjectColor(`project-${i}`).slice(1).match(/../g).map(hex => parseInt(hex, 16) / 255)
      .map(s => s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
    const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    assert.ok(1.05 / (luminance + 0.05) >= 4.5);
  }
});

test('actual-date early morning agenda links to the previous board date and correct minute', () => {
  const app = createApp();
  personal(app, '2026-09-11', '28:30');
  Object.assign(app.state, { aggView: 'agenda', aggDay: '2026-09-12' });
  const result = app.viewAggSchedule();
  assert.match(result, /data-act="agggotoday" data-date="2026-09-11" data-min="1710"/);
  assert.match(result, /data-src-date="2026-09-11" data-col="d" data-start-min="1710" data-end-min="1740"/);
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

test('the full calendar is first, followed by the whiteboard and project entry', () => {
  const app = createApp(); project(app); app.storage.set('recentProjects', JSON.stringify(['BAND']));
  const result = app.viewLanding();
  assert.ok(result.indexOf('calendar-card') < result.indexOf('wb-wall'));
  assert.ok(result.indexOf('wb-wall') < result.indexOf('projects-card'));
  assert.match(result, /최근 연 프로젝트/);
  assert.doesNotMatch(result, /codeIn|copycode|6자리|class="pc"/);
  assert.match(result, /1명 · 확정 1개/);
  assert.doesNotMatch(result, /입력 완료/);
});
