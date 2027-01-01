import { tideFamily } from '@holobiont/rules';
import { balance, BEDS, type ReefView } from '@holobiont/simulation';
import * as THREE from 'three';
import { SCALE } from '../scene/kit';
import { pushAt, type Push } from './drift';

const FISH = 26;
/** Even an empty sea has a few strays in it. */
const STRAYS = 3;

function body(): THREE.BufferGeometry {
  const outline = new THREE.Shape([
    new THREE.Vector2(0.62, 0),
    new THREE.Vector2(0.22, 0.2),
    new THREE.Vector2(-0.3, 0.05),
    new THREE.Vector2(-0.62, 0.26),
    new THREE.Vector2(-0.5, 0),
    new THREE.Vector2(-0.62, -0.26),
    new THREE.Vector2(-0.3, -0.05),
    new THREE.Vector2(0.22, -0.2),
  ]);
  return new THREE.ShapeGeometry(outline);
}

/** Small silver fish. They feed where the light is, scatter out of a current, and leave while the water is brown. */
export class School {
  readonly mesh = new THREE.InstancedMesh(
    body(),
    new THREE.MeshBasicMaterial({ color: 0x9fd3d6, side: THREE.DoubleSide, fog: false }),
    FISH,
  );
  private readonly fish = Array.from({ length: FISH }, (_, i) => ({
    at: new THREE.Vector2(Math.cos(i * 2.4) * 4, 32 + Math.sin(i * 2.4) * 3),
    speed: new THREE.Vector2(1, 0),
    depth: 1 - (i % 7) * 0.8,
    size: 0.72 + (i % 5) * 0.12,
  }));
  private readonly middle = new THREE.Vector2(0, 32);

  constructor() {
    this.mesh.frustumCulled = false;
  }

  update(state: ReefView, push: Push, delta: number, time: number): void {
    // The school is as big as the stock the town is fishing from.
    const share = balance(state.ledger, 'fish', 'grounds') / tideFamily.town.fish.capacity;
    this.mesh.count = Math.max(STRAYS, Math.round(share * FISH));
    const lit = BEDS.find((bed) => state.shining[bed] > 0.05);
    const goal = new THREE.Vector2(Math.sin(time * 0.13) * 8, 33 + Math.sin(time * 0.21) * 4);
    if (state.murky) goal.set(46, 44);
    else if (lit) {
      const { x, y, r } = tideFamily.reef.beds[lit];
      goal.set(x / SCALE, (y + r * 0.6) / SCALE);
    }
    this.middle.lerp(goal, 1 - Math.exp(-delta * 0.7));
    const shape = new THREE.Object3D();
    this.fish.forEach((one, i) => {
      const turn = time * (0.55 + (i % 4) * 0.07) + i * 2.4;
      const wide = 2.2 + (i % 6) * 0.55;
      const want = new THREE.Vector2(
        this.middle.x + Math.cos(turn) * wide,
        this.middle.y + Math.sin(turn * 1.3) * wide * 0.42,
      ).sub(one.at);
      const swept = pushAt(push, one.at.x, one.at.y);
      one.speed.lerp(want.clampLength(0, 7), 1 - Math.exp(-delta * 2.4));
      // Out of the way first, then along with it.
      if (swept > 0.05) {
        one.speed.addScaledVector(push.way, swept * delta * 26);
        one.speed.add(
          new THREE.Vector2(-push.way.y, push.way.x).multiplyScalar((i % 2 ? 1 : -1) * swept * delta * 34),
        );
      }
      one.at.addScaledVector(one.speed, delta);
      const wag = Math.sin(time * 11 + i) * 0.22;
      shape.position.set(one.at.x, one.at.y, one.depth);
      shape.rotation.set(
        0,
        wag + (one.speed.x < 0 ? Math.PI : 0),
        Math.atan2(one.speed.y, Math.abs(one.speed.x)) * 0.7,
      );
      shape.scale.setScalar(one.size);
      shape.updateMatrix();
      this.mesh.setMatrixAt(i, shape.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
