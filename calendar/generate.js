import { createHash } from "node:crypto";
import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  SITE_URL,
  activeProjectIds,
  buildMemberCalendar,
  buildMemberIntervals,
  buildMovedCalendar,
  listLinkedMembers,
  memberFeedKey,
} from "./calendar.js";

const DATABASE_URL = "https://talmood-timetable-default-rtdb.firebaseio.com";
/* 캘린더 주소가 열쇠에서 만든 폴더로 옮겨 갔다. 이 날까지는 예전 주소에 다시 연결하라는 안내를 남겨 둔다 */
const OLD_ADDRESS_UNTIL = "2027-03-01";

/* 데이터는 모두 b/<열쇠>/ 아래에 있다. 열쇠는 단톡방 링크의 k= 뒤에 있는 26글자이고, 링크를 통째로 넣어도 된다 */
export function keyIn(text) {
  return /(?:[?&]k=|^\s*)([a-z2-7]{26})(?![a-z2-7])/.exec(text || "")?.[1] || "";
}

/* 피드가 놓이는 폴더. 열쇠를 아는 화면(index.html의 findFeeds)만 같은 이름을 셈해 낼 수 있고, 이름에서 열쇠를 알아낼 수는 없다 */
export function feedFolder(key) {
  return createHash("sha256").update(`calendars/${key}`).digest("hex").slice(0, 32);
}

async function fetchJson(databaseUrl, path, fetchImpl) {
  const url = `${databaseUrl.replace(/\/$/, "")}/${path}.json`;
  const response = await fetchImpl(url, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    const error = new Error(`Firebase read failed (${response.status}): ${path}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

/* 못 읽거나 비어 있으면 그대로 실패시킨다. 이미 배포한 피드에서 일정이 사라지지 않게 한다 */
export async function loadScheduleData({ databaseUrl, fetchImpl = fetch }) {
  const [index, members, events] = await Promise.all([
    fetchJson(databaseUrl, "projectIndex", fetchImpl),
    fetchJson(databaseUrl, "members", fetchImpl),
    fetchJson(databaseUrl, "events", fetchImpl),
  ]);
  if (!index) throw new Error("projectIndex is empty: check that TALENDAR_KEY is the key in use");
  const entries = await Promise.all(
    activeProjectIds(index).map(async (pid) => {
      const [config, schedule] = await Promise.all([
        fetchJson(databaseUrl, `projects/${pid}/config`, fetchImpl),
        fetchJson(databaseUrl, `projects/${pid}/schedule`, fetchImpl),
      ]);
      return [pid, { config, schedule: schedule || {} }];
    }),
  );
  return { index, projects: Object.fromEntries(entries), members: members || {}, events: events || {} };
}

function memberFingerprint({ index, projects, members, events, member, fallbackDisplayName = "" }) {
  const selection = buildMemberIntervals({ index, projects, members, events, member });
  const payload = {
    displayName: selection.displayName || fallbackDisplayName,
    intervals: selection.intervals.map(({ pid, sid, start, end, ext, projectName, songName }) => ({
      pid,
      sid,
      start,
      end,
      ext,
      projectName,
      songName,
    })),
    ...(selection.events.length ? { events: selection.events } : {}),
  };
  return createHash("sha256").update(JSON.stringify(payload)).digest("base64url");
}

function retainedUpdatedAt(previousManifest, feedKey, fingerprint, now) {
  const previous = previousManifest?.feeds?.[feedKey];
  if (previous?.fingerprint === fingerprint && Number.isFinite(previous.updatedAt)) {
    return previous.updatedAt;
  }
  return Math.floor(now / 60000) * 60000;
}

function calendarMembers({ index, projects, members: roster, previousManifest }) {
  const members = new Map(
    listLinkedMembers({ index, projects, members: roster }).map(({ displayName }) => [
      memberFeedKey(displayName),
      displayName,
    ]),
  );
  for (const [feedKey, feed] of Object.entries(previousManifest?.feeds || {})) {
    const displayName = String(feed?.displayName || "").trim();
    if (/^[A-Za-z0-9_-]+$/.test(feedKey) && displayName && memberFeedKey(displayName) === feedKey) {
      if (!members.has(feedKey)) members.set(feedKey, displayName);
    }
  }
  return [...members.entries()].sort((a, b) => a[1].localeCompare(b[1], "ko") || a[0].localeCompare(b[0]));
}

/* 이전 배포본과 비교해 실제로 달라진 피드가 있는지. 이전 manifest를 못 읽었으면 바뀐 것으로 본다. */
export function feedsChanged(previousManifest, manifest) {
  const before = previousManifest?.feeds;
  const after = manifest?.feeds || {};
  if (!before || typeof before !== "object") return true;
  const beforeKeys = Object.keys(before).sort();
  const afterKeys = Object.keys(after).sort();
  if (beforeKeys.join("\n") !== afterKeys.join("\n")) return true;
  return afterKeys.some((key) => before[key]?.fingerprint !== after[key].fingerprint);
}

export async function generateCalendarFeeds({
  index,
  projects,
  members,
  events,
  outputDir,
  previousManifest = {},
  now = Date.now(),
  siteUrl = SITE_URL,
  folder = "",
}) {
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });

  const manifest = {
    version: 1,
    builtAt: new Date(now).toISOString(),
    feeds: {},
  };

  for (const [feedKey, displayName] of calendarMembers({ index, projects, members, previousManifest })) {
    const fingerprint = memberFingerprint({
      index,
      projects,
      members,
      events,
      member: displayName,
      fallbackDisplayName: displayName,
    });
    const updatedAt = retainedUpdatedAt(previousManifest, feedKey, fingerprint, now);
    const feedUrl = new URL(`calendars/${folder && `${folder}/`}${feedKey}.ics`, siteUrl).toString();
    const calendar = buildMemberCalendar({
      index,
      projects,
      members,
      events,
      member: displayName,
      feedUrl,
      generatedAt: updatedAt,
      fallbackDisplayName: displayName,
    });
    if (!calendar) continue;

    await writeFile(resolve(outputDir, `${feedKey}.ics`), calendar.body, "utf8");
    manifest.feeds[feedKey] = {
      displayName,
      fingerprint,
      updatedAt,
      eventCount: calendar.eventCount,
    };
  }

  await writeFile(resolve(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

/* 지금 배포되어 있는 피드의 목록. 이름이 들어 있어 주소를 기록에 남기지 않는다.
   옮겨 온 뒤 처음 한 번은 예전 자리의 목록을 이어받는다(moved) */
export async function fetchPreviousManifest(folder, { siteUrl = SITE_URL, fetchImpl = fetch } = {}) {
  for (const path of [`calendars/${folder}/manifest.json`, "calendars/manifest.json"]) {
    try {
      const response = await fetchImpl(new URL(`${path}?run=${Date.now()}`, siteUrl));
      if (response.ok) return { manifest: await response.json(), moved: !path.includes(folder) };
    } catch {
      console.log("Could not read the previous feed list.");
      break;
    }
  }
  return { manifest: {}, moved: false };
}

/* 예전 주소(calendars/<이름>.ics)를 구독하던 캘린더에 남기는 안내. 합주나 이름은 들어 있지 않다 */
export async function writeMovedNotices({ outputDir, feedKeys }) {
  const body = buildMovedCalendar({ until: OLD_ADDRESS_UNTIL });
  await Promise.all(feedKeys.map((feedKey) => writeFile(resolve(outputDir, `${feedKey}.ics`), body, "utf8")));
}

async function main() {
  const key = keyIn(process.env.TALENDAR_KEY);
  if (!key) throw new Error("TALENDAR_KEY is missing: put the link from the group chat in the repository secret");
  const outputDir = resolve(optionValue("--output") || "_site/calendars");
  const folder = feedFolder(key);
  const { manifest: previousManifest, moved } = await fetchPreviousManifest(folder);
  const data = await loadScheduleData({ databaseUrl: `${process.env.FIREBASE_DATABASE_URL || DATABASE_URL}/b/${key}` });
  const manifest = await generateCalendarFeeds({ ...data, outputDir: resolve(outputDir, folder), folder, previousManifest });
  if (Date.now() < Date.parse(OLD_ADDRESS_UNTIL)) await writeMovedNotices({ outputDir, feedKeys: Object.keys(manifest.feeds) });
  const changed = moved || feedsChanged(previousManifest, manifest);
  console.log(
    `Generated ${Object.keys(manifest.feeds).length} member calendar feeds (${changed ? "changed" : "no changes"}).`,
  );
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`, "utf8");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
