import type { Catchment } from '@holobiont/simulation';
import * as THREE from 'three';

const DROPS = 900;

/** Rain over each side of the coast. Its density follows the rain the simulation says is falling, and nothing else. */
export class Rain {
  readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  amount = 0;
  private readonly sides = new THREE.Vector2();

  constructor() {
    const start: number[] = [];
    const end: number[] = [];
    for (let i = 0; i < DROPS; i++) {
      const x = ((i * 0.618034) % 1) * 76 - 38;
      const z = ((i * 0.754878) % 1) * 62 - 50;
      const offset = (i * 0.569841) % 1;
      start.push(x, offset, z, x, offset, z);
      end.push(0, 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(start, 3));
    geometry.setAttribute('end', new THREE.Float32BufferAttribute(end, 1));
    this.lines = new THREE.LineSegments(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, sides: { value: this.sides } },
        vertexShader: /* glsl */ `
          attribute float end;
          uniform float time;
          uniform vec2 sides;
          varying float amount;
          void main() {
            amount = mix(sides.x, sides.y, smoothstep(-7.0, 7.0, position.x));
            float fall = fract(position.y - time * 1.15);
            vec3 drop = vec3(position.x + fall * 2.5, fall * 32.0 + end * 1.5, position.z);
            drop.x += end * 0.12;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(drop, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying float amount;
          void main() { gl_FragColor = vec4(0.68, 0.82, 0.86, amount * 0.42); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 5;
  }

  update(raining: Readonly<Record<Catchment, number>>, delta: number, time: number): void {
    const ease = 1 - Math.exp(-delta * 5);
    this.sides.x += (Math.min(1, raining.west) - this.sides.x) * ease;
    this.sides.y += (Math.min(1, raining.east) - this.sides.y) * ease;
    this.amount = Math.max(this.sides.x, this.sides.y);
    (this.lines.material.uniforms.time as THREE.IUniform<number>).value = time;
    this.lines.visible = this.amount > 0.02;
  }
}
