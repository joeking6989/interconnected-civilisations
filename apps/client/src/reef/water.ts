import { tideFamily } from '@holobiont/rules';
import { BEDS, type ReefView } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, NOISE, SCALE } from '../scene/kit';
import { caustic } from './stone';

const SURFACE = 64;

/** The open water behind everything: dark below, day above. `murk` is how brown the river has turned it. */
function backdrop(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 190).translate(0, 40, -34),
    new THREE.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 p;
        void main() {
          p = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time, murk;
        varying vec2 p;
        ${NOISE}
        void main() {
          float up = smoothstep(-6.0, 86.0, p.y);
          vec3 colour = mix(vec3(0.007, 0.012, 0.045), vec3(0.02, 0.09, 0.17), smoothstep(0.0, 0.62, up));
          colour = mix(colour, vec3(0.09, 0.36, 0.42), smoothstep(0.55, 1.0, up));
          // Daylight slants down in broad slow curtains and gives out long before the floor.
          float slant = p.x + (90.0 - p.y) * 0.22;
          float rays = noise(vec2(slant * 0.13 + time * 0.05, 3.0)) * noise(vec2(slant * 0.31 - time * 0.08, 9.0));
          colour += vec3(0.07, 0.2, 0.2) * smoothstep(0.25, 0.7, rays) * up * up;
          // Far ridges, only a little darker than the water in front of them.
          float ridge = 9.0 + 15.0 * noise(vec2(p.x * 0.06, 2.0)) + 4.0 * noise(vec2(p.x * 0.21, 5.0));
          colour *= mix(0.55, 1.0, smoothstep(ridge - 1.2, ridge + 1.2, p.y));
          // A forest of tall kelp stands between the ridges and the town, swaying as one.
          float sway = sin(time * 0.35 + p.x * 0.11) * p.y * 0.03;
          float stalk = p.x + sway + sin(p.y * 0.34 + floor(p.x * 0.42) * 2.1) * 0.5;
          float clump = smoothstep(0.42, 0.66, noise(vec2(p.x * 0.085, 7.0)));
          float top = 16.0 + 30.0 * noise(vec2(floor(stalk * 0.9) * 0.73, 1.0));
          float leaf = 0.2 + 0.16 * abs(sin(p.y * 1.3 + floor(stalk * 0.9) * 1.7));
          float stand = smoothstep(leaf + 0.07, leaf - 0.07, abs(fract(stalk * 0.9) - 0.5)) * smoothstep(top, top - 9.0, p.y);
          colour *= 1.0 - 0.36 * stand * clump;
          // The river comes in from the west and hangs in the water before it settles.
          float cloud = fbm(vec2(p.x * 0.05 - time * 0.05, p.y * 0.06 + time * 0.07));
          float spread = smoothstep(26.0, -26.0, p.x + (cloud - 0.5) * 34.0);
          colour = mix(colour, vec3(0.13, 0.078, 0.036) * (0.5 + up), murk * spread * (0.55 + 0.45 * cloud));
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  wall.renderOrder = -2;
  return wall;
}

/** Light falling on one kelp bed. It answers within a fraction of a beat, so its rhythm can be read by eye. */
class Shaft {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly light = { value: 0 };

  constructor({ x, y, r }: { x: number; y: number; r: number }, time: THREE.IUniform<number>) {
    const [centre, floor, half] = [x / SCALE, (y - r) / SCALE, r / SCALE];
    const lean = 5;
    const geometry = new THREE.BufferGeometry();
    const corners = [
      [centre - half * 0.62 - lean, SURFACE + 6],
      [centre + half * 0.62 - lean, SURFACE + 6],
      [centre - half * 1.15, floor],
      [centre + half * 1.15, floor],
    ];
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        corners.flatMap(([a = 0, b = 0]) => [a, b, -1.5]),
        3,
      ),
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { time, light: this.light },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 at;
          void main() {
            at = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time, light;
          varying vec2 at;
          ${NOISE}
          void main() {
            float edge = smoothstep(0.0, 0.3, at.x) * smoothstep(1.0, 0.7, at.x);
            float streaks = 0.55 + 0.6 * noise(vec2(at.x * 9.0 + time * 0.2, at.y * 0.7));
            float ends = smoothstep(1.0, 0.8, at.y) * smoothstep(0.0, 0.12, at.y);
            gl_FragColor = vec4(vec3(1.0, 0.86, 0.5), light * edge * streaks * ends * mix(0.62, 0.34, at.y));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.renderOrder = 2;
  }

  update(light: number, delta: number): void {
    const goal = Math.min(1.6, light);
    this.light.value += (goal - this.light.value) * (1 - Math.exp(-delta * 14));
    this.mesh.visible = this.light.value > 0.01;
  }
}

export class ReefWater {
  readonly group = new THREE.Group();
  private readonly time = caustic.time;
  private readonly murk = caustic.murk;
  private readonly shafts = BEDS.map((bed) => new Shaft(tideFamily.reef.beds[bed], this.time));

  constructor() {
    this.group.add(backdrop({ time: this.time, murk: this.murk }), ...this.shafts.map(({ mesh }) => mesh));
  }

  /** How brown the water is, from 0 to 1. */
  get brown(): number {
    return this.murk.value;
  }

  update(state: ReefView, delta: number, time: number): void {
    this.time.value = time;
    const rate = state.murky ? 1.4 : 0.22;
    this.murk.value += (Number(state.murky) - this.murk.value) * (1 - Math.exp(-delta * rate));
    this.shafts.forEach((shaft, i) => shaft.update(state.shining[BEDS[i] as (typeof BEDS)[number]], delta));
  }
}

export const REEF_FOG = new THREE.Fog(COLOUR.deep, 92, 190);
