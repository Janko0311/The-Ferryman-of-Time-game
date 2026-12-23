import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { wrapEffect } from '@react-three/postprocessing';
import * as THREE from 'three';
import { Uniform } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { audioEngine } from '../core/AudioEngine';
import { getActiveChapter } from '../core/StoryScript';
import { useGameStore } from '../state/useGameStore';

/* -------------------------------------------------------------------------- */
/*  Phase 2 constants (docs/BLENDER_PIPELINE.md)                              */
/* -------------------------------------------------------------------------- */

const SONG_SECONDS = 142;
const CAMERA_FOV = 40;
const MODEL_BASE = `${import.meta.env.BASE_URL}models/`;

/** Starry Indigo -> Warm Twilight Plum -> Sacred Golden Dawn */
const SKY_INDIGO = new THREE.Color('#091024');

const WATER_DEEP_STOPS = ['#0D182E', '#221A2E', '#2C1E18'].map((c) => new THREE.Color(c));

/**
 * Sky/fog horizon journey: Starry Indigo -> velvet dusk blue -> Warm Twilight
 * Plum -> Sacred Golden Dawn. The three spec anchors (#091024, #7A4942,
 * #D99B43) are preserved, with a cool dusk bridge so Chapters 1–2 keep their
 * indigo night identity before the hearth warms the horizon.
 */
const SKY_HORIZON_KNOTS = [
  { at: 0.0, color: new THREE.Color('#091024') },
  { at: 0.27, color: new THREE.Color('#1E3568') },
  { at: 0.44, color: new THREE.Color('#3A4F86') },
  { at: 0.56, color: new THREE.Color('#7A4942') },
  { at: 1.0, color: new THREE.Color('#D99B43') },
];
const GLOW_NIGHT = new THREE.Color('#7CA5D8');
const GLOW_AMBER = new THREE.Color('#F5B041');
const GLOW_GOLD = new THREE.Color('#F5C76B');

const BOAT_URL = `${MODEL_BASE}origami_boat.glb`;

interface PropSpec {
  id: 'bridge' | 'bicycle' | 'eaves' | 'station';
  chapterId: 1 | 2 | 3 | 4;
  url: string;
  position: [number, number, number];
  yaw: number;
  scale: number;
  phase: number;
  glowLocal: [number, number, number];
  glowScale: number;
  lightIntensity: number;
  mountDelay: number;
}

const PROP_SPECS: PropSpec[] = [
  {
    id: 'bridge',
    chapterId: 1,
    url: `${MODEL_BASE}memory_props_bridge.glb`,
    position: [-3.6, 0.04, -4.4],
    yaw: 0.4,
    scale: 0.92,
    phase: 0.0,
    glowLocal: [0, 1.12, 0.5],
    glowScale: 1.2,
    lightIntensity: 9.0,
    mountDelay: 0.45,
  },
  {
    id: 'bicycle',
    chapterId: 2,
    url: `${MODEL_BASE}memory_props_bicycle.glb`,
    position: [3.8, 0.04, -5.6],
    yaw: -0.4,
    scale: 1.0,
    phase: 1.4,
    glowLocal: [0.28, 1.18, 0.42],
    glowScale: 0.88,
    lightIntensity: 7.5,
    mountDelay: 0.0,
  },
  {
    id: 'eaves',
    chapterId: 3,
    url: `${MODEL_BASE}memory_props_eaves.glb`,
    position: [-8.3, 0.04, -8.6],
    yaw: 0.46,
    scale: 0.86,
    phase: 2.6,
    glowLocal: [0, 1.0, 0.62],
    glowScale: 1.3,
    lightIntensity: 11.0,
    mountDelay: 0.0,
  },
  {
    id: 'station',
    chapterId: 4,
    url: `${MODEL_BASE}memory_props_station.glb`,
    position: [8.3, 0.04, -10.8],
    yaw: -0.38,
    scale: 0.82,
    phase: 3.9,
    glowLocal: [0, 1.46, 0.58],
    glowScale: 1.35,
    lightIntensity: 11.0,
    mountDelay: 0.0,
  },
];

/* -------------------------------------------------------------------------- */
/*  Easing & procedural textures                                              */
/* -------------------------------------------------------------------------- */

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** Classic Elastic.Out — origami paper springing back into its folded shape. */
function elasticOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const p = 0.36;
  return Math.pow(2, -10 * t) * Math.sin(((t - p / 4) * (Math.PI * 2)) / p) + 1;
}

function sampleSkyHorizon(out: THREE.Color, p: number): THREE.Color {
  const t = clamp01(p);
  for (let i = 0; i < SKY_HORIZON_KNOTS.length - 1; i++) {
    const a = SKY_HORIZON_KNOTS[i];
    const b = SKY_HORIZON_KNOTS[i + 1];
    if (t <= b.at) {
      const local = (t - a.at) / Math.max(1e-6, b.at - a.at);
      return out.copy(a.color).lerp(b.color, clamp01(local));
    }
  }
  return out.copy(SKY_HORIZON_KNOTS[SKY_HORIZON_KNOTS.length - 1].color);
}

let sharedDracoLoader: DRACOLoader | null = null;

function configureGltfLoader(loader: GLTFLoader) {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    sharedDracoLoader.setDecoderConfig({ type: 'wasm' });
  }
  loader.setDRACOLoader(sharedDracoLoader);
}

let washiBumpTexture: THREE.CanvasTexture | null = null;

/** Runtime procedural Washi paper grain (recreates Blender Noise -> Bump 0.12). */
function getWashiBumpTexture(): THREE.CanvasTexture {
  if (washiBumpTexture) return washiBumpTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    washiBumpTexture = new THREE.CanvasTexture(canvas);
    return washiBumpTexture;
  }

  let seed = 0x5f3759df;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Soft cloudy noise + laid washi lines + fine mulberry fibers
      const v =
        128 +
        (rand() - 0.5) * 26 +
        Math.sin((x + y * 0.6) * 0.19) * 7 +
        Math.sin(y * ((Math.PI * 2) / 18)) * 4;
      const c = Math.max(0, Math.min(255, v));
      img.data[i] = c;
      img.data[i + 1] = c;
      img.data[i + 2] = c;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Long translucent paper fibers (kozo strands)
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 90; i++) {
      const x0 = rand() * size;
      const y0 = rand() * size;
      const len = 14 + rand() * 34;
      const ang = rand() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(
        x0 + Math.cos(ang) * len * 0.5 + (rand() - 0.5) * 10,
        y0 + Math.sin(ang) * len * 0.5 + (rand() - 0.5) * 10,
        x0 + Math.cos(ang) * len,
        y0 + Math.sin(ang) * len
      );
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  washiBumpTexture = tex;
  return tex;
}

let lanternGlowTexture: THREE.CanvasTexture | null = null;

function getLanternGlowTexture(): THREE.CanvasTexture {
  if (lanternGlowTexture) return lanternGlowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255, 244, 220, 1.0)');
    g.addColorStop(0.18, 'rgba(250, 200, 112, 0.82)');
    g.addColorStop(0.45, 'rgba(245, 176, 65, 0.34)');
    g.addColorStop(0.75, 'rgba(245, 150, 60, 0.08)');
    g.addColorStop(1.0, 'rgba(245, 150, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  lanternGlowTexture = tex;
  return tex;
}

/* -------------------------------------------------------------------------- */
/*  Warm HDR tints for additive lantern halos (bloom picks these up)          */
/* -------------------------------------------------------------------------- */

const GLOW_HDR = new THREE.Color('#F5B041').multiplyScalar(1.8);
const GLOW_POOL_HDR = new THREE.Color('#F5B041').multiplyScalar(0.72);

/* -------------------------------------------------------------------------- */
/*  Dawn clamp post effect — soft bloom stays below #FFF8E7                   */
/* -------------------------------------------------------------------------- */

class DawnClampEffect extends Effect {
  constructor() {
    super(
      'DawnClampEffect',
      `
      uniform vec3 uClampMax;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(min(inputColor.rgb, uClampMax), inputColor.a);
      }
      `,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, Uniform>([
          // Linear-sRGB ceiling of #FFF8E7 (warm ivory, never harsh #FFFFFF).
          ['uClampMax', new Uniform(new THREE.Vector3(0.992, 0.936, 0.795))],
        ]),
      }
    );
  }
}

const DawnClamp = wrapEffect(DawnClampEffect);

/* -------------------------------------------------------------------------- */
/*  Shaders — sky dome & shimmering river                                     */
/* -------------------------------------------------------------------------- */

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGlowColor;
  uniform float uGlowStrength;
  uniform float uStars;
  uniform float uTime;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y, 0.0, 1.0);
    float t = pow(1.0 - up, 5.0);
    vec3 col = mix(uTop, uHorizon, t);

    // Horizon sanctuary glow toward the bow (-Z)
    float forward = smoothstep(-0.45, 0.9, -d.z);
    float hglow = pow(1.0 - clamp(abs(d.y), 0.0, 1.0), 26.0) * forward;
    col += uGlowColor * hglow * uGlowStrength;

    // Soft crescent moon
    vec3 moonDir = normalize(vec3(0.245, 0.066, -0.85));
    vec3 cutDir = normalize(vec3(0.254, 0.073, -0.850));
    float moon = smoothstep(0.033, 0.029, distance(d, moonDir));
    float cut = smoothstep(0.031, 0.027, distance(d, cutDir));
    col += vec3(0.96, 0.90, 0.72) * clamp(moon - cut, 0.0, 1.0) * (0.35 + 0.65 * uStars);

    // Twinkling stars (fade as golden dawn arrives)
    vec2 sph = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
    vec2 st = sph * vec2(46.0, 62.0);
    vec2 id = floor(st);
    vec2 f = fract(st) - 0.5;
    float rnd = hash21(id);
    vec2 jitter = (vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5) * 0.62;
    float dist = length(f + jitter);
    float star = smoothstep(0.11, 0.0, dist) * step(0.80, rnd);
    float twinkle = 0.55 + 0.45 * sin(uTime * (0.7 + rnd * 2.1) + rnd * 62.0);
    col += vec3(0.94, 0.90, 0.78) * star * twinkle * uStars * smoothstep(0.03, 0.24, d.y);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const WATER_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDawn;
  uniform vec3 uDeep;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  varying vec3 vWorld;

  void main() {
    float depthT = clamp((-vWorld.z - 1.0) / 42.0, 0.0, 1.0);

    // Deep near river water blending into the mirrored horizon
    vec3 col = mix(uDeep, uHorizon, smoothstep(0.55, 1.0, depthT) * 0.86);

    // Horizon mirror band
    float horizonBand = smoothstep(0.84, 1.0, depthT);
    col = mix(col, uHorizon, horizonBand * 0.92);

    // Reflection column of the sky glow / lanterns down the river center
    float columnWidth = 0.22 + depthT * 0.95;
    float colMask = exp(-pow(vWorld.x * columnWidth, 2.0));

    // Shimmering horizontal ripple strokes
    float waveA = sin(vWorld.z * 1.05 + uTime * 0.85 + sin(vWorld.x * 0.62 + uTime * 0.4) * 1.6);
    float waveB = sin(vWorld.z * 2.35 - uTime * 1.15 + vWorld.x * 0.45);
    float shimmer = smoothstep(0.50, 1.0, waveA * 0.5 + 0.5) * (0.55 + 0.45 * waveB);
    shimmer *= smoothstep(0.22, 0.86, depthT) * colMask;
    col += uGlow * shimmer * (0.26 + 0.42 * uDawn);

    // Broad glow pool toward horizon center
    float hglow = exp(-pow(vWorld.x / (7.0 + 9.0 * depthT), 2.0)) * smoothstep(0.58, 1.0, depthT);
    col += uGlow * hglow * (0.12 + 0.42 * uDawn);

    // Very soft concentric ripples around the boat lane
    float r = length(vec2(vWorld.x, (vWorld.z + 1.2) * 0.55));
    float rings = smoothstep(0.965, 1.0, sin(r * 2.4 - uTime * 0.85));
    col += uGlow * rings * 0.026 * smoothstep(0.05, 0.6, depthT) * (0.35 + 0.65 * colMask);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  Model preparation (morph targets + runtime Washi grain)                   */
/* -------------------------------------------------------------------------- */

interface PreparedModel {
  object: THREE.Object3D;
  morphs: Array<{ mesh: THREE.Mesh; index: number }>;
  materials: THREE.MeshStandardMaterial[];
}

function usePreparedModel(url: string): PreparedModel {
  const gltf = useLoader(GLTFLoader, url, configureGltfLoader);

  const prepared = useMemo<PreparedModel>(() => {
    const root = gltf.scene.clone(true);
    const bumpMap = getWashiBumpTexture();
    const morphs: PreparedModel['morphs'] = [];
    const materials: THREE.MeshStandardMaterial[] = [];

    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;

      const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (source instanceof THREE.MeshStandardMaterial) {
        const mat = source.clone();
        mat.side = THREE.FrontSide;
        mat.roughness = 0.85;
        mat.bumpMap = bumpMap;
        mat.bumpScale = 0.04;
        mat.needsUpdate = true;
        mesh.material = mat;
        materials.push(mat);
      }

      const dict = mesh.morphTargetDictionary;
      const influences = mesh.morphTargetInfluences;
      if (dict && influences) {
        const idx = dict.Popped ?? 0;
        influences[idx] = 0;
        morphs.push({ mesh, index: idx });
      }
    });

    return { object: root, morphs, materials };
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      for (const mat of prepared.materials) mat.dispose();
    };
  }, [prepared]);

  return prepared;
}

function setPopInfluence(morphs: PreparedModel['morphs'], value: number) {
  for (const { mesh, index } of morphs) {
    const influences = mesh.morphTargetInfluences;
    if (influences) influences[index] = value;
  }
}

/* -------------------------------------------------------------------------- */
/*  Riverbank Memory Props                                                    */
/* -------------------------------------------------------------------------- */

const POP_DURATION = 1.75;

function MemoryProp({ spec }: { spec: PropSpec }) {
  const prepared = usePreparedModel(spec.url);
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const glowMatRef = useRef<THREE.SpriteMaterial>(null);
  const glowTex = useMemo(() => getLanternGlowTexture(), []);

  const animRef = useRef({
    wasPopped: false,
    popStart: -10,
    progress: 0,
    initialized: false,
  });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const store = useGameStore.getState();

    let shouldPop = false;
    if (store.screen === 'POSTCARD') {
      shouldPop = true;
    } else if (store.screen === 'PLAYING') {
      const activeId = getActiveChapter(audioEngine.getSongTimeSec()).id;
      shouldPop = spec.chapterId <= activeId;
    } else {
      // Menu / dockside lantern ritual: the first memory bridge waits by the bank
      shouldPop = spec.chapterId === 1;
    }

    const a = animRef.current;
    if (!a.initialized) {
      a.initialized = true;
      a.popStart = t + spec.mountDelay;
      a.wasPopped = false;
    }

    if (shouldPop && !a.wasPopped) {
      a.popStart = t + (a.popStart > t + 0.1 ? spec.mountDelay : 0.12);
    }
    a.wasPopped = shouldPop;

    if (shouldPop) {
      const raw = clamp01((t - a.popStart) / POP_DURATION);
      a.progress = elasticOut(raw);
    } else {
      // Fold quietly back onto the water surface when leaving the voyage
      a.progress = Math.max(0, a.progress - dt * 2.4);
    }

    const influence = Math.max(0, Math.min(1.12, a.progress));
    setPopInfluence(prepared.morphs, influence);

    const settle = clamp01(a.progress);
    const group = groupRef.current;
    if (group) {
      group.position.y = spec.position[1] + settle * (0.035 + Math.sin(t * 1.1 + spec.phase) * 0.02);
      group.rotation.y = spec.yaw + settle * Math.sin(t * 0.4 + spec.phase) * 0.028;
      group.rotation.z = settle * Math.sin(t * 0.72 + spec.phase * 1.3) * 0.008;
    }
    if (lightRef.current) {
      const flicker = 0.86 + 0.14 * Math.sin(t * 7.3 + spec.phase * 2.1);
      lightRef.current.intensity = settle * spec.lightIntensity * flicker;
    }
    if (glowMatRef.current) {
      glowMatRef.current.opacity = settle * (0.46 + 0.06 * Math.sin(t * 5.2 + spec.phase));
    }
  });

  return (
    <group ref={groupRef} position={spec.position} rotation={[0, spec.yaw, 0]} scale={spec.scale}>
      <primitive object={prepared.object} />
      <pointLight
        ref={lightRef}
        position={spec.glowLocal}
        color="#F5B041"
        intensity={0}
        distance={7.5}
        decay={2}
      />
      <sprite position={spec.glowLocal} scale={[spec.glowScale, spec.glowScale, 1]}>
        <spriteMaterial
          ref={glowMatRef}
          map={glowTex}
          color={GLOW_HDR}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Origami Paper Boat(s) — X = 0 in 1P, X = -1.8 / +1.8 in Co-op              */
/* -------------------------------------------------------------------------- */

function OrigamiBoat({ x, phase, delay }: { x: number; phase: number; delay: number }) {
  const prepared = usePreparedModel(BOAT_URL);
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const glowMatRef = useRef<THREE.SpriteMaterial>(null);
  const poolMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const poolRef = useRef<THREE.Mesh>(null);
  const glowTex = useMemo(() => getLanternGlowTexture(), []);
  const startRef = useRef(-1);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (startRef.current < 0) startRef.current = t + delay;

    const raw = clamp01((t - startRef.current) / 1.7);
    const progress = elasticOut(raw);
    const influence = Math.max(0, Math.min(1.12, progress));
    setPopInfluence(prepared.morphs, influence);

    const settle = clamp01(progress);
    const group = groupRef.current;
    if (group) {
      group.position.x = x + Math.sin(t * 0.5 + phase) * 0.07;
      group.position.y = 0.07 + settle * (0.028 + Math.sin(t * 1.5 + phase) * 0.032);
      group.position.z = Math.sin(t * 0.38 + phase) * 0.16;
      group.rotation.x = Math.sin(t * 0.95 + phase) * 0.026;
      group.rotation.y = Math.sin(t * 0.42 + phase) * 0.055;
      group.rotation.z = Math.sin(t * 1.25 + phase) * 0.04;
    }
    const flicker = 0.88 + 0.12 * Math.sin(t * 6.4 + phase * 1.7);
    if (lightRef.current) {
      lightRef.current.intensity = settle * 7.0 * flicker;
    }
    if (glowMatRef.current) {
      glowMatRef.current.opacity = settle * (0.42 + 0.08 * flicker);
    }
    if (poolMatRef.current) {
      const breathe = 0.84 + 0.16 * Math.sin(t * 1.1 + phase);
      poolMatRef.current.opacity = settle * 0.4 * breathe;
    }
    if (poolRef.current) {
      poolRef.current.scale.setScalar(1 + 0.06 * Math.sin(t * 1.1 + phase));
    }
  });

  return (
    <group ref={groupRef} position={[x, 0.07, 0]}>
      <primitive object={prepared.object} />
      <pointLight
        ref={lightRef}
        position={[0, 0.92, -0.42]}
        color="#F5B041"
        intensity={0}
        distance={6.5}
        decay={2}
      />
      <sprite position={[0, 0.86, -0.46]} scale={[0.92, 0.92, 1]}>
        <spriteMaterial
          ref={glowMatRef}
          map={glowTex}
          color={GLOW_HDR}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>
      <mesh ref={poolRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.045, 0]}>
        <planeGeometry args={[3.0, 2.3]} />
        <meshBasicMaterial
          ref={poolMatRef}
          map={glowTex}
          color={GLOW_POOL_HDR}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function Boats() {
  const mode = useGameStore((s) => s.mode);
  if (mode === 'COOP') {
    return (
      <>
        <OrigamiBoat key="coop-left" x={-1.8} phase={0} delay={0.15} />
        <OrigamiBoat key="coop-right" x={1.8} phase={1.7} delay={0.35} />
      </>
    );
  }
  return <OrigamiBoat key="solo" x={0} phase={0} delay={0.25} />;
}

/* -------------------------------------------------------------------------- */
/*  Origami riverbank silhouettes & drifting lantern motes                    */
/* -------------------------------------------------------------------------- */

const PEAKS = [
  { x: -17, z: -46, r: 9, h: 4.1, seg: 4, rot: 0.4 },
  { x: -8.5, z: -52, r: 5.5, h: 2.7, seg: 5, rot: 1.1 },
  { x: 10.5, z: -48, r: 7.6, h: 3.5, seg: 4, rot: 0.6 },
  { x: 18.5, z: -44, r: 6.4, h: 2.9, seg: 5, rot: 0.2 },
  { x: 1.5, z: -56, r: 4.2, h: 1.9, seg: 4, rot: 0.9 },
  { x: -26, z: -52, r: 7, h: 3.1, seg: 4, rot: 0.8 },
];

function OrigamiPeaks() {
  return (
    <group>
      {PEAKS.map((p, i) => (
        <mesh key={i} position={[p.x, p.h / 2 - 0.05, p.z]} rotation={[0, p.rot, 0]}>
          <coneGeometry args={[p.r, p.h, p.seg, 1]} />
          <meshBasicMaterial color="#0A1126" />
        </mesh>
      ))}
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Camera rig — single wide camera, fov 40, elevated trailing perspective    */
/* -------------------------------------------------------------------------- */

function CameraRig() {
  const { camera } = useThree();
  const progressRef = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();
    let target = 0;
    if (store.screen === 'POSTCARD') target = 1;
    else if (store.screen === 'PLAYING') target = clamp01(audioEngine.getSongTimeSec() / SONG_SECONDS);

    progressRef.current += (target - progressRef.current) * (1 - Math.exp(-dt * 0.7));
    const p = progressRef.current;
    const t = state.clock.elapsedTime;

    camera.position.set(
      Math.sin(t * 0.13) * 0.16,
      3.35 + p * 0.55 + Math.sin(t * 0.21) * 0.04,
      7.7 + p * 0.9 + Math.sin(t * 0.17) * 0.12
    );
    camera.lookAt(0, 0.62 + p * 0.25, -6.5);
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/*  Atmosphere — sky, fog, water & lighting synchronized to the life journey  */
/* -------------------------------------------------------------------------- */

interface AtmosphereUniforms {
  sky: {
    uTop: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGlowColor: { value: THREE.Color };
    uGlowStrength: { value: number };
    uStars: { value: number };
    uTime: { value: number };
  };
  water: {
    uTime: { value: number };
    uDawn: { value: number };
    uDeep: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGlow: { value: THREE.Color };
  };
}

interface AtmospherePalette {
  horizon: THREE.Color;
  top: THREE.Color;
  glow: THREE.Color;
  deep: THREE.Color;
}

/** Fog & background track the horizon journey palette each frame. */
function syncAtmosphereScene(scene: THREE.Scene, pal: AtmospherePalette): void {
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.color.copy(pal.horizon);
    scene.fog.near = 18;
    scene.fog.far = 64;
  }
  if (scene.background instanceof THREE.Color) {
    scene.background.copy(pal.horizon);
  }
}

/** Per-frame uniform write kept outside React so the 60fps loop stays pure. */
function syncAtmosphereUniforms(
  uniforms: AtmosphereUniforms,
  pal: AtmospherePalette,
  p: number,
  t: number
): void {
  uniforms.sky.uTop.value.copy(pal.top);
  uniforms.sky.uHorizon.value.copy(pal.horizon);
  uniforms.sky.uGlowColor.value.copy(pal.glow);
  uniforms.sky.uGlowStrength.value = 0.2 + p * 0.8;
  uniforms.sky.uStars.value = 1 - clamp01((p - 0.24) / 0.55);
  uniforms.sky.uTime.value = t;

  uniforms.water.uTime.value = t;
  uniforms.water.uDawn.value = p;
  uniforms.water.uDeep.value.copy(pal.deep);
  uniforms.water.uHorizon.value.copy(pal.horizon);
  uniforms.water.uGlow.value.copy(pal.glow);
}

function Atmosphere() {
  const { scene } = useThree();

  const uniforms = useMemo<AtmosphereUniforms>(
    () => ({
      sky: {
        uTop: { value: new THREE.Color('#050816') },
        uHorizon: { value: new THREE.Color('#091024') },
        uGlowColor: { value: new THREE.Color('#7CA5D8') },
        uGlowStrength: { value: 0.22 },
        uStars: { value: 1.0 },
        uTime: { value: 0.0 },
      },
      water: {
        uTime: { value: 0.0 },
        uDawn: { value: 0.0 },
        uDeep: { value: new THREE.Color('#0D182E') },
        uHorizon: { value: new THREE.Color('#091024') },
        uGlow: { value: new THREE.Color('#7CA5D8') },
      },
    }),
    []
  );

  const moonLightRef = useRef<THREE.DirectionalLight>(null);
  const dawnLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const palette = useRef({
    progress: 0.03,
    horizon: new THREE.Color('#091024'),
    top: new THREE.Color('#050816'),
    glow: new THREE.Color('#7CA5D8'),
    deep: new THREE.Color('#0D182E'),
  });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const store = useGameStore.getState();

    let target = 0.03;
    if (store.screen === 'POSTCARD') target = 1;
    else if (store.screen === 'PLAYING') target = clamp01(audioEngine.getSongTimeSec() / SONG_SECONDS);

    const pal = palette.current;
    pal.progress += (target - pal.progress) * (1 - Math.exp(-dt * 0.85));
    const p = clamp01(pal.progress);

    // Sky horizon journey: #091024 -> dusk blue -> #7A4942 -> #D99B43
    sampleSkyHorizon(pal.horizon, p);
    // Zenith derives from the horizon hue, keeping deep indigo at night
    pal.top.copy(pal.horizon).multiplyScalar(0.34).lerp(SKY_INDIGO, (1 - p) * 0.35);

    // Water deep palette follows the same three stops
    if (p < 0.5) {
      pal.deep.copy(WATER_DEEP_STOPS[0]).lerp(WATER_DEEP_STOPS[1], p * 2);
    } else {
      pal.deep.copy(WATER_DEEP_STOPS[1]).lerp(WATER_DEEP_STOPS[2], (p - 0.5) * 2);
    }

    // Lantern / sky glow color: moonlight blue -> warm amber -> gold dawn
    if (p < 0.5) {
      pal.glow.copy(GLOW_NIGHT).lerp(GLOW_AMBER, p * 2);
    } else {
      pal.glow.copy(GLOW_AMBER).lerp(GLOW_GOLD, (p - 0.5) * 2);
    }

    syncAtmosphereUniforms(uniforms, pal, p, t);

    syncAtmosphereScene(scene, pal);

    // Dim cool moonlight at night, swell warm dawn key light
    if (moonLightRef.current) {
      moonLightRef.current.intensity = 1.4 - p * 0.9;
    }
    if (dawnLightRef.current) {
      dawnLightRef.current.intensity = 0.4 + p * 1.0;
      dawnLightRef.current.color.copy(GLOW_AMBER).lerp(GLOW_GOLD, p);
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = 0.68 + p * 0.18;
    }
  });

  return (
    <>
      <color attach="background" args={['#091024']} />
      <fog attach="fog" args={['#091024', 18, 64]} />

      <hemisphereLight ref={hemiLightRef} args={['#9FB4E6', '#3A2622', 0.68]} />
      <directionalLight ref={moonLightRef} position={[-6.5, 9.5, 5.5]} intensity={1.4} color="#B8C9F2" />
      <directionalLight position={[2.8, 3.6, 9.0]} intensity={0.42} color="#F3E3C8" />
      <directionalLight ref={dawnLightRef} position={[6.5, 6.0, 6.5]} intensity={0.4} color="#F5B041" />

      <mesh renderOrder={-10} frustumCulled={false} scale={[100, 100, 100]}>
        <sphereGeometry args={[1, 40, 24]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          depthTest={false}
          fog={false}
          uniforms={uniforms.sky}
          vertexShader={SKY_VERT}
          fragmentShader={SKY_FRAG}
        />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -70]} frustumCulled={false}>
        <planeGeometry args={[200, 200]} />
        <shaderMaterial
          uniforms={uniforms.water}
          vertexShader={WATER_VERT}
          fragmentShader={WATER_FRAG}
        />
      </mesh>

      <OrigamiPeaks />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Post-processing — soft bloom clamped below warm ivory #FFF8E7             */
/* -------------------------------------------------------------------------- */

function StagePostFX() {
  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      <Bloom
        mipmapBlur
        luminanceThreshold={0.86}
        luminanceSmoothing={0.3}
        intensity={0.42}
        radius={0.54}
      />
      <DawnClamp />
    </EffectComposer>
  );
}

/* -------------------------------------------------------------------------- */
/*  Stage root                                                                */
/* -------------------------------------------------------------------------- */

function StageScene() {
  return (
    <>
      <Atmosphere />
      <CameraRig />
      <Boats />
      {PROP_SPECS.map((spec) => (
        <MemoryProp key={spec.id} spec={spec} />
      ))}
      <StagePostFX />
    </>
  );
}

export function OrigamiStage3D() {
  return (
    <Canvas
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      camera={{ fov: CAMERA_FOV, near: 0.1, far: 180, position: [0, 3.35, 7.7] }}
      style={{ position: 'fixed', inset: 0, zIndex: 0, background: '#091024', pointerEvents: 'none' }}
    >
      <Suspense fallback={null}>
        <StageScene />
      </Suspense>
    </Canvas>
  );
}
