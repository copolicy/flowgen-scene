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
  layout: 'Architectural',
  count: 480,
  sizeMin: 0.35,
  sizeRange: 12,       // max/min ratio
  spread: 1.0,
  cubes: true, planes: true, cylinders: true, discs: true, spheres: true, rods: true, rings: false,
  palette: 'Architecture (Aiden ref)',
  ghosts: 0.18,
  avoid: true,
  construction: 60,
  constructionWeight: 0.4,
  bg:'', line:'', shade:'', f1:'', f2:'', f3:'', f4:'', f5:'', f6:'',
  toneSteps: 3,
  silhouette: 1.1,
  depthFalloff: 0.7,
  interiorEdges: true,
  edgeWeight: 0.6,
  structure: true,
  structureWeight: 0.4,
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
const camera=new THREE.PerspectiveCamera(P.fov,1,0.05,400);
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
for(const k in defs){ GEO[k]=defs[k][0]; WIRE[k]=defs[k][1]; EDGE[k]=new THREE.EdgesGeometry(GEO[k],25); }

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
const depthOnlyMat = new THREE.ShaderMaterial({ vertexShader: common, fragmentShader:`void main(){gl_FragColor=vec4(0.0);}`, colorWrite:false,
  polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
const wireMat = new THREE.ShaderMaterial({
  vertexShader: `attribute float aId; void main(){ gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);} `,
  fragmentShader:`void main(){gl_FragColor=vec4(1.0);}`,
});

// ---------- build scene ----------
let meshes=[], wires=[], ghostLines=[], constLines=[];
function clearScene(){ for(const m of [...meshes,...wires,...ghostLines,...constLines]){ scene.remove(m); m.dispose&&m.dispose(); } meshes=[]; wires=[]; ghostLines=[]; constLines=[]; }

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
  const cp=[]; for(let i=0;i<P.construction;i++){ const ax=Math.floor(rnd()*3); const a=[R(-16,16)*S,R(-16,16)*S,R(-16,4)*S]; const b=a.slice(); const len=R(10,40)*S; a[ax]-=len/2; b[ax]+=len/2; cp.push(...a,...b); }
  const cg=new THREE.InstancedBufferGeometry(); cg.setAttribute('position',new THREE.Float32BufferAttribute(cp.length?cp:[0,0,0,0,0,0],3));
  cg.setAttribute('instanceMatrix',new THREE.InstancedBufferAttribute(new THREE.Matrix4().toArray(new Float32Array(16)),16)); cg.instanceCount=P.construction?1:0;
  const CL=new THREE.LineSegments(cg,wireMat); CL.frustumCulled=false; CL.visible=false; scene.add(CL); constLines=[CL];
  needsRender=true;
}
// wireMat must read instanceMatrix as attribute (mat4 from 4 vec4 attributes)
wireMat.vertexShader = `attribute vec4 iM0; attribute vec4 iM1; attribute vec4 iM2; attribute vec4 iM3;
 void main(){ mat4 m=mat4(iM0,iM1,iM2,iM3); gl_Position = projectionMatrix*modelViewMatrix*m*vec4(position,1.0);} `;
// patch: split mat4 attribute into 4 vec4 attributes for the lines
const _origBuild=build;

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
    uSil:{value:3}, uEdge:{value:1.2}, uEdgeOn:{value:1}, uWire:{value:0.8}, uWireOn:{value:1}, uLine:{value:new THREE.Color()}, uBg:{value:new THREE.Color()}, uScale:{value:1}, tDepth:{value:null}, uNear:{value:0.05}, uFar:{value:400}, uRef:{value:20}, uFall:{value:0.6} },
  vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
   uniform sampler2D tCol,tId,tWire,tDepth,tOver; uniform float uOver; uniform float uNear,uFar,uRef,uFall; uniform vec2 uRes; uniform float uSil,uEdge,uEdgeOn,uWire,uWireOn,uScale; uniform vec3 uLine,uBg;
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
     gl_FragColor=vec4(mix(col,uLine,L),1.0);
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
  for(const m of meshes) m.visible=false; for(const l of [...ghostLines,...constLines]) l.visible=true;
  wireMat.depthTest=false; renderer.setRenderTarget(rtOver); renderer.clear(); renderer.render(scene,camera); wireMat.depthTest=true;
  for(const l of [...ghostLines,...constLines]) l.visible=false; for(const m of meshes){ m.visible=true; m.material=colorMat; }
  // composite
  const u=compMat.uniforms; u.tCol.value=rtColor.texture; u.tDepth.value=rtId.depthTexture; u.uNear.value=camera.near; u.uFar.value=camera.far; u.uRef.value=camera.position.distanceTo(controls.target); u.uFall.value=P.depthFalloff; u.tId.value=rtId.texture; u.tWire.value=rtWire.texture; u.tOver.value=rtOver.texture; u.uOver.value=P.constructionWeight; u.uRes.value.set(IW,IH);
  u.uSil.value=P.silhouette; u.uEdge.value=P.edgeWeight; u.uEdgeOn.value=P.interiorEdges?1:0; u.uWire.value=P.structureWeight; u.uWireOn.value=P.structure?1:0;
  u.uLine.value.set(P.line); u.uBg.value.copy(bg); u.uScale.value=scale*SS*0.5;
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
const gui=new GUI({title:'FlowGen · Scene generator'});
const fS=gui.addFolder('Scene');
fS.add(P,'seed',0,99999,1).onChange(buildAll);
fS.add({r:()=>{P.seed=Math.floor(Math.random()*99999); gui.controllersRecursive().forEach(c=>c.updateDisplay()); buildAll();}},'r').name('🎲 Randomize');
fS.add(P,'layout',['Architectural','Burst','Scatter','Wall']).onChange(buildAll);
fS.add(P,'count',20,4000,10).name('density (count)').onFinishChange(buildAll);
fS.add(P,'sizeMin',0.05,2,0.01).name('min size').onFinishChange(buildAll);
fS.add(P,'sizeRange',1,40,0.5).name('size range (max ÷ min)').onFinishChange(buildAll);
fS.add(P,'spread',0.3,2.5,0.05).onFinishChange(buildAll);
fS.add(P,'avoid').name('small objects avoid overlaps').onChange(buildAll);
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
fL.add(P,'silhouette',0.5,8,0.1).name('silhouette weight').onChange(()=>needsRender=true);
fL.add(P,'depthFalloff',0,1.5,0.05).name('thinner with distance').onChange(()=>needsRender=true);
fL.add(P,'interiorEdges').name('hard edges').onChange(()=>needsRender=true);
fL.add(P,'edgeWeight',0.5,5,0.1).name('hard edge weight').onChange(()=>needsRender=true);
fL.add(P,'ghosts',0,0.8,0.01).name('wireframe-only objects').onFinishChange(buildAll);
fL.add(P,'construction',0,400,5).name('construction lines').onFinishChange(buildAll);
fL.add(P,'constructionWeight',0,2,0.05).name('overlay line weight').onChange(()=>needsRender=true);
fL.add(P,'structure').name('interior structure lines').onChange(()=>needsRender=true);
fL.add(P,'structureWeight',0,4,0.1).name('structure weight').onChange(()=>needsRender=true);
const fCam=gui.addFolder('Camera');
let _lastFov=P.fov;
fCam.add(P,'fov',10,120,1).name('perspective (FOV)').onChange(v=>{ const k=dollyFor(v)/dollyFor(_lastFov); _lastFov=v; camera.position.sub(controls.target).multiplyScalar(k).add(controls.target); camera.fov=v; camera.updateProjectionMatrix(); controls.update(); needsRender=true;});
fCam.add(P,'aspect',['1:1','4:5','3:4','16:9','9:16']).onChange(fit);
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
window.__P=P; window.__export=exportPNG; window.__build=buildAll; window.__fit=fit;

// ---------- loop ----------
let needsRender=true;
function tick(){ requestAnimationFrame(tick); if(controls.update()) needsRender=true; if(needsRender){ renderPipeline(1); needsRender=false; } }
fit(); buildAll(); tick();
