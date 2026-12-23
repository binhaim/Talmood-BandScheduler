import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import ICAL from "ical.js";
import {
  buildMemberCalendar,
  buildMemberIntervals,
  listLinkedMembers,
  memberFeedKey,
  normalizeMemberName,
} from "./calendar.js";
import { feedFolder, feedsChanged, fetchPreviousManifest, generateCalendarFeeds, keyIn, loadScheduleData, writeMovedNotices } from "./generate.js";

const index = {
  ACTIVE1: { name: "첫 프로젝트", createdAt: 1 },
  ACTIVE2: { name: "둘째 프로젝트", createdAt: 2 },
  TRASHED: { name: "휴지통 프로젝트", trashedAt: 3 },
};

const projects = {
  ACTIVE1: {
    config: {
      name: "첫 프로젝트",
      slotMinutes: 60,
      people: {
        u1: { name: "김가람" },
        u2: { name: "다른 멤버" },
        idle: { name: "미연결 멤버" },
      },
      groups: { g1: { members: { u1: true, u2: true } } },
      songs: { s1: { name: "첫 곡" }, s2: { name: "다른 곡" } },
      matrix: { s1: { u1: true }, s2: { u2: true } },
    },
    schedule: {
      s1: {
        "2026-08-13|13:00": true,
        "2026-08-13|14:00": true,
        "2026-08-13|18:00": "e",
      },
      s2: { "2026-08-13|16:00": true },
    },
  },
  ACTIVE2: {
    config: {
      name: "둘째 프로젝트",
      slotMinutes: 30,
      people: { another: { name: "김가람" } },
      groups: { g2: { members: { another: true } } },
      songs: { late: { name: "심야 곡" } },
      matrix: { late: { another: true } },
    },
    schedule: { late: { "2026-08-13|25:00": true, "2026-08-13|25:30": true } },
  },
  TRASHED: {
    config: {
      name: "휴지통 프로젝트",
      people: { u1: { name: "김가람" } },
      songs: { gone: { name: "삭제된 곡" } },
      matrix: { gone: { u1: true } },
    },
    schedule: { gone: { "2026-08-13|12:00": true } },
  },
};

test("normalizes member names without exposing case differences", () => {
  assert.equal(normalizeMemberName("  김가람  "), "김가람");
  assert.equal(normalizeMemberName("ALICE"), "alice");
  assert.equal(memberFeedKey(" ALICE "), "YWxpY2U");
  assert.match(memberFeedKey("김가람"), /^[A-Za-z0-9_-]+$/);
});

test("lists only linked members from active projects", () => {
  assert.deepEqual(
    listLinkedMembers({ index, projects }).map((member) => member.displayName),
    ["김가람", "다른 멤버"],
  );
});

test("collects only the selected member's active-project intervals", () => {
  const result = buildMemberIntervals({ index, projects, member: "김가람" });
  assert.equal(result.memberFound, true);
  assert.equal(result.displayName, "김가람");
  assert.equal(result.intervals.length, 3);
  assert.deepEqual(
    result.intervals.map((event) => [event.songName, event.ext, event.end - event.start]),
    [
      ["첫 곡", false, 2 * 60 * 60 * 1000],
      ["첫 곡", true, 60 * 60 * 1000],
      ["심야 곡", false, 60 * 60 * 1000],
    ],
  );
  assert.equal(result.intervals.some((event) => event.songName === "삭제된 곡"), false);
  assert.equal(result.intervals.some((event) => event.songName === "다른 곡"), false);
});

test("generates a parseable UTC subscription calendar", () => {
  const result = buildMemberCalendar({
    index,
    projects,
    member: "김가람",
    feedUrl: "https://example.com/memberCalendar?member=%EA%B9%80%ED%98%9C%EC%9B%90",
    generatedAt: Date.UTC(2026, 7, 12, 0, 0),
  });
  assert.ok(result);
  assert.equal(result.eventCount, 3);
  assert.doesNotMatch(result.body, /다른 멤버|미연결 멤버|삭제된 곡/);

  const calendar = new ICAL.Component(ICAL.parse(result.body));
  assert.equal(calendar.getFirstPropertyValue("x-wr-calname"), "김가람 전체 합주 시간표");
  const events = calendar.getAllSubcomponents("vevent").map((component) => new ICAL.Event(component));
  assert.equal(events.length, 3);
  assert.equal(events[0].summary, "첫 곡 · 첫 프로젝트");
  assert.equal(events[0].startDate.toJSDate().toISOString(), "2026-08-13T04:00:00.000Z");
  assert.equal(events[0].endDate.toJSDate().toISOString(), "2026-08-13T06:00:00.000Z");
  assert.equal(events[1].location, "외부");
  assert.equal(events[2].startDate.toJSDate().toISOString(), "2026-08-13T16:00:00.000Z");
  assert.match(result.body, /REFRESH-INTERVAL;VALUE=DURATION:PT1H/);
  assert.match(result.body, /X-PUBLISHED-TTL:PT1H/);
  const sequences = calendar.getAllSubcomponents("vevent").map((c) => c.getFirstPropertyValue("sequence"));
  assert.ok(sequences.every((s) => Number.isInteger(s) && s > 0));
});

test("SEQUENCE grows when the feed content changes", () => {
  const sequenceAt = (generatedAt) => {
    const { body } = buildMemberCalendar({
      index,
      projects,
      member: "김가람",
      feedUrl: "https://example.com/feed",
      generatedAt,
    });
    return new ICAL.Component(ICAL.parse(body)).getFirstSubcomponent("vevent").getFirstPropertyValue("sequence");
  };
  assert.ok(sequenceAt(Date.UTC(2026, 7, 12, 1, 5)) > sequenceAt(Date.UTC(2026, 7, 12, 1, 4)));
});

test("detects whether any member feed actually changed", () => {
  const base = { feeds: { a: { fingerprint: "1" }, b: { fingerprint: "2" } } };
  assert.equal(feedsChanged(base, structuredClone(base)), false);
  assert.equal(feedsChanged(base, { feeds: { a: { fingerprint: "1" }, b: { fingerprint: "3" } } }), true);
  assert.equal(feedsChanged(base, { feeds: { a: { fingerprint: "1" } } }), true);
  assert.equal(feedsChanged(base, { feeds: { ...base.feeds, c: { fingerprint: "4" } } }), true);
  assert.equal(feedsChanged({}, base), true, "previous manifest unavailable → deploy");
  assert.equal(feedsChanged(undefined, base), true);
});

test("returns an empty feed for a linked member with no assigned events", () => {
  const result = buildMemberCalendar({
    index: { ACTIVE1: index.ACTIVE1 },
    projects: {
      ACTIVE1: {
        ...projects.ACTIVE1,
        config: {
          ...projects.ACTIVE1.config,
          groups: { g1: { members: { idle: true } } },
        },
      },
    },
    member: "미연결 멤버",
    feedUrl: "https://example.com/feed.ics?member=idle",
    generatedAt: 0,
  });
  assert.ok(result);
  assert.equal(result.eventCount, 0);
});

test("returns null when the member does not exist in active projects", () => {
  assert.equal(
    buildMemberCalendar({ index, projects, member: "없는 사람", feedUrl: "https://example.com/feed" }),
    null,
  );
});

test("keeps unchanged feed metadata stable and advances it after schedule changes", async () => {
  const firstDir = await mkdtemp(join(tmpdir(), "talmood-feeds-first-"));
  const secondDir = await mkdtemp(join(tmpdir(), "talmood-feeds-second-"));
  const changedDir = await mkdtemp(join(tmpdir(), "talmood-feeds-changed-"));
  const emptyDir = await mkdtemp(join(tmpdir(), "talmood-feeds-empty-"));
  const firstNow = Date.UTC(2026, 7, 12, 1, 2, 45);
  const secondNow = Date.UTC(2026, 7, 12, 2, 3, 10);

  const first = await generateCalendarFeeds({ index, projects, outputDir: firstDir, now: firstNow });
  const key = memberFeedKey("김가람");
  const firstBody = await readFile(join(firstDir, `${key}.ics`), "utf8");
  assert.equal(Object.keys(first.feeds).length, 2);
  assert.equal(first.feeds[key].eventCount, 3);

  const second = await generateCalendarFeeds({
    index,
    projects,
    outputDir: secondDir,
    previousManifest: first,
    now: secondNow,
  });
  const secondBody = await readFile(join(secondDir, `${key}.ics`), "utf8");
  assert.equal(second.feeds[key].updatedAt, first.feeds[key].updatedAt);
  assert.equal(secondBody, firstBody);

  const changedProjects = structuredClone(projects);
  changedProjects.ACTIVE1.config.songs.s1.name = "수정된 첫 곡";
  const changed = await generateCalendarFeeds({
    index,
    projects: changedProjects,
    outputDir: changedDir,
    previousManifest: second,
    now: secondNow,
  });
  const changedBody = await readFile(join(changedDir, `${key}.ics`), "utf8");
  assert.equal(changed.feeds[key].updatedAt, Math.floor(secondNow / 60000) * 60000);
  assert.notEqual(changedBody, firstBody);
  assert.match(changedBody, /수정된 첫 곡/);

  const emptied = await generateCalendarFeeds({
    index: {},
    projects: {},
    outputDir: emptyDir,
    previousManifest: changed,
    now: secondNow + 60000,
  });
  const emptyBody = await readFile(join(emptyDir, `${key}.ics`), "utf8");
  const emptyCalendar = new ICAL.Component(ICAL.parse(emptyBody));
  assert.equal(emptied.feeds[key].displayName, "김가람");
  assert.equal(emptied.feeds[key].eventCount, 0);
  assert.equal(emptyCalendar.getFirstPropertyValue("x-wr-calname"), "김가람 전체 합주 시간표");
  assert.equal(emptyCalendar.getAllSubcomponents("vevent").length, 0);
});

const roster = {
  m1: { name: "김가람", tier: "main", gen: 42 },
  m2: { name: "다른 멤버", tier: "ob" },
  m3: { name: "새내기", tier: "train" },
};
const kst = (text) => Date.parse(`${text}:00+09:00`);
const events = {
  e1: { title: "운영진 회의", people: { m1: true, m2: true }, start: kst("2026-08-14T19:00"), end: kst("2026-08-14T20:30"), place: "ext", where: "학생회관 2층", note: "회비 결산" },
  e2: { title: "신입 환영회", people: { m3: true }, start: kst("2026-08-15T18:00"), end: kst("2026-08-15T20:00"), place: "room" },
  broken: { title: "시간이 없는 일정", people: { m1: true } },
};

test("adds named events only to the feeds of people who take part", () => {
  const build = (member) =>
    buildMemberCalendar({ index, projects, members: roster, events, member, feedUrl: "https://example.com/feed", generatedAt: Date.UTC(2026, 7, 12) });
  const mine = build("김가람");
  assert.equal(mine.eventCount, 4);
  assert.doesNotMatch(mine.body, /다른 멤버|신입 환영회|시간이 없는 일정/);
  const found = new ICAL.Component(ICAL.parse(mine.body))
    .getAllSubcomponents("vevent")
    .map((component) => new ICAL.Event(component))
    .find((event) => event.summary === "운영진 회의");
  assert.equal(found.uid, "event-e1@talmood.app");
  assert.equal(found.location, "학생회관 2층");
  assert.match(found.description, /회비 결산/);
  assert.equal(found.startDate.toJSDate().toISOString(), "2026-08-14T10:00:00.000Z");
  assert.equal(found.endDate.toJSDate().toISOString(), "2026-08-14T11:30:00.000Z");

  const newcomer = build("새내기");
  assert.equal(newcomer.displayName, "새내기", "a roster member needs no project to subscribe");
  assert.equal(newcomer.eventCount, 1);
  assert.match(newcomer.body, /LOCATION:동방/);
  assert.deepEqual(
    listLinkedMembers({ index, projects, members: roster }).map((member) => member.displayName),
    ["김가람", "다른 멤버", "새내기"],
  );
});

test("gathers one person who is written differently in each project", () => {
  const linked = structuredClone(projects);
  linked.ACTIVE2.config.people.another = { name: "42가람", mid: "m1" };
  const plain = buildMemberIntervals({ index, projects: linked, member: "김가람" });
  assert.deepEqual(plain.intervals.map((event) => event.songName), ["첫 곡", "첫 곡"], "names alone never merge people");
  for (const member of ["김가람", "42가람"]) {
    const result = buildMemberIntervals({ index, projects: linked, members: roster, events, member });
    assert.deepEqual(result.intervals.map((event) => event.songName), ["첫 곡", "첫 곡", "심야 곡"], member);
    assert.deepEqual(result.events.map((event) => event.title), ["운영진 회의"], member);
  }
});

test("a roster without events leaves every existing feed fingerprint unchanged", async () => {
  const dir = await mkdtemp(join(tmpdir(), "talmood-feeds-roster-"));
  const now = Date.UTC(2026, 7, 12);
  const before = await generateCalendarFeeds({ index, projects, outputDir: dir, now });
  const after = await generateCalendarFeeds({ index, projects, members: { m1: roster.m1, m2: roster.m2 }, events: {}, outputDir: dir, previousManifest: before, now: now + 600000 });
  assert.equal(feedsChanged(before, after), false);
  const added = await generateCalendarFeeds({ index, projects, members: roster, events, outputDir: dir, previousManifest: after, now: now + 1200000 });
  assert.equal(feedsChanged(after, added), true);
  const key = memberFeedKey("김가람");
  assert.notEqual(added.feeds[key].fingerprint, after.feeds[key].fingerprint);
});

const KEY = "samplesamplesamplesample22";

test("reads everything under the key and stops instead of publishing empty calendars", async () => {
  const load = (status, list = { ACTIVE1: index.ACTIVE1 }) => {
    const seen = [];
    return loadScheduleData({
      databaseUrl: `https://db.example/b/${KEY}`,
      fetchImpl: async (url) => {
        const path = new URL(url).pathname;
        seen.push(path);
        assert.ok(path.startsWith(`/b/${KEY}/`), path);
        if (/\/(members|events)\.json$/.test(path)) {
          return { ok: status === 200, status, json: async () => (path.endsWith("/members.json") ? roster : events) };
        }
        return { ok: true, status: 200, json: async () => (path.endsWith("/projectIndex.json") ? list : null) };
      },
    });
  };
  const loaded = await load(200);
  assert.deepEqual(loaded.members, roster);
  assert.deepEqual(loaded.events, events);
  await assert.rejects(load(401), /401/);
  await assert.rejects(load(503), /503/);
  await assert.rejects(load(200, null), /TALENDAR_KEY/);
});

test("takes the key from a whole link and refuses anything cut short", () => {
  for (const text of [KEY, `${KEY}\n`, `https://a.example/?k=${KEY}`, `https://a.example/?p=X1&k=${KEY}#week로`]) assert.equal(keyIn(text), KEY);
  for (const text of ["", undefined, KEY.slice(1), `${KEY}a`, `https://a.example/?k=${KEY.slice(0, 20)}`]) assert.equal(keyIn(text), "");
});

test("feeds live in a folder that only the key can name, the same one the page computes", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const source = html.match(/async function findFeeds\(\)\{[\s\S]*?\n\}/)[0];
  const folder = await new Function(`let KEY="${KEY}",FEEDS="";${source};return findFeeds().then(()=>FEEDS);`)();
  assert.equal(folder, feedFolder(KEY));
  assert.match(folder, /^[0-9a-f]{32}$/);
  const dir = await mkdtemp(join(tmpdir(), "talmood-feeds-folder-"));
  const manifest = await generateCalendarFeeds({ index, projects, outputDir: join(dir, folder), folder, now: Date.UTC(2026, 7, 12) });
  const [first] = Object.keys(manifest.feeds);
  const body = await readFile(join(dir, folder, `${first}.ics`), "utf8");
  assert.match(body.replace(/\r\n /g, ""), new RegExp(`calendars/${folder}/${first}\\.ics`));
  assert.ok(!body.includes(KEY), "the key never reaches a calendar file");
  await writeMovedNotices({ outputDir: dir, feedKeys: Object.keys(manifest.feeds) });
  assert.deepEqual((await readdir(dir)).sort(), [folder, ...Object.keys(manifest.feeds).map((key) => `${key}.ics`)].sort());
  const notice = await readFile(join(dir, `${first}.ics`), "utf8");
  const [event, ...rest] = new ICAL.Component(ICAL.parse(notice)).getAllSubcomponents("vevent");
  assert.equal(rest.length, 0);
  assert.match(event.getFirstPropertyValue("summary"), /다시 연결/);
  assert.ok(event.getFirstPropertyValue("dtstart").isDate);
  assert.doesNotMatch(notice, /김가람|첫 곡|첫 프로젝트/);
});

test("carries the old feed list over once, and starts afresh when nothing can be read", async () => {
  const folder = feedFolder(KEY);
  const site = (files) => async (url) => {
    const path = new URL(url).pathname.replace(/^\//, "");
    if (files === null) throw new Error("offline");
    return { ok: path in files, status: path in files ? 200 : 404, json: async () => files[path] };
  };
  const read = (files) => fetchPreviousManifest(folder, { siteUrl: "https://site.example/", fetchImpl: site(files) });
  const old = { feeds: { a: 1 } };
  const now = { feeds: { b: 2 } };
  assert.deepEqual(await read({ "calendars/manifest.json": old }), { manifest: old, moved: true });
  assert.deepEqual(await read({ "calendars/manifest.json": old, [`calendars/${folder}/manifest.json`]: now }), { manifest: now, moved: false });
  assert.deepEqual(await read({}), { manifest: {}, moved: false });
  assert.deepEqual(await read(null), { manifest: {}, moved: false });
});
