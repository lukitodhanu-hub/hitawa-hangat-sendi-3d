import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import timeline from './timeline.json';
import './style.css';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothstep = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

const isRenderMode = new URLSearchParams(window.location.search).has('render');
if (isRenderMode) {
  document.body.classList.add('render-mode');
}

const stageFrame = document.getElementById('stage-frame');
const canvas = document.getElementById('webgl');
const calloutsSvg = document.getElementById('callouts');
const captionBox = document.getElementById('caption-box');
const stagePill = document.getElementById('stage-pill');
const beatBanner = document.getElementById('beat-banner');
const sourceCard = document.getElementById('source-card');
const srcName = document.getElementById('src-name');
const srcQuote = document.getElementById('src-quote');
const srcUrl = document.getElementById('src-url');
const ingredientsCard = document.getElementById('ingredients-card');
const ingEtawa = document.getElementById('ing-etawa');
const ingJahe = document.getElementById('ing-jahe');
const ingHitawa = document.getElementById('ing-hitawa');
const productSlot = document.getElementById('product-slot');
const productPhoto = document.getElementById('product-photo');
const productSheen = document.getElementById('product-sheen');
const refCompare = document.getElementById('ref-compare');
const hud = document.getElementById('hud');
const btnPlay = document.getElementById('btn-play');
const scrubber = document.getElementById('scrubber');
const timeReadout = document.getElementById('time-readout');
const btnRef = document.getElementById('btn-ref');
const btnProductPhoto = document.getElementById('btn-product-photo');
const inputProductPhoto = document.getElementById('input-product-photo');
const stageButtonsWrap = document.getElementById('stage-buttons');

scrubber.max = String(timeline.duration);
if (isRenderMode) {
  hud.classList.add('hidden');
}

// --- Procedural Canvas Textures ---
function createTrabecularTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7d8be';
  ctx.fillRect(0, 0, 512, 512);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2200; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const r = 1.5 + rnd() * 7.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = rnd() > 0.35 ? 'rgba(68, 44, 22, 0.55)' : 'rgba(245, 232, 206, 0.36)';
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCreamySwirlTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 18, 256, 256, 256);
  g.addColorStop(0, '#fff7e6');
  g.addColorStop(0.45, '#f2d091');
  g.addColorStop(0.85, '#d59a47');
  g.addColorStop(1, '#7c4c1b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255, 250, 235, 0.55)';
  ctx.lineWidth = 10;
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 3.2; a += 0.12) {
      const rr = 14 + a * 20 + k * 6;
      const x = 256 + Math.cos(a + k * 1.1) * rr;
      const y = 256 + Math.sin(a + k * 1.1) * rr;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- Three.js Scene, Lighting & Postprocessing ---
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#04060a');
scene.fog = new THREE.FogExp2('#04060a', 0.055);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.26;

const camera = new THREE.PerspectiveCamera(34, 9 / 16, 0.1, 60);
camera.position.set(0, 0.15, 6.2);

const keyLight = new THREE.DirectionalLight(0xeef6ff, 1.15);
keyLight.position.set(4.2, 3.6, 2.8);
scene.add(keyLight);

const cyanRim = new THREE.SpotLight(0x38bdf8, 10, 18, Math.PI / 4, 0.65, 1.2);
cyanRim.position.set(-4.0, 2.4, -2.5);
scene.add(cyanRim);

const amberRim = new THREE.SpotLight(0xfbbf24, 9.5, 18, Math.PI / 4, 0.65, 1.2);
amberRim.position.set(3.8, -1.5, -2.2);
scene.add(amberRim);

const innerGlowLight = new THREE.PointLight(0xf59e0b, 0.2, 4.5);
innerGlowLight.position.set(0, 0, 0.55);
scene.add(innerGlowLight);

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(1080, 1920), 0.24, 0.42, 0.92);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

function resize() {
  const w = isRenderMode ? 1080 : stageFrame.clientWidth;
  const h = isRenderMode ? 1920 : stageFrame.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// --- Materials ---
const boneTex = createTrabecularTexture();
const boneMat = new THREE.MeshPhysicalMaterial({
  map: boneTex,
  bumpMap: boneTex,
  bumpScale: 0.045,
  color: 0xdcc7a4,
  roughness: 0.68,
  metalness: 0.02,
});

const cartilageMat = new THREE.MeshPhysicalMaterial({
  color: 0xbfd4ea,
  emissive: 0x0c1b2e,
  emissiveIntensity: 0.06,
  roughness: 0.22,
  metalness: 0.0,
  clearcoat: 0.85,
  clearcoatRoughness: 0.14,
  sheen: 0.3,
});

const ligamentMat = new THREE.MeshPhysicalMaterial({
  color: 0xe2e8f0,
  roughness: 0.45,
  sheen: 0.6,
  sheenColor: new THREE.Color(0xffffff),
});

const synovialMat = new THREE.MeshPhysicalMaterial({
  color: 0xfbbf24,
  emissive: 0xd97706,
  emissiveIntensity: 0.55,
  roughness: 0.06,
  metalness: 0.0,
  transmission: 0.72,
  thickness: 0.5,
  ior: 1.38,
  clearcoat: 1.0,
  transparent: true,
  opacity: 0.0,
});

const glassCapsuleMat = new THREE.MeshPhysicalMaterial({
  color: 0xcfe8ff,
  emissive: 0x0c4a6e,
  emissiveIntensity: 0.25,
  roughness: 0.16,
  metalness: 0.02,
  transmission: 0.78,
  thickness: 0.45,
  ior: 1.44,
  transparent: true,
  opacity: 0.92,
  side: THREE.DoubleSide,
});

const wrapCapsuleMat = glassCapsuleMat.clone();
wrapCapsuleMat.color.setHex(0xd9f99d);
wrapCapsuleMat.emissive.setHex(0xb45309);
wrapCapsuleMat.opacity = 0.0;

// --- Knee Joint & Hitawa Cup Assemblies ---
const worldGroup = new THREE.Group();
scene.add(worldGroup);

const jointGroup = new THREE.Group();
worldGroup.add(jointGroup);

const femurGroup = new THREE.Group();
femurGroup.position.set(0, 0.22, 0);
jointGroup.add(femurGroup);

const femurShaftPts = [
  new THREE.Vector2(0.0, 0.35),
  new THREE.Vector2(0.56, 0.38),
  new THREE.Vector2(0.46, 0.85),
  new THREE.Vector2(0.42, 1.85),
  new THREE.Vector2(0.0, 1.85),
];
femurGroup.add(new THREE.Mesh(new THREE.LatheGeometry(femurShaftPts, 32), boneMat));

const condyleGeo = new THREE.SphereGeometry(0.37, 28, 22);
const condyleL = new THREE.Mesh(condyleGeo, boneMat);
condyleL.scale.set(0.95, 1.05, 1.15);
condyleL.position.set(-0.27, 0.14, 0.04);
femurGroup.add(condyleL);

const condyleR = condyleL.clone();
condyleR.position.x = 0.27;
femurGroup.add(condyleR);

const cartFemL = new THREE.Mesh(new THREE.SphereGeometry(0.385, 28, 20, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.52), cartilageMat);
cartFemL.scale.set(0.96, 1.04, 1.15);
cartFemL.position.copy(condyleL.position);
femurGroup.add(cartFemL);

const cartFemR = cartFemL.clone();
cartFemR.position.copy(condyleR.position);
femurGroup.add(cartFemR);

const tibiaGroup = new THREE.Group();
tibiaGroup.position.set(0, -0.34, 0);
jointGroup.add(tibiaGroup);

const tibiaShaftPts = [
  new THREE.Vector2(0.0, -1.75),
  new THREE.Vector2(0.36, -1.75),
  new THREE.Vector2(0.43, -0.65),
  new THREE.Vector2(0.62, -0.05),
  new THREE.Vector2(0.0, 0.02),
];
tibiaGroup.add(new THREE.Mesh(new THREE.LatheGeometry(tibiaShaftPts, 32), boneMat));

const tibiaCart = new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.58, 0.13, 32), cartilageMat);
tibiaCart.scale.set(1.04, 1.0, 0.85);
tibiaCart.position.set(0, 0.05, 0.03);
tibiaGroup.add(tibiaCart);

const meniscusGeo = new THREE.TorusGeometry(0.24, 0.068, 16, 28, Math.PI * 1.45);
const meniscusL = new THREE.Mesh(meniscusGeo, cartilageMat);
meniscusL.rotation.set(Math.PI / 2, 0, 0.4);
meniscusL.position.set(-0.27, 0.14, 0.03);
tibiaGroup.add(meniscusL);

const meniscusR = new THREE.Mesh(meniscusGeo, cartilageMat);
meniscusR.rotation.set(Math.PI / 2, 0, Math.PI - 0.4);
meniscusR.position.set(0.27, 0.14, 0.03);
tibiaGroup.add(meniscusR);

const ligCurve1 = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.08, 0.24, 0.08),
  new THREE.Vector3(0.0, -0.02, 0.02),
  new THREE.Vector3(0.11, -0.22, -0.06),
]);
const ligCurve2 = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.1, 0.24, -0.05),
  new THREE.Vector3(0.0, -0.02, -0.02),
  new THREE.Vector3(-0.09, -0.22, 0.08),
]);
jointGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ligCurve1, 20, 0.05, 10, false), ligamentMat));
jointGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ligCurve2, 20, 0.045, 10, false), ligamentMat));

const fluidPool = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.13, 20, 44), synovialMat);
fluidPool.rotation.x = Math.PI / 2;
fluidPool.scale.set(1.25, 0.85, 0.72);
fluidPool.position.set(0, -0.05, 0.04);
jointGroup.add(fluidPool);

const shellBack = new THREE.Mesh(
  new THREE.SphereGeometry(0.95, 36, 28, Math.PI * 0.85, Math.PI * 1.3, 0.15, Math.PI - 0.3),
  glassCapsuleMat
);
shellBack.scale.set(0.92, 1.55, 0.84);
jointGroup.add(shellBack);

const shellFrontCutaway = new THREE.Mesh(
  new THREE.SphereGeometry(0.96, 36, 28, -Math.PI * 0.15, Math.PI * 1.0, 0.15, Math.PI - 0.3),
  glassCapsuleMat
);
shellFrontCutaway.scale.set(0.92, 1.55, 0.84);
jointGroup.add(shellFrontCutaway);

const harmonyCapsule = new THREE.Mesh(new THREE.SphereGeometry(1.06, 36, 28), wrapCapsuleMat);
harmonyCapsule.scale.set(0.96, 1.58, 0.88);
jointGroup.add(harmonyCapsule);

const capillaryMat = new THREE.MeshPhysicalMaterial({
  color: 0xef4444,
  emissive: 0xf59e0b,
  emissiveIntensity: 0.15,
  roughness: 0.25,
  transparent: true,
  opacity: 0.0,
});
const capillaryGroup = new THREE.Group();
jointGroup.add(capillaryGroup);

const capCurves = [
  new THREE.CatmullRomCurve3([new THREE.Vector3(-0.74, 0.65, 0.24), new THREE.Vector3(-0.78, 0.12, 0.36), new THREE.Vector3(-0.66, -0.45, 0.22)]),
  new THREE.CatmullRomCurve3([new THREE.Vector3(0.74, 0.62, 0.22), new THREE.Vector3(0.79, 0.06, 0.34), new THREE.Vector3(0.68, -0.48, 0.20)]),
  new THREE.CatmullRomCurve3([new THREE.Vector3(-0.56, 0.45, -0.35), new THREE.Vector3(-0.64, -0.05, -0.25), new THREE.Vector3(-0.52, -0.52, -0.32)]),
  new THREE.CatmullRomCurve3([new THREE.Vector3(0.56, 0.44, -0.32), new THREE.Vector3(0.64, -0.06, -0.24), new THREE.Vector3(0.54, -0.50, -0.30)]),
];
capCurves.forEach((curve, idx) => {
  capillaryGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, idx < 2 ? 0.028 : 0.02, 10, false), capillaryMat));
});

const particleGroup = new THREE.Group();
jointGroup.add(particleGroup);
const goldOrbMat = new THREE.MeshStandardMaterial({
  color: 0xfde68a,
  emissive: 0xf59e0b,
  emissiveIntensity: 1.65,
  roughness: 0.15,
  transparent: true,
  opacity: 0.0,
});
const milkOrbMat = new THREE.MeshStandardMaterial({
  color: 0xf8fafc,
  emissive: 0xbae6fd,
  emissiveIntensity: 0.85,
  roughness: 0.2,
  transparent: true,
  opacity: 0.0,
});

const orbs = [];
for (let i = 0; i < 42; i++) {
  const isGold = i % 3 !== 0;
  const sp = new THREE.Mesh(new THREE.SphereGeometry(isGold ? 0.028 : 0.024, 10, 8), isGold ? goldOrbMat : milkOrbMat);
  sp.userData = {
    ang: (i / 42) * Math.PI * 2,
    rad: 0.28 + (i % 5) * 0.12,
    yBase: ((i % 7) - 3) * 0.13,
    speed: 0.65 + (i % 4) * 0.22,
  };
  particleGroup.add(sp);
  orbs.push(sp);
}

const cupGroup = new THREE.Group();
cupGroup.position.set(0.32, -1.65, 0.35);
worldGroup.add(cupGroup);

const cupMat = new THREE.MeshPhysicalMaterial({
  color: 0x1e222b,
  roughness: 0.42,
  metalness: 0.05,
  clearcoat: 0.3,
  transparent: true,
  opacity: 0.0,
});
const cupPts = [
  new THREE.Vector2(0.0, 0.0),
  new THREE.Vector2(0.32, 0.0),
  new THREE.Vector2(0.39, 0.35),
  new THREE.Vector2(0.43, 0.62),
  new THREE.Vector2(0.39, 0.62),
  new THREE.Vector2(0.35, 0.36),
  new THREE.Vector2(0.28, 0.06),
  new THREE.Vector2(0.0, 0.06),
];
cupGroup.add(new THREE.Mesh(new THREE.LatheGeometry(cupPts, 36), cupMat));

const foamMat = new THREE.MeshStandardMaterial({
  map: createCreamySwirlTexture(),
  emissive: 0x78350f,
  emissiveIntensity: 0.35,
  roughness: 0.38,
  transparent: true,
  opacity: 0.0,
});
const foamDisc = new THREE.Mesh(new THREE.CircleGeometry(0.39, 32), foamMat);
foamDisc.rotation.x = -Math.PI / 2;
foamDisc.position.y = 0.56;
cupGroup.add(foamDisc);

// Callout Anchors
const anchorKapsul = new THREE.Object3D();
anchorKapsul.position.set(-0.72, 0.72, 0.32);
jointGroup.add(anchorKapsul);

const anchorRawan = new THREE.Object3D();
anchorRawan.position.set(0.38, 0.25, 0.32);
femurGroup.add(anchorRawan);

const anchorKapiler = new THREE.Object3D();
anchorKapiler.position.set(-0.76, 0.06, 0.36);
jointGroup.add(anchorKapiler);

const anchorSinovial = new THREE.Object3D();
anchorSinovial.position.set(0.48, -0.05, 0.24);
jointGroup.add(anchorSinovial);

const anchorCup = new THREE.Object3D();
anchorCup.position.set(0.18, 0.55, 0.25);
cupGroup.add(anchorCup);

let currentSec = 0;

function renderCallout(anchorObj, labelText, offsetX, offsetY, opacity) {
  if (opacity <= 0.05) return '';
  const v = new THREE.Vector3();
  anchorObj.getWorldPosition(v);
  v.project(camera);
  if (v.z > 1) return '';
  const sx = (v.x * 0.5 + 0.5) * 1080;
  const sy = (-v.y * 0.5 + 0.5) * 1920;
  const isLeft = sx < 540;
  const tx = isLeft ? Math.max(290, sx + offsetX * 0.45) : Math.min(790, sx + offsetX * 0.45);
  const ty = Math.max(360, Math.min(1320, sy + offsetY));
  const shelfX = isLeft ? 74 : 1006;
  const textX = isLeft ? 74 : 1006;
  const anchorAttr = isLeft ? 'start' : 'end';
  return `
    <g opacity="${opacity.toFixed(3)}">
      <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5" fill="#fbbf24" />
      <polyline points="${sx.toFixed(1)},${sy.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)} ${shelfX},${ty.toFixed(1)}"
        fill="none" stroke="rgba(248,250,252,0.75)" stroke-width="2" />
      <text x="${textX}" y="${(ty - 12).toFixed(1)}" text-anchor="${anchorAttr}"
        fill="#f8fafc" font-family="Inter, sans-serif" font-weight="700" font-size="24">${labelText}</text>
    </g>`;
}

const REF_FILES = [
  '/refs/1_start.jpg',
  '/refs/2_middle_1.jpg',
  '/refs/2_middle_1.jpg',
  '/refs/4_near_end.jpg',
  '/refs/5_ending.jpg',
];

function updateOverlaysAndHUD(t) {
  const scenes = timeline.scenes;
  let activeIdx = scenes.findIndex((s) => t >= s.start && t < s.end);
  if (activeIdx === -1) activeIdx = scenes.length - 1;

  const beats = timeline.beats || [];
  let bi = beats.findIndex((b) => t >= b.start && t < b.end);
  if (bi === -1) bi = Math.max(0, beats.length - 1);
  const beat = beats[bi];

  const beatTag = beat ? `${beat.id.toUpperCase()} · ` : '';
  const shortStage = scenes[activeIdx].label.split(':')[0];
  stagePill.textContent = `${beatTag}TAHAP ${activeIdx + 1} · ${shortStage.toUpperCase()}`;
  beatBanner.textContent = beat ? beat.teks_layar : '';

  // Official source citation card during b04 (Kemenkes) & b08 (MedlinePlus)
  if (beat && beat.sumber) {
    srcName.textContent = beat.sumber.nama;
    srcQuote.textContent = `"${beat.sumber.kutipan}"`;
    srcUrl.textContent = beat.sumber.url;
    sourceCard.classList.add('show');
  } else {
    sourceCard.classList.remove('show');
  }

  // Hitawa ingredients card during Stage 5 b15-b17
  const showIng = beat && ['b15', 'b16', 'b17'].includes(beat.id);
  ingredientsCard.classList.toggle('show', Boolean(showIng));
  ingEtawa.classList.toggle('active', beat?.id === 'b15' || beat?.id === 'b17');
  ingJahe.classList.toggle('active', beat?.id === 'b16' || beat?.id === 'b17');
  ingHitawa.classList.toggle('active', beat?.id === 'b17');

  if (refCompare.classList.contains('show')) {
    refCompare.src = REF_FILES[activeIdx] || REF_FILES[0];
  }

  const words = timeline.words;
  let wi = words.findIndex((w) => t >= w.start && t <= w.end);
  if (wi === -1) {
    wi = words.findLastIndex((w) => w.start <= t);
  }
  if (wi >= 0) {
    const winStart = Math.max(0, Math.floor(wi / 3) * 3);
    const slice = words.slice(winStart, winStart + 3);
    captionBox.innerHTML = slice
      .map((w, idx) => `<span class="word ${winStart + idx === wi ? 'active' : ''}">${w.word}</span>`)
      .join(' ');
  } else {
    captionBox.innerHTML = '';
  }

  scrubber.value = t.toFixed(2);
  timeReadout.textContent = `${t.toFixed(2).padStart(5, '0')}s / ${timeline.duration.toFixed(2)}s`;
  Array.from(stageButtonsWrap.children).forEach((btn, i) => {
    btn.classList.toggle('active', i === activeIdx);
  });
}

window.seekTo = (seconds) => {
  const t = Math.max(0, Math.min(timeline.duration, Number(seconds) || 0));
  currentSec = t;

  const s1 = timeline.scenes[1].start;
  const s2 = timeline.scenes[2].start;
  const s3 = timeline.scenes[3].start;
  const s4 = timeline.scenes[4].start;

  const pCutaway = smoothstep(s1 - 0.5, s1 + 3.2, t);
  const pThermal = smoothstep(s2 - 0.5, s2 + 3.5, t) * (1 - smoothstep(s4 - 2.0, s4 + 2.5, t));
  const pClimax = smoothstep(s3 - 0.8, s3 + 3.2, t) * (1 - smoothstep(s4 - 1.5, s4 + 2.5, t));
  const pEnding = smoothstep(s4 - 1.0, s4 + 3.5, t);

  // Subtle ~1.5s visual pattern interrupt micro-pulse for high retention
  const pulse15 = Math.sin((t / 1.5) * Math.PI * 2) * 0.045;

  let camZ = lerp(6.2, 4.7, smoothstep(s1 - 0.8, s1 + 3.5, t));
  camZ = lerp(camZ, 3.85, smoothstep(s2 - 0.5, s2 + 3.8, t));
  camZ = lerp(camZ, 3.15, smoothstep(s3 - 0.5, s3 + 3.8, t));
  camZ = lerp(camZ, 6.45, pEnding) + pulse15;

  let camY = lerp(0.12, -0.02, smoothstep(s2 - 0.5, s2 + 3.8, t));
  camY = lerp(camY, -0.25, pEnding);

  camera.position.set(Math.sin(t * 0.25) * 0.09, camY, camZ);
  camera.lookAt(0, lerp(0.0, -0.35, pEnding), 0);

  jointGroup.position.set(lerp(0, -0.04, pEnding), lerp(0, 0.88, pEnding), 0);
  const jointScale = lerp(1.0, 0.76, pEnding);
  jointGroup.scale.setScalar(jointScale);
  jointGroup.rotation.y = Math.sin(t * 0.42) * 0.22 + lerp(0.28, 0.08, pCutaway);

  glassCapsuleMat.opacity = lerp(0.92, 0.42, pCutaway) * (1 - pEnding * 0.75);
  shellFrontCutaway.position.set(pCutaway * 0.85, 0, pCutaway * 0.6);
  shellFrontCutaway.material.opacity = lerp(0.92, 0.0, smoothstep(s1 - 0.2, s1 + 2.2, t));
  shellFrontCutaway.visible = shellFrontCutaway.material.opacity > 0.02;

  wrapCapsuleMat.opacity = pEnding * 0.62;
  harmonyCapsule.visible = pEnding > 0.02;

  const flex = (pClimax + pEnding) * Math.sin(t * 1.45) * 0.09;
  femurGroup.rotation.x = flex;
  femurGroup.position.y = 0.22 + (pClimax + pEnding) * 0.03;

  const synOpacity = smoothstep(s1 + 0.4, s1 + 4.5, t) * 0.48 + pClimax * 0.46 + pEnding * 0.25;
  synovialMat.opacity = Math.min(0.94, synOpacity);
  synovialMat.emissiveIntensity = 0.3 + pClimax * 0.95 + pEnding * 0.35;
  fluidPool.scale.set(1.22 + Math.sin(t * 2.1) * 0.04, 0.85, 0.72 + Math.cos(t * 1.8) * 0.04);
  innerGlowLight.intensity = 0.15 + smoothstep(s1, s1 + 5.0, t) * 0.95 + pClimax * 1.1;

  capillaryMat.opacity = smoothstep(s1 + 1.5, s1 + 5.5, t) * (1 - pEnding * 0.5) * 0.88;
  capillaryMat.emissiveIntensity = 0.2 + pThermal * (1.5 + 0.6 * Math.sin(t * 4.5));

  const orbOpacity = clamp01(pThermal * 0.95 + pClimax * 0.85 + pEnding * 0.55);
  goldOrbMat.opacity = orbOpacity;
  milkOrbMat.opacity = orbOpacity * 0.9;
  orbs.forEach((sp) => {
    const d = sp.userData;
    const ang = d.ang + t * d.speed;
    const inward = lerp(1.0, 0.58, pClimax);
    sp.position.set(
      Math.cos(ang) * d.rad * inward,
      d.yBase + Math.sin(t * 1.6 + d.ang) * 0.07,
      Math.sin(ang) * d.rad * 0.78 * inward
    );
  });

  cupGroup.visible = pEnding > 0.01;
  cupGroup.position.set(lerp(0.32, 0.56, pEnding), lerp(-2.25, -0.96, pEnding), lerp(0.35, 0.48, pEnding));
  cupGroup.rotation.y = t * 0.18;
  cupMat.opacity = pEnding;
  foamMat.opacity = pEnding;

  const pBox = smoothstep(s4 - 0.3, s4 + 1.0, t);
  if (productSlot) {
    productSlot.style.opacity = pBox.toFixed(3);
    const boxY = lerp(26, Math.sin(t * 1.45) * 5, pBox);
    const boxScale = lerp(0.92, 1.0 + Math.sin(t * 2.1) * 0.014, pBox);
    const boxTiltY = Math.sin(t * 0.85) * 3.5;
    productSlot.style.transform = `translateY(${boxY.toFixed(1)}px) scale(${boxScale.toFixed(4)}) perspective(700px) rotateY(${boxTiltY.toFixed(2)}deg)`;
    productSlot.setAttribute('aria-hidden', pBox > 0.05 ? 'false' : 'true');
  }
  if (productSheen) {
    const sweep = ((t % 3.0) / 3.0) * 240 - 120;
    productSheen.style.transform = `translateX(${sweep.toFixed(1)}%)`;
  }

  composer.render();

  let svgHtml = '';
  svgHtml += renderCallout(anchorKapsul, 'Kapsul Sendi', -150, -90, smoothstep(0.6, 1.5, t) * (1 - smoothstep(s1 - 0.8, s1, t)));
  svgHtml += renderCallout(anchorRawan, 'Tulang Rawan', 150, -80, smoothstep(s1 + 1.0, s1 + 2.5, t) * (1 - smoothstep(s2 - 1.0, s2, t)));
  svgHtml += renderCallout(anchorKapiler, 'Sirkulasi Hangat', -140, -70, smoothstep(s2 + 1.0, s2 + 2.8, t) * (1 - smoothstep(s3 - 1.2, s3, t)));
  svgHtml += renderCallout(anchorSinovial, 'Cairan Sinovial Emas', 135, -75, smoothstep(s3 + 1.0, s3 + 2.8, t) * (1 - smoothstep(s4 - 1.2, s4, t)));
  svgHtml += renderCallout(anchorCup, 'Hitawa: Susu Etawa + Jahe', -130, -85, smoothstep(s4 + 1.5, s4 + 3.5, t));
  calloutsSvg.innerHTML = svgHtml;

  updateOverlaysAndHUD(t);
};

timeline.scenes.forEach((sc, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.innerHTML = `<b>${idx + 1}. ${sc.id}</b><small>${sc.start.toFixed(0)}s–${sc.end.toFixed(0)}s</small>`;
  btn.addEventListener('click', () => window.seekTo(sc.start + 0.35));
  stageButtonsWrap.appendChild(btn);
});

let playing = !isRenderMode;
let lastTs = performance.now();

function tick(now) {
  const dt = (now - lastTs) / 1000;
  lastTs = now;
  if (playing && !isRenderMode) {
    let next = currentSec + dt;
    if (next > timeline.duration) next = 0;
    window.seekTo(next);
  }
  requestAnimationFrame(tick);
}

btnPlay.addEventListener('click', () => {
  playing = !playing;
  btnPlay.textContent = playing ? '⏸ Pause' : '▶ Play';
});

scrubber.addEventListener('input', (e) => {
  playing = false;
  btnPlay.textContent = '▶ Play';
  window.seekTo(parseFloat(e.target.value));
});

btnRef.addEventListener('click', () => {
  const showing = refCompare.classList.toggle('show');
  btnRef.textContent = showing ? 'Bandingkan Foto Ref: ON' : 'Bandingkan Foto Ref: OFF';
  btnRef.classList.toggle('active', showing);
  updateOverlaysAndHUD(currentSec);
});

let customProductObjectUrl = null;
if (btnProductPhoto && inputProductPhoto && productPhoto) {
  btnProductPhoto.addEventListener('click', () => inputProductPhoto.click());
  inputProductPhoto.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (customProductObjectUrl) URL.revokeObjectURL(customProductObjectUrl);
    customProductObjectUrl = URL.createObjectURL(file);
    productPhoto.src = customProductObjectUrl;
    btnProductPhoto.textContent = `📷 ${file.name.slice(0, 18)}`;
    btnProductPhoto.classList.add('active');
    window.seekTo(Math.max(timeline.scenes[4].start + 1.5, currentSec));
  });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') {
    hud.classList.toggle('hidden');
  } else if (e.code === 'Space' && !isRenderMode) {
    e.preventDefault();
    btnPlay.click();
  }
});

resize();
window.seekTo(0);
requestAnimationFrame(tick);
