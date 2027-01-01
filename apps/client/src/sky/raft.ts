import { tideFamily } from '@holobiont/rules';
import { balance, type SkyView } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, fuse, glow, matte, mesh, softDot, upright } from '../scene/kit';

const law = tideFamily.sky;
const DROPS = 26;

/** The balloon, sewn in two colours so its turning can be seen. */
function envelope(): THREE.Mesh {
  const profile = [
    [0.35, -3.1],
    [1.25, -2.1],
    [2.35, -0.6],
    [2.75, 0.9],
    [2.3, 2.3],
    [1.1, 3.1],
    [0.02, 3.3],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 12).toNonIndexed();
  const { count } = geometry.getAttribute('position');
  const colours = new Float32Array(count * 3);
  const [a, b] = [new THREE.Color(0xd8573c), new THREE.Color(0xf0d5a0)];
  // Six corners to a panel, six panels to a strip.
  const panel = profile.length - 1;
  for (let i = 0; i < count; i++) (Math.floor(i / 6 / panel) % 2 ? a : b).toArray(colours, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.75,
      flatShading: true,
      emissive: 0xff8a3c,
      emissiveIntensity: 0,
    }),
  );
}

/** A house on a raft under a balloon: the only thing up here that its keeper steers. */
export class RaftView {
  readonly group = new THREE.Group();
  private readonly balloon = envelope();
  private readonly flame = glow(COLOUR.ember, 3.4, 0);
  private readonly lamp = new THREE.PointLight(COLOUR.ember, 0, 16);
  private readonly water = mesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 10), matte(0x7fc4d8));
  private readonly drops: THREE.InstancedMesh;
  private heat = 0;

  constructor() {
    const deck = new THREE.Group();
    const timber = matte(COLOUR.timber);
    const rope = matte(COLOUR.canvas);
    deck.add(
      mesh(new THREE.BoxGeometry(3.6, 0.3, 2), timber, [0, -5.6, 0]),
      mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), matte(COLOUR.enamel), [-0.85, -4.9, 0]),
      mesh(
        new THREE.ConeGeometry(1.15, 0.8, 4).rotateY(Math.PI / 4),
        matte(COLOUR.enamelRed),
        [-0.85, -3.96, 0],
      ),
    );
    for (const [x, z] of [
      [-1.6, 0.8],
      [1.6, 0.8],
      [-1.6, -0.8],
      [1.6, -0.8],
    ] as const) {
      const line = mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 4), rope, [x * 0.68, -4.2, z * 0.68]);
      line.rotation.set(z * -0.22, 0, x * 0.2);
      deck.add(line);
    }
    this.water.position.set(0.95, -5.4, 0);
    const window = glow(COLOUR.amber, 1.5, 0.9);
    window.position.set(-0.85, -4.9, 0.8);
    this.flame.position.set(0, -3.2, 0.4);
    this.lamp.position.set(0, -2, 2);
    this.drops = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.07, 0.9),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ea, transparent: true, opacity: 0.8, depthWrite: false }),
      DROPS,
    );
    this.drops.frustumCulled = false;
    this.group.add(this.balloon, fuse(deck), this.water, window, this.flame, this.lamp, this.drops);
  }

  update(
    previous: SkyView,
    state: SkyView,
    phase: number,
    burning: boolean,
    delta: number,
    time: number,
  ): void {
    const { group } = this;
    group.position.copy(upright(previous.raft, 2)).lerp(upright(state.raft, 2), phase);
    group.position.y += 3.5;
    const lean = state.raft.x - previous.raft.x;
    group.rotation.z +=
      (-lean * 0.012 + Math.sin(time * 1.3) * 0.02 - group.rotation.z) * (1 - Math.exp(-delta * 3));
    if (state.struck) group.position.x += Math.sin(time * 41) * 0.18;
    this.heat += (Number(burning) - this.heat) * (1 - Math.exp(-delta * 11));
    const flicker = 0.86 + Math.sin(time * 31) * 0.14;
    this.flame.material.opacity = this.heat * flicker;
    this.lamp.intensity = this.heat * 60 * flicker;
    (this.balloon.material as THREE.MeshStandardMaterial).emissiveIntensity =
      0.06 + this.heat * 0.4 * flicker;
    this.balloon.rotation.y = time * 0.1;
    const full = balance(state.ledger, 'water', 'tank') / law.tank.capacity;
    this.water.scale.y = 0.06 + full * 1.5;
    this.water.position.y = -5.45 + this.water.scale.y / 2;

    const shape = new THREE.Object3D();
    this.drops.visible = state.falling !== null || state.struck;
    if (!this.drops.visible) return;
    for (let i = 0; i < DROPS; i++) {
      const fall = (time * 1.5 + i * 0.618) % 1;
      shape.position.set(Math.sin(i * 12.9) * 1.7, -6.2 - fall * 16, 0.5);
      shape.updateMatrix();
      this.drops.setMatrixAt(i, shape.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }
}

/** A soft ring on the garden to make for first. */
export class Beacon {
  readonly sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: softDot(),
      color: COLOUR.lamp,
      transparent: true,
      depthTest: false,
      opacity: 0,
    }),
  );
  update(place: THREE.Vector3 | null, time: number): void {
    this.sprite.visible = place !== null;
    if (!place) return;
    this.sprite.position.copy(place).setZ(4);
    this.sprite.scale.setScalar(13 + Math.sin(time * 3.4) * 1.6);
    this.sprite.material.opacity = 0.42;
  }
}
