import { tideFamily } from '@holobiont/rules';
import { balance, DISTRICTS, type CoastView, type DistrictName } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, fuse, glow, mesh, roughen, solid } from '../scene/kit';

export const LENS = new THREE.Vector3(6.6, 11.1, 0.6);
/** Where each district's label hangs. */
export const DISTRICT_ANCHOR: Record<DistrictName, THREE.Vector3> = {
  quay: new THREE.Vector3(-8.5, 6, 0.5),
  lofts: new THREE.Vector3(16, 7.4, 2),
  terraces: new THREE.Vector3(-19, 6.4, 3),
};

const PLANTS = 42;
const slate = solid(COLOUR.slate);
const slateDark = solid(COLOUR.slateDark);
const timber = solid(COLOUR.timber);
const brass = solid(COLOUR.brass, { metalness: 0.75, roughness: 0.38 });
const enamel = solid(COLOUR.enamel, { roughness: 0.5 });

/** The top of each chimney, and whose hearth it belongs to. */
export const CHIMNEYS: { home: DistrictName; at: [number, number, number] }[] = [];

interface District {
  readonly windows: THREE.MeshBasicMaterial;
  readonly halos: THREE.Sprite[];
  /** The light the houses throw on the stone around them. */
  readonly street: THREE.PointLight;
  warmth: number;
}

export class Harbour {
  readonly group = new THREE.Group();
  private readonly districts: Record<DistrictName, District>;
  private readonly head = new THREE.Group();
  private readonly glass: THREE.MeshBasicMaterial;
  private readonly cisternWater: THREE.Mesh;
  private readonly plants: THREE.InstancedMesh;
  private readonly plantBase: THREE.Matrix4[] = [];
  private freshness = 0;

  constructor() {
    const district = (x: number, z: number): District => ({
      windows: new THREE.MeshBasicMaterial({ color: COLOUR.amber }),
      halos: [],
      street: new THREE.PointLight(COLOUR.amber, 0, 24, 1.8).translateX(x).translateY(6.5).translateZ(z),
      warmth: 1,
    });
    this.districts = { quay: district(-8, -2.5), lofts: district(15, -2.5), terraces: district(-23, 0) };
    for (const name of DISTRICTS) this.group.add(this.districts[name].street);
    this.glass = new THREE.MeshBasicMaterial({ color: COLOUR.lamp });

    this.buildGround();
    this.buildTower();
    this.buildTown();
    const barrel = this.buildCistern();
    this.cisternWater = barrel;
    this.plants = this.buildTerraces();
    this.buildBreakwater();
    fuse(this.group, this.head, this.cisternWater);
  }

  private block(
    size: readonly [number, number, number],
    at: readonly [number, number, number],
    material: THREE.Material = slate,
    rough = 0.22,
  ): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(...size, Math.ceil(size[0] / 2.5), 2, Math.ceil(size[2] / 2.5));
    const block = mesh(roughen(geometry, rough, `block/${at.join()}`), material, at);
    this.group.add(block);
    return block;
  }

  private buildGround(): void {
    this.block([64, 5, 26], [0, -1.6, 15], slateDark, 0.5);
    this.block([17, 2.6, 8], [-10, -0.1, 1.6]);
    this.block([19, 3.6, 9], [15, 0, 3.2]);
    this.block([8, 4.4, 7], [6.8, 0.2, 1.4], slateDark, 0.4);
    // Quayside planking, with piles standing in the water.
    this.block([15, 0.25, 1.7], [-9.6, 1.25, -2.3], timber, 0.04);
    for (let x = -16; x <= -3; x += 2.2) {
      this.group.add(mesh(new THREE.CylinderGeometry(0.17, 0.2, 3.2, 6), timber, [x, 0, -3.1]));
    }
  }

  private buildBreakwater(): void {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const x = side * (12.5 - t * 6.6 - Math.sin(t * Math.PI) * -1.6);
        const stone = this.block([2.3, 2.5, 2.1], [x, 0, -3.6 - t * 6.4], i % 2 ? slate : slateDark, 0.32);
        stone.rotation.y = side * t * 0.9;
      }
      const post = mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 6), enamel, [side * 5.9, 2.1, -10]);
      const colour = side < 0 ? 0xff5a3c : 0x58d6a0;
      const lamp = glow(colour, 2.4, 0.9);
      lamp.position.set(side * 5.9, 3.4, -10);
      this.group.add(
        post,
        lamp,
        mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: colour }), [
          side * 5.9,
          3.4,
          -10,
        ]),
      );
    }
  }

  private buildTower(): void {
    const tower = new THREE.Group();
    tower.position.set(LENS.x, 2.2, LENS.z);
    const profile = [
      [1.75, 0],
      [1.45, 2.2],
      [1.22, 4.6],
      [1.12, 6.9],
      [1.6, 7.25],
      [1.6, 7.5],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    tower.add(mesh(new THREE.LatheGeometry(profile, 14), enamel));
    for (const [y, r] of [
      [1.6, 1.56],
      [4.4, 1.27],
    ] as const) {
      tower.add(
        mesh(
          new THREE.CylinderGeometry(r - 0.06, r + 0.06, 1.15, 14, 1, true),
          solid(COLOUR.enamelRed, { roughness: 0.5 }),
          [0, y, 0],
        ),
      );
    }
    const door = mesh(new THREE.BoxGeometry(0.7, 1.3, 0.2), timber, [0, 0.7, 1.72]);
    tower.add(door);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tower.add(
        mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 4), brass, [
          Math.cos(a) * 1.5,
          7.8,
          Math.sin(a) * 1.5,
        ]),
      );
    }
    const rail = mesh(new THREE.TorusGeometry(1.5, 0.045, 5, 24), brass, [0, 8.1, 0]);
    rail.rotation.x = Math.PI / 2;
    tower.add(
      rail,
      mesh(
        new THREE.ConeGeometry(1.35, 1.1, 10),
        solid(COLOUR.enamelRed, { roughness: 0.45 }),
        [0, 10.55, 0],
      ),
    );
    tower.add(mesh(new THREE.SphereGeometry(0.2, 8, 6), brass, [0, 11.2, 0]));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      tower.add(
        mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 4), brass, [
          Math.cos(a) * 1.02,
          8.75,
          Math.sin(a) * 1.02,
        ]),
      );
    }
    this.group.add(tower);

    // The optic itself: ribbed glass in a brass frame that turns to face the sea it is lighting.
    this.head.position.copy(LENS);
    this.head.add(mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.3, 10), this.glass));
    for (const y of [-0.55, -0.2, 0.2, 0.55]) {
      const ring = mesh(new THREE.TorusGeometry(0.6, 0.06, 5, 16), brass, [0, y, 0]);
      ring.rotation.x = Math.PI / 2;
      this.head.add(ring);
    }
    const hood = mesh(new THREE.CylinderGeometry(0.78, 0.78, 1.25, 10, 1, true, 0, Math.PI), brass);
    (hood.material as THREE.Material).side = THREE.DoubleSide;
    hood.rotation.y = -Math.PI / 2;
    this.head.add(hood);
    this.group.add(this.head);
  }

  private house(
    name: DistrictName,
    at: readonly [number, number, number],
    size: readonly [number, number, number],
    roof: number,
    turn = 0,
  ): void {
    const house = new THREE.Group();
    house.position.set(...at);
    house.rotation.y = turn;
    const [w, h, d] = size;
    house.add(mesh(new THREE.BoxGeometry(w, h, d), solid(COLOUR.salt), [0, h / 2, 0]));
    const gable = new THREE.Shape([
      new THREE.Vector2(-w / 2 - 0.22, 0),
      new THREE.Vector2(w / 2 + 0.22, 0),
      new THREE.Vector2(0, w * 0.52),
    ]);
    const top = new THREE.ExtrudeGeometry(gable, { depth: d + 0.4, bevelEnabled: false });
    house.add(mesh(top, solid(roof, { roughness: 0.55 }), [0, h, -d / 2 - 0.2]));
    house.add(mesh(new THREE.BoxGeometry(0.36, 1.1, 0.36), slateDark, [w * 0.24, h + w * 0.42, d * 0.2]));

    const flue = new THREE.Vector3(w * 0.24, h + w * 0.42 + 0.7, d * 0.2).applyEuler(house.rotation);
    CHIMNEYS.push({ home: name, at: [flue.x + at[0], flue.y + at[1], flue.z + at[2]] });

    const { windows, halos } = this.districts[name];
    for (const face of [-1, 1]) {
      for (const [x, y] of [
        [-w * 0.24, h * 0.62],
        [w * 0.24, h * 0.62],
        [0, h * 0.24],
      ] as const) {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.08), windows);
        pane.position.set(x, y, (face * d) / 2);
        house.add(pane);
      }
    }
    const halo = glow(COLOUR.amber, w * 2, 0.4);
    halo.position.set(0, h * 0.5, d / 2 + 0.5);
    halos.push(halo);
    house.add(halo);
    this.group.add(house);
  }

  private buildTown(): void {
    this.house('quay', [-6.2, 1.2, 1.2], [2.3, 2.3, 2.6], 0x3d5560, 0.12);
    this.house('quay', [-9.2, 1.2, 2.2], [2.6, 3, 2.8], 0x7b4a35, -0.08);
    this.house('quay', [-12.3, 1.2, 1.1], [2.2, 2.1, 2.4], 0x3d5560, 0.2);
    this.house('lofts', [11.8, 1.8, 2.6], [2.5, 3.9, 2.6], 0x54606a, -0.1);
    this.house('lofts', [15.1, 1.8, 1.4], [2.7, 4.8, 2.7], 0x6e3f33, 0.08);
    this.house('lofts', [18.4, 1.8, 3], [2.4, 3.5, 2.6], 0x54606a, -0.22);
    this.house('terraces', [-24.4, 3.1, 4.6], [2.3, 2.1, 2.4], 0x55643f, 0.3);
    // Sail lofts dry their canvas between poles.
    for (const x of [12.9, 16.6]) {
      const canvas = mesh(
        new THREE.PlaneGeometry(2, 1.6, 4, 2),
        solid(COLOUR.canvas, { side: THREE.DoubleSide }),
        [x, 3.1, -0.9],
      );
      canvas.rotation.x = -0.12;
      this.group.add(
        canvas,
        mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), timber, [x - 1.1, 2.8, -0.9]),
      );
    }
    for (const [x, z] of [
      [-4.4, -1.6],
      [-7.6, -1.4],
      [-13.8, -1.6],
    ] as const) {
      const stack = mesh(new THREE.BoxGeometry(0.75, 0.7, 0.75), solid(0x8d6a40), [x, 1.6, z]);
      stack.rotation.y = x;
      this.group.add(stack);
    }
  }

  private buildCistern(): THREE.Mesh {
    const barrel = new THREE.Group();
    barrel.position.set(-15.6, 1.2, -0.2);
    barrel.add(
      mesh(
        new THREE.CylinderGeometry(1.45, 1.3, 2.7, 14, 1, true),
        solid(COLOUR.timber, { side: THREE.DoubleSide }),
        [0, 1.35, 0],
      ),
    );
    for (const y of [0.5, 1.4, 2.3]) {
      const hoop = mesh(new THREE.TorusGeometry(1.33 + y * 0.055, 0.07, 5, 20), brass, [0, y, 0]);
      hoop.rotation.x = Math.PI / 2;
      barrel.add(hoop);
    }
    const water = mesh(
      new THREE.CylinderGeometry(1.34, 1.34, 0.08, 14),
      new THREE.MeshStandardMaterial({ color: 0x4e9db0, roughness: 0.12, emissive: 0x12414d }),
    );
    barrel.add(water);
    this.group.add(barrel);
    return water;
  }

  private buildTerraces(): THREE.InstancedMesh {
    const soil = solid(0x4b3b2c);
    const beds: [number, number, number][] = [
      [-20, 0.9, -0.2],
      [-20.4, 1.7, 2.1],
      [-20.8, 2.5, 4.4],
    ];
    for (const [x, y, z] of beds) {
      this.block([8, 2.4, 2.4], [x, y - 0.6, z]);
      this.block([7.2, 0.3, 1.7], [x, y + 0.62, z], soil, 0.07);
    }
    const leaf = new THREE.ConeGeometry(0.21, 1.15, 4).translate(0, 0.57, 0);
    const plants = new THREE.InstancedMesh(
      leaf,
      new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }),
      PLANTS,
    );
    for (let i = 0; i < PLANTS; i++) {
      const [x, y, z] = beds[i % 3] as [number, number, number];
      const row = Math.floor(i / 3);
      const place = new THREE.Vector3(x - 3.1 + (row % 7) * 1.03, y + 0.7, z + (row < 7 ? -0.38 : 0.38));
      this.plantBase.push(new THREE.Matrix4().makeTranslation(place));
      plants.setColorAt(i, new THREE.Color());
    }
    plants.castShadow = true;
    this.group.add(plants);
    return plants;
  }

  /** How brightly a district's windows are lit, from 0 to 1. */
  warmth(name: DistrictName): number {
    return this.districts[name].warmth;
  }

  update(state: CoastView, delta: number, time: number, facing: THREE.Vector3, shining: boolean): void {
    const ease = 1 - Math.exp(-delta * 2.2);
    DISTRICTS.forEach((name, i) => {
      const district = this.districts[name];
      district.warmth += ((state.asleep[name] ? 0 : 1) - district.warmth) * ease;
      const flicker = 0.94 + Math.sin(time * 2.1 + i * 2) * 0.04 + Math.sin(time * 7.3 + i) * 0.02;
      const bright = district.warmth * flicker;
      district.windows.color.set(0x182126).lerp(new THREE.Color(COLOUR.amber), bright);
      district.street.intensity = 110 * bright;
      for (const halo of district.halos) halo.material.opacity = 0.42 * bright;
    });

    const level = balance(state.ledger, 'water', 'cistern') / tideFamily.coast.cistern.capacity;
    const target = 0.15 + level * 2.4;
    this.cisternWater.position.y += (target - this.cisternWater.position.y) * ease;

    const watered = balance(state.ledger, 'water', 'terraces') >= tideFamily.coast.terraceWater;
    const health = state.asleep.terraces ? 0 : watered ? 1 : 0.35;
    if (Math.abs(this.freshness - health) > 0.004) {
      this.freshness += (health - this.freshness) * ease;
      const colour = new THREE.Color(COLOUR.leafDry).lerp(new THREE.Color(COLOUR.leaf), this.freshness);
      const bend = new THREE.Matrix4();
      this.plantBase.forEach((base, i) => {
        // Dry leaves fold over. Watered ones stand up.
        bend.makeRotationZ((1 - this.freshness) * (0.9 + (i % 5) * 0.12));
        const tall = 0.62 + this.freshness * 0.45 + (i % 4) * 0.05;
        this.plants.setMatrixAt(
          i,
          base
            .clone()
            .multiply(bend)
            .scale(new THREE.Vector3(1, tall, 1)),
        );
        this.plants.setColorAt(i, colour);
      });
      this.plants.instanceMatrix.needsUpdate = true;
      if (this.plants.instanceColor) this.plants.instanceColor.needsUpdate = true;
    }

    this.head.rotation.y = Math.atan2(-(facing.x - LENS.x), -(facing.z - LENS.z));
    this.glass.color.set(shining ? 0xfff2cc : 0x7a6a45);
  }
}
