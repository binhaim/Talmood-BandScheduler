// 링크를 새로 만들고 옛 링크를 닫는다. 링크가 밖으로 샜거나, 나간 사람이 더는 열지 못하게 할 때 쓴다.
//   npm run new-key
// 1~2분 걸리고 그동안은 저장이 되지 않는다. 끝나면 새 링크로만 열리니, 단톡방에 바로 올릴 수 있을 때 한다.
// firebase login과 gh auth login이 되어 있어야 한다. 도중에 멈췄으면 같은 명령을 다시 하면 된다.
// 어느 열쇠를 쓰는지는 데이터베이스의 keys에 있다. 'rw'는 지금 링크, 'ro'는 데이터를 옮기는 동안의 옛 링크다.
// 지금 링크와 데이터 사본은 .preview/에도 남는다. git에는 올라가지 않는다.
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), KEPT = process.env.TALENDAR_DIR || `${ROOT}.preview/`;
const PROJECT = 'talmood-timetable', SITE = 'https://binhaim.github.io/Talmood-BandScheduler/';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567';
let stopped = false, stage = 'moving';   // Ctrl+C를 눌렀다. 옮기는 중(moving), 되돌리는 중(undoing), 새 링크를 연 뒤(open)

export const newKey = () => Array.from({ length: 26 }, () => LETTERS[randomInt(LETTERS.length)]).join('');   // 130비트. 찍어서 맞힐 수 없다
export const link = key => `${SITE}?k=${key}`;

const run = (command, args, input = '') => new Promise((done, fail) => {
  const child = spawn(command, args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'], detached: stage === 'undoing' }); let out = '', err = '';   // 되돌리는 명령은 Ctrl+C를 또 눌러도 끊기지 않게 따로 띄운다
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; }); child.on('error', fail);
  child.on('close', code => (stopped ? fail(new Error('멈췄습니다')) : code === 0 ? done(out) : fail(new Error(`${command} ${args.slice(0, 2).join(' ')} 실패: ${(err || out).trim().split('\n').slice(-3).join(' ')}`))));
  child.stdin.on('error', () => {}).end(input);
});
export const firebase = (...args) => run(process.env.FIREBASE_CLI || 'firebase', [...args, '--project', PROJECT]);
const gh = (args, input) => run(process.env.GH_CLI || 'gh', args, input);
const save = async (name, text) => { await mkdir(KEPT, { recursive: true, mode: 0o700 }); await writeFile(KEPT + name, text, { mode: 0o600 }); return KEPT + name; };
const read = async (path, name) => { const file = await save(name, ''); await firebase('database:get', path, '-o', file); return JSON.parse(await readFile(file, 'utf8')) || {}; };

export const keep = key => save('key', `${link(key)}\n`);
export const setKey = (key, value) => firebase('database:set', `/keys/${key}`, '--data', JSON.stringify(value), '--force');   // null이면 지운다
/* 캘린더를 만드는 GitHub 워크플로에 열쇠를 알려 준다. 열쇠는 명령줄이 아니라 표준 입력으로 넘긴다 */
export const tellGithub = async (key, old) => { if (old) await gh(['secret', 'set', 'TALENDAR_OLD_KEY'], old); await gh(['secret', 'set', 'TALENDAR_KEY'], key); };

/* from 아래의 데이터를 b/<key>/로 옮겨 놓고, 빠지거나 달라진 것이 없는지 다시 읽어 견준다. from은 건드리지 않는다 */
export async function copyTo(key, from) {
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/\D/g, '').slice(0, 14);
  const dataAt = async (path, name) => { const { b, keys, ...data } = await read(path, name); return data; };
  const data = await dataAt(from, `backup-${stamp}.json`);
  if (!data.projectIndex) throw new Error('옮길 데이터를 찾지 못했습니다');
  const file = await save('moving.json', JSON.stringify(data));
  try {
    await firebase('database:set', `/b/${key}`, file, '--force');
    if (!isDeepStrictEqual(await dataAt(`/b/${key}`, 'moving.json'), data)) throw new Error('옮긴 데이터가 원래와 다릅니다');
    if (!isDeepStrictEqual(await dataAt(from, 'moving.json'), data)) throw new Error('옮기는 사이에 누가 데이터를 바꿨습니다. 잠시 뒤 다시 해 주세요');
  } finally { await rm(file); }
  return Object.fromEntries(Object.entries(data).map(([name, value]) => [name, Object.keys(value).length]));
}

async function main() {
  const keys = await read('/keys', 'keys.json'); await rm(`${KEPT}keys.json`);
  const having = value => Object.keys(keys).filter(key => keys[key] === value), [now] = having('rw'); let key = now, before = having('ro');
  if (!now || !before.length) {   // 둘 다 있으면 지난번에 새 링크를 열고 멈춘 것이다. 옛 링크를 닫는 일만 남았다
    const old = now || before[0]; key = newKey(); before = [old];   // 'ro'만 있으면 옮기다 멈춘 것이다. 처음부터 다시 옮긴다
    if (!old) throw new Error('지금 쓰는 링크를 찾지 못했습니다');
    process.on('SIGINT', () => { if (stopped || stage !== 'moving') return; stopped = true; console.log('\n멈추고 되돌리는 중입니다. 잠시 기다려 주세요.'); });   // npm으로 돌리면 한 번 눌러도 두 번 온다
    let touched = !now;   // 지난번에 옮기다 멈췄으면 지금 링크가 이미 보기만 된다. 이번에도 안 되면 도로 연다
    try {
      await tellGithub(key, old);   // 로그인이 풀려 있으면 데이터를 건드리기 전에 여기서 멈춘다
      console.log('데이터를 새 자리로 옮깁니다. 1~2분 걸리고, 그동안은 저장이 되지 않습니다.');
      touched = true; await setKey(old, 'ro'); console.log('옮긴 것:', await copyTo(key, `/b/${old}`)); await setKey(key, 'rw');
    } catch (e) {
      stopped = false; stage = 'undoing';
      try { if (touched) { await setKey(key, null); await setKey(old, 'rw'); } await tellGithub(old); }
      catch { throw new Error(`${e.message}\n${touched ? '되돌리지 못했습니다. 지금 링크가 보기만 되는 채일 수 있습니다.' : '데이터와 지금 링크는 그대로입니다.'} 로그인과 인터넷 연결을 확인하고 npm run new-key 를 다시 해 주세요.`); }
      throw new Error(`${e.message}\n원래대로 되돌렸습니다. 지금 링크를 그대로 쓰면 됩니다.`);
    }
  }
  stopped = false; stage = 'open';   // 새 링크가 열렸으니 되돌릴 것은 없다. 옛 링크를 닫는 일만 남았다
  await keep(key); console.log(`\n새 링크입니다. 지금 단톡방에 올려 주세요.\n\n  ${link(key)}\n`);
  try { for (const old of before) await setKey(old, null); } catch (e) { throw new Error(`${e.message}\n옛 링크를 닫지 못했습니다. npm run new-key 를 다시 해 주세요.`); }
  console.log('옛 링크를 닫았습니다. 캘린더는 새 링크에서 다시 연결해야 합니다.');
  await gh(['workflow', 'run', 'deploy-pages.yml', '-f', 'force=true']).catch(() => console.log('캘린더 파일은 다음 예약 실행 때 새 주소로 만들어집니다.'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exitCode = 1; });
