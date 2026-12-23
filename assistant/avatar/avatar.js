// Novi's live 3D avatar. Bundled to js/novi-avatar.js with `npm run avatar`.
// The model is a single unrigged mesh, so head, hat, breathing and eyes are all driven
// from the vertex/fragment shader using the resting position of each point.
import {
  AmbientLight, BufferAttribute, DirectionalLight, Euler, HemisphereLight, Matrix3, Matrix4,
  PerspectiveCamera, Scene, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const VERT_HEAD = /* glsl */ `
uniform mat3 uHead; uniform vec3 uHeadOff; uniform mat3 uHat; uniform vec3 uHatOff; uniform float uBreath;
varying vec3 vRest;
const vec3 NECK = vec3(0.0, -0.22, -0.02);
const vec3 HATC = vec3(-0.05, 0.50, 0.0);
float headW(vec3 p) { return smoothstep(-0.32, -0.12, p.y); }
float hatW(vec3 p) { return smoothstep(-0.015, 0.035, p.y - (0.47 - 0.37 * p.x + 0.265 * p.z)); }
`;
const VERT_NORMAL = /* glsl */ `
#include <beginnormal_vertex>
objectNormal = mix(objectNormal, uHat * objectNormal, hatW(position));
objectNormal = normalize(mix(objectNormal, uHead * objectNormal, headW(position)));
`;
const VERT_POS = /* glsl */ `
#include <begin_vertex>
vRest = position;
{
  float hat = hatW(position), head = headW(position), body = 1.0 - head;
  transformed = mix(transformed, uHat * (transformed - HATC) + HATC + uHatOff, hat);
  transformed = mix(transformed, uHead * (transformed - NECK) + NECK + uHeadOff, head);
  transformed.y += uBreath * body * 0.014 * smoothstep(-0.95, -0.35, position.y);
  transformed.xz *= 1.0 + uBreath * body * 0.010;
}
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vRest;
uniform vec4 uEyeL; uniform vec4 uEyeR; // open, lid, smile, tilt
uniform vec2 uGaze; uniform float uTalk; uniform float uTime; uniform float uGlow; uniform float uEyeScale;
const vec2 SCREEN = vec2(-0.052, 0.240);
vec2 faceUv() { // screen-aligned coordinates, undoing the TV's natural lean
  vec2 d = vRest.xy - SCREEN; const float c = 0.9925, s = -0.1219;
  return vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
}
float roundBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// Signed distance, negative inside. The painted eye is a circle cut flat by the lid.
float eye(vec2 p, vec4 e, float side) {
  float r = 0.100 * uEyeScale;
  p.y -= 0.018 - 0.045 * e.y;
  p.y /= max(e.x, 0.07);
  float ball = (length(p * vec2(1.0, 0.87)) - r);
  float lid = p.y - r * (e.y * 1.2) - side * e.w * p.x;
  float d = max(ball, lid);
  float under = length((p - vec2(0.0, -r * 0.62)) * vec2(0.98, 1.0)) - r * 1.0; // cheek pushing up
  return max(d, mix(-1.0, -under, step(0.01, e.z)) - (1.0 - e.z) * r * 1.2);
}
float eyes(vec2 p) { return min(eye(p - vec2(-0.133, 0.0), uEyeL, 1.0), eye(p - vec2(0.133, 0.0), uEyeR, -1.0)); }
float voice(vec2 p) {
  float env = smoothstep(0.13, 0.02, abs(p.x));
  float w = sin(p.x * 48.0 + uTime * 11.0) * 0.7 + sin(p.x * 79.0 - uTime * 17.0) * 0.3;
  float smile = p.x * p.x * 1.6 - 0.010;
  return abs(p.y - smile - w * env * 0.016 * uTalk) - 0.0075;
}
`;
const FRAG_COLOR = /* glsl */ `
#include <map_fragment>
vec2 fp = faceUv();
float onScreen = smoothstep(0.006, -0.012, roundBox(fp, vec2(0.272, 0.222), 0.07)) * smoothstep(0.15, 0.25, vRest.z);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.017, 0.020), onScreen);
`;
const FRAG_EMIT = /* glsl */ `
#include <emissivemap_fragment>
{
  vec2 p = fp - uGaze;
  float aa = max(fwidth(fp.y), 0.003);
  vec3 d = vec3(eyes(p + vec2(0.0, 0.004)), eyes(p), eyes(p - vec2(0.0, 0.004)));
  vec3 core = smoothstep(vec3(aa), vec3(-aa), d);
  float halo = exp(-max(d.g, 0.0) * 34.0);
  vec2 m = fp - uGaze * 0.35 - vec2(0.0, -0.150);
  float vd = voice(m);
  float mouth = smoothstep(aa, -aa, vd) * step(abs(m.x), 0.125) * uTalk;
  float scan = 0.94 + 0.06 * sin(fp.y * 420.0 + uTime * 3.0);
  vec3 glow = core * vec3(1.0, 1.0, 0.98) + halo * (1.0 - core) * vec3(0.10, 0.27, 0.42) + mouth * vec3(0.80, 0.95, 1.0);
  glow += vec3(0.010, 0.022, 0.028) * (1.0 + 0.4 * sin(fp.y * 26.0 - uTime * 1.6));
  totalEmissiveRadiance += glow * scan * uGlow * onScreen;
}
`;

// open, lid, smile, tilt for each eye
const FACES = {
  cool:     { l: [1, 0, 0, 0], r: [1, 0, 0, 0] },
  neutral:  { l: [1, 0.35, 0, 0], r: [1, 0.35, 0, 0] },
  bright:   { l: [1, 0.95, 0, 0], r: [1, 0.95, 0, 0] },
  happy:    { l: [1, 0.95, 1, 0], r: [1, 0.95, 1, 0] },
  curious:  { l: [1, 0.05, 0, 0.12], r: [1, 0.95, 0, 0] },
  focus:    { l: [0.95, 0.4, 0, 0.1], r: [0.95, 0.4, 0, 0.1] },
  sleepy:   { l: [0.5, -0.1, 0, 0], r: [0.5, -0.1, 0, 0] },
};
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

class Spring {
  constructor(value = 0, stiffness = 60, damping = 13) { Object.assign(this, { value, target: value, velocity: 0, stiffness, damping }); }
  step(dt) {
    this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
}

export async function createAvatar(canvas, { modelUrl }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  const camera = new PerspectiveCamera(22, 1, 0.1, 20);
  camera.position.set(0, 0.30, 4.35);
  camera.lookAt(0, 0.235, 0);

  scene.add(new HemisphereLight(0xfff3d6, 0x6b2a18, 1.7), new AmbientLight(0xffffff, 0.55));
  const key = new DirectionalLight(0xfff1da, 2.3); key.position.set(-1.6, 2.4, 3.2);
  const rim = new DirectionalLight(0xffb08a, 1.8); rim.position.set(2.6, 1.6, -2.0);
  scene.add(key, rim);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let gltf;
  try { gltf = await loader.loadAsync(modelUrl); } catch (err) { renderer.dispose(); throw err; }
  gltf.scene.updateMatrixWorld(true);
  let mesh;
  gltf.scene.traverse((o) => { if (o.isMesh) mesh = o; });

  // Undo the file's quantisation so the shader can work in the character's own units.
  const g = mesh.geometry;
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name); const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
    g.setAttribute(name, new BufferAttribute(out, 3));
  }
  g.applyMatrix4(mesh.matrixWorld);
  mesh.removeFromParent();
  mesh.matrixAutoUpdate = false; mesh.matrix.identity();
  mesh.frustumCulled = false;
  scene.add(mesh);

  const u = {
    uHead: { value: new Matrix3() }, uHeadOff: { value: new Vector3() },
    uHat: { value: new Matrix3() }, uHatOff: { value: new Vector3() }, uBreath: { value: 0 },
    uEyeL: { value: new Vector4(1, 0, 0, 0) }, uEyeR: { value: new Vector4(1, 0, 0, 0) },
    uGaze: { value: new Vector2() }, uTalk: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 1.15 }, uEyeScale: { value: 1.08 },
  };
  mesh.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = VERT_HEAD + shader.vertexShader
      .replace('#include <beginnormal_vertex>', VERT_NORMAL).replace('#include <begin_vertex>', VERT_POS);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
      .replace('#include <map_fragment>', FRAG_COLOR).replace('#include <emissivemap_fragment>', FRAG_EMIT);
  };

  const s = {
    yaw: new Spring(0, 42, 11), pitch: new Spring(0, 42, 11), roll: new Spring(0, 36, 10), lift: new Spring(0, 70, 12),
    hatTilt: new Spring(0, 60, 9), hatLift: new Spring(0, 60, 10), gx: new Spring(0, 160, 24), gy: new Spring(0, 160, 24),
    talk: new Spring(0, 90, 18), scale: new Spring(1.08, 80, 14),
  };
  const face = { l: FACES.cool.l.map((v) => new Spring(v, 220, 28)), r: FACES.cool.r.map((v) => new Spring(v, 220, 28)) };
  let state = 'idle', baseFace = 'cool', time = 0, blinkAt = 1.5, blinkT = -1, doubleBlink = false, actAt = 3, clearAt = 0;
  let pose = { yaw: 0, pitch: 0, roll: 0, gx: 0, gy: 0 };
  let pointer = null, pointerUntil = 0;
  let running = false, raf = 0, last = 0;

  const setFace = (name) => ['l', 'r'].forEach((k) => face[k].forEach((sp, i) => { sp.target = FACES[name][k][i]; }));
  const euler = new Euler(), m4 = new Matrix4();

  // Small unprompted moments that keep the idle from looping.
  const idleActs = [
    () => { pose.gx = rand(-0.05, 0.05); pose.gy = rand(-0.015, 0.02); pose.yaw = pose.gx * 4; clearAt = time + rand(1, 2.4); },
    () => { pose.roll = pick([-1, 1]) * rand(0.07, 0.12); setFace('curious'); clearAt = time + 2.2; },
    () => { setFace('happy'); s.lift.velocity += 0.35; clearAt = time + 1.6; },
    () => { s.hatTilt.velocity += 1.5; s.hatLift.velocity += 0.4; pose.pitch = 0.08; clearAt = time + 0.9; },
    () => { setFace('bright'); pose.yaw = pick([-1, 1]) * 0.22; pose.gx = pose.yaw * 0.2; clearAt = time + 1.7; },
    () => { setFace('sleepy'); pose.pitch = 0.09; clearAt = time + 1.8; },
  ];

  function resetPose() { pose = { yaw: 0, pitch: 0, roll: 0, gx: 0, gy: 0 }; setFace(baseFace); }

  function update(dt) {
    time += dt;
    if (clearAt && time > clearAt) { clearAt = 0; resetPose(); }
    if (state === 'idle' && time > actAt) { if (!clearAt) pick(idleActs)(); actAt = time + rand(4, 9); }
    if (state === 'thinking') {
      pose.gx = Math.sin(time * 1.7) * 0.045; pose.gy = 0.035; pose.pitch = -0.07; pose.roll = Math.sin(time * 0.9) * 0.06; pose.yaw = Math.sin(time * 0.85) * 0.12;
    } else if (state === 'talking') {
      pose.pitch = Math.sin(time * 5.1) * 0.022 + Math.sin(time * 2.3) * 0.03; pose.yaw = Math.sin(time * 1.3) * 0.09; pose.roll = Math.sin(time * 1.9) * 0.035;
    }

    let look = { x: 0, y: 0 };
    if (pointer && time < pointerUntil && !clearAt && state !== 'thinking') look = pointer;
    // Layered sines never line up, so the resting sway reads as balance rather than a loop.
    const sway = Math.sin(time * 0.61) * 0.5 + Math.sin(time * 1.07 + 1.3) * 0.3 + Math.sin(time * 0.23 + 4) * 0.4;
    const nod = Math.sin(time * 0.47 + 2) * 0.5 + Math.sin(time * 0.91) * 0.3;
    s.yaw.target = pose.yaw + look.x * 0.34 + sway * 0.045;
    s.pitch.target = pose.pitch - look.y * 0.16 + nod * 0.022;
    s.roll.target = pose.roll - look.x * 0.03 + Math.sin(time * 0.39) * 0.02;
    s.gx.target = pose.gx + look.x * 0.045; s.gy.target = pose.gy + look.y * 0.028;
    s.talk.target = state === 'talking' ? 0.75 + 0.25 * Math.sin(time * 7) : 0;
    for (const k in s) s[k].step(dt);
    ['l', 'r'].forEach((k) => face[k].forEach((sp) => sp.step(dt)));

    if (blinkT < 0 && time > blinkAt) { blinkT = 0; }
    let blink = 1;
    if (blinkT >= 0) {
      blinkT += dt;
      blink = blinkT < 0.07 ? 1 - blinkT / 0.07 : blinkT < 0.10 ? 0 : Math.min(1, (blinkT - 0.10) / 0.12);
      if (blinkT > 0.22) {
        blinkT = -1; doubleBlink = !doubleBlink && Math.random() < 0.18;
        blinkAt = time + (doubleBlink ? 0.1 : rand(2.2, 5.6));
      }
    }

    u.uTime.value = time;
    u.uHead.value.setFromMatrix4(m4.makeRotationFromEuler(euler.set(s.pitch.value, s.yaw.value, s.roll.value)));
    u.uHeadOff.value.set(0, s.lift.value * 0.06 + Math.sin(time * 1.55) * 0.004, 0);
    // The hat trails the head slightly, which gives it weight.
    u.uHat.value.setFromMatrix4(m4.makeRotationFromEuler(euler.set(clamp(-s.pitch.velocity * 0.03 + s.hatTilt.value * 0.4, -0.08, 0.08), 0, clamp(-s.roll.velocity * 0.03 - s.hatTilt.value * 0.3, -0.07, 0.07))));
    u.uHatOff.value.set(0, clamp(s.hatLift.value * 0.35, 0, 0.05), 0);
    u.uBreath.value = Math.sin(time * 1.55);
    u.uGaze.value.set(clamp(s.gx.value, -0.07, 0.07), clamp(s.gy.value, -0.05, 0.05));
    u.uTalk.value = clamp(s.talk.value, 0, 1);
    u.uEyeScale.value = s.scale.value;
    const L = face.l, R = face.r;
    u.uEyeL.value.set(L[0].value * blink, L[1].value, clamp(L[2].value, 0, 1), L[3].value);
    u.uEyeR.value.set(R[0].value * blink, R[1].value, clamp(R[2].value, 0, 1), R[3].value);
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const elapsed = now - last;
    if (elapsed < 30) return; // ~30fps is smooth at this size and halves the GPU work
    last = now;
    let dt = Math.min(elapsed / 1000, 0.1);
    while (dt > 0) { update(Math.min(dt, 1 / 60)); dt -= 1 / 60; }
    renderer.render(scene, camera);
  }

  const api = {
    resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    setState(next) {
      if (state === next) return;
      state = next; clearAt = 0;
      baseFace = { idle: 'cool', attentive: 'neutral', listening: 'bright', thinking: 'focus', talking: 'neutral' }[next] || 'cool';
      resetPose(); actAt = time + rand(2.5, 5);
    },
    react(name) {
      if (name === 'greet') { setFace('happy'); s.hatTilt.velocity += 2.2; s.hatLift.velocity += 0.9; s.lift.velocity += 0.5; pose.pitch = 0.1; clearAt = time + 1.4; }
      if (name === 'celebrate') { setFace('happy'); s.lift.velocity += 1.1; s.hatLift.velocity += 1.6; pose.roll = 0.1; clearAt = time + 2.6; }
      if (name === 'hover') { setFace('bright'); s.lift.velocity += 0.4; clearAt = time + 1.1; }
      if (name === 'sorry') { setFace('sleepy'); pose.pitch = 0.12; clearAt = time + 2; }
    },
    lookAt(x, y) { pointer = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }; pointerUntil = time + 2.5; },
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); },
    dispose() { api.stop(); g.dispose(); mesh.material.dispose(); renderer.dispose(); },
    debug: { u, setFace, face, update, render: () => renderer.render(scene, camera), info: renderer.info },
  };
  setFace(baseFace);
  api.resize();
  return api;
}
