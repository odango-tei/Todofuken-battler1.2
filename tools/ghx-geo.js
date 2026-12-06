/*GHX-GEO-V1*/
// ============================================================
// ghx-geo : 実際の標高・河川・国道・立体高速道路
//   extras の末尾（ghx の後）に追記され、最後に実行される。
//   既存の移動・戦闘・カメラ・縮尺・セーブ形式は変更しない。
//   唯一の介入はプレイヤーの足元の高さ（地形に合わせる）だけ。
// ============================================================
(()=>{
'use strict';
try{
if(window.__GHXGEO)return;
const T=window.THREE;
if(!T||typeof WG==='undefined'||typeof WP==='undefined')return;
const D=window.GHX_GEO_DATA;
if(!D||!D.cal){console.warn('ghx-geo: 地形データがありません');return;}
function initGeo(){
if(window.__GHXGEO)return;
if(typeof LP==='undefined'||!LP||!LP.length){          // 陸地ポリゴン生成待ち
  window.__GHXGEO_TRIES=(window.__GHXGEO_TRIES||0)+1;
  if(window.__GHXGEO_TRIES<40)setTimeout(initGeo,500);
  return;
}
window.__GHXGEO=1;

// ---------- 0. 座標系 ----------
const S1=WS/10;                                    // 地図1単位 → ワールド単位
const K=WS/(3.5*Math.sqrt(10));                    // 地図の縮尺倍率（標準の面積比10倍 = 1）
const UKM=2.70*K;                                  // 1km → ワールド単位
const HK=Math.min(K,1.5);
const HVIS=m=>m*0.0016*HK;                         // 実標高(m) → ワールド高さ（カメラの高さに合わせて上限あり）
const BASE=0.44;                                   // 地形の基準面（既存の陸地板より下）
const PLATE=0.70;                                  // 道路などを陸地板より上に置く高さ
const GROUND=(h)=>Math.max(PLATE,BASE+HVIS(h));    // 地表の描画高さ

// 較正（3次多項式＋近傍残差補正）で 緯度経度 → 地図座標
const CX=D.cal.x,CZ=D.cal.z,KN=D.cal.knots;
const POW=(lo,la)=>[1,lo,la,lo*lo,lo*la,la*la,lo*lo*lo,lo*lo*la,lo*la*la,la*la*la];
function poly(k,lo,la){const b=POW(lo,la);let s=0;for(let i=0;i<10;i++)s+=k[i]*b[i];return s;}
function nearCorr(lo,la){
  const bi=[0,1,2,3,4],bd=[];
  for(let i=0;i<5;i++){const k=KN[i];bd.push((lo-k[0])**2+(la-k[1])**2);}
  for(let i=5;i<KN.length;i++){
    const k=KN[i],d=(lo-k[0])**2+(la-k[1])**2;
    let mi=0;for(let j=1;j<5;j++)if(bd[j]>bd[mi])mi=j;
    if(d<bd[mi]){bd[mi]=d;bi[mi]=i;}
  }
  let sw=0,su=0,sv=0;
  for(let i=0;i<5;i++){const k=KN[bi[i]],w=1/(bd[i]+0.02);sw+=w;su+=w*k[2];sv+=w*k[3];}
  return [su/sw,sv/sw];
}
function mapLL(lo,la){
  const c=nearCorr(lo,la);
  return [poly(CX,lo,la)+c[0],poly(CZ,lo,la)+c[1]];
}
const wpos=(lo,la)=>{const m=mapLL(lo,la);return [m[0]*S1,-m[1]*S1];};

// ---------- 1. 曲線化（Catmull-Rom） ----------
function smooth(pts,seg){
  if(pts.length<3)return pts.slice();
  const out=[],P=[pts[0]].concat(pts,[pts[pts.length-1]]);
  for(let i=1;i<P.length-2;i++){
    const p0=P[i-1],p1=P[i],p2=P[i+1],p3=P[i+2];
    for(let s=0;s<seg;s++){
      const t=s/seg,t2=t*t,t3=t2*t;
      out.push([
        0.5*(2*p1[0]+(-p0[0]+p2[0])*t+(2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2+(-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3),
        0.5*(2*p1[1]+(-p0[1]+p2[1])*t+(2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2+(-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)
      ]);
    }
  }
  out.push(P[P.length-2]);
  return out;
}

// ---------- 2. 陸地マスクと海岸距離 ----------
const TSBASE=(typeof LITE==='function'&&LITE())?9:5;
const TS=window.__GHXGEO_TS||TSBASE*K;             // 地形の解像度（ワールド単位・縮尺に追従）
let G=null;                                        // {x0,y0,nx,ny,mask,cm,coast,hf}
function buildGrid(){
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(const l of LP)for(const p of l.ps)for(const q of p){
    if(q[0]<x0)x0=q[0];if(q[0]>x1)x1=q[0];
    if(q[1]<y0)y0=q[1];if(q[1]>y1)y1=q[1];
  }
  x0-=TS*2;y0-=TS*2;x1+=TS*2;y1+=TS*2;
  const nx=Math.ceil((x1-x0)/TS),ny=Math.ceil((y1-y0)/TS);
  const cv=document.createElement('canvas');cv.width=nx;cv.height=ny;
  const cx=cv.getContext('2d');
  cx.fillStyle='#000';cx.fillRect(0,0,nx,ny);
  cx.fillStyle='#fff';
  for(const l of LP)for(const p of l.ps){
    cx.beginPath();
    p.forEach((q,i)=>{const X=(q[0]-x0)/TS,Y=(q[1]-y0)/TS;i?cx.lineTo(X,Y):cx.moveTo(X,Y);});
    cx.closePath();cx.fill();
  }
  const img=cx.getImageData(0,0,nx,ny).data;
  const mask=new Uint8Array(nx*ny);
  for(let i=0;i<nx*ny;i++)mask[i]=img[i*4]>110?1:0;

  // 海岸距離（BFS）
  const N=nx*ny,coast=new Int32Array(N).fill(1<<28),q=new Int32Array(N);
  let qh=0,qt=0;
  for(let k=0;k<N;k++)if(!mask[k]){coast[k]=0;q[qt++]=k;}
  while(qh<qt){
    const k=q[qh++],i=k%nx,j=(k/nx)|0,d=coast[k]+1;
    if(i>0&&coast[k-1]>d){coast[k-1]=d;q[qt++]=k-1;}
    if(i<nx-1&&coast[k+1]>d){coast[k+1]=d;q[qt++]=k+1;}
    if(j>0&&coast[k-nx]>d){coast[k-nx]=d;q[qt++]=k-nx;}
    if(j<ny-1&&coast[k+nx]>d){coast[k+nx]=d;q[qt++]=k+nx;}
  }
  // 海セルから最寄りの陸地セル（道路を陸に寄せるため）
  const org=new Int32Array(N).fill(-1),qo=new Int32Array(N);
  let oh=0,ot=0;
  for(let k=0;k<N;k++)if(mask[k]){org[k]=k;qo[ot++]=k;}
  while(oh<ot){
    const k=qo[oh++],i=k%nx,j=(k/nx)|0;
    if(i>0&&org[k-1]<0){org[k-1]=org[k];qo[ot++]=k-1;}
    if(i<nx-1&&org[k+1]<0){org[k+1]=org[k];qo[ot++]=k+1;}
    if(j>0&&org[k-nx]<0){org[k-nx]=org[k];qo[ot++]=k-nx;}
    if(j<ny-1&&org[k+nx]<0){org[k+nx]=org[k];qo[ot++]=k+nx;}
  }
  G={x0:x0,y0:y0,nx:nx,ny:ny,mask:mask,coast:coast,org:org,hf:new Float32Array((nx+1)*(ny+1))};
  buildHeights();
}
const cellIdx=(x,z)=>{
  const i=Math.floor((x-G.x0)/TS),j=Math.floor((-z-G.y0)/TS);
  if(i<0||j<0||i>=G.nx||j>=G.ny)return -1;
  return j*G.nx+i;
};
const isLand=(x,z)=>{const k=cellIdx(x,z);return k<0?false:G.mask[k]===1;};
function snapLand(x,z){
  if(isLand(x,z))return [x,z];
  const k=cellIdx(x,z);
  if(k<0)return null;
  const o=G.org[k];
  if(o<0)return null;
  const i=o%G.nx,j=(o/G.nx)|0;
  const px=G.x0+(i+0.5)*TS,pz=-(G.y0+(j+0.5)*TS);
  if(Math.abs(px-x)>TS*14||Math.abs(pz-z)>TS*14)return null;
  return [px,pz];
}
function coastKm(x,z){
  const k=cellIdx(x,z);if(k<0)return 0;
  return (G.coast[k]*TS)/UKM;
}

// ---------- 3. 高さ場（実在の山頂・山脈から作る） ----------
function buildHeights(){
  const {x0,y0,nx,ny,hf}=G;
  const W=nx+1;
  const add=(mx,mz,rkm,elev)=>{                     // ワールド座標・km・m
    const r=rkm*UKM;if(!(r>0.5)||!(elev>1))return;
    const R2=1.7*r*r,lim=r*1.6;
    const i0=Math.max(0,Math.floor((mx-lim-x0)/TS)),i1=Math.min(nx,Math.ceil((mx+lim-x0)/TS));
    const j0=Math.max(0,Math.floor((-mz-lim-y0)/TS)),j1=Math.min(ny,Math.ceil((-mz+lim-y0)/TS));
    for(let j=j0;j<=j1;j++){
      const wz=y0+j*TS;
      for(let i=i0;i<=i1;i++){
        const wx=x0+i*TS,dx=wx-mx,dz=wz-(-mz);
        const d2=dx*dx+dz*dz;
        if(d2>lim*lim)continue;
        const v=elev*Math.exp(-d2/R2);
        const k=j*W+i;
        if(v>hf[k])hf[k]=v;
      }
    }
  };
  for(const p of D.peaks){
    const q=snapLand.apply(null,wpos(p[0],p[1]));
    if(!q)continue;
    add(q[0],q[1],p[3],p[2]);              // 山体
    add(q[0],q[1],p[3]*2.7,p[2]*0.26);     // 裾野・高原
  }
  for(const R of D.ridges){
    const pts=R[0],ev=R[1],rk=R[2];
    for(let i=0;i<pts.length-1;i++){
      const a=wpos(pts[i][0],pts[i][1]),b=wpos(pts[i+1][0],pts[i+1][1]);
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const n=Math.max(2,Math.round(len/(rk*UKM*0.9)));
      for(let k=0;k<=n;k++){
        const t=k/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
        const w=0.72+0.28*Math.abs(Math.sin((i*9+k)*1.7));
        add(x,z,rk*0.8,ev*w);                // 稜線
        add(x,z,rk*2.8,ev*0.32);             // 山麓の高原地帯
      }
    }
  }
  // 海岸で0、内陸で立ち上がる／市街地は平坦
  for(let j=0;j<=ny;j++){
    for(let i=0;i<=nx;i++){
      const k=j*W+i,h=hf[k];
      if(h<=0)continue;
      const ci=Math.min(G.nx-1,i),cj=Math.min(G.ny-1,j),ck=cj*G.nx+ci;
      const dkm=(G.coast[ck]*TS)/UKM;
      hf[k]=h*Math.pow(Math.min(1,dkm/22),0.55);
    }
  }
}
// 標高（m）。双一次補間。
function elevM(x,z){
  const {x0,y0,nx,ny,hf}=G,W=nx+1;
  const fx=(x-x0)/TS,fz=(-z-y0)/TS;
  if(fx<0||fz<0||fx>=nx||fz>=ny)return 0;
  const i=Math.floor(fx),j=Math.floor(fz),tx=fx-i,tz=fz-j;
  const h00=hf[j*W+i],h10=hf[j*W+i+1],h01=hf[(j+1)*W+i],h11=hf[(j+1)*W+i+1];
  return (h00*(1-tx)+h10*tx)*(1-tz)+(h01*(1-tx)+h11*tx)*tz;
}
buildGrid();

// ---------- 4. 地形メッシュ ----------
const hyps=m=>{
  if(m<100)return [0.38,0.56,0.33];
  if(m<300)return [0.46,0.61,0.35];
  if(m<600)return [0.57,0.63,0.41];
  if(m<1000)return [0.69,0.63,0.45];
  if(m<1500)return [0.67,0.56,0.45];
  if(m<2000)return [0.61,0.53,0.49];
  if(m<2600)return [0.62,0.60,0.60];
  return [0.87,0.89,0.93];
};
{
  const {x0,y0,nx,ny,mask,hf}=G,W=nx+1;
  let count=0;
  const on=(i,j)=>mask[j*G.nx+i]===1;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    if(!on(i,j))continue;
    const h=Math.max(hf[j*W+i],hf[j*W+i+1],hf[(j+1)*W+i],hf[(j+1)*W+i+1]);
    if(HVIS(h)<0.06*HK)continue;
    count++;
  }
  const pos=new Float32Array(count*18),col=new Float32Array(count*18);
  let p=0;
  const put=(a,b,c,r,g2,bl)=>{
    pos[p]=a[0];pos[p+1]=a[1];pos[p+2]=a[2];
    pos[p+3]=b[0];pos[p+4]=b[1];pos[p+5]=b[2];
    pos[p+6]=c[0];pos[p+7]=c[1];pos[p+8]=c[2];
    for(let q=0;q<3;q++){col[p+q*3]=r;col[p+q*3+1]=g2;col[p+q*3+2]=bl;}
    p+=9;
  };
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    if(!on(i,j))continue;
    const h00=hf[j*W+i],h10=hf[j*W+i+1],h01=hf[(j+1)*W+i],h11=hf[(j+1)*W+i+1];
    if(HVIS(Math.max(h00,h10,h01,h11))<0.06*HK)continue;
    const X0=x0+i*TS,X1=X0+TS,Z0=y0+j*TS,Z1=Z0+TS;
    const A=[X0,BASE+HVIS(h00),-Z0],B=[X1,BASE+HVIS(h10),-Z0],
          C=[X0,BASE+HVIS(h01),-Z1],Dp=[X1,BASE+HVIS(h11),-Z1];
    const dx=(h10-h00)/TS,dz=(h01-h00)/TS;
    const sh=Math.max(0.62,Math.min(1.3,1-2.4*(dx*0.7+dz*0.7)));
    const mm=(h00+h10+h01+h11)/4;
    const t=hyps(mm);
    const r=Math.min(1,t[0]*sh),g2=Math.min(1,t[1]*sh),bl=Math.min(1,t[2]*sh);
    put(A,B,Dp,r,g2,bl);
    put(A,Dp,C,r,g2,bl);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('color',new T.BufferAttribute(col,3));
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:0.95,metalness:0}));
  mesh.renderOrder=-1;
  WG.add(mesh);
  window.__GHXGEO_INFO={tris:count*2,step:TS};
}

// 都市マーカーを地形の高さに載せる（位置を上げるだけ）
try{
  if(typeof MK!=='undefined'&&MK){
    for(const mk of MK){
      const g=mk&&mk.g;if(!g)continue;
      const h=HVIS(elevM(g.position.x,g.position.z));
      if(h>0.02)g.position.y+=h;
    }
  }
}catch(e){}

// 折れ線を一定間隔で再サンプル（地形に沿わせるため）
function resample(P,step){
  if(P.length<2)return P.slice();
  const out=[P[0]];
  for(let i=1;i<P.length;i++){
    const a=out[out.length-1],b=P[i];
    const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(d<1e-6)continue;
    const n=Math.max(1,Math.round(d/step));
    for(let k=1;k<=n;k++)out.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]);
  }
  return out;
}

// ---------- 5. 道路・河川・高速のリボン ----------
const GPOS=[],GCOL=[];
function tri(a,b,c,r,g2,bl){
  GPOS.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
  for(let i=0;i<3;i++)GCOL.push(r,g2,bl);
}
function ribbon(P,w,yf,r,g2,bl){
  for(let i=0;i<P.length-1;i++){
    const a=P[i],b=P[i+1];
    let dx=b[0]-a[0],dz=b[1]-a[1];
    const len=Math.hypot(dx,dz);if(len<1e-7)continue;
    dx/=len;dz/=len;
    const nx=-dz*w,nz=dx*w;
    const ay=yf(a),by=yf(b);
    tri([a[0]+nx,ay,a[1]+nz],[a[0]-nx,ay,a[1]-nz],[b[0]-nx,by,b[1]-nz],r,g2,bl);
    tri([a[0]+nx,ay,a[1]+nz],[b[0]-nx,by,b[1]-nz],[b[0]+nx,by,b[1]+nz],r,g2,bl);
  }
}
function walls(P,w,y0f,y1f,r,g2,bl){
  for(let i=0;i<P.length-1;i++){
    const a=P[i],b=P[i+1];
    let dx=b[0]-a[0],dz=b[1]-a[1];
    const len=Math.hypot(dx,dz);if(len<1e-7)continue;
    dx/=len;dz/=len;
    const nx=-dz*w,nz=dx*w;
    const a0=y0f(a),b0=y0f(b),a1=y1f(a),b1=y1f(b);
    const Lt=[a[0]+nx,a[1]+nz],Rt=[b[0]+nx,b[1]+nz],Lb=[a[0]-nx,a[1]-nz],Rb=[b[0]-nx,b[1]-nz];
    tri([Lt[0],a0,Lt[1]],[Rt[0],b0,Rt[1]],[Rt[0],b1,Rt[1]],r,g2,bl);
    tri([Lt[0],a0,Lt[1]],[Rt[0],b1,Rt[1]],[Lt[0],a1,Lt[1]],r,g2,bl);
    tri([Lb[0],a0,Lb[1]],[Rb[0],b0,Rb[1]],[Rb[0],b1,Rb[1]],r,g2,bl);
    tri([Lb[0],a0,Lb[1]],[Rb[0],b1,Rb[1]],[Lb[0],a1,Lb[1]],r,g2,bl);
  }
}
const yRoad=(p)=>GROUND(elevM(p[0],p[1]))+0.06;
const yRiver=(p)=>GROUND(elevM(p[0],p[1]))+0.045;
const yDeck=(p)=>GROUND(elevM(p[0],p[1]))+2.6;

const RIVER_W=[],ROAD_W=[],EXP_W=[];
const LITEF=(typeof LITE==='function'&&LITE());
const STEP=(LITEF?9.0:6.0)*Math.max(1,K*0.8);   // 地形に沿わせる間隔（縮尺に追従）
// 河川（淡い青。太くしない）
for(const R of D.rivers){
  const P=resample(smooth(R.map(p=>wpos(p[0],p[1])),4),STEP);
  if(P.length<2)continue;
  RIVER_W.push({P:P});
  ribbon(P,0.95,yRiver,0.30,0.46,0.58);
  ribbon(P,0.45,yRiver,0.42,0.60,0.72);
}
// 国道（灰色の舗装＋細い白線。原色は使わない）
//   同じ道を何路線も重ねて描かないよう、区間を一度だけ引く。
const SEGQ=1.6*K;
const SEEN=new Set();
const segKey=(a,b)=>{
  const ax=Math.round(a[0]/SEGQ),az=Math.round(a[1]/SEGQ);
  const bx=Math.round(b[0]/SEGQ),bz=Math.round(b[1]/SEGQ);
  return (ax<bx||(ax===bx&&az<=bz))?ax+','+az+','+bx+','+bz:bx+','+bz+','+ax+','+az;
};
const ROADPTS=[];
for(const R of D.roads){
  const P=resample(smooth(R.map(p=>wpos(p[0],p[1])),3),STEP).map(p=>snapLand(p[0],p[1])||p);
  if(P.length<2)continue;
  ROAD_W.push({P:P});
  let run=[];
  for(let i=0;i<P.length-1;i++){
    const a=P[i],b=P[i+1];
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<1e-6)continue;
    const k=segKey(a,b);
    if(SEEN.has(k)){ if(run.length>1)ROADPTS.push(run); run=[]; continue; }
    SEEN.add(k);
    if(!run.length)run.push(a);
    run.push(b);
  }
  if(run.length>1)ROADPTS.push(run);
}
for(const P of ROADPTS)ribbon(P,0.55,yRoad,0.36,0.36,0.35);
// 主要路線の中央破線
{
  const byLen=ROADPTS.map((P,i)=>[i,P.length]).sort((a,b)=>b[1]-a[1]);
  const nD=LITEF?24:80;
  for(let t=0;t<Math.min(nD,byLen.length);t++){
    const P=ROADPTS[byLen[t][0]];
    for(let i=0;i<P.length-3;i+=6){
      ribbon([P[i],P[i+2]],0.045,(p)=>GROUND(elevM(p[0],p[1]))+0.05,0.74,0.74,0.70);
    }
  }
}
// 高速道路（立体）
let ei=0;
for(const E of D.expw){
  const pts=E.p||E;
  const P=resample(smooth(pts.map(p=>wpos(p[0],p[1])),3),STEP*1.6).map(p=>snapLand(p[0],p[1])||p);
  if(P.length<2)continue;
  EXP_W.push({P:P,n:E.n||'高速道路'});
  ribbon(P,1.35,yDeck,0.28,0.30,0.32);
  ribbon(P,1.1,yDeck,0.38,0.40,0.43);
  ribbon(P,0.05,(p)=>yDeck(p)+0.02,0.78,0.79,0.76);
  walls(P,1.35,yDeck,(p)=>yDeck(p)+0.35,0.22,0.24,0.26);
  // 橋脚
  let acc=0;
  for(let i=1;i<P.length;i++){
    acc+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);
    if(acc<16)continue;
    acc=0;
    const a=P[i],g0=GROUND(elevM(a[0],a[1]))+0.02,top=yDeck(a),w=0.5;
    const q=[[a[0]-w,a[1]-w],[a[0]+w,a[1]-w],[a[0]+w,a[1]+w],[a[0]-w,a[1]+w]];
    for(let s2=0;s2<4;s2++){
      const p1=q[s2],p2=q[(s2+1)%4];
      tri([p1[0],g0,p1[1]],[p2[0],g0,p2[1]],[p2[0],top,p2[1]],0.40,0.43,0.47);
      tri([p1[0],g0,p1[1]],[p2[0],top,p2[1]],[p1[0],top,p1[1]],0.40,0.43,0.47);
    }
  }
  ei++;
}
{
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(GPOS,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(GCOL,3));
  geo.computeVertexNormals();
  WG.add(new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})));
}

// ---------- 6. ラベル ----------
function addLabel(txt,x,z,y,w){
  try{
    const s=label(txt,w);
    if(!s)return;
    s.position.set(x,y,z);
    WG.add(s);
  }catch(e){}
}
for(const p of D.peaks){
  if(p[2]<2950)continue;
  const q=wpos(p[0],p[1]);
  addLabel(p[2]+'m',q[0],q[1],GROUND(p[2])+1.6,3.0);
}
for(let i=0;i<Math.min(EXP_W.length,16);i++){
  const e=EXP_W[i];
  const m=e.P[(e.P.length*0.5)|0];
  addLabel(e.n||'高速道路',m[0],m[1],yDeck(m)+2.4,4.4);
}

// ---------- 7. 位置判定 ----------
function segD2(px,pz,ax,az,bx,bz){
  const vx=bx-ax,vz=bz-az,wx=px-ax,wz=pz-az,L2=vx*vx+vz*vz;
  let t=L2>0?(wx*vx+wz*vz)/L2:0;
  t=t<0?0:t>1?1:t;
  const dx=px-(ax+vx*t),dz=pz-(az+vz*t);
  return dx*dx+dz*dz;
}
function nearest(list,px,pz,tol){
  let best=null,bd=tol*tol;
  for(let k=0;k<list.length;k++){
    const P=list[k].P;
    for(let i=0;i<P.length-1;i++){
      const d=segD2(px,pz,P[i][0],P[i][1],P[i+1][0],P[i+1][1]);
      if(d<bd){bd=d;best=list[k];}
    }
  }
  return best;
}
// 国道は本数が多いので、近くの路線だけを見るための索引を作る
const RC=new Map(),RCS=200;
for(const r of ROAD_W){
  const done=new Set();
  for(const p of r.P){
    const k=Math.floor(p[0]/RCS)+','+Math.floor(p[1]/RCS);
    if(done.has(k))continue;
    done.add(k);
    let a=RC.get(k);
    if(!a){a=[];RC.set(k,a);}
    a.push(r);
  }
}
function nearRoads(x,z){
  const cx=Math.floor(x/RCS),cz=Math.floor(z/RCS),out=[];
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const a=RC.get((cx+i)+','+(cz+j));
    if(a)for(const r of a)out.push(r);
  }
  return out;
}
const expAt=(x,z)=>nearest(EXP_W,x,z,3.0);
const roadAt=(x,z)=>nearest(nearRoads(x,z),x,z,1.8);
const riverAt=(x,z)=>nearest(RIVER_W,x,z,1.7);

// ---------- 8. 車販売店（国道沿い） ----------
const SHOP_CITIES=['札幌市','仙台市','さいたま市','千葉市','千代田区','横浜市','静岡市','名古屋市','金沢市','京都市','大阪市','岡山市','広島市','松山市','福岡市','熊本市','鹿児島市'];
const SHOPS=[];
function landNear(x,z){
  if(isLand(x,z))return [x,z];
  for(let r=1;r<=8;r++){
    for(let a=0;a<12;a++){
      const th=a/12*Math.PI*2,nx=x+Math.cos(th)*r*TS,nz=z+Math.sin(th)*r*TS;
      if(isLand(nx,nz))return [nx,nz];
    }
  }
  return null;
}
{
  const bGeo=new T.BoxGeometry(2.6,1.5,2.6);
  const bMat=new T.MeshStandardMaterial({color:0xeae4d4,roughness:0.9});
  const rGeo=new T.BoxGeometry(3.1,0.4,3.1);
  const rMat=new T.MeshStandardMaterial({color:0x8f3b31,roughness:0.85});
  const yGeo=new T.PlaneGeometry(7,7);
  const yMat=new T.MeshBasicMaterial({color:0x9a9a92,side:T.DoubleSide});
  for(const n of SHOP_CITIES){
    const c=CENT[n];if(!c)continue;
    const cx=c[0]/10*WS,cz=c[1]/10*WS;
    let px=cx+5,pz=-cz+5;                            // 地図座標 → ワールド
    const rd=nearest(ROAD_W,px,pz,25);
    if(rd){                                          // 国道沿いに寄せる
      let best=null,bd=1e9;
      for(const p of rd.P){
        const d=(p[0]-px)**2+(p[1]-pz)**2;
        if(d<bd){bd=d;best=p;}
      }
      if(best){px=best[0]+2.2;pz=best[1]+2.2;}
    }
    const lp=landNear(px,pz)||[px,pz];
    const y=GROUND(elevM(lp[0],lp[1]))+0.02;
    const g=new T.Group();
    const yard=new T.Mesh(yGeo,yMat);yard.rotation.x=-Math.PI/2;yard.position.y=0.04;g.add(yard);
    const b=new T.Mesh(bGeo,bMat);b.position.y=0.75;g.add(b);
    const r=new T.Mesh(rGeo,rMat);r.position.y=1.7;g.add(r);
    g.position.set(lp[0],y,lp[1]);
    WG.add(g);
    addLabel(n+'自動車販売店',lp[0],lp[1],y+3.6,4.4);
    SHOPS.push({n:n+'自動車販売店',x:lp[0],z:lp[1]});
  }
}

// ---------- 9. 車・通行料・UI ----------
const KEYG='gh_geo_v2';
let GS={};
try{GS=JSON.parse(localStorage.getItem(KEYG)||'{}')||{};}catch(e){GS={};}
const saveGS=()=>{try{localStorage.setItem(KEYG,JSON.stringify(GS));}catch(e){}};
const carOwned=()=>!!GS.car;
const PRICE=20000;
const TOLL=300;

const hud=document.createElement('div');
hud.id='gex-hud';
hud.style.cssText='position:fixed;left:8px;bottom:110px;z-index:8;background:rgba(22,32,44,.82);color:#eef5ff;font:700 12px/1.5 system-ui;padding:6px 10px;border-radius:10px;pointer-events:none;max-width:54vw;display:none';
document.body.appendChild(hud);

const panel=document.createElement('div');
panel.id='gex-shop';
panel.style.cssText='position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:45;display:none;background:#f6f1e2;border:2px solid #6b7d6a;border-radius:12px;padding:10px 14px;color:#2c3f34;font:700 13px/1.6 system-ui;box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:88vw';
document.body.appendChild(panel);
let shopShown=null;
function renderShop(shop){
  if(!shop){panel.style.display='none';return;}
  panel.textContent='';
  const t=document.createElement('div');
  t.textContent=shop.n;
  t.style.cssText='font:800 14px system-ui;margin-bottom:3px';
  panel.appendChild(t);
  const info=document.createElement('div');
  info.style.cssText='font:400 12px system-ui;color:#4b5f52;margin-bottom:7px';
  info.textContent=carOwned()?'車を所持しています。':('車両価格 '+PRICE+'コイン（所持 '+(S.coins|0)+'コイン）');
  panel.appendChild(info);
  if(!carOwned()){
    const buy=document.createElement('button');
    buy.className='btn';
    buy.textContent='車を購入する';
    buy.style.cssText='margin-right:8px;padding:8px 14px;border-radius:10px;border:2px solid #537b8e;background:#fff7e8;color:#254f65;font:700 13px system-ui';
    buy.addEventListener('click',ev=>{
      ev.preventDefault();ev.stopPropagation();
      if(carOwned())return;
      if((S.coins|0)<PRICE){try{toast('コインが足りません（'+PRICE+'コイン必要）');}catch(e){}return;}
      S.coins-=PRICE;GS.car=1;saveGS();
      try{sv();}catch(e){}
      try{toast('車を購入しました');}catch(e){}
      renderShop(shop);
    },{passive:false});
    panel.appendChild(buy);
  }
  const close=document.createElement('button');
  close.className='btn';
  close.textContent='閉じる';
  close.style.cssText='padding:8px 14px;border-radius:10px;border:2px solid #9aa79a;background:#eae6da;color:#3c4a40;font:700 13px system-ui';
  close.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();shopShown=null;panel.style.display='none';},{passive:false});
  panel.appendChild(close);
  panel.style.display='block';
}

// ---------- 10. 監視（移動処理には触れない） ----------
let curExp=null;
function watch(){
  try{
    const inMap=(typeof MODE==='undefined')||MODE==='map';
    if(!inMap||window.TITLE){hud.style.display='none';if(panel.style.display==='block'){shopShown=null;panel.style.display='none';}return;}
    const x=WP.x,z=WP.z;
    let shop=null;
    for(let i=0;i<SHOPS.length;i++){
      const sp=SHOPS[i],dx=sp.x-x,dz=sp.z-z;
      if(dx*dx+dz*dz<26){shop=sp;break;}
    }
    if(shop!==shopShown){shopShown=shop;renderShop(shop);}
    const ex=expAt(x,z);
    if(ex&&carOwned()&&curExp!==ex){
      curExp=ex;
      if((S.coins|0)>=TOLL){
        S.coins-=TOLL;
        try{sv();}catch(e){}
        try{toast('高速道路に進入（通行料 '+TOLL+'コイン）');}catch(e){}
      }else{
        try{toast('通行料 '+TOLL+'コインが足りません');}catch(e){}
      }
    }else if(!ex)curExp=null;
    const h=Math.round(elevM(x,z));
    let txt='標高 '+h+'m';
    if(ex)txt+='　高速道路'+(carOwned()?'':'（車が必要）');
    else if(roadAt(x,z))txt+='　国道沿い';
    else if(riverAt(x,z))txt+='　河川沿い';
    if(carOwned())txt+='　車あり';
    hud.textContent=txt;
    if(hud.style.display!=='block')hud.style.display='block';
  }catch(e){}
}
setInterval(watch,250);

// ---------- 11. 足元の高さだけ地形に合わせる ----------
const prevTick=window.worldTick;
if(typeof prevTick==='function'){
  window.worldTick=function(dt,t){
    const r=prevTick.call(this,dt,t);
    try{
      if(pl&&!window.TITLE&&!(typeof RIDE!=='undefined'&&RIDE)){
        pl.position.y+=HVIS(elevM(WP.x,WP.z));
      }
    }catch(e){}
    return r;
  };
}

window.GHX_GEO={elevM:elevM,grid:()=>({nx:G.nx,ny:G.ny,x0:G.x0,y0:G.y0,TS:TS,mask:G.mask,hf:G.hf}),roads:ROAD_W,rivers:RIVER_W,expressways:EXP_W,shops:SHOPS,car:carOwned,mapLL:mapLL};
}
initGeo();

}catch(e){console.warn('ghx-geo: 初期化に失敗',e);}
})();
