import { BOATS, type CoastView, type DistrictName } from '@holobiont/simulation';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLOUR, softDot, toWorld } from '../scene/kit';

/** Door, then the place at the water's edge each person goes to when a boat is out. */
const PEOPLE: readonly {
  readonly home: DistrictName;
  readonly door: readonly [number, number, number];
  readonly edge: readonly [number, number, number];
}[] = [
  { home: 'quay', door: [-5.6, 1.25, -0.5], edge: [-3.9, 1.4, -2.7] },
  { home: 'quay', door: [-8.6, 1.25, 0.3], edge: [-6.3, 1.4, -2.7] },
  { home: 'quay', door: [-11.4, 1.25, -0.5], edge: [-9.6, 1.4, -2.7] },
  { home: 'lofts', door: [12.2, 1.85, 0.8], edge: [10.9, 1.85, -0.9] },
  { home: 'lofts', door: [15.4, 1.85, -0.4], edge: [14.7, 1.85, -1] },
  { home: 'lofts', door: [18, 1.85, 1.2], edge: [18.6, 1.85, -0.9] },
];
const COATS = [0xb5512f, 0x3f6f78, 0xc99a2e];
/** World units a second, at a walk. */
const PACE = 1.5;

function person(): THREE.BufferGeometry {
  const paint = (geometry: THREE.BufferGeometry, shade: number) => {
    const plain = geometry.toNonIndexed();
    const { count } = plain.getAttribute('position');
    plain.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(shade), 3));
    plain.deleteAttribute('uv');
    return plain;
  };
  return mergeGeometries([
    paint(new THREE.ConeGeometry(0.34, 1.05, 7).translate(0, 0.52, 0), 1),
    paint(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.15, 0), 1.7),
    paint(new THREE.CylinderGeometry(0.055, 0.055, 0.75, 5).rotateZ(-0.7).translate(0.36, 1.1, 0), 1),
  ]);
}

/**
 * The people of the harbour. They wait at the water's edge with lanterns up while a boat is out, and go home when it is
 * in. A district that has gone dark has nobody outside.
 */
export class Folk {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh;
  private readonly lanterns: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly at = PEOPLE.map(({ door }) => new THREE.Vector3(...door));
  private readonly out = PEOPLE.map(() => 0);

  constructor() {
    this.bodies = new THREE.InstancedMesh(
      person(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      PEOPLE.length,
    );
    PEOPLE.forEach((_, i) => this.bodies.setColorAt(i, new THREE.Color(COATS[i % COATS.length])));
    const places = new THREE.BufferGeometry();
    places.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(PEOPLE.length * 3), 3));
    this.lanterns = new THREE.Points(
      places,
      new THREE.PointsMaterial({
        map: softDot(),
        color: COLOUR.amber,
        size: 2.6,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.bodies.frustumCulled = this.lanterns.frustumCulled = false;
    this.group.add(this.bodies, this.lanterns);
  }

  update(state: CoastView, delta: number, time: number): void {
    const boat = BOATS.map((name) => state.boats[name]).find(
      ({ status }) => status === 'underway' || status === 'grounded',
    );
    const watching = boat ? toWorld(boat) : null;
    const places = this.lanterns.geometry.getAttribute('position');
    const body = new THREE.Object3D();
    PEOPLE.forEach(({ home, door, edge }, i) => {
      const awake = !state.asleep[home];
      const at = this.at[i] as THREE.Vector3;
      const goal = new THREE.Vector3(...(watching && awake ? edge : door));
      const way = goal.clone().sub(at);
      const far = way.length();
      if (far > 0.02) at.addScaledVector(way, Math.min(1, (delta * PACE) / far));
      const outside = this.out as number[];
      // They step inside only once they have reached the door.
      const shown = awake || far > 0.1 ? 1 : 0;
      outside[i] = (outside[i] ?? 0) + (shown - (outside[i] ?? 0)) * (1 - Math.exp(-delta * 3));
      const walking = far > 0.1;
      body.position.copy(at);
      body.position.y += walking ? Math.abs(Math.sin(time * 7 + i)) * 0.09 : 0;
      const towards = walking ? way : watching ? watching.clone().sub(at) : new THREE.Vector3(0, 0, -1);
      body.rotation.y = Math.atan2(towards.x, towards.z);
      body.scale.setScalar((outside[i] ?? 0) * 1.12);
      body.updateMatrix();
      this.bodies.setMatrixAt(i, body.matrix);
      const hand = new THREE.Vector3(0.62, 1.42 + Math.sin(time * 1.9 + i * 2) * 0.05, 0);
      if (body.scale.x < 0.2) hand.setY(-40);
      hand.applyMatrix4(body.matrix);
      places.setXYZ(i, hand.x, hand.y, hand.z);
    });
    places.needsUpdate = true;
    this.bodies.instanceMatrix.needsUpdate = true;
  }
}
