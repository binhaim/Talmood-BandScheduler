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
const fs = require('fs'), [, name, ...a] = process.argv, file = process.env.FAKE_STATE, s = JSON.parse(fs.readFileSync(file, 'utf8')), save = () => fs.writeFileSync(file, JSON.stringify(s));
const gh = name.endsWith('gh'), call = [gh ? 'gh' : 'firebase', a[0], a[1], a[2] === '--data' ? a[3] : gh ? a[2] : ''].join(' ').trim(); s.calls.push(call); save();
if (process.env.FAKE_FAIL && new RegExp(process.env.FAKE_FAIL).test(call)) { console.error('offline'); process.exit(1); }
const at = (path, value) => { const keys = path.split('/').filter(Boolean), last = keys.pop(); let node = s.db; if (last === undefined) return node; for (const k of keys) node = node[k] ??= {}; if (value !== undefined) { if (value === null) delete node[last]; else node[last] = value; } return node[last] ?? null; };
const go = () => {
  if (gh) { if (a[0] === 'secret') s.secrets[a[2]] = fs.readFileSync(0, 'utf8'); }
  else if (a[0] === 'database:get') fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify(at(a[1])));
  else at(a[1], JSON.parse(a[2] === '--data' ? a[3] : fs.readFileSync(a[2], 'utf8')));
  save();
};
process.env.FAKE_SLOW && new RegExp(process.env.FAKE_SLOW).test(call) ? setTimeout(go, 20000) : go();`;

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
  const x = band({ [OLD]: 'rw' }), out = await x.run([], { FAKE_SLOW: '^firebase database:set /b/' }, (child, read) => { const t = setInterval(() => { if (read().calls.some(c => c.startsWith('firebase database:set /b/'))) { clearInterval(t); process.kill(-child.pid, 'SIGINT'); } }, 50); });
  assert.equal(out.code, 1); assert.match(out.text, /멈췄습니다/); assert.match(out.text, /되돌렸습니다/); same(x);
});

test('어디서 멈췄든 다시 하면 이어지고, 닫힌 링크를 도로 열지 않는다', async () => {
  const x = band({ [OLD]: 'rw' }), out = await x.run([], { FAKE_FAIL: '^firebase database:set /(b/|keys/.* (null|"rw"))' });
  assert.equal(out.code, 1); assert.match(out.text, /다시 해 주세요/); assert.deepEqual(x.read().db.keys, { [OLD]: 'ro' });
  const again = await x.run(); assert.equal(again.code, 0, again.text); assert.deepEqual(x.read().db.keys, { [x.link()]: 'rw' });

  const y = band({ [OLD]: 'rw' }), half = await y.run([], { FAKE_FAIL: `^firebase database:set /keys/${OLD} null` }), key = y.link();
  assert.equal(half.code, 1); assert.match(half.text, new RegExp(`\\?k=${key}`), '새 링크는 이미 알려 주었다'); assert.match(half.text, /옛 링크를 닫지 못했습니다/); assert.deepEqual(y.read().db.keys, { [OLD]: 'ro', [key]: 'rw' });
  const rest = await y.run(); assert.equal(rest.code, 0, rest.text); assert.equal(y.link(), key, '링크를 또 바꾸지 않고 닫는 일만 마저 한다'); assert.deepEqual(y.read().db.keys, { [key]: 'rw' }); assert.equal(y.read().secrets.TALENDAR_KEY, key);

  const none = band({}, { b: { [OTHER]: DATA } }), no = await none.run(); assert.equal(no.code, 1); assert.deepEqual(none.read().db.keys, {}); assert.equal(none.read().secrets.TALENDAR_KEY, OLD);
});
