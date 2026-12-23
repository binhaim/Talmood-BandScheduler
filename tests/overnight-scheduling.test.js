import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const moduleSource = html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
assert.ok(moduleSource, "The application has an inline module");
assert.match(moduleSource, /\nstart\(\);\s*$/);
const source = moduleSource.replace(/\nstart\(\);\s*$/, "");

// Run the actual application functions without starting Firebase or a browser.
function createApp({ avail = {}, allowUnavailable = false } = {}) {
  const writes = [], messages = [], confirmations = [];
  const storage = new Map();
  let app;
  const context = vm.createContext({
    document: { getElementById: () => null },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    window: { matchMedia: q => ({ matches: /min-width/.test(q) }) },
    setTimeout: () => 0,
    confirm: (message) => {
      confirmations.push(message);
      return allowUnavailable;
    },
    mockToast: (message) => messages.push(message),
    mockFirebase: {
      ref: (_db, path = "") => path,
      get: async path => ({ val: () => {
        const pid=path.split('/')[1];
        return path==='projects/'+pid?structuredClone({...app.state.allSched[pid],avail}):avail;
      } }),
      runTransaction: async (path,update) => {
        const pid=path.split('/')[1], current=structuredClone({...app.state.allSched[pid],avail});
        const next=update(current);
        if(next===undefined)return {committed:false,snapshot:{val:()=>current}};
        const before=app.state.allSched[pid].schedule||{},after=next.schedule||{};
        for(const sid of new Set([...Object.keys(before),...Object.keys(after)]))
          for(const key of new Set([...Object.keys(before[sid]||{}),...Object.keys(after[sid]||{})])){
            const value=after[sid]?.[key]??null;
            if((before[sid]?.[key]??null)!==value)writes.push({path:`projects/${pid}/schedule/${sid}/${key}`,value});
          }
        return {committed:true,snapshot:{val:()=>next}};
      },
      set: async (path, value) => writes.push({ path, value }),
      remove: async (path) => writes.push({ path, value: null }),
      update: async (_path, updates) => {
        writes.push(...Object.entries(updates).map(([path, value]) => ({ path, value })));
      },
    },
  });
  vm.runInContext(`${source}\n
    FB = mockFirebase;
    render = () => {};
    paintQuick = () => {};
    toast = mockToast;
    globalThis.app = {
      state, openQuickAdd, viewQuick, rosterChanged, saveAggregateEdit, bdMonthPersonal,
      viewDayBoard, viewAggSchedule, viewPersonalEdit, bdRehearsalRows,
      aggregateSelection, renderAggTimeline, buildScheduleIntervals
    };
  `, context, { filename: "index.html" });
  app = context.app;
  Object.assign(app.state, {
    aggMonth: "2026-09", aggDay: "2026-09-30", aggWeek: "2026-09-27",
    aggView: "day", allSched: {}, index: {},
  });
  return { ...app, writes, messages, confirmations };
}

function addProject(app, pid = "BAND", overrides = {}) {
  app.state.index[pid] = { name: pid };
  app.state.allSched[pid] = {
    config: {
      name: pid, startDate: "2026-09-30", endDate: "2026-09-30",
      startHour: 9, endHour: 33, slotMinutes: 30,
      songs: { song: { name: "새벽 합주" } },
      people: { member: { name: "연습자" } }, matrix: { song: { member: true } },
      ...overrides,
    },
    schedule: {},
  };
}

const lateTimes = ["28:30", "29:00", "29:30", "30:00", "30:30", "31:00", "31:30", "32:00", "32:30"];
const lateKeys = lateTimes.map((time) => `2026-09-30|${time}`);
const timeline = (app) => app.renderAggTimeline(app.aggregateSelection(), () => "blue").html;

test("empty day and week views offer every half-hour through next-day 08:30", () => {
  for (const view of ["day", "week"]) {
    const app = createApp();
    app.state.aggView = view;
    const evening = timeline(app);   // 처음에는 저녁만 보이고 나머지는 접혀 있다
    assert.match(evening, /data-act="tlfold" data-w="from">09:00부터 보기/);
    assert.match(evening, /data-act="tlfold" data-w="to">다음날 09:00까지 보기/);
    app.state.tlOpen = { from: true, to: true };
    const cells = [...timeline(app).matchAll(/data-act="wkslot" data-date="([^"]+)" data-min="(\d+)"(?: data-col="([^"]+)")?/g)];
    const columns = new Map();
    for (const [, date, min, col = ""] of cells) {
      const key = `${date}|${col}`;
      if (!columns.has(key)) columns.set(key, []);
      columns.get(key).push(Number(min));
    }
    assert.equal(columns.size, view === "day" ? 6 : 7);
    for (const minutes of columns.values()) {
      assert.deepEqual(minutes, Array.from({ length: 48 }, (_, i) => 9 * 60 + i * 30));
    }
  }
});

test("late timeline clicks prefill practice and event times without clamping to earlier hours", () => {
  const app = createApp();
  addProject(app);
  for (const time of lateTimes) {
    const [hours, minutes] = time.split(":").map(Number);
    const min = hours * 60 + minutes;
    for (const [col, kind, length] of [["d", "personal", 60], ["reh", "event", 120]]) {
      app.openQuickAdd({ date: "2026-09-30", min, col });
      const { kind: opened, date, from, to } = app.state.aggEdit;
      assert.deepEqual([opened, date, from, to], [kind, "2026-09-30", min, Math.min(min + length, 33 * 60)]);
      assert.match(app.viewQuick(app.state.aggEdit), new RegExp(`<option value="${min}" selected>`));
    }
  }
});

test("personal practice saves 04:30–09:00 and appears on its board and actual calendar date", async () => {
  const app = createApp();
  addProject(app);
  app.state.members = { m1: { name: "새벽연습", tier: "main", part: "d" } };
  app.rosterChanged();
  app.openQuickAdd({ date: "2026-09-30", min: 28 * 60 + 30, col: "d" });
  Object.assign(app.state.aggEdit, { people: ["m1"], to: 33 * 60 });
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit, null);
  assert.deepEqual(app.writes.map(({ path }) => path), lateTimes.map((time) => `roomBoard/2026-09-30/d/${time}/새벽연습`));

  const personal = app.bdMonthPersonal();
  assert.deepEqual(Object.keys(personal), ["2026-10-01"]);
  assert.equal(personal["2026-10-01"].length, 1);
  const block = personal["2026-10-01"][0];
  assert.equal(block.srcDate, "2026-09-30");
  assert.equal(block.abs, new Date("2026-10-01T04:30").getTime());
  assert.equal(block.absEnd, new Date("2026-10-01T09:00").getTime());
  assert.match(timeline(app), /새벽연습 · 드럼 개인 연습 · 04:30~09:00/);

  app.state.dayBoard = "2026-09-30";
  const board = app.viewDayBoard();
  for (const time of lateTimes) {
    assert.match(board, new RegExp(`data-col="d" data-time="${time}"[^>]*>.*?<span class="bd-nm">새벽연습</span>`));
  }
  assert.doesNotMatch(board, /data-time="33:00"/);
  app.state.aggView = "month";
  app.state.aggMonth = "2026-10";
  assert.match(app.viewAggSchedule(), /04:30~09:00<\/span><span class="agg-event-song-row"><span class="agg-event-song">새벽연습/);
});

function prepareRehearsal(app) {
  addProject(app);
  app.state.aggEdit = { isNew: true, pid: "BAND", sid: "song", start: "2026-10-01T04:30", end: "2026-10-01T09:00", ext: false };
}

test("rehearsal saves every overnight slot through 09:00 and occupies the matching board rows", async () => {
  const app = createApp();
  prepareRehearsal(app);
  await app.saveAggregateEdit();
  assert.equal(app.state.aggEdit, null);
  assert.deepEqual(app.writes, lateKeys.map((key) => ({ path: `projects/BAND/schedule/song/${key}`, value: true })));
  // Simulate the realtime listener receiving the saved schedule.
  app.state.allSched.BAND.schedule.song = Object.fromEntries(lateKeys.map((key) => [key, true]));
  const rows = app.bdRehearsalRows("2026-09-30");
  assert.equal(rows.length, 48);
  assert.ok(rows.slice(0, 39).every((row) => row.length === 0));
  assert.ok(rows.slice(39).every((row) => row.length === 1 && row[0].song === "새벽 합주"));
  const [block] = app.buildScheduleIntervals(app.state.allSched);
  assert.equal(block.s, new Date("2026-10-01T04:30").getTime());
  assert.equal(block.e, new Date("2026-10-01T09:00").getTime());
});

test("overnight rehearsals still reject existing room and member conflicts across calendar dates", async () => {
  for (const sharedMember of [false, true]) {
    const app = createApp();
    prepareRehearsal(app);
    addProject(app, "OTHER", {
      people: { member: { name: sharedMember ? "연습자" : "다른 사람" } },
    });
    // A different project represents the same instant with an ordinary next-day time.
    app.state.allSched.OTHER.schedule.song = { "2026-10-01|04:30": sharedMember ? "e" : true };
    app.state.aggEdit.ext = sharedMember;
    await app.saveAggregateEdit();
    assert.deepEqual(app.writes, []);
    assert.match(app.messages.at(-1), /일정 충돌/);
    assert.ok(app.state.aggEdit);
  }
});

test("overnight rehearsals retain duplicate, configured-range, and unavailable-member checks", async () => {
  const duplicate = createApp();
  prepareRehearsal(duplicate);
  duplicate.state.allSched.BAND.schedule.song = { [lateKeys[0]]: true };
  await duplicate.saveAggregateEdit();
  assert.deepEqual(duplicate.writes, []);
  assert.match(duplicate.messages.at(-1), /같은 활동 일정이 이미/);

  const outOfRange = createApp();
  prepareRehearsal(outOfRange);
  outOfRange.state.aggEdit.end = "2026-10-01T09:30";
  await outOfRange.saveAggregateEdit();
  assert.deepEqual(outOfRange.writes, []);
  assert.match(outOfRange.messages.at(-1), /설정 범위/);

  const unavailable = createApp({ avail: { member: { [lateKeys.at(-1)]: true } } });
  prepareRehearsal(unavailable);
  await unavailable.saveAggregateEdit();
  assert.deepEqual(unavailable.writes, []);
  assert.equal(unavailable.confirmations.length, 1);
  assert.match(unavailable.confirmations[0], /불가능한 멤버.*연습자/);
  assert.ok(unavailable.state.aggEdit);
});
