import { tideFamily, type BudName } from '@holobiont/rules';
import { balance, BUDS, isBudding, type LeafView } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, glow, matte, mesh, upright } from '../scene/kit';

const law = tideFamily.leaf;
const MOST_DROPS = 14;

/** Water sitting on a leaf: dark where it bends the light away, bright on the far rim, with one hard spark. */
const water = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec3 facing, eye;
    void main() {
      mat4 place = modelViewMatrix * instanceMatrix;
      facing = normalize(mat3(place) * normal);
      vec4 seen = place * vec4(position, 1.0);
      eye = normalize(-seen.xyz);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 facing, eye;
    void main() {
      vec3 n = normalize(facing);
      float rim = pow(1.0 - max(dot(n, eye), 0.0), 2.2);
      float spark = pow(max(dot(n, normalize(vec3(-0.45, 0.62, 0.64))), 0.0), 60.0);
      float caustic = pow(max(dot(n, normalize(vec3(0.5, -0.66, 0.5))), 0.0), 3.0);
      vec3 colour = vec3(0.1, 0.3, 0.16) + vec3(0.55, 0.85, 0.5) * caustic + vec3(0.7, 0.95, 0.9) * rim * 0.6 + spark * 2.0;
      gl_FragColor = vec4(colour, 0.46 + rim * 0.4 + caustic * 0.3 + spark);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

export class Drops {
  readonly mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), water, MOST_DROPS);

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(previous: LeafView, state: LeafView, phase: number, time: number): void {
    const shape = new THREE.Object3D();
    const shown = state.drops.slice(0, MOST_DROPS);
    this.mesh.count = shown.length;
    shown.forEach((drop, i) => {
      const before = previous.drops.find(({ id }) => id === drop.id) ?? drop;
      shape.position.copy(upright(before, 0.9)).lerp(upright(drop, 0.9), phase);
      const size = 0.95 + Math.cbrt(drop.grains) * 0.55;
      const speed = Math.hypot(drop.vx, drop.vy) / law.roll.fastest;
      // A rolling drop stretches the way it is going.
      shape.rotation.z = Math.atan2(drop.vy, drop.vx);
      const wobble = Math.sin(time * 9 + drop.id) * 0.03;
      shape.scale.set(size * (1 + speed * 0.3 + wobble), size * (1 - speed * 0.14 - wobble), size * 0.72);
      shape.updateMatrix();
      this.mesh.setMatrixAt(i, shape.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

interface BudView {
  readonly name: BudName;
  readonly group: THREE.Group;
  readonly petals: readonly THREE.Object3D[];
  readonly lamp: THREE.Sprite;
  open: number;
}

const petalMaterial = matte(0xd77fa8, { side: THREE.DoubleSide, emissive: 0x5a1f44, emissiveIntensity: 0.5 });
const cupMaterial = matte(0x86a84a);

function bud(name: BudName): BudView {
  const { x, y, r } = law.buds[name];
  const reach = r / 20;
  const group = new THREE.Group();
  group.position.copy(upright({ x, y }, 0.3));
  const cup = mesh(new THREE.TorusGeometry(reach * 0.94, 0.24, 7, 30), cupMaterial);
  group.add(cup, mesh(new THREE.SphereGeometry(reach * 0.34, 10, 8), matte(0xf2c65a), [0, 0, 0.3]));
  const petals = Array.from({ length: 7 }, (_, i) => {
    const hinge = new THREE.Group();
    hinge.rotation.z = (i / 7) * Math.PI * 2;
    const blade = new THREE.Shape();
    blade.moveTo(0, 0);
    blade.bezierCurveTo(reach * 0.55, reach * 0.3, reach * 0.5, reach * 1.05, 0, reach * 1.22);
    blade.bezierCurveTo(-reach * 0.5, reach * 1.05, -reach * 0.55, reach * 0.3, 0, 0);
    hinge.add(mesh(new THREE.ShapeGeometry(blade, 6), petalMaterial));
    group.add(hinge);
    return hinge.children[0] as THREE.Object3D;
  });
  const lamp = glow(COLOUR.amber, reach * 3.4, 0.7);
  lamp.position.z = 1.4;
  group.add(lamp);
  return { name, group, petals, lamp, open: 0 };
}

/** Buds with somebody living in each. They open when they have had enough to drink. */
export class Buds {
  readonly group = new THREE.Group();
  private readonly views = BUDS.map(bud);

  constructor() {
    this.group.add(...this.views.map(({ group }) => group));
  }

  update(state: LeafView, delta: number, time: number): void {
    for (const view of this.views) {
      const { name, group, petals, lamp } = view;
      group.visible = isBudding(state, name);
      const full = balance(state.ledger, 'water', name) / law.budWater;
      view.open += (full - view.open) * (1 - Math.exp(-delta * 3));
      petals.forEach((petal, i) => {
        // Shut, the petals stand up out of the leaf. Open, they lie back on it.
        petal.rotation.x = (1 - view.open) * 0.98 + Math.sin(time * 1.1 + i) * 0.03;
        petal.scale.setScalar(0.78 + view.open * 0.22);
      });
      lamp.material.opacity = state.asleep[name] ? full * 0.5 : 0.45 + full * 0.4;
    }
  }
}
