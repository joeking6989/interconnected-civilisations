import { tideFamily, type Circle } from '@holobiont/rules';
import { stream } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, fuse, mesh, roughen, SCALE, solid, toWorld } from '../scene/kit';

const rock = solid(COLOUR.slateDark, { roughness: 0.6 });
const wetLine = solid(0x46564f, { roughness: 0.5 });

/** Black volcanic teeth, kept inside the foam line that marks where a hull really strikes. */
export function buildShoals(shoals: readonly Circle[]): THREE.Group {
  const group = new THREE.Group();
  shoals.forEach((shoal) => {
    const name = `rock/${shoal.x}/${shoal.y}`;
    const draw = stream('art', name);
    const cluster = new THREE.Group();
    cluster.position.copy(toWorld(shoal));
    const spread = shoal.r / SCALE;
    const teeth = 5 + Math.round(spread / 2);
    for (let i = 0; i < teeth; i++) {
      const angle = (i / teeth) * Math.PI * 2 + draw(-30, 30) / 100;
      const out = i === 0 ? 0 : spread * (0.28 + draw(0, 30) / 100);
      const tall = (i === 0 ? 3.4 : 1.2 + draw(0, 150) / 100) * (0.6 + spread / 9);
      const wide = tall * (0.42 + draw(0, 22) / 100);
      const place = [Math.cos(angle) * out, 0, Math.sin(angle) * out] as const;
      const tooth = mesh(
        roughen(new THREE.ConeGeometry(wide, tall * 1.6, 6, 3), wide * 0.17, `${name}/${i}`),
        rock,
        [place[0], tall * 0.35, place[2]],
      );
      tooth.rotation.set(draw(-18, 18) / 100, draw(0, 628) / 100, draw(-18, 18) / 100);
      const skirt = mesh(
        roughen(new THREE.CylinderGeometry(wide * 1.05, wide * 1.3, 0.5, 7), 0.12, name),
        wetLine,
        [place[0], 0.1, place[2]],
      );
      cluster.add(tooth, skirt);
    }
    group.add(cluster);
  });
  return fuse(group);
}

/** The broken ship the scout can search: ribs, a keel and a leaning mast. */
export function buildWreck(): THREE.Group {
  const group = new THREE.Group();
  const wood = solid(0x4a3a2c);
  const keel = mesh(new THREE.BoxGeometry(0.5, 0.5, 8), wood, [0, 0.2, 0]);
  group.add(keel);
  for (let i = 0; i < 6; i++) {
    if (i === 3) continue;
    const rib = mesh(
      new THREE.TorusGeometry(1.7 - Math.abs(i - 2.5) * 0.22, 0.14, 5, 10, Math.PI * 0.95),
      wood,
    );
    rib.position.set(0, 1.1, -3 + i * 1.2);
    rib.rotation.z = Math.PI + 0.1;
    group.add(rib);
  }
  const mast = mesh(new THREE.CylinderGeometry(0.1, 0.18, 7, 6), wood, [0.9, 2.6, 0.4]);
  mast.rotation.z = -0.55;
  group.add(mast);
  fuse(group);
  group.position.copy(toWorld(tideFamily.coast.wreck));
  group.rotation.set(0, 0.7, 0.22);
  return group;
}

/** A far headland, so the open sea has an end. */
export function buildLandmark(): THREE.Group {
  const group = new THREE.Group();
  const far = new THREE.MeshBasicMaterial({ color: 0x17272e });
  for (const [x, z, wide, tall] of [
    [-34, -104, 20, 24],
    [-14, -110, 15, 13],
    [40, -108, 26, 17],
  ] as const) {
    const peak = new THREE.Mesh(roughen(new THREE.ConeGeometry(wide, tall, 7, 4), 1.6, `far/${x}`), far);
    peak.position.set(x, tall * 0.3, z);
    group.add(peak);
  }
  return group;
}
