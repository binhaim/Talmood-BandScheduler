import ical, {
  ICalCalendarMethod,
  ICalEventBusyStatus,
  ICalEventStatus,
} from "ical-generator";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/* 캘린더 앱이 "이 피드를 다시 읽을 주기"로 참고하는 값. Google은 무시하지만 Outlook 등은 따른다. */
const FEED_TTL_SECONDS = 60 * 60;
/* SEQUENCE 기준점 — 피드가 바뀔 때마다 증가하는 정수(분 단위)로 써서, 같은 UID의 시간·제목 변경을 캘린더가 덮어쓰게 한다 */
const SEQUENCE_EPOCH_MS = Date.UTC(2024, 0, 1);
const SLOT_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})\|(\d{1,2}):(\d{2})$/;

export const SITE_URL = "https://binhaim.github.io/Talmood-BandScheduler/";

export function normalizeMemberName(value) {
  return String(value || "").normalize("NFC").trim().toLocaleLowerCase("ko-KR");
}

export function memberFeedKey(value) {
  return Buffer.from(normalizeMemberName(value), "utf8").toString("base64url");
}

function itemName(value) {
  return typeof value === "string" ? value : value?.name || "";
}

function normalizeSchedule(raw) {
  if (!raw || typeof raw !== "object") return {};
  const keys = Object.keys(raw);
  if (!keys.some((key) => SLOT_KEY_RE.test(key))) return raw;

  const normalized = {};
  for (const key of keys) {
    const sid = raw[key];
    if (typeof sid !== "string") continue;
    (normalized[sid] ||= {})[key] = true;
  }
  return normalized;
}

function linkedMemberIds(config) {
  const linked = new Set();
  for (const group of Object.values(config?.groups || {})) {
    for (const [uid, included] of Object.entries(group?.members || {})) {
      if (included) linked.add(uid);
    }
  }
  for (const members of Object.values(config?.matrix || {})) {
    for (const [uid, included] of Object.entries(members || {})) {
      if (included) linked.add(uid);
    }
  }
  return linked;
}

function slotStartMs(slotKey) {
  const match = SLOT_KEY_RE.exec(slotKey);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 47 || minute < 0 || minute > 59) {
    return null;
  }
  return Date.UTC(year, month - 1, day, hour, minute) - KST_OFFSET_MS;
}

function projectUrl(pid) {
  const url = new URL(SITE_URL);
  url.searchParams.set("p", pid);
  return url.toString();
}

/* 명부(members)에 있는 사람은 명부 id로, 아니면 이름으로 가린다. index.html의 personKey와 같은 규칙:
   명부에 직접 연결된 사람, 또는 명부에 그 이름이 한 명뿐인 사람만 명부 id로 본다. */
function personIdentity(members) {
  const idsByName = new Map();
  for (const [mid, person] of Object.entries(members || {})) {
    const key = normalizeMemberName(itemName(person));
    if (key) idsByName.set(key, [...(idsByName.get(key) || []), mid]);
  }
  return (person) => {
    const linked = typeof person === "object" && person?.mid;
    if (linked && members?.[linked]) return `#${linked}`;
    const key = normalizeMemberName(itemName(person));
    const same = idsByName.get(key) || [];
    return same.length === 1 ? `#${same[0]}` : key;
  };
}

export function activeProjectIds(index) {
  return Object.keys(index || {})
    .filter((pid) => index[pid] && !index[pid].trashedAt)
    .sort();
}

export function listLinkedMembers({ index, projects, members: roster }) {
  const members = new Map();
  for (const pid of activeProjectIds(index)) {
    const config = projects?.[pid]?.config;
    if (!config) continue;
    const people = config.people || {};
    for (const uid of linkedMemberIds(config)) {
      const displayName = itemName(people[uid]).trim();
      const key = normalizeMemberName(displayName);
      if (key && !members.has(key)) members.set(key, displayName);
    }
  }
  // 명부에 있으면 아직 곡이 없어도 미리 연동해 둘 수 있다
  for (const person of Object.values(roster || {})) {
    const displayName = itemName(person).trim();
    const key = normalizeMemberName(displayName);
    if (key && !members.has(key)) members.set(key, displayName);
  }
  return [...members.entries()]
    .map(([key, displayName]) => ({ key, displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "ko") || a.key.localeCompare(b.key));
}

export function buildMemberIntervals({ index, projects, members, events, member }) {
  const memberKey = normalizeMemberName(member);
  if (!memberKey) return { displayName: "", intervals: [], events: [], memberFound: false };

  const identify = personIdentity(members);
  const sameName = (person) => normalizeMemberName(itemName(person)) === memberKey;
  // 이 이름으로 불리는 사람. 프로젝트마다 다르게 적혔어도 명부에서 같은 사람이면 한 피드에 모은다
  const identities = new Set([identify(member)]);
  for (const pid of activeProjectIds(index)) {
    for (const person of Object.values(projects?.[pid]?.config?.people || {})) {
      if (sameName(person)) identities.add(identify(person));
    }
  }
  const isMember = (person) => sameName(person) || identities.has(identify(person));

  let displayName = "";
  const raw = [];

  for (const pid of activeProjectIds(index)) {
    const project = projects?.[pid];
    const config = project?.config;
    if (!config) continue;

    const people = config.people || {};
    for (const uid of linkedMemberIds(config)) {
      const name = itemName(people[uid]).trim();
      if (!displayName && normalizeMemberName(name) === memberKey) displayName = name;
    }

    const schedule = normalizeSchedule(project.schedule);
    const slotMinutes = Number(config.slotMinutes) > 0 ? Number(config.slotMinutes) : 60;
    const projectName = itemName(config.name).trim() || itemName(index[pid]?.name).trim() || pid;

    for (const [sid, slots] of Object.entries(schedule)) {
      if (!config.songs?.[sid] || !slots || typeof slots !== "object") continue;
      const attending = config.matrix?.[sid] || {};
      const includesMember = Object.keys(attending).some(
        (uid) => attending[uid] && isMember(people[uid]),
      );
      if (!includesMember) continue;

      const songName = itemName(config.songs[sid]).trim() || "활동";
      for (const [slotKey, value] of Object.entries(slots)) {
        if (!value) continue;
        const start = slotStartMs(slotKey);
        if (start === null) continue;
        raw.push({
          pid,
          sid,
          start,
          end: start + slotMinutes * 60 * 1000,
          ext: value === "e",
          projectName,
          songName,
        });
      }
    }
  }

  raw.sort((a, b) => a.start - b.start || a.pid.localeCompare(b.pid) || a.sid.localeCompare(b.sid));
  const intervals = [];
  const lastByActivity = new Map();
  for (const slot of raw) {
    const key = `${slot.pid}|${slot.sid}|${slot.ext ? "e" : "i"}`;
    const previous = lastByActivity.get(key);
    if (previous && slot.start <= previous.end) {
      previous.end = Math.max(previous.end, slot.end);
      continue;
    }
    const interval = { ...slot };
    intervals.push(interval);
    lastByActivity.set(key, interval);
  }

  if (!displayName) displayName = itemName(Object.values(members || {}).find(sameName)).trim();
  return {
    displayName,
    intervals,
    events: memberEvents({ members, events, isMember, identities }),
    memberFound: Boolean(displayName),
  };
}

/* 프로젝트와 상관없이 이름과 참여 인원만으로 잡은 일정 */
function memberEvents({ members, events, isMember, identities }) {
  const mine = (mid) => identities.has(`#${mid}`) || (members?.[mid] && isMember(members[mid]));
  return Object.entries(events || {})
    .filter(([, event]) => Number(event?.end) > Number(event?.start))
    .filter(([, event]) => Object.keys(event.people || {}).some((mid) => event.people[mid] && mine(mid)))
    .map(([eid, event]) => ({
      eid,
      start: Number(event.start),
      end: Number(event.end),
      ext: event.place !== "room",
      title: String(event.title || "").trim() || "일정",
      where: String(event.where || "").trim(),
      note: String(event.note || "").trim(),
    }))
    .sort((a, b) => a.start - b.start || a.eid.localeCompare(b.eid));
}

export function buildMemberCalendar({
  index,
  projects,
  members,
  events,
  member,
  feedUrl,
  generatedAt = Date.now(),
  fallbackDisplayName = "",
}) {
  const selection = buildMemberIntervals({ index, projects, members, events, member });
  const displayName = selection.displayName || String(fallbackDisplayName || "").trim();
  if (!displayName) return null;

  const calendarName = `${displayName} 전체 합주 시간표`;
  const generatedDate = new Date(generatedAt);
  const sequence = Math.max(0, Math.floor((generatedAt - SEQUENCE_EPOCH_MS) / 60000));
  const calendar = ical({
    name: calendarName,
    description: `Talmood 전체 프로젝트 중 ${displayName} 참여 일정`,
    prodId: { company: "Talmood", product: "BandScheduler", language: "KO" },
    method: ICalCalendarMethod.PUBLISH,
    scale: "GREGORIAN",
    ttl: FEED_TTL_SECONDS,
    source: feedUrl,
    url: feedUrl,
  });

  for (const interval of selection.intervals) {
    const url = projectUrl(interval.pid);
    calendar.createEvent({
      id: `all-${interval.pid}-${interval.sid}-${interval.start}@talmood.app`,
      start: new Date(interval.start),
      end: new Date(interval.end),
      stamp: generatedDate,
      lastModified: generatedDate,
      sequence,
      summary: `${interval.songName}${interval.ext ? " (외부)" : ""} · ${interval.projectName}`,
      description: `프로젝트: ${interval.projectName}\n구분: ${interval.ext ? "외부" : "동방"}\n일정 페이지: ${url}`,
      location: interval.ext ? "외부" : "동방",
      url,
      status: ICalEventStatus.CONFIRMED,
      busystatus: ICalEventBusyStatus.BUSY,
    });
  }

  for (const event of selection.events) {
    const place = event.where || (event.ext ? "외부" : "동방");
    calendar.createEvent({
      id: `event-${event.eid}@talmood.app`,   // 시각을 옮겨도 같은 일정으로 갱신된다
      start: new Date(event.start),
      end: new Date(event.end),
      stamp: generatedDate,
      lastModified: generatedDate,
      sequence,
      summary: event.title,
      description: [`장소: ${place}`, event.note && `메모: ${event.note}`, `일정 페이지: ${SITE_URL}`].filter(Boolean).join("\n"),
      location: place,
      url: SITE_URL,
      status: ICalEventStatus.CONFIRMED,
      busystatus: ICalEventBusyStatus.BUSY,
    });
  }

  return {
    body: calendar.toString(),
    calendarName,
    displayName,
    eventCount: selection.intervals.length + selection.events.length,
  };
}

/* 캘린더 주소가 바뀐 뒤 예전 주소에 남겨 두는 안내. 어느 주를 보아도 눈에 띄게 하루 종일짜리 하나를 오늘부터 두 달 놓는다 */
export function buildMovedCalendar(now = Date.now()) {
  const today = new Date(Math.floor((now + KST_OFFSET_MS) / DAY_MS) * DAY_MS);
  const calendar = ical({
    name: "합주 시간표 (주소가 바뀌었습니다)",
    prodId: { company: "Talmood", product: "BandScheduler", language: "KO" },
    method: ICalCalendarMethod.PUBLISH,
    ttl: FEED_TTL_SECONDS,
  });
  calendar.createEvent({
    id: "moved@talmood.app",
    allDay: true,
    start: today,
    end: new Date(today.getTime() + 60 * DAY_MS),
    stamp: today,
    sequence: Math.floor((today.getTime() - SEQUENCE_EPOCH_MS) / 60000),
    timezone: "UTC",
    summary: "합주 캘린더를 다시 연결해 주세요",
    description: "캘린더 주소가 바뀌어 이 캘린더에는 합주가 더 올라오지 않습니다. Talendar의 ‘내 캘린더와 연동’에서 다시 연결한 뒤 이 캘린더는 지워 주세요.",
    busystatus: ICalEventBusyStatus.FREE,
  });
  return calendar.toString();
}
