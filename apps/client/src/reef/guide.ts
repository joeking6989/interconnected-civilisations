import * as THREE from 'three';
import type { Guide } from '../scene/guide';
import { COLOUR, upright } from '../scene/kit';

const DOTS = 14;

/** Shows the drag to make: a ring to press, and dots that run from it the way the finger should go. */
export class DragGuide {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly dots: THREE.InstancedMesh;

  constructor() {
    const material = () =>
      new THREE.MeshBasicMaterial({ color: COLOUR.lamp, transparent: true, opacity: 0.9, depthTest: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.76, 1, 36), material());
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 12), material(), DOTS);
    this.dots.frustumCulled = false;
    this.ring.renderOrder = this.dots.renderOrder = 8;
    this.group.add(this.ring, this.dots);
  }

  /** The first point of the route is where to press. The target is where to drag to. */
  update(guide: Guide | null, time: number): void {
    const start = guide?.route[0];
    this.group.visible = start !== undefined;
    if (!guide || !start) return;
    const [from, to] = [upright(start, 1), upright(guide.target, 1)];
    this.ring.position.copy(from);
    this.ring.scale.setScalar(2.5 + Math.sin(time * 4) * 0.35);
    const matrix = new THREE.Matrix4();
    const run = (time * 0.7) % 1;
    for (let i = 0; i < DOTS; i++) {
      const along = (i + 1) / DOTS;
      const near = 1 - Math.min(1, Math.abs(along - run) * 4);
      const place = from.clone().lerp(to, along);
      matrix.makeScale(0.7 + near * 1.3, 0.7 + near * 1.3, 1).setPosition(place);
      this.dots.setMatrixAt(i, matrix);
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }
}
