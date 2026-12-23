import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/new-key.mjs', import.meta.url)), OLD = 'samplesamplesamplesample22', OTHER = 'otherotherotherotherother2';
const DATA = { projectIndex: { P1: { name: '첫 공연' } }, members: { m1: { name: '가람' }, m2: { name: '나래' } }, away: { m1: { '2026-12-23': 'ffffffffffff' } } };

/* firebase와 gh 대신 쓰는 가짜 명령. 파일 하나가 데이터베이스이고, 부른 것을 차례로 적는다 */
const FAKE = `#!${process.execPath}
const fs = require('fs'), [, name, ...a] = process.argv, file = process.env.FAKE_STATE, s = JSON.parse(fs.readFileSync(file, 'utf8')), save = () => { fs.writeFileSync(file + '.new', JSON.stringify(s)); fs.renameSync(file + '.new', file); };   // 쓰는 도중에 읽히지 않게 한 번에 바꿔 놓는다
const gh = name.endsWith('gh'), call = [gh ? 'gh' : 'firebase', a[0], a[1], a[2] === '--data' ? a[3] : gh ? a[2] : ''].join(' ').trim(); s.calls.push(call); save();
if (process.env.FAKE_FAIL && new RegExp(process.env.FAKE_FAIL).test(call)) { console.error('offline'); process.exit(1); }
const at = (path, value) => { const keys = path.split('/').filter(Boolean), last = keys.pop(); let node = s.db; if (last === undefined) return node; for (const k of keys) node = node[k] ??= {}; if (value !== undefined) { if (value === null) delete node[last]; else node[last] = value; } return node[last] ?? null; };
const go = () => {
  if (gh) { if (a[0] === 'secret') s.secrets[a[2]] = fs.readFileSync(0, 'utf8'); }
  else if (a[0] === 'database:get') fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify(at(a[1])));
  else at(a[1], JSON.parse(a[2] === '--data' ? a[3] : fs.readFileSync(a[2], 'utf8')));
  save();
};
if (process.env.FAKE_SLOW && !s.slow && new RegExp(process.env.FAKE_SLOW).test(call)) { s.slow = true; save(); setTimeout(go, 20000); } else s.slow ? setTimeout(go, 300) : go();`;   // 처음 한 번은 아주 느리고, 그 뒤로는 조금씩 걸린다

function band(keys, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'talendar-key-')), state = join(dir, 'state.json'), kept = join(dir, 'kept/');
  for (const name of ['firebase', 'gh']) { writeFileSync(join(dir, name), FAKE); chmodSync(join(dir, name), 0o755); }
  writeFileSync(state, JSON.stringify({ db: { keys, b: Object.fromEntries(Object.keys(keys).map(k => [k, DATA])), ...extra }, secrets: { TALENDAR_KEY: OLD }, calls: [] }));
  const read = () => JSON.parse(readFileSync(state, 'utf8'));
  return {
    kept, read, link: () => /k=([a-z2-7]{26})\n$/.exec(readFileSync(kept + 'key', 'utf8'))?.[1],
    run: (args = [], env = {}, during) => new Promise(done => {
      const child = spawn(process.execPath, [TOOL, ...args], { detached: true, env: { ...process.env, NODE_OPTIONS: '', TALENDAR_DIR: kept, FIREBASE_CLI: join(dir, 'firebase'), GH_CLI: join(dir, 'gh'), FAKE_STATE: state, ...env } }); let text = '';
      for (const s of [child.stdout, child.stderr]) s.on('data', d => { text += d; }); child.on('close', code => done({ code, text })); during?.(child, read);
    }),
  };
}

/* 그 명령이 도는 동안 Ctrl+C를 누른다. npm으로 돌리면 한 번 눌러도 터미널과 npm에서 한 번씩, 두 번 온다. 급하면 여러 번 누르기도 한다 */
const ctrlC = (at, times = 1) => (child, read) => { const seen = new RegExp(at), press = () => { try { process.kill(-child.pid, 'SIGINT'); setTimeout(() => child.kill('SIGINT'), 40); } catch {} }, t = setInterval(() => { if (!read().calls.some(c => seen.test(c))) return; clearInterval(t); for (let i = 0; i < times; i++) setTimeout(press, i * 120); }, 50); };

test('데이터를 옮기고 새 링크를 알려 준 다음 옛 링크를 닫는다', async () => {
  const x = band({ [OLD]: 'rw' }), made = await x.run(), key = x.link(), s = x.read();
  assert.equal(made.code, 0, made.text); assert.notEqual(key, OLD); assert.match(made.text, new RegExp(`\\?k=${key}`)); assert.doesNotMatch(made.text, new RegExp(OLD));
  assert.deepEqual(s.db.keys, { [key]: 'rw' }); assert.deepEqual(s.db.b[key], DATA); assert.deepEqual(s.db.b[OLD], DATA); assert.deepEqual(s.secrets, { TALENDAR_KEY: key, TALENDAR_OLD_KEY: OLD });
  const order = s.calls.map(c => c.replaceAll(key, 'NEW').replaceAll(OLD, 'OLD')), steps = ['gh secret set TALENDAR_KEY', 'firebase database:set /keys/OLD "ro"', 'firebase database:get /b/OLD', 'firebase database:set /b/NEW', 'firebase database:set /keys/NEW "rw"', 'firebase database:set /keys/OLD null', 'gh workflow run deploy-pages.yml'].map(c => order.indexOf(c));
  assert.ok(!steps.includes(-1), order.join('\n')); assert.deepEqual(steps, [...steps].sort((a, b) => a - b), '저장을 멈추고, 옮기고, 새 링크를 연 다음에 옛 링크를 닫는다');
  assert.deepEqual(readdirSync(x.kept).map(f => f.replace(/\d{14}/, 'TIME')).sort(), ['backup-TIME.json', 'key']);
});

test('무엇이 잘못되든 쓰던 링크로 되돌아간다', async () => {
  const same = x => { const s = x.read(); assert.deepEqual(s.db.keys, { [OLD]: 'rw' }); assert.deepEqual(s.db.b[OLD], DATA); assert.equal(s.secrets.TALENDAR_KEY, OLD); };
  for (const [fail, why] of [['^gh secret set', '로그인이 풀려 있다'], [`^firebase database:set /keys/${OLD} "ro"`, '첫 단계'], ['^firebase database:set /b/', '옮기는 중'], ['^firebase database:set /keys/(?!sample).* "rw"', '새 열쇠를 여는 중']]) {
    const x = band({ [OLD]: 'rw' }), out = await x.run([], { FAKE_FAIL: fail }); assert.equal(out.code, 1, why); same(x);
    if (fail.startsWith('^gh')) assert.ok(!x.read().calls.some(c => c.includes('database:set')), '아무것도 바꾸기 전에 멈춘다'); else assert.match(out.text, /되돌렸습니다/, why);
  }
  for (const at of ['^firebase database:set /b/', '^gh secret set TALENDAR_KEY', `^firebase database:set /keys/${OLD} "ro"`]) {
    for (const times of [1, 3]) { const x = band({ [OLD]: 'rw' }), out = await x.run([], { FAKE_SLOW: at }, ctrlC(at, times)); same(x); assert.notEqual(out.code, 0); if (times === 1) { assert.equal(out.code, 1); assert.match(out.text, /멈췄습니다/); assert.match(out.text, /되돌렸습니다/, at); } }   // 여러 번 누르면 다 되돌리고 닫히는 순간에 끊길 수 있다
  }
});

test('새 링크를 연 뒤에 멈추면 되돌린다고 하지 않고, 다시 하라고 한다', async () => {
  const at = `^firebase database:set /keys/${OLD} null`, x = band({ [OLD]: 'rw' }), out = await x.run([], { FAKE_SLOW: at }, ctrlC(at)), key = x.link();
  assert.equal(out.code, 1); assert.match(out.text, new RegExp(`\\?k=${key}`)); assert.match(out.text, /옛 링크를 닫지 못했습니다/); assert.doesNotMatch(out.text, /되돌리는 중/); assert.deepEqual(x.read().db.keys, { [OLD]: 'ro', [key]: 'rw' });
  const again = await x.run(); assert.equal(again.code, 0, again.text); assert.equal(x.link(), key); assert.deepEqual(x.read().db.keys, { [key]: 'rw' });
});

test('어디서 멈췄든 다시 하면 이어지고, 닫힌 링크를 도로 열지 않는다', async () => {
  const x = band({ [OLD]: 'rw' }), out = await x.run([], { FAKE_FAIL: '^firebase database:set /(b/|keys/.* (null|"rw"))' });
  assert.equal(out.code, 1); assert.match(out.text, /다시 해 주세요/); assert.deepEqual(x.read().db.keys, { [OLD]: 'ro' });
  const again = await x.run(); assert.equal(again.code, 0, again.text); assert.deepEqual(x.read().db.keys, { [x.link()]: 'rw' });
  const z = band({ [OLD]: 'ro' }), shut = await z.run([], { FAKE_FAIL: '^gh secret set' }); assert.equal(shut.code, 1); assert.doesNotMatch(shut.text, /그대로입니다/); assert.deepEqual(z.read().db.keys, { [OLD]: 'rw' }, '지난번에 멈춘 채 보기만 되던 링크는 도로 연다');

  const y = band({ [OLD]: 'rw' }), half = await y.run([], { FAKE_FAIL: `^firebase database:set /keys/${OLD} null` }), key = y.link();
  assert.equal(half.code, 1); assert.match(half.text, new RegExp(`\\?k=${key}`), '새 링크는 이미 알려 주었다'); assert.match(half.text, /옛 링크를 닫지 못했습니다/); assert.deepEqual(y.read().db.keys, { [OLD]: 'ro', [key]: 'rw' });
  const rest = await y.run(); assert.equal(rest.code, 0, rest.text); assert.equal(y.link(), key, '링크를 또 바꾸지 않고 닫는 일만 마저 한다'); assert.deepEqual(y.read().db.keys, { [key]: 'rw' }); assert.equal(y.read().secrets.TALENDAR_KEY, key);

  const none = band({}, { b: { [OTHER]: DATA } }), no = await none.run(); assert.equal(no.code, 1); assert.deepEqual(none.read().db.keys, {}); assert.equal(none.read().secrets.TALENDAR_KEY, OLD);
});
