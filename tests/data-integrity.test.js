import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const key = time => `2026-09-11|${time}`;
function fixture(minutes = 60) {
  return {
    config: {
      name: '테스트', slotMinutes: minutes, startHour: 9, endHour: 33,
      startDate: '2026-09-11', endDate: '2026-09-12',
      people: { a: { name: '민준', ts: 1 }, b: { name: '민준', ts: 2 } },
      songs: { song: { name: '합주', gid: 'g1', ts: 1 } },
      matrix: { song: { a: true } },
      groups: { g1: { name: 'A', members: { a: true } }, g2: { name: 'B', members: { b: true } } },
    },
    schedule: { song: { [key('28:00')]: 'e', [key('29:00')]: true } },
    avail: { a: { [key('11:00')]: true }, b: { [key('12:00')]: true } },
    done: { a: true }, ignored: { a: true }, metadata: { untouched: true },
  };
}
function harness(project = fixture(), options = {}) {
  let server = clone(project);
  const writes = [], reads = [], messages = [], alerts = [], confirmations = [], attempts = [], listeners = new Map(), storage = new Map();
  const setAt = (path, value) => {
    const segments = path.split('/').slice(2);
    let node = server;
    for (const part of segments.slice(0, -1)) node = node[part] ??= {};
    node[segments.at(-1)] = clone(value);
  };
  const firebase = {
    ref: (_db, path = '') => path,
    get: async path => { reads.push(path); return { val: () => clone(server) }; },
    runTransaction: async (path, updater, opts) => {
      if (options.reject) throw new Error('network failure');
      if (options.beforeTransaction) options.beforeTransaction(server);
      const current = options.coldCache ? null : clone(server);
      let result = updater(current); attempts.push({current: clone(current), next: clone(result)});
      if (result === undefined) return { committed: false, snapshot: { val: () => clone(server) } };
      if (current === null && result === null && server !== null) {
        const retry = clone(server); result = updater(retry); attempts.push({current: clone(retry), next: clone(result)});
        if (result === undefined) return { committed: false, snapshot: { val: () => clone(server) } };
      }
      writes.push({ path, value: clone(result), transaction: true, options: opts });
      server = clone(result);
      return { committed: true, snapshot: { val: () => clone(server) } };
    },
    update: async (path, patch) => {
      if (options.reject) throw new Error('network failure');
      writes.push({ path, patch: clone(patch) });
      for (const [subpath, value] of Object.entries(patch)) setAt(path + '/' + subpath, value);
    },
    set: async (path, value) => { writes.push({ path, value }); setAt(path, value); },
    remove: async path => { writes.push({ path, value: null }); setAt(path, null); },
    onValue: (path, callback, error) => {
      listeners.set(path, { callback, error });
      return () => listeners.delete(path);
    },
  };
  const context = vm.createContext({
    document: { getElementById: () => null },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    console: { error() {} }, setTimeout, clearTimeout,
    confirm: message => { confirmations.push(message); return options.confirm !== false; },
    alert: message => alerts.push(message),
    mockToast: message => messages.push(message), mockFirebase: firebase,
  });
  vm.runInContext(`${source}\nFB=mockFirebase; render=()=>{}; toast=mockToast;
    globalThis.app={state,changeSlotMinutes,planSlotMinutesChange,renamePerson,mergePerson,planPersonMerge,
      subscribeProject,addNewMemberToGroup,addExistingMemberToGroup,personLabel};`, context);
  const app = context.app;
  Object.assign(app.state, {
    pid: 'TEST', screen: 'project', config: clone(project.config), avail: clone(project.avail || {}),
    schedule: clone(project.schedule || {}), done: clone(project.done || {}), ignored: clone(project.ignored || {}),
  });
  return { ...app, writes, reads, messages, alerts, confirmations, attempts, listeners, storage, options, server: () => clone(server), removeProject: () => { server = null; } };
}
function intervalMinutes(project, type, id) {
  const size = project.config.slotMinutes;
  const out = [];
  for (const [slot, value] of Object.entries(project[type]?.[id] || {})) {
    if (!value) continue;
    const [date, time] = slot.split('|'), [hour, minute] = time.split(':').map(Number);
    for (let n = 0; n < size; n++) out.push(`${date}|${hour * 60 + minute + n}|${value}`);
  }
  return out.sort();
}

test('60 → 30 → 60 preserves every actual schedule and unavailable minute, including overnight locations', async () => {
  const before = fixture();
  const app = harness(before);
  assert.equal(await app.changeSlotMinutes(30), true);
  const half = app.server();
  assert.equal(half.config.slotMinutes, 30);
  assert.equal(app.writes.length, 1);
  assert.equal(app.writes[0].transaction, true);
  assert.equal(app.writes[0].options.applyLocally, false);
  for (const [type, id] of [['schedule', 'song'], ['avail', 'a'], ['avail', 'b']]) {
    assert.deepEqual(intervalMinutes(half, type, id), intervalMinutes(before, type, id));
  }
  assert.equal(half.schedule.song[key('28:30')], 'e');
  assert.deepEqual(half.done, before.done);
  assert.deepEqual(half.metadata, before.metadata);
  assert.match(app.confirmations[0], /합주 2칸 → 4칸/);
  assert.match(app.confirmations[0], /불가능 시간 2칸 → 4칸/);
  assert.equal(await app.changeSlotMinutes(60), true);
  assert.deepEqual(app.server(), before);
  assert.deepEqual(app.reads, ['projects/TEST', 'projects/TEST']);
});

test('30 → 60 refuses half-hour durations, half-hour offsets, and location changes without touching data', async () => {
  const cases = [
    { [key('10:00')]: true },
    { [key('10:30')]: true, [key('11:00')]: true },
    { [key('10:00')]: true, [key('10:30')]: 'e' },
  ];
  for (const schedule of cases) {
    const project = fixture(30); project.avail = {}; project.schedule = { song: schedule };
    const app = harness(project);
    assert.equal(await app.changeSlotMinutes(60), false);
    assert.deepEqual(app.server(), project);
    assert.equal(app.writes.length, 0);
    assert.equal(app.confirmations.length, 0);
    assert.match(app.alerts[0], /時間|시간을 보존할 수 없어/);
    assert.equal(app.state.cfgSlotBusy, false);
  }
  const project = fixture(30); project.schedule = {};
  const app = harness(project);
  assert.equal(await app.changeSlotMinutes(60), false);
  assert.match(app.alerts[0], /불가능 시간 민준/);
  assert.equal(app.writes.length, 0);
});

test('slot conversion reads server data, cancels cleanly, and aborts a concurrent edit', async () => {
  const cancel = harness(fixture(), { confirm: false });
  assert.equal(await cancel.changeSlotMinutes(30), false);
  assert.equal(cancel.writes.length, 0);
  const stale = harness(); stale.state.schedule = {}; stale.state.avail = {};
  assert.equal(await stale.changeSlotMinutes(30), true);
  assert.ok(stale.server().schedule.song[key('29:30')]);
  const raced = harness(fixture(), { beforeTransaction: server => { server.avail.b[key('14:00')] = true; } });
  assert.equal(await raced.changeSlotMinutes(30), false);
  assert.equal(raced.server().config.slotMinutes, 60);
  assert.ok(raced.server().avail.b[key('14:00')]);
  assert.equal(raced.writes.length, 0);
  assert.match(raced.messages.at(-1), /입력.*(?:변경|바꿨)/);
});

test('slot conversion failure leaves local and server schedule semantics unchanged', async () => {
  const before = fixture(), app = harness(before, { reject: true });
  assert.equal(await app.changeSlotMinutes(30), false);
  assert.deepEqual(app.server(), before);
  assert.equal(app.state.config.slotMinutes, 60);
  assert.equal(app.state.cfgSlotBusy, false);
  assert.match(app.messages.at(-1), /저장하지 못/);
});

test('explicit person merge unions both unavailable maps and all memberships atomically from fresh data', async () => {
  const before = fixture(), app = harness(before);
  app.state.avail = {}; app.state.done = {}; app.state.ignored = {}; app.state.me = 'a';
  assert.equal(await app.mergePerson('a', 'b'), true);
  const saved = app.server();
  assert.deepEqual(saved.avail.b, { [key('11:00')]: true, [key('12:00')]: true });
  assert.equal(saved.avail.a, undefined);
  assert.equal(saved.config.people.a, undefined);
  assert.deepEqual(saved.config.groups.g1.members, { b: true });
  assert.deepEqual(saved.config.groups.g2.members, { b: true });
  assert.deepEqual(saved.config.matrix.song, { b: true });
  assert.deepEqual(saved.done, { b: true });
  assert.deepEqual(saved.ignored, { b: true });
  assert.deepEqual(saved.schedule, before.schedule);
  assert.equal(app.writes.length, 1);
  assert.equal(app.state.me, 'b');
  assert.equal(app.storage.get('me_TEST'), 'b');
  assert.match(app.confirmations[0], /양쪽 불가능 시간 2칸/);
});

test('person merge cancels or fails without deleting either person or their availability', async () => {
  for (const options of [{ confirm: false }, { reject: true }]) {
    const before = fixture(), app = harness(before, options);
    assert.equal(await app.mergePerson('a', 'b'), false);
    assert.deepEqual(app.server(), before);
    assert.ok(app.state.config.people.a);
    assert.ok(app.state.avail.a[key('11:00')]);
  }
  const raced = harness(fixture(), { beforeTransaction: server => { server.avail.a[key('15:00')] = true; } });
  assert.equal(await raced.mergePerson('a', 'b'), false);
  assert.ok(raced.server().config.people.a);
  assert.ok(raced.server().avail.a[key('15:00')]);
});

test('renaming to an existing name keeps distinct people, availability, and metadata', async () => {
  const project = fixture(); project.config.people.a = { name: '다른 이름', ts: 1, note: 'preserve' };
  const app = harness(project);
  assert.equal(await app.renamePerson('a', '민준'), true);
  assert.deepEqual(Object.keys(app.server().config.people), ['a', 'b']);
  assert.deepEqual(app.server().avail, project.avail);
  assert.equal(app.server().config.people.a.note, 'preserve');
  assert.notEqual(app.personLabel('a'), app.personLabel('b'));
  assert.equal(app.confirmations.length, 0);
});

test('project subscription loads config and time data together without auto-merging names', () => {
  const project = fixture(), app = harness(project);
  app.subscribeProject('TEST');
  assert.equal(app.state.projectLoading, true);
  assert.equal(app.listeners.size, 1);
  app.listeners.get('projects/TEST').callback({ val: () => clone(project) });
  assert.equal(app.state.projectLoading, false);
  assert.equal(app.state.projectLoadError, false);
  assert.deepEqual(clone(app.state.avail), project.avail);
  assert.deepEqual(Object.keys(app.state.config.people), ['a', 'b']);
  assert.equal(app.writes.length, 0);
  app.listeners.get('projects/TEST').error(new Error('permission denied'));
  assert.equal(app.state.projectLoadError, true);
  app.listeners.get('projects/TEST').callback({ val: () => null });
  assert.equal(app.state.projectLoading, false);
  assert.equal(app.state.projectLoadError, false);
  assert.equal(app.state.config, null);
});

test('new member uses one atomic multi-path write and existing member reuse preserves identity', async () => {
  const project = fixture(), app = harness(project);
  const uid = app.addNewMemberToGroup('g1');
  assert.ok(uid);
  assert.equal(app.writes.length, 1);
  assert.equal(Object.keys(app.writes[0].patch).length, 2);
  assert.ok(app.server().config.people[uid]);
  assert.ok(app.server().config.groups.g1.members[uid]);
  assert.equal(await app.addExistingMemberToGroup('g1', 'b'), true);
  assert.deepEqual(app.server().avail, project.avail);
  assert.ok(app.server().config.groups.g1.members.b);
  assert.equal(Object.keys(app.server().config.people).length, 3);
});

test('slot conversion, member reuse, and explicit merge retry a cold-cache null against the existing project', async () => {
  for (const operation of ['conversion', 'reuse', 'merge']) {
    const before = fixture(), app = harness(before, { coldCache: true });
    app.state.me = 'a';
    const saved = operation === 'conversion' ? await app.changeSlotMinutes(30)
      : operation === 'reuse' ? await app.addExistingMemberToGroup('g1', 'b') : await app.mergePerson('a', 'b');
    assert.equal(saved, true);
    assert.equal(app.attempts.length, 2);
    assert.equal(app.attempts[0].current, null); assert.equal(app.attempts[0].next, null);
    assert.equal(app.writes.length, 1);
    assert.deepEqual(app.server().metadata, before.metadata);
    if (operation === 'conversion') {
      assert.equal(app.server().config.slotMinutes, 30);
      assert.deepEqual(intervalMinutes(app.server(), 'schedule', 'song'), intervalMinutes(before, 'schedule', 'song'));
      assert.deepEqual(intervalMinutes(app.server(), 'avail', 'a'), intervalMinutes(before, 'avail', 'a'));
    } else if (operation === 'reuse') {
      assert.ok(app.server().config.groups.g1.members.b);
      assert.deepEqual(app.server().config.people, before.config.people);
      assert.deepEqual(app.server().avail, before.avail);
    } else {
      assert.equal(app.server().config.people.a, undefined);
      assert.deepEqual(app.server().avail.b, { [key('11:00')]: true, [key('12:00')]: true });
      assert.equal(app.state.me, 'b');
    }
  }
});

test('conversion, member reuse, and merge leave a concurrently deleted project absent and preserve local state', async () => {
  for (const operation of ['conversion', 'reuse', 'merge']) {
    const before = fixture(), app = harness(before, { coldCache: true }); app.state.me = 'a';
    app.options.beforeTransaction = () => app.removeProject();
    const saved = operation === 'conversion' ? await app.changeSlotMinutes(30)
      : operation === 'reuse' ? await app.addExistingMemberToGroup('g1', 'b') : await app.mergePerson('a', 'b');
    assert.equal(saved, false);
    assert.equal(app.server(), null);
    for (const field of ['config', 'schedule', 'avail', 'done', 'ignored']) assert.deepEqual(clone(app.state[field]), before[field]);
    assert.equal(app.state.me, 'a'); assert.equal(app.storage.get('me_TEST'), undefined);
    assert.equal(app.attempts.length, 1); assert.equal(app.attempts[0].next, null);
    assert.ok(app.messages.every(message => !/시간 단위를 변경했습니다|그룹에도 추가했습니다|보존하여 합쳤습니다/.test(message)));
  }
});
