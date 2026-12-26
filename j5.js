/* ------------------------------------------------------------------ 16. 无限宇宙：兴趣点 / 自动生成 / 开场镜头 */
const GEN_RARITY = 18;          // 每隔多少大格出现一个文明簇
const NEAR_R = 3;               // 母星附近的"定居带"（大格）
const FAR_R = 11;               // 最远可能出现的文明簇（大格）
const TOOL_GLYPH = { inspect:'', spawn:'✳', nova:'☄', drought:'⌛', boost:'✚', plague:'☣', peace:'✌' };
const touchCursor = { x:null, y:null };

function interestAdd(gx, gy, radTiles){
  const r = Math.max(40, (radTiles||6)*SUB);
  const c0x = Math.floor((gx-r)/CHUNK), c1x = Math.floor((gx+r)/CHUNK);
  const c0y = Math.floor((gy-r)/CHUNK), c1y = Math.floor((gy+r)/CHUNK);
  for (let cy=c0y; cy<=c1y; cy++) for (let cx=c0x; cx<=c1x; cx++){
    const k = ckey(cx,cy);
    let n = W.chunks.get(k);
    if (!n) { n = makeChunk(cx,cy); n.interest = 1; }
    else n.interest = Math.max(n.interest || 0, 1);
  }
}
/* 在远离已知文明的地方播种文明簇 */
function farFromTerritory(gx, gy, minDist){
  const m2 = minDist*minDist;
  for (const c of W.civs){
    if (!c.alive) continue;
    const dx = c.core.x*SUB - gx, dy = c.core.y*SUB - gy;
    if (dx*dx+dy*dy < m2) return false;
  }
  return true;
}
/* 长出一个自然的文明簇：中心 + 不规则外缘 + 内部空洞 */
function spawnClusterAt(gx, gy, r, aff){
  if (W.civs.length >= W.cap) return null;
  const o = aff ? {R:rint(80,240), E:rint(60,230), B:rint(40,220)} : undefined;
  const civ = spawnAt(gx, gy, o, true);
  const lim = r*SUB;
  for (let dy=-lim; dy<=lim; dy++) for (let dx=-lim; dx<=lim; dx++){
    const d = Math.hypot(dx,dy);
    if (d > lim*(0.72 + 0.3*Math.random())) continue;
    const x = gx+dx, y = gy+dy;
    if (ownerAt(x,y) !== -1) continue;
    setOwner(x, y, civ);
  }
  for (let k=0;k<Math.floor(lim*0.6);k++){
    const x = gx + rint(-lim,lim), y = gy + rint(-lim,lim);
    if (Math.hypot(x-gx,y-gy) > lim*0.6) continue;
    if (ownerAt(x,y) !== civ.id) continue;
    const ch = chunkFor(x,y);
    const idx = ((y - ch.cy*CHUNK)*CHUNK) + (x - ch.cx*CHUNK);
    ch.owner[idx] = -1; ch.life[idx] = 0; ch.terr && (ch.terr.dirty = true);
    civTilesRemove(civ.id, ch.key, idx);
  }
  civ.tiles = civCellCount(civ);
  return civ;
}
/* 世界生成：初始文明散布在奠基星域，其余宇宙随探索逐步展开 */
function generateWorld(){
  W.chunks.clear(); W.civTiles.clear(); W.civs.length = 0;
  W.nextId = 1; W.dead = 0; W.time = 0; W.wars = {}; W.fx.length = 0;
  W.cap = 4; W.capCity = 22;
  closeCard(); W.follow = -1;
  if (logBody) logBody.innerHTML = '';
  W.genRad = 0;
  for (let i=0;i<6;i++){
    const ang = i/6*TAU + rnd(0.5);
    const d = rnd(F*0.6, F*0.25);
    const gx = Math.round(F + Math.cos(ang)*d), gy = Math.round(F + Math.sin(ang)*d);
    spawnClusterAt(gx, gy, rnd(7,4), true);
  }
  logEvent('cosmic', '宇宙纪年开始。视野之外的星系缓缓展开，'+W.civs.length+' 个文明在奠基星域的星尘里点亮。');
  updateClock();
}
/* 镜头跟随：锁定最大的文明 */
function autoFollowBest(immediate){
  const live = liveCivs();
  if (!live.length){ W.follow = -1; return; }
  let best = live[0];
  for (const c of live) if (c.tiles > best.tiles) best = c;
  W.follow = best.id;
  Cv.tz = Cv.zoom = clamp(Math.min(Cv.w, Cv.h) / (F*SUB*1.15), 0.8, 2.4);
  const cy0 = uiTop>0 ? (Cv.h + uiTop - uiBottom)/2 : Cv.h/2;
  Cv.tx = Cv.ttx = Cv.w/2 - best.core.x*SUB*Cv.zoom;
  Cv.ty = Cv.tty = cy0 - best.core.y*SUB*Cv.zoom;
  if (immediate) { Cv.tx = Cv.ttx; Cv.ty = Cv.tty; }
}
/* 每个逻辑帧末：扩张视野、在远处生成新的文明簇 */
function updateUniverse(){
  W.cap = 4 + Math.floor(W.time/80000);
  let far = 0;
  for (const c of liveCivs()){
    const d = Math.max(Math.abs(c.core.x-F), Math.abs(c.core.y-F))/SUB;
    far = Math.max(far, d);
  }
  W.genRad = Math.max(W.genRad, far + FAR_R);
  if (liveCivs().length < W.cap && Math.random() < 0.25){
    for (let t=0;t<6;t++){
      const ang = rnd(TAU);
      const d = rnd(W.genRad, NEAR_R*4)*SUB;
      const gx = Math.round(F + Math.cos(ang)*d), gy = Math.round(F + Math.sin(ang)*d);
      if (!farFromTerritory(gx, gy, 9*SUB)) continue;
      spawnClusterAt(gx, gy, rnd(9,5), true);
      break;
    }
  }
}
