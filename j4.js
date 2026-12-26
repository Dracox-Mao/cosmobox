/* ------------------------------------------------------------------ 17. 输入：鼠标 / 触控（自动适配） */
const mouse = { x:0, y:0, inside:false, down:false, moved:0, lastX:0, lastY:0 };
const pointers = new Map();
let pinch = null;

canvas.addEventListener('wheel', e=>{
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY*0.0016));
}, { passive:false });

canvas.addEventListener('mousemove', e=>{
  mouse.x=e.clientX; mouse.y=e.clientY; mouse.inside=true;
  mouse.lastX2 = e.clientX; mouse.lastY2 = e.clientY;
  if (mouse.down){
    Cv.ttx += e.clientX - mouse.lastX;
    Cv.tty += e.clientY - mouse.lastY;
    Cv.tx = Cv.ttx; Cv.ty = Cv.tty;
    mouse.moved += Math.abs(e.clientX-mouse.lastX)+Math.abs(e.clientY-mouse.lastY);
    mouse.lastX=e.clientX; mouse.lastY=e.clientY;
  }
});
canvas.addEventListener('mouseleave', ()=> mouse.inside=false);
canvas.addEventListener('mousedown', e=>{
  if (e.button===2) return;
  mouse.down=true; mouse.moved=0;
  mouse.lastX=e.clientX; mouse.lastY=e.clientY;
  mouse.x=e.clientX; mouse.y=e.clientY;
});
window.addEventListener('mouseup', e=>{
  if (!mouse.down) return;
  mouse.down=false;
  if (mouse.moved < 6) handleClick(e.clientX, e.clientY);
});
canvas.addEventListener('contextmenu', e=>{ e.preventDefault(); closeCard(); });

canvas.addEventListener('touchstart', e=>{
  for (const t of e.changedTouches) pointers.set(t.identifier, {x:t.clientX, y:t.clientY});
  if (pointers.size===2){
    const p = [...pointers.values()];
    pinch = { d: Math.hypot(p[0].x-p[1].x, p[0].y-p[1].y), cx:(p[0].x+p[1].x)/2, cy:(p[0].y+p[1].y)/2 };
  } else if (pointers.size===1){
    const t = [...pointers.values()][0];
    mouse.down=true; mouse.moved=0; mouse.lastX=t.x; mouse.lastY=t.y;
    touchCursor.x = t.x; touchCursor.y = t.y;
  }
  e.preventDefault();
}, {passive:false});
canvas.addEventListener('touchmove', e=>{
  e.preventDefault();
  for (const t of e.changedTouches) if (pointers.has(t.identifier)) pointers.set(t.identifier, {x:t.clientX, y:t.clientY});
  if (pointers.size===2 && pinch){
    const p=[...pointers.values()];
    const d = Math.hypot(p[0].x-p[1].x, p[0].y-p[1].y);
    const cx=(p[0].x+p[1].x)/2, cy=(p[0].y+p[1].y)/2;
    if (pinch.d>0) zoomAt(cx, cy, d/pinch.d);
    Cv.ttx += cx-pinch.cx; Cv.tty += cy-pinch.cy;
    Cv.tx = Cv.ttx; Cv.ty = Cv.tty;
    mouse.moved += 10;
    pinch = { d, cx, cy };
  } else if (pointers.size===1){
    const t=[...pointers.values()][0];
    touchCursor.x = t.x; touchCursor.y = t.y;
    if (mouse.down){
      Cv.ttx += t.x-mouse.lastX; Cv.tty += t.y-mouse.lastY;
      Cv.tx = Cv.ttx; Cv.ty = Cv.tty;
      mouse.moved += Math.abs(t.x-mouse.lastX)+Math.abs(t.y-mouse.lastY);
      mouse.lastX=t.x; mouse.lastY=t.y; mouse.x=t.x; mouse.y=t.y; mouse.inside=true;
    }
  }
}, {passive:false});
canvas.addEventListener('touchend', e=>{
  e.preventDefault();
  for (const t of e.changedTouches) pointers.delete(t.identifier);
  if (pointers.size===0){
    if (mouse.down && mouse.moved < 8) handleClick(mouse.lastX, mouse.lastY);
    mouse.down=false; pinch=null;
    touchCursor.x = null;
  } else if (pointers.size<2) pinch=null;
}, {passive:false});

function handleClick(sx,sy){
  const [cx,cy] = screenToCell(sx,sy);
  const id = ownerAt(cx,cy);
  if (W.tool==='inspect'){
    if (id>=0){ const c=civById(id); if (c){ W.selected=id; openCard(c); return; } }
    closeCard();
    return;
  }
  if (W.tool==='spawn'){
    if (id>=0){ toast('该星域已有文明存在'); return; }
    spawnClusterAt(cx, cy, rnd(5,3), false);
    return;
  }
  if (W.tool==='nova'){ novaAt(cx,cy); return; }
  if (W.tool==='drought' || W.tool==='peace' || W.tool==='boost' || W.tool==='plague'){
    let c = id>=0 ? civById(id) : null;
    if (!c){
      // 触摸设备：点偏了就找最近文明
      let best=null, bd=1e9;
      for (const o of liveCivs()){
        const d = Math.hypot(o.core.x*SUB-cx, o.core.y*SUB-cy);
        if (d<bd){ bd=d; best=o; }
      }
      if (best && bd < 30) c = best;
    }
    if (!c){ toast('请点击一个文明'); return; }
    if (W.tool==='drought'){ droughtCiv(c); return; }
    if (W.tool==='peace'){ peaceAt(c.id); return; }
    if (W.tool==='boost'){
      c.tech += c.need*0.55; c.social = clamp(c.social+22,0,100); c.E=clamp(c.E+14,0,255); c.refresh();
      logEvent('up', cname(c)+' 获得造物主的灵感灌注，文明机能大幅提升。');
      toast('已灌注 '+c.name);
      return;
    }
    if (W.tool==='plague'){
      c.pop *= 0.55; c.R = clamp(c.R-40,0,255); c.social = clamp(c.social-25,0,100); c.collapseCd=0; c.refresh();
      logEvent('die', cname(c)+' 遭遇幽暗瘟疫，人口锐减、资源枯竭。');
      toast('已降下瘟疫');
      return;
    }
  }
  if (W.tool==='settle'){ /* handled in settle handler */ }
}

/* ------------------------------------------------------------------ 18. 神力 */
function spawnAt(gx,gy,opts,silent){
  const c = new Civ(gx, gy, opts);
  c.core = { x: gx, y: gy };
  c.seedX = gx; c.seedY = gy;
  W.civs.push(c);
  setOwner(gx, gy, c);
  interestAdd(gx, gy, c.radius);
  if (!silent){
    logEvent('up', cname(c)+' 于 (' + Math.round(gx/SUB*10) + '光年, ' + Math.round(gy/SUB*10) + '光年) 处 '+hl('降临')+'，星尘中点亮了一点文明之火。');
    toast('新文明降临：'+c.name);
  }
  return c;
}
function novaAt(cx,cy){
  const R = 9*SUB;
  const hit = new Set();
  const rem = [];
  for (let y=cy-R; y<=cy+R; y++) for (let x=cx-R; x<=cx+R; x++){
    if (Math.hypot(x-cx, y-cy) > R) continue;
    const id = ownerAt(x,y);
    if (id < 0) continue;
    hit.add(id);
    const c = civById(id); if (c) rem.push([x,y,c]);
  }
  for (const [x,y,c] of rem){
    if (Math.random() > 0.85) continue;
    const ch = chunkFor(x,y);
    const idx = (y-ch.cy*CHUNK)*CHUNK + (x-ch.cx*CHUNK);
    ch.owner[idx] = -1; ch.life[idx] = 0; ch.rev[idx]=(ch.rev[idx]+1)&0xffff;
    ch.terr && (ch.terr.dirty = true); ch.img && (ch.img.dirty = true);
    civTilesRemove(c.id, ch.key, idx);
  }
  W.fx.push({ type:'nova', x:cx, y:cy, max:26, life:1, t:0 });
  for (const id of hit){
    const c = civById(id); if (!c) continue;
    c.tiles = civCellCount(c);
    c.pop *= 0.45; c.social = clamp(c.social-30,0,100);
    if (c.tiles <= 4){ killCiv(c,'超新星'); logEvent('die', cname(c)+' 在超新星爆发的辐射中湮灭。'); }
    else logEvent('die', cname(c)+' 的星域遭超新星冲击，大片疆土化为灰烬。');
  }
  toast('超新星爆发');
}
function droughtCiv(c){
  c.R = clamp(c.R-70,0,255); c.pop *= 0.7; c.social = clamp(c.social-15,0,100);
  c.refresh();
  const tc = W.civTiles.get(c.id);
  if (tc){
    const all = [];
    for (const [key, s] of tc) for (const idx of s) all.push([key, idx]);
    let k = Math.floor(all.length*0.12);
    while (k-- > 0 && all.length){
      const i = (Math.random()*all.length)|0;
      const [key, idx] = all.splice(i,1)[0];
      const ch = W.chunks.get(key); if (!ch) continue;
      ch.owner[idx] = -1; ch.life[idx] = 0; ch.terr && (ch.terr.dirty = true);
      civTilesRemove(c.id, key, idx);
    }
  }
  c.tiles = civCellCount(c);
  logEvent('die', cname(c)+' 遭遇资源枯竭惩罚，母星矿业崩盘，属性 R 骤降。');
  toast('资源枯竭');
}
function peaceAt(id){
  const c = civById(id);
  if (!c) return;
  c.B = clamp(c.B-60,0,255);
  c.warTarget = -1; c.mode='expand'; c.refresh();
  for (const k in W.wars){
    const w=W.wars[k];
    if (w.attacker===id || w.defender===id) delete W.wars[k];
  }
  for (const o of W.civs) if (o.warTarget === id){ o.warTarget = -1; o.mode='expand'; }
  c.social = clamp(c.social+12,0,100);
  logEvent('peace', cname(c)+' 被造物主的意志笼罩，猜疑消退，战争倾向归零。');
  toast('强行和平干涉');
}

/* ------------------------------------------------------------------ 19. 检视卡片 */
const card = document.getElementById('card');
const flagCv = document.getElementById('flagCv');
function drawFlag(c){
  const g = flagCv.getContext('2d');
  const S = flagCv.width;
  g.clearRect(0,0,S,S);
  const col = c.colors;
  let s = c.id*2654435761 >>> 0;
  const nrand = ()=>{ s = (s*1664525+1013904223)>>>0; return s/4294967296; };
  g.fillStyle = 'rgba(6,10,18,1)'; g.fillRect(0,0,S,S);
  const style = c.id % 5;
  g.fillStyle = css(col,0.9);
  if (style===0){ g.fillRect(0,0,S,S*0.5); g.fillStyle=css(col,0.35); g.fillRect(0,S*0.5,S,S*0.5); }
  else if (style===1){ g.beginPath(); g.moveTo(0,0); g.lineTo(S,0); g.lineTo(0,S); g.closePath(); g.fill(); }
  else if (style===2){ g.beginPath(); g.arc(S/2,S/2,S*0.42,0,TAU); g.fill(); }
  else if (style===3){ for(let i=0;i<3;i++){ g.fillRect(0, S*(i+0.2)/3.4, S, S*0.16); } }
  else { g.beginPath(); g.moveTo(S/2,0); g.lineTo(S,S/2); g.lineTo(S/2,S); g.lineTo(0,S/2); g.closePath(); g.fill(); }
  for (let i=0;i<14;i++){
    g.fillStyle = 'rgba(255,255,255,'+(0.15+nrand()*0.5)+')';
    g.fillRect(Math.floor(nrand()*S), Math.floor(nrand()*S), 1, 1);
  }
  g.strokeStyle = c.level>=4 ? '#ffd479' : 'rgba(255,255,255,.6)';
  g.lineWidth = 2;
  g.beginPath(); g.arc(S/2,S/2,S/2-2, -1.57, -1.57 + (c.level/5)*TAU); g.stroke();
}
function openCard(c){
  W.selected = c.id;
  drawFlag(c);
  card.classList.add('open');
  document.getElementById('cardClose').style.display = '';
  updateCard(true);
}
function closeCard(){
  W.selected = -1;
  card.classList.remove('open');
}
function updateCard(force){
  const c = civById(W.selected);
  if (!c || !c.alive){ closeCard(); return; }
  document.getElementById('cName').textContent = c.name;
  document.getElementById('cMeta').textContent = c.creed + ' · 母星 ' + Math.round(c.core.x/SUB*10) + ':' + Math.round(c.core.y/SUB*10) + ' 光年';
  const lvEl = document.getElementById('cLvl');
  lvEl.textContent = ROMAN[c.level]+' 级';
  lvEl.style.color = LVL_COLOR[c.level];
  lvEl.style.borderColor = LVL_COLOR[c.level];
  document.getElementById('cTile').textContent = c.tiles;
  document.getElementById('cPop').textContent = fmt(c.pop);
  document.getElementById('cPow').textContent = fmt(c.power);
  document.getElementById('cAge').textContent = fmt(c.age);
  document.getElementById('vR').textContent = c.R;
  document.getElementById('vE').textContent = c.E;
  document.getElementById('vB').textContent = c.B;
  const vs = c.Vs;
  document.getElementById('vV').textContent = vs.toFixed(2);
  document.getElementById('bR').style.width = (c.R/255*100)+'%';
  document.getElementById('bE').style.width = (c.E/255*100)+'%';
  document.getElementById('bB').style.width = (c.B/255*100)+'%';
  document.getElementById('bV').style.width = (vs*100)+'%';
  const war = c.War;
  document.getElementById('vW').textContent = Math.round(war);
  document.getElementById('bW').style.width = clamp(Math.abs(war)/130*100, 0, 100)+'%';
  document.getElementById('bW').style.background = war>0 ? '#ff7a4d' : '#4dd7ff';
  document.getElementById('cPol').textContent = '政体：' + c.polity;
  document.getElementById('cSoc').textContent = '社会发展 ' + Math.round(c.social) + '%';
  if (force) drawFlag(c);
}
document.getElementById('cardClose').onclick = closeCard;
document.getElementById('btnFocus').onclick = ()=>{
  const c = civById(W.selected);
  if (!c) return;
  W.follow = c.id;
  Cv.tz = Math.max(Cv.tz, 4.5);
  centerOn(c.core.x, c.core.y);
  closeCard();
  toast('镜头已锁定 '+c.name);
};
document.getElementById('btnKill').onclick = ()=>{
  const c = civById(W.selected);
  if (!c) return;
  killCiv(c,'天谴');
  logEvent('die', '<'+'b style="color:#ff9b9b">神圣天谴<'+'/b> 降临：'+c.name+' 被从宇宙中抹去。');
  closeCard();
};

/* ------------------------------------------------------------------ 20. 底部托盘 UI */
const panel = document.getElementById('panel');
const tabs = {
  time: ()=> [
    btn('⏸ 暂停', '空格', ()=> setSpeed(0), W.speed===0),
    btn('▶ 1×', '正常', ()=> setSpeed(1), W.speed===1),
    btn('⏩ 2×', '加速', ()=> setSpeed(2), W.speed===2),
    btn('⏭ 5×', '洪流', ()=> setSpeed(5), W.speed===5),
    sep(),
    btn('↻ 重置世界', '清空', ()=> resetWorld(false)),
    btn('✦ 重新随生', '重生', ()=> resetWorld(true)),
  ],
  spawn: ()=> [
    btn('✳ 播种文明', '点画布', ()=> setTool('spawn'), W.tool==='spawn'),
    btn('★ 丰饶文明', 'R 高', ()=> quickSpawn('R'), false),
    btn('➤ 开拓文明', 'E 高', ()=> quickSpawn('E'), false),
    btn('☠ 猜疑文明', 'B 高', ()=> quickSpawn('B'), false),
    btn('◇ 均衡文明', '随机', ()=> quickSpawn('M'), false),
    btn('⊕ 五级降临', 'V 级', ()=> quickSpawn('V'), false),
  ],
  power: ()=> [
    btn('☄ 超新星', '点画布', ()=> setTool('nova'), W.tool==='nova'),
    btn('⌛ 资源枯竭', '点文明', ()=> setTool('drought'), W.tool==='drought'),
    btn('✚ 文明激励', '点文明', ()=> setTool('boost'), W.tool==='boost'),
    btn('☣ 幽暗瘟疫', '点文明', ()=> setTool('plague'), W.tool==='plague'),
    sep(),
    btn('✌ 强行和平', '点文明', ()=> setTool('peace'), W.tool==='peace'),
  ],
  view: ()=> [
    btn('◉ 领地边界', W.settings.borders?'开':'关', ()=>{ W.settings.borders=!W.settings.borders; renderPanel(); }, W.settings.borders),
    btn('✧ 科技光环', W.settings.halo?'开':'关', ()=>{ W.settings.halo=!W.settings.halo; renderPanel(); }, W.settings.halo),
    btn('⇄ 连接线', W.settings.links?'开':'关', ()=>{ W.settings.links=!W.settings.links; renderPanel(); }, W.settings.links),
    sep(),
    btn('⌖ 回归文明', '居中', ()=> autoFollowBest(true), false),
    btn('◎ 适配视野', '缩放', ()=> {
      const live = liveCivs();
      let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
      for (const c of live){ minX=Math.min(minX,c.core.x); maxX=Math.max(maxX,c.core.x); minY=Math.min(minY,c.core.y); maxY=Math.max(maxY,c.core.y); }
      if (!live.length) return;
      const span = Math.max(maxX-minX, maxY-minY, 30)*SUB;
      Cv.tz = clamp(Math.min(Cv.w, Cv.h)/ (span*1.6), Cv.minZoom, 12);
      Cv.ttx = Cv.w/2 - ((minX+maxX)/2)*SUB*Cv.tz;
      Cv.tty = (Cv.h+uiTop-uiBottom)/2 - ((minY+maxY)/2)*SUB*Cv.tz;
    }, false),
  ],
};
let activeTab = 'time';
function btn(label, sub, fn, on){
  const b = document.createElement('button');
  b.className='pbtn'+(on?' on':'');
  b.textContent = label;
  const sp = document.createElement('span');
  sp.className = 'sub'; sp.textContent = sub;
  b.appendChild(sp);
  b.onclick = ()=>{ fn(); };
  return b;
}
const sep = ()=>{ const d=document.createElement('div'); d.className='sep'; return d; };
function renderPanel(){
  panel.innerHTML='';
  panel.classList.add('open');
  tabs[activeTab]().forEach(el=> panel.appendChild(el));
  requestAnimationFrame(measureUI);
  setTimeout(measureUI, 200);
}
function closePanel(){
  panel.classList.remove('open');
  requestAnimationFrame(measureUI);
  setTimeout(measureUI, 200);
}
document.querySelectorAll('.tool').forEach(t=>{
  t.onclick = ()=>{
    const tab = t.dataset.tab;
    if (activeTab===tab && panel.classList.contains('open')){ closePanel(); return; }
    activeTab = tab;
    document.querySelectorAll('.tool').forEach(x=> x.classList.toggle('active', x===t));
    renderPanel();
    if (tab==='spawn') setTool('spawn', true);
    if (tab==='view') setTool('inspect', true);
  };
});
function setTool(t, silent){
  W.tool = t;
  if (!silent) toast('已切换工具：'+({inspect:'检视',spawn:'播种文明',nova:'超新星',drought:'资源枯竭',boost:'文明激励',plague:'瘟疫',peace:'强行和平'}[t]||t));
  if (t==='inspect') closePanel();
  else if (activeTab==='spawn'||activeTab==='power') renderPanel();
  requestAnimationFrame(measureUI);
}
function setSpeed(s){
  W.speed = s; W.running = s>0;
  renderPanel(); updateClock();
}
function quickSpawn(kind){
  let [x2,y2] = screenToCell(Cv.w/2 + rnd(160,-160), Cv.h/2 + rnd(120,-120));
  for (let tries=0; tries<80; tries++){
    if (ownerAt(x2,y2) === -1 && farFromTerritory(x2,y2, 6*SUB)) break;
    x2 += rint(-10,10); y2 += rint(-10,10);
  }
  let o;
  if (kind==='R') o = {R:rint(180,245), E:rint(40,140), B:rint(30,120)};
  else if (kind==='E') o = {R:rint(60,150), E:rint(190,250), B:rint(30,120)};
  else if (kind==='B') o = {R:rint(80,170), E:rint(60,150), B:rint(200,252)};
  else if (kind==='V') o = {R:rint(150,245), E:rint(150,245), B:rint(80,200), tech:2000, level:5};
  spawnClusterAt(x2, y2, rnd(6,4), false) || spawnAt(x2,y2,o);
}

/* ------------------------------------------------------------------ 21. 世界重置 / 启动 */
function resetWorld(random){
  Cv.tz = Cv.zoom = clamp(Math.min(Cv.w,Cv.h)/ (F*SUB*1.1), 0.8, 6);
  Cv.tx = Cv.ttx = Cv.w/2 - F*SUB*Cv.zoom;
  Cv.ty = Cv.tty = (Cv.h+uiTop-uiBottom)/2 - F*SUB*Cv.zoom;
  buildBackground((Math.random()*1e9)|0);
  generateWorld();
  W.speed = Math.max(W.speed, 1); W.running = true;
  renderPanel();
  setTimeout(()=>{ autoFollowBest(true); }, 60);
}

window.addEventListener('keydown', e=>{
  if (e.target && /input|textarea/i.test(e.target.tagName)) return;
  if (e.code==='Space'){ e.preventDefault(); setSpeed(W.speed===0?1:0); }
  else if (e.key==='1') setSpeed(1);
  else if (e.key==='2') setSpeed(2);
  else if (e.key==='5') setSpeed(5);
  else if (e.key==='f'||e.key==='F'){
    if (W.selected>=0){ W.follow = W.follow===W.selected?-1:W.selected; }
  }
  else if (e.key==='Escape'){ closeCard(); W.follow=-1; }
});

/* 日志面板：标题栏折叠 / 独立展开按钮 / 手机上滚动手势不误触 */
const logEl = document.getElementById('logbox');
const logExpandBtn = document.getElementById('logExpand');
function syncLogUI(){
  const min = logEl.classList.contains('min');
  logExpandBtn.textContent = logEl.classList.contains('big') ? '收起面板' : '展开';
}
document.getElementById('loghead').addEventListener('click', (e)=>{
  if (e.target === logExpandBtn) return;
  logEl.classList.toggle('min');
  if (logEl.classList.contains('min')) logEl.classList.remove('big');
  syncLogUI();
  requestAnimationFrame(measureUI);
  setTimeout(measureUI, 220);
});
logExpandBtn.addEventListener('click', (e)=>{
  e.stopPropagation();
  if (logEl.classList.contains('min')) logEl.classList.remove('min');
  logEl.classList.toggle('big');
  syncLogUI();
  requestAnimationFrame(measureUI);
  setTimeout(measureUI, 220);
});
syncLogUI();

/* ------------------------------------------------------------------ 22. 启动 */
function boot(){
  resize();
  buildBackground((Math.random()*1e9)|0);
  resetWorld(true);
  renderPanel();
  measureUI();
  requestAnimationFrame(frame);
  setTimeout(measureUI, 120);
  setTimeout(measureUI, 400);
  window.addEventListener('load', measureUI);
  if (window.ResizeObserver){
    try {
      const ro = new ResizeObserver(()=>measureUI());
      ro.observe(document.getElementById('logbox'));
      ro.observe(document.getElementById('shelf'));
      ro.observe(document.getElementById('shelf-wrap'));
    } catch(e){}
  }
}
boot();
