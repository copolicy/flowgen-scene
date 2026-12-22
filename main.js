import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import GUI from './lib/lil-gui.esm.js';

// ---------- params ----------
// Single FlowGen palette (Figma FlowGen | Internal frame "85" 675:4744, 12/21). Order = prominence (first = most used).
const COLORS = [
  {name:'Light Blue', hex:'#A5C1DD', on:true},
  {name:'Lavender',   hex:'#A093BA', on:true},
  {name:'Pink',       hex:'#F05574', on:true},
  {name:'Olive',      hex:'#6E823C', on:true},
  {name:'Yellow',     hex:'#F9EB32', on:true},
  {name:'Blue',       hex:'#4587FF', on:true},
  {name:'White',      hex:'#FFFFFF', on:true},
  {name:'Grey',       hex:'#E2E6D8', on:true},
  {name:'Black',      hex:'#000000', on:false},
];
const SHAPES = [
  {key:'cubes',on:true},{key:'cylinders',on:true},{key:'planes',on:true},{key:'rods',on:true},
  {key:'discs',on:true},{key:'spheres',on:true},{key:'rings',on:false},
];
const hexOf=n=>(COLORS.find(c=>c.name===n)||COLORS[0]).hex;
// weights: first item most prominent; k=0 → equal, k=1 → steep falloff
function rankWeights(n,k){ const w=[]; for(let i=0;i<n;i++) w.push(Math.exp(-k*3.2*i/Math.max(1,n-1))); const s=w.reduce((a,b)=>a+b,0)||1; return w.map(x=>x/s); }
function pickW(arr){ if(!arr.w) return arr[Math.floor(rnd()*arr.length)]; let r=rnd(); for(let i=0;i<arr.length;i++){ if((r-=arr.w[i])<=0) return arr[i]; } return arr[arr.length-1]; }

const P = {
  seed: 1234,
  layout: 'Structures',
  count: 480,
  sizeMin: 1.0,
  sizeRange: 8,       // max/min ratio
  spread: 1.0,
  colorLead: 0.35, shapeLead: 0.4, bgName:'Grey', lineName:'Black', shadeName:'Lavender',
  ghosts: 0.06,
  avoid: true,
  construction: 15, constOcclude: true, outline: true, outlineWidth: 2, outlineColor: '#2b2d4e',
  constructionWeight: 0.3, fineWeight: 0.3,
  bg:'', line:'', shade:'', f1:'', f2:'', f3:'', f4:'', f5:'', f6:'',
  toneSteps: 1,
  silhouette: 1.4,
  depthFalloff: 0,
  interiorEdges: false,
  edgeWeight: 0.5,
  structure: true,
  structureWeight: 0.5,
  fov: 70,
  fisheye: 0,
  quality: 2,
  exportScale: 2,
  aspect: '4:5',
};
function applyPalette(){ P.bg=hexOf(P.bgName); P.shade=hexOf(P.shadeName); }
applyPalette(); P.line=hexOf(P.lineName);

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
     float s = uSteps<1.5 ? 1.0 : clamp(floor(l*uSteps)/max(uSteps-1.0,1.0),0.0,1.0);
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
function makeItem(t,center,dims,axis,fills){ // dims = local [w,h,d] (h along 'axis'); returns item + world AABB
  if(t==='discs'||t==='cylinders'||t==='rings'){ const d=Math.max(dims[0],dims[2]); dims=[d,dims[1],d]; if(t==='discs') dims[1]=Math.min(dims[1],d*0.2); }
  if(t==='spheres'){ const d=Math.max(...dims); dims=[d,d,d]; }
  const bh=BASEHALF[t]; let sc;
  if(t==='rings') sc=new THREE.Vector3(dims[0]/(2*bh[0]), dims[2]/(2*bh[1]), dims[1]/(2*bh[2])); // torus: local z is its thickness axis
  else sc=new THREE.Vector3(dims[0]/(2*bh[0]), dims[1]/(2*bh[1]), dims[2]/(2*bh[2]));
  const q=new THREE.Quaternion();
  if(t==='rings'){ if(axis===1) q.setFromEuler(new THREE.Euler(Math.PI/2,0,0)); else if(axis===0) q.setFromEuler(new THREE.Euler(0,Math.PI/2,0)); }
  else { if(axis===0) q.setFromEuler(new THREE.Euler(0,0,Math.PI/2)); else if(axis===2) q.setFromEuler(new THREE.Euler(Math.PI/2,0,0)); }
  // world half extents
  const lh=[dims[0]/2,dims[1]/2,dims[2]/2]; let wh;
  if(axis===1) wh=[lh[0],lh[1],lh[2]]; else if(axis===0) wh=[lh[1],lh[0],lh[2]]; else wh=[lh[0],lh[2],lh[1]];
  const m=new THREE.Matrix4().compose(center.clone(),q,sc);
  return {t, m, c:pickW(fills), ghost: rnd()<P.ghosts, min:[center.x-wh[0],center.y-wh[1],center.z-wh[2]], max:[center.x+wh[0],center.y+wh[1],center.z+wh[2]]};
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
  const S=P.spread, g=0.5;
  const snap=v=>Math.round(v/g)*g;
  const items=[], boxes=[];
  const overlap=(A,B,eps)=>A.min[0]<B.max[0]-eps&&A.max[0]>B.min[0]+eps&&A.min[1]<B.max[1]-eps&&A.max[1]>B.min[1]+eps&&A.min[2]<B.max[2]-eps&&A.max[2]>B.min[2]+eps;
  const big=P.sizeMin*P.sizeRange; // largest element size
  const anchorTypes=types.filter(t=>t==='cubes'||t==='cylinders'); if(anchorTypes.length){ const ws=types.map((t,i)=>types.w[i]).filter((w,i)=>types[i]==='cubes'||types[i]==='cylinders'); const sw=ws.reduce((a,b)=>a+b,0)||1; anchorTypes.w=ws.map(x=>x/sw); } const aT=anchorTypes.length?anchorTypes:types;
  const nA=Math.max(3,Math.round(P.count*0.025));
  const anchors=[];
  for(let i=0;i<nA;i++){
    const t=pickW(aT);
    const kind=rnd(); let dims, axis=1;
    if(kind<0.5){ const w=snap(R(0.25,0.5)*big); dims=[w, snap(R(1.2,3.2)*big), t==='cylinders'?w:snap(R(0.25,0.5)*big)]; } // tower
    else if(kind<0.8){ dims=[snap(R(0.2,0.35)*big), snap(R(1.5,3.5)*big), snap(R(0.2,0.35)*big)]; dims[2]=t==='cylinders'?dims[0]:dims[2]; axis=rnd()<0.5?0:2; } // beam
    else { dims=[snap(R(0.8,1.6)*big), snap(R(0.05,0.12)*big)+0.1, snap(R(0.5,1.0)*big)]; } // slab
    if(t==='cylinders' && kind>=0.8){ dims=[dims[0],dims[1],dims[0]]; }
    const c=new THREE.Vector3(snap(R(-1.2,1.2)*big*S), snap(R(-1.0,1.0)*big*S), snap(R(-1.2,0.6)*big*S));
    const it=makeItem(t,c,dims,axis,fills); it.isAnchor=true; it.axis=axis; it.dims=dims; items.push(it); anchors.push(it); boxes.push(it);
  }
  const N=P.count-nA; let tries=0, placed=0;
  while(placed<N && tries<N*25){
    tries++;
    const parent= rnd()<0.75 ? anchors[Math.floor(rnd()*anchors.length)] : items[Math.floor(rnd()*items.length)];
    if(parent.t==='spheres'||parent.t==='rings') continue;
    const t=pickW(types);
    let size=Math.min(logRand(P.sizeMin,P.sizeRange), big*0.45);
    const pmin=parent.min, pmax=parent.max;
    let it=null;
    if(t==='rings' && parent.t==='cylinders'){ // collar around the cylinder along its axis
      const ax=parent.axis; const pd=parent.dims; const r=pd[0]/2*R(1.15,1.5); const th=Math.max(0.12,r*R(0.12,0.3));
      const c=new THREE.Vector3((pmin[0]+pmax[0])/2,(pmin[1]+pmax[1])/2,(pmin[2]+pmax[2])/2); const along=R(-0.45,0.45)*pd[1]; c.setComponent(ax,c.getComponent(ax)+snap(along));
      it=makeItem('rings',c,[r*2,th,r*2],ax,fills); it.parentOK=parent;
    } else {
      // pick a face of the parent
      const ax=Math.floor(rnd()*3); const sgn=rnd()<0.5?-1:1;
      const o1=(ax+1)%3,o2=(ax+2)%3;
      // element dims (local w,h,d) and its axis
      let dims, eaxis;
      const thin=Math.max(0.08,size*0.12);
      switch(t){
        case 'cubes': dims=[snap(size*R(0.4,1))||g, snap(size*R(0.4,1))||g, snap(size*R(0.4,1))||g]; eaxis=1; break;
        case 'planes': dims=[size*R(0.6,1.2), size*R(0.6,1.2), 0.06]; eaxis=1; break; // panel parallel-ish
        case 'cylinders': { const r=Math.max(0.15,size*R(0.15,0.35)); dims=[r*2,size*R(0.5,1.4),r*2]; eaxis=ax; break; } // protrudes from face
        case 'discs': { const r=size*R(0.25,0.5); dims=[r*2,Math.max(0.08,r*0.15),r*2]; eaxis=ax; break; }
        case 'rods': { dims=[thin*0.7,size*R(1,2.5),thin*0.7]; eaxis=ax; break; }
        case 'spheres': { const r=size*R(0.2,0.4); dims=[r*2,r*2,r*2]; eaxis=1; break; }
        case 'rings': { const r=size*R(0.2,0.4); dims=[r*2,Math.max(0.08,r*0.25),r*2]; eaxis=ax; break; }
      }
      if(t==='planes'){ // panel lies flat on the face (offset slightly) or stands as a fin
        if(rnd()<0.6){ eaxis=ax; dims=[dims[0],0.06,dims[1]]; } else { eaxis=o1; }
      }
      // world half-extent along the face normal
      const wh=(()=>{ const lh=[dims[0]/2,dims[1]/2,dims[2]/2]; if(eaxis===1) return [lh[0],lh[1],lh[2]]; if(eaxis===0) return [lh[1],lh[0],lh[2]]; return [lh[0],lh[2],lh[1]]; })();
      const c=new THREE.Vector3();
      const faceCoord=sgn>0?pmax[ax]:pmin[ax];
      c.setComponent(ax, faceCoord + sgn*wh[ax]);
      for(const o of [o1,o2]){ const lo=pmin[o]+wh[o], hi=pmax[o]-wh[o]; if(hi<lo) { c.setComponent(o,(pmin[o]+pmax[o])/2); } else c.setComponent(o, snap(R(lo,hi))); }
      it=makeItem(t,c,dims,eaxis,fills); it.parentOK=parent;
    }
    it.axis=it.axis??(t==='rings'?undefined:undefined);
    // collision: no overlap with anything except its parent
    let hit=false; for(const b of boxes){ if(b===it.parentOK) continue; if(overlap(it,b,0.02)){hit=true;break;} }
    if(hit) continue;
    // keep away from the camera
    const cc=new THREE.Vector3((it.min[0]+it.max[0])/2,(it.min[1]+it.max[1])/2,(it.min[2]+it.max[2])/2); if(cc.distanceTo(camera.position)<4) continue;
    if(t==='cylinders'){ it.axis=(it.max[0]-it.min[0]>it.max[1]-it.min[1]&&it.max[0]-it.min[0]>it.max[2]-it.min[2])?0:((it.max[2]-it.min[2]>it.max[1]-it.min[1])?2:1); it.dims=[Math.min(it.max[0]-it.min[0],it.max[2]-it.min[2],it.max[1]-it.min[1]),Math.max(it.max[0]-it.min[0],it.max[1]-it.min[1],it.max[2]-it.min[2]),0]; }
    items.push(it); boxes.push(it); placed++;
  }
  fixCoplanar(items);
  return {items, boxes};
}

function build(){
  clearScene();
  rnd=mulberry32(P.seed>>>0);
  const types=SHAPES.filter(s=>s.on).map(s=>s.key); types.w=rankWeights(types.length,P.shapeLead);
  if(!types.length) { needsRender=true; return; }
  applyPalette();
  const onC=COLORS.filter(c=>c.on); const fills=(onC.length?onC:[COLORS[0]]).map(c=>new THREE.Color(c.hex)); fills.w=rankWeights(fills.length,P.colorLead);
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
  let BOXES=[];
  if(P.layout==='Structures'){ const res=genStructures(types,fills); BOXES=res.boxes; for(const o of res.items) per[o.t].push(o); } else {
  for(let i=0;i<N;i++){
    const t=pickW(types);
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
    per[t].push({m:dummy.matrix.clone(), c:pickW(fills), ghost: rnd()<P.ghosts});
    }
  }
  }
  let id=0;
  for(const t of types){ for(const gh of [false,true]){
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
     if(uEdgeOn>0.5) L=max(L, crease(vUv, max(uEdge*uScale*k,0.5))*clamp(uEdge/0.25,0.08,1.0));
     if(uWireOn>0.5) L=max(L, wire(vUv, max(uWire*uScale*k-0.5,0.0))*0.95*clamp(uWire/0.25,0.08,1.0));
     float O=texture2D(tOver,vUv).r; float ro=max(uOver*uScale-0.5,0.0); if(ro>0.01){ for(int i=0;i<6;i++){ float a=float(i)*1.0472; O=max(O,texture2D(tOver,vUv+vec2(cos(a),sin(a))*ro/uRes).r);} }
     L=max(L,O*0.85*clamp(uOver/0.25,0.08,1.0));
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
  wireMat.depthTest=!!P.constOcclude; constMat.depthTest=!!P.constOcclude; renderer.setRenderTarget(rtOver); renderer.clear(); renderer.render(scene,camera); wireMat.depthTest=true; constMat.depthTest=true;
  for(const l of [...ghostLines,...constLines]) l.visible=false; for(const m of meshes){ m.visible=true; m.material=colorMat; }
  // composite
  const u=compMat.uniforms; u.tCol.value=rtColor.texture; u.tDepth.value=rtId.depthTexture; u.uNear.value=camera.near; u.uFar.value=camera.far; u.uRef.value=camera.position.distanceTo(controls.target); u.uFall.value=0.0; u.tId.value=rtId.texture; u.tWire.value=rtWire.texture; u.tOver.value=rtOver.texture; u.uOver.value=P.fineWeight; u.uRes.value.set(IW,IH);
  u.uSil.value=P.silhouette; u.uEdge.value=P.fineWeight; u.uEdgeOn.value=P.interiorEdges?1:0; u.uWire.value=P.fineWeight; u.uWireOn.value=P.structure?1:0;
  u.uLine.value.set(P.line); u.uOutline.value=P.outlineWidth>0?P.outlineWidth*scale*SS:0; u.uOutCol.value.set(P.line); u.uBg.value.copy(bg); u.uScale.value=scale*SS*0.5;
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
// sortable on/off list inside a lil-gui folder (drag the handle or use arrows; top = most prominent)
function sortList(folder, list, label, swatch, onChange){
  const box=document.createElement('div'); box.className='slist';
  const hint=document.createElement('div'); hint.className='slhint'; hint.textContent='Drag to reorder · top = most prominent';
  const ul=document.createElement('div'); box.append(hint,ul);
  let dragI=-1;
  const render=()=>{ ul.innerHTML='';
    list.forEach((it,i)=>{ const row=document.createElement('div'); row.className='slrow'+(it.on?'':' off'); row.draggable=true;
      row.innerHTML=`<span class="slh">⋮⋮</span><input type="checkbox" ${it.on?'checked':''}>${swatch?`<input type="color" class="slsw" value="${swatch(it)}" title="pick colour">`:''}<span class="sll">${i+1}. ${label(it)}</span>${swatch?`<input type="text" class="slhex" value="${swatch(it).replace('#','').toUpperCase()}" maxlength="7" spellcheck="false" title="hex code">`:''}<button class="slb" data-d="-1">↑</button><button class="slb" data-d="1">↓</button>`;
      row.querySelector('input[type=checkbox]').onchange=e=>{ it.on=e.target.checked; render(); onChange(); };
      if(swatch){ const setHex=h=>{ it.hex='#'+h.toUpperCase(); if(typeof applyPalette==='function') applyPalette(); render(); onChange(); };
        const sw=row.querySelector('.slsw'), hx=row.querySelector('.slhex');
        sw.oninput=e=>{ hx.value=e.target.value.slice(1).toUpperCase(); };
        sw.onchange=e=>setHex(e.target.value.slice(1));
        hx.onkeydown=e=>{ e.stopPropagation(); if(e.key==='Enter') hx.blur(); };
        hx.onchange=()=>{ const v=hx.value.trim().replace(/^#/,''); const ok=/^[0-9a-fA-F]{6}$/.test(v)||/^[0-9a-fA-F]{3}$/.test(v); if(!ok){ hx.value=it.hex.slice(1); return; } setHex(v.length===3?v.split('').map(c=>c+c).join(''):v); };
        [sw,hx].forEach(el=>{ el.onfocus=()=>row.draggable=false; el.onblur=()=>row.draggable=true; el.onmousedown=e=>e.stopPropagation(); }); }
      row.querySelectorAll('.slb').forEach(b=>b.onclick=()=>{ const j=i+(+b.dataset.d); if(j<0||j>=list.length) return; [list[i],list[j]]=[list[j],list[i]]; render(); onChange(); });
      row.ondragstart=e=>{ dragI=i; row.classList.add('drag'); e.dataTransfer.effectAllowed='move'; };
      row.ondragend=()=>row.classList.remove('drag');
      row.ondragover=e=>{ e.preventDefault(); row.classList.add('over'); };
      row.ondragleave=()=>row.classList.remove('over');
      row.ondrop=e=>{ e.preventDefault(); if(dragI<0||dragI===i) return render(); const [m]=list.splice(dragI,1); list.splice(i,0,m); dragI=-1; render(); onChange(); };
      ul.appendChild(row); });
  };
  render(); folder.$children.appendChild(box); return {render};
}
const gui=new GUI({title:'FlowGen · Scene generator v1.1'});
const fS=gui.addFolder('Scene');
fS.add(P,'seed',0,99999,1).onChange(buildAll);
fS.add({r:()=>{P.seed=Math.floor(Math.random()*99999); gui.controllersRecursive().forEach(c=>c.updateDisplay()); buildAll();}},'r').name('🎲 Randomize');
fS.add(P,'layout',['Structures','Burst']).onChange(buildAll);
fS.add(P,'count',5,800,5).name('density (count)').onFinishChange(buildAll);
fS.add(P,'spread',0.3,2.5,0.05).onFinishChange(buildAll);
const fT=gui.addFolder('Shapes');
const shapeSL=sortList(fT, SHAPES, s=>s.key, null, buildAll);
const fC=gui.addFolder('Color');
const cNames=COLORS.map(c=>c.name);
fC.add(P,'bgName',cNames).name('background').onChange(()=>{applyPalette(); needsRender=true;});
fC.addColor(P,'line').name('line color (hex)').onChange(()=>needsRender=true);
fC.add(P,'shadeName',cNames).name('shade / side color').onChange(()=>{applyPalette(); needsRender=true;});
const colorSL=sortList(fC, COLORS, c=>c.name, c=>c.hex, buildAll);
fC.add(P,'toneSteps',1,5,1).name('tone steps').onChange(()=>needsRender=true);
const fL=gui.addFolder('Lines');
fL.add(P,'silhouette',0,3,0.05).name('border weight').onChange(()=>needsRender=true);
fL.add(P,'outlineWidth',0,40,0.5).name('silhouette weight').onChange(()=>needsRender=true);
fL.add(P,'fineWeight',0.02,1,0.01).name('structure weight').onChange(()=>needsRender=true);
fL.add(P,'ghosts',0,0.15,0.005).name('wireframe objects').onFinishChange(buildAll);
fL.add(P,'construction',0,60,1).name('construction lines').onFinishChange(buildAll);
fL.add(P,'constOcclude').name('construction lines behind objects').onChange(()=>needsRender=true);
fL.add(P,'structure').name('interior structure').onChange(()=>needsRender=true);
fL.add(P,'interiorEdges').name('defined edges').onChange(()=>needsRender=true);
const fCam=gui.addFolder('Camera');
let _lastFov=P.fov;
fCam.add(P,'fov',10,120,1).name('perspective (FOV)').onChange(v=>{ const k=dollyFor(v)/dollyFor(_lastFov); _lastFov=v; camera.position.sub(controls.target).multiplyScalar(k).add(controls.target); camera.fov=v; camera.updateProjectionMatrix(); controls.update(); needsRender=true;});
fCam.add(P,'aspect',['1:1','4:5','3:4','16:9','9:16']).onChange(fit);
fCam.add({reset:()=>{camera.position.copy(CAM0).multiplyScalar(dollyFor(P.fov));controls.target.set(0,0,0);controls.update();}},'reset').name('reset view');

// ---------- presets (built-in + saved in this browser) ----------
const PRESET_KEYS=['seed','layout','count','spread','bgName','line','shadeName','toneSteps','silhouette','outlineWidth','fineWeight','ghosts','construction','constOcclude','structure','interiorEdges','fov','aspect'];
const BUILTIN_PRESETS={
  'Elliana · 12/21':{P:{seed:78870,layout:'Structures',count:325,spread:0.65,bgName:'Olive',line:'#000000',shadeName:'Lavender',toneSteps:1,silhouette:0.75,outlineWidth:0,fineWeight:0.1,ghosts:0.02,construction:20,constOcclude:true,structure:true,interiorEdges:true},
    colors:[['Lavender','#E2E6D8',1],['Olive','#E2E6D8',1],['Light Blue','#FFFFFF',1],['Pink','#FFD52B',1],['Grey','#4587FF',1],['Yellow','#A5C1DD',1],['Black','#F05574',1],['Blue','#A093BA',1],['White','#B5F09E',1]],
    shapes:[['cubes',1],['cylinders',1],['planes',1],['rods',1],['discs',1],['spheres',1],['rings',0]]},
};
const loadSaved=()=>{ try{ return JSON.parse(localStorage.getItem('fgscene_presets')||'{}'); }catch(e){ return {}; } };
function snapshot(){ const o={P:{}}; PRESET_KEYS.forEach(k=>o.P[k]=P[k]); o.colors=COLORS.map(c=>[c.name,c.hex,c.on?1:0]); o.shapes=SHAPES.map(s=>[s.key,s.on?1:0]);
  o.cam={pos:camera.position.toArray(),target:controls.target.toArray()}; return o; }
function applyPreset(o){ if(!o) return;
  Object.assign(P,o.P||{});
  if(o.colors){ const by=Object.fromEntries(COLORS.map(c=>[c.name,c])); const next=o.colors.map(([n,h,on])=>{ const c=by[n]||{name:n}; c.hex=h; c.on=!!on; return c; }); COLORS.forEach(c=>{ if(!next.includes(c)) next.push(c); }); COLORS.splice(0,COLORS.length,...next); }
  if(o.shapes){ const by=Object.fromEntries(SHAPES.map(s=>[s.key,s])); const next=o.shapes.filter(([k])=>by[k]).map(([k,on])=>{ by[k].on=!!on; return by[k]; }); SHAPES.forEach(s=>{ if(!next.includes(s)) next.push(s); }); SHAPES.splice(0,SHAPES.length,...next); }
  applyPalette(); shapeSL.render(); colorSL.render();
  camera.fov=P.fov; _lastFov=P.fov; camera.updateProjectionMatrix();
  if(o.cam){ camera.position.fromArray(o.cam.pos); controls.target.fromArray(o.cam.target); controls.update(); }
  gui.controllersRecursive().forEach(c=>c.updateDisplay()); fit(); buildAll(); }
const fPre=gui.addFolder('Presets');
const preState={name:''};
let preCtl;
function presetNames(){ return [...Object.keys(BUILTIN_PRESETS),...Object.keys(loadSaved())]; }
function rebuildPresetCtl(sel){ if(preCtl) preCtl.destroy(); preState.name=sel||preState.name||''; preCtl=fPre.add(preState,'name',['',...presetNames()]).name('load preset').onChange(n=>{ if(!n) return; applyPreset(BUILTIN_PRESETS[n]||loadSaved()[n]); }); fPre.$children.prepend(preCtl.domElement); }
fPre.add({save:()=>{ const n=prompt('Name this preset:', 'My preset'); if(!n) return; const all=loadSaved(); all[n]=snapshot(); localStorage.setItem('fgscene_presets',JSON.stringify(all)); rebuildPresetCtl(n); }},'save').name('💾 Save current as preset');
fPre.add({del:()=>{ const n=preState.name; if(!n||BUILTIN_PRESETS[n]){ alert('Pick one of your saved presets first (built-in ones can’t be deleted).'); return; } const all=loadSaved(); delete all[n]; localStorage.setItem('fgscene_presets',JSON.stringify(all)); rebuildPresetCtl(''); }},'del').name('Delete selected preset');
fPre.add({copy:()=>{ navigator.clipboard.writeText(JSON.stringify(snapshot())); alert('Settings copied. Paste them to share.'); }},'copy').name('Copy settings (to share)');
rebuildPresetCtl('');
gui.$children.prepend(fPre.domElement);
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
window.__scene=scene; window.__P=P; window.__COLORS=COLORS; window.__SHAPES=SHAPES; window.__export=exportPNG; window.__build=buildAll; window.__fit=fit; window.__applyPreset=applyPreset; window.__presets=BUILTIN_PRESETS;

// ---------- loop ----------
let needsRender=true;
function tick(){ requestAnimationFrame(tick); if(controls.update()) needsRender=true; if(needsRender){ renderPipeline(1); needsRender=false; } }
fit(); buildAll(); tick();
