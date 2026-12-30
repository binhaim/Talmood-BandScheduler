// 이 컴퓨터에서만 열어 보는 미리보기.
//   npm run preview              실제 데이터를 한 번 읽어 온 사본
//   npm run preview -- --sample  가상의 데이터
//   npm run preview -- --phone   같은 와이파이의 폰에서도 열 수 있게
// 명부는 .preview/roster.json에 남아 다음에 켤 때도 그대로고, 나머지는 이 프로세스의 메모리에만 있다.
// 실제 데이터베이스에는 GET 말고 아무것도 보내지 않는다.
// 실제 데이터를 읽는 데 쓰는 열쇠는 .preview/key에 둔다. 단톡방 링크를 통째로 붙여 넣어도 된다.
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleData } from './sample-data.mjs';

const ROOT = new URL('../', import.meta.url);
const FILES = new Set(['/index.html', '/guest-core.js', '/whiteboard-core.js', '/whiteboard-ui.js', '/whiteboard.css', '/play-art.js', '/play-core.js', '/play-sound.js', '/play-ui.js', '/play-bug.js', '/play-make.js', '/play-game.js', '/play-intro.js', '/play.css']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
export const SAMPLE_KEY = 'samplesamplesamplesample22';   // 가상의 데이터를 여는 열쇠. 실제 데이터와는 아무 상관이 없다
export const keyIn = text => /(?:[?&]k=|^\s*)([a-z2-7]{26})(?![a-z2-7])/.exec(text || '')?.[1] || '';
/* 주소에 열쇠를 단다: '?p=WINTER#results' → '?p=WINTER&k=…#results' */
export const keyed = (url, key) => url.replace(/^[^#]*/, head => `${head}${head.includes('?') ? '&' : '?'}k=${key}`);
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

async function liveCopy(databaseURL, key) {
  if (!key) throw new Error('실제 데이터를 읽을 열쇠가 없습니다. 단톡방 링크를 .preview/key 파일에 붙여 넣거나 npm run preview -- --sample 로 열어 주세요.');
  const get = async path => {
    const res = await fetch(`${databaseURL}/b/${key}/${path}.json`, { method: 'GET' });
    return res.ok ? res.json() : null;   // 아직 규칙이 없는 자리는 비어 있는 것으로 본다
  };
  const paths = ['projectIndex', 'projects', 'roomBoard', 'members', 'events', 'gens', 'away', 'whiteboard/posts', 'play'], data = {};
  await Promise.all(paths.map(async path => { const value = await get(path); if (value) writeAt(data, path, value); }));
  if (!data.projectIndex) throw new Error('실제 데이터를 읽지 못했습니다. .preview/key의 링크가 지금 쓰는 것인지, 인터넷이 되는지 확인하거나 npm run preview -- --sample 로 열어 주세요.');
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
const post=(name,body)=>fetch(api+name,{method:'POST',body:JSON.stringify(body)}).then(r=>{if(r.status===401)throw Object.assign(new Error('PERMISSION_DENIED'),{code:'PERMISSION_DENIED'});return r.json();});
const denied=path=>Object.assign(new Error('permission_denied at /'+path),{code:'PERMISSION_DENIED'});
const load=path=>fetch(api+'read?path='+encodeURIComponent(path)).then(r=>{if(r.status===401)throw denied(path);return r.json();});
const snap=(path,value)=>({key:path.split('/').at(-1)||null,val:()=>value==null?null:JSON.parse(JSON.stringify(value)),exists:()=>value!=null});
const limited=(ref,value)=>{if(!ref.limit||!value||typeof value!=='object')return value;const k=Object.keys(value).sort().slice(-ref.limit);return Object.fromEntries(k.map(x=>[x,value[x]]));};
const subs=new Set();
async function pull(s){const value=limited(s.ref,(await load(s.ref.path)).value),text=JSON.stringify(value);if(!subs.has(s)||text===s.last)return;s.last=text;s.fn(snap(s.ref.path,value));}
const again=s=>pull(s).catch(()=>{});   // 페이지를 떠나며 끊긴 읽기는 오류가 아니다
const events=new EventSource(api+'events'+location.search);
events.onmessage=e=>{const paths=JSON.parse(e.data);for(const s of subs)if(paths.some(p=>p===''||s.ref.path===''||p===s.ref.path||p.startsWith(s.ref.path+'/')||s.ref.path.startsWith(p+'/')))again(s);};
let seen=false;events.onopen=()=>{if(seen)for(const s of subs)again(s);seen=true;};
export const initializeApp=()=>({}),getDatabase=()=>({}),ref=(db,path='')=>({path});
export const query=(ref,...rules)=>Object.assign({},ref,...rules),limitToLast=limit=>({limit});
export function onValue(ref,fn,fail){
  if(ref.path.startsWith('.info/')){queueMicrotask(()=>fn(snap(ref.path,ref.path==='.info/connected'?true:0)));return()=>{};}
  const s={ref,fn,last:undefined};subs.add(s);pull(s).catch(e=>fail?.(e));return()=>subs.delete(s);
}
export const get=async ref=>snap(ref.path,limited(ref,(await load(ref.path)).value));
/* 진짜 데이터베이스처럼 한 화면에서 보낸 것은 보낸 차례대로 적힌다 */
let line=Promise.resolve();const write=body=>{const done=line.then(()=>post('write',body));line=done.catch(()=>{});return done;};
export const update=async(ref,patch)=>{await write({updates:Object.fromEntries(Object.entries(patch).map(([k,v])=>[(ref.path?ref.path+'/':'')+k,v]))});};
export const set=async(ref,value)=>{await write({updates:{[ref.path]:value}});};
export const remove=ref=>set(ref,null);
export const serverTimestamp=()=>({'.sv':'timestamp'}),goOffline=()=>{},goOnline=()=>{};
const last=new Map();addEventListener('pagehide',()=>{for(const [path,value] of last)navigator.sendBeacon(api+'write',JSON.stringify({updates:{[path]:value}}));});
export const onDisconnect=ref=>({set:async value=>{last.set(ref.path,value);},cancel:async()=>{last.delete(ref.path);}});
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

export async function startPreview({ sample = false, port = 5190, badge = true, phone = false, today, html, roster = null, key = sample ? SAMPLE_KEY : '' } = {}) {
  const source = () => (html ? html() : readFile(new URL('index.html', ROOT), 'utf8'));
  const databaseURL = /databaseURL:\s*"(https:[^"]+)"/.exec(await source())[1];
  const { data, lazy } = sample ? { data: sampleData(today), lazy: () => null } : await liveCopy(databaseURL, key);
  const keep = await keepRoster(roster, data);
  // 앱이 보낸 경로에서 b/<열쇠>/를 뗀다. 열쇠가 없거나 다르면 null: 실제 규칙처럼 거절한다
  const own = path => { const [b, k, ...rest] = split(path); return b === 'b' && k === key ? rest.join('/') : null; };
  // 열쇠 밖에 열려 있는 자리: 공개 사본(open)과 게스트의 자리(guest). 실제 규칙처럼 open은 같은 저장에 열쇠의 도장이 찍혀 있을 때만 적힌다
  const outer = {}, isOuter = path => ['open', 'guest', 'gate'].includes(split(path)[0]), stamp = v => (v?.['.sv'] === 'timestamp' ? Date.now() : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stamp(x)])) : v);
  const allowed = (path, value, all) => {
    const [top, id, more] = split(path); if (top === 'guest' && (id === 'fx' || id === 'bug')) { const was = outer.guest?.[id]; return !more && (id === 'fx' ? /^(fire|smoke|paper|wall|pit|disco),\d+,\d+$/.test(value?.v) && !(was?.t >= Date.now() - (/^disco/.test(was?.v) ? 15600 : /^(wall|pit)/.test(was?.v) ? 11000 : 2500)) : Number.isInteger(value?.w) && !(was?.w >= value.w) && data.play?.bug?.now?.w !== value.w); }
    return top === 'open' ? all[`b/${key}/open`]?.['.sv'] === 'timestamp' : top === 'gate' ? value === key : top === 'guest' ? /^g1?\d$/.test(id) && !more && /^[a-z0-9]{8}$/.test(value?.u) && (!outer.guest?.[id] || !outer.guest[id].at || outer.guest[id].u === value.u || outer.guest[id].t < Date.now() - 90000) : own(path) !== null;
  };
  const streams = new Map(); let version = 1;
  const commit = updates => {
    const mine = Object.keys(updates).filter(path => !isOuter(path));
    for (const [path, value] of Object.entries(updates)) if (isOuter(path)) writeAt(outer, path, value); else writeAt(data, own(path), value);
    version++; keep?.(mine.map(own));
    const paths = Object.keys(updates).map(path => split(path).join('/')), open = paths.filter(path => /^(open|guest)(\/|$)/.test(path));   // 열쇠 없이 보는 화면에는 열쇠가 든 경로를 알리지 않는다
    for (const [res, inside] of streams) { const l = inside ? paths : open; if (l.length) res.write(`data: ${JSON.stringify(l)}\n\n`); }
  };
  const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; }); req.on('end', () => { try { ok(JSON.parse(s)); } catch (e) { no(e); } }); });
  const json = (res, value) => { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost'), name = url.pathname === '/' ? '/index.html' : url.pathname;
      if (name === '/__preview/firebase.js') { res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' }); res.end(CLIENT); return; }
      if (name === '/__preview/read') {
        const asked = url.searchParams.get('path'), path = own(asked); if (path === null && isOuter(asked) && split(asked)[0] !== 'gate') { json(res, { value: clone(readAt(outer, asked)), version }); return; }
        if (path === null) { res.writeHead(401); res.end(); return; }
        if (readAt(data, path) === null) { const value = await lazy(path); if (value) writeAt(data, path, value); }
        json(res, { value: clone(readAt(data, path)), version }); return;
      }
      if (name === '/__preview/write') {
        const all = (await body(req)).updates, updates = Object.entries(all); if (updates.some(([path, value]) => !allowed(path, value, all))) { res.writeHead(401); res.end(); return; }
        commit(Object.fromEntries(updates.map(([path, value]) => [path, stamp(value)]))); json(res, { ok: true }); return;
      }
      if (name.startsWith('/__preview/rest/')) { const path = name.slice(16).replace(/\.json$/, ''), open = split(path)[0] === 'open' || split(path)[0] === 'guest'; if (!open) { res.writeHead(401); res.end(); return; } json(res, clone(readAt(outer, path))); return; }
      if (name === '/__preview/swap') { const b = await body(req), path = own(b.path), ok = b.version === version; if (path === null) { res.writeHead(401); res.end(); return; } if (ok) commit({ [b.path]: b.value }); json(res, { ok }); return; }
      if (name === '/__preview/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(':\n\n');
        streams.set(res, url.searchParams.get('k') === key); req.on('close', () => streams.delete(res)); return;
      }
      if (!FILES.has(name)) { res.writeHead(404); res.end(); return; }
      let text = name === '/index.html' ? await source() : await readFile(new URL(`.${name}`, ROOT), 'utf8');
      if (name === '/index.html') {
        text = text.replace(/`https:\/\/www\.gstatic\.com\/firebasejs\/\$\{FB_VERSION\}\/firebase-(?:app|database)\.js`/g, "'/__preview/firebase.js'");
        text = text.replace(databaseURL, '/__preview/rest');   // 게스트 화면은 SDK 없이 주소로 바로 읽는다
        if (text.includes('gstatic.com/firebasejs') || text.includes(databaseURL)) throw new Error('Firebase 주소가 남아 있어 미리보기를 열지 않습니다');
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
  return { url: `http://localhost:${server.address().port}/`, phoneUrl: lan ? `http://${lan}:${server.address().port}/` : null, key, data, outer, close: () => { for (const s of streams.keys()) s.end(); server.close(); server.closeAllConnections?.(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sample = process.argv.includes('--sample'), phone = process.argv.includes('--phone');
  const kept = await readFile(new URL('.preview/key', ROOT), 'utf8').catch(() => '');
  const { url, phoneUrl, key } = await startPreview({ sample, phone, roster: sample ? null : fileURLToPath(new URL('.preview/roster.json', ROOT)), ...(sample ? {} : { key: keyIn(process.env.TALENDAR_KEY || kept) }) });
  console.log(`\n  ${keyed(url, key)}${phoneUrl ? `\n  ${keyed(phoneUrl, key)}  폰에서. 끌 때까지 같은 와이파이의 다른 사람도 열 수 있습니다` : ''}\n\n  ${sample ? '가상의 데이터입니다.' : '실제 데이터를 한 번 읽어 온 사본입니다.'} 여기서 바꾼 것은 실제로 저장되지 않습니다. 게스트에게 보이는 화면은 이 주소를 한 번 연 다음 ${url}?guest 에서 봅니다.${sample ? '' : ' 명부만 .preview/roster.json에 남습니다.'} 끄려면 Ctrl+C\n`);
}
