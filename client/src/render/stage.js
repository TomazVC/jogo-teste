// Renderer, câmera, céu, luzes e pós-processamento (bloom seletivo em HDR).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const PALETTE = {
  skyTop: new THREE.Color('#16243a'),
  skyHorizon: new THREE.Color('#3f5d6e'),
  skyBottom: new THREE.Color('#22303f'),
  fog: new THREE.Color('#33495a'),
};

export function createStage(parent) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(PALETTE.fog, 38, 120);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 18, 17);
  camera.lookAt(0, 0, 0);

  const sky=makeSky();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight('#a9c2d4', '#3b3242', 1.0);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#ffe1c0', 2.2);
  key.position.set(-14, 24, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sc = key.shadow.camera;
  sc.left = -19; sc.right = 19; sc.top = 19; sc.bottom = -19; sc.near = 1; sc.far = 70;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  scene.add(key);

  const rim = new THREE.DirectionalLight('#8fb2ff', 1.0);
  rim.position.set(12, 9, -16);
  scene.add(rim);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.28, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let quality=2;
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    renderer, scene, camera, composer, bloom,
    baseFov: 42,
    theme(id){
      if(this.current===id)return;
      this.current=id;
      sky.material.uniforms.top.value.set(['#16243a','#3c192d','#205490','#3772b4'][id]);
      sky.material.uniforms.horizon.value.set(['#3f5d6e','#ff884e','#c0eafa','#ffdfb0'][id]);
      key.color.set(['#ffe1c0','#ffbca0','#d4f4ff','#fff1d1'][id]);
      hemi.color.set(['#a9c2d4','#fab0a2','#a6d8fe','#dae4ff'][id]);
    },
    quality(n){
      quality=n;
      renderer.setPixelRatio(Math.min(devicePixelRatio,[.75,1,2][n]));
      renderer.shadowMap.enabled=n>0;
      bloom.enabled=n===2;
      resize();
    },
    render() { if(quality===2)composer.render();else renderer.render(scene,camera); },
  };
}

function makeSky() {
  const geo = new THREE.SphereGeometry(300, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: PALETTE.skyTop },
      horizon: { value: PALETTE.skyHorizon },
      bottom: { value: PALETTE.skyBottom },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 c = h > 0.0 ? mix(horizon, top, pow(max(0.0001, h), 0.6)) : mix(horizon, bottom, pow(max(0.0001, -h), 0.5));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}
