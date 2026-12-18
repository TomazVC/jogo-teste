// Teclado + mouse -> intenções de jogo ({mx, mz, ax, az, b}).
import * as THREE from 'three';
import { BTN } from '../../shared/sim.js';

export class Input {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.camera = camera;
    this.keys = new Set();
    this.held = 0;
    this.pressed = 0;
    this.mouse = new THREE.Vector2(0, 0);
    this.aim = new THREE.Vector3(0, 0, 0);
    this.enabled = false;
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);

    const keyBtn = (code) => {
      if (code === 'KeyQ' || code === 'KeyE') return BTN.special;
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') return BTN.dash;
      if (code === 'KeyJ') return BTN.basic;
      if (code === 'KeyK') return BTN.heavy;
      return 0;
    };
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (!this.keys.has(e.code)) {
        const b = keyBtn(e.code);
        if (b) { this.held |= b; this.pressed |= b; }
      }
      this.keys.add(e.code);
      if (this.enabled && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const b = keyBtn(e.code);
      if (b) this.held &= ~b;
    });
    canvas.addEventListener('pointermove', (e) => this.setMouse(e));
    canvas.addEventListener('pointerdown', (e) => {
      this.setMouse(e);
      const b = e.button === 0 ? BTN.basic : e.button === 2 ? BTN.heavy : 0;
      if (b) { this.held |= b; this.pressed |= b; }
    });
    window.addEventListener('pointerup', (e) => {
      const b = e.button === 0 ? BTN.basic : e.button === 2 ? BTN.heavy : 0;
      if (b) this.held &= ~b;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const reset = () => { this.keys.clear(); this.held = 0; };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  }

  setMouse(e) {
    const r = this.canvas.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  updateAim() {
    this.ray.setFromCamera(this.mouse, this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (hit) this.aim.set(hit.x, 0, hit.z);
    return this.aim;
  }

  /** Lê o input atual e limpa os cliques registrados desde a última leitura. */
  consume() {
    const k = this.keys;
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let mz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const b = this.enabled ? this.held | this.pressed : 0;
    this.pressed = 0;
    if (!this.enabled) return { mx: 0, mz: 0, ax: this.aim.x, az: this.aim.z, b: 0 };
    return { mx, mz, ax: this.aim.x, az: this.aim.z, b };
  }
}
