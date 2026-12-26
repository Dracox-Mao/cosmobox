/* =========================================================================
 *  CosmoBox —— 宇宙社会学沙盒模拟器
 *  单文件 / 原生 ES6 / Canvas 2D / 无第三方运行时依赖
 *  世界坐标 = 无限平面上的元胞坐标；每 TILE 元胞保存进一个 chunk
 * ========================================================================= */

/* ------------------------------------------------------------------ 0. 常量与工具 */
const SUB = 3;             // 每个大格 3×3 微观元胞
const CHUNK = 96;          // 每个 chunk 的边长（元胞）= 32×32 大格
const CELL = CHUNK;        // 兼容旧名
const NCELL = CHUNK*CHUNK;
const F = CHUNK*2;         // 奠基星域（初始文明生成区）边长
const BASE_TECH = 1.7;
const clamp = (v,a,b)=> v<a?a:(v>b?b:v);
const lerp  = (a,b,t)=> a+(b-a)*t;
const rnd   = (a=1,b=0)=> b + Math.random()*(a-b);
const rint  = (a,b)=> Math.floor(b + Math.random()*(a-b+1));
const pick  = arr => arr[Math.floor(Math.random()*arr.length)];
const TAU = 6.2832;
function fmt(n){
  n = Math.floor(n);
  if (n >= 1e8) return (n/1e8).toFixed(2)+'亿';
  if (n >= 1e4) return (n/1e4).toFixed(1)+'万';
  return n.toLocaleString('en-US');
}
const ROMAN = ['','I','II','III','IV','V'];
const LVL_NAME = ['','行星级','恒星系级','星系级','星团级','神级多维'];
const LVL_COLOR = ['#7f9fbd','#7f9fbd','#7de3ff','#8fffe0','#ffc75f','#ffffff'];

/* ------------------------------------------------------------------ 1. 音名生成器 */
const SYL_ON = ['ka','zo','tho','var','sel','or','lyn','dra','nyx','ae','ul','ri','ven','sul','igma','quen','tor','xe','hal','mor','el','ash','yin','gol','sen','thy','ar','vo','lun','za','kep','ion','ru','pha','nea','sur','om','nyar','ith','ber'];
const SYL_MID= ['ra','di','lo','nu','sa','ti','ke','mo','ve','an','ir','sha','un','el','oth','ya','ri','qua','zen','pha','bel','dor'];
const SYL_END= ['n','th','r','s','l','k','x','m','ia','on','ar','is','us','el','eth','ym','or','an'];
const POETIC = ['青铜','赤羽','灰烬','无垠','暗涌','终焉','寂语','霜环','千面','镜渊','浮光','序章','废土','银汉','长夜','永冬','裂空','静默','溯流','孤悬','熄灯','白噪','异闻','幽冥','残响','归墟'];
function makeBaseName(){
  let s = pick(SYL_ON);
  if (Math.random()<0.55) s += pick(SYL_MID);
  if (Math.random()<0.3)  s += pick(SYL_MID);
  s += pick(SYL_END);
  return s[0].toUpperCase()+s.slice(1);
}
const makeName = ()=> Math.random()<0.26 ? pick(POETIC) : makeBaseName();

/* ------------------------------------------------------------------ 2. 文明代表色（RGB 三属性本源映射 + 防暗霓虹化） */
function civColor(R,E,B){
  let r=R, g=E, b=B;
  const sum = r+g+b;
  if (sum < 180){ const k = 300/Math.max(sum,1); r*=k; g*=k; b*=k; }
  r=Math.max(r,46); g=Math.max(g,46); b=Math.max(b,46);
  const mx = Math.max(r,g,b);
  const sat = 1.2;
  r = mx-(mx-r)*sat; g = mx-(mx-g)*sat; b = mx-(mx-b)*sat;
  r*=1.05; g*=1.05; b*=1.05;
  const n = v => clamp(Math.round(v),0,255);
  return { r:n(r), g:n(g), b:n(b) };
}
const css = (c,a=1)=> 'rgba('+c.r+','+c.g+','+c.b+','+a+')';

/* ------------------------------------------------------------------ 3. 世界状态 */
const W = {
  time: 0, speed: 1, prevSpeed: 1, running: true,
  civs: [], dead: 0,
  nextId: 1,
  selected: -1, follow: -1,
  tool: 'inspect',
  settings: { borders:true, halo:true, links:true, particles:true },
  wars: {},
  noise: null,
  dust: [],
  fx: [],
  stepCnt: 0,
  chunks: new Map(),
  civTiles: new Map(),
  cap: 1, pop: 1, capCity: 24,
  gen: 0,
  seenUses: 0,
};
const civById = id => W.civs.find(c=>c.id===id) || null;
const liveCivs = ()=> W.civs.filter(c=>c.alive);

/* 值噪声 */
function makeNoise(seed){
  const P = new Uint8Array(512), perm = new Uint8Array(256);
  for (let i=0;i<256;i++) perm[i]=i;
  let s = seed>>>0;
  for (let i=255;i>0;i--){ s=(s*1664525+1013904223)>>>0; const j=s%(i+1); const t=perm[i]; perm[i]=perm[j]; perm[j]=t; }
  for (let i=0;i<512;i++) P[i]=perm[i&255];
  const fade = t=> t*t*t*(t*(t*6-15)+10);
  const g = (h,x,y)=> ((h&1)?x:-x) + ((h&2)?y:-y);
  function n2(x,y){
    const X=Math.floor(x)&255, Y=Math.floor(y)&255;
    x-=Math.floor(x); y-=Math.floor(y);
    const u=fade(x), v=fade(y);
    const A=P[X]+Y, B=P[X+1]+Y;
    return lerp(lerp(g(P[A],x,y), g(P[B],x-1,y), u), lerp(g(P[A+1],x,y-1), g(P[B+1],x-1,y-1), u), v);
  }
  return (x,y,oct=3)=>{
    let f=1, amp=1, sum=0, tot=0;
    for (let i=0;i<oct;i++){ sum += n2(x*f,y*f)*amp; tot+=amp; f*=2.07; amp*=0.5; }
    return sum/tot;
  };
}

/* ------------------------------------------------------------------ 4. 世界网格（chunk 坐标系） */
function ckey(cx,cy){ return ((cx+2048)*4096 + (cy+2048)); }
function getChunk(cx,cy){
  return W.chunks.get(ckey(cx,cy)) || null;
}
function getChunkByKey(key){
  const k = (typeof key === 'string') ? +key : key;
  return W.chunks.get(k) || null;
}
function makeChunk(cx,cy){
  const ch = {
    cx, cy, key: ckey(cx,cy),
    owner: new Int32Array(NCELL).fill(-1),
    life:  new Uint8Array(NCELL),
    rev:   new Uint32Array(NCELL),
    terr:  null, img: null,
    vis: 0, born: W.time, active: false, interest: 0,
  };
  W.chunks.set(ch.key, ch);
  return ch;
}
function liveCivAtLegacy(ch, idx){ const id = ch.owner[idx]; return id < 0 ? null : civById(id); }
function civCellCount(civ){
  let n = 0; const tc = W.civTiles.get(civ.id);
  if (tc) for (const [k, m] of tc) n += m.size;
  return n;
}
/* 单个元胞写属性：自动按 chunk 更新统计、渲染脏标记 */
function setOwner(gx, gy, civ){
  const cx = Math.floor(gx/CHUNK), cy = Math.floor(gy/CHUNK);
  const ch = getChunk(cx,cy) || makeChunk(cx,cy);
  const lx = gx - cx*CHUNK, ly = gy - cy*CHUNK;
  const idx = ly*CHUNK + lx;
  const old = ch.owner[idx];
  if (old >= 0 && old !== civ.id) civTilesRemove(old, ch.key, idx);
  ch.owner[idx] = civ.id;
  ch.life[idx] = 255;
  ch.rev[idx] = (ch.rev[idx]+1) & 0xffff;
  if (ch.terr) ch.terr.dirty = true; if (ch.img) ch.img.dirty = true;
  civTilesAdd(civ.id, ch.key, idx);
}
function civTilesAdd(id, key, idx){
  if (id < 0) return;
  key = (typeof key === 'string') ? +key : key;
  let tc = W.civTiles.get(id);
  if (!tc) { tc = new Map(); W.civTiles.set(id, tc); }
  key = (typeof key === 'string') ? +key : key;
  let s = tc.get(key);
  if (!s) { s = new Set(); tc.set(key, s); }
  s.add(idx);
}
function civTilesRemove(id, key, idx){
  const tc = W.civTiles.get(id);
  if (!tc) return;
  key = (typeof key === 'string') ? +key : key;
  const s = tc.get(key);
  if (s) { s.delete(idx); if (s.size === 0) tc.delete(key); }
}
function clearCivTiles(id){
  const tc = W.civTiles.get(id);
  if (!tc) return;
  for (const [key, s] of tc){
    const ch = getChunkByKey(key);
    if (ch){ for (const idx of s){ ch.owner[idx] = -1; ch.life[idx] = 0; } if (ch.terr) ch.terr.dirty = true; }
  }
  tc.clear();
}
/* chunk 内的邻接判定（越界用边界邻居 chunk） */
function hasAdjacentLocal(ch, x, y, id){
  const o = ch.owner;
  if (x>0   && o[y*CHUNK+x-1]===id) return true;
  if (x<CHUNK-1 && o[y*CHUNK+x+1]===id) return true;
  if (y>0   && o[(y-1)*CHUNK+x]===id) return true;
  if (y<CHUNK-1 && o[(y+1)*CHUNK+x]===id) return true;
  // 跨 chunk 边界：检查相邻 chunk 的一列
  if (x===0){ const n = getChunk(ch.cx-1,ch.cy); if (n && n.owner[y*CHUNK+CHUNK-1]===id) return true; }
  if (x===CHUNK-1){ const n = getChunk(ch.cx+1,ch.cy); if (n && n.owner[y*CHUNK]===id) return true; }
  if (y===0){ const n = getChunk(ch.cx,ch.cy-1); if (n && n.owner[(CHUNK-1)*CHUNK+x]===id) return true; }
  if (y===CHUNK-1){ const n = getChunk(ch.cx,ch.cy+1); if (n && n.owner[x]===id) return true; }
  return false;
}
function hasAdjacentGlobal(gx, gy, id){
  const cx = Math.floor(gx/CHUNK), cy = Math.floor(gy/CHUNK);
  const ch = getChunk(cx,cy) || makeChunk(cx,cy);
  return hasAdjacentLocal(ch, gx - cx*CHUNK, gy - cy*CHUNK, id);
}
function ownerAt(gx, gy){
  const cx = Math.floor(gx/CHUNK), cy = Math.floor(gy/CHUNK);
  const ch = getChunk(cx,cy);
  if (!ch) return -1;
  return ch.owner[(gy-cy*CHUNK)*CHUNK + (gx-cx*CHUNK)];
}
function isFree(gx, gy){ return ownerAt(gx,gy) === -1; }
/* 取(或建)元胞所属 chunk */
function chunkFor(gx, gy){
  const cx = Math.floor(gx/CHUNK), cy = Math.floor(gy/CHUNK);
  const ch = getChunk(cx,cy);
  return ch || makeChunk(cx,cy);
}
/* 遍历视野内的 chunk；只返回「存在（非 null）」的 chunk */

/* 文明领土采样：遍历 civTiles（不再全图扫描） */
function eachCivCell(civ, fn, maxN){
  const tc = W.civTiles.get(civ.id);
  if (!tc) return 0;
  let n = 0;
  for (const [key, s] of tc){
    const ch = getChunkByKey(key);
    if (!ch) continue;
    for (const idx of s){
      fn(ch, idx);
      if (++n >= (maxN||Infinity)) return n;
    }
  }
  return n;
}
/* 随机取一个该文明元胞（带取样上限，避免扫全量） */
function pickCivCell(civ, maxN){
  const tc = W.civTiles.get(civ.id);
  if (!tc || !tc.size) return null;
  const keys = [...tc.keys()];
  let tries = 0;
  while (tries++ < (maxN||48)){
    const key = keys[(Math.random()*keys.length)|0];
    const s = tc.get(key);
    if (!s || !s.size) continue;
    let i = 0, target = (Math.random()*s.size)|0, idx = -1;
    for (const v of s){ if (i++===target){ idx = v; break; } }
    if (idx < 0) continue;
    const ch = getChunkByKey(key);
    if (!ch) continue;
    return { ch, idx, gx: ch.cx*CHUNK + (idx % CHUNK), gy: ch.cy*CHUNK + ((idx/CHUNK)|0) };
  }
  return null;
}
function countsync(civ){ civ.tiles = civCellCount(civ); return civ.tiles; }
