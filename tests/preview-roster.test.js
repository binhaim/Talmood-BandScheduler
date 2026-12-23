import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { keepRoster, writeAt } from './preview-server.mjs';

const folder = async t => { const dir = await mkdtemp(join(tmpdir(), 'roster-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const man = (name, tier, gen) => ({ name, tier, ...(gen ? { gen } : {}), ts: 1 });

test('미리보기에서 고친 명부는 껐다 켜도 남는다', async t => {
  const file = join(await folder(t), 'deep/roster.json'), first = { projects: { p: { name: '가' } } };
  const keep = await keepRoster(file, first);
  writeAt(first, 'members/a', man('가온', 'ob', 43)); writeAt(first, 'gens/ob_41', 7);
  await keep(['members/a', 'gens/ob_41']);
  assert.equal((await stat(file)).mode & 0o077, 0, '이름이 든 파일은 본인만 읽는다');
  const second = { projects: { p: { name: '나' } } };
  await keepRoster(file, second);
  assert.deepEqual(second, { projects: { p: { name: '나' } }, members: { a: man('가온', 'ob', 43) }, gens: { ob_41: 7 } });
});

test('명부가 아닌 것을 바꾸면 파일을 쓰지 않고, 연달아 고치면 마지막 상태가 남는다', async t => {
  const file = join(await folder(t), 'roster.json'), data = {}, keep = await keepRoster(file, data);
  writeAt(data, 'projects/p/name', '가'); await keep(['projects/p/name', 'events/e']);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  const all = [];
  for (let i = 0; i < 20; i++) { writeAt(data, `members/m${i}`, man(`이름${i}`, 'main', 45)); all.push(keep([`members/m${i}`])); }
  writeAt(data, 'members/m3', null); all.push(keep(['members/m3']));
  await Promise.all(all);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(Object.keys(saved.members).length, 19); assert.equal(saved.members.m3, undefined); assert.match(saved.savedAt, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
});

test('실제 데이터에 명부가 있으면 저장해 둔 것을 덮어씌우지 않는다', async t => {
  const file = join(await folder(t), 'roster.json'), old = JSON.stringify({ members: { a: man('가온', 'ob', 43) }, gens: {} });
  await writeFile(file, old);
  const live = { members: { b: man('나래', 'main', 45) } };
  assert.equal(await keepRoster(file, live), null);
  assert.deepEqual(live, { members: { b: man('나래', 'main', 45) } }); assert.equal(await readFile(file, 'utf8'), old);
});

test('저장해 둔 명부가 깨져 있으면 덮어쓰지 않고 멈춘다', async t => {
  const file = join(await folder(t), 'roster.json');
  await writeFile(file, '{"members":{"a"');
  await assert.rejects(keepRoster(file, {}), /읽지 못했습니다/);
  assert.equal(await readFile(file, 'utf8'), '{"members":{"a"');
});
