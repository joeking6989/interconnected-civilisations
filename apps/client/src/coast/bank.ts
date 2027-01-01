import { tideFamily } from '@holobiont/rules';
import type { CoastView, Plot } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, fuse, mesh, roughen, SCALE, solid } from '../scene/kit';

const SPACING = 2.2;
/** The first plot. The bank runs east from here, inside what a tall phone can show. */
const EDGE = new THREE.Vector3(-19.6, 0, -7.4);
const bark = solid(0x5a4634);
const leaves = solid(0x4c6f45);
const reed = solid(0x7d9a4c);
const earth = solid(0x4b3b2c);
const plank = solid(COLOUR.timber);

/** One plot of the river bank: a willow, the stump it leaves, or the reeds that come after it. */
class PlotView {
  readonly group = new THREE.Group();
  private readonly willow = new THREE.Group();
  private readonly stump: THREE.Mesh;
  private readonly reeds = new THREE.Group();
  /** Reeds stand on a plot that has been bare. The willow comes back only with a new game. */
  private felled = false;
  private growth = 0;

  constructor(index: number) {
    this.group.position.copy(EDGE).setX(EDGE.x + index * SPACING);
    this.willow.add(mesh(new THREE.CylinderGeometry(0.16, 0.3, 2.4, 6), bark, [0, 1.9, 0]));
    for (let i = 0; i < 7; i++) {
      const turn = (i / 7) * Math.PI * 2 + index;
      const hang = mesh(new THREE.ConeGeometry(0.52, 2.5, 5), leaves, [
        Math.cos(turn) * 0.72,
        2.6 + (i % 3) * 0.22,
        Math.sin(turn) * 0.72,
      ]);
      hang.rotation.z = Math.cos(turn) * 0.2;
      this.willow.add(hang);
    }
    this.willow.add(mesh(new THREE.IcosahedronGeometry(1, 0), leaves, [0, 3.7, 0]));
    fuse(this.willow);
    this.stump = mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.4, 7), bark, [0, 0.95, 0]);
    for (let i = 0; i < 9; i++) {
      const place = [((i % 3) - 1) * 0.6, 1.5, (Math.floor(i / 3) - 1) * 0.5] as const;
      const blade = mesh(new THREE.ConeGeometry(0.1, 1.7, 4), reed, place);
      blade.rotation.z = Math.sin(i * 2.3) * 0.18;
      this.reeds.add(blade);
    }
    fuse(this.reeds);
    this.group.add(this.willow, this.stump, this.reeds);
  }

  update(plot: Plot, delta: number, time: number, storm: boolean): void {
    this.felled ||= plot !== 'rooted';
    const goal = !this.felled || plot === 'bare' ? 0 : plot === 'growing' ? 0.4 : 1;
    this.growth += (goal - this.growth) * (1 - Math.exp(-delta * 2));
    this.willow.visible = !this.felled;
    this.stump.visible = this.felled;
    this.reeds.visible = this.growth > 0.02;
    this.reeds.scale.set(1, this.growth, 1);
    this.willow.rotation.z =
      Math.sin(time * (storm ? 3.4 : 0.8) + this.group.position.x) * (storm ? 0.09 : 0.02);
  }

  /** A new game starts with every willow standing. */
  reset(): void {
    this.felled = false;
  }
}

/** The river bank west of town, and the old pier east of it. */
export class BankView {
  readonly group = new THREE.Group();
  private readonly plots = Array.from({ length: tideFamily.bank.plots }, (_, i) => new PlotView(i));
  private readonly pier = new THREE.Group();
  private beat = 0;

  constructor() {
    const length = tideFamily.bank.plots * SPACING + 0.8;
    const ground = roughen(new THREE.BoxGeometry(length, 2.4, 3.2, 10, 2, 3), 0.24, 'bank');
    this.group.add(mesh(ground, earth, [EDGE.x + (length - SPACING - 0.8) / 2, -0.45, EDGE.z]));

    const { x, y } = tideFamily.coast.pier;
    const [across, out] = [x / SCALE, -y / SCALE];
    this.pier.add(mesh(new THREE.BoxGeometry(1.7, 0.22, -out), plank, [across, 1.2, out / 2]));
    for (let z = out + 0.4; z < 0; z += 2.6) {
      for (const side of [-0.8, 0.8]) {
        this.pier.add(mesh(new THREE.CylinderGeometry(0.15, 0.18, 3, 6), plank, [across + side, 0.3, z]));
      }
    }
    fuse(this.pier);
    this.group.add(this.pier, ...this.plots.map(({ group }) => group));
  }

  update({ bank, pier, beat }: CoastView, delta: number, time: number): void {
    if (beat < this.beat) this.plots.forEach((plot) => plot.reset());
    this.beat = beat;
    this.pier.visible = pier;
    bank.plots.forEach((plot, i) => this.plots[i]?.update(plot, delta, time, bank.storming));
  }
}
