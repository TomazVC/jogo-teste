// Arena: ilha flutuante low poly com pilares, lanternas de cristal e cenário ao fundo.
import * as THREE from 'three';
import { ARENA_R, PILLARS } from '../../../shared/sim.js';
import { NATIONS, NATION_IDS } from '../../../shared/nations.js';
import { flat, glow, jitter, mesh, seeded } from './kit.js';

const C = {
  floor: '#8a949c',
  floorDark: '#737f89',
  inlay: '#5f6b76',
  rock: '#544a5c',
  rockLight: '#6a6070',
  stone: '#8d8c88',
  stoneDark: '#6f6f70',
  moss: '#6c8152',
  grass: '#78905a',
  grassDark: '#5c7148',
  wood: '#4c3a36',
  trunk: '#5a4337',
  canopy: '#5f7a4f',
  canopy2: '#6f8a58',
  mountain: '#2c3d4f',
  cloud: '#b8c8d3',
};

export function buildArena(scene) {
  const root = new THREE.Group();
  root.name = 'arena';
  scene.add(root);
  const rnd = seeded(7);
  const animated = [];

  // Piso
  const top = new THREE.CylinderGeometry(ARENA_R + 0.4, ARENA_R + 0.1, 0.9, 48, 1);
  top.translate(0, -0.45, 0);
  jitter(top, 0.18, 3, { keepTop: 0 });
  const floor=mesh(top, flat(C.floor), root, 0, 0, 0, { cast: false, receive: true });

  // Anéis e ladrilhos (pouco acima do piso, sem z-fighting)
  const inlayMat = flat(C.inlay);
  const ringGeo = (r0, r1, seg = 64) => new THREE.RingGeometry(r0, r1, seg).rotateX(-Math.PI / 2);
  mesh(ringGeo(ARENA_R - 1.1, ARENA_R - 0.75), inlayMat, root, 0, 0.012, 0, { cast: false, receive: true });
  mesh(ringGeo(9.2, 9.5), inlayMat, root, 0, 0.012, 0, { cast: false, receive: true });
  mesh(ringGeo(3.0, 3.25, 6), inlayMat, root, 0, 0.012, 0, { cast: false, receive: true });
  const tileMat = flat(C.floorDark);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.08, 0.02, 6.0);
    const m = mesh(g, tileMat, root, Math.cos(a) * 6.25, 0.01, Math.sin(a) * 6.25, { cast: false, receive: true });
    m.rotation.y = -a + Math.PI / 2;
  }
  // Emblema central: quatro losangos das nações
  NATION_IDS.forEach((id, i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const g = new THREE.CircleGeometry(0.4, 4).rotateX(-Math.PI / 2);
    const col = new THREE.Color(NATIONS[id].color).multiplyScalar(0.5);
    const m = mesh(g, flat(`#${col.getHexString()}`), root, Math.cos(a) * 1.5, 0.016, Math.sin(a) * 1.5, { cast: false, receive: true });
    m.rotation.y = -a;
  });

  // Parte de baixo da ilha (rocha pendurada)
  const under = new THREE.ConeGeometry(ARENA_R + 0.2, 12, 18, 4);
  under.rotateX(Math.PI);
  jitter(under, 0.9, 11);
  mesh(under, flat(C.rock), root, 0, -0.9 - 6, 0, { cast: false });
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 4 + rnd() * 7;
    const g = new THREE.ConeGeometry(1 + rnd() * 1.2, 4 + rnd() * 5, 6);
    g.rotateX(Math.PI);
    jitter(g, 0.25, i + 20);
    mesh(g, flat(i % 2 ? C.rock : C.rockLight), root, Math.cos(a) * r, -6 - rnd() * 6, Math.sin(a) * r, { cast: false });
  }

  // Borda: pedras irregulares e tufos de grama
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rnd() * 0.1;
    const r = ARENA_R + 0.35 + rnd() * 0.5;
    const s = 0.5 + rnd() * 0.7;
    const g = new THREE.DodecahedronGeometry(1, 0);
    jitter(g, 0.18, i + 40);
    const m = mesh(g, flat(rnd() < 0.5 ? C.stone : C.stoneDark), root, Math.cos(a) * r, -0.2 + rnd() * 0.2, Math.sin(a) * r, { receive: true });
    m.scale.set(s * (1 + rnd() * 0.6), s * (0.5 + rnd() * 0.4), s);
    m.rotation.set(rnd(), rnd() * 6, rnd());
  }
  const tuftGeo = new THREE.ConeGeometry(0.12, 0.55, 4);
  tuftGeo.translate(0, 0.27, 0);
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2;
    const r = ARENA_R - 0.4 + rnd() * 1.1;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    for (let k = 0; k < 3; k++) {
      const m = mesh(tuftGeo, flat(k % 2 ? C.grass : C.grassDark), root, cx + (rnd() - 0.5) * 0.4, 0, cz + (rnd() - 0.5) * 0.4, { cast: false });
      m.rotation.set((rnd() - 0.5) * 0.5, rnd() * 3, (rnd() - 0.5) * 0.5);
      m.scale.setScalar(0.7 + rnd() * 0.7);
    }
  }

  // Lanternas de cristal ao redor (decorativas, fora da área de colisão)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = ARENA_R + 1.0;
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    g.rotation.y = -a - Math.PI / 2;
    root.add(g);
    const post = new THREE.CylinderGeometry(0.07, 0.1, 2.6, 5);
    post.translate(0, 1.3, 0);
    jitter(post, 0.02, i);
    mesh(post, flat(C.wood), g);
    const arm = new THREE.TorusGeometry(0.32, 0.05, 4, 8, Math.PI * 1.2);
    const am = mesh(arm, flat(C.wood), g, 0.32, 2.6, 0);
    am.rotation.z = -0.1;
    const crystal = mesh(new THREE.OctahedronGeometry(0.16, 0), glow('#7fe8ff', 3.2), g, 0.62, 2.28, 0, { cast: false });
    crystal.scale.y = 1.6;
    const halo = mesh(new THREE.OctahedronGeometry(0.28, 0), glow('#5fc8ff', 0.5, { additive: true, opacity: 0.6 }), g, 0.62, 2.28, 0, { cast: false });
    animated.push((t) => {
      crystal.position.y = 2.28 + Math.sin(t * 1.6 + i) * 0.05;
      crystal.rotation.y = t * 0.8 + i;
      halo.position.y = crystal.position.y;
      halo.rotation.y = -t * 0.5;
      halo.scale.setScalar(1 + Math.sin(t * 2.2 + i) * 0.12);
    });
  }

  // Pilares: um por nação, com faixa de runas brilhante
  const pillarGroups = [];
  PILLARS.forEach((p, i) => {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    root.add(g);
    pillarGroups.push(g);
    const col = new THREE.CylinderGeometry(p.r * 0.86, p.r * 1.08, 2.5, 7, 3);
    col.translate(0, 1.25, 0);
    jitter(col, 0.12, i + 60);
    mesh(col, flat(C.stone), g, 0, 0, 0, { receive: true });
    const cap = new THREE.CylinderGeometry(p.r * 1.12, p.r * 0.95, 0.5, 7);
    jitter(cap, 0.1, i + 70);
    mesh(cap, flat(C.stoneDark), g, 0, 2.65, 0, { receive: true });
    const moss = new THREE.CylinderGeometry(p.r * 1.0, p.r * 1.12, 0.22, 7);
    jitter(moss, 0.08, i + 80);
    mesh(moss, flat(C.moss), g, 0, 2.96, 0);
    const nat = NATIONS[NATION_IDS[i]];
    const band = new THREE.CylinderGeometry(p.r * 0.98, p.r * 0.98, 0.14, 7, 1, true);
    const bm = mesh(band, glow(nat.color, 1.6), g, 0, 1.75, 0, { cast: false });
    const glyph = mesh(new THREE.CircleGeometry(0.32, 4), glow(nat.color, 2.2, { side: THREE.DoubleSide }), g, 0, 1.4, 0, { cast: false });
    // virado para o centro da arena
    const ang = Math.atan2(-p.x, -p.z);
    glyph.position.set(Math.sin(ang) * p.r * 0.98, 1.05, Math.cos(ang) * p.r * 0.98);
    glyph.rotation.y = ang;
    animated.push((t) => { bm.material.color.setStyle(nat.color).multiplyScalar(1.3 + Math.sin(t * 1.4 + i) * 0.35); });
    for (let k = 0; k < 5; k++) {
      const a = rnd() * Math.PI * 2;
      const rr = p.r + 0.2 + rnd() * 0.4;
      const rg = new THREE.DodecahedronGeometry(0.18 + rnd() * 0.2, 0);
      mesh(rg, flat(C.stoneDark), g, Math.cos(a) * rr, 0.08, Math.sin(a) * rr);
    }
  });

  // Ilhotas ao fundo
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
    const r = 34 + rnd() * 30;
    const s = 1.5 + rnd() * 3;
    const isle = new THREE.Group();
    isle.position.set(Math.cos(a) * r, -6 + rnd() * 14, Math.sin(a) * r);
    root.add(isle);
    const topG = new THREE.CylinderGeometry(s, s * 0.9, 0.5, 8);
    jitter(topG, 0.15, i + 100);
    mesh(topG, flat(C.grass), isle, 0, 0, 0, { cast: false });
    const bot = new THREE.ConeGeometry(s * 0.95, s * 2.4, 8, 2);
    bot.rotateX(Math.PI);
    jitter(bot, s * 0.12, i + 120);
    mesh(bot, flat(C.rock), isle, 0, -s * 1.2 - 0.25, 0, { cast: false });
    const trees = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < trees; k++) addTree(isle, (rnd() - 0.5) * s, (rnd() - 0.5) * s, 0.7 + rnd() * 0.6, rnd);
    const base = isle.position.y;
    const ph = rnd() * 6;
    animated.push((t) => { isle.position.y = base + Math.sin(t * 0.3 + ph) * 0.4; });
  }

  // Montanhas distantes envoltas em névoa
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.2;
    const r = 95 + rnd() * 25;
    const h = 18 + rnd() * 26;
    const g = new THREE.ConeGeometry(10 + rnd() * 10, h, 6);
    jitter(g, 1.5, i + 200);
    mesh(g, flat(C.mountain), root, Math.cos(a) * r, -14 + h / 2, Math.sin(a) * r, { cast: false });
  }

  // Nuvens
  const cloudMat = flat(C.cloud);
  for (let i = 0; i < 16; i++) {
    const cg = new THREE.Group();
    const a = rnd() * Math.PI * 2;
    const r = 40 + rnd() * 45;
    cg.position.set(Math.cos(a) * r, 6 + rnd() * 16, Math.sin(a) * r);
    for (let k = 0; k < 4; k++) {
      const g = new THREE.IcosahedronGeometry(2 + rnd() * 2.5, 0);
      const m = mesh(g, cloudMat, cg, k * 2.6 - 4, rnd() * 1.2, rnd() * 2, { cast: false });
      m.scale.y = 0.45;
    }
    root.add(cg);
    const sp = 0.4 + rnd() * 0.6;
    const ph = rnd() * 100;
    animated.push((t) => {
      const ang = a + (t + ph) * 0.004 * sp;
      cg.position.x = Math.cos(ang) * r;
      cg.position.z = Math.sin(ang) * r;
    });
  }

  // Partículas de poeira dourada no ar
  const motes = 140;
  const mp = new Float32Array(motes * 3);
  const seeds = [];
  for (let i = 0; i < motes; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 22;
    seeds.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: rnd() * 8, ph: rnd() * 10 });
  }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const mm = new THREE.PointsMaterial({ color: new THREE.Color('#ffe7b0').multiplyScalar(1.6), size: 0.09, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const points = new THREE.Points(mg, mm);
  points.frustumCulled = false;
  root.add(points);
  animated.push((t) => {
    for (let i = 0; i < motes; i++) {
      const s = seeds[i];
      mp[i * 3] = s.x + Math.sin(t * 0.2 + s.ph) * 1.5;
      mp[i * 3 + 1] = 0.5 + ((s.y + t * 0.25) % 8);
      mp[i * 3 + 2] = s.z + Math.cos(t * 0.17 + s.ph) * 1.5;
    }
    mg.attributes.position.needsUpdate = true;
  });

  // Materiais próprios por pilar, para poder deixá-los translúcidos quando escondem um lutador.
  const themes=[null,new THREE.Group(),new THREE.Group(),new THREE.Group()];
  for(const group of themes.slice(1)){root.add(group);group.visible=false}
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8,x=Math.cos(a),z=Math.sin(a),h=4+3*Math.sin(j*7);
    mesh(new THREE.CylinderGeometry(1,5,h+5,8),flat('#452932'),themes[1],x*21,(h-5)/2,z*21);
    mesh(new THREE.CylinderGeometry(.99,1.3,.55,8),glow('#ff5926',2),themes[1],x*21,h,z*21);
    mesh(new THREE.OctahedronGeometry(1.4),flat('#a7efff'),themes[2],x*16,0,z*16).scale.y=h*.7;
    if(j%2===0){
      mesh(new THREE.CylinderGeometry(.54,.67,6,12),flat('#ede1cc'),themes[3],x*17,2,z*17);
      mesh(new THREE.ConeGeometry(2,1.5,4),flat('#367487'),themes[3],x*17,5.75,z*17);
      mesh(new THREE.BoxGeometry(2.8,.2,2.8),glow('#ffc672',1.2),themes[3],x*17,5,z*17);
    }
  }
  const pillarFade = pillarGroups.map((g) => {
    const mats = [];
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.transparent = true;
      o.userData.castOrig = o.castShadow;
      mats.push(o.material);
    });
    return { g, mats, base: mats.map((m) => m.opacity), cur: 1 };
  });

  return {
    theme(id){
      if(this.current===id)return;
      this.current=id;
      mm.color.set(['#ffe7b0','#ff6326','#bfeaff','#fff5d6'][id]).multiplyScalar(2);
      inlayMat.color.set([C.inlay,'#bf583b','#cdfaff','#be8b36'][id]);
      floor.material.color.set([C.floor,'#633c42','#88c4df','#bba98b'][id]);
      tileMat.color.set([C.floorDark,'#ff733b','#d0fcff','#e0c275'][id]);
      themes.forEach((g,i)=>{if(g)g.visible=i===id});
      scene.fog.color.set(['#33495a','#943b2a','#a0c6df','#edccab'][id]);
    },
    root,
    update(t) { for (const f of animated) f(t); },
    /** Deixa o pilar i com opacidade alpha (1 = sólido). */
    setPillarAlpha(i, alpha) {
      const pf = pillarFade[i];
      if (!pf || Math.abs(pf.cur - alpha) < 0.003) return;
      pf.cur = alpha;
      pf.mats.forEach((m, k) => {
        m.opacity = pf.base[k] * alpha;
        m.depthWrite = alpha > 0.98;
      });
      pf.g.traverse((o) => { if (o.isMesh) o.castShadow = alpha > 0.5 && o.userData.castOrig; });
    },
  };
}

function addTree(parent, x, z, s, rnd) {
  const trunk = new THREE.CylinderGeometry(0.1 * s, 0.16 * s, 1.4 * s, 5);
  trunk.translate(0, 0.7 * s, 0);
  mesh(trunk, flat(C.trunk), parent, x, 0.2, z, { cast: false });
  const can = new THREE.IcosahedronGeometry(0.75 * s, 0);
  jitter(can, 0.12 * s, Math.floor(x * 100 + z * 10));
  const m = mesh(can, flat(rnd() < 0.5 ? C.canopy : C.canopy2), parent, x, 0.2 + 1.6 * s, z, { cast: false });
  m.scale.y = 1.25;
}
