import * as THREE from 'three';
import { softDot } from '../scene/kit';

const PUFFS = 7;
const LIFE = 5.5;

export interface Chimney {
  readonly at: readonly [number, number, number];
  /** How strongly it is smoking, from 0 to 1. */
  strength: number;
}

/** Hearth smoke over houses that are warm, and steam off a lens that is close to its limit. */
export class Smoke {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(private readonly chimneys: readonly Chimney[]) {
    const count = chimneys.length * PUFFS;
    const geometry = new THREE.BufferGeometry();
    const put = (name: string, size: number) =>
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
    put('position', 3);
    put('age', 1);
    put('strength', 1);
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { spot: { value: softDot() }, ratio: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          attribute float age, strength;
          uniform float ratio;
          varying float shade;
          void main() {
            shade = strength * smoothstep(0.0, 0.12, age) * (1.0 - age) * 0.34;
            vec4 seen = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * seen;
            gl_PointSize = (0.9 + age * 3.2) * projectionMatrix[1][1] * ratio / -seen.z;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D spot;
          varying float shade;
          void main() {
            gl_FragColor = vec4(vec3(0.42, 0.49, 0.5), texture2D(spot, gl_PointCoord).a * shade);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.onBeforeRender = (renderer) => {
      (this.points.material.uniforms.ratio as THREE.IUniform<number>).value = renderer.domElement.height / 2;
    };
  }

  update(time: number): void {
    const { position, age, strength } = this.points.geometry.attributes as Record<
      'position' | 'age' | 'strength',
      THREE.BufferAttribute
    >;
    this.chimneys.forEach(({ at: [x, y, z], strength: warm }, c) => {
      for (let p = 0; p < PUFFS; p++) {
        const i = c * PUFFS + p;
        const t = (time / LIFE + p / PUFFS + c * 0.37) % 1;
        const sway = Math.sin(time * 0.7 + p * 2.1 + c) * 0.35 * t;
        position.setXYZ(i, x + t * t * 3.1 + sway, y + t * 3.9, z + t * 0.7);
        age.setX(i, t);
        strength.setX(i, warm);
      }
    });
    for (const attribute of [position, age, strength]) attribute.needsUpdate = true;
  }
}
