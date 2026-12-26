/* ------------------------------------------------------------------ 7. 纪事日志 */
const logBody = document.getElementById('logbody');
const hl = s => '<'+'b style="color:#fff">'+s+'<'+'/b>';
function logEvent(kind, text){
  const el = document.createElement('div');
  el.className = 'le '+kind;
  const ts = document.createElement('span');
  ts.className = 't';
  const t = Math.floor(W.time);
  ts.textContent = '['+(t>0?'第'+fmt(t)+'年':'开端')+']';
  const tx = document.createElement('span');
  tx.innerHTML = text;
  el.appendChild(ts); el.appendChild(tx);
  logBody.appendChild(el);
  while (logBody.childElementCount > 100) logBody.removeChild(logBody.firstChild);
  logBody.scrollTop = logBody.scrollHeight;
}
function toast(msg){
  const box = document.getElementById('toast');
  const d = document.createElement('div');
  d.className='tt'; d.textContent = msg;
  box.appendChild(d);
  setTimeout(()=>{ d.style.transition='opacity .4s'; d.style.opacity='0'; setTimeout(()=>d.remove(),420); }, 1500);
  while (box.childElementCount > 4) box.removeChild(box.firstChild);
}
const cname = c => '<'+'b style="color:'+css(c.colors)+'">'+c.name+'<'+'/b>';

/* ------------------------------------------------------------------ 8. 模拟：科研 / 晋升 */
function simScience(civ, dt){
  const gain = civ.Vs * BASE_TECH * dt * (1.5 + Math.sqrt(civ.tiles)/9) * (1 - Math.min(civ.social,70)/170);
  civ.tech += gain;
  const vp = civ.Vp;
  civ.social = clamp(civ.social + vp*dt*2.6*(civ.level>=4?1.8:1), 0, 100);
  if (civ.level >= 1 && civ.level < 5 && civ.tech >= civ.need){
    civ.tech = civ.need;
    promote(civ);
  }
}
function promote(civ){
  civ.level++;
  civ.tech = TECH_NEED[civ.level-1] * 0.02;
  civ.updatePolity();
  civ.R = clamp(civ.R + rint(-8,16),0,255);
  civ.E = clamp(civ.E + rint(2,20),0,255);
  civ.B = clamp(civ.B + rint(-10,14),0,255);
  civ.refresh();
  civ.power *= 1.45;
  const lv = civ.level;
  logEvent('up', cname(civ)+' 科技飞跃，晋升为 '+hl(ROMAN[lv]+' 级文明')+'（'+LVL_NAME[lv]+'）！');
  if (lv>=2) expandCiv(civ, 18+lv*8);
  if (lv>=4){
    civ.B = clamp(Math.round(civ.B*0.55), 0, 255);
    civ.refresh();
    logEvent('cosmic', cname(civ)+' 发生 '+hl('意识联结')+'：所有殖民地协同性拉满，叛乱率归零。');
  }
  if (lv>=5){
    civ.social = 100;
    logEvent('cosmic', cname(civ)+' 突破网格限制，母星舰群可于全图任意跳跃。');
  }
  W.fx.push({ type:'ring', x:civ.core.x, y:civ.core.y, r:6, max:lv*22, color:civ.colors, life:1, t:0 });
  civ.flash = 1;
  if (civ.level > 5) civ.level = 5;
}

/* ------------------------------------------------------------------ 9. 模拟：战争 */
function civDist(a,b){
  const dx = a.core.x - b.core.x, dy = a.core.y - b.core.y;
  return Math.sqrt(dx*dx + dy*dy);
}
function declareWar(a,b){
  const key = a.id+'>'+b.id;
  if (W.wars[key]) return;
  W.wars[key] = { attacker:a.id, defender:b.id, t:0 };
  a.mode='war'; b.mode='war';
  a.warTarget = b.id; b.warTarget = a.id;
  logEvent('war', cname(a)+' 与 '+cname(b)+' 发生了'+hl('全面战争')+'！' +
    (a.B>200||b.B>200 ? '猜疑链已然闭合，黑暗森林打击启动。' : '接壤之处，战火燃起。'));
  W.fx.push({ type:'beam', x:a.core.x, y:a.core.y, x2:b.core.x, y2:b.core.y, color:a.colors, life:1, t:0 });
}
function endWar(a,b){
  delete W.wars[a.id+'>'+b.id];
  delete W.wars[b.id+'>'+a.id];
  if (a.alive){ a.mode='expand'; a.warTarget = -1; }
  if (b.alive){ b.mode='expand'; b.warTarget = -1; }
}
function warTick(dt){
  for (const key in W.wars){
    const w = W.wars[key];
    const a = civById(w.attacker), b = civById(w.defender);
    if (!a || !b || !a.alive || !b.alive){ delete W.wars[key]; continue; }
    w.t += dt;
    a.warTarget = b.id; b.warTarget = a.id;
    const pa = (a.power*(1+a.War/160))*(0.45+0.0075*a.tiles)*(0.85+Math.random()*0.3);
    const pb = (b.power*(1+b.War/160))*(0.45+0.0075*b.tiles)*(0.85+Math.random()*0.3);
    if (pa > pb*1.06){
      const adv = Math.min(1, (pa/pb - 1) * 0.9);
      if (Math.random() < 0.55 + adv*0.6) absorbFrontier(b, a);
      b.pop = Math.max(40, b.pop*(1-dt*0.045));
      a.pop *= (1+dt*0.012);
    } else if (pb > pa*1.06){
      const adv = Math.min(1, (pb/pa - 1) * 0.9);
      if (Math.random() < 0.55 + adv*0.6) absorbFrontier(a, b);
      a.pop = Math.max(40, a.pop*(1-dt*0.045));
      b.pop *= (1+dt*0.012);
    }
    if (b.tiles <= 0 && b.alive && a.tiles > b.tiles*1.5 + 4){
      killCiv(b);
      logEvent('war', cname(a)+' 击败并吞并了 '+cname(b)+'！');
      a.power *= 1.2; a.tech += a.need*0.18;
      a.R = clamp(a.R + 8, 0, 255); a.refresh();
      endWar(a,b);
    } else if (a.tiles <= 0 && a.alive && b.tiles > a.tiles*1.5 + 4){
      killCiv(a);
      logEvent('war', cname(b)+' 击败并吞并了 '+cname(a)+'！');
      b.power *= 1.2; b.tech += b.need*0.18;
      b.R = clamp(b.R + 8, 0, 255); b.refresh();
      endWar(a,b);
    } else if (w.t > 110 && Math.random() < dt*0.08){
      logEvent('peace', cname(a)+' 与 '+cname(b)+' 在漫长消耗后缔结停火协议。');
      a.B = clamp(a.B-6,0,255); b.B = clamp(b.B-6,0,255);
      a.refresh(); b.refresh();
      endWar(a,b);
    }
  }
}
/* 吞并对方边境：在双方母星连线中段附近找守方/攻方元胞，翻转守方一格 */
function absorbFrontier(defender, attacker){
  if (Math.random() > 0.85) return;
  const ax = attacker.core.x, ay = attacker.core.y;
  const bx = defender.core.x, by = defender.core.y;
  const sx = ax + (bx-ax)*0.42, sy = ay + (by-ay)*0.42;
  const R = 34;
  let best = -1, bestX=0, bestY=0, bestDef = false;
  for (let k=0;k<60;k++){
    const x = Math.round(sx + rnd(R,-R)), y = Math.round(sy + rnd(R,-R));
    const o = ownerAt(x,y);
    if (o !== defender.id && o !== attacker.id) continue;
    const dx = x - bx, dy = y - by;
    const d = dx*dx + dy*dy;
    if (best < 0 || (o===defender.id && !bestDef) || d < best){ best = d; bestX = x; bestY = y; bestDef = (o===defender.id); }
  }
  if (best < 0){
    const spot = pickCivCell(defender, 6);
    if (!spot) return;
    bestX = spot.gx; bestY = spot.gy; bestDef = true;
  }
  if (bestDef){
    setOwner(bestX, bestY, attacker);
    defender.tiles = civCellCount(defender);
    attacker.tiles = civCellCount(attacker);
    return;
  }
  const DIRS = [[1,0],[-1,0],[0,1],[0,-1]];
  for (let k=0;k<4;k++){
    const nx = bestX + DIRS[k][0], ny = bestY + DIRS[k][1];
    const o = ownerAt(nx,ny);
    if (o === -1){ setOwner(nx,ny,attacker); attacker.tiles = civCellCount(attacker); return; }
    if (o === defender.id){ setOwner(nx,ny,attacker); defender.tiles = civCellCount(defender); attacker.tiles = civCellCount(attacker); return; }
  }
}

/* ------------------------------------------------------------------ 10. 社会震荡 / 分裂 */
function socialTick(civ, dt){
  civ.collapseCd = Math.max(0, civ.collapseCd - dt);
  if (civ.level >= 4) return;
  let risk = 0;
  const vp = civ.Vp;
  if (vp < 0) risk += (-vp)*0.9;
  if (civ.social > 40 && civ.social < 82) risk += 0.35;
  if (civ.tiles > 160) risk += 0.3;
  if (civ.War > 60) risk += 0.2;
  if (civ.collapseCd > 0) return;
  if (W.civs.length >= W.cap) return;
  if (Math.random() < risk * dt * 0.02 && civ.tiles > 70){
    splitCiv(civ);
    civ.collapseCd = rnd(18,6);
  }
}
function splitCiv(civ){
  const cells = [];
  const tc = W.civTiles.get(civ.id);
  if (!tc) return;
  for (const [key, s] of tc){
    const ch = W.chunks.get(key);
    if (!ch) continue;
    for (const idx of s) cells.push([ch.cx*CHUNK + (idx%CHUNK), ch.cy*CHUNK + ((idx/CHUNK)|0)]);
  }
  if (cells.length < 16) return;
  let bestP = cells[0], bestD = -1;
  const step = Math.max(1, Math.floor(cells.length/400));
  for (let i=0;i<cells.length;i+=step){
    const [x,y] = cells[i];
    const d = (x-civ.core.x*SUB)**2 + (y-civ.core.y*SUB)**2;
    if (d > bestD){ bestD = d; bestP = cells[i]; }
  }
  const [sx,sy] = bestP;
  const nc = new Civ(sx, sy, {
    parent: civ.id,
    R: clamp(civ.R + rint(-40,40),0,255),
    E: clamp(civ.E + rint(-30,50),0,255),
    B: clamp(civ.B + rint(-30,60),0,255),
    tech: civ.tech*0.7, level: Math.max(1, civ.level - (Math.random()<0.5?1:0)),
    social: rnd(50,10),
  });
  nc.core = { x: sx, y: sy }; nc.seedX = sx; nc.seedY = sy;
  W.civs.push(nc);
  const radCells = Math.sqrt(cells.length/Math.PI)*1.35;
  const rad2 = radCells*radCells;
  for (const [x,y] of cells){
    const dx = x-sx, dy = y-sy;
    if (dx*dx+dy*dy > rad2) continue;
    if (ownerAt(x,y) !== civ.id) continue;
    setOwner(x, y, nc);
  }
  nc.tiles = civCellCount(nc); civ.tiles = civCellCount(civ);
  nc.tech = Math.max(nc.tech, civ.tech*0.6);
  civ.B = clamp(civ.B + 10, 0, 255); civ.social = Math.max(6, civ.social-18); civ.refresh();
  nc.refresh();
  civ.relations[nc.id] = -70; nc.relations[civ.id] = -70;
  logEvent('split', cname(civ)+' 因政治震荡（Vp='+civ.Vp.toFixed(2)+'）发生分裂，'+cname(nc)+' 宣布独立！');
  W.fx.push({ type:'ring', x:sx, y:sy, r:2, max:26, color:nc.colors, life:1, t:0 });
  const win = civ.power > nc.power*1.5 && Math.random() < 0.45 + civ.Vs*0.3;
  W.fx.push({ type:'pending', atYear: W.time + rnd(9,3), win, parent:civ.id, child:nc.id });
}
function pendingTick(){
  for (let i=W.fx.length-1;i>=0;i--){
    const e = W.fx[i];
    if (e.type !== 'pending') continue;
    if (W.time >= e.atYear){
      W.fx.splice(i,1);
      const p = civById(e.parent), c = civById(e.child);
      if (!p || !c || !p.alive || !c.alive) continue;
      if (e.win){
        clearCivTiles(c.id); c.tiles = 0;
        killCiv(c);
        logEvent('split', cname(p)+' 平定了叛乱，'+cname(c)+' 的独立宣告被粉碎。');
        p.social = clamp(p.social+16,0,100); p.refresh();
      } else {
        logEvent('split', cname(p)+' 承认了 '+cname(c)+' 的独立地位。');
        p.social = clamp(p.social+6,0,100); p.refresh();
      }
    }
  }
}
function killCiv(civ, reason){
  if (!civ.alive) return;
  clearCiv(civ);
  W.dead++;
  if (W.selected === civ.id){ W.selected = -1; closeCard(); }
  if (W.follow === civ.id) W.follow = -1;
  for (const k in W.wars){ if (W.wars[k].attacker===civ.id || W.wars[k].defender===civ.id) delete W.wars[k]; }
  if (!reason) logEvent('die', cname(civ)+' 的文明之火熄灭了。');
  W.fx.push({ type:'ring', x:civ.core.x, y:civ.core.y, r:2, max:34, color:civ.colors, life:1, t:0 });
  for (const o of W.civs) if (o.relations[civ.id] !== undefined) delete o.relations[civ.id];
}

/* ------------------------------------------------------------------ 11. 扩张与探索 */
function exploreTick(civ, dt){
  if (!civ.alive) return;
  const growth = (1.1 + civ.E/255*2.6) * (civ.level>=5?1.6:1);
  const want = growth * dt * 3.0;
  civ._acc = (civ._acc||0) + want;
  let n = Math.floor(civ._acc);
  civ._acc -= n;
  if (n <= 0) return;
  if (civ.level >= 2 && Math.random() < dt*0.18){
    outerColony(civ);
    return;
  }
  expandCiv(civ, Math.min(n, 6));
}
function outerColony(civ){
  const r = Math.min(civ.radius, 22)*SUB;
  for (let t=0;t<12;t++){
    const ang = rnd(TAU);
    const dist = (0.72 + Math.random()*0.28)*r;
    const x = Math.round(civ.core.x + Math.cos(ang)*dist);
    const y = Math.round(civ.core.y + Math.sin(ang)*dist);
    if (ownerAt(x,y) !== -1) continue;
    const ok = growCluster(civ, x, y, 1, 0.9) > 0;
    if (ok){ W.fx.push({ type:'ring', x, y, r:1, max:10, color:civ.colors, life:1, t:0 }); return; }
  }
}

/* ------------------------------------------------------------------ 12. 模拟主步 */
const STEPS_PER_SEC = 4;
function logicStep(dt){
  W.stepCnt++;
  const live = liveCivs();
  for (const c of live){
    c.age += dt;
    if (c.level>=5){
      c.core.x += Math.sin(W.time*0.0011 + c.id)*0.02;
      c.core.y += Math.cos(W.time*0.0013 + c.id*1.7)*0.02;
    }
    if (Math.abs(c.core.x - c._lx) + Math.abs(c.core.y - c._ly) > 0.5){
      c._lx = c.core.x; c._ly = c.core.y;
      interestAdd(c.core.x, c.core.y, c.radius);
    }
  }
  const phase = W.stepCnt % 3;
  for (const c of live){
    if (phase === 0) simScience(c, dt*3);
    else if (phase === 1) socialTick(c, dt*3);
    else exploreTick(c, dt*3);
  }
  if (W.stepCnt % 3 === 0 || !W._contactPairs){
    const pairs = [];
    const n = live.length;
    for (let i=0;i<n;i++){
      const a = live[i];
      for (let j=i+1;j<n;j++){
        const b = live[j];
        const d = civDist(a,b);
        if (d > a.radius + b.radius + 4) continue;
        if (territoriesTouch(a,b)) pairs.push([a.id, b.id]);
      }
    }
    W._contactPairs = pairs;
  }
  for (const [ia, ib] of W._contactPairs){
    const a = civById(ia), b = civById(ib);
    if (!a || !b || !a.alive || !b.alive) continue;
    if (a.mode==='war' && a.warTarget>=0) continue;
    if (b.mode==='war' && b.warTarget>=0) continue;
    const warScore = (a.War + b.War)/2 + (a.B>150||b.B>150 ? 30 : 0);
    if (warScore > 2 && Math.random() < 0.4){
      declareWar(a,b);
    } else {
      a.relations[b.id] = (a.relations[b.id]||0)+2;
      b.relations[a.id] = (b.relations[a.id]||0)+2;
    }
  }
  warTick(dt);
  pendingTick();
  for (const c of live){
    c.pop *= (1 + (0.002 + c.Vs*0.006 - (c.mode==='war'?0.01:0))*dt);
    c.power = (c.power*0.985 + (c.R*1.2+c.E*0.9)*0.015 + 6*dt);
    c.social = clamp(c.social, 0, 100);
  }
  if (W.stepCnt % 8 === 0){
    for (const c of live){ for (const k in c.relations){ c.relations[k] *= 0.97; if (Math.abs(c.relations[k]) < 2){ delete c.relations[k]; } } }
  }
  if (W.stepCnt % 10 === 0){
    for (const c of live){ const p = c.polity; c.updatePolity(); if (p !== c.polity) c._polityDirty = true; }
  }
  if (W.stepCnt % 40 === 0){
    for (const c of live) c.tiles = civCellCount(c);
  }
  if (W.stepCnt % 400 === 0){
    for (const c of live){
      if (c.level < 5) continue;
      const spot = pickCivCell(c, 10);
      if (!spot) continue;
      W.fx.push({ type:'beam', x:c.core.x, y:c.core.y, x2:spot.gx, y2:spot.gy, color:{r:255,g:235,b:180}, life:1, t:0 });
      W.fx.push({ type:'ring', x:spot.gx, y:spot.gy, r:1, max:26, color:{r:255,g:230,b:160}, life:1, t:0 });
      c.core.x = spot.gx; c.core.y = spot.gy; c.seedX = spot.gx; c.seedY = spot.gy;
    }
  }
  if (W.stepCnt % 800 === 0){
    for (const c of live){
      if (ownerAt(Math.round(c.core.x), Math.round(c.core.y)) === c.id) continue;
      const spot = pickCivCell(c, 10);
      if (spot){ c.core.x = spot.gx; c.core.y = spot.gy; c.seedX = spot.gx; c.seedY = spot.gy; }
    }
  }
  if (W.stepCnt % 20 === 0){
    for (let i=W.civs.length-1;i>=0;i--) if (!W.civs[i].alive) W.civs.splice(i,1);
  }
  if (W.stepCnt % 12 === 0) updateUniverse();
  W.time += dt*1000;
}
/* 领土接壤判定：抽样少量元胞检查 3 格内是否有对方 */
function territoriesTouch(a,b){
  const test = (src, dst) => {
    const tc = W.civTiles.get(src.id);
    if (!tc || !tc.size) return false;
    const keys = [...tc.keys()];
    const tries = Math.min(26, keys.length*2);
    for (let t=0;t<tries;t++){
      const key = keys[(Math.random()*keys.length)|0];
      const s = tc.get(key);
      if (!s || !s.size) continue;
      let idx = -1, i = 0, target = (Math.random()*s.size)|0;
      for (const v of s){ if (i++===target){ idx = v; break; } }
      const ch = W.chunks.get(key);
      if (!ch || idx<0) continue;
      const gx = ch.cx*CHUNK + (idx%CHUNK), gy = ch.cy*CHUNK + ((idx/CHUNK)|0);
      for (let dy=-3; dy<=3; dy++) for (let dx=-3; dx<=3; dx++){
        if (ownerAt(gx+dx, gy+dy) === dst.id) return true;
      }
    }
    return false;
  };
  return test(a,b) || test(b,a);
}
