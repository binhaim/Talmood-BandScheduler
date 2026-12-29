import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { SAMPLE_KEY, keyed } from './preview-server.mjs';

const ROOT = new URL('../', import.meta.url), read = file => readFileSync(new URL(file, ROOT), 'utf8');
const source = read('index.html').match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const OTHER = 'otherotherotherotherother2';

/* 주소와 이 기기에 남은 열쇠를 정해 두고 앱을 연다 */
function app(address, kept = '') {
  const storage = new Map(kept ? [['talendarKey', kept]] : []), url = new URL(address, 'https://site.example/app/'), moves = [], said = [];
  const location = { get search() { return url.search; }, get hash() { return url.hash; }, pathname: url.pathname, replace: to => moves.push(to), reload: () => moves.push('다시 읽기') };
  const context = vm.createContext({
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }, window: { matchMedia: () => ({ matches: true }) },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) }, location, setTimeout: () => 0, clearTimeout() {},
    said, console: { error() {} }, history: { state: null, replaceState: (_s, _t, to) => { url.href = new URL(to, url).href; } },
  });
  vm.runInContext(`${source}\nrender=()=>{};FB={ref:(_db,path='')=>path};toast=text=>said.push(text);globalThis.app={state,R,place,keyIn,pidIn,findKey,keyDenied,leaveGate,wErr,whyNot,key:()=>KEY};`, context);
  return { ...context.app, storage, moves, said, address: () => url.pathname + url.search + url.hash };
}

test('주소의 열쇠를 쓰고, 없으면 남아 있던 열쇠를 주소에 붙인다', () => {
  const first = app(`?k=${SAMPLE_KEY}#week/2026-09-07`); first.findKey();
  assert.equal(first.key(), SAMPLE_KEY); assert.equal(first.storage.get('talendarKey'), SAMPLE_KEY, '링크를 열자마자 나가도 다음에 열린다');
  for (const [address, now] of [['', `/app/?k=${SAMPLE_KEY}`], ['?p=AB-1_c#results', `/app/?p=AB-1_c&k=${SAMPLE_KEY}#results`], [`?k=${SAMPLE_KEY.slice(3)}#mine`, `/app/?k=${SAMPLE_KEY}#mine`]]) {
    const again = app(address, SAMPLE_KEY); again.findKey(); assert.equal(again.key(), SAMPLE_KEY); assert.equal(again.address(), now);
  }
  const both = app(`?k=${OTHER}`, SAMPLE_KEY); both.findKey(); assert.equal(both.key(), OTHER, '주소의 열쇠가 먼저다'); assert.equal(both.storage.get('talendarKey'), SAMPLE_KEY, '읽히는지 보기 전에는 기억하던 열쇠를 바꾸지 않는다');
  const guest = app('?guest', SAMPLE_KEY); guest.findKey(); assert.equal(guest.key(), '', '열쇠가 있는 기기에서도 게스트 화면을 볼 수 있다'); assert.equal(guest.storage.get('talendarKey'), SAMPLE_KEY); guest.leaveGate(); assert.deepEqual(guest.moves, []); assert.equal(guest.place('', SAMPLE_KEY), `/app/?k=${SAMPLE_KEY}`);
  const none = app('?p=AB1#results'); none.findKey(); assert.equal(none.key(), ''); assert.equal(none.address(), '/app/?p=AB1#results');
});

test('링크 뒤에 붙은 글자는 버리고, 잘리거나 긴 열쇠는 받지 않는다', () => {
  const { keyIn, pidIn } = app('');
  for (const tail of ['', '로', '.', ')', '#week', '&x=1', ' 여기', '%EB%A1%9C']) assert.equal(keyIn(`https://a.example/?p=X1&k=${SAMPLE_KEY}${tail}`), SAMPLE_KEY, tail);
  for (const text of [`?k=${SAMPLE_KEY}a`, `?k=${SAMPLE_KEY.slice(1)}`, `?key=${SAMPLE_KEY}`, `말 ${SAMPLE_KEY}`, '', null]) assert.equal(keyIn(text), '', String(text));
  assert.equal(keyIn(` ${SAMPLE_KEY}\n`), SAMPLE_KEY); assert.equal(pidIn(`?p=-OaB_9&k=${SAMPLE_KEY}`), '-OaB_9'); assert.equal(pidIn('?p=XJ1로'), 'XJ1');
});

test('모든 경로는 열쇠 아래에 있고, 앱 안의 주소에는 열쇠가 붙는다', () => {
  const x = app(`?k=${SAMPLE_KEY}`); x.findKey();
  assert.equal(x.R(), `b/${SAMPLE_KEY}`); assert.equal(x.R(''), `b/${SAMPLE_KEY}`); assert.equal(x.R('projects/P1/config'), `b/${SAMPLE_KEY}/projects/P1/config`); assert.equal(x.R('.info/connected'), '.info/connected');
  assert.equal(x.place(), `/app/?k=${SAMPLE_KEY}`); assert.equal(x.place('P1'), `/app/?p=P1&k=${SAMPLE_KEY}`);
  assert.doesNotMatch(source.replace(/const R=.*/, ''), /FB\.ref\(/, '경로는 R과 TOP으로만 만든다');
  for (const [, what] of source.replace(/TOP=p=>/, '').matchAll(/TOP\(([^)]*)\)/g)) assert.ok(['', 'p', "'guest'", "'open/who'", "'open/club'", "'open/play'", "'open/play/say'"].includes(what), `열쇠 밖의 자리: ${what}`);
  assert.doesNotMatch(source, /leave\(location/, '앱 안에서 옮겨 갈 때 열쇠를 떨어뜨리지 않는다');
  assert.equal(keyed('?p=P1#results', 'K'), '?p=P1&k=K#results'); assert.equal(keyed('#mine', 'K'), '?k=K#mine'); assert.equal(keyed('http://a/', 'K'), 'http://a/?k=K');
});

test('거절당한 열쇠: 다른 열쇠가 남아 있으면 그것으로 다시 열고, 아니면 지우고 링크를 물어본다', () => {
  const old = app(`?p=P1&k=${OTHER}#results`, SAMPLE_KEY); old.findKey(); old.keyDenied();
  assert.deepEqual(old.moves, [`/app/?p=P1&k=${SAMPLE_KEY}#results`]); assert.notEqual(old.state.screen, 'gate'); assert.equal(old.storage.get('talendarKey'), SAMPLE_KEY);
  for (const [address, kept] of [[`?k=${OTHER}`, OTHER], ['#mine', OTHER], [`?k=${OTHER}`, '']]) { const x = app(address, kept); x.findKey(); x.keyDenied(); assert.deepEqual([x.moves.length, x.state.screen, x.state.gate, x.storage.size], [0, 'gate', 'old', 0]); }
});

test('저장이 거절되면 네트워크를 탓하지 않고 새 링크를 찾아보게 한다', () => {
  const x = app(`?k=${SAMPLE_KEY}`); x.wErr({ code: 'PERMISSION_DENIED', message: 'PERMISSION_DENIED: Permission denied' }); x.wErr(new Error('disconnect'));
  assert.match(x.said[0], /새 링크/); assert.doesNotMatch(x.said[0], /네트워크/); assert.match(x.said[1], /네트워크/);
  assert.match(x.whyNot(new Error('permission_denied'), '다시 시도해 주세요'), /새 링크/, '한 번에 견주고 쓰는 저장은 거절될 때 까닭만 적혀 온다'); assert.equal(x.whyNot({ code: 'board-changed' }, '다시 시도해 주세요'), '다시 시도해 주세요');
  for (const line of source.split('\n')) if (/catch\(/.test(line) && /(저장하|삭제하|되돌리|옮기|비우)지 못했습니다/.test(line)) assert.match(line, /whyNot\(/, line.trim().slice(0, 90));
});

test('링크를 물어보는 사이에 다른 창에서 링크를 열었으면 이 창도 열고, 적던 일정이 있으면 그대로 둔다', () => {
  const x = app(''); x.findKey(); x.state.screen = 'gate'; x.leaveGate(); assert.deepEqual(x.moves, []);
  x.storage.set('talendarKey', SAMPLE_KEY); x.state.aggEdit = { title: '쓰던 일정' }; x.leaveGate(); assert.deepEqual(x.moves, [], '옮겨 적을 수 있게 화면에 남겨 둔다');
  x.state.aggEdit = null; x.leaveGate(); assert.deepEqual(x.moves, ['다시 읽기']);
  const slept = app(`?k=${OTHER}`, SAMPLE_KEY); slept.findKey(); slept.state.aggEdit = { title: '쓰던 일정' }; slept.keyDenied(); assert.deepEqual(slept.moves, []); assert.equal(slept.state.screen, 'gate'); assert.equal(slept.storage.get('talendarKey'), SAMPLE_KEY, '새 열쇠를 지우지 않는다');
  slept.state.aggEdit = null; slept.leaveGate(); assert.deepEqual(slept.moves, ['다시 읽기']);
});

test('데이터베이스 규칙은 열쇠 밖에 아무것도 열어 두지 않는다', () => {
  const { rules } = JSON.parse(read('database.rules.json')), READ = "root.child('keys').child($key).exists()", WRITE = "root.child('keys').child($key).val() === 'rw'";
  assert.deepEqual(Object.keys(rules), ['open', 'gate', 'guest', 'b']); assert.deepEqual(Object.keys(rules.b), ['$key'], 'keys와 b에는 규칙을 주지 않는다. 주면 열쇠가 모두 드러난다');
  /* 밖에서 읽히는 것은 게스트에게 보이는 사본과 게스트의 자리뿐이고, 사본은 열쇠를 아는 화면만 적는다. gate에는 열쇠가 적히므로 읽기를 열지 않는다 */
  assert.equal(rules.gate['.read'], undefined); assert.equal(rules.open['.read'], true); assert.match(rules.open['.write'], /^newData\.parent\(\)\.child\('b'\)\.child\(newData\.parent\(\)\.child\('gate'\)\.val\(\)\)\.child\('open'\)\.val\(\) === now && /);
  const shut = (node, path) => { for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object') { assert.equal(v['.write'], undefined, `${path}/${k}`); shut(v, `${path}/${k}`); } }; shut(rules.open, 'open'); assert.deepEqual(Object.keys(rules.open).sort(), ['$other', '.read', '.write', 'club', 'play', 'who']);
  const { '.read': open, ...nodes } = rules.b.$key; assert.equal(open, READ);
  const walk = (node, path) => { for (const [k, v] of Object.entries(node)) { if (k === '.read') assert.fail(`${path}: 읽기는 한 곳에서만 연다`); if (k === '.write') assert.ok(v === WRITE || v.startsWith(`${WRITE} && (`), `${path}: ${v}`); if (typeof v === 'object') walk(v, `${path}/${k}`); if (typeof v === 'string') assert.doesNotMatch(v, /root\.child\('(?!keys'|b')/, `${path}: 옛 경로를 본다`); } };
  /* 게스트가 먼저 잡은 바퀴벌레만은 밖을 본다 */
  walk(nodes, ''); assert.equal(rules.b.$key['.write'], undefined);
  /* 게스트가 적는 자리에는 정해진 칸만 있고, 딸린 값(.priority)으로 아무거나 넣지 못한다. 자리는 때를 새로 찍어야 고친다 */
  assert.deepEqual(Object.keys(rules.guest), ['.read', 'fx', 'bug', '$slot']); assert.match(rules.gate['.write'], /getPriority\(\) === null$/);
  for (const node of [rules.guest.fx, rules.guest.bug, rules.guest.$slot]) { assert.match(node['.write'], /newData\.child\('t'\)\.val\(\) === now/); assert.equal(node.$other['.validate'], false); for (const v of [node, ...Object.entries(node).filter(([k]) => !/^[.$]/.test(k)).map(([, v]) => v)]) assert.match(v['.validate'], /getPriority\(\) === null$/); }
});

test('저장소에는 진짜 열쇠가 없다', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(f => f && f !== 'node_modules' && f !== 'package-lock.json');
  assert.ok(files.includes('index.html'));
  for (const file of files) for (const [, key] of read(file).matchAll(/(?<![a-z2-7])k=([a-z2-7]{26})(?![a-z2-7])/g)) assert.ok([SAMPLE_KEY, OTHER].includes(key), `${file}에 열쇠처럼 보이는 것이 있다`);
});
