// 이 컴퓨터에서만 열어 보는 미리보기.
//   npm run preview              실제 데이터를 한 번 읽어 온 사본
//   npm run preview -- --sample  가상의 데이터
//   npm run preview -- --phone   같은 와이파이의 폰에서도 열 수 있게
// 명부는 .preview/roster.json에 남아 다음에 켤 때도 그대로고, 나머지는 이 프로세스의 메모리에만 있다.
// 실제 데이터베이스에는 GET 말고 아무것도 보내지 않는다.
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleData } from './sample-data.mjs';

const ROOT = new URL('../', import.meta.url);
const FILES = new Set(['/index.html', '/whiteboard-core.js', '/whiteboard-ui.js', '/whiteboard.css']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const clone = v => (v == null ? null : JSON.parse(JSON.stringify(v)));
const split = path => String(path || '').split('/').filter(Boolean);

/* Realtime Database처럼: null은 지우기, 빈 객체는 남지 않는다 */
export function readAt(root, path) { return split(path).reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), root) ?? null; }
function tidy(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) { const next = tidy(v); if (next !== null) out[k] = next; }
  return Object.keys(out).length ? out : null;
}
export function writeAt(root, path, value) {
  const keys = split(path), clean = tidy(value), trail = [];
  let node = root;
  for (const k of keys.slice(0, -1)) { trail.push([node, k]); node = node[k] && typeof node[k] === 'object' ? node[k] : (node[k] = {}); }
  if (clean === null) delete node[keys.at(-1)]; else node[keys.at(-1)] = clean;
  for (const [parent, k] of trail.reverse()) if (!Object.keys(parent[k]).length) delete parent[k];
}

async function liveCopy(databaseURL) {
  const get = async path => {
    const res = await fetch(`${databaseURL}/${path}.json`, { method: 'GET' });
    return res.ok ? res.json() : null;   // 아직 규칙이 없는 자리는 비어 있는 것으로 본다
  };
  const paths = ['projectIndex', 'projects', 'roomBoard', 'members', 'events', 'gens', 'away', 'whiteboard/posts'], data = {};
  await Promise.all(paths.map(async path => { const value = await get(path); if (value) writeAt(data, path, value); }));
  if (!data.projectIndex) throw new Error('실제 데이터를 읽지 못했습니다. 인터넷 연결을 확인하거나 npm run preview -- --sample 로 열어 주세요.');
  return { data, lazy: path => (/^whiteboard\/(images|comments)\//.test(path) ? get(path) : null) };
}

/* 아직 실제 데이터에 명부가 없을 때, 미리보기에서 정리한 명부를 이 컴퓨터의 파일에 남긴다 */
const ROSTER = ['members', 'gens'];
export async function keepRoster(file, data) {
  if (!file || ROSTER.some(k => data[k])) return null;   // 실제 데이터에 명부가 생기면 그쪽을 따른다
  let saved = {};
  try { saved = JSON.parse(await readFile(file, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw new Error(`저장해 둔 명부를 읽지 못했습니다. 덮어쓰지 않으려고 멈춥니다: ${file}`); }
  for (const k of ROSTER) if (saved[k]) writeAt(data, k, saved[k]);
  let last = Promise.resolve();
  return paths => {
    if (!paths.some(p => ROSTER.includes(split(p)[0]))) return last;
    return last = last.then(async () => {
      const savedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16);
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(`${file}.tmp`, JSON.stringify({ savedAt, members: data.members || {}, gens: data.gens || {} }, null, 1), { mode: 0o600 });
      await rename(`${file}.tmp`, file);
    }).catch(e => console.error('명부를 파일에 남기지 못했습니다:', e.message));
  };
}

/* 앱이 쓰는 Firebase 함수만큼만 흉내 낸 모듈 */
const CLIENT = `
const api='/__preview/';
const post=(name,body)=>fetch(api+name,{method:'POST',body:JSON.stringify(body)}).then(r=>r.json());
const load=path=>fetch(api+'read?path='+encodeURIComponent(path)).then(r=>r.json());
const snap=(path,value)=>({key:path.split('/').at(-1)||null,val:()=>value==null?null:JSON.parse(JSON.stringify(value)),exists:()=>value!=null});
const limited=(ref,value)=>{if(!ref.limit||!value||typeof value!=='object')return value;const k=Object.keys(value).sort().slice(-ref.limit);return Object.fromEntries(k.map(x=>[x,value[x]]));};
const subs=new Set();
async function pull(s){const value=limited(s.ref,(await load(s.ref.path)).value),text=JSON.stringify(value);if(!subs.has(s)||text===s.last)return;s.last=text;s.fn(snap(s.ref.path,value));}
const again=s=>pull(s).catch(()=>{});   // 페이지를 떠나며 끊긴 읽기는 오류가 아니다
const events=new EventSource(api+'events');
events.onmessage=e=>{const paths=JSON.parse(e.data);for(const s of subs)if(paths.some(p=>p===''||s.ref.path===''||p===s.ref.path||p.startsWith(s.ref.path+'/')||s.ref.path.startsWith(p+'/')))again(s);};
let seen=false;events.onopen=()=>{if(seen)for(const s of subs)again(s);seen=true;};
export const initializeApp=()=>({}),getDatabase=()=>({}),ref=(db,path='')=>({path});
export const query=(ref,...rules)=>Object.assign({},ref,...rules),limitToLast=limit=>({limit});
export function onValue(ref,fn,fail){
  if(ref.path==='.info/connected'){queueMicrotask(()=>fn(snap(ref.path,true)));return()=>{};}
  const s={ref,fn,last:undefined};subs.add(s);pull(s).catch(e=>fail?.(e));return()=>subs.delete(s);
}
export const get=async ref=>snap(ref.path,limited(ref,(await load(ref.path)).value));
export const update=async(ref,patch)=>{await post('write',{updates:Object.fromEntries(Object.entries(patch).map(([k,v])=>[(ref.path?ref.path+'/':'')+k,v]))});};
export const set=async(ref,value)=>{await post('write',{updates:{[ref.path]:value}});};
export const remove=ref=>set(ref,null);
export function push(ref){const c='-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';let t=Date.now(),id='';for(let i=0;i<8;i++){id=c[t%64]+id;t=Math.floor(t/64);}for(let i=0;i<12;i++)id+=c[Math.floor(Math.random()*64)];return{key:id,path:ref.path+'/'+id};}
export async function runTransaction(ref,change){
  for(let i=0;i<20;i++){
    const now=await load(ref.path),next=change(now.value==null?null:JSON.parse(JSON.stringify(now.value)));
    if(next===undefined)return{committed:false,snapshot:snap(ref.path,now.value)};
    const done=await post('swap',{path:ref.path,version:now.version,value:next});
    if(done.ok)return{committed:true,snapshot:snap(ref.path,(await load(ref.path)).value)};
  }
  throw new Error('transaction retry limit');
}
`;
const BADGE = (live, kept) => `<div style="position:fixed;left:10px;bottom:8px;z-index:98;max-width:232px;padding:7px 11px;border-radius:9px;background:#c43b1c;color:#fff;font:600 12.5px/1.4 'Pretendard Variable',sans-serif;pointer-events:none">연습용 미리보기 (${live ? '실제 데이터의 사본' : '가상의 데이터'})<br>${kept ? '명부는 이 컴퓨터에만 저장됩니다' : '바꿔도 실제로 저장되지 않습니다'}</div>`;

export async function startPreview({ sample = false, port = 5190, badge = true, phone = false, today, html, roster = null } = {}) {
  const source = () => (html ? html() : readFile(new URL('index.html', ROOT), 'utf8'));
  const databaseURL = /databaseURL:\s*"(https:[^"]+)"/.exec(await source())[1];
  const { data, lazy } = sample ? { data: sampleData(today), lazy: () => null } : await liveCopy(databaseURL);
  const keep = await keepRoster(roster, data);
  const streams = new Set(); let version = 1;
  const commit = updates => {
    for (const [path, value] of Object.entries(updates)) writeAt(data, path, value);
    version++; keep?.(Object.keys(updates));
    for (const res of streams) res.write(`data: ${JSON.stringify(Object.keys(updates))}\n\n`);
  };
  const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; }); req.on('end', () => { try { ok(JSON.parse(s)); } catch (e) { no(e); } }); });
  const json = (res, value) => { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost'), name = url.pathname === '/' ? '/index.html' : url.pathname;
      if (name === '/__preview/firebase.js') { res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' }); res.end(CLIENT); return; }
      if (name === '/__preview/read') {
        const path = url.searchParams.get('path');
        if (readAt(data, path) === null) { const value = await lazy(path); if (value) writeAt(data, path, value); }
        json(res, { value: clone(readAt(data, path)), version }); return;
      }
      if (name === '/__preview/write') { commit((await body(req)).updates); json(res, { ok: true }); return; }
      if (name === '/__preview/swap') { const b = await body(req), ok = b.version === version; if (ok) commit({ [b.path]: b.value }); json(res, { ok }); return; }
      if (name === '/__preview/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(':\n\n');
        streams.add(res); req.on('close', () => streams.delete(res)); return;
      }
      if (!FILES.has(name)) { res.writeHead(404); res.end(); return; }
      let text = name === '/index.html' ? await source() : await readFile(new URL(`.${name}`, ROOT), 'utf8');
      if (name === '/index.html') {
        text = text.replace(/`https:\/\/www\.gstatic\.com\/firebasejs\/\$\{FB_VERSION\}\/firebase-(?:app|database)\.js`/g, "'/__preview/firebase.js'");
        if (text.includes('gstatic.com/firebasejs')) throw new Error('Firebase 주소가 남아 있어 미리보기를 열지 않습니다');
        if (badge) text = text.replace('</body>', `${BADGE(!sample, !!keep)}</body>`);
      }
      res.writeHead(200, { 'content-type': TYPES[extname(name)], 'cache-control': 'no-store',
        // 실제 데이터베이스로 나가는 길을 브라우저에서도 막는다
        'content-security-policy': "connect-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com" });
      res.end(text);
    } catch (e) { console.error(e); res.writeHead(500); res.end(String(e.message)); }
  });
  for (let tries = 0; ; tries++) {
    const failed = await new Promise(ok => { const no = e => ok(e); server.once('error', no); server.listen(port + tries, phone ? '0.0.0.0' : '127.0.0.1', () => { server.off('error', no); ok(null); }); });
    if (!failed) break;
    if (failed.code !== 'EADDRINUSE' || tries > 20) throw failed;
  }
  const lan = phone ? Object.values(networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal)?.address : null;
  return { url: `http://localhost:${server.address().port}/`, phoneUrl: lan ? `http://${lan}:${server.address().port}/` : null, data, close: () => { for (const s of streams) s.end(); server.close(); server.closeAllConnections?.(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sample = process.argv.includes('--sample'), phone = process.argv.includes('--phone');
  const { url, phoneUrl } = await startPreview({ sample, phone, roster: sample ? null : fileURLToPath(new URL('.preview/roster.json', ROOT)) });
  console.log(`\n  ${url}${phoneUrl ? `\n  ${phoneUrl}  폰에서. 끌 때까지 같은 와이파이의 다른 사람도 열 수 있습니다` : ''}\n\n  ${sample ? '가상의 데이터입니다.' : '실제 데이터를 한 번 읽어 온 사본입니다.'} 여기서 바꾼 것은 실제로 저장되지 않습니다.${sample ? '' : ' 명부만 .preview/roster.json에 남습니다.'} 끄려면 Ctrl+C\n`);
}
