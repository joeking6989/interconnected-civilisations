import { tideFamily } from '@holobiont/rules';
import { halfWidth, type LeafView } from '@holobiont/simulation';
import * as THREE from 'three';
import { NOISE, SCALE } from '../scene/kit';

const { stem, tip } = tideFamily.leaf.blade;
const ROWS = 44;
const COLUMNS = 16;
const MOST_HOLES = 3;

/** The blade, cut to exactly the outline the rules use. `uv.x` runs from -1 at one edge to 1 at the other. */
function outline(): THREE.BufferGeometry {
  const places: number[] = [];
  const across: number[] = [];
  const faces: number[] = [];
  for (let row = 0; row <= ROWS; row++) {
    const y = Math.round(stem + ((tip - stem) * row) / ROWS);
    for (let column = 0; column <= COLUMNS; column++) {
      const u = (column / COLUMNS) * 2 - 1;
      places.push((u * halfWidth(y)) / SCALE, y / SCALE, 0);
      across.push(u, row / ROWS);
      if (row === ROWS || column === COLUMNS) continue;
      const at = row * (COLUMNS + 1) + column;
      faces.push(at, at + 1, at + COLUMNS + 1, at + 1, at + COLUMNS + 2, at + COLUMNS + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(across, 2));
  geometry.setIndex(faces);
  return geometry;
}

export class Blade {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly uniforms = {
    time: { value: 0 },
    curl: { value: 0 },
    light: { value: 0 },
    holes: { value: Array.from({ length: MOST_HOLES }, () => new THREE.Vector3(0, -99, 0)) },
  };

  constructor() {
    this.mesh = new THREE.Mesh(
      outline(),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          uniform float curl;
          varying vec2 at, p;
          varying float lift;
          void main() {
            at = uv;
            p = position.xy;
            float edge = pow(abs(uv.x), 4.0);
            lift = edge * (0.5 + curl * 3.4) - (1.0 - abs(uv.x)) * 0.4;
            vec3 place = position + vec3(-uv.x * edge * curl * 1.3, 0.0, lift);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time, curl, light;
          uniform vec3 holes[${MOST_HOLES}];
          varying vec2 at, p;
          varying float lift;
          ${NOISE}
          void main() {
            float eaten = 9.0;
            for (int i = 0; i < ${MOST_HOLES}; i++) {
              float ragged = holes[i].z * (0.94 + 0.14 * noise(p * 2.4 + float(i) * 7.0));
              eaten = min(eaten, distance(p, holes[i].xy) - ragged);
            }
            if (eaten < 0.0) discard;
            // One rib up the middle, and side veins that leave it at a slant and bow towards the tip.
            float side = abs(p.x);
            float rib = smoothstep(0.5, 0.06, side);
            float slant = (p.y - side * 0.62 + side * side * 0.012) * 0.3;
            float vein = smoothstep(0.1, 0.015, abs(fract(slant) - 0.5)) * smoothstep(1.0, 0.55, abs(at.x));
            float net = smoothstep(0.35, 0.8, noise(p * 2.1)) * 0.1;
            vec3 flesh = mix(vec3(0.045, 0.16, 0.055), vec3(0.14, 0.34, 0.07), 0.45 + 0.55 * noise(p * 0.22));
            flesh = mix(flesh, vec3(0.34, 0.37, 0.09), smoothstep(0.72, 1.0, abs(at.x)) * 0.55);
            vec3 colour = flesh * (0.5 + 0.5 * smoothstep(-0.4, 3.0, lift));
            colour += vec3(0.17, 0.27, 0.09) * (rib * 0.85 + vein * 0.42 + net);
            // Light from far off soaks through the leaf and shows up every vein.
            colour *= 1.0 + light * (0.75 + 0.5 * vein);
            colour += vec3(0.28, 0.2, 0.05) * light * 0.35;
            colour = mix(vec3(0.13, 0.075, 0.03), colour, smoothstep(0.02, 0.32, eaten));
            gl_FragColor = vec4(colour, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
  }

  update({ holes, curled, sunlit }: LeafView, delta: number, time: number): void {
    const { uniforms } = this;
    uniforms.time.value = time;
    uniforms.curl.value += (Number(curled > 0) - uniforms.curl.value) * (1 - Math.exp(-delta * 6));
    uniforms.light.value +=
      (Math.min(1, sunlit) - uniforms.light.value) * (1 - Math.exp(-delta * (sunlit ? 9 : 1.6)));
    uniforms.holes.value.forEach((hole, i) => {
      const one = holes[i];
      if (one) hole.set(one.x / SCALE, one.y / SCALE, one.r / SCALE);
      else hole.set(0, -99, 0);
    });
  }
}

/** The garden far below and the lamp far away, both too big and too blurred to make out. */
export function buildBeyond(): { mesh: THREE.Mesh; update(state: LeafView, time: number): void } {
  const uniforms = { time: { value: 0 }, light: { value: 0 }, rain: { value: 0 } };
  const mesh = new THREE.Mesh(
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
        uniform float time, light;
        varying vec2 p;
        ${NOISE}
        void main() {
          vec3 colour = mix(vec3(0.008, 0.028, 0.03), vec3(0.03, 0.085, 0.06), fbm(p * 0.05 + 3.0));
          for (int i = 0; i < 9; i++) {
            float n = float(i);
            vec2 at = vec2(hash(vec2(n, 2.0)) * 84.0 - 42.0, hash(vec2(n, 5.0)) * 92.0 - 6.0);
            at += vec2(sin(time * 0.09 + n), cos(time * 0.07 + n * 2.0)) * 2.4;
            float big = 3.5 + hash(vec2(n, 8.0)) * 6.0;
            float disc = smoothstep(big, big * 0.86, distance(p, at));
            vec3 tint = mix(vec3(0.1, 0.26, 0.16), vec3(0.5, 0.33, 0.11), step(0.6, hash(vec2(n, 11.0))));
            colour += tint * disc * 0.16;
          }
          colour += vec3(0.5, 0.38, 0.17) * light * smoothstep(70.0, 0.0, distance(p, vec2(34.0, 74.0)));
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.renderOrder = -2;
  return {
    mesh,
    update({ sunlit }, time) {
      uniforms.time.value = time;
      uniforms.light.value += (Math.min(1, sunlit) - uniforms.light.value) * 0.08;
    },
  };
}
