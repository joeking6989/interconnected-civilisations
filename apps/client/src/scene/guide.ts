import * as THREE from 'three';
import type { Point } from '@holobiont/rules';
import { COLOUR, toWorld } from './kit';

const DOTS = 40;

export interface Guide {
  readonly route: readonly Point[];
  readonly target: Point;
}

/** The dotted path and the ring to hold, shown while the first lesson is being taught. */
export class GuideView {
  readonly group = new THREE.Group();
  readonly target = new THREE.Vector3();
  private readonly dots: THREE.InstancedMesh;
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private shown = false;

  constructor() {
    const material = () =>
      new THREE.MeshBasicMaterial({ color: COLOUR.lamp, transparent: true, opacity: 0.85, depthTest: false });
    this.dots = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2),
      material(),
      DOTS,
    );
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.74, 1, 36).rotateX(-Math.PI / 2), material());
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 7;
    this.ring.renderOrder = 7;
    this.group.add(this.dots, this.ring);
  }

  update(guide: Guide | null, delta: number, time: number): void {
    this.group.visible = guide !== null;
    if (!guide) {
      this.shown = false;
      return;
    }
    const goal = toWorld(guide.target, 0.5);
    if (this.shown) this.target.lerp(goal, 1 - Math.exp(-delta * 6));
    else this.target.copy(goal);
    this.shown = true;
    this.ring.position.copy(this.target);
    this.ring.scale.setScalar(2.7 + Math.sin(time * 4) * 0.45);

    const matrix = new THREE.Matrix4();
    for (let i = 0; i < DOTS; i++) {
      const point = guide.route[i];
      if (point) matrix.makeTranslation(toWorld(point, 0.5));
      else matrix.makeScale(0, 0, 0);
      this.dots.setMatrixAt(i, matrix);
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }
}
