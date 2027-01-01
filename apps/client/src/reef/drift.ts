import { tideFamily } from '@holobiont/rules';
import type { Current } from '@holobiont/simulation';
import * as THREE from 'three';
import { SCALE, softDot } from '../scene/kit';

const SPECKS = 260;
const HALF = tideFamily.reef.current.halfWidth / SCALE;
const fraction = (n: number) => n - Math.floor(n);

/** The current in world units, for anything that is carried or bent by it. */
export interface Push {
  readonly from: THREE.Vector2;
  readonly way: THREE.Vector2;
  length: number;
  /** From 0 in still water to 1. It settles more slowly than it starts. */
  strength: number;
}

export const still = (): Push => ({
  from: new THREE.Vector2(),
  way: new THREE.Vector2(1, 0),
  length: 0,
  strength: 0,
});

export function follow(push: Push, current: Current | null, delta: number): void {
  const goal = current ? (current.strength === 'strong' ? 1 : 0.6) : 0;
  push.strength += (goal - push.strength) * (1 - Math.exp(-delta * (current ? 9 : 1.8)));
  if (!current) return;
  push.from.set(current.from.x, current.from.y).divideScalar(SCALE);
  push.way.set(current.to.x, current.to.y).divideScalar(SCALE).sub(push.from);
  push.length = push.way.length();
  push.way.normalize();
}

/** How hard the current pushes at one place, from 0 to 1. */
export function pushAt({ from, way, length, strength }: Push, x: number, y: number, reach = HALF): number {
  const [dx, dy] = [x - from.x, y - from.y];
  const along = dx * way.x + dy * way.y;
  if (along < 0 || along > length) return 0;
  return (
    strength * (1 - THREE.MathUtils.smoothstep(Math.abs(dy * way.x - dx * way.y), reach * 0.5, reach * 1.5))
  );
}

/** Specks hanging in the water. Whatever lies inside a current is carried along it, so the push can be seen. */
export class Snow {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly uniforms = {
    time: { value: 0 },
    from: { value: new THREE.Vector2() },
    way: { value: new THREE.Vector2(1, 0) },
    reach: { value: 0 },
    push: { value: 0 },
    wide: { value: HALF },
    murk: { value: 0 },
    spot: { value: softDot() },
    ratio: { value: 1 },
  };

  constructor() {
    const places = Array.from({ length: SPECKS }, (_, i) => [
      fraction(i * 0.618034) * 64 - 32,
      fraction(i * 0.754878) * 62,
      fraction(i * 0.569841) * 12 - 7,
    ]).flat();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float time, reach, push, wide, ratio;
          uniform vec2 from, way;
          varying float shade;
          void main() {
            vec3 place = position;
            place.y = mod(place.y - time * 0.35, 62.0);
            place.x += sin(time * 0.25 + position.y) * 0.9;
            vec2 off = place.xy - from;
            float along = dot(off, way);
            float aside = abs(dot(off, vec2(-way.y, way.x)));
            float inside = (1.0 - smoothstep(wide * 0.5, wide * 1.5, aside)) * step(0.0, along) * step(along, reach);
            float carried = mod(along + time * 15.0, max(reach, 0.1));
            place.xy += way * (carried - along) * inside * push;
            shade = 0.24 + 0.2 * fract(position.x * 3.7) + inside * push * 0.5;
            vec4 seen = modelViewMatrix * vec4(place, 1.0);
            gl_Position = projectionMatrix * seen;
            gl_PointSize = (0.34 + 0.4 * fract(position.x * 7.1)) * projectionMatrix[1][1] * ratio / -seen.z;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D spot;
          uniform float murk;
          varying float shade;
          void main() {
            vec3 colour = mix(vec3(0.5, 0.78, 0.8), vec3(0.5, 0.34, 0.2), murk);
            gl_FragColor = vec4(colour, texture2D(spot, gl_PointCoord).a * shade);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.onBeforeRender = (renderer) => {
      this.uniforms.ratio.value = renderer.domElement.height / 2;
    };
  }

  update(push: Push, murk: number, time: number): void {
    const { uniforms } = this;
    uniforms.from.value.copy(push.from);
    uniforms.way.value.copy(push.way);
    uniforms.reach.value = push.length;
    uniforms.push.value = push.strength;
    uniforms.murk.value = murk;
    uniforms.time.value = time;
  }
}
