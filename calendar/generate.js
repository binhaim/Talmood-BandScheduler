import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  SITE_URL,
  activeProjectIds,
  buildMemberCalendar,
  buildMemberIntervals,
  listLinkedMembers,
  memberFeedKey,
} from "./calendar.js";

const DEFAULT_DATABASE_URL = "https://talmood-timetable-default-rtdb.firebaseio.com";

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

/* 명부와 일정은 database.rules.json을 올린 뒤에야 읽힌다. 권한이 없을 때만 비어 있는 것으로 보고,
   일시적인 장애는 그대로 실패시켜 이미 배포한 피드에서 일정이 사라지지 않게 한다. */
async function fetchOptional(databaseUrl, path, fetchImpl) {
  try {
    return (await fetchJson(databaseUrl, path, fetchImpl)) || {};
  } catch (error) {
    if (error.status === 401 || error.status === 403) return {};
    throw error;
  }
}

export async function loadScheduleData({
  databaseUrl = DEFAULT_DATABASE_URL,
  fetchImpl = fetch,
} = {}) {
  const [indexData, members, events] = await Promise.all([
    fetchJson(databaseUrl, "projectIndex", fetchImpl),
    fetchOptional(databaseUrl, "members", fetchImpl),
    fetchOptional(databaseUrl, "events", fetchImpl),
  ]);
  const index = indexData || {};
  const entries = await Promise.all(
    activeProjectIds(index).map(async (pid) => {
      const [config, schedule] = await Promise.all([
        fetchJson(databaseUrl, `projects/${pid}/config`, fetchImpl),
        fetchJson(databaseUrl, `projects/${pid}/schedule`, fetchImpl),
      ]);
      return [pid, { config, schedule: schedule || {} }];
    }),
  );
  return { index, projects: Object.fromEntries(entries), members, events };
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
    const feedUrl = new URL(`calendars/${feedKey}.ics`, siteUrl).toString();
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

async function readPreviousManifest(path) {
  if (!path) return {};
  try {
    return JSON.parse(await readFile(resolve(path), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

async function main() {
  const outputDir = resolve(optionValue("--output") || "_site/calendars");
  const previousManifest = await readPreviousManifest(optionValue("--previous"));
  const data = await loadScheduleData({ databaseUrl: process.env.FIREBASE_DATABASE_URL });
  const manifest = await generateCalendarFeeds({ ...data, outputDir, previousManifest });
  const changed = feedsChanged(previousManifest, manifest);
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
