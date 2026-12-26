/* ------------------------------------------------------------------ 4. 视口 / 相机（无限画布） */
const Cv = { zoom:1, tx:0, ty:0, tz:1, ttx:0, tty:0, w:0, h:0, dpr:1,
             minZoom:0.25, maxZoom:40, shake:0 };
const canvas = document.getElementById('cv');
const ctx = canvas.getContext('2d', { alpha:false, desynchronized:true });
const rootEl = document.documentElement;
let viewW = 0, viewH = 0, uiTop = 0, uiBottom = 0;

/* 浏览器/设备识别：只影响 UI 布局与交互细节 */
function detectEnv(){
  const ua = navigator.userAgent || '';
  const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints||0) > 0;
  const isPhone = Math.min(window.innerWidth, window.innerHeight) < 620 || /Mobi|Android.*Mobile|iPhone|iPod/.test(ua);
  const isTablet = !isPhone && (/iPad|Tablet/.test(ua) || (touch && Math.min(window.innerWidth, window.innerHeight) >= 620));
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && touch);
  const isWeChat = /MicroMessenger/i.test(ua);
  return { ua, touch, isPhone, isTablet, isAndroid, isIOS, isWeChat };
}
const ENV = detectEnv();
const isTouch = ENV.touch;
rootEl.classList.add(isTouch ? 'touch' : 'mouse');
rootEl.classList.add(ENV.isPhone ? 'phone' : ENV.isTablet ? 'tablet' : 'desktop');
if (ENV.isIOS) rootEl.classList.add('ios');
if (ENV.isAndroid) rootEl.classList.add('android');

/* UI 占位测量：托盘高度决定日志位置，日志高度再决定画布可用区域 */
function measureUI(){
  const top = document.getElementById('topbar');
  const shelfWrap = document.getElementById('shelf-wrap');
  const shelf = document.getElementById('shelf');
  const panel = document.getElementById('panel');
  const logbox = document.getElementById('logbox');
  const vh = window.innerHeight;
  uiTop = top ? top.getBoundingClientRect().bottom + 6 : 0;
  // 托盘实际占用的高度（含上方展开的面板，只有面板可见时才算）
  let shelfH = shelf ? shelf.getBoundingClientRect().height : 64;
  const panelOpen = panel && panel.classList.contains('open');
  const panelH = panelOpen ? panel.getBoundingClientRect().height + 8 : 0;
  const shelfTop = vh - (shelf ? (shelf.getBoundingClientRect().bottom) : vh);
  const gap = ENV.isPhone ? 10 : 12;
  const shelfBottom = ENV.isPhone ? 10 : 12;
  const shelfBlockTop = vh - shelfBottom - shelfH - panelH;
  // 把托盘锚在底部，日志贴在托盘上方
  rootEl.style.setProperty('--shelf-b', shelfBottom + 'px');
  if (logbox){
    if (ENV.isPhone){
      rootEl.style.setProperty('--log-b', (shelfBottom + shelfH + panelH + 8) + 'px');
    } else {
      rootEl.style.setProperty('--log-b', '12px');
    }
  }
  uiBottom = vh - (panelOpen ? shelfBlockTop : (vh - shelfBottom - shelfH)) + 6;
  rootEl.style.setProperty('--ui-top', uiTop+'px');
  rootEl.style.setProperty('--ui-bottom', Math.max(uiBottom, 0)+'px');
}
function resize(){
  // 像素比上限 1.5：宇宙场景是暗底发光，1.5 足够锐利，同时降低填充率压力
  Cv.dpr = Math.min(window.devicePixelRatio||1, ENV.isPhone ? 1.35 : 1.5);
  // visualViewport 才是手机浏览器真正的可视区（地址栏收起/展开都会变）
  const vv = window.visualViewport;
  const host = document.getElementById('stage');
  const r = host ? host.getBoundingClientRect() : null;
  viewW = Cv.w = Math.round(r && r.width  > 0 ? r.width  : (vv ? vv.width  : window.innerWidth));
  viewH = Cv.h = Math.round(r && r.height > 0 ? r.height : (vv ? vv.height : window.innerHeight));
  canvas.width = Math.floor(Cv.w*Cv.dpr);
  canvas.height= Math.floor(Cv.h*Cv.dpr);
  canvas.style.width = Cv.w+'px'; canvas.style.height = Cv.h+'px';
  ctx.setTransform(Cv.dpr,0,0,Cv.dpr,0,0);
  measureUI();
}
window.addEventListener('resize', resize);
if (window.visualViewport){
  window.visualViewport.addEventListener('resize', resize);
}

function zoomAt(sx,sy,f){
  const nz = clamp(Cv.tz*f, Cv.minZoom, Cv.maxZoom);
  const k = nz/Cv.tz;
  Cv.ttx = sx - (sx - Cv.ttx)*k;
  Cv.tty = sy - (sy - Cv.tty)*k;
  Cv.tz = nz;
  updZoomLabel();
}
function updZoomLabel(){ const el = document.getElementById('zoomTxt'); if (el) el.textContent = Cv.zoom.toFixed(1)+'×'; }
function centerOn(cx,cy,instant){
  const s = SUB*Cv.zoom;
  const cy0 = uiTop>0 ? (Cv.h + uiTop - uiBottom)/2 : Cv.h/2;
  Cv.ttx = Cv.w/2 - (cx+0.5)*s;
  Cv.tty = cy0 - (cy+0.5)*s;
  if (W.follow !== -1){ W.follow = -1; }
  if (instant){ Cv.tx=Cv.ttx; Cv.ty=Cv.tty; }
}
function screenToCell(sx,sy){
  const wx = (sx - Cv.tx)/(SUB*Cv.zoom), wy = (sy - Cv.ty)/(SUB*Cv.zoom);
  return [Math.floor(wx), Math.floor(wy)];
}

/* ------------------------------------------------------------------ 5. 文明模型 */
const LEVEL_RADIUS = [0,3,5,7,9,99];
const TECH_NEED = [0,120,300,640,1200,999999];

class Civ {
  constructor(cx,cy,o={}){
    this.id = W.nextId++;
    this.parent = o.parent ?? -1;
    this.name = o.name ?? makeName();
    this.seedX = cx; this.seedY = cy;
    this.R = o.R ?? rint(0,255);
    this.E = o.E ?? rint(0,255);
    this.B = o.B ?? rint(0,255);
    this.tech = o.tech ?? ((this.R*0.16 + this.E*0.2 + this.B*0.06) * rnd(1.3,0.7));
    this.level = o.level ?? 1;
    this.social = o.social ?? rnd(40,0);
    this.age = 0;
    this.pop = rint(600,2600);
    this.power = this.R*1.2 + this.E*0.9 + 200;
    this.alive = true;
    this.tiles = 0;
    this.core = { x: cx, y: cy };          // 母星（全局元胞坐标）
    this.mode = 'expand';
    this.warTarget = -1;
    this.creed = this.B>185 ? '黑暗森林信徒' : this.E>185 ? '先驱者' : this.R>185 ? '丰饶主义者' : this.B<90 ? '天真文明' : '均衡观察者';
    this.relations = {};
    this.collapseCd = 0;
    this.flash = 0;
    this.colors = civColor(this.R,this.E,this.B);
    this.polity = '';
    this.founded = W.time;
    this._lx = cx; this._ly = cy;          // 上一次母星坐标（用于计算迁移漂移）
    this.updatePolity();
  }
  get Vs(){ return (this.R/255)*0.7 + (this.E/255)*0.3; }
  get Vp(){ return Math.sin((this.E*this.B)/1000); }
  get War(){ return (this.R + this.B - 110)/2; }
  get aggressive(){ return this.War > 0; }
  get radius(){ return this.level>=5 ? 22 : LEVEL_RADIUS[this.level]; }
  get need(){ return TECH_NEED[this.level]; }
  updatePolity(){
    if (this._polityLv === this.level && this._polityVp === (this.Vp>0) && Math.abs((this._polityS||0)-this.social) < 6 && this.polity) return;
    this._polityLv = this.level; this._polityVp = this.Vp>0; this._polityS = this.social;
    const L=this.level, s=this.social;
    if (L>=5) this.polity='归零神级文明';
    else if (L>=4) this.polity='意识网络';
    else if (L===3) this.polity = this.Vp>0 ? '合众国文明' : '帝国文明';
    else if (L===2) this.polity = s>=55 ? '共和国文明' : '王国文明';
    else this.polity = s>=55 ? '奴隶制文明' : '部落文明';
  }
  label(){
    if (this.level>=5) return this.name+' 归零神级文明';
    if (this.level>=4) return this.name+' 意识网络';
    return this.name+' '+this.polity;
  }
  refresh(){ this.colors = civColor(this.R,this.E,this.B); }
}

/* ------------------------------------------------------------------ 6. 领土操作 */
function setCell(gx, gy, civ){
  if (ownerAt(gx,gy) !== -1) return false;
  setOwner(gx, gy, civ);
  return true;
}
/* 沿边界扩张 n 个元胞（无限网格版本）：
 * 1) 在母星附近环形采样，按 chunk 局部判定邻接；
 * 2) 已有领土附近扫描空位补充 —— 保证形态紧实、不出现大片空洞。 */
function expandCiv(civ, n, radius){
  const rad0 = radius ?? civ.radius;
  const ox = Math.round(civ.core.x), oy = Math.round(civ.core.y);
  const lim = rad0*SUB*2.1 + 12, lim2 = lim*lim;
  const DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]];
  let placed = 0, tries = 0;
  const maxTries = n*20 + 24;
  const baseX = (ownerAt(ox,oy) === civ.id) ? ox : civ.seedX;
  const baseY = (ownerAt(ox,oy) === civ.id) ? oy : civ.seedY;
  while (placed < n && tries < maxTries){
    tries++;
    const ringK = Math.min(1, tries/maxTries);
    const ring = (0.6 + rad0*SUB*1.9*ringK) * (0.35 + 0.65*Math.random());
    const ang = rnd(TAU);
    let gx = Math.round(baseX + Math.cos(ang)*ring);
    let gy = Math.round(baseY + Math.sin(ang)*ring);
    let id = ownerAt(gx,gy);
    if (id !== -1){
      // 撞到已占格：向四周找一格空格
      let found = false;
      for (let k=0;k<8;k++){
        const d = DIRS[(Math.random()*8)|0];
        const nx = gx + d[0], ny = gy + d[1];
        if (ownerAt(nx,ny) === -1 && hasAdjacentGlobal(nx,ny,civ.id)){ gx=nx; gy=ny; found=true; break; }
      }
      if (!found) continue;
    }
    if (!hasAdjacentGlobal(gx,gy,civ.id)) continue;
    const dx = gx - ox, dy = gy - oy;
    if (dx*dx+dy*dy > lim2) continue;
    setOwner(gx, gy, civ);
    placed++;
  }
  // 补充：从已有领土边缘向外长，避免"只长角"的稀疏形态
  if (placed < n){
    const spot = pickCivCell(civ, 6);
    if (spot){
      for (let k=0;k<(n-placed)*6 && placed<n;k++){
        const d = DIRS[(Math.random()*8)|0];
        const nx = spot.gx + d[0]*(1+rint(0,3)), ny = spot.gy + d[1]*(1+rint(0,3));
        if (ownerAt(nx,ny) !== -1) continue;
        const dx = nx - ox, dy = ny - oy;
        if (dx*dx+dy*dy > lim2) continue;
        if (!hasAdjacentGlobal(nx,ny,civ.id)) continue;
        setOwner(nx, ny, civ); placed++;
      }
    }
  }
  civ.tiles = civCellCount(civ);
  return placed;
}
/* 从一个点向外长出一个殖民簇（用于外部殖民地 / 播种 / 迁移） */
function growCluster(civ, gx, gy, r, fill){
  let placed = 0;
  const r2 = r*r;
  for (let dy=-r; dy<=r; dy++) for (let dx=-r; dx<=r; dx++){
    if (dx*dx+dy*dy > r2) continue;
    if (Math.random() > fill) continue;
    if (ownerAt(gx+dx, gy+dy) !== -1) continue;
    setOwner(gx+dx, gy+dy, civ); placed++;
  }
  civ.tiles = civCellCount(civ);
  return placed;
}
function countTiles(civ){ civ.tiles = civCellCount(civ); return civ.tiles; }
function clearCiv(civ){
  clearCivTiles(civ.id);
  civ.tiles = 0;
  civ.alive = false;
}
