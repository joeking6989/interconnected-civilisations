import * as THREE from 'three';

const DROPS = 900;

/** Rain over the coast. Its density follows the rain the simulation says is falling, and nothing else. */
export class Rain {
  readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  amount = 0;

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
        uniforms: { time: { value: 0 }, amount: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute float end;
          uniform float time;
          void main() {
            float fall = fract(position.y - time * 1.15);
            vec3 drop = vec3(position.x + fall * 2.5, fall * 32.0 + end * 1.5, position.z);
            drop.x += end * 0.12;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(drop, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float amount;
          void main() { gl_FragColor = vec4(0.68, 0.82, 0.86, amount * 0.42); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 5;
  }

  update(raining: number, delta: number, time: number): void {
    this.amount += (Math.min(1, raining) - this.amount) * (1 - Math.exp(-delta * 5));
    const { uniforms } = this.lines.material;
    (uniforms.time as THREE.IUniform<number>).value = time;
    (uniforms.amount as THREE.IUniform<number>).value = this.amount;
    this.lines.visible = this.amount > 0.02;
  }
}
