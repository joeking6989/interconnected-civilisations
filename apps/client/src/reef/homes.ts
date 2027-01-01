import { tideFamily, type HomeName } from '@holobiont/rules';
import { balance, capacityOf, HOMES, isOpen, type ReefView } from '@holobiont/simulation';
import * as THREE from 'three';
import { reefStone } from './stone';
import { COLOUR, fuse, glow, matte, mesh, roughen, SCALE, upright } from '../scene/kit';

const brass = matte(COLOUR.brass, { roughness: 0.4, metalness: 0.55 });
const rock = reefStone(0x57699c);
const wall = matte(0xcfc6b2);
const roof = matte(COLOUR.enamelRed);

/** A glass dome that fills with air from the top, over a cluster of lit rooms. */
class Dome {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    level: { value: 0 },
    awake: { value: 1 },
    time: { value: 0 },
    flash: { value: 0 },
  };
  private readonly windows = new THREE.MeshBasicMaterial({ color: COLOUR.amber });
  private readonly halo = glow(COLOUR.amber, 13, 0.3);
  private air = 0;

  constructor(readonly name: HomeName) {
    const { x, y, r } = tideFamily.reef.homes[name];
    const radius = r / SCALE;
    this.group.position.copy(upright({ x, y }));

    const floor = mesh(new THREE.CylinderGeometry(radius * 0.98, radius * 0.7, 1.1, 20), brass, [
      0,
      -radius * 0.72,
      0,
    ]);
    const ring = mesh(new THREE.TorusGeometry(radius * 0.86, 0.22, 6, 28).rotateX(Math.PI / 2), brass, [
      0,
      -radius * 0.55,
      0,
    ]);
    this.group.add(floor, ring, this.halo);

    const base = -radius * 0.55;
    const rooms: [number, number, number][] =
      name === 'nursery'
        ? [
            [-2, 2.2, -0.6],
            [0, 3.4, -1],
            [2, 1.9, -0.4],
          ]
        : name === 'hall'
          ? [
              [-1.2, 4, -0.8],
              [1.4, 2.8, -0.6],
            ]
          : [[-1.6, 2.6, -1]];
    for (const [across, height, depth] of rooms) {
      this.group.add(mesh(new THREE.BoxGeometry(1.8, height, 1.4), wall, [across, base + height / 2, depth]));
      const top = mesh(new THREE.ConeGeometry(1.5, 1.2, 4).rotateY(Math.PI / 4), roof);
      top.position.set(across, base + height + 0.55, depth);
      this.group.add(top);
      for (let i = 0.55; i < height - 0.2; i += 1.05) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.62), this.windows);
        pane.position.set(across, base + i, depth + 0.72);
        this.group.add(pane);
      }
    }

    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 22),
      new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms,
          radius: { value: radius },
          tint: { value: new THREE.Color(COLOUR.air) },
        },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 at, facing, eye;
          void main() {
            at = position;
            facing = normalize(normalMatrix * normal);
            vec4 seen = modelViewMatrix * vec4(position, 1.0);
            eye = normalize(-seen.xyz);
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: /* glsl */ `
          uniform float level, awake, time, radius, flash;
          uniform vec3 tint;
          varying vec3 at, facing, eye;
          void main() {
            float rim = pow(1.0 - abs(dot(facing, eye)), 2.2);
            // The line between air and water sits where the ledger says it does.
            float line = mix(radius, -radius * 0.55, level) + sin(at.x * 2.2 + time * 2.0) * 0.09;
            float air = smoothstep(-0.12, 0.12, at.y - line);
            float edge = smoothstep(0.28, 0.0, abs(at.y - line)) * step(0.01, level) * step(level, 0.995);
            vec3 colour = mix(vec3(0.02, 0.06, 0.16), tint, air * 0.85);
            float alpha = mix(0.62, 0.17 + flash * 0.35, air) + rim * 0.55 + edge * 0.6;
            colour = mix(colour * mix(0.4, 1.0, awake), tint, edge + rim * 0.5);
            gl_FragColor = vec4(colour, min(0.95, alpha));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    glass.renderOrder = 4;
    const shine = glow(0xffffff, 1.5, 0.5);
    shine.position.set(-radius * 0.45, radius * 0.55, radius * 0.7);
    this.group.add(glass, shine);

    // The rock each home was built on, set back so it never hides anything that moves.
    const height = this.group.position.y - radius * 0.8 - 3;
    const stack = mesh(
      roughen(new THREE.CylinderGeometry(radius * 0.72, radius * 1.15, height, 9, 5), 0.9, `stack-${name}`),
      rock,
      [0, -radius * 0.8 - height / 2, name === 'workshop' ? -11 : -5.5],
    );
    this.group.add(stack);
    // Rooms cut into the rock below each dome. Their lamps go out when the home above does.
    const face = name === 'workshop' ? -11 : -5.5;
    for (let i = 0; i < 9; i++) {
      const down = 2.4 + i * 1.9 + (i % 2) * 0.5;
      if (down > height - 4) break;
      const turn = Math.sin(i * 2.3 + radius) * 0.75;
      const out = THREE.MathUtils.lerp(radius * 0.72, radius * 1.15, down / height) + 0.55;
      const lit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.66, 0.5), this.windows);
      lit.position.set(Math.sin(turn) * out, -radius * 0.8 - down, face + Math.cos(turn) * out);
      lit.rotation.y = turn;
      this.group.add(lit);
    }
    fuse(this.group);
  }

  update(state: ReefView, delta: number, time: number): void {
    const { level, awake, flash } = this.uniforms;
    const air = balance(state.ledger, 'oxygen', this.name) / capacityOf(this.name);
    if (air > this.air) flash.value = 1;
    this.air = air;
    this.uniforms.time.value = time;
    level.value += (air - level.value) * (1 - Math.exp(-delta * 5));
    flash.value *= Math.exp(-delta * 2.5);
    const dark = this.name === 'workshop' ? !isOpen(state, 'workshop') : state.asleep[this.name];
    awake.value += (Number(!dark) - awake.value) * (1 - Math.exp(-delta * 2));
    this.windows.color.setHex(COLOUR.amber).multiplyScalar(0.12 + awake.value * (0.75 + air * 0.75));
    this.halo.material.opacity = awake.value * (0.1 + air * 0.26);
  }
}

export class Homes {
  readonly group = new THREE.Group();
  private readonly domes = HOMES.map((name) => new Dome(name));

  constructor() {
    this.group.add(...this.domes.map(({ group }) => group));
  }

  update(state: ReefView, delta: number, time: number): void {
    for (const dome of this.domes) dome.update(state, delta, time);
  }
}
