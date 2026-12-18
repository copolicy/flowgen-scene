import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import GUI from './lib/lil-gui.esm.js';

// ---------- params ----------
const PALETTES = {
  'Architecture (Aiden ref)': { bg:'#f6d4d4', line:'#2b2a4a', shade:'#b49ac4', fills:['#f4dd3a','#f39a2b','#e8473a','#5b9ee6','#f6f2ea','#8f9cc4'] },
  'Teal / Pink (ref 1)': { bg:'#d9c3dc', line:'#1d2433', shade:'#e2456f', fills:['#6fd6e3','#7fdbe6','#e9ecdf','#e9ecdf','#5fc9d8'] },
  'Pop (ref 2)':        { bg:'#f6d6d9', line:'#2a2340', shade:'#8f7fb8', fills:['#f7e04a','#f39a2c','#ea4a3c','#6ea7ea','#f4f1ea','#9aa5c4'] },
  'Yellow / Graphite (ref 3)': { bg:'#efb52d', line:'#3b3b3b', shade:'#b9b9b9', fills:['#ffffff','#f4f4f2','#e6e6e6','#d4d4d4'] },
  'Mono':               { bg:'#f2f0ea', line:'#111111', shade:'#c9c6bd', fills:['#ffffff','#f2f0ea','#e4e1d8'] },
  'Night':              { bg:'#10131c', line:'#e8f1ff', shade:'#26304a', fills:['#1d2436','#2b3550','#6fd6e3','#e2456f'] },
};
const P = {
  seed: 1234,
  layout: 'Structures',
  anchors: 6, anchorSize: 2.0, anchorVariety: 0.5, towers: 1, beams: 0.6, slabs: 0.4, verticality: 1, compactness: 1,
  stacking: 0.3, anchorOverlap: false, groundAlign: false, bridges: 4,
  depth: 2, anchorBias: 0.6, attachScale: 0.45, faceTop: 1, faceSides: 1, faceBottom: 0.4, protrusion: 0.6, fins: 0.4,
  alignCenter: 0.25, repetition: 0.25, collars: 0.8, colourInherit: 0.2, symmetry: 'None', grid: 0.5,
  mBay: 2.2, mLevelH: 1.8, mBaysX: 4, mBaysZ: 3, mLevels: 6, mCores: 2, mCantilever: 0.35, mTaper: 0.5, mColStep: 1, mBraces: true, mBeams: true, mRooms: 0.6, mCapsules: 0.4, mServices: 0.6, mDetail: 0.5, mRailings: 0.5, mPlinth: false, mFunctional: true, mClusters: 4, mBridges: 8, mSpread: 0.75, mUnfinished: 0.4, mExo: 0.15, mTree: 0.9, mBranch: 0.5, mOverhang: 0.6, mPlanVariety: 0.5, mColumns: 0.5, mPierce: 0.7, mRamps: 0.45, mScaleJump: 0.35, mOtherTypes: 0.35,
  kEye: 1.6, kDepth: 12, kHeroes: 3, kHeight: 1, kGirth: 1, kRibs: 14, kPanel: 1.2, kMember: 0.08, kRings: 0.6, kBridges: 4, kBackground: 3, kForeground: 1, kOverhead: 1, kCables: 3, kLookUp: 0.55, kFov: 75, kDeckSolid: true, kDarkLattice: false,
  count: 480,
  sizeMin: 1.0,
  sizeRange: 8,       // max/min ratio
  spread: 1.0,
  cubes: true, planes: true, cylinders: true, discs: true, spheres: true, rods: true, rings: false,
  palette: 'Architecture (Aiden ref)',
  ghosts: 0.06,
  avoid: true,
  construction: 25, constOcclude: false, outline: false, outlineWidth: 6, outlineColor: '#2b2d4e',
  constructionWeight: 0.3,
  bg:'', line:'', shade:'', f1:'', f2:'', f3:'', f4:'', f5:'', f6:'',
  toneSteps: 3,
  silhouette: 1.4,
  depthFalloff: 0,
  interiorEdges: true,
  edgeWeight: 0.5,
  structure: true,
  structureWeight: 0.5,
  fov: 40,
  fisheye: 0,
  quality: 2,
  exportScale: 2,
  aspect: '4:5',
};
function applyPalette(name){ const p=PALETTES[name]; P.bg=p.bg; P.line=p.line; P.shade=p.shade; for(let i=0;i<6;i++) P['f'+(i+1)]=p.fills[i%p.fills.length]; }
applyPalette(P.palette);

// ---------- rng ----------
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let rnd=Math.random;
const R=(a,b)=>a+(b-a)*rnd();
function logRand(min,ratio){ // skewed: many small, few large
  const u=Math.pow(rnd(),2.2); return min*Math.pow(ratio,u);
}

// ---------- renderer ----------
THREE.ColorManagement.enabled=false;
const wrap=document.getElementById('wrap');
const renderer=new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});
renderer.setPixelRatio(1); renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
wrap.appendChild(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(P.fov,1,0.1,3000);
const CAM0=new THREE.Vector3(6,-20,20);
const dollyFor=f=>Math.tan(THREE.MathUtils.degToRad(62/2))/Math.tan(THREE.MathUtils.degToRad(f/2));
camera.position.copy(CAM0).multiplyScalar(dollyFor(P.fov));
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true; controls.dampingFactor=0.08;
controls.addEventListener('change',()=>needsRender=true);

// ---------- geometries (low-poly, faceted like the refs) ----------
// prism: n-gon caps triangulated zig-zag (chords, like ref 1) + quad sides
function prism(n, r, h){
  const pos=[], lines=[];
  const ring=(y)=>{ const a=[]; for(let i=0;i<n;i++){ const t=i/n*Math.PI*2; a.push([Math.cos(t)*r,y,Math.sin(t)*r]); } return a; };
  const top=ring(h/2), bot=ring(-h/2);
  const tri=(a,b,c)=>pos.push(...a,...b,...c);
  // zig-zag order of cap vertices: 0, n-1, 1, n-2, 2 ...
  const zz=[]; let lo=0, hi=n-1; while(lo<=hi){ zz.push(lo++); if(lo<=hi) zz.push(hi--); }
  for(let k=0;k+2<zz.length;k++){ const [a,b,c]=[zz[k],zz[k+1],zz[k+2]];
    if(k%2===0){ tri(top[a],top[c],top[b]); tri(bot[a],bot[b],bot[c]); } else { tri(top[a],top[b],top[c]); tri(bot[a],bot[c],bot[b]); }
    lines.push(...top[a],...top[c]); }
  for(let i=0;i<n;i++){ const j=(i+1)%n; tri(top[i],bot[j],bot[i]); tri(top[i],top[j],bot[j]); lines.push(...top[i],...bot[i]); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.computeVertexNormals();
  const l=new THREE.BufferGeometry(); l.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
  return [g,l];
}
function boxGeo(w,h,d){ const g=new THREE.BoxGeometry(w,h,d).toNonIndexed(); const l=new THREE.BufferGeometry(); l.setAttribute('position',new THREE.Float32BufferAttribute([],3)); return [g,l]; }
function wireOf(g){ const g2=g.index?g.toNonIndexed():g; return [g2,new THREE.WireframeGeometry(g2)]; }
const GEO={}, WIRE={};
const defs={
  cubes: boxGeo(1,1,1),
  planes: boxGeo(1.4,1.0,0.04),
  cylinders: prism(12,0.5,1.2),
  discs: prism(14,0.75,0.12),
  spheres: wireOf(new THREE.IcosahedronGeometry(0.6,1)),
  rods: prism(6,0.06,6),
  rings: wireOf(new THREE.TorusGeometry(0.6,0.12,6,20)),
};
const EDGE={};
for(const k in defs){ GEO[k]=defs[k][0]; WIRE[k]=new THREE.WireframeGeometry(GEO[k]); EDGE[k]=new THREE.EdgesGeometry(GEO[k],25); }

// ---------- materials ----------
const common = `
 attribute vec3 aCol; attribute float aId;
 varying vec3 vCol; varying float vId; varying vec3 vViewPos;
 void main(){
   vCol=aCol; vId=aId;
   vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0);
   vViewPos = mv.xyz;
   gl_Position = projectionMatrix * mv;
 }`;
const colorMat = new THREE.ShaderMaterial({
  uniforms:{ uShade:{value:new THREE.Color()}, uSteps:{value:3}, uLight:{value:new THREE.Vector3(-0.4,0.7,0.6).normalize()} },
  vertexShader: common,
  fragmentShader: `
   uniform vec3 uShade; uniform float uSteps; uniform vec3 uLight;
   varying vec3 vCol; varying float vId; varying vec3 vViewPos;
   void main(){
     vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
     float d = clamp(dot(n, normalize(uLight)),0.0,1.0);
     float facing = clamp(dot(n, normalize(-vViewPos)),0.0,1.0);
     float l = 0.55*d + 0.45*facing;
     float s = clamp(floor(l*uSteps)/max(uSteps-1.0,1.0),0.0,1.0);
     vec3 deep1 = vCol*mix(vec3(1.0),vCol,0.30); vec3 deep2 = vCol*mix(vec3(1.0),vCol,0.75)*0.93;
     vec3 c = s>0.99 ? vCol : (s>0.01 ? deep1 : mix(deep2, uShade, 0.18));
     gl_FragColor = vec4(c,1.0);
   }`,
});
// ID + normal pass: rg = id (16 bit), ba = view normal xy
const idMat = new THREE.ShaderMaterial({
  vertexShader: common,
  fragmentShader: `
   varying vec3 vCol; varying float vId; varying vec3 vViewPos;
   void main(){
     vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
     float id = vId + 1.0;
     gl_FragColor = vec4(mod(id,256.0)/255.0, floor(id/256.0)/255.0, n.x*0.5+0.5, n.y*0.5+0.5);
   }`,
});
const depthOnlyMat = new THREE.ShaderMaterial({ vertexShader: common, fragmentShader:`void main(){gl_FragColor=vec4(0.0);}`, colorWrite:false, side:THREE.DoubleSide,
  polygonOffset:true, polygonOffsetFactor:2, polygonOffsetUnits:4 });
colorMat.side=THREE.DoubleSide; idMat.side=THREE.DoubleSide;
const wireMat = new THREE.ShaderMaterial({
  vertexShader: `attribute float aId; void main(){ gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);} `,
  fragmentShader:`void main(){gl_FragColor=vec4(1.0);}`,
});

// ---------- build scene ----------
let meshes=[], wires=[], ghostLines=[], constLines=[];
function clearScene(){ for(const m of [...meshes,...wires,...ghostLines,...constLines]){ scene.remove(m); m.dispose&&m.dispose(); } meshes=[]; wires=[]; ghostLines=[]; constLines=[]; }

// ---------- Structures layout: anchors + attached elements, axis-aligned, no small-object intersections ----------
const BASEHALF={cubes:[0.5,0.5,0.5],planes:[0.7,0.5,0.02],cylinders:[0.5,0.6,0.5],discs:[0.75,0.06,0.75],spheres:[0.6,0.6,0.6],rods:[0.06,3,0.06],rings:[0.72,0.72,0.12]};
function makeItem(t,center,dims,axis,fills,color){ // dims = local [w,h,d] (h along 'axis'); returns item + world AABB
  const bh=BASEHALF[t]; let sc;
  if(t==='rings') sc=new THREE.Vector3(dims[0]/(2*bh[0]), dims[2]/(2*bh[1]), dims[1]/(2*bh[2]));
  else sc=new THREE.Vector3(dims[0]/(2*bh[0]), dims[1]/(2*bh[1]), dims[2]/(2*bh[2]));
  const q=new THREE.Quaternion();
  if(t==='rings'){ if(axis===1) q.setFromEuler(new THREE.Euler(Math.PI/2,0,0)); else if(axis===0) q.setFromEuler(new THREE.Euler(0,Math.PI/2,0)); }
  else { if(axis===0) q.setFromEuler(new THREE.Euler(0,0,Math.PI/2)); else if(axis===2) q.setFromEuler(new THREE.Euler(Math.PI/2,0,0)); }
  const lh=[dims[0]/2,dims[1]/2,dims[2]/2]; let wh;
  if(axis===1) wh=[lh[0],lh[1],lh[2]]; else if(axis===0) wh=[lh[1],lh[0],lh[2]]; else wh=[lh[0],lh[2],lh[1]];
  const m=new THREE.Matrix4().compose(center.clone(),q,sc);
  return {t, m, center:center.clone(), dims:dims.slice(), axis, c: color||fills[Math.floor(rnd()*fills.length)], ghost: rnd()<P.ghosts,
    min:[center.x-wh[0],center.y-wh[1],center.z-wh[2]], max:[center.x+wh[0],center.y+wh[1],center.z+wh[2]]};
}
// ---------- coplanar check: overlapping volumes sharing a face plane flicker (z-fighting). Pull the smaller piece's face in a hair. ----------
function shrinkFace(it,k,side,d){
  const ext=it.max[k]-it.min[k]; if(ext<=d*2) return false;
  const s=(ext-d)/ext, oldc=(it.min[k]+it.max[k])/2;
  if(side<0) it.min[k]+=d; else it.max[k]-=d;
  const newc=(it.min[k]+it.max[k])/2; const c=it.center?it.center.clone():new THREE.Vector3((it.min[0]+it.max[0])/2,(it.min[1]+it.max[1])/2,(it.min[2]+it.max[2])/2); c.setComponent(k,oldc);
  const sv=[1,1,1]; sv[k]=s;
  const nc=c.clone(); nc.setComponent(k,c.getComponent(k)+(newc-oldc));
  it.m=new THREE.Matrix4().makeTranslation(nc.x,nc.y,nc.z).multiply(new THREE.Matrix4().makeScale(sv[0],sv[1],sv[2])).multiply(new THREE.Matrix4().makeTranslation(-c.x,-c.y,-c.z)).multiply(it.m);
  it.center=nc; return true;
}
function fixCoplanar(items){
  const EPS=1e-4; let fixed=0; const vol=o=>(o.max[0]-o.min[0])*(o.max[1]-o.min[1])*(o.max[2]-o.min[2]);
  for(let pass=0;pass<2;pass++){
  for(let i=0;i<items.length;i++) for(let j=i+1;j<items.length;j++){
    const A=items[i],B=items[j]; let ov=true;
    for(let k=0;k<3;k++){ if(!(A.min[k]<B.max[k]-EPS && A.max[k]>B.min[k]+EPS)){ov=false;break;} }
    if(!ov) continue;
    const Sm=vol(A)<=vol(B)?A:B, Lg=Sm===A?B:A;
    for(let k=0;k<3;k++){ const d=Math.max(0.006,(Sm.max[k]-Sm.min[k])*0.008);
      if(Math.abs(Sm.min[k]-Lg.min[k])<d) { if(shrinkFace(Sm,k,-1,d)) fixed++; }
      if(Math.abs(Sm.max[k]-Lg.max[k])<d) { if(shrinkFace(Sm,k,1,d)) fixed++; } }
  } }
  window.__coplanarFixed=fixed; return fixed;
}
function genStructures(types,fills){
  const S=P.compactness, g=P.grid;
  const snap=v=>g>0?Math.round(v/g)*g:v;
  const items=[], boxes=[];
  const overlap=(A,B,eps)=>A.min[0]<B.max[0]-eps&&A.max[0]>B.min[0]+eps&&A.min[1]<B.max[1]-eps&&A.max[1]>B.min[1]+eps&&A.min[2]<B.max[2]-eps&&A.max[2]>B.min[2]+eps;
  const free=(it,exclude)=>{ for(const b of boxes){ if(exclude.includes(b)) continue; if(overlap(it,b,0.02)) return false; } return true; };
  const U=P.anchorSize*4; // anchor unit
  const aT=types.filter(t=>t==='cubes'||t==='cylinders'); const anchorTypes=aT.length?aT:types;
  const kinds=[['tower',P.towers],['beam',P.beams],['slab',P.slabs]]; const kw=kinds.reduce((a,k)=>a+k[1],0)||1;
  const pickKind=()=>{ let r=rnd()*kw; for(const k of kinds){ if((r-=k[1])<=0) return k[0]; } return 'tower'; };
  const anchors=[];
  for(let i=0;i<P.anchors;i++){
    const t=anchorTypes[Math.floor(rnd()*anchorTypes.length)];
    const kind=pickKind(); let dims, axis=1;
    const v=1+P.anchorVariety*(rnd()*2-1)*0.7;
    if(kind==='tower'){ const w=Math.max(g,snap(R(0.3,0.5)*U*v)); dims=[w, snap(R(1.3,2.6)*U*v*P.verticality), t==='cylinders'?w:Math.max(g,snap(R(0.3,0.5)*U*v))]; }
    else if(kind==='beam'){ const w=Math.max(g,snap(R(0.15,0.28)*U*v)); dims=[w, snap(R(1.6,3.2)*U*v), w]; axis=rnd()<0.5?0:2; }
    else { const w=snap(R(0.9,1.5)*U*v); dims=[w, Math.max(g*0.5,snap(R(0.05,0.1)*U)), t==='cylinders'?w:snap(R(0.6,1.1)*U*v)]; }
    let c, it, ok=false;
    for(let k=0;k<30&&!ok;k++){
      if(P.stacking>0 && anchors.length && rnd()<P.stacking){ // rest on top / against an existing anchor
        const base=anchors[Math.floor(rnd()*anchors.length)];
        const tmp=makeItem(t,new THREE.Vector3(),dims,axis,fills); const hy=(tmp.max[1]-tmp.min[1])/2, hx=(tmp.max[0]-tmp.min[0])/2, hz=(tmp.max[2]-tmp.min[2])/2;
        c=new THREE.Vector3(snap(R(base.min[0]+hx*0.3,base.max[0]-hx*0.3)), base.max[1]+hy, snap(R(base.min[2]+hz*0.3,base.max[2]-hz*0.3)));
        it=makeItem(t,c,dims,axis,fills); ok=free(it,[base]) || P.anchorOverlap;
      } else {
        c=new THREE.Vector3(snap(R(-1.2,1.2)*U*S), P.groundAlign?0:snap(R(-1,1)*U*S), snap(R(-1.2,0.6)*U*S));
        it=makeItem(t,c,dims,axis,fills);
        if(P.groundAlign){ const hy=(it.max[1]-it.min[1])/2; it=makeItem(t,new THREE.Vector3(c.x,hy-U,c.z),dims,axis,fills); }
        ok= P.anchorOverlap || free(it,[]);
      }
    }
    if(!ok) continue;
    it.isAnchor=true; it.depth=0; items.push(it); anchors.push(it); boxes.push(it);
  }
  if(!anchors.length) return {items,boxes};
  // bridges between anchors
  for(let i=0;i<P.bridges;i++){
    for(let k=0;k<20;k++){
      const A=anchors[Math.floor(rnd()*anchors.length)], B=anchors[Math.floor(rnd()*anchors.length)]; if(A===B) continue;
      const ax=rnd()<0.5?0:2, o=ax===0?2:0;
      const [L,Rr]=A.max[ax]<B.min[ax]?[A,B]:(B.max[ax]<A.min[ax]?[B,A]:[null,null]); if(!L) continue;
      const y0=Math.max(L.min[1],Rr.min[1]), y1=Math.min(L.max[1],Rr.max[1]); const o0=Math.max(L.min[o],Rr.min[o]), o1=Math.min(L.max[o],Rr.max[o]);
      if(y1-y0<0.3||o1-o0<0.3) continue;
      const len=Rr.min[ax]-L.max[ax]; if(len<0.5) continue;
      const th=Math.min(y1-y0,o1-o0,R(0.15,0.4)*U*0.5);
      const c=new THREE.Vector3(); c.setComponent(ax,(L.max[ax]+Rr.min[ax])/2); c.y=snap(R(y0+th/2,y1-th/2)); c.setComponent(o,snap(R(o0+th/2,o1-th/2)));
      const bt=types.includes('cubes')&&rnd()<0.6?'cubes':(types.includes('cylinders')?'cylinders':(types.includes('rods')?'rods':types[0]));
      const it=makeItem(bt,c,bt==='rods'?[th*0.5,len,th*0.5]:[th,len,th],ax,fills);
      if(!free(it,[L,Rr])) continue;
      it.depth=1; items.push(it); boxes.push(it); break;
    }
  }
  // attachments
  const fw={top:P.faceTop,bottom:P.faceBottom,side:P.faceSides}; const fsum=fw.top+fw.bottom+fw.side||1;
  const pickFace=()=>{ let r=rnd()*fsum; if((r-=fw.top)<=0) return [1,1]; if((r-=fw.bottom)<=0) return [1,-1]; return [rnd()<0.5?0:2, rnd()<0.5?-1:1]; };
  const N=Math.max(0,P.count-items.length); let tries=0, placed=0;
  while(placed<N && tries<N*30){
    tries++;
    const pool=items.filter(it=>(it.depth??0)<P.depth && it.t!=='spheres' && it.t!=='rings');
    if(!pool.length) break;
    const parent= rnd()<P.anchorBias ? anchors[Math.floor(rnd()*anchors.length)] : pool[Math.floor(rnd()*pool.length)];
    if((parent.depth??0)>=P.depth) continue;
    const t=types[Math.floor(rnd()*types.length)];
    const pmin=parent.min, pmax=parent.max;
    const pext=Math.max(pmax[0]-pmin[0],pmax[1]-pmin[1],pmax[2]-pmin[2]);
    let size=Math.min(logRand(P.sizeMin,P.sizeRange), pext*P.attachScale);
    let it=null;
    const colour = rnd()<P.colourInherit ? parent.c : null;
    if(t==='rings' && parent.t==='cylinders' && rnd()<P.collars){
      const ax=parent.axis; const r=Math.min(parent.dims[0],parent.dims[2])/2*R(1.15,1.5); const th=Math.max(0.1,r*R(0.12,0.3));
      const c=parent.center.clone(); c.setComponent(ax,c.getComponent(ax)+snap(R(-0.45,0.45)*parent.dims[1]));
      it=makeItem('rings',c,[r*2,th,r*2],ax,fills,colour);
    } else {
      const [ax,sgn]=pickFace(); const o1=(ax+1)%3,o2=(ax+2)%3;
      let dims, eaxis; const thin=Math.max(0.06,size*0.12);
      const prot=P.protrusion;
      switch(t){
        case 'cubes': dims=[Math.max(g,snap(size*R(0.4,1))), Math.max(g,snap(size*R(0.3,1)*(0.4+prot))), Math.max(g,snap(size*R(0.4,1)))]; eaxis=ax===1?1:ax; if(eaxis!==1){ /* depth along face normal */ } break;
        case 'planes': dims=[size*R(0.6,1.2), 0.05, size*R(0.6,1.2)]; eaxis=ax; if(rnd()<P.fins){ dims=[size*R(0.6,1.2), size*R(0.6,1.2), 0.05]; eaxis=o1; } break;
        case 'cylinders': { const r=Math.max(0.12,size*R(0.15,0.35)); dims=[r*2,size*R(0.4,1.4)*(0.4+prot),r*2]; eaxis=ax; break; }
        case 'discs': { const r=size*R(0.25,0.5); dims=[r*2,Math.max(0.06,r*0.15),r*2]; eaxis=ax; break; }
        case 'rods': { dims=[thin*0.7,size*R(1,2.5)*(0.4+prot),thin*0.7]; eaxis=ax; break; }
        case 'spheres': { const r=size*R(0.2,0.4); dims=[r*2,r*2,r*2]; eaxis=1; break; }
        case 'rings': { const r=size*R(0.2,0.4); dims=[r*2,Math.max(0.06,r*0.25),r*2]; eaxis=ax; break; }
      }
      const tmp=makeItem(t,new THREE.Vector3(),dims,eaxis,fills); const wh=[0,1,2].map(i=>(tmp.max[i]-tmp.min[i])/2);
      const c=new THREE.Vector3();
      c.setComponent(ax,(sgn>0?pmax[ax]:pmin[ax])+sgn*wh[ax]);
      for(const o of [o1,o2]){ const lo=pmin[o]+wh[o], hi=pmax[o]-wh[o];
        let v= hi<lo ? (pmin[o]+pmax[o])/2 : (P.alignCenter>rnd() ? (pmin[o]+pmax[o])/2 : snap(R(lo,hi))); c.setComponent(o,v); }
      it=makeItem(t,c,dims,eaxis,fills,colour);
    }
    if(!free(it,[parent])) continue;
    if(it.center.distanceTo(camera.position)<4) continue;
    it.depth=(parent.depth??0)+1; it.parent=parent;
    items.push(it); boxes.push(it); placed++;
    // repetition: copy the same element along the parent at a regular pitch
    if(P.repetition>0 && rnd()<P.repetition && t!=='rings'){
      const ax=[0,1,2].sort((a,b)=>(parent.max[b]-parent.min[b])-(parent.max[a]-parent.min[a]))[0];
      const ext=it.max[ax]-it.min[ax]; const pitch=ext+Math.max(g,ext*0.6);
      for(let s=-6;s<=6;s++){ if(!s) continue; const c=it.center.clone(); c.setComponent(ax,c.getComponent(ax)+s*pitch);
        const cp=makeItem(it.t,c,it.dims,it.axis,fills,it.c); if(cp.min[ax]<parent.min[ax]||cp.max[ax]>parent.max[ax]) continue;
        if(!free(cp,[parent])) continue; cp.depth=it.depth; items.push(cp); boxes.push(cp); placed++; }
    }
  }
  // symmetry
  if(P.symmetry!=='None'){
    const add=[]; const mirrors = P.symmetry==='Mirror X' ? [[-1,1]] : [[-1,1],[1,-1],[-1,-1]];
    for(const it of items){ for(const [mx,mz] of mirrors){ const c=it.center.clone(); c.x*=mx; c.z=mz<0? (-0.6*U*S*2 - c.z) : c.z;
      if(Math.abs(c.x-it.center.x)<1e-3 && Math.abs(c.z-it.center.z)<1e-3) continue;
      const cp=makeItem(it.t,c,it.dims,it.axis,fills,it.c); cp.ghost=it.ghost; let clash=false; for(const b of [...boxes,...add]){ if(b===it) continue; if(overlap(cp,b,0.02) && !(it.isAnchor && b.isAnchor)){clash=true;break;} } if(!clash) add.push(cp); } }
    items.push(...add); boxes.push(...add);
  }
  fixCoplanar(items);
  return {items, boxes};
}

// ---------- Megastructure v2: several distinct floating structures on a shared module + level grid, linked by bridges ----------
function genMega(types,fills){
  const items=[], boxes=[];
  const B=P.mBay, Hh=P.mLevelH;
  const pal=[P.f1,P.f2,P.f3,P.f4,P.f5,P.f6].map(c=>new THREE.Color(c||'#ffffff'));
  const COL = P.mFunctional ? {struct:pal[4], second:pal[5], encl:[pal[0],pal[1]], core:pal[2], serv:pal[3], detail:pal[5]} : null;
  const pick=(k)=>{ if(!COL) return fills[Math.floor(rnd()*fills.length)]; const v=COL[k]; return Array.isArray(v)? v[Math.floor(rnd()*v.length)] : v; };
  const overlap=(A,Bb,eps)=>A.min[0]<Bb.max[0]-eps&&A.max[0]>Bb.min[0]+eps&&A.min[1]<Bb.max[1]-eps&&A.max[1]>Bb.min[1]+eps&&A.min[2]<Bb.max[2]-eps&&A.max[2]>Bb.min[2]+eps;
  const free=(it,ex=[])=>{ for(const b of boxes){ if(ex.includes(b)) continue; if(overlap(it,b,0.01)) return false; } return true; };
  const add=(it,role)=>{ it.role=role; it.ghost= rnd()<P.mUnfinished*0.25 && role!=='core'; items.push(it); boxes.push(it); return it; };
  const has=t=>types.includes(t);
  const box=(x0,y0,z0,x1,y1,z1,role,t='cubes')=>makeItem(t,new THREE.Vector3((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),[x1-x0,y1-y0,z1-z0],1,fills,pick(role));
  const cyl=(cx,y0,cz,r,y1,role,t='cylinders')=>makeItem(t,new THREE.Vector3(cx,(y0+y1)/2,cz),[r*2,y1-y0,r*2],1,fills,pick(role));
  const slabT=Math.max(0.08,B*0.09), colW=Math.max(0.06,B*0.07);
  function addBrace(a,b,th,col){ const d=b.clone().sub(a); const len=d.length(); const mid=a.clone().add(b).multiplyScalar(0.5);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize()); const bh=BASEHALF.rods;
    const m=new THREE.Matrix4().compose(mid,q,new THREE.Vector3(th/(2*bh[0]),len/(2*bh[1]),th/(2*bh[2])));
    items.push({t:'rods',m,center:mid,dims:[th,len,th],axis:1,c:col,ghost:false,brace:true,role:'brace',min:[Math.min(a.x,b.x),Math.min(a.y,b.y),Math.min(a.z,b.z)],max:[Math.max(a.x,b.x),Math.max(a.y,b.y),Math.max(a.z,b.z)]}); }
  const clusters=[];
  // ---- cluster styles ----
  function frameCluster(cx,cz,nx,nz,L,yb){ const ox=cx-nx*B/2, oz=cz-nz*B/2; const gx=i=>ox+i*B, gz=j=>oz+j*B; let prev=null; const levels=[];
    const core = (rnd()<0.8) ? (()=>{ const i=Math.floor(rnd()*nx), j=Math.floor(rnd()*nz); const h=(L+1+Math.floor(rnd()*3))*Hh; const round=has('cylinders')&&rnd()<0.5;
        const it= round? cyl(gx(i)+B/2,yb-Hh*0.5,gz(j)+B/2,B*0.42,yb+h,'core') : box(gx(i)+B*0.08,yb-Hh*0.5,gz(j)+B*0.08,gx(i+1)-B*0.08,yb+h,gz(j+1)-B*0.08,'core'); return add(it,'core'); })() : null;
    for(let l=0;l<L;l++){ let r;
      if(!prev){ r={i0:0,i1:nx,j0:0,j1:nz}; if(nx>2&&rnd()<0.5) r.i1--; }
      else { const sh=()=> (rnd()<P.mCantilever? (rnd()<0.5?-1:1):0); r={i0:prev.i0+(rnd()<0.6?sh():1),i1:prev.i1+(rnd()<0.6?sh():-1),j0:prev.j0+(rnd()<0.6?sh():0),j1:prev.j1+(rnd()<0.6?sh():0)};
        r.i0=Math.max(-1,r.i0); r.j0=Math.max(-1,r.j0); r.i1=Math.min(nx+1,r.i1); r.j1=Math.min(nz+1,r.j1); if(r.i1-r.i0<1||r.j1-r.j0<1) break; }
      const y=yb+l*Hh; const slab=add(box(gx(r.i0),y-slabT,gz(r.j0),gx(r.i1),y,gz(r.j1),'struct'),'slab');
      if(prev){ for(let i=r.i0;i<=r.i1;i++) for(let j=r.j0;j<=r.j1;j++){ const sup=[[i-1,j-1],[i,j-1],[i-1,j],[i,j]].some(([a,b])=>a>=prev.i0&&a<prev.i1&&b>=prev.j0&&b<prev.j1);
          const x=Math.min(Math.max(gx(i),gx(r.i0)+colW/2),gx(r.i1)-colW/2), z=Math.min(Math.max(gz(j),gz(r.j0)+colW/2),gz(r.j1)-colW/2);
          if(sup){ const c=box(x-colW/2,y-Hh,z-colW/2,x+colW/2,y-slabT,z+colW/2,'struct'); if(free(c,[slab])) add(c,'column'); }
          else if(P.mBraces){ const bi=Math.min(Math.max(i,prev.i0),prev.i1), bj=Math.min(Math.max(j,prev.j0),prev.j1); const a=new THREE.Vector3(x,y-slabT,z), b=new THREE.Vector3(Math.min(Math.max(gx(bi),gx(prev.i0)+colW/2),gx(prev.i1)-colW/2),y-Hh+Hh*0.15,Math.min(Math.max(gz(bj),gz(prev.j0)+colW/2),gz(prev.j1)-colW/2)); if(a.distanceTo(b)>B*0.3) addBrace(a,b,colW*0.7,pick('second')); } } }
      // rooms (some cylinders) on the slab, below the next slab
      const nr=Math.round(P.mRooms*((r.i1-r.i0)*(r.j1-r.j0))/3+rnd()*0.8);
      for(let k=0;k<nr;k++){ const w=1+Math.floor(rnd()*Math.min(2,r.i1-r.i0)), d=1+Math.floor(rnd()*Math.min(2,r.j1-r.j0)); const i0=r.i0+Math.floor(rnd()*(r.i1-r.i0-w+1)), j0=r.j0+Math.floor(rnd()*(r.j1-r.j0-d+1)); const ins=B*0.14; const top=y+Hh-slabT-0.03;
        const it=(has('cylinders')&&w===d&&rnd()<0.35)? cyl(gx(i0)+w*B/2,y,gz(j0)+d*B/2,w*B/2-ins,top,'encl') : box(gx(i0)+ins,y,gz(j0)+ins,gx(i0+w)-ins,top,gz(j0+d)-ins,'encl'); if(free(it,[slab])) add(it,'room'); }
      levels.push({r,y,slab}); prev=r; }
    // top: roof detail
    const top=levels[levels.length-1]; if(top) roofDetail(top.slab, 2+Math.floor(rnd()*3));
    const bb=bounds(); return {kind:'frame',levels:levels.map(l=>({y:l.y,box:l.slab})),core};
  }
  function roundCluster(cx,cz,R0,L,yb){ const coreR=Math.max(B*0.35,R0*R(0.3,0.45)); const h=(L+1)*Hh+Hh*R(0,2);
    const core=add(cyl(cx,yb-Hh*0.6,cz,coreR,yb+h,'core'),'core'); const levels=[];
    for(let l=0;l<L;l++){ const y=yb+l*Hh; const rr=R0*R(0.7,1.1)*(1-0.25*P.mTaper*l/Math.max(1,L-1)); if(rnd()<0.18 && l>0) continue;
      const discT=slabT*1.2; const d=add(cyl(cx,y-discT,cz,rr,y,'struct',has('discs')?'cylinders':'cylinders'),'slab');
      const nCol=6+2*Math.floor(rnd()*2); if(l>0) for(let k=0;k<nCol;k++){ const a=k/nCol*Math.PI*2; const px=cx+Math.cos(a)*(rr-colW), pz=cz+Math.sin(a)*(rr-colW); const c=box(px-colW/2,y-Hh,pz-colW/2,px+colW/2,y-discT,pz+colW/2,'struct'); if(free(c,[d])) add(c,'column'); }
      if(has('rings')||true){ const ring=makeItem('rings',new THREE.Vector3(cx,y+Hh*0.5,cz),[coreR*2.5,Math.max(0.08,coreR*0.25),coreR*2.5],1,fills,pick('second')); if(rnd()<0.6&&free(ring,[core])) add(ring,'collar'); }
      if(rnd()<P.mRooms*0.6){ const a=Math.floor(rnd()*4)*Math.PI/2; const px=cx+Math.cos(a)*(coreR+(rr-coreR)/2), pz=cz+Math.sin(a)*(coreR+(rr-coreR)/2); const s=(rr-coreR)*0.7; const it=box(px-s/2,y,pz-s/2,px+s/2,y+Hh*0.7,pz+s/2,'encl'); if(free(it,[d])) add(it,'room'); }
      levels.push({y,box:d}); }
    if(has('spheres')){ const sr=coreR*R(0.9,1.4); const s=makeItem('spheres',new THREE.Vector3(cx,yb+h+sr*0.9,cz),[sr*2,sr*2,sr*2],1,fills,pick('detail')); if(free(s,[core])) add(s,'tank'); }
    return {kind:'round',levels,core};
  }
  function capsuleCluster(cx,cz,L,yb){ const w=B*R(0.8,1.2); const h=(L+2)*Hh; const prism=has('cylinders')&&rnd()<0.4;
    const core=add(prism? cyl(cx,yb-Hh,cz,w/2,yb+h,'core') : box(cx-w/2,yb-Hh,cz-w/2,cx+w/2,yb+h,cz+w/2,'core'),'core'); const levels=[];
    for(let l=0;l<L+1;l++){ const y=yb+l*Hh; const nf=1+Math.floor(rnd()*3);
      for(let k=0;k<nf;k++){ const face=Math.floor(rnd()*4); const cw=B*R(0.6,1.0), ch=Hh*R(0.6,0.9), cd=B*R(0.7,1.3); const horizCyl=has('cylinders')&&rnd()<0.3;
        let x0,x1,z0,z1; const off=R(-0.25,0.25)*w; if(face===0){x0=core.max[0];x1=x0+cd;z0=cz+off-cw/2;z1=z0+cw;} else if(face===1){x1=core.min[0];x0=x1-cd;z0=cz+off-cw/2;z1=z0+cw;} else if(face===2){z0=core.max[2];z1=z0+cd;x0=cx+off-cw/2;x1=x0+cw;} else {z1=core.min[2];z0=z1-cd;x0=cx+off-cw/2;x1=x0+cw;}
        let it; if(horizCyl){ const ax=(face<2)?0:2; const c=new THREE.Vector3((x0+x1)/2,y+ch/2,(z0+z1)/2); const len=ax===0?(x1-x0):(z1-z0); it=makeItem('cylinders',c,[ch,len,ch],ax,fills,pick('encl')); }
        else it=box(x0,y,z0,x1,y+ch,z1,'encl');
        if(free(it,[core])) add(it,'capsule'); }
      levels.push({y,box:core}); }
    if(has('rods')){ const mh=Hh*R(1.5,3); add(makeItem('rods',new THREE.Vector3(cx,yb+h+mh/2,cz),[B*0.06,mh,B*0.06],1,fills,pick('second')),'mast'); }
    return {kind:'capsule',levels,core};
  }
  function addRot(t,a,b,th,col,role){ const d=b.clone().sub(a); const len=d.length(); const mid=a.clone().add(b).multiplyScalar(0.5);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize()); const bh=BASEHALF[t];
    const m=new THREE.Matrix4().compose(mid,q,new THREE.Vector3(th/(2*bh[0]),len/(2*bh[1]),th/(2*bh[2])));
    items.push({t,m,center:mid,dims:[th,len,th],axis:1,c:col,ghost:false,brace:true,role,min:[Math.min(a.x,b.x)-th/2,Math.min(a.y,b.y)-th/2,Math.min(a.z,b.z)-th/2],max:[Math.max(a.x,b.x)+th/2,Math.max(a.y,b.y)+th/2,Math.max(a.z,b.z)+th/2]}); }
  // Pompidou-style: solid enclosed volume, structure + services worn on the outside
  function exoCluster(cx,cz,nx,nz,L,yb){ const ox=cx-nx*B/2, oz=cz-nz*B/2; const gx=i=>ox+i*B, gz=j=>oz+j*B; const e=B*0.38, cw=colW*1.1; const levels=[];
    const y0=yb-Hh*0.35, yTop=yb+L*Hh;
    for(let l=0;l<L;l++){ const y=yb+l*Hh;
      const slab=add(box(gx(0)-e-cw,y-slabT,gz(0)-e-cw,gx(nx)+e+cw,y,gz(nz)+e+cw,'struct'),'slab'); slab.ghost=false;
      const vol=add(box(gx(0),y,gz(0),gx(nx),y+Hh-slabT,gz(nz),'encl'),'wall'); vol.ghost=false;
      levels.push({y,box:slab}); }
    add(box(gx(0)-e-cw,yTop-slabT,gz(0)-e-cw,gx(nx)+e+cw,yTop,gz(nz)+e+cw,'struct'),'roof').ghost=false;
    const col=(x,z)=>{ const c=box(x-cw/2,y0,z-cw/2,x+cw/2,yTop+Hh*0.3,z+cw/2,'second'); c.role='exo'; c.ghost=false; items.push(c); boxes.push(c); };
    for(let i=0;i<=nx;i++){ col(gx(i),gz(0)-e); col(gx(i),gz(nz)+e); }
    for(let j=1;j<nz;j++){ col(gx(0)-e,gz(j)); col(gx(nx)+e,gz(j)); }
    if(P.mBraces) for(let l=0;l<L;l++){ const y=yb+l*Hh; for(let i=0;i<nx;i++){ if(rnd()>0.55) continue; for(const z of [gz(0)-e, gz(nz)+e]){ if(rnd()<0.5) continue;
        addRot('rods',new THREE.Vector3(gx(i),y,z),new THREE.Vector3(gx(i+1),y+Hh-slabT,z),cw*0.55,pick('second'),'brace');
        addRot('rods',new THREE.Vector3(gx(i+1),y,z),new THREE.Vector3(gx(i),y+Hh-slabT,z),cw*0.55,pick('second'),'brace'); } } }
    const sv=[pal[3],pal[0],pal[2],pal[5]]; const side=rnd()<0.5?1:-1; const zf= side>0? gz(nz)+e*2.1 : gz(0)-e*2.1;
    const nr=2+Math.floor(rnd()*3);
    for(let k=0;k<nr;k++){ const x=gx(0)+B*(0.5+k*R(0.7,1.1)); if(x>gx(nx)-B*0.3) break; const r=B*R(0.08,0.16);
      const it=makeItem('cylinders',new THREE.Vector3(x,(y0+yTop)/2,zf),[r*2,yTop-y0,r*2],1,fills,P.mFunctional? sv[k%sv.length] : pick('serv')); add(it,'riser').ghost=false; }
    if(has('cylinders') && rnd()<0.8){ const zf2= side>0? gz(0)-e*2.2 : gz(nz)+e*2.2; const steps=Math.min(L-1,3);
      for(let s=0;s<steps;s++){ const y=yb+s*Hh; const xa= s%2===0? gx(0)+B*0.3 : gx(nx)-B*0.3, xb= s%2===0? gx(nx)-B*0.3 : gx(0)+B*0.3;
        addRot('cylinders',new THREE.Vector3(xa,y+Hh*0.2,zf2),new THREE.Vector3(xb,y+Hh*1.2,zf2),B*0.32,P.mFunctional?pal[2]:pick('core'),'escalator'); } }
    roofDetail({min:[gx(0),0,gz(0)],max:[gx(nx),yTop,gz(nz)]},3);
    return {kind:'exo',levels,core:null};
  }
  function addPlank(a,b,w,t,col,role){ const d=b.clone().sub(a); const len=d.length(); const up=d.clone().normalize(); let side=new THREE.Vector3().crossVectors(up,new THREE.Vector3(0,1,0)); if(side.lengthSq()<1e-6) side.set(1,0,0); side.normalize(); const nrm=new THREE.Vector3().crossVectors(side,up).normalize();
    const bh=BASEHALF.cubes; const mid=a.clone().add(b).multiplyScalar(0.5); const m=new THREE.Matrix4().makeBasis(side.clone().multiplyScalar(w/(2*bh[0])),up.clone().multiplyScalar(len/(2*bh[1])),nrm.clone().multiplyScalar(t/(2*bh[2]))); m.setPosition(mid);
    items.push({t:'cubes',m,center:mid,dims:[w,len,t],axis:1,c:col,ghost:false,brace:true,role,min:[Math.min(a.x,b.x)-w/2,Math.min(a.y,b.y)-w/2,Math.min(a.z,b.z)-w/2],max:[Math.max(a.x,b.x)+w/2,Math.max(a.y,b.y)+w/2,Math.max(a.z,b.z)+w/2]}); }
  // stairs or ramp from parent slab top (r at y) up to child slab edge (c at ny)
  function connectFloors(r,c,y,ny,ps,cs){ const run=Math.max(B*0.8,(ny-y)*R(0.9,1.4)); const wdt=B*0.32; const opts=[];
    if(c.x0-r.x0>=run+wdt) opts.push({ax:0,dir:-1,edge:c.x0}); if(r.x1-c.x1>=run+wdt) opts.push({ax:0,dir:1,edge:c.x1}); if(c.z0-r.z0>=run+wdt) opts.push({ax:2,dir:-1,edge:c.z0}); if(r.z1-c.z1>=run+wdt) opts.push({ax:2,dir:1,edge:c.z1});
    if(!opts.length) return; const o=opts[Math.floor(rnd()*opts.length)]; const lo= o.ax===0? Math.max(c.z0,r.z0)+wdt : Math.max(c.x0,r.x0)+wdt, hi= o.ax===0? Math.min(c.z1,r.z1)-wdt : Math.min(c.x1,r.x1)-wdt; if(hi<lo) return; const across=lo+(hi-lo)*rnd();
    const top=o.edge, bot=o.edge+o.dir*run; const P3=(along,yy)=> o.ax===0? new THREE.Vector3(along,yy,across) : new THREE.Vector3(across,yy,along);
    if(rnd()<0.5 && has('cubes')){ // stairs: axis-aligned steps
      const n=Math.max(4,Math.round((ny-y)/(B*0.12))); const sr=run/n, sh=(ny-slabT-y)/n; let ok=true; const st=[];
      for(let k=0;k<n;k++){ const a0=bot-o.dir*sr*k, a1=a0-o.dir*sr; const yy0=y, yy1=y+sh*(k+1); const lo2=Math.min(a0,a1), hi2=Math.max(a0,a1);
        const it= o.ax===0? box(lo2,yy1-sh,across-wdt/2,hi2,yy1,across+wdt/2,'second') : box(across-wdt/2,yy1-sh,lo2,across+wdt/2,yy1,hi2,'second'); if(!free(it,[ps,cs])) { ok=false; break; } st.push(it); }
      if(ok) for(const it of st){ it.role='stair'; it.ghost=false; items.push(it); boxes.push(it); } }
    else addPlank(P3(bot,y+0.01),P3(top,ny-slabT*0.5),wdt,slabT*0.6,pick('serv'),'ramp'); }
  // Speculative "tree" structure: floors grow upward from a seed slab, branching, overhanging, sparse irregular supports
  function treeCluster(cx,cz,nx,nz,L,yb){ const levels=[]; const snap=v=>Math.round(v/(B/2))*(B/2); let budget=Math.round(L*P.mBranch*3+L);
    const jump=rnd()<P.mScaleJump; const seedW=snap(Math.max(B*1.5,nx*B*R(0.6,1)*(jump?1.8:1))), seedD=snap(Math.max(B*1.5,nz*B*R(0.6,1)*(jump?1.8:1)));
    const root={x0:cx-seedW/2,x1:cx+seedW/2,z0:cz-seedD/2,z1:cz+seedD/2};
    const mkSlab=(r,y)=>{ const it=box(r.x0,y-slabT,r.z0,r.x1,y,r.z1,'struct'); if(!free(it)) return null; add(it,'slab'); it.ghost=false; levels.push({y,box:it}); return it; };
    const post=(x,z,y0,y1,fat,ox0,ox1,oz0,oz1)=>{ const w=fat? B*R(0.25,0.4) : colW; for(let t=0;t<8;t++){ const it= (fat&&has('cylinders'))? cyl(x,y0,z,w/2,y1,'second') : box(x-w/2,y0,z-w/2,x+w/2,y1,z+w/2,'struct'); if(free(it)){ add(it,'post'); it.ghost=false; return; } if(ox0===undefined) return; x=ox0+w+rnd()*(ox1-ox0-2*w); z=oz0+w+rnd()*(oz1-oz0-2*w); } };
    const rooms=(r,y,top)=>{ const area=(r.x1-r.x0)*(r.z1-r.z0)/(B*B); const n=Math.round(P.mRooms*area*0.35+rnd()*0.7); const out=[];
      for(let k=0;k<n;k++){ const w=snap(R(B*0.7,Math.min(B*2,r.x1-r.x0))), d=snap(R(B*0.7,Math.min(B*2,r.z1-r.z0))); if(w<B*0.4||d<B*0.4) continue; const x0=r.x0+snap(R(0,Math.max(0,r.x1-r.x0-w))), z0=r.z0+snap(R(0,Math.max(0,r.z1-r.z0-d)));
        const ins=B*0.08; const h=Math.min(top-y-0.04, Hh*R(0.5,0.95)); const it=(has('cylinders')&&rnd()<0.3)? cyl((x0*2+w)/2,y,(z0*2+d)/2,Math.min(w,d)/2-ins,y+h,'encl') : box(x0+ins,y,z0+ins,x0+w-ins,y+h,z0+d-ins,'encl'); if(free(it)) { add(it,'room'); out.push(it);} } return out; };
    function grow(r,y,depth,curParent){ if(depth>=L || budget--<=0) return;
      const nKids = rnd()<P.mBranch*0.6 && (r.x1-r.x0)>B*2 ? 2+(rnd()<0.3?1:0) : 1;
      const H= rnd()<0.15? Hh*2 : Hh;
      for(let k=0,att=0;k<nKids && att<nKids*6;att++){
        const pw=r.x1-r.x0, pd=r.z1-r.z0; const shrink= nKids>1? R(0.4,0.65) : R(0.6,1.15);
        let w=snap(Math.max(B, pw*shrink)), d=snap(Math.max(B, pd*(nKids>1?R(0.5,1):R(0.6,1.15))));
        const ov=P.mOverhang; let x0, z0;
        if(nKids>1){ const slot=pw/nKids; x0=snap(r.x0+slot*k+R(-ov,ov)*w*0.4); } else x0=snap(r.x0+R(-ov*0.6,0.6)*w*0.5+(pw-w)*rnd());
        z0=snap(r.z0+(pd-d)*rnd()+R(-ov,ov)*d*0.35);
        const c={x0,x1:x0+w,z0,z1:z0+d}; const ny=y+H;
        // must overlap parent
        const ox0=Math.max(c.x0,r.x0), ox1=Math.min(c.x1,r.x1), oz0=Math.max(c.z0,r.z0), oz1=Math.min(c.z1,r.z1);
        if(ox1-ox0<B*0.4||oz1-oz0<B*0.4) continue;
        const s=mkSlab(c,ny); if(!s) continue; k++;
        // L/T wing at the same level
        if(rnd()<P.mPlanVariety){ const side=Math.floor(rnd()*4); const ww=snap(R(B,w*0.8)), wd=snap(R(B,d*0.9)); let wr;
          if(side===0) wr={x0:c.x1,x1:c.x1+ww,z0:c.z0+snap((d-wd)*rnd()),z1:0}; else if(side===1) wr={x0:c.x0-ww,x1:c.x0,z0:c.z0+snap((d-wd)*rnd()),z1:0}; else if(side===2) wr={z0:c.z1,z1:c.z1+wd,x0:c.x0+snap((w-ww)*rnd()),x1:0}; else wr={z0:c.z0-wd,z1:c.z0,x0:c.x0+snap((w-ww)*rnd()),x1:0};
          if(side<2) wr.z1=wr.z0+wd; else wr.x1=wr.x0+ww;
          const ws=mkSlab(wr,ny); if(ws){ rooms(wr,ny,ny+Hh-slabT); if(P.mBraces){ const ex= side===0? wr.x1-colW : side===1? wr.x0+colW : (wr.x0+wr.x1)/2, ez= side===2? wr.z1-colW : side===3? wr.z0+colW : (wr.z0+wr.z1)/2; const bx=Math.min(Math.max(ex,r.x0+colW),r.x1-colW), bz=Math.min(Math.max(ez,r.z0+colW),r.z1-colW); const a=new THREE.Vector3(ex,ny-slabT,ez), b=new THREE.Vector3(bx,y+0.02,bz); if(a.distanceTo(b)>B*0.4) addRot('rods',a,b,colW*0.8,pick('second'),'brace'); } } }
        // sparse supports in the overlap
        const np= rnd()<0.18 ? 1 : Math.max(1,Math.round(P.mColumns*R(1,4)));
        if(np===1 && rnd()<0.6){ post((ox0+ox1)/2,(oz0+oz1)/2,y,ny-slabT,true,ox0,ox1,oz0,oz1); }
        else for(let p=0;p<np;p++){ const px=ox0+colW+rnd()*(ox1-ox0-2*colW), pz=oz0+colW+rnd()*(oz1-oz0-2*colW); post(px,pz,y,ny-slabT,false,ox0,ox1,oz0,oz1); }
        // braces under overhangs
        if(P.mBraces){ for(const [ex,ez,in_] of [[c.x0,(c.z0+c.z1)/2,c.x0<r.x0-B*0.3],[c.x1,(c.z0+c.z1)/2,c.x1>r.x1+B*0.3],[(c.x0+c.x1)/2,c.z0,c.z0<r.z0-B*0.3],[(c.x0+c.x1)/2,c.z1,c.z1>r.z1+B*0.3]]){ if(!in_) continue;
            const bx=Math.min(Math.max(ex,r.x0+colW),r.x1-colW), bz=Math.min(Math.max(ez,r.z0+colW),r.z1-colW); const exx=Math.min(Math.max(ex,c.x0+colW),c.x1-colW), ezz=Math.min(Math.max(ez,c.z0+colW),c.z1-colW);
            addRot('rods',new THREE.Vector3(exx,ny-slabT,ezz),new THREE.Vector3(bx,y+H*0.25,bz),colW*0.8,pick('second'),'brace'); } }
        if(rnd()<P.mRamps) connectFloors(r,c,y,ny,curParent,s);
        grow(c,ny,depth+1,s);
        rooms(c,ny,ny+Hh-slabT);
      }
    }
    const s0=mkSlab(root,yb); if(!s0) return {kind:'tree',levels,core:null};
    // optional underside: hanging volume / pilotis below the seed
    if(rnd()<0.5){ const w=snap(R(B,seedW*0.6)), d=snap(R(B,seedD*0.6)); const x0=root.x0+snap((seedW-w)*rnd()), z0=root.z0+snap((seedD-d)*rnd()); const it=box(x0,yb-slabT-Hh*R(0.5,0.9),z0,x0+w,yb-slabT,z0+d,'encl'); if(free(it)) add(it,'hang'); }
    grow(root,yb,1,s0);
    rooms(root,yb,yb+Hh-slabT);
    // piercing volumes: a cylinder/prism punching up through several floors
    const nP=Math.round(P.mPierce*(1+rnd()*1.5));
    for(let k=0;k<nP;k++){ const base=levels[Math.floor(rnd()*Math.max(1,levels.length-1))]; if(!base) break; const b=base.box; const x=snap(R(b.min[0]+B*0.4,b.max[0]-B*0.4)), z=snap(R(b.min[2]+B*0.4,b.max[2]-B*0.4)); const rr=B*R(0.22,0.42);
      const pierced=levels.filter(l=>l.y>base.y && l.box.min[0]<x-rr && l.box.max[0]>x+rr && l.box.min[2]<z-rr && l.box.max[2]>z+rr);
      const h=Hh*R(2.6,3.6); const it=(has('cylinders')&&rnd()<0.65)? cyl(x,base.y,z,rr,base.y+h,'core') : box(x-rr,base.y,z-rr,x+rr,base.y+h,z+rr,'core');
      const ignore=[b,...levels.map(l=>l.box)]; if(free(it,ignore)){ add(it,'pierce'); it.ghost=false; } }
    // scale jump: a tiny tower on the biggest slab
    if(jump || rnd()<P.mScaleJump*0.5){ const big=levels.reduce((m,l)=>{ const a=(l.box.max[0]-l.box.min[0])*(l.box.max[2]-l.box.min[2]); return a>m.a?{a,l}:m; },{a:0,l:null}).l;
      if(big){ const b=big.box; const tw=B*R(0.4,0.6), th=Hh*R(0.35,0.5); let x=R(b.min[0]+tw,b.max[0]-tw), z=R(b.min[2]+tw,b.max[2]-tw); let y=big.y; const n=4+Math.floor(rnd()*5); let prevS=b;
        for(let k=0;k<n;k++){ const sz=tw*R(0.8,1.3); const it=box(x-sz/2,y,z-sz/2,x+sz/2,y+th*0.85,z+sz/2,k%3===2?'core':'encl'); if(!free(it,[prevS])) break; add(it,'mini'); it.ghost=false; const sl=box(x-sz*0.7,y+th*0.85,z-sz*0.7,x+sz*0.7,y+th*0.85+slabT*0.5,z+sz*0.7,'struct'); if(!free(sl,[it])) break; add(sl,'mini'); sl.ghost=false; prevS=sl; y+=th*0.85+slabT*0.5; x+=R(-0.15,0.15)*tw; z+=R(-0.15,0.15)*tw; }
        if(has('rods')){ const mh=Hh*R(0.6,1.2); const m=makeItem('rods',new THREE.Vector3(x,y+mh/2,z),[B*0.03,mh,B*0.03],1,fills,pick('second')); if(free(m,[prevS])) add(m,'mast'); } } }
    const tops=levels.slice(-3); for(const t of tops) roofDetail(t.box,1+Math.floor(rnd()*2));
    return {kind:'tree',levels,core:null};
  }
  function roofDetail(t,n){ for(let k=0;k<n;k++){ const q=B/4; const sx=t.min[0]+q*Math.round(R(0.5,(t.max[0]-t.min[0])/q-0.5)), sz=t.min[2]+q*Math.round(R(0.5,(t.max[2]-t.min[2])/q-0.5)); const kind=rnd(); let it;
      if(kind<0.35&&has('cylinders')){ const rr=q*R(0.5,1.2), h=q*R(1,3); it=cyl(sx,t.max[1],sz,rr,t.max[1]+h,'detail'); }
      else if(kind<0.55&&has('spheres')){ const rr=q*R(0.6,1.2); it=makeItem('spheres',new THREE.Vector3(sx,t.max[1]+rr,sz),[rr*2,rr*2,rr*2],1,fills,pick('detail')); }
      else if(kind<0.85){ const w=q*R(0.6,1.6), h=q*R(0.4,1.2), d=q*R(0.6,1.6); it=box(sx-w/2,t.max[1],sz-d/2,sx+w/2,t.max[1]+h,sz+d/2,'detail'); }
      else { const h=Hh*R(0.8,2.2); it=makeItem('rods',new THREE.Vector3(sx,t.max[1]+h/2,sz),[q*0.18,h,q*0.18],1,fills,pick('second')); }
      if(free(it,[t])) add(it,'detail'); } }
  function bounds(){ return null; }
  // ---- place clusters on a loose ring with gaps, at different base levels ----
  const N=Math.round(P.mClusters); const placed=[];
  for(let c=0;c<N;c++){
    let style = c===0 ? 'frame' : (rnd()<P.mOtherTypes? (rnd()<0.5?'round':'capsule') : 'frame'); if(style==='frame' && rnd()<P.mExo) style='exo';
    const L=Math.max(2,Math.round(P.mLevels*R(0.45,1.2)));
    const nx=2+Math.floor(rnd()*Math.max(1,P.mBaysX-1)), nz=2+Math.floor(rnd()*Math.max(1,P.mBaysZ-1));
    const foot = (style==='frame'||style==='exo')? Math.max(nx,nz)*B+B : style==='round'? B*R(1.6,2.4)*2 : B*3;
    let cx=0,cz=0,ok=false;
    for(let t=0;t<60&&!ok;t++){ const a=rnd()*Math.PI*2, d=(c===0?0:R(0.8,1.6)*foot+ B*2)*P.mSpread; cx=Math.round((Math.cos(a)*d)/B)*B; cz=Math.round((Math.sin(a)*d)/B)*B;
      ok=placed.every(p=>Math.hypot(p.cx-cx,p.cz-cz)>(p.foot+foot)/2+B*1.2); }
    if(!ok) continue;
    const yb=(Math.floor(rnd()*5)-2)*Hh*(P.mPlinth?0:1);
    let cl; if(style==='frame' && rnd()<P.mTree) cl=treeCluster(cx,cz,nx,nz,Math.max(4,L),yb); else if(style==='exo') cl=exoCluster(cx,cz,Math.max(nx,3),Math.max(2,nz),L,yb); else if(style==='frame') cl=frameCluster(cx,cz,nx,nz,L,yb); else if(style==='round') cl=roundCluster(cx,cz,B*R(1.6,2.4),L,yb); else cl=capsuleCluster(cx,cz,L,yb);
    cl.cx=cx; cl.cz=cz; cl.foot=foot; clusters.push(cl); placed.push({cx,cz,foot});
  }
  // ---- bridges / tubes between clusters at shared levels ----
  const nb=Math.round(P.mBridges);
  for(let k=0;k<nb*4 && k<200;k++){ if(items.filter(i=>i.role==='bridge').length>=nb) break;
    const A=clusters[Math.floor(rnd()*clusters.length)], Bc=clusters[Math.floor(rnd()*clusters.length)]; if(!A||!Bc||A===Bc) continue;
    const la=A.levels[Math.floor(rnd()*A.levels.length)]; if(!la) continue; const lb=Bc.levels.find(l=>Math.abs(l.y-la.y)<1e-3); if(!lb) continue;
    const a=la.box, b=lb.box; const ax= Math.abs(A.cx-Bc.cx)>Math.abs(A.cz-Bc.cz)?0:2, o=ax===0?2:0;
    const [Lb,Rb]= a.max[ax]<b.min[ax]?[a,b]:(b.max[ax]<a.min[ax]?[b,a]:[null,null]); if(!Lb) continue;
    const o0=Math.max(Lb.min[o],Rb.min[o]), o1=Math.min(Lb.max[o],Rb.max[o]); if(o1-o0<B*0.3) continue;
    const len=Rb.min[ax]-Lb.max[ax]; if(len<B*0.5) continue; const oc=(o0+o1)/2; const tube=has('cylinders')&&rnd()<0.45; const th=tube? B*0.28 : B*0.35;
    const c=new THREE.Vector3(); c.setComponent(ax,(Lb.max[ax]+Rb.min[ax])/2); c.setComponent(o,oc); c.y= tube? la.y+th/2+0.02 : la.y-slabT/2;
    const it= tube? makeItem('cylinders',c,[th,len,th],ax,fills,pick('serv')) : makeItem('cubes',c,ax===0?[len,slabT,th]:[th,slabT,len],1,fills,pick('struct'));
    if(!free(it,[a,b])) continue; add(it,'bridge');
    if(!tube && P.mRailings>0 && has('rods')){ const pw=Math.max(0.025,B*0.018), ph=B*0.22; for(const side of [-1,1]){ const rc=c.clone(); rc.y=la.y+ph; rc.setComponent(o,oc+side*(th/2-pw)); const rl=makeItem('rods',rc,[pw,len,pw],ax,fills,pick('second')); if(free(rl,[a,b])) add(rl,'rail'); } } }
  // ---- unresolved fragments: a few bridges to nowhere / bare slabs ----
  for(let k=0;k<Math.round(P.mUnfinished*4);k++){ const A=clusters[Math.floor(rnd()*clusters.length)]; if(!A) break; const l=A.levels[Math.floor(rnd()*A.levels.length)]; if(!l) continue; const b=l.box; const ax=rnd()<0.5?0:2; const s=rnd()<0.5?-1:1; const len=B*R(0.8,1.8); const th=B*0.3;
    const c=new THREE.Vector3((b.min[0]+b.max[0])/2,l.y-slabT/2,(b.min[2]+b.max[2])/2); c.setComponent(ax,(s>0?b.max[ax]:b.min[ax])+s*len/2);
    const it=makeItem('cubes',c,ax===0?[len,slabT,th]:[th,slabT,len],1,fills,pick('struct')); if(free(it,[b])) add(it,'fragment'); }
  if(P.mPlinth && boxes.length){ let mn=[1e9,1e9],mx=[-1e9,-1e9]; for(const b of boxes){ mn[0]=Math.min(mn[0],b.min[0]); mn[1]=Math.min(mn[1],b.min[2]); mx[0]=Math.max(mx[0],b.max[0]); mx[1]=Math.max(mx[1],b.max[2]); } const ymin=Math.min(...boxes.map(b=>b.min[1])); add(box(mn[0]-B*0.5,ymin-B*0.25,mn[1]-B*0.5,mx[0]+B*0.5,ymin,mx[1]+B*0.5,'struct'),'plinth'); }
  fixCoplanar(items.filter(i=>!i.brace));
  // recentre
  if(items.length){ let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; for(const b of items) for(let i=0;i<3;i++){ mn[i]=Math.min(mn[i],b.min[i]); mx[i]=Math.max(mx[i],b.max[i]); }
    const c=[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2]; const T=new THREE.Matrix4().makeTranslation(-c[0],-c[1],-c[2]);
    for(const it of items){ it.m=T.clone().multiply(it.m); for(let i=0;i<3;i++){ it.min[i]-=c[i]; it.max[i]-=c[i]; } if(it.center){ it.center.x-=c[0]; it.center.y-=c[1]; it.center.z-=c[2]; } } }
  return {items, boxes};
}

// ---------- KIT layout: parts library (trusses, cage towers, pod spines, ring trusses, cables, decks) composed for a low hero camera ----------
function genKit(types,fills){
  const items=[];
  const pal=[P.f1,P.f2,P.f3,P.f4,P.f5,P.f6].map(c=>new THREE.Color(c||'#ffffff'));
  const lineCol=new THREE.Color(P.kLatticeColour||P.line||'#2b2a4a');
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  const pickFill=()=>pal[Math.floor(rnd()*4)];
  const has=t=>types.includes(t);
  function seg(a,b,th,col,ghost=false){ const d=b.clone().sub(a); const len=d.length(); if(len<1e-4) return; const mid=a.clone().add(b).multiplyScalar(0.5);
    const q=new THREE.Quaternion().setFromUnitVectors(V(0,1,0),d.clone().normalize()); const bh=BASEHALF.rods;
    const m=new THREE.Matrix4().compose(mid,q,V(th/(2*bh[0]),len/(2*bh[1]),th/(2*bh[2])));
    items.push({t:'rods',m,center:mid,dims:[th,len,th],axis:1,c:col||lineCol,ghost,min:[Math.min(a.x,b.x),Math.min(a.y,b.y),Math.min(a.z,b.z)],max:[Math.max(a.x,b.x),Math.max(a.y,b.y),Math.max(a.z,b.z)]}); }
  function solid(t,c,dims,col,axis=1,ghost=false){ const it=makeItem(t,c,dims,axis,fills,col||pickFill()); it.ghost=ghost; items.push(it); return it; }
  function plank(a,b,w,thk,col){ const d=b.clone().sub(a); const len=d.length(); const up=d.clone().normalize(); let side=new THREE.Vector3().crossVectors(up,V(0,1,0)); if(side.lengthSq()<1e-6) side.set(1,0,0); side.normalize(); const nrm=new THREE.Vector3().crossVectors(side,up).normalize();
    const bh=BASEHALF.cubes; const mid=a.clone().add(b).multiplyScalar(0.5); const m=new THREE.Matrix4().makeBasis(side.clone().multiplyScalar(w/(2*bh[0])),up.clone().multiplyScalar(len/(2*bh[1])),nrm.clone().multiplyScalar(thk/(2*bh[2]))); m.setPosition(mid);
    items.push({t:'cubes',m,center:mid,dims:[w,len,thk],axis:1,c:col||pickFill(),ghost:false,min:[Math.min(a.x,b.x)-w,Math.min(a.y,b.y)-w,Math.min(a.z,b.z)-w],max:[Math.max(a.x,b.x)+w,Math.max(a.y,b.y)+w,Math.max(a.z,b.z)+w]}); }
  const LT=()=>P.kMember; // member thickness
  // --- truss between two points (triangular or box section) ---
  function truss(a,b,w,opts={}){ const d=b.clone().sub(a); const len=d.length(); const dir=d.clone().normalize(); let s=new THREE.Vector3().crossVectors(dir,V(0,1,0)); if(s.lengthSq()<1e-6) s.set(1,0,0); s.normalize(); const u=new THREE.Vector3().crossVectors(s,dir).normalize();
    const box=opts.box ?? rnd()<0.5; const offs= box? [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]] : [[-.5,-.29],[.5,-.29],[0,.58]];
    const n=Math.max(2,Math.round(len/(w*P.kPanel))); const th=LT()*(opts.heavy?1.6:1); const col=opts.col||(P.kDarkLattice? lineCol : pal[[0,1,3,4,5][Math.floor(rnd()*5)]]);
    const pt=(i,k)=>a.clone().addScaledVector(dir,len*i/n).addScaledVector(s,offs[k][0]*w).addScaledVector(u,offs[k][1]*w);
    for(let k=0;k<offs.length;k++) seg(pt(0,k),pt(n,k),th*1.4,col);
    for(let i=0;i<=n;i++){ for(let k=0;k<offs.length;k++){ seg(pt(i,k),pt(i,(k+1)%offs.length),th,col); if(i<n) seg(pt(i,k),pt(i+1,(k+1)%offs.length),th*0.8,col); } }
    if(opts.deck){ const c=a.clone().add(b).multiplyScalar(0.5).addScaledVector(u,-0.5*w*(box?1:0.58)); plank(a.clone().addScaledVector(u,-0.5*w),b.clone().addScaledVector(u,-0.5*w),w*0.95,w*0.06,opts.deckCol); }
  }
  // --- cage tower: lathe of ribs + rings following a profile ---
  function cage(base,h,r0,r1,opts={}){ const nr=opts.ribs||Math.round(P.kRibs); const nRing=opts.rings||Math.round(h/(r0*0.5)); const bulge=opts.bulge??R(-0.25,0.35); const segs=14; const col=opts.col||pal[3+Math.floor(rnd()*2)];
    const prof=t=> (r0+(r1-r0)*t)*(1+bulge*Math.sin(Math.PI*t));
    const P3=(k,t)=>{ const a=k/nr*Math.PI*2+(opts.twist||0)*t; const r=prof(t); return V(base.x+Math.cos(a)*r, base.y+h*t, base.z+Math.sin(a)*r); };
    for(let k=0;k<nr;k++) for(let i=0;i<segs;i++) seg(P3(k,i/segs),P3(k,(i+1)/segs),LT()*1.2,col);
    for(let j=0;j<=nRing;j++){ const t=j/nRing; for(let k=0;k<nr;k++) seg(P3(k,t),P3(k+1,t),LT(),col); }
    return {base,h,prof};
  }
  // --- pod spine: central mast with stacked pods (solid pastel) ---
  function podSpine(base,h,r,opts={}){ const mast=r*0.25; solid(has('cylinders')?'cylinders':'cubes',V(base.x,base.y+h/2,base.z),[mast*2,h,mast*2],pal[2]);
    let y=base.y+h*R(0.05,0.2); while(y<base.y+h*0.95){ const ph=r*R(0.35,0.8); const n=1+Math.floor(rnd()*3);
      for(let k=0;k<n;k++){ const a=rnd()*Math.PI*2, d=r*R(0.3,0.75); const w=r*R(0.4,0.9), dd=r*R(0.4,0.8); const c=V(base.x+Math.cos(a)*d,y+ph/2,base.z+Math.sin(a)*d);
        const t= has('cylinders')&&rnd()<0.25? 'cylinders' : 'cubes'; solid(t,c,[w,ph,dd],pickFill()); if(rnd()<0.3) seg(V(base.x,y,base.z),V(c.x,y,c.z),LT()*1.4,lineCol); }
      y+=ph*R(1.0,1.5); }
  }
  // --- ring truss (torus made of truss panels), horizontal or tilted ---
  function ringTruss(c,R0,w,tilt=0){ const n=Math.max(12,Math.round(R0*2*Math.PI/(w*1.2))); const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt,rnd()*Math.PI,0)); const col=pal[Math.floor(rnd()*2)];
    const pt=(i,rr,yy)=>{ const a=i/n*Math.PI*2; return V(Math.cos(a)*rr,yy,Math.sin(a)*rr).applyQuaternion(q).add(c); };
    const rs=[[R0-w/2,-w/2],[R0+w/2,-w/2],[R0+w/2,w/2],[R0-w/2,w/2]];
    for(let i=0;i<n;i++){ for(let k=0;k<4;k++){ seg(pt(i,...rs[k]),pt(i+1,...rs[k]),LT()*1.4,col); seg(pt(i,...rs[k]),pt(i,...rs[(k+1)%4]),LT(),col); seg(pt(i,...rs[k]),pt(i+1,...rs[(k+1)%4]),LT()*0.8,col); } }
  }
  // --- catenary cable bundle ---
  function cables(a,b,n,sag,col){ for(let k=0;k<n;k++){ const jit=V(R(-1,1),R(-1,1),R(-1,1)).multiplyScalar(P.kMember*6); const A=a.clone().add(jit), Bp=b.clone().add(jit); const s=sag*R(0.7,1.3); const segs=20; let prev=A;
      for(let i=1;i<=segs;i++){ const t=i/segs; const p=A.clone().lerp(Bp,t); p.y-=s*4*t*(1-t); seg(prev,p,LT()*1.3,col); prev=p; } } }
  // --- space-frame deck (grid + diagonals) ---
  function deck(c,w,d,cell,col){ const nx=Math.round(w/cell), nz=Math.round(d/cell); const x0=c.x-w/2, z0=c.z-d/2; const y=c.y, y2=c.y-cell*0.7;
    for(let i=0;i<=nx;i++) seg(V(x0+i*cell,y,z0),V(x0+i*cell,y,z0+d),LT(),col); for(let j=0;j<=nz;j++) seg(V(x0,y,z0+j*cell),V(x0+w,y,z0+j*cell),LT(),col);
    for(let i=0;i<nx;i++) for(let j=0;j<nz;j++){ const m=V(x0+(i+.5)*cell,y2,z0+(j+.5)*cell); for(const [dx,dz] of [[0,0],[1,0],[0,1],[1,1]]) seg(m,V(x0+(i+dx)*cell,y,z0+(j+dz)*cell),LT()*0.8,col); }
    if(P.kDeckSolid) plank(V(c.x,y+0.02,z0),V(c.x,y+0.02,z0+d),w,cell*0.08,pal[Math.floor(rnd()*2)]);
  }
  // ---------- composition: camera at origin-ish, low, looking up ----------
  const eyeH=P.kEye, D=P.kDepth;
  const heroes=[]; const nH=Math.round(P.kHeroes);
  const xs = nH===1? [R(-0.2,0.2)] : nH===2? [-0.5,0.45] : [-0.65,0.05,0.6];
  for(let i=0;i<nH;i++){ const dist=D*R(0.8,1.4)*(i===1&&nH===3?1.5:1); const x=xs[i]*dist*1.1+R(-1,1); const z=-dist; const base=V(x,-eyeH,z);
    const h=D*R(2.0,3.0)*P.kHeight; const r0=D*R(0.14,0.24)*P.kGirth; const style=rnd();
    if(style<0.45){ // cage cone with pods inside, crown on top
      const r1=r0*R(0.35,0.7); const cg=cage(base,h*0.55,r0,r1); podSpine(V(x,-eyeH+h*0.05,z),h*0.9,r0*0.8);
      if(rnd()<P.kRings) ringTruss(V(x,-eyeH+h*R(0.75,0.95),z),r0*R(1.1,1.8),r0*0.14,R(-0.25,0.25));
      else cage(V(x,-eyeH+h*0.6,z),h*0.35,r1,r0*R(1.0,1.6),{bulge:R(-0.1,0.2),col:pal[0]}); }
    else if(style<0.75){ // hyperboloid cage + spine + crown pods
      cage(base,h*0.75,r0,r0*R(0.8,1.2),{bulge:-0.35,twist:R(0.6,1.2)}); podSpine(V(x,-eyeH+h*0.2,z),h*0.95,r0*0.9);
      if(rnd()<P.kRings) ringTruss(V(x,-eyeH+h*0.9,z),r0*R(1.2,2),r0*0.15,R(-0.3,0.3)); }
    else { // stacked pod tower on a square truss mast
      const w=r0*0.9; for(const [dx,dz] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {} truss(base,V(x,-eyeH+h,z),w,{box:true,col:pal[4]}); podSpine(V(x,-eyeH+h*0.15,z),h*0.85,r0*1.1);
      cage(V(x,-eyeH+h*0.7,z),h*0.25,r0*0.9,r0*1.5,{bulge:0.1,col:pal[1]}); }
    heroes.push({x,z,h,r0,base}); }
  // background towers (smaller, farther)
  for(let i=0;i<Math.round(P.kBackground);i++){ const dist=D*R(2.2,3.5); const x=R(-1,1)*dist*0.9; const z=-dist; const h=D*R(1.5,3); const r0=D*R(0.1,0.18);
    if(rnd()<0.5){ cage(V(x,-eyeH-2,z),h*0.6,r0,r0*0.6); podSpine(V(x,-eyeH,z),h,r0*0.7); } else { truss(V(x,-eyeH-2,z),V(x,-eyeH+h,z),r0,{box:true}); podSpine(V(x,-eyeH+h*0.3,z),h*0.6,r0); } }
  // bridges between heroes and off-frame
  const nb=Math.round(P.kBridges);
  for(let k=0;k<nb;k++){ const A=heroes[Math.floor(rnd()*heroes.length)]; if(!A) break; const ya=-eyeH+A.h*R(0.3,0.8);
    let bpt; const Bh=heroes[Math.floor(rnd()*heroes.length)];
    if(Bh && Bh!==A && rnd()<0.6) bpt=V(Bh.x,-eyeH+Bh.h*R(0.3,0.8),Bh.z); else { const a=R(0,Math.PI*2); bpt=V(A.x+Math.cos(a)*D*R(2,4),ya+R(-0.4,0.6)*D,A.z+Math.sin(a)*D*R(1,3)); }
    truss(V(A.x,ya,A.z),bpt,D*R(0.05,0.11),{deck:rnd()<0.4,deckCol:pal[Math.floor(rnd()*2)]}); }
  // foreground: big bridge/deck passing near the camera, cropped
  if(P.kForeground>0){ const y=-eyeH+R(0.2,0.6); const a=V(-D*2.5,y,-D*R(0.2,0.5)), b=V(D*2.5,y+R(-0.5,1.5),-D*R(0.3,0.9)); if(rnd()<0.5) truss(a,b,D*0.12*P.kForeground,{deck:true,heavy:true,deckCol:pal[Math.floor(rnd()*2)]}); else deck(V(0,y,-D*0.6),D*3,D*0.6,D*0.12,pal[4]);
    if(rnd()<0.6){ const x=R(-1,1)*D*0.5; truss(V(x,-eyeH-3,-D*0.35),V(x+R(-1,1),D*3,-D*0.5),D*0.1,{box:true,col:pal[3]}); } }
  // overhead truss crossing the sky
  if(P.kOverhead>0){ for(let k=0;k<Math.round(P.kOverhead);k++){ const y=D*R(1.6,2.6); truss(V(-D*3,y,-D*R(0.5,2)),V(D*3,y+R(-1,1)*D*0.5,-D*R(0.5,2)),D*R(0.08,0.15),{box:rnd()<0.5,col:pal[Math.floor(rnd()*2)]}); } }
  // cables
  for(let k=0;k<Math.round(P.kCables);k++){ const A=heroes[Math.floor(rnd()*heroes.length)]; if(!A) break; const a=V(A.x,-eyeH+A.h*R(0.4,0.95),A.z); const b= rnd()<0.5&&heroes.length>1? (()=>{ const B2=heroes[Math.floor(rnd()*heroes.length)]; return V(B2.x,-eyeH+B2.h*R(0.4,0.95),B2.z); })() : V(a.x+R(-1,1)*D*2,-eyeH+R(0,0.5),a.z+R(0.2,1)*D);
    if(a.distanceTo(b)<D*0.3) continue; cables(a,b,3+Math.floor(rnd()*6),a.distanceTo(b)*R(0.08,0.25),pal[Math.floor(rnd()*pal.length)]); }
  window.__kitCam={pos:V(0,0,D*0.15), target:V(0,D*P.kLookUp,-D)};
  return {items,boxes:items};
}

function build(){
  clearScene();
  rnd=mulberry32(P.seed>>>0);
  const types=['cubes','planes','cylinders','discs','spheres','rods','rings'].filter(t=>P[t]);
  if(!types.length) { needsRender=true; return; }
  const fills=[P.f1,P.f2,P.f3,P.f4,P.f5,P.f6].filter(Boolean).map(c=>new THREE.Color(c));
  const per={}; types.forEach(t=>per[t]=[]);
  const N=P.count, S=P.spread;
  const dummy=new THREE.Object3D();
  const up=new THREE.Vector3(0,1,0);
  // burst centre / axis
  const centre=new THREE.Vector3(-4*S,3*S,-6*S);
  const placedDisc=[]; // for wall packing
  const HALF={cubes:[0.5,0.5,0.5],planes:[0.7,0.5,0.02],cylinders:[0.5,0.6,0.5],discs:[0.75,0.06,0.75],spheres:[0.6,0.6,0.6],rods:[0.06,3,0.06],rings:[0.72,0.72,0.12]};
  const sizes=[]; for(let i=0;i<N;i++) sizes.push(logRand(P.sizeMin,P.sizeRange)); sizes.sort((a,b)=>b-a);
  const smallCut=P.sizeMin*Math.pow(P.sizeRange,0.45);
  const caps=[];
  const segDist=(p1,q1,p2,q2)=>{ const d1=q1.clone().sub(p1), d2=q2.clone().sub(p2), r=p1.clone().sub(p2); const a=d1.dot(d1), e=d2.dot(d2), f=d2.dot(r); let s_=0,t_=0;
    if(a<=1e-9&&e<=1e-9) return p1.distanceTo(p2); if(a<=1e-9){ t_=THREE.MathUtils.clamp(f/e,0,1); } else { const c=d1.dot(r); if(e<=1e-9){ s_=THREE.MathUtils.clamp(-c/a,0,1);} else { const b=d1.dot(d2), den=a*e-b*b; s_= den!==0?THREE.MathUtils.clamp((b*f-c*e)/den,0,1):0; t_=(b*s_+f)/e; if(t_<0){t_=0;s_=THREE.MathUtils.clamp(-c/a,0,1);} else if(t_>1){t_=1;s_=THREE.MathUtils.clamp((b-c)/a,0,1);} } }
    return p1.clone().addScaledVector(d1,s_).distanceTo(p2.clone().addScaledVector(d2,t_)); };
  const capsuleOf=(t,pos,q,sc)=>{ const h=HALF[t].map((v,i)=>v*[sc.x,sc.y,sc.z][i]); const ord=[0,1,2].sort((a,b)=>h[b]-h[a]); const r=h[ord[1]]; const hl=Math.max(0,h[ord[0]]-r);
    const ax=new THREE.Vector3(ord[0]===0?1:0,ord[0]===1?1:0,ord[0]===2?1:0).applyQuaternion(q); return {a:pos.clone().addScaledVector(ax,-hl), b:pos.clone().addScaledVector(ax,hl), r, c:pos.clone(), R:hl+r}; };
  let BOXES=[]; window.__boxes=[];
  if(P.layout==='Kit'){ const res=genKit(types,fills); BOXES=res.boxes; window.__boxes=res.boxes; for(const o of res.items){ (per[o.t]||(per[o.t]=[])).push(o);} } else   if(P.layout==='Megastructure'){ const res=genMega(types,fills); BOXES=res.boxes; window.__boxes=res.boxes; for(const o of res.items){ (per[o.t]||(per[o.t]=[])).push(o);} } else if(P.layout==='Structures'){ const res=genStructures(types,fills); BOXES=res.boxes; window.__boxes=res.boxes; for(const o of res.items) per[o.t].push(o); } else {
  for(let i=0;i<N;i++){
    const t=types[Math.floor(rnd()*types.length)];
    const size0=sizes[i]; let tries=(P.avoid && size0<smallCut)?10:1; let placedOK=false;
    while(tries-- > 0 && !placedOK){
    let size=size0;
    const pos=new THREE.Vector3(); const q=new THREE.Quaternion(); const sc=new THREE.Vector3(size,size,size);
    if(P.layout==='Architectural'){
      const g=1.0*S; const snap=v=>Math.round(v/g)*g;
      const cl=Math.floor(rnd()*5); const cx=[-6,4,-1,8,-9][cl]*S, cz=[-4,-8,2,-12,-10][cl]*S;
      pos.set(snap(cx+R(-5,5)*S), snap(R(-14,14)*S), snap(cz+R(-5,5)*S));
      const axis=rnd();
      const rot = axis<0.55? new THREE.Euler(0,0,0) : (axis<0.8? new THREE.Euler(0,0,Math.PI/2) : new THREE.Euler(Math.PI/2,0,0));
      q.setFromEuler(rot);
      if(t==='cubes'){ const a=[1,R(1,6),1]; if(rnd()<0.4){a[0]=R(1,3);a[2]=R(1,3);} sc.set(size*a[0],size*a[1],size*a[2]); q.identity(); if(axis>0.6) q.setFromEuler(new THREE.Euler(0,0,Math.PI/2)); }
      if(t==='planes'){ q.setFromEuler([new THREE.Euler(0,0,0),new THREE.Euler(0,Math.PI/2,0),new THREE.Euler(Math.PI/2,0,0)][Math.floor(rnd()*3)]); sc.set(size*R(1,4),size*R(1,4),size); }
      if(t==='cylinders'){ sc.set(size,size*R(1,6),size); }
      if(t==='rods'){ sc.set(size*0.6,size*R(0.5,3),size*0.6); }
      if(t==='rings'){ q.setFromEuler(axis<0.6?new THREE.Euler(Math.PI/2,0,0):new THREE.Euler(0,0,0)); }
      if(t==='discs'){ if(axis<0.6) q.identity(); }
    } else if(P.layout==='Scatter'){
      pos.set(R(-12,12)*S,R(-9,9)*S,R(-14,6)*S);
      q.setFromEuler(new THREE.Euler(R(0,6.283),R(0,6.283),R(0,6.283)));
    } else if(P.layout==='Burst'){
      // rays out of a centre; objects aligned along the ray
      const dir=new THREE.Vector3(R(-1,1),R(-1,1),R(-1,1)).normalize();
      const dist=Math.pow(rnd(),0.6)*22*S+1.5;
      pos.copy(centre).addScaledVector(dir,dist);
      const along=new THREE.Quaternion().setFromUnitVectors(up,dir);
      if(t==='discs'||t==='planes'||t==='rings'){ // face roughly along the ray (like ref 1's discs)
        q.copy(along).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(R(-0.35,0.35),R(0,6.283),R(-0.35,0.35))));
      } else q.copy(along);
      sc.setScalar(size);
      if(t==='rods'){ sc.set(size*0.8,size*R(0.6,2.2),size*0.8); }
      if(t==='cylinders'){ sc.set(size,size*R(0.4,3.5),size); }
    } else { // Wall: packed disc field on a tilted plane + things poking out
      let ok=false, x=0,y=0, r=size*0.75;
      for(let k=0;k<40&&!ok;k++){ x=R(-16,16)*S; y=R(-12,12)*S; ok=placedDisc.every(p=>Math.hypot(p[0]-x,p[1]-y)>p[2]+r+0.05); if(!ok){ size*=0.9; r=size*0.75; } }
      placedDisc.push([x,y,r]);
      const wallQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5,0.55,0.1));
      pos.set(x,y,R(-0.3,0.3)+(t==='rods'||t==='cylinders'?R(0,3):0)).applyQuaternion(wallQ).add(new THREE.Vector3(0,0,-8*S));
      q.copy(wallQ).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2,0,0)));
      if(t==='cubes'||t==='spheres') q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(R(0,1),R(0,1),R(0,1))));
      sc.setScalar(size); if(t==='cylinders') sc.set(size,size*R(0.4,4),size); if(t==='rods') sc.set(size,size*R(0.5,2),size);
    }
    if(pos.distanceTo(CAM0)<size*3+3){ continue; }
    const cap=capsuleOf(t,pos,q,sc);
    if(P.avoid && size0<smallCut){ let hit=false; for(const o of caps){ if(o.c.distanceTo(cap.c)>o.R+cap.R) continue; if(segDist(o.a,o.b,cap.a,cap.b)<o.r+cap.r){hit=true;break;} } if(hit) continue; }
    caps.push(cap); placedOK=true;
    dummy.position.copy(pos); dummy.quaternion.copy(q); dummy.scale.copy(sc); dummy.updateMatrix();
    per[t].push({m:dummy.matrix.clone(), c:fills[Math.floor(rnd()*fills.length)], ghost: rnd()<P.ghosts});
    }
  }
  }
  let id=0;
  for(const t of Object.keys(per)){ for(const gh of [false,true]){
    const arr=per[t].filter(o=>!!o.ghost===gh); if(!arr.length) continue;
    const g=GEO[t].clone(); const w=WIRE[t].clone();
    const col=new Float32Array(arr.length*3), ids=new Float32Array(arr.length);
    arr.forEach((o,i)=>{ col.set([o.c.r,o.c.g,o.c.b],i*3); ids[i]=id++; });
    for(const gg of [g,w]){ gg.setAttribute('aCol',new THREE.InstancedBufferAttribute(col,3)); gg.setAttribute('aId',new THREE.InstancedBufferAttribute(ids,1)); }
    const mesh=new THREE.InstancedMesh(g,colorMat,arr.length);
    arr.forEach((o,i)=>{ mesh.setMatrixAt(i,o.m); });
    mesh.frustumCulled=false;
    scene.add(mesh); meshes.push(mesh);
    // instanced lines via InstancedBufferGeometry
    const ig=new THREE.InstancedBufferGeometry(); ig.setAttribute('position',w.getAttribute('position'));
    const im=new Float32Array(arr.length*16); arr.forEach((o,i)=>o.m.toArray(im,i*16));
    ig.setAttribute('instanceMatrix',new THREE.InstancedBufferAttribute(im,16)); ig.instanceCount=arr.length;
    const L=new THREE.LineSegments(ig,wireMat); L.frustumCulled=false; L.renderOrder=1; L.visible=false; scene.add(L);
    if(gh){ scene.remove(mesh); meshes.pop(); mesh.dispose();
      const eg=new THREE.InstancedBufferGeometry(); eg.setAttribute('position',EDGE[t].getAttribute('position'));
      eg.setAttribute('instanceMatrix',new THREE.InstancedBufferAttribute(im.slice(),16)); eg.instanceCount=arr.length;
      const E=new THREE.LineSegments(eg,wireMat); E.frustumCulled=false; E.visible=false; scene.add(E); ghostLines.push(E); ghostLines.push(L);
    } else wires.push(L);
  } }
  const cp=[]; for(let i=0;i<P.construction;i++){
    let a,b;
    if(BOXES.length){ const bx=BOXES[Math.floor(rnd()*BOXES.length)]; const ax=Math.floor(rnd()*3); const o1=(ax+1)%3,o2=(ax+2)%3;
      a=[0,0,0]; a[o1]=rnd()<0.5?bx.min[o1]:bx.max[o1]; a[o2]=rnd()<0.5?bx.min[o2]:bx.max[o2]; b=a.slice(); a[ax]=bx.min[ax]-R(250,600); b[ax]=bx.max[ax]+R(250,600); }
    else { const ax=Math.floor(rnd()*3); a=[R(-16,16)*S,R(-16,16)*S,R(-16,4)*S]; b=a.slice(); a[ax]-=400; b[ax]+=400; }
    const NSEG=48; for(let q=0;q<NSEG;q++){ const t0=q/NSEG,t1=(q+1)/NSEG; cp.push(a[0]+(b[0]-a[0])*t0,a[1]+(b[1]-a[1])*t0,a[2]+(b[2]-a[2])*t0, a[0]+(b[0]-a[0])*t1,a[1]+(b[1]-a[1])*t1,a[2]+(b[2]-a[2])*t1); } }
  const cg=new THREE.InstancedBufferGeometry(); cg.setAttribute('position',new THREE.Float32BufferAttribute(cp.length?cp:[0,0,0,0,0,0],3));
  cg.setAttribute('instanceMatrix',new THREE.InstancedBufferAttribute(new THREE.Matrix4().toArray(new Float32Array(16)),16)); cg.instanceCount=P.construction?1:0;
  const CL=new THREE.LineSegments(cg,(typeof constMat!=='undefined'&&constMat)||wireMat); CL.renderOrder=2; CL.frustumCulled=false; CL.visible=false; scene.add(CL); constLines=[CL];
  needsRender=true;
}
// wireMat must read instanceMatrix as attribute (mat4 from 4 vec4 attributes)
wireMat.vertexShader = `attribute vec4 iM0; attribute vec4 iM1; attribute vec4 iM2; attribute vec4 iM3;
 void main(){ mat4 m=mat4(iM0,iM1,iM2,iM3); gl_Position = projectionMatrix*modelViewMatrix*m*vec4(position,1.0);} `;
// patch: split mat4 attribute into 4 vec4 attributes for the lines
const _origBuild=build;
var constMat=wireMat.clone();

// ---------- render targets & post ----------
let W=1000,H=1000;
const rtColor=new THREE.WebGLRenderTarget(1,1,{samples:4});
const rtId=new THREE.WebGLRenderTarget(1,1,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,type:THREE.UnsignedByteType}); rtId.depthTexture=new THREE.DepthTexture(1,1); rtId.depthTexture.type=THREE.UnsignedIntType;
const rtWire=new THREE.WebGLRenderTarget(1,1,{samples:4});
const rtComp=new THREE.WebGLRenderTarget(1,1);
const rtOver=new THREE.WebGLRenderTarget(1,1,{samples:4});
const postScene=new THREE.Scene(); const postCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2)); postScene.add(quad);
const compMat=new THREE.ShaderMaterial({
  uniforms:{ tCol:{value:null}, tId:{value:null}, tWire:{value:null}, tOver:{value:null}, uOver:{value:0.35}, uRes:{value:new THREE.Vector2()},
    uSil:{value:3}, uEdge:{value:1.2}, uEdgeOn:{value:1}, uWire:{value:0.8}, uWireOn:{value:1}, uLine:{value:new THREE.Color()}, uBg:{value:new THREE.Color()}, uScale:{value:1}, tDepth:{value:null}, uNear:{value:0.1}, uFar:{value:3000}, uRef:{value:20}, uFall:{value:0.6}, uOutline:{value:0}, uOutCol:{value:new THREE.Color()} },
  vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
   uniform sampler2D tCol,tId,tWire,tDepth,tOver; uniform float uOver; uniform float uNear,uFar,uRef,uFall; uniform vec2 uRes; uniform float uSil,uEdge,uEdgeOn,uWire,uWireOn,uScale; uniform vec3 uLine,uBg; uniform float uOutline; uniform vec3 uOutCol;
   varying vec2 vUv;
   float idAt(vec2 uv){ vec4 t=texture2D(tId,uv); return floor(t.r*255.0+0.5)+256.0*floor(t.g*255.0+0.5); }
   vec2 nAt(vec2 uv){ vec4 t=texture2D(tId,uv); return t.ba*2.0-1.0; }
   // coverage of a line feature within radius r (soft disc sampling)
   float sil(vec2 uv, float r){
     float c=idAt(uv); float hit=0.0;
     for(int i=0;i<16;i++){ float a=float(i)/16.0*6.2831853; vec2 o=vec2(cos(a),sin(a))*r/uRes;
       if(abs(idAt(uv+o)-c)>0.5) hit=1.0; if(abs(idAt(uv+o*0.5)-c)>0.5) hit=1.0; }
     return hit;
   }
   float crease(vec2 uv, float r){
     float c=idAt(uv); if(c<0.5) return 0.0; vec2 n=nAt(uv); float hit=0.0;
     for(int i=0;i<8;i++){ float a=float(i)/8.0*6.2831853; vec2 o=vec2(cos(a),sin(a))*r/uRes; vec2 uv2=uv+o;
       if(abs(idAt(uv2)-c)<0.5 && length(nAt(uv2)-n)>0.35) hit=1.0; }
     return hit;
   }
   float wire(vec2 uv, float r){
     float m=texture2D(tWire,uv).r; if(r<0.01) return m;
     for(int i=0;i<8;i++){ float a=float(i)/8.0*6.2831853; vec2 o=vec2(cos(a),sin(a))*r/uRes; m=max(m,texture2D(tWire,uv+o).r*0.9);} 
     return m;
   }
   float linZ(vec2 uv){ float d=texture2D(tDepth,uv).r; float z=d*2.0-1.0; return (2.0*uNear*uFar)/(uFar+uNear-z*(uFar-uNear)); }
   void main(){
     vec3 col=texture2D(tCol,vUv).rgb;
     // nearest depth in a small neighbourhood so outer silhouettes take the nearer object's weight
     float z=linZ(vUv); for(int i=0;i<4;i++){ float a=float(i)*1.5708; z=min(z,linZ(vUv+vec2(cos(a),sin(a))*2.0/uRes)); }
     float k=clamp(pow(uRef/max(z,0.01),uFall),0.3,1.8);
     float L=0.0;
     L=max(L, sil(vUv, max(uSil*uScale*k,0.5)));
     if(uEdgeOn>0.5) L=max(L, crease(vUv, max(uEdge*uScale*k,0.5)));
     if(uWireOn>0.5) L=max(L, wire(vUv, max(uWire*uScale*k-0.5,0.0))*0.95);
     float O=texture2D(tOver,vUv).r; float ro=max(uOver*uScale-0.5,0.0); if(ro>0.01){ for(int i=0;i<6;i++){ float a=float(i)*1.0472; O=max(O,texture2D(tOver,vUv+vec2(cos(a),sin(a))*ro/uRes).r);} }
     L=max(L,O*0.85);
     vec3 outc=mix(col,uLine,L);
     if(uOutline>0.5 && idAt(vUv)<0.5){ float hit=0.0;
       for(int ri=1;ri<=4;ri++){ float rr=uOutline*float(ri)/4.0; for(int i=0;i<32;i++){ float a=float(i)/32.0*6.2831853; if(idAt(vUv+vec2(cos(a),sin(a))*rr/uRes)>0.5){hit=1.0;break;} } if(hit>0.5) break; }
       if(hit>0.5) outc=uOutCol; }
     gl_FragColor=vec4(outc,1.0);
   }`,
});
const downMat=new THREE.ShaderMaterial({
  uniforms:{ tSrc:{value:null}, uSrcRes:{value:new THREE.Vector2()}, uSS:{value:2} },
  vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`uniform sampler2D tSrc; uniform vec2 uSrcRes; uniform float uSS; varying vec2 vUv;
   void main(){ vec3 c=vec3(0.0); float n=0.0; vec2 base=vUv*uSrcRes - vec2(uSS*0.5);
     for(int y=0;y<4;y++){ for(int x=0;x<4;x++){ if(float(x)<uSS && float(y)<uSS){ c+=texture2D(tSrc,(base+vec2(float(x)+0.5,float(y)+0.5))/uSrcRes).rgb; n+=1.0; } } }
     gl_FragColor=vec4(c/n,1.0); }`,
});
const fishMat=new THREE.ShaderMaterial({
  uniforms:{ tSrc:{value:null}, uAmt:{value:0.3}, uAspect:{value:1}, uBg:{value:new THREE.Color()} },
  vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`uniform sampler2D tSrc; uniform float uAmt,uAspect; uniform vec3 uBg; varying vec2 vUv;
   void main(){
     vec2 p=(vUv-0.5)*2.0; p.x*=uAspect;
     float r=length(p);
     // barrel: sample further out as r grows (rendered with overscan)
     float k=uAmt*1.2;
     float rs = r*(1.0 + k*r*r) / (1.0 + k*2.0);
     vec2 q = r>0.0 ? p/r*rs : p; q.x/=uAspect;
     vec2 uv=q*0.5+0.5;
     vec3 c = (uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) ? uBg : texture2D(tSrc,uv).rgb;
     gl_FragColor=vec4(c,1.0);
   }`,
});

let SS=2, IW=1, IH=1;
function setSize(w,h,ss){ W=w;H=h; SS=ss||P.quality; const mx=renderer.capabilities.maxTextureSize||8192; while(SS>1 && Math.max(w,h)*SS>mx) SS--; IW=w*SS; IH=h*SS;
  renderer.setSize(w,h,false); renderer.domElement.style.width=w+'px'; renderer.domElement.style.height=h+'px';
  for(const rt of [rtColor,rtId,rtWire,rtComp,rtOver]) rt.setSize(IW,IH); camera.aspect=w/h; camera.updateProjectionMatrix(); needsRender=true; }

function renderPipeline(scale=1){
  const bg=new THREE.Color(P.bg);
  colorMat.uniforms.uShade.value.set(P.shade); colorMat.uniforms.uSteps.value=P.toneSteps;
  // color
  for(const m of meshes){ m.material=colorMat; m.visible=true; } for(const l of wires) l.visible=false;
  scene.background=bg; renderer.setRenderTarget(rtColor); renderer.clear(); renderer.render(scene,camera);
  // id
  for(const m of meshes) m.material=idMat; scene.background=new THREE.Color(0,0,0);
  renderer.setRenderTarget(rtId); renderer.setClearColor(0x000000,1); renderer.clear(); renderer.render(scene,camera);
  // wire (depth-tested against meshes)
  for(const m of meshes) m.material=depthOnlyMat; for(const l of wires) l.visible=true;
  renderer.setRenderTarget(rtWire); renderer.clear(); renderer.render(scene,camera);
  for(const l of wires) l.visible=false;
  if(P.constOcclude){ for(const m of meshes){ m.visible=true; m.material=depthOnlyMat; } } else { for(const m of meshes) m.visible=false; }
  for(const l of [...ghostLines,...constLines]) l.visible=true;
  wireMat.depthTest=false; constMat.depthTest=!!P.constOcclude; renderer.setRenderTarget(rtOver); renderer.clear(); renderer.render(scene,camera); wireMat.depthTest=true; constMat.depthTest=true;
  for(const l of [...ghostLines,...constLines]) l.visible=false; for(const m of meshes){ m.visible=true; m.material=colorMat; }
  // composite
  const u=compMat.uniforms; u.tCol.value=rtColor.texture; u.tDepth.value=rtId.depthTexture; u.uNear.value=camera.near; u.uFar.value=camera.far; u.uRef.value=camera.position.distanceTo(controls.target); u.uFall.value=P.depthFalloff; u.tId.value=rtId.texture; u.tWire.value=rtWire.texture; u.tOver.value=rtOver.texture; u.uOver.value=P.constructionWeight; u.uRes.value.set(IW,IH);
  u.uSil.value=P.silhouette; u.uEdge.value=P.edgeWeight; u.uEdgeOn.value=P.interiorEdges?1:0; u.uWire.value=P.structureWeight; u.uWireOn.value=P.structure?1:0;
  u.uLine.value.set(P.line); u.uOutline.value=P.outline?P.outlineWidth*scale*SS:0; u.uOutCol.value.set(P.outlineColor); u.uBg.value.copy(bg); u.uScale.value=scale*SS*0.5;
  quad.material=compMat; renderer.setRenderTarget(rtComp); renderer.render(postScene,postCam);
  downMat.uniforms.tSrc.value=rtComp.texture; downMat.uniforms.uSrcRes.value.set(IW,IH); downMat.uniforms.uSS.value=SS;
  quad.material=downMat; renderer.setRenderTarget(null); renderer.setViewport(0,0,W,H); renderer.render(postScene,postCam);
  if(false){ fishMat.uniforms.tSrc.value=rtComp.texture; fishMat.uniforms.uAmt.value=P.fisheye; fishMat.uniforms.uAspect.value=W/H; fishMat.uniforms.uBg.value.copy(bg);
    quad.material=fishMat; renderer.setRenderTarget(null); renderer.render(postScene,postCam); }
}

// lines need iM0..iM3 attributes: wrap build to add them
function buildAll(){ _origBuild(); for(const L of [...wires,...ghostLines,...constLines]){ const a=L.geometry.getAttribute('instanceMatrix'); const n=L.geometry.instanceCount; const arr=a.array;
  for(let c=0;c<4;c++){ const v=new Float32Array(n*4); for(let i=0;i<n;i++) for(let r=0;r<4;r++) v[i*4+r]=arr[i*16+c*4+r]; L.geometry.setAttribute('iM'+c,new THREE.InstancedBufferAttribute(v,4)); }
  L.geometry.deleteAttribute('instanceMatrix'); } needsRender=true; }

// ---------- layout / sizing ----------
function fit(){ const aw=wrap.clientWidth-40, ah=wrap.clientHeight-40; const [a,b]=P.aspect.split(':').map(Number); const r=a/b;
  let w=aw,h=aw/r; if(h>ah){h=ah;w=ah*r;} setSize(Math.floor(w),Math.floor(h)); }
window.addEventListener('resize',fit);

// ---------- GUI ----------
const gui=new GUI({title:'FlowGen · Scene generator · EXPERIMENTAL'});
const fS=gui.addFolder('Scene');
fS.add(P,'seed',0,99999,1).onChange(buildAll);
fS.add({r:()=>{P.seed=Math.floor(Math.random()*99999); gui.controllersRecursive().forEach(c=>c.updateDisplay()); buildAll();}},'r').name('🎲 Randomize');
fS.add(P,'layout',['Structures','Megastructure','Kit']).onChange(()=>{ window.__megaFresh=true; buildAll(); frameScene(); });
fS.add(P,'count',20,4000,10).name('density (count)').onFinishChange(buildAll);
fS.add(P,'sizeMin',0.05,2,0.01).name('min size').onFinishChange(buildAll);
fS.add(P,'sizeRange',1,40,0.5).name('size range (max ÷ min)').onFinishChange(buildAll);
fS.add(P,'spread',0.3,2.5,0.05).onFinishChange(buildAll);
fS.add(P,'avoid').name('small objects avoid overlaps').onChange(buildAll);
const fK=gui.addFolder('Kit (layout)');
const ok_=()=>{ if(P.layout==='Kit'){ buildAll(); } };
const okc=()=>{ if(P.layout==='Kit'){ buildAll(); frameScene(); } };
fK.add(P,'kHeroes',1,3,1).name('hero towers').onFinishChange(ok_);
fK.add(P,'kHeight',0.4,2,0.05).name('tower height').onFinishChange(ok_);
fK.add(P,'kGirth',0.4,2,0.05).name('tower girth').onFinishChange(ok_);
fK.add(P,'kRibs',6,40,1).name('cage ribs').onFinishChange(ok_);
fK.add(P,'kPanel',0.5,3,0.05).name('truss panel length').onFinishChange(ok_);
fK.add(P,'kMember',0.01,0.2,0.005).name('member thickness').onFinishChange(ok_);
fK.add(P,'kRings',0,1,0.05).name('ring trusses').onFinishChange(ok_);
fK.add(P,'kBridges',0,12,1).name('truss bridges').onFinishChange(ok_);
fK.add(P,'kBackground',0,10,1).name('background towers').onFinishChange(ok_);
fK.add(P,'kForeground',0,2,0.05).name('foreground bridge').onFinishChange(ok_);
fK.add(P,'kOverhead',0,4,1).name('overhead trusses').onFinishChange(ok_);
fK.add(P,'kCables',0,12,1).name('cable bundles').onFinishChange(ok_);
fK.add(P,'kDeckSolid').name('solid decks').onChange(ok_);
fK.add(P,'kDarkLattice').name('trusses in line colour').onChange(ok_);
fK.add(P,'kEye',0.2,10,0.1).name('camera height').onFinishChange(okc);
fK.add(P,'kLookUp',-0.2,2,0.05).name('look up').onFinishChange(okc);
fK.add(P,'kFov',30,110,1).name('lens (FOV)').onFinishChange(okc);
fK.add({f:okc},'f').name('reset hero camera');
const fM=gui.addFolder('Megastructure (layout)');
const om=()=>{ if(P.layout==='Megastructure') buildAll(); };
fM.add(P,'mClusters',1,8,1).name('structures').onFinishChange(om);
fM.add(P,'mBridges',0,20,1).name('bridges / tubes between').onFinishChange(om);
fM.add(P,'mSpread',0.4,2.5,0.05).name('spacing').onFinishChange(om);
fM.add(P,'mUnfinished',0,1,0.05).name('unfinished / fragments').onFinishChange(om);
fM.add(P,'mOtherTypes',0,1,0.05).name('mix: round towers + capsule stacks').onFinishChange(om);
fM.add(P,'mExo',0,1,0.05).name('enclosed + exoskeleton (Pompidou)').onFinishChange(om);
fM.add(P,'mTree',0,1,0.05).name('speculative (grown) vs. regular frame').onFinishChange(om);
fM.add(P,'mBranch',0,1,0.05).name('branching floors').onFinishChange(om);
fM.add(P,'mOverhang',0,1.5,0.05).name('overhang').onFinishChange(om);
fM.add(P,'mPlanVariety',0,1,0.05).name('L / T floor plans').onFinishChange(om);
fM.add(P,'mColumns',0,1.5,0.05).name('support posts').onFinishChange(om);
fM.add(P,'mPierce',0,2,0.05).name('volumes piercing floors').onFinishChange(om);
fM.add(P,'mRamps',0,1,0.05).name('stairs + ramps').onFinishChange(om);
fM.add(P,'mScaleJump',0,1,0.05).name('scale jumps (tiny tower, huge slab)').onFinishChange(om);
fM.add(P,'mBay',0.8,5,0.1).name('bay size (module)').onFinishChange(om);
fM.add(P,'mLevelH',0.8,4,0.1).name('level height').onFinishChange(om);
fM.add(P,'mBaysX',2,10,1).name('max bays wide (frame)').onFinishChange(om);
fM.add(P,'mBaysZ',2,10,1).name('max bays deep (frame)').onFinishChange(om);
fM.add(P,'mLevels',1,14,1).name('levels').onFinishChange(om);
fM.add(P,'mCantilever',0,1,0.05).name('cantilevers').onFinishChange(om);
fM.add(P,'mTaper',0,1,0.05).name('taper upward').onFinishChange(om);
fM.add(P,'mColStep',1,3,1).name('column every n bays').onFinishChange(om);
fM.add(P,'mBraces').name('diagonal braces').onChange(om);
fM.add(P,'mRooms',0,2,0.05).name('enclosures').onFinishChange(om);
fM.add(P,'mRailings',0,1,0.05).name('railings (human scale)').onFinishChange(om);
fM.add(P,'mPlinth').name('ground plinth (off = floating)').onChange(om);
fM.add(P,'mFunctional').name('colour by function').onChange(om);
const fX=gui.addFolder('Structure (experimental)');
const ox=()=>buildAll();
const fA=fX.addFolder('Anchors (large masses)');
fA.add(P,'anchors',1,30,1).name('count').onFinishChange(ox);
fA.add(P,'anchorSize',0.5,4,0.05).name('size').onFinishChange(ox);
fA.add(P,'anchorVariety',0,1,0.05).name('size variety').onFinishChange(ox);
fA.add(P,'towers',0,1,0.05).name('mix: towers').onFinishChange(ox);
fA.add(P,'beams',0,1,0.05).name('mix: beams').onFinishChange(ox);
fA.add(P,'slabs',0,1,0.05).name('mix: slabs').onFinishChange(ox);
fA.add(P,'verticality',0.3,3,0.05).name('tower height').onFinishChange(ox);
fA.add(P,'compactness',0.2,2.5,0.05).name('spread (low = compact)').onFinishChange(ox);
fA.add(P,'stacking',0,1,0.05).name('stacking').onFinishChange(ox);
fA.add(P,'groundAlign').name('common ground line').onChange(ox);
fA.add(P,'anchorOverlap').name('anchors may overlap').onChange(ox);
fA.add(P,'bridges',0,30,1).name('bridges between masses').onFinishChange(ox);
const fB=fX.addFolder('Attached elements');
fB.add(P,'depth',1,4,1).name('nesting depth').onFinishChange(ox);
fB.add(P,'anchorBias',0,1,0.05).name('attach to anchors vs. elements').onFinishChange(ox);
fB.add(P,'attachScale',0.1,1,0.05).name('max size vs. parent').onFinishChange(ox);
fB.add(P,'faceTop',0,1,0.05).name('faces: top').onFinishChange(ox);
fB.add(P,'faceSides',0,1,0.05).name('faces: sides').onFinishChange(ox);
fB.add(P,'faceBottom',0,1,0.05).name('faces: underside').onFinishChange(ox);
fB.add(P,'protrusion',0,1,0.05).name('protrusion').onFinishChange(ox);
fB.add(P,'fins',0,1,0.05).name('panels as fins').onFinishChange(ox);
fB.add(P,'alignCenter',0,1,0.05).name('centre-aligned').onFinishChange(ox);
fB.add(P,'repetition',0,1,0.05).name('repetition (rows)').onFinishChange(ox);
fB.add(P,'collars',0,1,0.05).name('rings as collars').onFinishChange(ox);
fB.add(P,'colourInherit',0,1,0.05).name('inherit parent colour').onFinishChange(ox);
const fG=fX.addFolder('Order');
fG.add(P,'symmetry',['None','Mirror X','Mirror X + Z']).onChange(ox);
fG.add(P,'grid',0,2,0.05).name('grid snap').onFinishChange(ox);
const fT=gui.addFolder('Shapes');
for(const k of ['cubes','planes','cylinders','discs','spheres','rods','rings']) fT.add(P,k).onChange(buildAll);
const fC=gui.addFolder('Colour');
fC.add(P,'palette',Object.keys(PALETTES)).onChange(v=>{applyPalette(v); fC.controllersRecursive().forEach(c=>c.updateDisplay()); buildAll();});
fC.addColor(P,'bg').name('background').onChange(()=>needsRender=true);
fC.addColor(P,'line').name('line colour').onChange(()=>needsRender=true);
fC.addColor(P,'shade').name('shade / side colour').onChange(()=>needsRender=true);
for(let i=1;i<=6;i++) fC.addColor(P,'f'+i).name('fill '+i).onFinishChange(buildAll);
fC.add(P,'toneSteps',2,5,1).name('tone steps').onChange(()=>needsRender=true);
const fL=gui.addFolder('Lines');
fL.add(P,'silhouette',0,3,0.05).name('silhouette weight').onChange(()=>needsRender=true);
fL.add(P,'depthFalloff',0,1,0.05).name('thinner with distance').onChange(()=>needsRender=true);
fL.add(P,'interiorEdges').name('hard edges').onChange(()=>needsRender=true);
fL.add(P,'edgeWeight',0,1,0.05).name('hard edge weight').onChange(()=>needsRender=true);
fL.add(P,'ghosts',0,0.15,0.005).name('wireframe-only objects').onFinishChange(buildAll);
fL.add(P,'construction',0,60,1).name('construction lines').onFinishChange(buildAll);
fL.add(P,'constOcclude').name('construction lines behind objects').onChange(()=>needsRender=true);
fL.add(P,'outline').name('silhouette stroke (whole shape)').onChange(()=>needsRender=true);
fL.add(P,'outlineWidth',0,40,0.5).name('silhouette stroke width').onChange(()=>needsRender=true);
fL.addColor(P,'outlineColor').name('silhouette stroke colour').onChange(()=>needsRender=true);
fL.add(P,'constructionWeight',0,1,0.05).name('overlay line weight').onChange(()=>needsRender=true);
fL.add(P,'structure').name('interior structure lines').onChange(()=>needsRender=true);
fL.add(P,'structureWeight',0,1,0.05).name('structure weight').onChange(()=>needsRender=true);
const fCam=gui.addFolder('Camera');
let _lastFov=P.fov;
fCam.add(P,'fov',10,120,1).name('perspective (FOV)').onChange(v=>{ const k=dollyFor(v)/dollyFor(_lastFov); _lastFov=v; camera.position.sub(controls.target).multiplyScalar(k).add(controls.target); camera.fov=v; camera.updateProjectionMatrix(); controls.update(); needsRender=true;});
fCam.add(P,'aspect',['1:1','4:5','3:4','16:9','9:16']).onChange(fit);
fCam.add({frame:frameScene},'frame').name('frame the structure');
fCam.add({reset:()=>{camera.position.copy(CAM0).multiplyScalar(dollyFor(P.fov));controls.target.set(0,0,0);controls.update();}},'reset').name('reset view');
const fE=gui.addFolder('Export');
fE.add(P,'exportScale',1,6,1).name('export scale (×)');
fE.add(P,'quality',1,4,1).name('smoothness (supersample)').onChange(fit);
fE.add({png:exportPNG},'png').name('⬇︎ Export PNG');

function exportPNG(){
  const w0=W,h0=H, s=P.exportScale;
  setSize(w0*s,h0*s); renderPipeline(s);
  renderer.domElement.toBlob(b=>{ const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=`flowgen-scene_${P.layout}_seed${P.seed}_${w0*s}x${h0*s}.png`; a.click(); setSize(w0,h0); fit(); });
}
window.addEventListener('keydown',e=>{ if(e.key==='r'||e.key==='R'){ P.seed=Math.floor(Math.random()*99999); gui.controllersRecursive().forEach(c=>c.updateDisplay()); buildAll(); }});
window.__P=P; window.__frame=()=>{window.__megaFresh=true; frameScene();}; window.__export=exportPNG; window.__build=buildAll; window.__fit=fit;

// ---------- loop ----------
let needsRender=true;
function tick(){ requestAnimationFrame(tick); if(controls.update()) needsRender=true; if(needsRender){ renderPipeline(1); needsRender=false; } }
function frameScene(){ if(P.layout==='Kit' && window.__kitCam){ camera.fov=P.kFov; camera.updateProjectionMatrix(); camera.position.copy(window.__kitCam.pos); controls.target.copy(window.__kitCam.target); controls.update(); needsRender=true; return; } const B=window.__boxes||[]; if(!B.length) return; const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; for(const b of B) for(let i=0;i<3;i++){mn[i]=Math.min(mn[i],b.min[i]);mx[i]=Math.max(mx[i],b.max[i]);}
  const c=new THREE.Vector3((mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2); const r=Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])/2;
  const dir=(P.layout==='Megastructure'&&window.__megaFresh)? new THREE.Vector3(0.95,0.75,1.15).normalize() : camera.position.clone().sub(controls.target).normalize(); window.__megaFresh=false; const d=r/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*(P.layout==='Megastructure'?1.0:0.85);
  controls.target.copy(c); camera.position.copy(c).addScaledVector(dir,d); controls.update(); needsRender=true; }
fit(); buildAll(); frameScene(); tick();
