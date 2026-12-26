/* ------------------------------------------------------------------ 13. 渲染：视口与 chunk 缓存 */
const bgCanvas = document.createElement('canvas');
let bgReady = false;

/* 星云背景：一次性生成 512² 可平铺噪声，随视口无限滚动 */
function buildBackground(seed){
  W.noise = makeNoise(seed);
  const N = 512;
  bgCanvas.width = N; bgCanvas.height = N;
  const c2 = bgCanvas.getContext('2d');
  const img = c2.createImageData(N,N);
  const nz = W.noise;
  const neb = [];
  for (let i=0;i<7;i++) neb.push({ x:rnd(N), y:rnd(N), r:rnd(150,50), h:rnd(360,0), a:rnd(0.5,0.18) });
  for (let y=0;y<N;y++) for (let x=0;x<N;x++){
    const v = (nz(x/N*3.1, y/N*3.1, 4)+1)*0.5;
    const v2= (nz(x/N*7.5+11, y/N*7.5+3, 3)+1)*0.5;
    let r=2,g=4,b=10;
    b += v*10; r += v2*3; g += v2*4;
    for (const nb of neb){
      let dx = Math.abs(x-nb.x), dy=Math.abs(y-nb.y);
      if (dx>N/2) dx=N-dx; if (dy>N/2) dy=N-dy;
      const d = Math.sqrt(dx*dx+dy*dy)/nb.r;
      if (d<1){
        const f = (1-d)*(1-d)*nb.a*v2;
        const cr = Math.cos(nb.h*0.017)*127+128, cg=Math.cos((nb.h-120)*0.017)*127+128, cb=Math.cos((nb.h-240)*0.017)*127+128;
        r += cr*f; g += cg*f; b += cb*f;
      }
    }
    const o = (y*N+x)*4;
    img.data[o]   = clamp(r,0,255);
    img.data[o+1] = clamp(g,0,255);
    img.data[o+2] = clamp(b,0,255);
    img.data[o+3] = 255;
  }
  c2.putImageData(img,0,0);
  W.dust = [];
  for (let i=0;i<420;i++) W.dust.push({ x:rnd(1), y:rnd(1), s:rnd(1.6,0.3), a:rnd(0.9,0.15), ph:rnd(6.28) });
  bgReady = true;
}

/* 背景层（星云 + 星尘），永远铺满视口 —— 无限画布没有"世界边缘" */
function drawStarfield(t){
  const w = Cv.w, h = Cv.h;
  ctx.fillStyle = '#03050b'; ctx.fillRect(0,0,w,h);
  if (bgReady){
    const sc = ENV.isPhone ? 1.6 : 2.2;
    const bw = bgCanvas.width*sc, bh = bgCanvas.height*sc;
    const ox = ((Cv.tx*0.12) % bw + bw) % bw - bw;
    const oy = ((Cv.ty*0.12) % bh + bh) % bh - bh;
    ctx.globalAlpha = 0.95;
    for (let x=ox; x<w; x+=bw) for (let y=oy; y<h; y+=bh) ctx.drawImage(bgCanvas, x, y, bw, bh);
    ctx.globalAlpha = 1;
  }
  const par = 0.2*(Cv.tz*0.2+0.3);
  for (const d of W.dust){
    const x = ((d.x*w*3 + Cv.tx*par) % (w*3) + w*3) % (w*3) - w;
    const y = ((d.y*h*3 + Cv.ty*par) % (h*3) + h*3) % (h*3) - h;
    if (x<-4||x>w+4||y<-4||y>h+4) continue;
    const tw = 0.55 + 0.45*Math.sin(t*0.002 + d.ph);
    ctx.globalAlpha = d.a*tw;
    ctx.fillStyle = '#cfe8ff';
    ctx.fillRect(x, y, d.s, d.s);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* chunk 的领地图层：懒创建 96×96 的 ImageData，按视口裁剪绘制 */
function getChunkTerrain(ch){
  if (ch.terr && !ch.terr.dirty) return ch.terr;
  if (!ch.terr){
    const cv = document.createElement('canvas');
    cv.width = CHUNK; cv.height = CHUNK;
    ch.img = cv.getContext('2d');
    ch.terr = { cv, ctx: ch.img, imgData: ch.img.createImageData(CHUNK, CHUNK), dirty: true };
  }
  const td = ch.terr.imgData;
  const data = td.data;
  const cmap = new Map();
  for (const c of W.civs) if (c.alive) cmap.set(c.id, c.colors);
  for (let i=0;i<NCELL;i++){
    const id = ch.owner[i];
    const col = id>=0 ? cmap.get(id) : null;
    const oo = i*4;
    if (col){
      const life = (ch.life[i] || 255)/255;
      data[oo] = col.r; data[oo+1] = col.g; data[oo+2] = col.b;
      data[oo+3] = 255*life;
    } else data[oo+3] = 0;
  }
  ch.terr.ctx.putImageData(td, 0, 0);
  ch.terr.dirty = false;
  return ch.terr;
}

/* 可见 chunk 列表 */
const _vis = [];
function collectVisible(){
  _vis.length = 0;
  const s = SUB*Cv.zoom;
  const x0 = Math.floor(-Cv.tx/s/CHUNK), x1 = Math.floor((Cv.w-Cv.tx)/s/CHUNK);
  const y0 = Math.floor(-Cv.ty/s/CHUNK), y1 = Math.floor((Cv.h-Cv.ty)/s/CHUNK);
  for (let cy=y0; cy<=y1; cy++) for (let cx=x0; cx<=x1; cx++){
    const ch = W.chunks.get(ckey(cx,cy));
    if (ch) _vis.push(ch);
  }
  return _vis;
}
/* 只渲染有领土的 chunk */
let _hasTerritory = 0;
function renderTerritory(){
  const s = SUB*Cv.zoom;
  const vis = collectVisible();
  let n = 0;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  for (const ch of vis){
    let any = false;
    const o = ch.owner;
    for (const id of W.civTiles.keys()){ if (W.civTiles.get(id).has(ch.key)){ any = true; break; } }
    if (!any) continue;
    const t = getChunkTerrain(ch);
    ctx.globalAlpha = 0.45;
    ctx.drawImage(t.cv, ch.cx*CHUNK*s + Cv.tx, ch.cy*CHUNK*s + Cv.ty, CHUNK*s, CHUNK*s);
    n++;
    // 辉光（低倍率时）
    if (Cv.zoom < 6){
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28;
      ctx.drawImage(t.cv, ch.cx*CHUNK*s + Cv.tx, ch.cy*CHUNK*s + Cv.ty, CHUNK*s, CHUNK*s);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.45;
    }
  }
  _hasTerritory = n;
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
}

/* 边界线：只描可见 chunk 内、与外部不同的边 */
function renderBorders(){
  const s = SUB*Cv.zoom;
  if (s < 1.2) return;
  const vis = collectVisible();
  ctx.beginPath();
  ctx.lineWidth = Math.max(0.6, s*0.1);
  for (const ch of vis){
    const tc = new Set();
    for (const id of W.civTiles.keys()) { const set = W.civTiles.get(id); if (set.has(ch.key)) tc.add(id); }
    if (!tc.size) continue;
    const o = ch.owner;
    for (let y=0;y<CHUNK;y++){
      const gy = ch.cy*CHUNK + y;
      for (let x=0;x<CHUNK;x++){
        const i = y*CHUNK+x;
        const id = o[i];
        if (id<0 || !tc.has(id)) continue;
        const gx = ch.cx*CHUNK + x;
        // 左右
        if (x===0 ? (getChunk(ch.cx-1,ch.cy)||{}).owner?.[y*CHUNK+CHUNK-1]!==id : o[i-1]!==id){
          ctx.moveTo(gx*s+Cv.tx, gy*s+Cv.ty); ctx.lineTo(gx*s+Cv.tx, (gy+1)*s+Cv.ty);
        }
        if (y===0 ? (getChunk(ch.cx,ch.cy-1)||{}).owner?.[(CHUNK-1)*CHUNK+x]!==id : o[i-CHUNK]!==id){
          ctx.moveTo(gx*s+Cv.tx, gy*s+Cv.ty); ctx.lineTo((gx+1)*s+Cv.tx, gy*s+Cv.ty);
        }
      }
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.stroke();
  // 选中文明高亮
  const sel = civById(W.selected);
  if (sel && sel.alive && W.civTiles.get(sel.id)){
    ctx.beginPath();
    for (const [key, set] of W.civTiles.get(sel.id)){
      const ch = W.chunks.get(key);
      if (!ch) continue;
      const o = ch.owner;
      for (const idx of set){
        const x = idx%CHUNK, y = (idx/CHUNK)|0;
        const gx = ch.cx*CHUNK+x, gy = ch.cy*CHUNK+y;
        const L = x===0 ? ((getChunk(ch.cx-1,ch.cy)||{owner:null}).owner||{})[y*CHUNK+CHUNK-1] : o[idx-1];
        const R = x===CHUNK-1 ? ((getChunk(ch.cx+1,ch.cy)||{owner:null}).owner||{})[y*CHUNK] : o[idx+1];
        const U = y===0 ? ((getChunk(ch.cx,ch.cy-1)||{owner:null}).owner||{})[(CHUNK-1)*CHUNK+x] : o[idx-CHUNK];
        const D = y===CHUNK-1 ? ((getChunk(ch.cx,ch.cy+1)||{owner:null}).owner||{})[x] : o[idx+CHUNK];
        if (L!==sel.id){ ctx.moveTo(gx*s+Cv.tx,gy*s+Cv.ty); ctx.lineTo(gx*s+Cv.tx,(gy+1)*s+Cv.ty); }
        if (R!==sel.id){ ctx.moveTo((gx+1)*s+Cv.tx,gy*s+Cv.ty); ctx.lineTo((gx+1)*s+Cv.tx,(gy+1)*s+Cv.ty); }
        if (U!==sel.id){ ctx.moveTo(gx*s+Cv.tx,gy*s+Cv.ty); ctx.lineTo((gx+1)*s+Cv.tx,gy*s+Cv.ty); }
        if (D!==sel.id){ ctx.moveTo(gx*s+Cv.tx,(gy+1)*s+Cv.ty); ctx.lineTo((gx+1)*s+Cv.tx,(gy+1)*s+Cv.ty); }
      }
    }
    ctx.strokeStyle = css(sel.colors,0.95);
    ctx.lineWidth = Math.max(1, s*0.18);
    ctx.stroke();
  }
}

/* 文明母星 */
function worldToScreen(gx, gy){ return [gx*Cv.zoom + Cv.tx, gy*Cv.zoom + Cv.ty]; }
function renderCores(t){
  const s = SUB*Cv.zoom;
  for (const c of W.civs){
    if (!c.alive) continue;
    const px = c.core.x*SUB*Cv.zoom + Cv.tx;
    const py = c.core.y*SUB*Cv.zoom + Cv.ty;
    if (px<-80||px>Cv.w+80||py<-80||py>Cv.h+80) continue;
    const baseR = clamp(s*1.1, 2.2, 14);
    const halo = !!W.settings.halo;
    const pulse = 0.75 + 0.25*Math.sin(t*0.003 + c.id);
    const glowR = halo ? baseR*(3.4 + (c.level>=4?2.5:0)) * pulse : baseR*0.9;
    if (W.settings.particles && halo){
      ctx.fillStyle = css(c.colors, 0.75);
      for (let k=0;k<5;k++){
        const a = t*0.00045*(1+k*0.37) + c.id*1.7 + k*1.256;
        const rr = glowR*(0.55 + 0.16*k) * (1+0.12*Math.sin(t*0.002+k));
        ctx.beginPath();
        ctx.arc(px + Math.cos(a)*rr, py + Math.sin(a)*rr*0.72, Math.max(0.8, baseR*0.12), 0, TAU);
        ctx.fill();
      }
    }
    const g = ctx.createRadialGradient(px,py,0,px,py,glowR);
    g.addColorStop(0, css(c.colors, 0.55));
    g.addColorStop(0.35, css(c.colors, 0.18));
    g.addColorStop(1, css(c.colors, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px,py,glowR,0,TAU); ctx.fill();
    ctx.fillStyle = css(c.colors, 1);
    ctx.beginPath(); ctx.arc(px,py,baseR,0,TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,'+(0.55+0.35*Math.sin(t*0.006+c.id))+')';
    ctx.beginPath(); ctx.arc(px,py,baseR*0.45,0,TAU); ctx.fill();
    if (c.level>=4 && halo){
      for (let k=0;k<3;k++){
        const a = t*0.001*(k+1)*0.6 + c.id;
        const rr = baseR*(2.4 + k*0.9);
        ctx.strokeStyle = 'rgba(255,220,140,'+((0.5-k*0.12)*(1+Math.sin(t*0.004+k))*0.5)+')';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(px,py, rr, rr*0.42, a, 0, TAU);
        ctx.stroke();
      }
    }
    if (Cv.zoom > (ENV.isPhone ? 1.8 : 2.4)){
      const fs = clamp(Cv.zoom*2.6, 9, 13);
      ctx.font = '700 '+fs+'px "PingFang SC","Microsoft YaHei",system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      const label = c.name;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(px-tw/2-4, py-glowR-fs-8, tw+8, fs+5);
      ctx.fillStyle = css(c.colors,1);
      ctx.fillText(label, px, py-glowR-5);
    }
  }
}

/* 外交 / 战争连线 */
function renderLinks(){
  const list = W.civs.filter(c=>c.alive);
  ctx.lineWidth = 1;
  for (let i=0;i<list.length;i++){
    const c = list[i];
    const strong = [];
    for (const k in c.relations){
      const o = civById(+k);
      if (!o || !o.alive || o.id < c.id) continue;
      if (civDist(c,o) > 8) continue;
      if (Math.abs(c.relations[o.id]) > 25) strong.push([o, c.relations[o.id]]);
    }
    for (const [o, rel] of strong.slice(0,2)){
      const [x1,y1] = [c.core.x*SUB*Cv.zoom+Cv.tx, c.core.y*SUB*Cv.zoom+Cv.ty];
      const [x2,y2] = [o.core.x*SUB*Cv.zoom+Cv.tx, o.core.y*SUB*Cv.zoom+Cv.ty];
      ctx.strokeStyle = rel>=0 ? 'rgba(140,255,220,0.2)' : 'rgba(255,140,140,0.2)';
      ctx.setLineDash([2,6]);
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const k in W.wars){
    const w = W.wars[k];
    const a = civById(w.attacker), b = civById(w.defender);
    if (!a||!b||!a.alive||!b.alive) continue;
    const x1=a.core.x*SUB*Cv.zoom+Cv.tx, y1=a.core.y*SUB*Cv.zoom+Cv.ty;
    const x2=b.core.x*SUB*Cv.zoom+Cv.tx, y2=b.core.y*SUB*Cv.zoom+Cv.ty;
    const t = (performance.now()%1200)/1200;
    ctx.strokeStyle = 'rgba(255,90,90,'+(0.4+0.35*Math.sin(t*12))+')';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6,4]);
    ctx.lineDashOffset = -t*20;
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    const mx=(x1+x2)/2, my=(y1+y2)/2;
    ctx.fillStyle = 'rgba(255,120,80,'+(0.4+0.4*Math.sin(t*20))+')';
    ctx.beginPath(); ctx.arc(mx,my, 3+2*Math.sin(t*9), 0, TAU); ctx.fill();
  }
}

/* 特效：环形脉冲 / 光束 / 超新星 */
function renderFx(dt){
  for (let i=W.fx.length-1;i>=0;i--){
    const f = W.fx[i];
    if (f.type==='pending') continue;
    f.t += dt;
    const p = clamp(f.t/1.2,0,1);
    if (f.type==='ring'){
      const r = lerp(f.r, f.max, p);
      const px = f.x*SUB*Cv.zoom + Cv.tx, py = f.y*SUB*Cv.zoom + Cv.ty;
      ctx.strokeStyle = css(f.color, (1-p)*0.9);
      ctx.lineWidth = 2*(1-p)+0.5;
      ctx.beginPath(); ctx.arc(px,py,r*SUB*Cv.zoom,0,TAU); ctx.stroke();
    } else if (f.type==='beam'){
      const x1=f.x*SUB*Cv.zoom+Cv.tx, y1=f.y*SUB*Cv.zoom+Cv.ty;
      const x2=f.x2*SUB*Cv.zoom+Cv.tx, y2=f.y2*SUB*Cv.zoom+Cv.ty;
      ctx.strokeStyle = css(f.color, (1-p)*0.8);
      ctx.lineWidth = 3*(1-p)+0.4;
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
    } else if (f.type==='nova'){
      const px=f.x*SUB*Cv.zoom+Cv.tx, py=f.y*SUB*Cv.zoom+Cv.ty;
      const r = lerp(2, f.max*SUB*Cv.zoom, p);
      const g = ctx.createRadialGradient(px,py,0,px,py,r);
      g.addColorStop(0,'rgba(255,255,255,'+(1-p)+')');
      g.addColorStop(0.4,'rgba(255,200,120,'+(0.7*(1-p))+')');
      g.addColorStop(1,'rgba(255,90,60,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(px,py,r,0,TAU); ctx.fill();
    }
    if (p >= 1) W.fx.splice(i,1);
  }
}

/* ------------------------------------------------------------------ 14. 主循环 */
let lastT = performance.now(), fpsAcc = 0, fpsCnt = 0, lastFpsT = lastT, lastCardT = 0;
let simAcc = 0;
function frame(now){
  const rawDt = (now - lastT)/1000;
  const dt = Math.min(rawDt, 0.1);
  lastT = now;
  if (W.running && W.speed>0){
    simAcc += dt*W.speed*STEPS_PER_SEC;
    let steps = 0;
    while (simAcc >= 1 && steps < 12){
      logicStep(1/STEPS_PER_SEC);
      simAcc -= 1; steps++;
    }
  }
  Cv.zoom = lerp(Cv.zoom, Cv.tz, 1-Math.pow(0.0016, dt));
  if (W.follow >= 0){
    const c = civById(W.follow);
    if (c && c.alive){
      const cy0 = uiTop>0 ? (Cv.h + uiTop - uiBottom)/2 : Cv.h/2;
      Cv.ttx = Cv.w/2 - c.core.x*SUB*Cv.zoom;
      Cv.tty = cy0 - c.core.y*SUB*Cv.zoom;
    } else W.follow = -1;
  }
  Cv.tx = lerp(Cv.tx, Cv.ttx, 1-Math.pow(0.0009, dt));
  Cv.ty = lerp(Cv.ty, Cv.tty, 1-Math.pow(0.0009, dt));
  // 领地生命值回弹动画（只处理可见 chunk）
  for (const ch of collectVisible()){
    const life = ch.life, owner = ch.owner;
    let need = false;
    for (let i=0;i<NCELL;i++){ if (owner[i]>=0 && life[i]<255){ life[i] = Math.min(255, life[i]+6); need = true; } }
    if (need && ch.terr) ch.terr.dirty = true;
  }
  drawStarfield(now);
  renderTerritory();
  if (W.settings.borders) renderBorders();
  if (W.settings.links) renderLinks();
  renderCores(now);
  renderFx(dt);
  drawCursor();
  fpsAcc += rawDt; fpsCnt++;
  if (now - lastFpsT > 480){
    const f = fpsCnt/Math.max(fpsAcc, 0.001);
    const el = document.getElementById('fps'); if (el) el.textContent = f.toFixed(0);
    fpsAcc=0; fpsCnt=0; lastFpsT = now;
    updateClock();
  }
  if (W.selected>=0 && now - lastCardT > 240){ lastCardT = now; updateCard(); }
  requestAnimationFrame(frame);
}
function drawCursor(){
  if (W.tool==='inspect' || !isTouch && !mouse.inside) return;
  const x = isTouch ? touchCursor.x : mouse.x, y = isTouch ? touchCursor.y : mouse.y;
  if (x===null) return;
  const label = TOOL_GLYPH[W.tool] || '';
  const rad = ENV.isPhone ? 22 : 11;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = (ENV.isPhone?15:12)+'px system-ui';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(label, x, y);
}

/* ------------------------------------------------------------------ 15. HUD 时钟 */
function updateClock(){
  const yEl = document.getElementById('yearTxt'); if (yEl) yEl.textContent = '第 '+fmt(W.time)+' 年';
  const live = liveCivs().length;
  const st = !W.running ? '时间已冻结' : W.speed===1?'宇宙自然演进':W.speed===2?'时间加速 ×2':W.speed===5?'时间洪流 ×5':'待观测';
  const sEl = document.getElementById('stateTxt'); if (sEl) sEl.textContent = st;
  const cEl = document.getElementById('civN'); if (cEl) cEl.textContent = live;
  const dEl = document.getElementById('deadN'); if (dEl) dEl.textContent = W.dead;
}
