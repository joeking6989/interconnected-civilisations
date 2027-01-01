import { tideFamily } from '@holobiont/rules';
import { corals, type Bubble, type ReefView } from '@holobiont/simulation';
import * as THREE from 'three';
import { reefStone } from './stone';
import { COLOUR, fuse, glow, matte, mesh, roughen, SCALE, upright } from '../scene/kit';

/** Drawn larger than its hull, because a bubble squashes past things that a stone would not. */
const RADIUS = 1.55;

const film = new THREE.ShaderMaterial({
  uniforms: { tint: { value: new THREE.Color(COLOUR.air) } },
  transparent: true,
  depthWrite: false,
  vertexShader: /* glsl */ `
    varying vec3 facing, eye;
    void main() {
      facing = normalize(normalMatrix * normal);
      vec4 seen = modelViewMatrix * vec4(position, 1.0);
      eye = normalize(-seen.xyz);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 tint;
    varying vec3 facing, eye;
    void main() {
      float rim = pow(1.0 - max(dot(facing, eye), 0.0), 1.7);
      float spark = pow(max(dot(facing, normalize(vec3(-0.5, 0.65, 0.6))), 0.0), 26.0);
      gl_FragColor = vec4(tint * (0.75 + rim * 0.7) + spark, 0.34 + rim * 0.75 + spark);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const ball = new THREE.SphereGeometry(RADIUS, 20, 14);

interface View {
  readonly group: THREE.Group;
  size: number;
}

export class Bubbles {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();

  update(previous: ReefView, state: ReefView, phase: number, delta: number, time: number): void {
    for (const [id, view] of this.views) {
      if (state.bubbles.some((bubble) => bubble.id === id)) continue;
      // Gone: into a home, or up to the surface. Shrink away rather than blink out.
      view.size -= delta * 5;
      view.group.scale.setScalar(Math.max(0.001, view.size));
      if (view.size > 0) continue;
      view.group.removeFromParent();
      this.views.delete(id);
    }
    for (const bubble of state.bubbles) {
      const view = this.views.get(bubble.id) ?? this.blow(bubble);
      const before = previous.bubbles.find(({ id }) => id === bubble.id) ?? bubble;
      const { group } = view;
      group.position.copy(upright(before, 2)).lerp(upright(bubble, 2), phase);
      const full = 0.72 + (0.28 * bubble.grains) / tideFamily.reef.bubble.grains;
      view.size += (full - view.size) * (1 - Math.exp(-delta * 7));
      const wobble = Math.sin(time * 5 + bubble.id * 2) * 0.06;
      group.scale.set(view.size * (1 + wobble), view.size * (1 - wobble), view.size);
      if (bubble.caught) group.position.x += Math.sin(time * 34) * 0.12;
    }
  }

  private blow({ id }: Bubble): View {
    const group = new THREE.Group();
    const skin = new THREE.Mesh(ball, film);
    skin.renderOrder = 5;
    group.add(skin, glow(COLOUR.air, 6.5, 0.28));
    this.group.add(group);
    const view = { group, size: 0.05 };
    this.views.set(id, view);
    return view;
  }
}

const rock = reefStone(0x3f4f80);
const flesh = [COLOUR.coral, COLOUR.coralPale, 0xc9507c].map((colour) => matte(colour));

/** One stem that forks as it climbs, drawn in the plane the bubbles move in. */
function grow(material: THREE.Material, length: number, girth: number, forks: number): THREE.Group {
  const stem = new THREE.Group();
  stem.add(mesh(new THREE.CylinderGeometry(girth * 0.66, girth, length, 6), material, [0, length / 2, 0]));
  if (forks === 0) stem.add(mesh(new THREE.SphereGeometry(girth * 0.8, 7, 5), material, [0, length, 0]));
  else {
    for (const lean of [-0.52, 0.48]) {
      const branch = grow(material, length * 0.72, girth * 0.72, forks - 1);
      branch.position.y = length * 0.93;
      branch.rotation.set(lean * 0.4, 0, lean);
      stem.add(branch);
    }
  }
  return stem;
}

/** Coral on its rock, filling the circle that really snags a bubble. */
export function buildCorals(state: Pick<ReefView, 'tideName'>): THREE.Group {
  const group = new THREE.Group();
  corals(state).forEach(({ x, y, r }, i) => {
    const reach = r / SCALE;
    const head = new THREE.Group();
    head.position.copy(upright({ x, y }));
    const base = roughen(new THREE.IcosahedronGeometry(reach * 0.62, 1), reach * 0.12, `coral-${i}`);
    head.add(mesh(base.scale(1.25, 0.8, 1), rock, [0, -reach * 0.52, -0.4]));
    const stems = 5;
    for (let n = 0; n < stems; n++) {
      const turn = (n / (stems - 1) - 0.5) * 2.7;
      const material = flesh[(i + (n % 2)) % flesh.length] as THREE.Material;
      const stem = grow(material, reach * (0.56 - Math.abs(turn) * 0.06), 0.34, 2);
      stem.position.set(turn * reach * 0.24, -reach * 0.38, Math.cos(n * 2.1) * 0.5);
      stem.rotation.z = -turn * 0.62;
      head.add(stem);
    }
    group.add(head);
  });
  return fuse(group);
}
