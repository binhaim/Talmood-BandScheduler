// 링크를 새로 만든다. 링크가 밖으로 샜거나, 나간 사람이 더는 열지 못하게 할 때 쓴다.
//   npm run new-key              새 열쇠로 데이터를 옮기고 새 링크를 알려 준다. 옮기는 1~2분 동안은 저장이 되지 않는다
//   npm run new-key -- --close   새 링크를 단톡방에 올린 뒤, 옛 링크를 닫는다
// firebase login과 gh auth login이 되어 있어야 한다. 열쇠와 데이터 사본은 .preview/에만 남고 git에는 올라가지 않는다.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { keyIn } from '../tests/preview-server.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), KEPT = process.env.TALENDAR_DIR || `${ROOT}.preview/`;
const PROJECT = 'talmood-timetable', SITE = 'https://binhaim.github.io/Talmood-BandScheduler/';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567';

export const newKey = () => Array.from({ length: 26 }, () => LETTERS[randomInt(LETTERS.length)]).join('');   // 130비트. 찍어서 맞힐 수 없다
export const link = key => `${SITE}?k=${key}`;

export const run = (command, args, input = '') => new Promise((done, fail) => {
  const child = spawn(command, args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', err = '';
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; }); child.on('error', fail);
  child.on('close', code => (code ? fail(new Error(`${command} ${args[0]} 실패: ${(err || out).trim().split('\n').slice(-3).join(' ')}`)) : done(out)));
  child.stdin.end(input);
});
export const firebase = (...args) => run(process.env.FIREBASE_CLI || 'firebase', [...args, '--project', PROJECT]);
export const setKey = (key, value) => firebase('database:set', `/keys/${key}`, '--data', JSON.stringify(value), '--force');   // null이면 지운다
const save = async (name, text) => { await mkdir(KEPT, { recursive: true, mode: 0o700 }); await writeFile(KEPT + name, text, { mode: 0o600 }); return KEPT + name; };
const kept = name => readFile(KEPT + name, 'utf8').then(keyIn, () => '');

/* from 아래의 데이터를 b/<key>/로 옮겨 놓고, 빠지거나 달라진 것이 없는지 다시 읽어 견준다. from은 건드리지 않는다 */
export async function copyTo(key, from) {
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/\D/g, '').slice(0, 14);
  const read = async (path, name) => { const file = await save(name, ''); await firebase('database:get', path, '-o', file); const { b, keys, ...data } = JSON.parse(await readFile(file, 'utf8')) || {}; return data; };
  const data = await read(from, `backup-${stamp}.json`);
  if (!data.projectIndex) throw new Error('옮길 데이터를 찾지 못했습니다');
  const file = await save('moving.json', JSON.stringify(data));
  try {
    await firebase('database:set', `/b/${key}`, file, '--force');
    if (!isDeepStrictEqual(await read(`/b/${key}`, 'moving.json'), data)) throw new Error('옮긴 데이터가 원래와 다릅니다');
    if (!isDeepStrictEqual(await read(from, 'moving.json'), data)) throw new Error('옮기는 사이에 누가 데이터를 바꿨습니다. 잠시 뒤 다시 해 주세요');
  } finally { await rm(file); }
  return Object.fromEntries(Object.entries(data).map(([name, value]) => [name, Object.keys(value).length]));
}
export const keep = (key, old) => Promise.all([save('key', `${link(key)}\n`), ...(old ? [save('old-key', `${old}\n`)] : [])]);
/* 캘린더 피드를 만드는 GitHub 워크플로에도 새 열쇠를 알려 준다. 열쇠는 명령줄이 아니라 표준 입력으로 넘긴다 */
export const tellGithub = key => run(process.env.GH_CLI || 'gh', ['secret', 'set', 'TALENDAR_KEY'], key);

async function main() {
  if (process.argv.includes('--close')) {
    const old = await kept('old-key'); if (!old) throw new Error('닫을 옛 링크가 없습니다');
    await setKey(old, null); await rm(`${KEPT}old-key`);
    console.log('옛 링크를 닫았습니다. 옛 자리의 데이터는 아무도 열 수 없는 채로 남아 있습니다.'); return;
  }
  const old = await kept('key'), key = newKey();
  if (!old) throw new Error('지금 쓰는 링크를 .preview/key 파일에 붙여 넣은 뒤 다시 해 주세요');
  if (await kept('old-key')) throw new Error('지난번에 바꾼 옛 링크가 아직 열려 있습니다. 먼저 npm run new-key -- --close 를 해 주세요');
  await setKey(old, 'ro');   // 옮기는 동안 읽기만
  try { console.log('옮긴 것:', await copyTo(key, `/b/${old}`)); await setKey(key, 'rw'); }
  catch (e) { await setKey(old, 'rw'); throw e; }
  await keep(key, old);
  console.log(`\n새 링크입니다. 단톡방에 올려 주세요.\n\n  ${link(key)}\n\n올린 다음 npm run new-key -- --close 를 하면 옛 링크가 닫힙니다. 캘린더 주소도 바뀌었으니 다시 연결해야 합니다.\n`);
  await tellGithub(key); await run(process.env.GH_CLI || 'gh', ['workflow', 'run', 'deploy-pages.yml', '-f', 'force=true']);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exitCode = 1; });
