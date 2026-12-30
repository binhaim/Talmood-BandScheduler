// 화면을 확인할 때 쓰는 가상의 밴드. 실제 사람, 곡과 관계없다.
import { STARTERS, TEMPLATES, formatArt, formatLook } from '../play-art.js';
const pad = n => String(n).padStart(2, '0');
const time = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (date, days) => { const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + days); return iso(d); };
const range = (from, to) => { const out = []; for (let d = from; d <= to; d = shift(d, 1)) out.push(d); return out; };
export const mondayOf = date => shift(date, -(new Date(`${date}T00:00:00`).getDay() + 6) % 7);

// 이름, 구분, 기수, 세션
const PEOPLE = {
  ga: ['가람', 'main', 42, 'v'], na: ['나래', 'main', 42, 'g'], da: ['다온결', 'main', 42, 'b'], ra: ['라온', 'main', 42, 'd'], ma: ['마루', 'main', 42, 'k'],
  bo: ['보라별', 'main', 42, 'v'], sa: ['새미', 'ob', 41, 'g'], ar: ['아라솔', 'ob', 41, 'v'], ha: ['하늘샘', 'ob', 40, 'g'], id: ['이든찬', 'main', 42, 'd'],
  sw: ['서우빛', 'train', 43, 'b'], yn: ['유나래', 'train', 43, 'k'], jh: ['지호담', 'train', 43, 'g'], ch: ['차오름', 'train', 43, 'd'], ta: ['타래', 'train', 43, 'v'],
};
// 매주 안 되는 시간. 요일(1=월): [시작, 끝] 분
const BUSY = {
  ga: { 1: [[540, 900]], 3: [[540, 900]], 5: [[840, 1080]] }, na: { 2: [[600, 1020]], 4: [[600, 1020]] }, da: { 1: [[780, 1080]], 2: [[1140, 1380]], 3: [[780, 1080]] },
  ra: { 1: [[1080, 1260]], 4: [[1080, 1260]], 6: [[600, 960]] }, ma: { 2: [[540, 780]], 3: [[1080, 1260]], 5: [[540, 780]] }, bo: { 1: [[600, 840]], 5: [[1080, 1320]] },
  sa: { 3: [[600, 960]], 0: [[540, 1080]] }, ar: { 2: [[780, 1080]], 4: [[780, 1080]] }, ha: { 1: [[540, 720]], 2: [[540, 720]], 3: [[540, 720]] },
  id: { 5: [[1140, 1380]], 6: [[1140, 1380]] }, sw: { 1: [[900, 1140]], 4: [[900, 1140]] }, yn: { 3: [[1140, 1380]], 6: [[540, 840]] }, jh: { 2: [[1080, 1260]], 0: [[540, 840]] },
};
const NIGHT = [1560, 1980];

function availability(uid, config) {
  const out = {};
  for (const date of range(config.startDate, config.endDate)) {
    const busy = [...(BUSY[uid]?.[new Date(`${date}T00:00:00`).getDay()] || []), ...(['ra', 'id', 'jh', 'ga'].includes(uid) ? [] : [NIGHT])];
    for (let m = config.startHour * 60; m < config.endHour * 60; m += config.slotMinutes)
      if (busy.some(([a, b]) => m >= a && m < b)) out[`${date}|${time(m)}`] = true;
  }
  return out;
}
/* 사람마다 한 벌인 안 되는 시간. 날짜마다 30분 48칸을 16진수 12글자로 */
function awayDays(uid, from, to) {
  const out = {}, open = ['ra', 'id', 'jh', 'ga'].includes(uid), weekday = d => new Date(`${d}T00:00:00`).getDay();
  for (const date of range(from, to)) {
    const busy = [...(BUSY[uid]?.[weekday(date)] || []), ...(open ? [] : [[NIGHT[0] - 1440, NIGHT[1] - 1440]])];
    const bits = Array.from({ length: 48 }, (_, i) => (busy.some(([a, b]) => i * 30 >= a && i * 30 < b) ? 1 : 0));
    if (bits.includes(1)) out[date] = Array.from({ length: 12 }, (_, j) => parseInt(bits.slice(j * 4, j * 4 + 4).join(''), 2).toString(16)).join('');
  }
  return out;
}
function project(name, startDate, endDate, startHour, endHour, groups, songs, locked = false) {
  const people = {}, g = {}, s = {}, matrix = {}; let ts = 1;
  for (const [gid, [label, members]] of Object.entries(groups)) {
    g[gid] = { name: label, members: Object.fromEntries(members.map(u => [u, true])), ts: ts++ };
    for (const u of members) people[u] ??= { name: PEOPLE[u][0], ts: ts++ };
  }
  for (const [sid, [label, gid, members]] of Object.entries(songs)) {
    s[sid] = { name: label, gid, ts: ts++ };
    matrix[sid] = Object.fromEntries(members.map(u => [u, true]));
  }
  return { name, startDate, endDate, startHour, endHour, slotMinutes: 30, locked, people, groups: g, songs: s, matrix };
}
const slots = (...blocks) => Object.fromEntries(blocks.flatMap(([date, from, to, value = true]) => {
  const out = []; for (let m = from; m < to; m += 30) out.push([`${date}|${time(m)}`, value]); return out;
}));
const practice = (name, from, to) => Object.fromEntries(Array.from({ length: (to - from) / 30 }, (_, i) => [time(from + i * 30), { [name]: 1 }]));

/* 놀이터에 올라가 있는 사람과 물건. 자리는 '가로,세로,보는 쪽,하는 일,뛴 횟수' */
const PLAY = { ga: [3, '196,128,r,play,0'], na: [0, '118,124,r,play,0'], da: [1, '276,124,l,play,0'], ra: [8, '226,112,l,play,0'], bo: [6, '88,186,r,idle,0'], ha: [5, '312,190,l,cheer,0'], id: [9, '150,212,r,idle,0'], sw: [4, '262,214,l,sit,0'], yn: [7, '206,186,r,idle,0'] };
/* 소개글. 적지 않은 사람이 반쯤이고, ra는 길게 적었다. bo와 ha는 칸이 여섯이던 때에 적은 그대로다 */
const INTRO = {
  na: { text: '기타 솔로는 짧을수록 좋습니다.\n잔향이 많은 드림팝을 자주 듣고, 합주 끝나고 먹는 떡볶이를 좋아합니다.' }, da: { text: '베이스는 작년 봄에 시작했습니다' },
  bo: { line: '노래방에서는 노래를 안 합니다', music: '90년대 발라드', song: '고음이 없는 곡', food: '콩국수', now: '새벽 달리기, 필름 카메라', tmi: '목이 쉬면 말이 많아집니다' }, ha: { line: '졸업했지만 합주는 계속합니다', food: '학교 앞 순두부찌개' },
  ra: { text: ['드럼 의자에 앉으면 말이 없어지지만 내려오면 제일 시끄러운 사람입니다. 박자가 흔들리면 눈으로 말해 주세요.', '심벌이 길게 남는 느린 록과 브라스가 나오는 펑크를 번갈아 듣습니다. 비 오는 날에는 종일 재즈만 듣습니다. 처음에는 조용하다가 마지막 후렴에서 다 같이 터지는 곡이면 무엇이든 좋습니다.', '합주 끝나고 먹는 매운 라면과 김밥, 여름에는 콩국수, 겨울에는 붕어빵입니다. 민트만 빼면 다 잘 먹습니다. 집에서 두부 만들기와 동네 뒷산 걷기에 빠졌고, 요즘은 헌책방을 다니며 오래된 악보를 찾아보고 있습니다.', '스틱을 다섯 벌 가지고 다니는데 쓰는 것은 늘 한 벌입니다. 나머지 네 벌은 필요한 분께 그냥 빌려드립니다. 무대 뒤에서는 늘 물과 수건을 넉넉히 챙겨 두니, 급하면 말없이 가져가도 괜찮습니다. 새로 들어온 분들은 언제든 드럼 자리에 앉아 보세요. 처음 두드리는 소리가 제일 재미있습니다.'].join('\n\n') },
  id: { text: '빠른 곡이면 다 좋습니다' }, sw: { text: '43기 막내입니다. 잘 부탁드립니다!\n게임 음악과 초코우유를 좋아합니다.' },
};
/* 냉동 창고. 이름은 모두 겨울에 나오는 낱말이다. 이름을 모르는 자리, 세션을 모르거나 둘인 사람, 지금 명부에 있어서 나와 있는 사람(하늘샘, 아라솔), 명부의 사람과 이름만 같은 다른 기수(7기 가람)가 섞여 있다 */
const COLD = '고드름 눈송이 살얼음 함박눈 진눈깨비 싸락눈 얼음골 눈보라 설인 빙하 성에꽃 동장군 꽃샘 입김 손난로 털모자 장갑 목도리 썰매 이글루 펭귄 북극곰 바다표범 순록 팥빙수 슬러시 냉면 동치미 수정과 식혜 붕어빵 군고구마 호빵 어묵 화롯불 온돌 아랫목 담요 솜이불 겨울밤 새벽별 첫눈 눈사람 눈싸움 스키 난로 유자차 코코아 귤껍질 까치밥'.split(' ');
export function frozenPeople() {
  const out = {}, parts = ['G', 'B', 'D', 'V', 'K', 'G', 'V', 'B', 'D']; let n = 0;
  for (let gen = 1; gen <= 43; gen++) for (let i = 0; i < 4 + gen * 7 % 6; i++, n++) out[`i${String(gen).padStart(2, '0')}${String(i).padStart(2, '0')}`] = { gen, part: parts[i % 9], ...(n % 6 === 4 ? {} : { name: COLD[n * 7 % COLD.length] }) };
  delete out.i0201.part; out.i0302.part = 'V/G'; out.i2501.part = 'E'; Object.assign(out.i0700, { name: '가람', part: 'V' }); Object.assign(out.i4000, { name: '하늘샘', part: 'G', mid: 'm_ha' }); Object.assign(out.i4100, { name: '아라솔', part: 'V' });
  out.i4301.text = '봄이 오면 깨워 주세요.\n그때까지 앰프는 끄지 말아 주세요.'; out.i4200.text = '합주실 열쇠를 가지고 얼었습니다'; out.i0100.text = '첫 공연의 첫 곡을 친 사람입니다'; return out;
}
function playground(now) {
  const put = o => Object.fromEntries(Object.entries(PLAY).map(([id, v]) => [`m_${id}`, o(v, id)]));
  return {
    looks: put(([i]) => formatLook(TEMPLATES[i].look)), at: put(([, at]) => at), say: { m_na: { text: '소리 질러!', ts: now } }, intro: Object.fromEntries(Object.entries(INTRO).map(([id, v]) => [`m_${id}`, v])), ice: frozenPeople(), show: { song: 'rock' }, best: { rock: { m_na: '142,64,guitar,2,' + now, m_ra: '440,120,drum,5,' + now } },
    art: { a_sofa01: { kind: 'prop', name: '소파', by: 'm_na', px: formatArt(STARTERS[0].art), ts: 1 }, a_dog001: { kind: 'prop', name: '강아지', by: 'm_ga', px: formatArt(STARTERS[6].art), ts: 2 } }, put: { a_sofa01: '344,206,l' },
  };
}

/* today가 있는 주의 월요일을 첫 주로 하는 데이터 */
export function sampleData(today = iso(new Date())) {
  const w = mondayOf(today), day = n => shift(w, n), at = (n, minutes) => new Date(`${day(n)}T00:00:00`).getTime() + minutes * 60000;
  const winter = project('겨울 정기공연', w, day(20), 9, 33, { g1: ['1부', ['ga', 'na', 'da', 'ra', 'ma', 'ha']], g2: ['2부', ['bo', 'sa', 'ar', 'id', 'sw', 'yn', 'jh']] }, {
    s1: ['새벽 세 시', 'g1', ['ga', 'na', 'da', 'ra']], s2: ['파란 우산', 'g1', ['ga', 'ha', 'da', 'ra', 'ma']], s3: ['Highway 9', 'g1', ['na', 'ha', 'da', 'ra']], s4: ['유성', 'g1', ['ga', 'na', 'ma', 'ra']],
    s5: ['종이비행기', 'g2', ['bo', 'jh', 'sw', 'id']], s6: ['Good Noise', 'g2', ['bo', 'sa', 'sw', 'id', 'yn']], s7: ['여름의 끝', 'g2', ['ar', 'jh', 'sa', 'id']], s8: ['막차', 'g2', ['ar', 'sa', 'sw', 'id', 'yn']],
  });
  const rookie = project('신입 발표회', day(2), day(13), 9, 33, { g1: ['그룹 1', ['ga', 'ra', 'sw', 'yn', 'jh']] }, {
    t1: ['첫 무대', 'g1', ['ga', 'jh', 'sw', 'ra']], t2: ['오르막길 위', 'g1', ['ga', 'jh', 'yn', 'ra']], t3: ['Signal', 'g1', ['jh', 'sw', 'yn']],
  });
  const street = project('연말 버스킹', w, day(8), 0, 24, { g1: ['그룹 1', ['bo', 'na', 'da', 'id']] }, {
    b1: ['모닥불', 'g1', ['bo', 'na', 'da', 'id']], b2: ['눈 오는 거리', 'g1', ['bo', 'na', 'id']],
  }, true);
  const listed = Object.keys(PEOPLE).filter(id => id !== 'jh');   // 지호담은 명부에 없어 프로젝트 안에 적는다
  const avail = config => (config.people.jh ? { jh: availability('jh', config) } : {});
  const winterAvail = avail(winter), rookieAvail = avail(rookie);
  rookieAvail.ga = slots([day(3), 1080, 1260], [day(5), 840, 1020]);   // 예전에 신입 발표회에만 적은 시간
  const done = (...ids) => Object.fromEntries(ids.map(u => [u, true]));
  return {
    projectIndex: { WINTER: { name: winter.name, createdAt: 3 }, ROOKIE: { name: rookie.name, createdAt: 2 }, STREET: { name: street.name, createdAt: 1 }, OLD: { name: '지난 봄 공연', createdAt: 0, trashedAt: 5 } },
    projects: {
      WINTER: { config: winter, avail: winterAvail, done: done('ga', 'na', 'da', 'ra', 'ma', 'ha', 'bo', 'ar', 'id', 'sw'), schedule: {
        s1: slots([day(0), 1290, 1410], [day(5), 1080, 1200]), s2: slots([day(1), 1380, 1500], [day(8), 1380, 1500]), s3: slots([day(3), 1290, 1410], [day(10), 1290, 1410]), s4: slots([day(5), 1200, 1320]),
        s5: slots([day(1), 1500, 1560]), s6: slots([day(6), 1080, 1200]), s7: slots([day(2), 1200, 1320, 'e']) } },
      ROOKIE: { config: rookie, avail: rookieAvail, done: done('ga', 'ra', 'jh'), schedule: { t1: slots([day(3), 1410, 1530]), t2: slots([day(6), 1200, 1320]), t3: slots([day(9), 1200, 1320]) } },
      STREET: { config: street, avail: avail(street), done: done('bo', 'na', 'da', 'id'), schedule: { b1: slots([day(2), 1080, 1200]), b2: slots([day(5), 960, 1050, 'e']) } },
      OLD: { config: project('지난 봄 공연', shift(w, -200), shift(w, -190), 9, 33, { g1: ['그룹 1', ['ga']] }, { o1: ['봄비', 'g1', ['ga']] }) },
    },
    roomBoard: {
      [day(0)]: { d: practice('라온', 960, 1050), v: practice('보라별', 1140, 1200) }, [day(2)]: { g: practice('나래', 780, 900), k: practice('유나래', 1380, 1440) },
      [day(4)]: { d: practice('이든찬', 1200, 1320), b: practice('서우빛', 1230, 1320), g: practice('바람결', 1260, 1320) },
    },
    members: Object.fromEntries(listed.map((id, i) => { const [name, tier, gen, part] = PEOPLE[id]; return [`m_${id}`, { name, tier, gen, part, ts: i + 1 }]; })),
    away: Object.fromEntries(listed.filter(id => !['sa', 'ta', 'ch'].includes(id)).map(id => [`m_${id}`, awayDays(id, day(-7), day(41))])),
    events: { e1: { title: '운영진 회의', people: { m_ga: true, m_bo: true, m_id: true }, start: at(3, 1140), end: at(3, 1200), place: 'ext', where: '학생회관 2층', ts: 1 }, e2: { title: '43기 오리엔테이션', people: { m_sw: true, m_yn: true, m_ch: true, m_ta: true }, start: at(4, 1080), end: at(4, 1200), place: 'room', ts: 2 } },
    play: playground(new Date(`${today}T00:01:00`).getTime()),
    whiteboard: { posts: { p1: { name: '마루', text: '키보드 페달은 앰프 뒤에 있어요', color: 'butter', createdAt: at(0, 700) }, p2: { name: '라온', text: '드럼 스틱 두고 가신 분 찾아가세요', color: 'mint', createdAt: at(1, 900) }, p3: { name: '', text: '수요일 저녁에 베이스 줄 교체합니다. 앰프 쓰실 분은 그 전에 써 주세요.', color: 'lilac', createdAt: at(1, 1300) } } },
  };
}
