/*GHX-EXT-V2*/
// ============================================================
// ghx — 設計書「全部取り入れ」統合レイヤー（旧版 1.15 本体への追加）
//   extras の最後に追記され、最後に実行される。既存コードは変更せず、
//   フック（worldTick・checkTitles等のラップ）とデータで後から乗せる。
//
// 追加するもの:
//   ・エリア10倍化：本体コード側の WS（ワールド縮尺）を面積比10倍（√10）に
//     変更し、この層がセーブ位置の移行・海・カメラ・距離換算の整合を担当する
//   ・町丁の出現：207,454町丁を親都市中心の決定論配置で出現させ、
//     既存の野生バトル（wild）と同じ扱いで戦わせる
//   ・専用エリア21カ所（バナー表示・町丁密度アップ・タクシー解禁）
//   ・夜行バス・タクシー・運賃体系（設計書§6）・ファストトラベル・ルート検索
//   ・称号拡張（データ駆動・カテゴリ表示・進捗バー・実用効果・県完成証・獲得演出）
//   ・昼夜・天候・桜前線・紅葉前線（演出のみ。称号の進行には影響させない）
//   ・施設拡張（47県スタンプラリー）と制覇フラグ（県対抗の支配表示）
//   ・オンライン対戦は既存の ghPrefOnline（Supabase）をそのまま使用する
//
// 運賃（設計書§6）:
//   タクシー  ceil((5+距離/40)×(1−タクシー割引))      エリア内の短距離専用
//   夜行バス  ceil((20+距離/100)×(1−バス割引))        21時〜5時は30%オフ・就寝して朝到着
//   新幹線    ceil((80+距離/30)×(1−バス割引))         5時〜22時限定・深夜は夜行バス
//   在来線・飛行機・フェリーは旧版どおり無料。訪問済みの地点はファストトラベルで無料移動。
// ============================================================
(()=>{ 'use strict';
try{
// ---------- 0. 状態と共通ヘルパ ----------
const KEY='gh_ext_v1';
const DEF=()=>({v:1,st:{},stamps:{},visited:{},zones:{},found:{},fp:{},lakes:{},flags:{},vc:{},lastPref:null,lastLake:null,fragsLast:0});
let D=DEF();
try{const raw=JSON.parse(localStorage.getItem(KEY)||'null');if(raw&&typeof raw==='object'&&raw.v===1)D=Object.assign(DEF(),raw);}catch(e){}
let saveT=0;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}};
const saveSoon=()=>{if(saveT)return;saveT=setTimeout(()=>{saveT=0;save()},800)};
const st=k=>D.st[k]|0;
const add=(k,n=1)=>{D.st[k]=(D.st[k]|0)+n;saveSoon()};
const hour=()=>new Date().getHours();
const low=()=>{const j=window.JC_CFG||{};return !!(j.lite||j.low)};
const RT=Math.sqrt(100);           // マップ面積100倍化（旧版3.5比）の線形係数
const pop=n=>bits(n);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const natPos=()=>({x:WP.x,z:WP.z});

// 陸上のスポーン地点を探す（救助用）
function safeSpawn(){
  const tx=(139.0965-139)*.78*30*WS,tz=-(35.8097-36)*30*WS;
  try{if(whereP(tx,tz)>=0)return[tx,tz];}catch(e){}
  for(let i=0;i<47;i++){
    try{if(PC[i]&&whereP(PC[i][0],PC[i][1]+4)>=0)return[PC[i][0],PC[i][1]+4];}catch(e){}
  }
  return[tx,tz];
}
// 旧セーブ（旧スケールのワールド座標）の移設と、海上位置の救助
// ・code-5 の初期化は「セーブ位置 → 新規なら東京のスポーン点 → 県庁」の順で
//   WP を新スケールに配置済みなので、WP を無条件では弄らない
// ・ワールドセーブ（S.ghPosition に .city なし）がある場合のみ √10 倍して移設する
// ・読み込み後の位置が海（whereP<0）なら、毎回スポーン地点へ救助する
try{
  const p=S.ghPosition;
  const citySave=!!(p&&p.city);
  const worldSave=!!(p&&!p.city&&Number.isFinite(p.x)&&Number.isFinite(p.z));
  if(!D.flags.m10){
    if(worldSave){
      p.x*=Math.sqrt(10);p.z*=Math.sqrt(10);
      WP.x=p.x;WP.z=p.z;
      if(pl){pl.position.x=WP.x;pl.position.z=WP.z;}
    }
    D.flags.m10=1;save();
  }
  // 面積10倍 → 面積100倍 への追加移設（既存セーブの座標を √10 倍する）
  if(!D.flags.m100){
    if(worldSave){
      const k=Math.sqrt(10);
      p.x*=k;p.z*=k;
      WP.x=p.x;WP.z=p.z;
      if(pl){pl.position.x=WP.x;pl.position.z=WP.z;}
    }
    D.flags.m100=1;save();
  }
  if(!citySave&&!(window.ghShinkansen&&window.ghShinkansen.trip)){
    let onLand=true;
    try{onLand=whereP(WP.x,WP.z)>=0;}catch(e){}
    if(!onLand){
      const sp=safeSpawn();
      WP.x=sp[0];WP.z=sp[1];curP=-9;GRACE=3;
      if(pl){pl.position.x=WP.x;pl.position.z=WP.z;}
      if(S.ghPosition&&!S.ghPosition.city){S.ghPosition.x=WP.x;S.ghPosition.z=WP.z;}
      console.info('ghx: 位置が海だったため陸上のスポーン地点へ救助しました');
    }
  }
}catch(e){console.warn('ghx: 位置変換・救助に失敗',e)}

// 海とカメラを新スケールに合わせる（ sea・cam は code-5 のトップレベル定数）
try{
  sea.scale.set(RT,RT,1);
  cam.far=3600;cam.updateProjectionMatrix();
}catch(e){console.warn('ghx: 海・カメラの調整に失敗',e)}

// ---------- 1. ワールド座標 ----------
const wpos=(lo,la)=>[(lo-139)*.78*30*WS,-(la-36)*30*WS];
const centPos=name=>{const p=CENT[name];return p?[p[0]/10*WS,-p[1]/10*WS]:null};
const KU=110.57/(30*WS);           // ワールド1単位にあたる km
const u2km=u=>Math.abs(u)*KU;
const kmBetween=(aLo,aLa,bLo,bLa)=>Math.hypot((aLo-bLo)*111.32*Math.cos((aLa+bLa)/2*Math.PI/180),(aLa-bLa)*110.57);

// ---------- 2. 専用エリア（都市19カ所＋既存の東京23区・大阪市） ----------
const ZONES=[['札幌市',70],['仙台市',60],['さいたま市',55],['千葉市',55],['横浜市',70],['川崎市',45],['相模原市',55],['新潟市',50],['静岡市',55],['浜松市',55],['名古屋市',70],['京都市',55],['堺市',40],['神戸市',55],['岡山市',50],['広島市',60],['北九州市',50],['福岡市',65],['熊本市',55]];
const zonePos=new Map();
for(const [c,r] of ZONES){
  const p=centPos(c);
  if(p)zonePos.set(c,[p[0],p[1],r*RT]);
  else console.warn('ghx: 専用エリアの都市座標が見つかりません:',c);
}
const zoneBanner=document.createElement('div');
zoneBanner.id='ghx-zone';
zoneBanner.style.cssText='position:fixed;top:120px;left:50%;transform:translateX(-50%);z-index:9;background:rgba(32,52,74,.87);color:#ffe9b0;font-weight:800;padding:8px 18px;border-radius:12px;font-size:14px;pointer-events:none;opacity:0;transition:opacity .4s;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis';
document.body.append(zoneBanner);
let zoneTimer=0,curZone=null;
function showZoneBanner(txt){
  zoneBanner.textContent=txt;zoneBanner.style.opacity='1';
  clearTimeout(zoneTimer);
  zoneTimer=setTimeout(()=>{zoneBanner.style.opacity='0'},2600);
}
function currentZone(){
  const p=natPos();
  if(window.ghTokyo23&&window.ghTokyo23.active)return {name:'東京23区',ward:true,x:p.x,z:p.z,r:0};
  if(window.ghOsakaCity&&window.ghOsakaCity.active)return {name:'大阪市',ward:true,x:p.x,z:p.z,r:0};
  for(const [c,v] of zonePos){
    if(Math.hypot(v[0]-p.x,v[1]-p.z)<v[2])return {name:c,ward:false,x:v[0],z:v[1],r:v[2]};
  }
  return null;
}

// ---------- 3. 町丁の出現 ----------
const CITY_W=[];
for(const c of CITY){
  const q=centPos(c.n);
  if(q)CITY_W.push({n:c.n,p:c.p,x:q[0],z:q[1]});
}
const townPosCache=new Map();
function cityTowns(cn){
  if(townPosCache.has(cn))return townPosCache.get(cn);
  let L=null;
  try{
    const c=CITY_W.find(q=>q.n===cn);
    if(c){
      const towns=TOWN_BY_CITY.get(c.p+'・'+cn)||[];
      L=towns.map(t=>{
        const h=hash(t.n);
        const a=((h%3600)+3600)%3600/3600*Math.PI*2;
        const r=(4+((((h>>>7)%25)+25)%25))*RT;   // 親都市の重心から scatter
        let rar='N';
        try{const m0=mon(t.n);if(m0&&m0.rar)rar=m0.rar;}catch(e){}
        if(rar!=='N'&&rar!=='R'&&rar!=='SR'&&rar!=='SSR')rar='N';
        return {n:t.n,label:String(t.n).split('（')[0],p:c.p,x:c.x+Math.cos(a)*r,z:c.z+Math.sin(a)*r,rar};
      });
    }
  }catch(e){L=null}
  townPosCache.set(cn,L);
  return L;
}
const TOWN_GEO={
  cone:new THREE.ConeGeometry(.5,1,5),
  mat:{N:new THREE.MeshStandardMaterial({color:0xb9c0c4,roughness:.85}),
       R:new THREE.MeshStandardMaterial({color:0x4aa3ff,roughness:.7}),
       SR:new THREE.MeshStandardMaterial({color:0xb46cff,roughness:.6}),
       SSR:new THREE.MeshStandardMaterial({color:0xffb400,roughness:.5,emissive:0x332200})}
};
const townPool=[];
const townActive=new Map();   // 町丁名 -> {g,t}
const townHint=document.createElement('div');
townHint.id='ghx-town';
townHint.style.cssText='position:fixed;bottom:140px;left:50%;transform:translateX(-50%);z-index:8;background:rgba(20,30,44,.8);color:#eaf2ff;font-weight:700;padding:5px 14px;border-radius:10px;font-size:13px;pointer-events:none;opacity:0;transition:opacity .3s;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis';
document.body.append(townHint);
let townTick=0;
function townManage(){
  const p=natPos(),px=p.x,pz=p.z;
  const z=currentZone();
  const cap=low()?15:(z?90:40);
  const near=[];
  for(const c of CITY_W){
    const d=Math.hypot(c.x-px,c.z-pz);
    if(d<320*RT)near.push([d,c]);
  }
  near.sort((a,b)=>a[0]-b[0]);
  const want=[];
  for(const pair of near){
    const L=cityTowns(pair[1].n);
    if(!L)continue;
    for(const t of L){
      const dd=Math.hypot(t.x-px,t.z-pz);
      if(dd<260*RT)want.push([dd,t]);
    }
    if(want.length>=cap*2)break;
  }
  want.sort((a,b)=>a[0]-b[0]);
  const keep=new Set();
  const lim=Math.min(cap,want.length);
  for(let i=0;i<lim;i++)keep.add(want[i][1].n);
  for(const [k,ent] of townActive){
    if(!keep.has(k)){WG.remove(ent.g);townActive.delete(k);if(townPool.length<140)townPool.push(ent.g);}
  }
  for(const pair of want){
    const t=pair[1];
    if(townActive.has(t.n))continue;
    if(townActive.size>=cap)break;
    let g=townPool.pop();
    if(!g)g=new THREE.Mesh(TOWN_GEO.cone,TOWN_GEO.mat.N);
    g.material=TOWN_GEO.mat[t.rar]||TOWN_GEO.mat.N;
    g.position.set(t.x,.9,t.z);
    WG.add(g);
    townActive.set(t.n,{g,t});
  }
  // 最寄りの町丁をヒント表示（14単位以内）
  let hint=null,hd=14;
  for(const ent of townActive.values()){
    const d=Math.hypot(ent.g.position.x-px,ent.g.position.z-pz);
    if(d<hd){hd=d;hint=ent.t;}
  }
  if(hint){
    townHint.textContent='🏘 '+hint.label+'（'+hint.rar+'・近づくと遭遇）';
    townHint.style.opacity='1';
  }else{
    townHint.style.opacity='0';
  }
}
let lastTownEnc=0;
function townBattle(ent){
  const t=ent.t;
  const n=performance.now();
  const z=currentZone();
  const cd=z?5000:9000;                     // 専用エリア内は5秒、他は9秒
  if(n-lastTownEnc<cd)return;
  if(!S.team.some(x=>S.own[x]))return;
  lastTownEnc=n;
  ENC=1;
  if(!D.found[t.n])D.found[t.n]=1;
  D.fp[t.p]=(D.fp[t.p]|0)+1;
  add('townSeen');saveSoon();
  const pi=Math.max(0,PREF.indexOf(t.p));
  const mk={i:pi,n:t.n,leader:false,g:ent.g,town:true};
  try{
    wild(mk).then(ok=>{
      ENC=0;
      const dx=WP.x-ent.g.position.x,dz=WP.z-ent.g.position.z,q=Math.hypot(dx,dz)||1;
      WP.x+=dx/q*5;WP.z+=dz/q*5;
      if(ok===true){
        add('townWins');
        const k=(t.rar==='R'||t.rar==='SR'||t.rar==='SSR')?'R':'N';
        S.sh[k]=(S.sh[k]|0)+1;
        tq('💎 '.concat(k,'のかけら +1（町丁との勝利）'));
        sv();upd();checkTitles();
      }
    }).catch(()=>{ENC=0;});
  }catch(e){ENC=0;console.warn('ghx: 町丁バトルの開始に失敗',e)}
}
// 野生バトルの撃破統計（レアリティ別称号 defN/R/SR/SSR/U 用）
try{
  const owl=window.wild;
  window.wild=function(mk){
    const r=owl.apply(this,arguments);
    try{
      if(r&&typeof r.then==='function'){
        r.then(ok=>{
          if(ok===true){
            let rar='N';
            try{rar=(mon(mk.n)||{}).rar||'N'}catch(e){}
            if(rar==='N'||rar==='R'||rar==='SR'||rar==='SSR'||rar==='U')add('def'+rar);
          }
        }).catch(()=>{});
      }
    }catch(e){}
    return r;
  };
}catch(e){console.warn('ghx: wildラップの失敗',e)}

// ---------- 4. 運賃・移動手段 ----------
const BUSX={札幌:[141.35,43.06],金沢:[136.65,36.59],高松:[134.04,34.34],大分:[131.61,33.24],鹿児島:[130.56,31.59],宮崎:[131.42,31.91],松本:[137.97,36.24]};
function stopXY(n){
  if(STN[n])return wpos(STN[n][0],STN[n][1]);
  if(AIRN[n]){const a=AIRN[n];return wpos(a.lo,a.la);}
  if(BUSX[n])return wpos(BUSX[n][0],BUSX[n][1]);
  const c=centPos(n);
  if(c)return c;
  const fp=FAC_BY.get(n);
  if(fp)return fp;
  try{
    const s=window.ghShinkansen&&window.ghShinkansen.stops&&window.ghShinkansen.stops.get(n);
    if(s&&s.p)return [s.p[0],s.p[1]];
  }catch(e){}
  return null;
}
function stopKm(a,b){
  const A=stopXY(a),B=stopXY(b);
  return (A&&B)?u2km(Math.hypot(A[0]-B[0],A[1]-B[1])):-1;
}
const EFF=Object.assign({},window.GHX_EFF||{});   // 称号効果（生成データ: taxiDisc/busDisc）
function eqTitleName(){try{return eqName()||''}catch(e){return ''}}
function titleDisc(kind){return EFF[eqTitleName()]===kind?.10:0;}
const nightNow=()=>{const h=hour();return h>=21||h<5};
const HUBS=['東京','新大阪','名古屋','仙台','博多'];
const ROUTE_PAIRS=[['東京','札幌'],['東京','盛岡'],['東京','仙台'],['東京','名古屋'],['東京','博多'],['東京','金沢'],['東京','松本'],['東京','新青森'],['東京','新潟'],['新大阪','博多'],['新大阪','高松'],['新大阪','名古屋'],['名古屋','博多'],['名古屋','金沢'],['名古屋','松江'],['仙台','博多'],['博多','鹿児島'],['博多','宮崎'],['博多','大分'],['盛岡','博多'],['秋田','東京'],['山形','東京']];
function busRoutesFrom(h){
  return [...new Set(ROUTE_PAIRS.filter(p=>p[0]===h||p[1]===h).map(p=>p[0]===h?p[1]:p[0]))].filter(d=>stopXY(d));
}
const busFare=(km,night)=>Math.ceil((20+km/100)*(night?.7:1)*(1-titleDisc('bus')));
const shinkFare=km=>Math.ceil((80+km/30)*(1-titleDisc('bus')));
const taxiFare=km=>Math.ceil((5+km/40)*(1-titleDisc('taxi')));
const fade=document.createElement('div');
fade.id='ghx-fade';
fade.style.cssText='position:fixed;inset:0;z-index:60;background:#0a1030;opacity:0;pointer-events:none;transition:opacity .6s;display:flex;align-items:center;justify-content:center;color:#ffedc8;font-weight:800;font-size:17px;text-align:center;padding:20px;white-space:pre-line';
document.body.append(fade);
async function travelOverlay(l1,l2,ms){
  fade.textContent=l1;fade.style.opacity='.92';
  await wait(ms||1000);
  if(l2){fade.textContent=l2;await wait(600);}
  fade.style.opacity='0';await wait(650);
}
function arriveAt(n,x,z,msg){
  WP.x=x;WP.z=z+4;curP=-9;GRACE=3;
  if(pl)pl.position.set(WP.x,.66,WP.z);
  D.visited[n]=1;saveSoon();sv();upd();
  toast(msg);
}
async function takeBus(hub,dest){
  const km=stopKm(hub,dest);
  if(km<0){toast('行きの経路が不明です');return;}
  const night=nightNow();
  const fare=busFare(km,night);
  if(S.coins<fare){toast('コインが足りません（🪙'.concat(fare,' 必要）'));return;}
  const ok=await ask('<b>🚌 '.concat(hub,' → ').concat(dest,'（高速バス）</b><br>距離：約').concat(Math.round(km),'km<br>運賃：🪙').concat(fare)
    +(night?'<br><small>🌙 深夜割引（30％オフ）適用中。乗車中は就寝し、朝に到着します</small>':'<br><small>昼行の高速バスです。21時〜5時の発車は夜行バスとして扱われます</small>'),
    ['乗車する','やめる']);
  if(ok!==0)return;
  S.coins-=fare;add('busRides');if(night)add('nightBusRides');
  sv();upd();
  const P=stopXY(dest);
  if(!P)return;
  if(night)await travelOverlay('🌙 夜行バスで '.concat(hub,' を出発…。おやすみなさい'),'☀ 朝です。'.concat(dest,'に到着しました'),2000);
  else await travelOverlay('🚌 高速バスで移動中…','🚌 '.concat(dest,'に到着しました'),900);
  arriveAt(dest,P[0],P[1],'🚌 '.concat(dest,'に到着！'));
  checkTitles();
}
async function busMenu(hub){
  const dests=busRoutesFrom(hub);
  if(!dests.length){toast('このハブからの路線はありません');return;}
  const night=nightNow();
  const opts=dests.map(d=>{const km=stopKm(hub,d);return '🚌 '.concat(d,'（約').concat(Math.round(km),'km・🪙').concat(busFare(km,night),'）')});
  opts.push('やめる');
  const html='<b>🚌 バスターミナル（高速バス）</b>'
    +'<br>発車地：'.concat(hub)
    +'<br>'+(night?'🌙 夜行バス就航中（30％オフ・乗車中は就寝し、朝に到着）':'☀ 昼行高速バス運行中（21時〜5時は夜行バスに切り替わります）')
    +'<br><small>運賃はコイン払い。称号「夜行バス通い」を装備すると10％オフ</small>';
  const i=await ask(html,opts);
  if(i!=null&&i<dests.length)await takeBus(hub,dests[i]);
}
async function taxiMenu(){
  const z=currentZone();
  if(!z){toast('タクシーは専用エリア内だけで使えます');return;}
  if(z.ward){toast('東京23区・大阪市の中は、エリア内の移動手段をご利用ください');return;}
  const dests=[],seen=new Set();
  for(const c of CITY_W){
    if(seen.has(c.n))continue;
    const d=Math.hypot(c.x-z.x,c.z-z.z);
    if(d<z.r*1.3){seen.add(c.n);dests.push({n:c.n,x:c.x,z:c.z,kind:'市区町村'});}
  }
  for(const n in STN){
    if(seen.has(n))continue;
    const P=wpos(STN[n][0],STN[n][1]);
    const d=Math.hypot(P[0]-z.x,P[1]-z.z);
    if(d<z.r){seen.add(n);dests.push({n:n,x:P[0],z:P[1],kind:'駅'});}
  }
  for(const f of FACILITIES){
    if(seen.has(f.name))continue;
    const d=Math.hypot(f.x-z.x,f.z-z.z);
    if(d<z.r*1.2){seen.add(f.name);dests.push({n:f.name,x:f.x,z:f.z,kind:'施設'});}
  }
  if(!dests.length){toast('このエリアの行き先が見つかりません');return;}
  const opts=dests.slice(0,40).map(d=>{
    const km=u2km(Math.hypot(d.x-z.x,d.z-z.z));
    return '🚕 '.concat(d.n,'（').concat(d.kind,'・約').concat(Math.round(km),'km・🪙').concat(taxiFare(km),'）');
  });
  opts.push('🗾 ガイドタクシー（3か所めぐり・10％オフ）');
  opts.push('やめる');
  const html='<b>🚕 タクシー（'.concat(z.name,'）</b><br>行先を選んでください<br><small>運賃は距離に応じてコイン払い。エリア内の短距離専用の送迎です</small>');
  const i=await ask(html,opts);
  if(i==null)return;
  if(i===opts.length-2){await guideTaxi(z,dests);return;}
  if(i>=dests.length)return;
  const d=dests[i];
  const km=u2km(Math.hypot(d.x-z.x,d.z-z.z));
  const fare=taxiFare(km);
  if(S.coins<fare){toast('コインが足りません（🪙'.concat(fare,' 必要）'));return;}
  const ok=await ask('<b>🚕 '.concat(d.n,'まで</b><br>約').concat(Math.round(km),'km・運賃 🪙').concat(fare),['乗車する','やめる']);
  if(ok!==0)return;
  S.coins-=fare;add('taxiRides');sv();upd();
  await travelOverlay('🚕 '.concat(d.n,'へ向かいます…'),null,700);
  arriveAt(d.n,d.x,d.z,'🚕 '.concat(d.n,'に到着！'));
  checkTitles();
}
async function guideTaxi(z,dests){
  const sorted=dests.slice().sort((a,b)=>Math.hypot(b.x-z.x,b.z-z.z)-Math.hypot(a.x-z.x,a.z-z.z));
  const stops=sorted.slice(0,3);
  if(stops.length<2){toast('ガイドできるスポットが不足しています');return;}
  let fare=0,px=z.x,pz=z.z;
  for(const s of stops){
    fare+=taxiFare(u2km(Math.hypot(s.x-px,s.z-pz)));
    px=s.x;pz=s.z;
  }
  fare=Math.ceil(fare*.9);
  if(S.coins<fare){toast('ガイドタクシーの運賃が足りません（🪙'.concat(fare,' 必要）'));return;}
  const ok=await ask('<b>🗾 ガイドタクシー</b><br>'.concat(stops.map(s=>esc(s.n)).join(' → '))
    +'<br>約'.concat(stops.length*5,'km・運賃 🪙').concat(fare,'（10％オフ）')
    +'<br><small>エリア内の名所を3か所めぐる送迎旅です</small>',
    ['乗車する','やめる']);
  if(ok!==0)return;
  S.coins-=fare;add('taxiRides');add('taxiGuides');sv();upd();
  for(const s of stops){
    await travelOverlay('🗾 '.concat(s.n,'へ向かいます…'),null,800);
    arriveAt(s.n,s.x,s.z,'🚕 '.concat(s.n,'に到着！'));
  }
  toast('🗾 ガイドタクシー旅、お疲れさまでした！');
  checkTitles();
}
async function fastTravelMenu(){
  const dests=[],seen=new Set();
  for(const n of Object.keys(D.visited).sort()){
    if(seen.has(n))continue;
    const P=stopXY(n);
    if(!P)continue;
    seen.add(n);
    dests.push({n:n,x:P[0],z:P[1],label:'⚡ '+n});
  }
  // 制覇称号（GHX_TELE）：制覇した県は県都へ転送できる
  try{
    const tele=window.GHX_TELE||{};
    for(const tn in tele){
      const pf=tele[tn];
      const ix=TITLE_IX[tn];
      if(ix==null||!S.tt[ix])continue;
      const cap=CAP[pf];
      if(!cap||seen.has(cap))continue;
      const q=centPos(cap);
      if(!q)continue;
      seen.add(cap);
      dests.push({n:cap,x:q[0],z:q[1],label:'🏯 '+cap+'（'+pf+'制覇）'});
    }
  }catch(e){}
  if(!dests.length){toast('まだ利用地点がありません。列車・バス・タクシー・新幹線で行くか、県を制覇すると解放されます');return;}
  const opts=dests.map(d=>d.label);
  opts.push('やめる');
  const i=await ask('<b>⚡ ファストトラベル</b><br>訪問済みの地点に瞬間移動できます（無料）<br><small>未訪問の地点は、列車・バス・タクシー・新幹線で行くと解放されます。「○○制覇」称号を獲得すると県都にも転送できます</small>',opts);
  if(i==null||i>=dests.length)return;
  const d=dests[i];
  add('ftRides');sv();
  await travelOverlay('⚡ '.concat(d.n,'へ転送します…'),null,500);
  arriveAt(d.n,d.x,d.z,'⚡ '.concat(d.n,'に転送しました'));
  checkTitles();
}
async function routeSearch(){
  const names=CITY.map(c=>c.n);
  let sel='<select id="ghx-route" style="font:inherit;padding:6px;margin:8px 0;max-width:80vw">';
  for(const n of names)sel+='<option>'.concat(esc(n),'</option>');
  sel+='</select>';
  const i=await ask('<b>🧭 ルート検索</b><br>行き先の市区町村を選んでください'+sel,['調べる','やめる']);
  if(i!==0)return;
  const el=document.getElementById('ghx-route');
  if(!el)return;
  const dest=el.value;
  const p=natPos();
  const q=centPos(dest);
  let html='<b>🧭 '.concat(esc(dest),' へのルート</b>');
  if(!q){
    html+='<br><small>この地点の座標は図鑑で確認してください（湖などの水域名は徒歩での対象外です）</small>';
    await ask(html,['閉じる']);
    return;
  }
  html+='<br>直線距離：約'.concat(Math.round(u2km(Math.hypot(q[0]-p.x,q[1]-p.z))),'km');
  const stNames=Object.keys(STN);
  let bestO=null,bestD=null;
  for(const n of stNames){
    const P=wpos(STN[n][0],STN[n][1]);
    const do_=Math.hypot(P[0]-p.x,P[1]-p.z),dd=Math.hypot(P[0]-q[0],P[1]-q[1]);
    if(!bestO||do_<bestO[1])bestO=[n,do_];
    if(!bestD||dd<bestD[1])bestD=[n,dd];
  }
  if(bestO&&bestD&&bestO[0]!==bestD[0]&&bestO[1]<120*RT&&bestD[1]<120*RT){
    const path=bfs(bestO[0],bestD[0],RADJ);
    if(path&&path.length>1){
      const lineNames=[];
      for(let k=1;k<path.length;k++){
        const l=RAIL.find(r=>{const s=r.s.split(',');return s.includes(path[k-1])&&s.includes(path[k])});
        lineNames.push(l?l.n:'在来線');
      }
      const uniq=[...new Set(lineNames)];
      const A=wpos(STN[bestO[0]][0],STN[bestO[0]][1]);
      const B=wpos(STN[bestD[0]][0],STN[bestD[0]][1]);
      const railKm=u2km(Math.hypot(B[0]-A[0],B[1]-A[1]));
      html+='<br>🚅 鉄道路線：'.concat(esc(bestO[0]),'駅 → ').concat(uniq.map(esc).join(' → '),' → ').concat(esc(bestD[0]),'駅');
      html+='<br>乗換：'.concat(Math.max(0,uniq.length-1),'回・新幹線利用の推定運賃：🪙').concat(shinkFare(railKm));
      if(D.visited[bestD[0]])html+='<br><small>⚡ '.concat(esc(bestD[0]),'はファストトラベル利用済みです</small>');
    }else{
      html+='<br><small>鉄道の経路が見つかりません。在来線・飛行機・フェリーを検討してください</small>';
    }
  }else{
    html+='<br><small>最寄駅からの徒歩移動が必要です（起点：'.concat(esc(bestO?bestO[0]:'—'),'・終点最寄駅：').concat(esc(bestD?bestD[0]:'—'),'）</small>');
  }
  html+='<br><small>🚌 バスハブ（東京・新大阪・名古屋・仙台・博多）からは高速バスも利用できます</small>';
  await ask(html,['閉じる']);
}
// 新幹線の運賃ゲート — extras 側 board() の先頭から呼ばれる（設計書§6）
function chargeShink(from,to){
  try{
    const hr=hour();
    if(hr<5||hr>=22){toast('新幹線は深夜（22時〜5時）は運行しません。夜行バスを利用してください');return false;}
    const s=window.ghShinkansen&&window.ghShinkansen.stops;
    const A=s&&s.get(from),B=s&&s.get(to);
    let km=0;
    if(A&&B)km=kmBetween(A.lon,A.lat,B.lon,B.lat);
    const fare=shinkFare(km);
    if(S.coins<fare){toast('コインが足りません（🪙'.concat(fare,' 必要）。夜行バスや在来線（無料）を利用できます'));return false;}
    S.coins-=fare;
    add('shinkRides');
    D.visited[from]=1;D.visited[to]=1;saveSoon();sv();upd();
    tq('🚅 '.concat(from,' → ').concat(to,'　運賃 🪙').concat(fare));
    return true;
  }catch(e){console.warn('ghx: chargeShink',e);return true;}
}
// 在来線・飛行機・フェリー（startRide）は無料のまま。経路が存在すれば visited を記録する
try{
  const osr=window.startRide;
  window.startRide=function(a,b){
    try{
      const air=!!AIRN[a];
      const path=bfs(a,b,air?AADJ:RADJ);
      if(path&&path.length>1){
        for(const n of [a,b])if(n&&stopXY(n))D.visited[n]=1;
        saveSoon();
      }
    }catch(e){}
    return osr.apply(this,arguments);
  };
}catch(e){console.warn('ghx: startRideラップの失敗',e)}

// ---------- 5. 昼夜・天候・桜前線・紅葉前線（演出のみ） ----------
const sky=document.createElement('div');
sky.id='ghx-sky';
sky.style.cssText='position:fixed;inset:0;z-index:2;pointer-events:none;opacity:0;transition:opacity 3s';
document.body.append(sky);
let hemi=null;
for(const o of sc.children){if(o.isHemisphereLight){hemi=o;break;}}
const PHASES={
  dawn:{css:'linear-gradient(rgba(255,170,110,.30),rgba(255,120,80,.12))',dl:.55,dlc:0xffd9b0,hemi:.8,hemic:0xffe0c0},
  day:{css:'none',dl:.8,dlc:0xffffff,hemi:1.1,hemic:0xffffff},
  dusk:{css:'linear-gradient(rgba(255,120,60,.28),rgba(120,60,140,.18))',dl:.5,dlc:0xffb080,hemi:.75,hemic:0xffd0b0},
  night:{css:'linear-gradient(rgba(8,14,46,.52),rgba(10,16,52,.38))',dl:.3,dlc:0x99aadd,hemi:.5,hemic:0x8899cc}
};
function phaseNow(){
  const h=hour();
  if(h>=5&&h<8)return 'dawn';
  if(h>=8&&h<17)return 'day';
  if(h>=17&&h<20)return 'dusk';
  return 'night';
}
function applySky(){
  try{
    const p=PHASES[phaseNow()]||PHASES.day;
    sky.style.background=p.css;
    sky.style.opacity=(p.css==='none')?'0':'1';
    dl.intensity=p.dl;dl.color.setHex(p.dlc);
    if(hemi){hemi.intensity=p.hemi;hemi.color.setHex(p.hemic);}
  }catch(e){}
}
applySky();
setInterval(applySky,60000);
function makePoints(n,color,size,opacity){
  const g=new THREE.BufferGeometry();
  const arr=new Float32Array(n*3);
  for(let i=0;i<n;i++){arr[i*3]=(Math.random()-.5)*60;arr[i*3+1]=Math.random()*26;arr[i*3+2]=(Math.random()-.5)*60;}
  g.setAttribute('position',new THREE.BufferAttribute(arr,3));
  const m=new THREE.PointsMaterial({color:color,size:size,transparent:true,opacity:opacity,depthWrite:false});
  const p=new THREE.Points(g,m);
  p.visible=false;p.frustumCulled=false;
  return p;
}
let wxPts=null,snowPts=null,petalPts=null,leafPts=null;
try{
  wxPts=makePoints(420,0x9fc6e8,.14,.75);
  snowPts=makePoints(240,0xffffff,.3,.9);
  petalPts=makePoints(140,0xffc0dd,.24,.9);
  leafPts=makePoints(140,0xe8a03c,.24,.9);
  for(const p of [wxPts,snowPts,petalPts,leafPts])sc.add(p);
}catch(e){console.warn('ghx: 天候パーティクルの生成に失敗',e)}
function weatherNow(){
  const n=performance.now();
  if(!D.flags.wx||n-(D.flags.wxAt||0)>20*60*1000){
    const m=new Date().getMonth()+1;
    const r=Math.random();
    const snowP=(m===12||m===1||m===2)?.4:((m===3||m===11)?.12:0);
    let w='clear';
    if(r<snowP)w='snow';
    else if(r<snowP+.18)w='rain';
    else if(r<snowP+.24)w='storm';
    D.flags.wx=w;D.flags.wxAt=n;saveSoon();
  }
  return D.flags.wx;
}
function moveFactor(){
  const w=weatherNow();
  if(w==='storm')return .8;
  if(w==='rain')return .9;
  if(w==='snow')return .85;
  return 1;
}
const frontHinted={};
function frontNow(){
  const d=new Date();
  const doy=Math.floor((d-new Date(d.getFullYear(),0,0))/86400000);
  const p=natPos();
  const lat=36-p.z/(30*WS);
  if(doy>=60&&doy<=140){                       // 桜前線：3/1頃 約27°N → 5/20頃 45°N
    const f=27+(doy-60)/80*18;
    if(Math.abs(lat-f)<1.5)return 'sakura';
  }
  if(doy>=274&&doy<=334){                      // 紅葉前線：10/1頃 45°N → 11/30頃 27°N
    const f=45-(doy-274)/60*18;
    if(Math.abs(lat-f)<1.5)return 'koyo';
  }
  return null;
}
function weatherVisuals(dt){
  if(!wxPts)return;
  const w=weatherNow(),f=frontNow();
  const showWx=(w==='rain'||w==='storm')&&!low();
  const showSnow=w==='snow'&&!low();
  wxPts.visible=showWx;
  snowPts.visible=showSnow;
  petalPts.visible=(f==='sakura')&&!low();
  leafPts.visible=(f==='koyo')&&!low();
  if(f&&!frontHinted[f]){
    frontHinted[f]=1;
    toast(f==='sakura'?'🌸 この一帯には桜前線がやってきました':'🍁 この一帯には紅葉前線がやってきました');
  }
  const p=natPos();
  const tGlobal=performance.now();
  const step=(pts,vy,sway)=>{
    const a=pts.geometry.attributes.position;
    const arr=a.array;
    for(let i=0;i<arr.length;i+=3){
      arr[i+1]-=vy*dt;
      if(sway)arr[i]+=Math.sin(tGlobal/700+i)*sway*dt;
      if(arr[i+1]<0){arr[i+1]=26;arr[i]=(Math.random()-.5)*60;arr[i+2]=(Math.random()-.5)*60;}
    }
    a.needsUpdate=true;
    pts.position.set(p.x,0,p.z);
  };
  if(showWx)step(wxBPts,(w==='storm')?26:18,0);
  if(showSnow)step(snowPts,2.2,1.4);
  if(petalPts.visible)step(petalPts,1.1,2.2);
  if(leafPts.visible)step(leafPts,1.4,2.6);
}

// ---------- 6. 施設拡張（47県スタンプラリー） ----------
const STAMP_DATA=[
 ['北海道','札幌市','モエレ沼公園',0x7fb2e5],
 ['青森県','弘前市','弘前城',0xe58fb2],
 ['岩手県','盛岡市','岩手公園',0x8fb2e5],
 ['宮城県','仙台市','仙台城跡',0x9be58f],
 ['秋田県','仙北市','角館の武家屋敷',0xe5d28f],
 ['山形県','山形市','山寺',0xb28fe5],
 ['福島県','会津若松市','会津若松城',0x8fe5c0],
 ['茨城県','水戸市','偕楽園',0x7fb2e5],
 ['栃木県','日光市','日光東照宮',0xe58fb2],
 ['群馬県','富岡市','妙義山',0xb28fe5],
 ['埼玉県','秩父市','長瀞',0x8fb2e5],
 ['千葉県','木更津市','犬吠埼灯台',0x7fb2e5],
 ['東京都','八王子市','高尾山',0x9be58f],
 ['神奈川県','鎌倉市','七里ガ浜',0x7fb2e5],
 ['新潟県','長岡市','弥彦山',0xe5d28f],
 ['富山県','高岡市','呉羽山公園',0xb28fe5],
 ['石川県','金沢市','金沢城公園',0x9be58f],
 ['福井県','福井市','福井県立恐竜博物館',0xe58fb2],
 ['山梨県','忍野村','富士山本栖湖',0x8fb2e5],
 ['長野県','松本市','美ヶ原高原',0x9be58f],
 ['岐阜県','高山市','飛騨高山古い町並み',0xb28fe5],
 ['静岡県','静岡市','三保松原',0x7fb2e5],
 ['愛知県','名古屋市','名古屋城',0xe5d28f],
 ['三重県','鳥羽市','鳥羽展望台',0xe5d28f],
 ['滋賀県','大津市','琵琶湖疎水',0x8fb2e5],
 ['京都府','京都市','金閣寺',0xb28fe5],
 ['大阪府','大阪市','大阪城公園',0xe58fb2],
 ['兵庫県','姫路市','姫路城',0x9be58f],
 ['奈良県','奈良市','若草山',0xe58fb2],
 ['和歌山県','田辺市','熊野那智大社',0x9be58f],
 ['鳥取県','鳥取市','鳥取砂丘',0xe5d28f],
 ['島根県','出雲市','出雲大社',0xb28fe5],
 ['岡山県','岡山市','後楽園',0x9be58f],
 ['広島県','広島市','宮島厳島神社',0x7fb2e5],
 ['山口県','下関市','唐戸市場',0xe58fb2],
 ['徳島県','鳴門市','鳴門海峡',0x7fb2e5],
 ['香川県','高松市','栗林公園',0x9be58f],
 ['愛媛県','松山市','道後温泉',0xe58fb2],
 ['高知県','高知市','桂浜',0x8fb2e5],
 ['福岡県','福岡市','大濠公園',0x9be58f],
 ['佐賀県','佐賀市','佐賀城',0xe58fb2],
 ['長崎県','長崎市','出島',0xb28fe5],
 ['熊本県','熊本市','熊本城',0xe58fb2],
 ['大分県','別府市','別府地獄めぐり',0xe5d28f],
 ['宮崎県','宮崎市','日南海岸',0x7fb2e5],
 ['鹿児島県','鹿児島市','桜島',0xe58fb2],
 ['沖縄県','那覇市','首里城',0x9be58f]
];
const FACILITIES=[];
try{
  const gBase=new THREE.BoxGeometry(3,.35,2.6);
  const gHouse=new THREE.BoxGeometry(2.4,1.9,2);
  const gRoof=new THREE.ConeGeometry(2.1,1.1,4);
  for(let i=0;i<STAMP_DATA.length;i++){
    const row=STAMP_DATA[i];
    const p=row[0],city=row[1],name=row[2],col=row[3];
    const q=centPos(city)||PC[i];
    if(!q){console.warn('ghx: 施設の座標が見つかりません:',city);continue;}
    const x=q[0]+2,z=q[1]+2;
    const g=new THREE.Group();
    const mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.7});
    const base=new THREE.Mesh(gBase,mat(0xe7d6af));base.position.y=.18;g.add(base);
    const house=new THREE.Mesh(gHouse,mat(col));house.position.y=1.3;g.add(house);
    const roof=new THREE.Mesh(gRoof,mat(0x8a5a2a));roof.position.y=2.75;roof.rotation.y=Math.PI/4;g.add(roof);
    const lb=label(name,8);lb.position.set(0,4.6,0);g.add(lb);
    g.position.set(x,0,z);
    WG.add(g);
    FACILITIES.push({p:p,city:city,name:name,x:x,z:z,g:g,col:col});
  }
  }catch(e){console.warn('ghx: 施設の構築に失敗',e)}
const FAC_BY=new Map();
for(const f of FACILITIES)FAC_BY.set(f.name,[f.x,f.z]);
const stampBtn=document.createElement('button');
stampBtn.className='btn';
stampBtn.id='ghx-stamp';
stampBtn.style.cssText='position:fixed;left:8px;bottom:120px;z-index:8;display:none;font-size:13px;padding:8px 14px;max-width:46vw';
document.body.append(stampBtn);
let nearFac=null;
stampBtn.onclick=async()=>{
  const f=nearFac;
  if(!f)return;
  const first=!D.stamps[f.p];
  let info='';
  try{
    const recs=(window.GH_STATISTICS&&GH_STATISTICS.records)||[];
    const rec=recs.find(r=>r.n===f.city);
    if(rec){
      info='<br><small>'+esc(f.city)+'：人口 '+(rec.population!=null?rec.population.toLocaleString('ja-JP')+'人':'—')
        +'・面積 '+(rec.area!=null?rec.area+'km²':'—')
        +'・人口密度 '+(rec.density!=null?Math.round(rec.density).toLocaleString('ja-JP')+'人/km²':'—')+'</small>';
    }
  }catch(e){}
  const i=await ask('<b>🏮 '+esc(f.name)+'</b><br>'+esc(f.p)+'の地域施設です。旅の拠点としてどうぞ。'+info
    +(first?'<br><small>はじめての訪問：スタンプを🪙+50でもらえます</small>':'<br><small>この県のスタンプは取得済みです</small>'),
    first?['スタンプを集める（+50🪙）','立つ']:['立つ']);
  if(i===0&&first){
    D.stamps[f.p]=1;
    add('stamps');
    S.coins+=50;stAdd('earned',50);
    sv();upd();
    tq('🏮 '.concat(f.p,'のスタンプを取得！ 🪙+50（').concat(Object.keys(D.stamps).length,'/47）'));
    checkTitles();
  }
};

// ---------- 7. 制覇フラグ（県対抗・天下の支配表示） ----------
try{
  const flagGroup=new THREE.Group();
  sc.add(flagGroup);
  const CONQ_GEO=new THREE.ConeGeometry(.8,2.4,6);
  const CONQ_MAT=new THREE.MeshStandardMaterial({color:0xffc23c,roughness:.4,emissive:0x553300});
  const flagFlags=[];
  for(let i=0;i<47;i++){
    const bb=LP[i]&&LP[i].bb;
    if(!bb)continue;
    const x=(bb[0]+bb[1])/2+10,z=-(bb[2]+bb[3])/2+10;
    const g=new THREE.Group();
    const cone=new THREE.Mesh(CONQ_GEO,CONQ_MAT);cone.position.y=1.2;g.add(cone);
    const lb=label('👑',3);lb.position.y=4.4;g.add(lb);
    g.position.set(x,0,z);
    g.visible=false;
    flagGroup.add(g);
    flagFlags.push(g);
  }
  const updateFlags=()=>{
    try{
      let any=false;
      for(let i=0;i<flagFlags.length;i++){
        const has=((Math.floor(S.ldM/2**i))%2)===1;
        flagFlags[i].visible=has;
        if(has)any=true;
      }
      flagGroup.visible=any;
    }catch(e){}
  };
  setInterval(updateFlags,4000);
  updateFlags();
  window.ghxUpdateFlags=updateFlags;
}catch(e){console.warn('ghx: 制覇フラグの構築に失敗',e)}

// ---------- 8. 称号拡張 ----------
// 8a. 旧カテゴリの再マップ（表示のみ。獲得状態のindexは変えない）
try{
  const REMAP={'技':'戦い'};
  const REMAP2={'小金持ち':'収集','大富豪':'収集','コイン長者':'収集','ガチャ中毒':'収集'};
  for(const t of TT){
    if(REMAP2[t.n]){t.cat=REMAP2[t.n];continue;}
    if(REMAP[t.cat])t.cat=REMAP[t.cat];
  }
}catch(e){console.warn('ghx: カテゴリ再マップの失敗',e)}
// 8b. 条件インタープリタ（データ駆動）
let ownN=-1,townOwnC=0,townOwnN=-1,lakeOwnC=0,lakeOwnN=-1,islandOwnC=0,islandOwnN=-1;
let ucSumC=0,ucSumN=-1,uOwnC=0,uOwnN=-1,teamLvC=0,teamLvN=-1;
let totalPf=null,ownedPf={},pfDoneN=-1,pfDoneC=0;
const PREF_SET=new Set(PREF);
const KL_REV={};
for(const pf of PREF)for(const c of (KL[pf]||[]))KL_REV[c]=pf;
function prefOfName(n){
  if(PREF_SET.has(n))return n;
  const t=TOWN_BY_NAME.get(n);
  if(t&&t.p)return t.p;
  if(CITY_P[n])return CITY_P[n];
  try{if(typeof LAKE_BY!=='undefined'&&LAKE_BY[n]&&LAKE_BY[n].p)return LAKE_BY[n].p;}catch(e){}
  return KL_REV[n]||null;
}
function buildTotalPf(){
  if(totalPf)return totalPf;
  totalPf={};
  for(const pf of PREF)totalPf[pf]=0;
  for(const pf of PREF)totalPf[pf]+=(KL[pf]||[]).length;
  try{
    for(const [pf,L] of TOWN_BY_PREF)if(pf in totalPf)totalPf[pf]+=L.length;
  }catch(e){}
  try{
    for(const e of ISLANDS)if(e.p&&e.p in totalPf)totalPf[e.p]++;
  }catch(e){}
  try{
    for(const e of LAKES)if(e.p&&e.p in totalPf)totalPf[e.p]++;
  }catch(e){}
  return totalPf;
}
function ownedPfCount(){
  const n=Object.keys(S.own).length;
  if(pfDoneN===n&&Object.keys(ownedPf).length)return ownedPf;
  pfDoneN=n;
  const tp=buildTotalPf();
  const cnt={};
  for(const k in S.own){
    if(!S.own[k])continue;
    const pf=prefOfName(k);
    if(pf&&pf in tp)cnt[pf]=(cnt[pf]|0)+1;
  }
  ownedPf=cnt;
  let done=0;
  for(const pf of PREF){if(tp[pf]>0&&(cnt[pf]|0)>=tp[pf])done++;}
  pfDoneC=done;
  return ownedPf;
}
function prefDoneCount(){ownedPfCount();return pfDoneC;}
function townOwn(){
  const n=Object.keys(S.own).length;
  if(townOwnN!==n){
    townOwnN=n;
    let c=0;
    for(const k in S.own)if(S.own[k]&&TOWN_BY_NAME.has(k))c++;
    townOwnC=c;
  }
  return townOwnC;
}
function lakeOwn(){
  const n=Object.keys(S.own).length;
  if(lakeOwnN!==n){
    lakeOwnN=n;
    let c=0;
    for(const k in S.own)if(S.own[k]&&LAKE_SET.has(k))c++;
    lakeOwnC=c;
  }
  return lakeOwnC;
}
function islandOwn(){
  const n=Object.keys(S.own).length;
  if(islandOwnN!==n){
    islandOwnN=n;
    let c=0;
    for(const k in S.own)if(S.own[k]&&ISLAND_SET.has(k))c++;
    islandOwnC=c;
  }
  return islandOwnC;
}
function uOwn(){
  const n=Object.keys(S.own).length;
  if(uOwnN!==n){
    uOwnN=n;
    let c=0;
    for(const k in S.own)if(S.own[k]&&rarOf(k)==='U')c++;
    uOwnC=c;
  }
  return uOwnC;
}
function ucSum(){
  let s=0;
  try{for(const k in (S.uc||{}))s+=(S.uc[k]|0);}catch(e){}
  return s;
}
function teamLv(){
  let lv=0;
  try{for(const k in S.own)if(S.own[k])lv=Math.max(lv,lvOf(k)|0);}catch(e){}
  return lv;
}
const REGIONS=[
 ['北海道',['北海道']],
 ['東北',['青森県','岩手県','宮城県','秋田県','山形県','福島県']],
 ['関東',['茨城県','栃木県','群馬県','埼玉県','千葉県','東京都','神奈川県']],
 ['中部',['新潟県','富山県','石川県','福井県','山梨県','長野県','岐阜県','静岡県','愛知県']],
 ['近畿',['三重県','滋賀県','京都府','大阪府','兵庫県','奈良県','和歌山県']],
 ['中国',['鳥取県','島根県','岡山県','広島県','山口県']],
 ['四国',['徳島県','香川県','愛媛県','高知県']],
 ['九州',['福岡県','佐賀県','長崎県','熊本県','大分県','宮崎県','鹿児島県']],
 ['沖縄',['沖縄県']]
];
function condVal(c){
  switch(c.k){
    case 's':return stv(c.key);
    case 'x':return st(c.key);
    case 'v':return pop(S.visM);
    case 'l':return pop(S.ldM);
    case 'o':return nCity();
    case 't':return townOwn();
    case 'lk':return lakeOwn();
    case 'is':return islandOwn();
    case 'z':return Object.values(D.zones).filter(v=>v===0).length;
    case 'm':return Object.keys(D.stamps).length;
    case 'p':return ownedPfCount()[c.p]|0;
    case 'pf':return prefDoneCount();
    case 'sh':return ['N','R','SR','SSR'].reduce((s,k)=>s+(S.sh[k]|0),0);
    case 'uc':return ucSum();
    case 'u':return uOwn();
    case 'lvl':return teamLv();
    case 'fp':return D.fp[c.p]|0;
    case 'fps':return Object.keys(D.fp).length;
    case 'reg':{
      let got=0;
      for(const pf of c.ps){if(((Math.floor(S.ldM/2**PREF.indexOf(pf)))%2)===1)got++;}
      return got;
    }
    case 'pv':return ((Math.floor(S.visM/2**PREF.indexOf(c.p)))%2)===1?1:0;
    case 'regv':return (c.ps||[]).reduce((s2,p2)=>s2+(D.vc[p2]|0),0);
    case 'ownr':{let c2=0;for(const k in S.own)if(S.own[k]&&rarOf(k)===c.r)c2++;return c2;}
    case 'vn':return (c.names||[]).every(n2=>D.visited[n2])?1:0;
    case 'trn':{let c2=0;for(const k in S.own)if(S.own[k]&&lvOf(k)>1)c2++;return c2;}
    case 'ld':return pop(S.ldM);
    default:return 0;
  }
}
function condMax(c){
  if(c.k==='reg')return c.ps.length;
  if(c.k==='regv')return c.v||1;
  if(c.k==='o')return c.n||CITY.length;
  if(c.k==='p')return buildTotalPf()[c.p]||1;
  return c.n||1;
}
function condFn(c){
  return ()=>{
    try{
      const m=condMax(c),v=condVal(c);
      return [Math.min(v,m),m];
    }catch(e){return [0,1]}
  };
}
// 8c. 新称号テーブル（データ駆動・カテゴリ5種）
const NEW_TITLES=[
  // --- 旅 ---
  ['旅','はじめてのガイドタクシー','ガイドタクシーでエリアめぐりをする',1,{k:'x',key:'taxiGuides',n:1}],
  ['旅','ガイドタクシー常連','ガイドタクシーに5回乗る',2,{k:'x',key:'taxiGuides',n:5}],
  ['旅','ガイドマスター','ガイドタクシーに20回乗る',3,{k:'x',key:'taxiGuides',n:20}],
  ['旅','はじめての転送','ファストトラベルをはじめて使う',1,{k:'x',key:'ftRides',n:1}],
  ['旅','転送の名人','ファストトラベルに10回使う',2,{k:'x',key:'ftRides',n:10}],
  ['旅','全国転送パス','ファストトラベルに50回使う',3,{k:'x',key:'ftRides',n:50}],
  ['旅','はじめてのルート検索','ルート検索をはじめて使う',1,{k:'x',key:'routeSearch',n:1}],
  ['旅','ルートナビ','ルート検索に10回使う',2,{k:'x',key:'routeSearch',n:10}],
  ['旅','旅の計画者','ルート検索に30回使う',3,{k:'x',key:'routeSearch',n:30}],
  ['旅','空の旅人','飛行機・フェリーに5回乗る',1,{k:'s',key:'fly',n:5}],
  ['旅','街あるき','はじめての専用エリアに入る',1,{k:'z',n:1}],
  ['旅','都道府県庁をめぐる','専用エリアに5カ所入る',2,{k:'z',n:5}],
  ['旅','大都市巡回','専用エリアに10カ所入る',2,{k:'z',n:10}],
  ['旅','全都市制覇','専用エリア19カ所すべてに入る',3,{k:'z',n:19}],
  ['旅','スタンプラリー見習い','5県のスタンプを集める',1,{k:'m',n:5}],
  ['旅','スタンプラリー旅人','15県のスタンプを集める',2,{k:'m',n:15}],
  ['旅','スタンプラリー通','30県のスタンプを集める',2,{k:'m',n:30}],
  ['旅','日本一の日章帳','47県すべてのスタンプを集める',3,{k:'m',n:47}],
  ['旅','隠岐の島渡り','隠岐の島へ渡る',1,{k:'x',key:'oki',n:1}],
  ['旅','東京23区散歩','東京23区の専用エリアに入る',1,{k:'x',key:'ward',n:1}],
  ['旅','大阪市散歩','大阪市の専用エリアに入る',1,{k:'x',key:'ward2',n:1}],
  // --- 探検 ---
  ['探検','はじめての町丁','町丁キャラと初遭遇する',1,{k:'x',key:'townSeen',n:1}],
  ['探検','町丁スポット','町丁を50体遭遇する',1,{k:'x',key:'townSeen',n:50}],
  ['探検','町丁マイスター','町丁を300体遭遇する',2,{k:'x',key:'townSeen',n:300}],
  ['探検','町丁大全集','町丁を2,000体遭遇する',3,{k:'x',key:'townSeen',n:2000}],
  ['探検','町丁の伝説','町丁を10,000体遭遇する',3,{k:'x',key:'townSeen',n:10000}],
  ['探検','町丁バトルデビュー','町丁とはじめて戦う',1,{k:'x',key:'townWins',n:1}],
  ['探検','町丁バトラー','町丁に10回勝つ',1,{k:'x',key:'townWins',n:10}],
  ['探検','町丁制覇者','町丁に100回勝つ',2,{k:'x',key:'townWins',n:100}],
  ['探検','町丁の鬼','町丁に500回勝つ',3,{k:'x',key:'townWins',n:500}],
  ['探検','主20人討伐','主を20体倒す',2,{k:'l',n:20}],
  ['探検','北海道を制す','北海道の主を倒す',1,{k:'reg',ps:['北海道']}],
  ['探検','東北の覇者','東北6県の主をすべて倒す',2,{k:'reg',ps:REGIONS[1][1]}],
  ['探検','関東の覇者','関東7県の主をすべて倒す',2,{k:'reg',ps:REGIONS[2][1]}],
  ['探検','中部の覇者','中部9県の主をすべて倒す',2,{k:'reg',ps:REGIONS[3][1]}],
  ['探検','近畿の覇者','近畿7県の主をすべて倒す',2,{k:'reg',ps:REGIONS[4][1]}],
  ['探検','中国の覇者','中国5県の主をすべて倒す',2,{k:'reg',ps:REGIONS[5][1]}],
  ['探検','四国の覇者','四国4県の主をすべて倒す',2,{k:'reg',ps:REGIONS[6][1]}],
  ['探検','九州の覇者','九州7県の主をすべて倒す',2,{k:'reg',ps:REGIONS[7][1]}],
  ['探検','沖縄を制す','沖縄の主を倒す',1,{k:'reg',ps:['沖縄県']}],
  ['探検','北海道の町人','北海道で町丁を50体遭遇する',2,{k:'fp',p:'北海道',n:50}],
  ['探検','東北の町人','宮城県の町丁を60体遭遇する',2,{k:'fp',p:'宮城県',n:60}],
  ['探検','関東の町人','東京都の町丁を100体遭遇する',2,{k:'fp',p:'東京都',n:100}],
  ['探検','中部の町人','愛知県の町丁を100体遭遇する',2,{k:'fp',p:'愛知県',n:100}],
  ['探検','近畿の町人','大阪府の町丁を80体遭遇する',2,{k:'fp',p:'大阪府',n:80}],
  ['探検','中国の町人','広島県の町丁を50体遭遇する',2,{k:'fp',p:'広島県',n:50}],
  ['探検','四国の町人','愛媛県の町丁を40体遭遇する',2,{k:'fp',p:'愛媛県',n:40}],
  ['探検','九州の町人','福岡県の町丁を80体遭遇する',2,{k:'fp',p:'福岡県',n:80}],
  ['探検','10道県の町人','10道県以上で町丁に出会う',2,{k:'fps',n:10}],
  ['探検','全国町人','30道県以上で町丁に出会う',3,{k:'fps',n:30}],
  ['探検','はじめての湖','はじめての湖を集める',1,{k:'lk',n:1}],
  ['探検','湖の発見者','湖を10種集める',2,{k:'lk',n:10}],
  // --- 収集 ---
  ['収集','市区町村800種','市区町村を800種集める',2,{k:'o',n:800}],
  ['収集','市区町村1,200種','市区町村を1,200種集める',2,{k:'o',n:1200}],
  ['収集','市区町村1,600種','市区町村を1,600種集める',3,{k:'o',n:1600}],
  ['収集','町丁図鑑見習い','町丁を10種集める',1,{k:'t',n:10}],
  ['収集','町丁図鑑収集家','町丁を100種集める',2,{k:'t',n:100}],
  ['収集','町丁図鑑の達人','町丁を500種集める',2,{k:'t',n:500}],
  ['収集','町丁図鑑マスター','町丁を2,000種集める',3,{k:'t',n:2000}],
  ['収集','町丁図鑑の頂','町丁を10,000種集める',3,{k:'t',n:10000}],
  ['収集','島の収集家','島を10種集める',1,{k:'is',n:10}],
  ['収集','島の研究者','島を50種集める',2,{k:'is',n:50}],
  ['収集','かけら100','かけらを合計100個集める',1,{k:'sh',n:100}],
  ['収集','かけら500','かけらを合計500個集める',2,{k:'sh',n:500}],
  ['収集','U地形1体','Uレアリティの地形を1体集める',2,{k:'u',n:1}],
  ['収集','U地形5体','Uレアリティの地形を5体集める',3,{k:'u',n:5}],
  ['収集','はじめての県完成証','1県分を完成させる（その県の全キャラを1種ずつ集める。装備中、その県のキャラ全員の能力5％アップ）',3,{k:'pf',n:1}],
  ['収集','5県完成','5県分を完成させる',3,{k:'pf',n:5}],
  ['収集','15県完成','15県分を完成させる',3,{k:'pf',n:15}],
  ['収集','30県完成','30県分を完成させる',3,{k:'pf',n:30}],
  ['収集','全国完成','47県すべてを完成させる',3,{k:'pf',n:47}]
];
// 県完成証47件（自動生成）
for(const pf of PREF){
  NEW_TITLES.push(['収集',pf+'完成証',pf+'の全キャラを1種ずつ集める（装備中、その県のキャラ全員の能力5％アップ）',3,{k:'p',p:pf}]);
}
const NEW_TITLES2=[
  ['戦い','誇りの戦士','称号を装備して25回勝つ',1,{k:'x',key:'titleWins',n:25}],
  ['戦い','称号戦士','称号を装備して100回勝つ',2,{k:'x',key:'titleWins',n:100}],
  ['戦い','野生の審判','野生の地形を200体倒す',2,{k:'s',key:'wild',n:200}],
  ['戦い','野生の頂点','野生の地形を800体倒す',3,{k:'s',key:'wild',n:800}],
  ['戦い','CPU連覇','CPU対戦に50回勝つ',2,{k:'s',key:'cpu',n:50}],
  ['戦い','必殺の神','必殺技を200回使う',3,{k:'s',key:'sp',n:200}],
  ['戦い','投げの神','ブーメランを5,000回投げる',3,{k:'s',key:'throws',n:5000}],
  ['戦い','命中の極み','500回命中させる',2,{k:'s',key:'hits',n:500}],
  ['戦い','回転の極み','スピンの連続ヒットを150回当てる',3,{k:'s',key:'spinhit',n:150}],
  ['戦い','無傷の証人','ダメージを受けずに10回勝つ',2,{k:'s',key:'nodmg',n:10}],
  ['戦い','無傷の王国','ダメージを受けずに50回勝つ',3,{k:'s',key:'nodmg',n:50}],
  ['育成','覚醒修行・10回','覚醒を合計10回する',2,{k:'uc',n:10}],
  ['育成','覚醒修行・50回','覚醒を合計50回する',3,{k:'uc',n:50}]
];
// 8d. TTへの追加（生成データ301件を先に、同名衝突ガードつき）
let ghxAdded=0;
const TITLE_IX={};
try{
  const gen=window.GHX_TITLES||[];
  for(const row of gen.map(r=>[r[0],r[1],r[2],r[3],r[4]]).concat(NEW_TITLES).concat(NEW_TITLES2)){
    const cat=row[0],n=row[1],d=row[2],rank=row[3],c=row[4];
    if(TT.some(t=>t.n===n))continue;
    T_(cat,n,d,rank,condFn(c));
    ghxAdded++;
  }
  for(let i=0;i<TT.length;i++){if(TITLE_IX[TT[i].n]==null)TITLE_IX[TT[i].n]=i;}
  console.info('ghx: 称号を'.concat(ghxAdded,'件追加（合計').concat(TT.length,'件）'));
}catch(e){console.warn('ghx: 称号追加の失敗',e)}
// 8e. 称号獲得の演出＋ランク別報酬（かけら）
const banner=document.createElement('div');
banner.id='ghx-banner';
banner.style.cssText='position:fixed;top:18%;left:50%;transform:translateX(-50%) scale(.9);z-index:70;background:linear-gradient(#fff8e6,#ffe9b8);border:3px solid #b8860b;border-radius:16px;padding:16px 26px;color:#3b2a14;font-weight:800;text-align:center;opacity:0;transition:opacity .35s,transform .35s;pointer-events:none;max-width:86vw';
document.body.append(banner);
let bannerT=0;
function titleBanner(t,extra){
  const medal=['','🥉','🥈','🥇'][t.t]||'🏅';
  banner.innerHTML=medal+' 称号獲得！<br><span style="font-size:19px">'+esc(t.n)+'</span>'+(extra?'<br><small>'+esc(extra)+'</small>':'');
  banner.style.opacity='1';
  banner.style.transform='translateX(-50%) scale(1)';
  clearTimeout(bannerT);
  bannerT=setTimeout(()=>{banner.style.opacity='0';banner.style.transform='translateX(-50%) scale(.9)'},3000);
}
try{
  const oct=window.checkTitles;
  window.checkTitles=function(){
    const snap=TT.map((t,i)=>S.tt[i]?1:0);
    let r;
    try{r=oct.apply(this,arguments)}
    finally{
      try{
        let ch=0;
        TT.forEach((t,i)=>{
          if(!snap[i]&&S.tt[i]){
            ch=1;
            let extra='';
            if(t.t>=2){
              const k=t.t>=3?'SR':'R';
              S.sh[k]=(S.sh[k]|0)+1;
              extra=k+'のかけら +1';
            }
            add('titles',1);
            titleBanner(t,extra);
          }
        });
        if(ch){sv();upd();}
      }catch(e){}
    }
    return r;
  };
}catch(e){console.warn('ghx: checkTitlesラップの失敗',e)}
// 8f. 称号一覧の描画（カテゴリ順・効果表示つき）
try{
  const CATORDER=['旅','探検','収集','戦い','育成'];
  window.renderTitles=function(){
    const total=TT.filter(t=>!t.retired).length;
    const got=TT.filter((t,i)=>!t.retired&&S.tt[i]).length;
    $('tth').innerHTML='🏅 称号 <b>'+got+'/'+total+'</b>　装備中：<b>'+(eqTag()||'なし')+'</b><br><small>獲得した称号をタップで装備。バトルや名乗りに表示されます。実用効果付きの称号もあります。</small>';
    let h='';
    const cats=CATORDER.concat([...new Set(TT.map(t=>t.cat))].filter(c=>!CATORDER.includes(c)));
    for(const cat of cats){
      const idxs=[];
      TT.forEach((t,i)=>{if(!t.retired&&t.cat===cat)idxs.push(i)});
      if(!idxs.length)continue;
      h+='<div class=tcat>'+esc(cat)+'</div>';
      for(const i of idxs){
        const t=TT[i];
        const ok=S.tt[i];
        let c=0,m=1;
        try{const rr=t.f();c=rr[0];m=rr[1]||1;}catch(e){}
        const eq=S.eq===i;
        let eff='';
        if(EFF[t.n])eff=(EFF[t.n]==='taxi')?'🚕 タクシー運賃10％オフ':'🚌 バス運賃10％オフ';
        else if(/完成証$/.test(t.n))eff='💪 この県のキャラ全員 能力5％アップ';
        else if(ok&&/制覇$/.test(t.n)&&(window.GHX_TELE||{})[t.n])eff='⚡ '.concat((CAP[GHX_TELE[t.n]]||'県都'),'（',GHX_TELE[t.n],'県都）へ転送可能');
        h+='<div class="trw'+(ok?' ok':'')+(eq?' eq':'')+'" onclick="eqT('+i+')">'
          +'<span class=ti>'+(ok?['','🥉','🥈','🥇'][t.t]:'🔒')+'</span>'
          +'<div style="flex:1;min-width:0"><b>'+esc(t.n)+'</b><br><small>'+esc(t.d)+'</small>'
          +(eff?'<br><small style="color:#2a7a2a">'+eff+'</small>':'')
          +(t.u?'<br><small style="color:#a35a00">🪃解禁：'+TY[t.u].n+'</small>':'')
          +(ok?'':'<div class=hpb style="height:5px"><i style="background:#e8a33c;width:'+(Math.min(1,c/m)*100)+'%"></i></div>')
          +'</div><div class=tp>'+(ok?(eq?'装備中':'装備する'):(Math.min(c,m)+'/'+m))+'</div></div>';
      }
    }
    $('tlist').innerHTML=h;
  };
}catch(e){console.warn('ghx: renderTitles上書きの失敗',e)}
// 8g. 県完成証の5％効果（オンライン戦は対象外＝決定論シミュレーションを壊さない）
try{
  const certT=()=>{const m=/^(.+?)完成証$/.exec(eqTitleName());return m?m[1]:null};
  const certBuff=team=>{
    const pf=certT();
    if(!pf||!Array.isArray(team))return team;
    return team.map(x=>{
      try{
        const nm=x.pref||x.sname||x.name;
        const mp=prefOfName(nm)||prefOfName(x.sname)||prefOfName(x.name);
        if(mp!==pf)return x;
        return {...x,hp:Math.round(x.hp*1.05),atk:Math.round(x.atk*1.05),def:Math.round(x.def*1.05),spd:Math.round(x.spd*1.05)};
      }catch(e){return x}
    });
  };
  const seenTeams=new WeakSet();
  const oct2=window.cityTakeTeam;
  window.cityTakeTeam=function(team){
    const t2=oct2.apply(this,arguments);
    try{
      if(!seenTeams.has(t2)){seenTeams.add(t2);return certBuff(t2);}
    }catch(e){}
    return t2;
  };
  const orb=window.runBattle;
  window.runBattle=function(o){
    try{
      if(o&&o.kind!=='online'&&Array.isArray(o.pteam)&&!seenTeams.has(o.pteam)){
        seenTeams.add(o.pteam);
        o.pteam=certBuff(o.pteam);
      }
    }catch(e){}
    return orb.apply(this,arguments);
  };
}catch(e){console.warn('ghx: 完成証効果の失敗',e)}
// 8h. バトル統計（バトル数・オンライン戦・連勝・敗北・称号付き勝利）
try{
  const obs=window.battleStats;
  window.battleStats=function(g,win){
    const r=obs.apply(this,arguments);
    try{
      const o=g&&g.o;
      if(o&&!o.silent){
        add('battles');
        if(o.kind==='online')add('onlineB');
        if(win){D.st.streak=(D.st.streak|0)+1;if((D.st.streakBest|0)<(D.st.streak|0))D.st.streakBest=D.st.streak;}
        else{D.st.streak=0;add('losses');}
        if(win&&eqName())add('titleWins');
        saveSoon();
      }
    }catch(e){}
    return r;
  };
}catch(e){console.warn('ghx: battleStatsラップの失敗',e)}
// 8i. レベルアップ累計（lvUps 称号用）
try{
  const ogxp=window.giveTeamXp;
  window.giveTeamXp=function(x){
    let before=0;
    try{for(const n of S.team)before+=lvOf(n)|0;}catch(e){}
    const r=ogxp.apply(this,arguments);
    try{
      let after=0;
      for(const n of S.team)after+=lvOf(n)|0;
      if(after>before)add('lvUps',after-before);
    }catch(e){}
    return r;
  };
}catch(e){console.warn('ghx: giveTeamXpラップの失敗',e)}

// ---------- 9. UIボタンとメインルックフック ----------
const mov=document.createElement('div');
mov.id='ghx-mov';
mov.style.cssText='position:fixed;right:8px;bottom:120px;z-index:8;display:none;flex-direction:column;gap:6px';
document.body.append(mov);
const mkBtn=(id,txt,fn)=>{
  const b=document.createElement('button');
  b.className='btn';b.id=id;b.textContent=txt;
  b.style.cssText='font-size:13px;padding:8px 12px;text-align:left;white-space:nowrap';
  b.onclick=fn;
  mov.append(b);
  return b;
};
function nearHub(){
  const p=natPos();
  for(const h of HUBS){
    const P=stopXY(h);
    if(P&&Math.hypot(P[0]-p.x,P[1]-p.z)<20*RT)return h;
  }
  return null;
}
mkBtn('ghx-bus','🚌 バス',()=>{
  const h=nearHub();
  if(h)busMenu(h);
  else toast('バスのハブ（東京・新大阪・名古屋・仙台・博多）の最寄りで利用できます');
});
mkBtn('ghx-taxi','🚕 タクシー',()=>{taxiMenu()});
mkBtn('ghx-ft','⚡ 転送',()=>{fastTravelMenu()});
mkBtn('ghx-rs','🧭 ルート',()=>{add('routeSearch');saveSoon();routeSearch()});
const bBus=document.getElementById('ghx-bus');
function movUI(){
  const modalOpen=$('modal').style.display==='flex';
  const onMap=MODE==='map'&&!RIDE&&!window.TITLE&&!ENC&&!modalOpen
    &&!(window.ghTokyo23&&window.ghTokyo23.active)
    &&!(window.ghOsakaCity&&window.ghOsakaCity.active);
  mov.style.display=onMap?'flex':'none';
  stampBtn.style.display='none';
  if(!onMap)return;
  const h=nearHub();
  bBus.style.display=h?'block':'none';
  if(h)bBus.textContent='🚌 バス（'+h+'発）';
  const z=currentZone();
  const bTaxi=document.getElementById('ghx-taxi');
  bTaxi.style.display=(z&&!z.ward)?'block':'none';
}
function stampUI(){
  const p=natPos();
  nearFac=null;
  let bd=10;
  for(const f of FACILITIES){
    const d=Math.hypot(f.x-p.x,f.z-p.z);
    if(d<bd){bd=d;nearFac=f;}
  }
  if(nearFac&&$('modal').style.display!=='flex'){
    stampBtn.style.display='block';
    stampBtn.textContent='🏮 '+nearFac.name+'（'+nearFac.p+'スタンプ）';
  }
}
let okiT=0,wardT=0;
function visitTrack(){
  const n=performance.now();
  try{
    if(n-okiT>10000){
      okiT=n;
      const wardActive=(window.ghTokyo23&&window.ghTokyo23.active)||(window.ghOsakaCity&&window.ghOsakaCity.active);
      if(!wardActive&&typeof okiHere==='function'&&okiHere()){add('oki');saveSoon();}
    }
    if(n-wardT>3000){
      wardT=n;
      if(window.ghTokyo23&&window.ghTokyo23.active&&!D.flags.ward1){D.flags.ward1=1;add('ward');saveSoon();}
      if(window.ghOsakaCity&&window.ghOsakaCity.active&&!D.flags.ward2){D.flags.ward2=1;add('ward2');saveSoon();}
    }
  }catch(e){}
}
// 1秒ごとの追跡：県入場イベント／cityVisit（訪問済み市区町村数）／近傍の都市の訪問記録／
// かけら累計／湖入場数（lakeVisit 称号用）
let prefT=0;
function prefTrack(){
  const n=performance.now();
  if(n-prefT<1000)return;
  prefT=n;
  try{
    const w=whereP(WP.x,WP.z);
    if(w>=0){
      const pf=PREF[w];
      if(pf!==D.lastPref){D.lastPref=pf;D.vc[pf]=(D.vc[pf]|0)+1;saveSoon();}
    }
    let cv=0;
    for(const k in D.visited)if(CENT[k])cv++;
    if(cv!==(D.st.cityVisit|0)){D.st.cityVisit=cv;saveSoon();}
    for(const c of CITY_W){
      if(D.visited[c.n])continue;
      if(Math.hypot(c.x-WP.x,c.z-WP.z)<15*RT){D.visited[c.n]=1;saveSoon();}
    }
    let cur=0;
    for(const k of ['N','R','SR','SSR'])cur+=(S.sh[k]|0);
    if(cur>(D.fragsLast|0)){D.st.frags=(D.st.frags|0)+(cur-(D.fragsLast|0));saveSoon();}
    D.fragsLast=cur;
    let lk=null;
    if(typeof inLake==='function'){try{lk=inLake(WP.x,WP.z)}catch(e){}}
    if(lk){if(lk!==D.lastLake){D.lastLake=lk;add('lakeSeen');}}
    else if(D.lastLake){D.lastLake=null;}
  }catch(e){}
}
let uiTick=0;
try{
  const owt=window.worldTick;
  window.worldTick=function(dt,t){
    const walking=!(RIDE||ENC||window.TITLE);
    const f=walking?moveFactor():1;
    let r;
    try{r=owt.call(this,dt*f,t)}
    finally{
      try{
        const busy=$('modal').style.display==='flex'||(document.getElementById('tut')&&document.getElementById('tut').classList.contains('on'));
        if(MODE!=='map'){
          try{if(wxBPts)wxBPts.visible=snowPts.visible=petalPts.visible=leafPts.visible=false;}catch(e){}
        }
        if(MODE==='map'&&!window.TITLE&&!busy){
          weatherVisuals(dt);
          const n=performance.now();
          if(n-townTick>600&&!RIDE){townTick=n;townManage();}
          if(n-uiTick>250){uiTick=n;movUI();stampUI();visitTrack();prefTrack();}
          const z=currentZone();
          const zn=z?z.name:null;
          if(zn!==curZone){
            curZone=zn;
            if(zn){
              showZoneBanner('🏙 専用エリア：'+zn+(z&&!z.ward?'（町丁が群れる・タクシー利用可）':''));
              if(D.zones[zn]===undefined){D.zones[zn]=z.ward?1:0;saveSoon();}
            }
          }
          if(!ENC&&!RIDE&&S.team.some(x=>S.own[x])){
            const p=natPos();
            for(const ent of townActive.values()){
              if(Math.hypot(ent.g.position.x-p.x,ent.g.position.z-p.z)<2.2){
                townBattle(ent);
                break;
              }
            }
          }
        }
      }catch(e){}
    }
    return r;
  };
}catch(e){console.warn('ghx: worldTickラップの失敗',e)}

// ---------- 10. 公開APIと完了 ----------
window.ghx={
  chargeShink:chargeShink,
  st:st,add:add,D:D,
  version:'ghx-v2',
  titlesAdded:ghxAdded,
  zones:()=>[...zonePos.keys()],
  facilities:()=>FACILITIES.map(f=>f.name)
};
console.info('ghx: 設計書統合レイヤー読み込み完了（エリア10倍・町丁・バス・タクシー・称号拡張'.concat(ghxAdded,'件）・昼夜天候・施設47・制覇フラグ）'));
}catch(e){
  console.error('ghx: 読み込み失敗',e);
  try{if(window.GAS2_BOOT)GAS2_BOOT.fail(e)}catch(_){}
}
});