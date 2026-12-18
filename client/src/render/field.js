import * as T from 'three';
import { glow } from './kit.js';

export function createField(scene) {
  const group = new T.Group();
  scene.add(group);
  group.visible = false;
  function add(g, c, opacity = 1) {
    const m = new T.Mesh(g, glow(c, 1.7, { opacity, side: T.DoubleSide }));
    if (opacity < 1) m.material.depthWrite = false;
    group.add(m);
    return m;
  }
  const ring = (w, c) => add(new T.RingGeometry(1 - w, 1, 96).rotateX(-Math.PI / 2), c);
  const rim = ring(0.014, '#ffa968');
  const jewel = add(new T.OctahedronGeometry(0.55), 'white');
  const halo = ring(0.07, 'white');
  const guards = [0, 1].map(() => add(new T.IcosahedronGeometry(1.35, 1), '#82dfff', 0.24));
  const zones = [];
  const spark = new T.OctahedronGeometry(0.5);
  const foam = new T.IcosahedronGeometry(0.5, 1);
  const spiral = new T.TorusGeometry(1, 0.04, 5, 48, 4.9).rotateX(Math.PI / 2);
  const ice = glow('#dcffff', 2);
  const amber = glow('#ffaf36', 2);
  const stone = new T.MeshStandardMaterial({ color: '#7e5844', flatShading: true });
  // Os detalhes são reutilizados pelos próximos golpes.
  function detail(group, v) {
    if (group.userData.kind === v) return;
    group.clear();
    group.userData.kind = v;
    function piece(geo, mat, x, y, z) {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      group.add(m);
      return m;
    }
    for (let i = 0; i < 10; i++) {
      const u = i / 9,
        a = i * 2.4;
      if (v === 'tornado') {
        const m = piece(spiral, ice, 0, 0.4 + u * 4, 0);
        m.scale.setScalar(0.7 + u * 2.8);
        m.rotation.set(0.12, a, 0.18);
      }
      if (v === 'fireball')
        piece(spark, amber, 0.45 * Math.cos(a), u * 3, 0.5 * Math.sin(a)).scale.set(0.4, 1.6 - u, 0.4);
      if (v === 'tidalwave') {
        const x = (u - 0.5) * 7,
          y = 2.3 - x * x * 0.1;
        piece(foam, ice, x, y, 0.18).scale.set(1.3, 0.8, 1);
        piece(foam, ice, x, y + 0.47, 0.53).scale.setScalar(0.28);
      }
      if (v === 'quake') {
        const m = piece(spark, stone, Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2);
        m.scale.set(1.3, 3 + u * 4, 1.2);
        m.rotation.z = 0.27 * Math.cos(a);
      }
    }
  }
  function make() {
    const edge = ring(0.055, 'white');
    const disc = add(new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2), 'white', 0.22);
    const body = add(new T.IcosahedronGeometry(1, 1), 'white', 0.68);
    const details = new T.Group();
    group.add(details);
    return { edge, disc, body, details };
  }
  return {
    group,
    update(s) {
      const t = s.tick / 60;
      group.visible = true;
      rim.scale.setScalar(s.radius);
      rim.position.y = 0.05;
      guards.forEach((m, i) => {
        const p = s.players[i];
        m.visible = !!(p.guard || p.shield);
        m.position.set(p.x, 1, p.z);
        m.rotation.y = t;
        m.material.color.set(p.parry ? '#fff078' : p.shield ? '#cb91ff' : '#82dfff').multiplyScalar(2);
      });
      halo.visible = jewel.visible = !!s.rune;
      if (s.rune) {
        jewel.material.color.set({ Cura: '#59ff91', Escudo: '#cc88ff', Pressa: '#ffca47' }[s.rune]).multiplyScalar(2);
        halo.material.color.copy(jewel.material.color);
        halo.position.y = 0.06;
        halo.scale.setScalar(1.3);
        jewel.position.y = 1 + 0.2 * Math.sin(4 * t);
        jewel.rotation.y = t * 3;
      }
      for (const z of zones) for (const m of Object.values(z)) m.visible = false;
      s.zones.forEach((z, i) => {
        const { edge, disc, body, details } = (zones[i] ??= make());
        const color = {
          fireball: '#ff581a',
          lava: '#ff3518',
          tidalwave: '#3ecaff',
          quake: '#ffc55e',
          tornado: '#9effdf',
        }[z.v];
        for (const m of [edge, disc, body]) {
          m.visible = true;
          m.material.color.set(color).multiplyScalar(2);
          m.position.set(z.x, 0.06, z.z);
          m.scale.setScalar(z.r);
        }
        const progress = 1 - Math.max(0, z.left / z.total);
        detail(details, z.v);
        details.visible = true;
        details.position.set(z.x, 0, z.z);
        details.rotation.y = t * 6;
        details.scale.setScalar(1);
        disc.position.y = 0.042 + i * 0.001;
        edge.position.y = 0.08 + i * 0.001;
        disc.scale.setScalar(z.r * progress);
        body.rotation.set(0, t * 4, 0);
        if (z.v === 'fireball') {
          body.position.y = 1 + 10 * (1 - progress);
          body.scale.set(0.8, 1, 0.8);
          details.position.y = body.position.y;
        }
        if (z.v === 'lava') {
          body.scale.y = 0.16 * progress;
        }
        if (z.v === 'quake') {
          body.scale.set(0.95, 0.15 + progress ** 6 * 3, 0.95);
          details.scale.y = 0.05 + progress ** 5;
        }
        if (z.v === 'tidalwave') {
          body.scale.set(z.r, progress * 2, 0.95);
          details.scale.y = progress;
          details.rotation.y = body.rotation.y = Math.atan2(z.dx, z.dz);
        }
        if (z.v === 'tornado') {
          body.scale.set(1.4, 3, 1.4);
          body.position.y = 2;
          body.rotation.z = 0.2;
        }
      });
    },
  };
}
