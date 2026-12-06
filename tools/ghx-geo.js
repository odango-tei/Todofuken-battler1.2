/*GHX-GEO-V1*/
// ============================================================
// ghx-geo — 実際の地形（標高・河川・国道・有料高速道路）＋100倍マップ
//   extras の末尾（ghx の後）に追記され、最後に実行される。
//   既存コードの変更は ghx-build.py が行う WS（マップ面積100倍）だけ。
//   ・標高：実在の山岳（緯度経度・標高）から山体メッシュを作り、山脈は
//     稜線に沿って点を補間して作る。山の上はプレイヤーも登る（高さが変わる）。
//   ・河川：実在の主要河川の流路を青いリボンで描く。川に入ると移動が遅い。
//   ・国道：実在の国道を都市（市区町村の重心）経由で結ぶ。走路は移動が速い。
//   ・高速道路：高架（橋脚・側壁・中央線・接地影）で立体的に描く。
//     有料かつ「車」の所持が必須。通行料はコイン。
//   ・地図は面積100倍（旧版比）。ホイール／ピンチ／±ボタンで拡大縮小できる。
// ============================================================
(()=>{
'use strict';
try{
if(window.__GHXGEO)return;window.__GHXGEO=1;
const T=window.THREE;
if(!T||typeof WG==='undefined'||typeof WP==='undefined')return;

// ---------- 0. 座標・スケール ----------
const DEGX=23.4*WS;                 // 経度1度あたりのワールド単位
const DEGZ=30*WS;                   // 緯度1度あたりのワールド単位
const wpos=(lo,la)=>[(lo-139)*DEGX,-(la-36)*DEGZ];
const UKM=30*WS/110.57;             // 1km あたりのワールド単位
const S1=WS/(3.5*Math.sqrt(100));  // ワールド縮尺の基準比（今の縮尺で1）
const HU=m=>m/3776*70*S1;           // 実標高(m) → 見た目の高さ
const cpOf=n=>{const p=CENT[n];return p?[p[0]/10*WS,-p[1]/10*WS]:null;};

// ---------- 1. 実在の山岳 [名前, 経度, 緯度, 標高m, 半径km] ----------
const PEAKS=[
['富士山',138.7274,35.3606,3776,15],
['北岳',138.2386,35.6745,3193,8],
['奥穂高岳',137.6476,36.2892,3190,9],
['槍ヶ岳',137.6475,36.3419,3180,7],
['赤石岳',138.1639,35.4603,3120,7],
['間ノ岳',138.2281,35.6461,3189,6],
['塩見岳',138.1831,35.5739,3047,6],
['仙丈ヶ岳',138.1833,35.7200,3033,6],
['御嶽山',137.4803,35.8928,3067,8],
['乗鞍岳',137.5539,36.1064,3026,7],
['立山',137.6197,36.5753,3015,8],
['八ヶ岳(赤岳)',138.3703,35.9706,2899,7],
['白山',136.7714,36.1553,2702,8],
['金峰山',138.6300,35.8700,2599,6],
['浅間山',138.5231,36.4064,2568,7],
['男体山',139.4922,36.7656,2486,6],
['燧ヶ岳',139.2836,36.9553,2356,5],
['旭岳(大雪山)',142.8542,43.6636,2291,9],
['十勝岳',142.6864,43.4183,2077,7],
['トムラウシ山',142.7000,43.2000,2141,6],
['幌尻岳(日高)',142.7000,42.5000,2052,7],
['鳥海山',140.0489,39.0994,2236,8],
['岩手山',141.0011,39.8531,2038,8],
['吾妻山',140.1500,37.7200,2035,6],
['月山',140.0272,38.5486,1984,7],
['谷川岳',138.9294,36.8358,1977,5],
['剣山',134.0639,33.8533,1955,6],
['石鎚山',133.1150,33.7669,1982,6],
['早池峰山',141.4858,39.5583,1914,5],
['八経ヶ岳',135.9050,34.1747,1915,6],
['那須岳',139.9631,37.1239,1915,6],
['蔵王山',140.4400,38.1444,1841,7],
['磐梯山',140.0725,37.6006,1816,5],
['久住山',131.2400,33.0800,1787,6],
['祖母山',131.3300,32.9300,1756,5],
['大山',133.5453,35.3711,1729,6],
['利尻山',141.2419,45.1783,1721,5],
['霧島山',130.8614,31.9344,1700,6],
['大台ヶ原山',136.1000,34.1833,1695,5],
['羅臼岳',145.1231,44.0769,1661,6],
['岩木山',140.3033,40.6556,1625,5],
['八甲田山',140.8794,40.6561,1585,6],
['阿蘇山',131.1042,32.8844,1592,9],
['丹沢山',139.1500,35.4500,1567,5],
['雌阿寒岳',144.0089,43.3861,1499,5],
['恐羅漢山',132.2800,34.5500,1346,5],
['三瓶山',132.6219,35.1458,1126,4],
['桜島',130.6592,31.5858,1117,4],
['開聞岳',130.5281,31.1806,924,4],
['筑波山',140.1000,36.2200,877,3],
];

// ---------- 2. 山脈・高地（稜線を結ぶ） [名前, [[経度,緯度]...], 標高m, 半径km] ----------
const RIDGES=[
['日高山脈',[[142.55,42.20],[142.75,42.60],[142.85,43.00]],1900,7],
['北海道中央高地',[[142.30,43.00],[142.70,43.45],[143.00,43.70]],1800,8],
['北アルプス',[[137.62,36.15],[137.68,36.35],[137.72,36.55],[137.80,36.70]],2950,7],
['南アルプス',[[138.15,35.40],[138.18,35.60],[138.22,35.80],[138.28,35.95]],3050,7],
['中央アルプス',[[137.72,35.70],[137.78,35.90],[137.82,36.05]],2800,6],
['関東山地',[[138.55,35.90],[138.85,35.95],[139.10,36.00]],1700,7],
['越後山脈',[[139.00,36.60],[139.25,37.00],[139.45,37.40]],1700,7],
['奥羽山脈',[[140.70,40.45],[140.45,39.80],[140.25,39.00],[140.05,38.40],[139.95,37.90],[139.90,37.40]],1550,7],
['出羽山地',[[140.10,39.00],[140.35,39.70],[140.50,40.30]],900,7],
['北上高地',[[141.40,38.80],[141.55,39.40],[141.60,40.00]],1000,7],
['阿武隈高地',[[140.50,37.00],[140.75,37.50],[140.90,37.90]],800,6],
['紀伊山地',[[135.60,33.90],[135.85,34.05],[136.10,34.15]],1600,6],
['中国山地',[[132.30,34.55],[133.10,34.90],[134.00,35.10],[134.60,35.20]],1000,7],
['四国山地',[[132.80,33.45],[133.30,33.60],[133.80,33.80],[134.20,33.85]],1600,7],
['九州山地',[[130.90,32.30],[131.10,32.70],[131.35,33.10]],1400,7],
['筑紫山地',[[130.35,33.30],[130.70,33.40],[131.00,33.35]],800,6],
];

// ---------- 3. 主要河川 [名前, [[経度,緯度]...]] ----------
const RIVERS=[
['石狩川',[[142.85,43.60],[142.55,43.55],[142.37,43.77],[142.05,43.72],[141.90,43.56],[141.62,43.24],[141.55,43.16]]],
['天塩川',[[142.10,44.35],[142.00,44.10],[141.90,43.90],[141.78,43.72],[141.72,43.45],[141.75,43.18]]],
['十勝川',[[143.30,43.30],[143.00,43.10],[142.70,42.95],[142.40,42.92],[142.10,42.88]]],
['北上川',[[141.12,39.72],[141.15,39.30],[141.20,38.95],[141.10,38.60],[141.00,38.30]]],
['最上川',[[140.30,38.15],[140.20,38.30],[140.05,38.50],[139.95,38.70],[139.85,38.90],[139.80,38.96]]],
['阿武隈川',[[140.30,37.40],[140.40,37.80],[140.60,38.20],[140.85,38.40]]],
['雄物川',[[140.60,39.40],[140.52,39.55],[140.45,39.72]]],
['信濃川',[[138.35,36.55],[138.22,36.70],[138.15,36.90],[138.25,37.05],[138.45,37.25],[138.60,37.42],[138.75,37.60],[138.95,37.80],[139.06,37.91]]],
['阿賀野川',[[139.90,37.40],[139.60,37.55],[139.40,37.70],[139.20,37.85],[139.05,37.95]]],
['利根川',[[138.95,36.80],[139.00,36.55],[139.06,36.39],[139.19,36.32],[139.30,36.20],[139.48,36.13],[139.66,36.08],[139.85,35.95],[139.95,35.80],[140.20,35.85],[140.55,35.80],[140.86,35.72]]],
['荒川',[[138.90,35.99],[139.20,36.12],[139.39,36.15],[139.48,35.93],[139.65,35.86],[139.79,35.68]]],
['那珂川',[[140.10,36.90],[140.20,36.70],[140.40,36.50],[140.55,36.35]]],
['鬼怒川',[[139.60,36.90],[139.75,36.65],[139.90,36.45],[140.00,36.25]]],
['天竜川',[[138.10,35.95],[137.98,35.72],[137.88,35.50],[137.82,35.10],[137.76,34.70]]],
['富士川',[[138.55,35.70],[138.52,35.50],[138.50,35.30],[138.56,35.10]]],
['木曽川',[[137.60,35.90],[137.50,35.55],[137.05,35.45],[136.88,35.32],[136.72,35.12]]],
['揖斐川',[[136.40,35.60],[136.50,35.40],[136.62,35.20],[136.69,35.08]]],
['神通川',[[137.30,36.20],[137.22,36.40],[137.16,36.60],[137.20,36.75]]],
['九頭竜川',[[136.70,36.10],[136.45,36.10],[136.22,36.09]]],
['淀川',[[135.80,35.00],[135.72,34.88],[135.62,34.80],[135.50,34.70],[135.42,34.65]]],
['大和川',[[135.82,34.55],[135.62,34.60],[135.46,34.62]]],
['太田川',[[132.32,34.62],[132.42,34.50],[132.46,34.40]]],
['江の川',[[133.00,34.80],[132.75,34.85],[132.55,34.95]]],
['吉野川',[[133.60,33.85],[133.75,33.92],[134.05,34.02],[134.30,34.05],[134.55,34.07],[134.66,34.08]]],
['四万十川',[[132.92,33.30],[132.96,33.10],[132.99,32.95]]],
['筑後川',[[131.00,33.05],[130.85,33.25],[130.62,33.30],[130.42,33.25],[130.25,33.18]]],
['球磨川',[[130.90,32.40],[130.72,32.32],[130.60,32.20]]],
];

// ---------- 4. 国道（経由する市区町村名） ----------
const NATR=[
['国道1号',['千代田区','横浜市','藤沢市','小田原市','三島市','沼津市','富士市','静岡市','掛川市','磐田市','浜松市','豊橋市','岡崎市','名古屋市','四日市市','桑名市','彦根市','大津市','京都市','大阪市']],
['国道2号',['大阪市','神戸市','姫路市','岡山市','広島市','下関市','福岡市']],
['国道3号',['福岡市','熊本市','鹿児島市']],
['国道4号',['千代田区','さいたま市','宇都宮市','郡山市','福島市','仙台市','盛岡市','青森市']],
['国道5号',['函館市','札幌市','旭川市']],
['国道6号',['千代田区','水戸市','いわき市','仙台市']],
['国道7号',['新潟市','秋田市','青森市']],
['国道8号',['新潟市','金沢市','福井市','大津市']],
['国道9号',['京都市','鳥取市','松江市','山口市','下関市']],
['国道10号',['福岡市','大分市','宮崎市','鹿児島市']],
['国道11号',['徳島市','高松市','松山市']],
['国道12号',['札幌市','旭川市']],
['国道13号',['福島市','山形市','秋田市']],
['国道14号',['千代田区','千葉市']],
['国道15号',['千代田区','川崎市','横浜市']],
['国道16号',['千葉市','さいたま市','八王子市','横浜市']],
['国道17号',['千代田区','さいたま市','高崎市','前橋市','長野市','新潟市']],
['国道18号',['高崎市','長野市','上越市']],
['国道19号',['名古屋市','岐阜市','長野市']],
['国道20号',['千代田区','八王子市','甲府市','長野市']],
['国道21号',['岐阜市','米原市']],
['国道22号',['名古屋市','岐阜市']],
['国道23号',['名古屋市','四日市市','津市']],
['国道24号',['京都市','奈良市','和歌山市']],
['国道25号',['名古屋市','四日市市','奈良市','大阪市']],
['国道26号',['大阪市','和歌山市']],
['国道27号',['京都市','福井市']],
['国道28号',['神戸市','徳島市']],
['国道29号',['姫路市','鳥取市']],
['国道30号',['岡山市','高松市']],
['国道32号',['高知市','高松市']],
['国道33号',['松山市','高知市']],
['国道34号',['佐賀市','長崎市']],
['国道36号',['札幌市','室蘭市']],
['国道38号',['帯広市','釧路市']],
['国道39号',['旭川市','北見市']],
['国道40号',['旭川市','稚内市']],
['国道41号',['名古屋市','富山市']],
['国道42号',['浜松市','豊橋市','津市','和歌山市']],
['国道43号',['大阪市','神戸市']],
['国道44号',['釧路市','根室市']],
['国道45号',['仙台市','青森市']],
['国道46号',['盛岡市','秋田市']],
['国道47号',['仙台市','山形市']],
['国道50号',['前橋市','宇都宮市','水戸市']],
['国道51号',['千葉市','水戸市']],
['国道53号',['岡山市','鳥取市']],
['国道54号',['広島市','松江市']],
['国道55号',['徳島市','高知市']],
['国道56号',['高知市','松山市']],
['国道57号',['熊本市','大分市','長崎市']],
];

// ---------- 5. 高速道路 [名前, 経由市区町村, 通行料] ----------
const EXPR=[
['東名高速',['千代田区','横浜市','静岡市','浜松市','豊橋市','名古屋市'],400],
['新東名高速',['横浜市','沼津市','静岡市','浜松市','豊田市','名古屋市'],450],
['名神高速',['名古屋市','彦根市','大津市','京都市','大阪市'],350],
['中央道',['八王子市','甲府市','岡崎市','名古屋市'],500],
['東北道',['千代田区','さいたま市','宇都宮市','郡山市','福島市','仙台市','盛岡市','青森市'],700],
['関越道',['千代田区','高崎市','長野市','新潟市'],450],
['上信越道',['高崎市','長野市','上越市'],300],
['北陸道',['新潟市','富山市','金沢市','福井市'],500],
['常磐道',['千代田区','水戸市','いわき市','仙台市'],400],
['山陽道',['神戸市','姫路市','岡山市','広島市','下関市','福岡市'],600],
['中国道',['大阪市','神戸市','岡山市','広島市','下関市'],550],
['九州道',['福岡市','熊本市','鹿児島市'],450],
['長崎道',['福岡市','佐賀市','長崎市'],250],
['大分道',['福岡市','大分市'],300],
['道央道',['函館市','札幌市','旭川市'],400],
];

const Y_GROUND=0.80, Y_DECK=2.60, W_RIVER=2.6, W_ROAD=1.5, W_EXP=2.1;

// ---------- 6. 標高モデル ----------
const MTN=[];
function addMountain(x,z,r,h,elev){
  if(!(r>0.2)||!(h>0.4))return;
  MTN.push({x,z,r,h,y:0.55,s:(Math.abs(Math.sin(x*0.013+z*0.007))*7)%6.28,
            e:elev,snow:Math.max(0,Math.min(1,(elev-1600)/2200))});
}
for(const p of PEAKS){const q=wpos(p[1],p[2]);addMountain(q[0],q[1],p[4]*UKM,HU(p[3]),p[3]);}
for(const R of RIDGES){
  const pts=R[1],ev=R[2],rk=R[3];
  for(let i=0;i<pts.length-1;i++){
    const a=wpos(pts[i][0],pts[i][1]),b=wpos(pts[i+1][0],pts[i+1][1]);
    const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const n=Math.max(3,Math.round(d/(20*UKM)));
    for(let k=0;k<n;k++){
      const t=k/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
      const w=0.62+0.38*Math.abs(Math.sin((i*7+k)*1.31));
      addMountain(x,z,rk*UKM*(0.75+0.45*w),HU(ev*w),ev*w);
    }
  }
}
function mhAt(x,z){
  let h=0,m=0;
  for(let i=0;i<MTN.length;i++){
    const p=MTN[i],dx=x-p.x,dz=z-p.z;
    if(dx>p.r||dx<-p.r||dz>p.r||dz<-p.r)continue;
    const d=Math.sqrt(dx*dx+dz*dz);
    if(d>=p.r)continue;
    const t=1-d/p.r,v=p.h*Math.pow(t,1.30);
    if(v>h){h=v;m=p.e*t;}
  }
  return {h:h,m:m};
}

// ---------- 7. メッシュ生成 ----------
const MPOS=[],MCOL=[],GPOS=[],GCOL=[];
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
function tri3(arr,cols,a,b,c,col){
  arr.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
  for(let i=0;i<3;i++)cols.push(col[0],col[1],col[2]);
}
function quad3(arr,cols,a,b,c,d,col){
  tri3(arr,cols,a,b,c,col);tri3(arr,cols,a,c,d,col);
}
function colAt(t,snow){
  const sl=0.92-0.5*snow;
  if(t>=sl){const u=Math.min(1,(t-sl)/Math.max(0.001,1-sl));return mix([0.56,0.56,0.58],[0.96,0.97,1.0],u);}
  return mix([0.24,0.42,0.22],[0.47,0.43,0.34],Math.min(1,t/sl));
}
for(const m of MTN){
  const AS=10,RS=4,rings=[];
  for(let k=0;k<RS;k++){
    const t=k/RS,ring=[];
    for(let i=0;i<AS;i++){
      const a=i/AS*Math.PI*2;
      const nz=1+0.17*Math.sin(a*3+m.s)+0.10*Math.sin(a*5+m.s*1.7)+0.05*Math.sin(a*8+m.s*0.7);
      const rad=m.r*Math.pow(1-t,1.12)*nz;
      ring.push([m.x+Math.cos(a)*rad,m.y+m.h*Math.pow(t,1.30),m.z+Math.sin(a)*rad]);
    }
    rings.push(ring);
  }
  for(let k=0;k<RS-1;k++){
    for(let i=0;i<AS;i++){
      const j=(i+1)%AS,c=colAt((k+0.5)/RS,m.snow);
      tri3(MPOS,MCOL,rings[k][i],rings[k][j],rings[k+1][j],c);
      tri3(MPOS,MCOL,rings[k][i],rings[k+1][j],rings[k+1][i],c);
    }
  }
  const top=rings[RS-1],apex=[m.x,m.y+m.h,m.z],ct=colAt(1,m.snow);
  for(let i=0;i<AS;i++){const j=(i+1)%AS;tri3(MPOS,MCOL,top[i],top[j],apex,ct);}
}

function ribbon(pts,w,yoff,col,shift){
  const sh=shift||0;
  for(let i=0;i<pts.length-1;i++){
    const a=pts[i],b=pts[i+1];
    let dx=b[0]-a[0],dz=b[1]-a[1];
    const L=Math.hypot(dx,dz);if(L<1e-6)continue;
    dx/=L;dz/=L;
    const nx=-dz*w,nz=dx*w;
    const y0=(typeof yoff==='function'?yoff(i):yoff),y1=(typeof yoff==='function'?yoff(i+1):yoff);
    quad3(GPOS,GCOL,
      [a[0]+nx+sh,y0,a[1]+nz+sh],[a[0]-nx+sh,y0,a[1]-nz+sh],
      [b[0]-nx+sh,y1,b[1]-nz+sh],[b[0]+nx+sh,y1,b[1]+nz+sh],col);
  }
}
function walls(pts,w,y0f,y1f,col){
  for(let i=0;i<pts.length-1;i++){
    const a=pts[i],b=pts[i+1];
    let dx=b[0]-a[0],dz=b[1]-a[1];
    const L=Math.hypot(dx,dz);if(L<1e-6)continue;
    dx/=L;dz/=L;
    const nx=-dz*w,nz=dx*w;
    const a0=y0f(i),b0=y0f(i+1),a1=y1f(i),b1=y1f(i+1);
    const A=[a[0]+nx,a[1]+nz],B=[b[0]+nx,b[1]+nz];
    const C=[a[0]-nx,a[1]-nz],D=[b[0]-nx,b[1]-nz];
    quad3(GPOS,GCOL,[A[0],a0,A[1]],[B[0],b0,B[1]],[B[0],b1,B[1]],[A[0],a1,A[1]],col);
    quad3(GPOS,GCOL,[D[0],a0,D[1]],[C[0],b0,C[1]],[C[0],b1,C[1]],[D[0],a1,D[1]],col);
  }
}

// ---------- 8. 河川 ----------
const RIVER_W=[];
for(const R of RIVERS){
  const P=R[1].map(p=>wpos(p[0],p[1]));
  RIVER_W.push({n:R[0],P:P});
  ribbon(P,W_RIVER,Y_GROUND+0.01,[0.28,0.60,0.86]);
  ribbon(P,W_RIVER*0.55,Y_GROUND+0.02,[0.42,0.72,0.93]);
}

// ---------- 9. 国道 ----------
const ROAD_W=[];
for(const R of NATR){
  const P=[];
  for(const n of R[1]){const p=cpOf(n);if(p)P.push(p);}
  if(P.length<2)continue;
  ROAD_W.push({n:R[0],P:P});
  ribbon(P,W_ROAD,Y_GROUND+0.02,[0.62,0.35,0.10]);
  ribbon(P,W_ROAD*0.72,Y_GROUND+0.03,[0.95,0.68,0.28]);
  ribbon(P,W_ROAD*0.10,Y_GROUND+0.04,[1.0,0.96,0.85]);
}

// ---------- 10. 高速道路（立体） ----------
const EXP_W=[];
for(const E of EXPR){
  const P=[];
  for(const n of E[1]){const p=cpOf(n);if(p)P.push(p);}
  if(P.length<2)continue;
  const exp={n:E[0],P:P,toll:E[2]};
  EXP_W.push(exp);
  const ramp=i=>{
    const a=P[Math.min(Math.max(i,0),P.length-1)];
    const d1=Math.hypot(P[0][0]-a[0],P[0][1]-a[1]);
    const d2=Math.hypot(P[P.length-1][0]-a[0],P[P.length-1][1]-a[1]);
    const d=Math.min(d1,d2),R=36*UKM;
    const k=d>=R?1:Math.max(0.06,d/R);
    return 0.7+(Y_DECK-0.7)*k;
  };
  ribbon(P,W_EXP+1.2,0.73,[0.07,0.10,0.13],2.4);        // 接地影
  ribbon(P,W_EXP,ramp,[0.30,0.34,0.39]);                  // 路盤
  ribbon(P,W_EXP*0.88,ramp,[0.46,0.50,0.55]);             // アスファルト
  ribbon(P,W_EXP*0.08,i=>ramp(i)+0.03,[0.96,0.96,0.90]);  // 中央線
  walls(P,W_EXP,i=>ramp(i),i=>ramp(i)+0.6,[0.20,0.23,0.27]); // 側壁
  for(let i=0;i<P.length-1;i++){
    const a=P[i],b=P[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const n=Math.max(2,Math.round(L/(22*UKM)));
    for(let k=0;k<n;k++){
      const t=k/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t,top=ramp(i),w=0.55;
      const px=[[x-w,z-w],[x+w,z-w],[x+w,z+w],[x-w,z+w]];
      for(let q=0;q<4;q++){
        const p1=px[q],p2=px[(q+1)%4];
        quad3(GPOS,GCOL,[p1[0],0.6,p1[1]],[p2[0],0.6,p2[1]],[p2[0],top,p2[1]],[p1[0],top,p1[1]],[0.38,0.41,0.45]);
      }
    }
  }
}

// ---------- 11. シーンへ追加 ----------
const ggeo=new T.BufferGeometry();
ggeo.setAttribute('position',new T.Float32BufferAttribute(MPOS,3));
ggeo.setAttribute('color',new T.Float32BufferAttribute(MCOL,3));
ggeo.computeVertexNormals();
WG.add(new T.Mesh(ggeo,new T.MeshStandardMaterial({vertexColors:true,roughness:.92,metalness:0,flatShading:true})));

const rgeo=new T.BufferGeometry();
rgeo.setAttribute('position',new T.Float32BufferAttribute(GPOS,3));
rgeo.setAttribute('color',new T.Float32BufferAttribute(GCOL,3));
rgeo.computeVertexNormals();
WG.add(new T.Mesh(rgeo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})));

// 名前ラベル
const GLABELS=[];
function addLabel(txt,x,z,y,w){
  try{
    const s=label(txt,w);
    s.position.set(x,y,z);
    WG.add(s);
    GLABELS.push({s:s,w:w});
  }catch(e){}
}
for(const p of PEAKS){
  if(p[3]<2900)continue;
  const q=wpos(p[1],p[2]);
  addLabel(p[0]+' '+p[3]+'m',q[0],q[1],HU(p[3])+2.4,6);
}
for(const e of EXP_W){
  const mid=e.P[Math.floor(e.P.length/2)];
  addLabel(e.n+'（有料'+e.toll+'コイン）',mid[0],mid[1],Y_DECK+4,9);
}

// ---------- 11.5 車販売店（国道沿い） ----------
const SHOP_DATA=[
['札幌','国道36号','札幌市'],['仙台','国道4号','仙台市'],['さいたま','国道17号','さいたま市'],
['千葉','国道14号','千葉市'],['東京','国道1号','千代田区'],['横浜','国道15号','横浜市'],
['静岡','国道1号','静岡市'],['名古屋','国道19号','名古屋市'],['金沢','国道8号','金沢市'],
['京都','国道24号','京都市'],['大阪','国道2号','大阪市'],['岡山','国道2号','岡山市'],
['広島','国道2号','広島市'],['松山','国道11号','松山市'],['福岡','国道3号','福岡市'],
['熊本','国道3号','熊本市'],['鹿児島','国道3号','鹿児島市'],
];
const SHOPS=[];
{
  const bodyGeo=new T.BoxGeometry(3.4,1.8,3.4);
  const bodyMat=new T.MeshStandardMaterial({color:0xe9e3d3,roughness:.9});
  const roofGeo=new T.BoxGeometry(4.0,0.5,4.0);
  const roofMat=new T.MeshStandardMaterial({color:0x8f3b31,roughness:.85});
  const yardGeo=new T.PlaneGeometry(9,9);
  const yardMat=new T.MeshBasicMaterial({color:0x8c8c86,side:T.DoubleSide});
  for(const D of SHOP_DATA){
    const p=cpOf(D[2]);if(!p)continue;
    const x=p[0]+7,z=p[1]+7;
    const g=new T.Group();
    const yard=new T.Mesh(yardGeo,yardMat);yard.rotation.x=-Math.PI/2;yard.position.set(0,0.78,0);g.add(yard);
    const b=new T.Mesh(bodyGeo,bodyMat);b.position.set(0,1.68,0);g.add(b);
    const r=new T.Mesh(roofGeo,roofMat);r.position.set(0,2.82,0);g.add(r);
    g.position.set(x,0.66,z);
    WG.add(g);
    addLabel(D[0]+'自動車販売店',x,z,6.0,8);
    SHOPS.push({n:D[0]+'自動車販売店',road:D[1],city:D[2],x:x,z:z});
  }
}

// ---------- 12. 当たり判定 ----------
function segDist2(px,pz,ax,az,bx,bz){
  const vx=bx-ax,vz=bz-az,wx=px-ax,wz=pz-az,L2=vx*vx+vz*vz;
  let t=L2>0?(wx*vx+wz*vz)/L2:0;
  t=Math.max(0,Math.min(1,t));
  const dx=px-(ax+vx*t),dz=pz-(az+vz*t);
  return dx*dx+dz*dz;
}
function nearest(list,px,pz,tol){
  let best=null,bd=tol*tol;
  for(let k=0;k<list.length;k++){
    const P=list[k].P;
    for(let i=0;i<P.length-1;i++){
      const d=segDist2(px,pz,P[i][0],P[i][1],P[i+1][0],P[i+1][1]);
      if(d<bd){bd=d;best=list[k];}
    }
  }
  return best;
}
const expAt=(x,z)=>nearest(EXP_W,x,z,2.6);
const roadAt=(x,z)=>nearest(ROAD_W,x,z,1.9);
const riverAt=(x,z)=>nearest(RIVER_W,x,z,2.2);

// ---------- 13. 状態 ----------
const KEY='gh_geo_v1';
function loadGeo(){
  try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return v&&typeof v==='object'?v:{};}catch(e){return {};}
}
const GS=loadGeo();
const saveGeo=()=>{try{localStorage.setItem(KEY,JSON.stringify(GS));}catch(e){}};
const carOwned=()=>!!GS.car;
const PRICE=20000;

// ---------- 14. 拡大縮小と操作パネル ----------
let zoom=Math.max(0.6,Math.min(8,Number(GS.zoom)||1));
let zoomT=zoom;
let pyNow=0.66;
try{cam.near=0.5;if(!(cam.far>12000)){cam.far=16000;}cam.updateProjectionMatrix();}catch(e){}
function applyZoom(){
  try{
    cam.position.set(WP.x,15*zoomT+pyNow*0.5,WP.z+11*zoomT);
    cam.lookAt(WP.x,pyNow*0.5,WP.z);
    cam.updateProjectionMatrix();
    for(let i=0;i<GLABELS.length;i++){
      const L=GLABELS[i],k=0.55+0.45*zoomT;
      L.s.scale.set(L.w*k,L.w*k/4,1);
    }
  }catch(e){}
}

const ctrl=document.createElement('div');
ctrl.id='gex-ctrl';
ctrl.style.cssText='position:fixed;right:8px;bottom:170px;z-index:40;display:flex;flex-direction:column;gap:6px';
document.body.appendChild(ctrl);
function mkBtn(txt,onclick,title){
  const b=document.createElement('button');
  b.className='btn';
  b.textContent=txt;
  if(title)b.title=title;
  b.style.cssText='min-width:46px;min-height:42px;padding:6px 10px;border-radius:10px;border:2px solid #537b8e;background:#fff7e8;color:#254f65;font:700 14px system-ui;cursor:pointer';
  b.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();onclick();},{passive:false});
  ctrl.appendChild(b);
  return b;
}
mkBtn('+',()=>{zoom=Math.min(8,zoom*1.25);GS.zoom=zoom;saveGeo();},'拡大');
mkBtn('-',()=>{zoom=Math.max(0.6,zoom/1.25);GS.zoom=zoom;saveGeo();},'縮小');
mkBtn('1x',()=>{zoom=1;GS.zoom=1;saveGeo();},'標準の大きさ');

const hud=document.createElement('div');
hud.id='gex-hud';
hud.style.cssText='position:fixed;left:8px;bottom:110px;z-index:8;background:rgba(22,32,44,.82);color:#eef5ff;font:700 12px/1.5 system-ui;padding:6px 10px;border-radius:10px;pointer-events:none;max-width:54vw';
document.body.appendChild(hud);

// 販売店の案内パネル（店の前に立ったときだけ出る）
const shopPanel=document.createElement('div');
shopPanel.id='gex-shop';
shopPanel.style.cssText='position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:45;display:none;background:#f6f1e2;border:2px solid #6b7d6a;border-radius:12px;padding:10px 14px;color:#2c3f34;font:700 13px/1.6 system-ui;box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:88vw';
document.body.appendChild(shopPanel);
let shownShop=null;
function renderShop(shop){
  if(!shop){shopPanel.style.display='none';return;}
  shopPanel.textContent='';
  const t=document.createElement('div');
  t.textContent=shop.n+'（'+shop.road+'沿い）';
  t.style.cssText='font:800 14px system-ui;margin-bottom:2px';
  shopPanel.appendChild(t);
  const info=document.createElement('div');
  info.style.cssText='font:400 12px system-ui;color:#4b5f52;margin-bottom:6px';
  if(carOwned())info.textContent='車はすでに所持しています。';
  else info.textContent='車両価格 '+PRICE+'コイン（所持 '+(S.coins|0)+'コイン）／高速道路は有料です';
  shopPanel.appendChild(info);
  if(!carOwned()){
    const buy=document.createElement('button');
    buy.className='btn';
    buy.textContent='車を購入する';
    buy.style.cssText='margin-right:8px;padding:8px 14px;border-radius:10px;border:2px solid #537b8e;background:#fff7e8;color:#254f65;font:700 13px system-ui';
    buy.addEventListener('click',ev=>{
      ev.preventDefault();ev.stopPropagation();
      if(carOwned())return;
      if((S.coins|0)<PRICE){toast('コインが足りません（'+PRICE+'コイン必要）');return;}
      S.coins-=PRICE;
      GS.car=1;saveGeo();
      try{sv();}catch(e){}
      try{toast('車を購入しました。高速道路（有料）を使えます');}catch(e){}
      renderShop(shop);
    },{passive:false});
    shopPanel.appendChild(buy);
  }
  const close=document.createElement('button');
  close.className='btn';
  close.textContent='閉じる';
  close.style.cssText='padding:8px 14px;border-radius:10px;border:2px solid #9aa79a;background:#eae6da;color:#3c4a40;font:700 13px system-ui';
  close.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();showShop=null;shopPanel.style.display='none';},{passive:false});
  shopPanel.appendChild(close);
  shopPanel.style.display='block';
}
let showShop=null;

// ---------- 15. 入力（ホイール／ピンチ） ----------
window.addEventListener('wheel',ev=>{
  if(typeof MODE==='undefined'||MODE!=='map'||window.TITLE)return;
  const md=document.getElementById('modal');
  if(md&&md.style.display==='flex')return;
  ev.preventDefault();
  zoom=Math.max(0.6,Math.min(8,zoom*(ev.deltaY>0?1/1.12:1.12)));
  GS.zoom=zoom;saveGeo();
},{passive:false});
let pinch=0;
window.addEventListener('touchstart',ev=>{
  if(ev.touches.length===2)pinch=Math.hypot(ev.touches[0].clientX-ev.touches[1].clientX,ev.touches[0].clientY-ev.touches[1].clientY);
},{passive:true});
window.addEventListener('touchmove',ev=>{
  if(ev.touches.length===2&&pinch>0&&typeof MODE!=='undefined'&&MODE==='map'&&!window.TITLE){
    const d=Math.hypot(ev.touches[0].clientX-ev.touches[1].clientX,ev.touches[0].clientY-ev.touches[1].clientY);
    zoom=Math.max(0.6,Math.min(8,zoom*(d/pinch)));
    pinch=d;GS.zoom=zoom;saveGeo();
  }
},{passive:true});
window.addEventListener('touchend',()=>{pinch=0;},{passive:true});

// ---------- 16. 移動フック（地形の影響・高さ・販売店） ----------
const prevTick=window.worldTick;
let curExp=null;
window.worldTick=function(dt,t){
  if((typeof RIDE!=='undefined'&&RIDE)||window.TITLE)return prevTick.call(this,dt,t);
  const x0=WP.x,z0=WP.z;
  const ex=expAt(x0,z0);
  const rd=ex?null:roadAt(x0,z0);
  const rv=(ex||rd)?null:riverAt(x0,z0);
  const el=mhAt(x0,z0);
  let f=2.2;
  let onDeck=false;
  if(ex&&carOwned()){
    if(curExp!==ex.n){
      if((S.coins|0)>=ex.toll){
        S.coins-=ex.toll;curExp=ex.n;
        try{sv();}catch(e){}
        try{toast(ex.n+'に進入（通行料 '+ex.toll+'コイン）');}catch(e){}
      }else{
        try{toast(ex.n+'の通行料（'+ex.toll+'コイン）が足りません');}catch(e){}
      }
    }
    curExp=ex.n;
    f=2.2*3.4;
    onDeck=true;                       // 車があるときだけ高架の上を走る
  }else if(ex){
    curExp=null;                       // 車がなければ高架の下をそのまま通る
  }else{
    curExp=null;
    if(rd)f=2.2*1.35;
    else if(rv)f=2.2*0.75;
    else if(el.m>2400)f=2.2*0.6;
    else if(el.m>1200)f=2.2*0.78;
    else if(el.m>500)f=2.2*0.92;
  }
  const r=prevTick.call(this,dt*f,t);

  const h=mhAt(WP.x,WP.z);
  pyNow=0.66+h.h;
  if(onDeck&&expAt(WP.x,WP.z))pyNow=Math.max(pyNow,Y_DECK+0.1);
  try{if(pl)pl.position.y=pyNow;}catch(e){}
  applyZoom();

  // 販売店の案内
  let near=null;
  for(let i=0;i<SHOPS.length;i++){
    const sp=SHOPS[i];
    if(Math.abs(sp.x-WP.x)<6&&Math.abs(sp.z-WP.z)<6&&Math.hypot(sp.x-WP.x,sp.z-WP.z)<4.5){near=sp;break;}
  }
  if(near!==showShop){showShop=near;renderShop(near);}

  const tag=ex?(carOwned()?ex.n+'（走行中）':ex.n+'の下'):rd?rd.n:rv?rv.n+'（歩きにくい）':'';
  hud.textContent='標高 '+Math.round(h.m)+'m'+(tag?'　'+tag:'')+(carOwned()?'　車あり':'');
  const show=(typeof MODE!=='undefined'&&MODE==='map'&&!window.TITLE);
  if(ctrl.style.display!==(show?'flex':'none'))ctrl.style.display=show?'flex':'none';
  if(hud.style.display!==(show?'block':'none'))hud.style.display=show?'block':'none';
  if(!show&&shopPanel.style.display==='block')shopPanel.style.display='none';
  return r;
};

// ---------- 17. 初回のご案内 ----------
try{
  if(!GS.notified){
    GS.notified=1;saveGeo();
    setTimeout(()=>{try{toast('地形を追加しました（標高・河川・国道・立体高速道路）');}catch(e){}},3000);
  }
}catch(e){}

window.GHX_GEO={
  peaks:MTN,rivers:RIVER_W,roads:ROAD_W,expressways:EXP_W,
  addMountain:addMountain,mhAt:mhAt,
  zoom:()=>zoom,
  setZoom:v=>{zoom=Math.max(0.6,Math.min(8,v));GS.zoom=zoom;saveGeo();},
  shops:SHOPS,car:carOwned,buy:()=>{GS.car=1;saveGeo();}
};

}catch(e){console.warn('ghx-geo: 初期化に失敗',e);}
})();
