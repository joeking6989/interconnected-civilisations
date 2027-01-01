import { tideFamily, type GardenName } from '@holobiont/rules';
import { balance, GARDENS, isGrowing, type SkyView } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, fuse, glow, matte, mesh, roughen, SCALE, upright } from '../scene/kit';

const law = tideFamily.sky;
const DRY = new THREE.Color(COLOUR.leafDry);
const LUSH = new THREE.Color(0x6fae58);

interface GardenView {
  readonly name: GardenName;
  readonly group: THREE.Group;
  readonly leaves: THREE.MeshStandardMaterial;
  readonly window: THREE.Sprite;
  green: number;
}

/** One island of earth with its roots hanging out of the bottom, a few trees and somebody's house. */
function island(name: GardenName): GardenView {
  const group = new THREE.Group();
  const leaves = matte(COLOUR.leafDry);
  const reach = law.gardens[name].r / SCALE;
  const wide = reach * 0.86;
  const rock = new THREE.ConeGeometry(wide, reach * 1.1, 9, 3).rotateX(Math.PI);
  const still = new THREE.Group();
  still.add(
    mesh(roughen(rock, 0.34, `garden-${name}`), matte(0x6a4a55), [0, -reach * 0.62, 0]),
    mesh(new THREE.CylinderGeometry(wide, wide * 0.97, 0.45, 9), leaves, [0, 0, 0]),
  );
  for (let i = 0; i < 5; i++) {
    const turn = i * 2.4 + name.length;
    const [x, z] = [Math.cos(turn) * wide * 0.62, Math.sin(turn) * wide * 0.5];
    const tall = 1.1 + (i % 3) * 0.45;
    still.add(
      mesh(new THREE.CylinderGeometry(0.09, 0.13, tall, 5), matte(COLOUR.timber), [x, tall / 2, z]),
      mesh(roughen(new THREE.IcosahedronGeometry(0.85, 1), 0.16, `${name}-${i}`), leaves, [x, tall + 0.5, z]),
    );
  }
  still.add(
    mesh(new THREE.BoxGeometry(1.25, 1.1, 1.1), matte(COLOUR.enamel), [0.2, 0.75, 1.3]),
    mesh(new THREE.ConeGeometry(1.05, 0.8, 4).rotateY(Math.PI / 4), matte(0x7a3f54), [0.2, 1.7, 1.3]),
  );
  const window = glow(COLOUR.amber, 2.2, 0.9);
  window.position.set(0.2, 0.8, 2.2);
  group.add(fuse(still), window);
  group.position.copy(upright(law.gardens[name], -1));
  return { name, group, leaves, window, green: 0 };
}

export class Gardens {
  readonly group = new THREE.Group();
  private readonly views = GARDENS.map(island);

  constructor() {
    this.group.add(...this.views.map(({ group }) => group));
  }

  update(state: SkyView, delta: number, time: number): void {
    this.views.forEach((view, i) => {
      const { name, group, leaves, window } = view;
      group.visible = isGrowing(state, name);
      const wet = balance(state.ledger, 'water', name) / law.gardenWater;
      const goal = state.asleep[name] ? wet * 0.7 : 0.45 + wet * 0.55;
      view.green += (goal - view.green) * (1 - Math.exp(-delta * 2));
      leaves.color.copy(DRY).lerp(LUSH, view.green);
      window.material.opacity = state.asleep[name] ? 0 : 0.9;
      group.position.y = law.gardens[name].y / SCALE + Math.sin(time * 0.5 + i * 2) * 0.22;
    });
  }
}

/** A thunderhead: a heap of dark cloud that lights up from inside. */
export class Thunder {
  readonly group = new THREE.Group();
  private readonly cloud = matte(0x3a3450, { emissive: 0xb9b4ff, emissiveIntensity: 0, roughness: 1 });
  private until = 0;
  private next = 2;
  flash = 0;

  constructor() {
    const reach = law.thunder.r / SCALE;
    const heap = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const turn = i * 2.4;
      const far = i === 0 ? 0 : reach * 0.58;
      const size = reach * (0.4 + (i % 3) * 0.07);
      const puff = roughen(new THREE.IcosahedronGeometry(size, 2), 0.14, `thunder-${i}`);
      heap.add(
        mesh(puff, this.cloud, [Math.cos(turn) * far, Math.sin(turn) * far * 0.72, (i % 3) * 0.5 - 0.5]),
      );
    }
    this.group.add(fuse(heap));
    this.group.scale.setScalar(0.001);
  }

  update({ thunder, parted, struck }: SkyView, shown: boolean, delta: number, time: number): void {
    const clear = parted?.side === (thunder.x < 0 ? 'west' : 'east');
    const goal = shown && !clear ? 1 : 0.001;
    const size = this.group.scale.x + (goal - this.group.scale.x) * (1 - Math.exp(-delta * 2.2));
    this.group.scale.setScalar(size);
    this.group.visible = size > 0.02;
    this.group.position.copy(upright(thunder, 0));
    if (time > this.next || struck) {
      this.until = time + 0.16;
      this.next = time + 2.5 + ((time * 7.3) % 4);
    }
    const lit = this.group.visible && time < this.until ? 1 : 0;
    this.flash += (lit - this.flash) * (1 - Math.exp(-delta * 22));
    this.cloud.emissiveIntensity = this.flash * 1.3;
  }
}
