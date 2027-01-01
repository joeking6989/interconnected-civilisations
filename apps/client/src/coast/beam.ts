import * as THREE from 'three';
import { COLOUR, glow } from '../scene/kit';
import { lightUniforms } from './water';

const SIDES = 40;

/** The shaft of light from the lens to the water. */
export class Beam {
  readonly group = new THREE.Group();
  private readonly shaft: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly corona = glow(COLOUR.lamp, 5, 0.9);
  private readonly landing = new THREE.Vector3(0, 0, -30);
  private strength = 0;
  private radius = 6;

  constructor(private readonly lens: THREE.Vector3) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SIDES * 2 * 3), 3));
    geometry.setAttribute(
      'along',
      new THREE.BufferAttribute(
        Float32Array.from({ length: SIDES * 2 }, (_, i) => i % 2),
        1,
      ),
    );
    geometry.setIndex(
      Array.from({ length: SIDES }, (_, i) => {
        const [a, b, c, d] = [i * 2, i * 2 + 1, ((i + 1) % SIDES) * 2, ((i + 1) % SIDES) * 2 + 1];
        return [a, b, c, b, d, c];
      }).flat(),
    );
    this.shaft = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { strength: { value: 0 }, colour: { value: new THREE.Color(COLOUR.lamp) } },
        vertexShader: /* glsl */ `
          attribute float along;
          varying float t;
          void main() {
            t = along;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float strength;
          uniform vec3 colour;
          varying float t;
          void main() {
            gl_FragColor = vec4(colour, strength * (0.075 + 0.36 * pow(1.0 - t, 1.8)));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shaft.frustumCulled = false;
    this.shaft.renderOrder = 4;
    this.corona.position.copy(lens);
    this.group.add(this.shaft, this.corona);
  }

  /** The corona warms with the lens, so heat can be read on the tower and not only on the gauge. */
  update(delta: number, landing: THREE.Vector3, radius: number, shining: boolean, heat: number): void {
    const ease = 1 - Math.exp(-delta * 18);
    this.landing.lerp(landing, ease);
    this.radius += (radius - this.radius) * ease;
    this.strength += ((shining ? 1 : 0) - this.strength) * (1 - Math.exp(-delta * (shining ? 20 : 9)));

    const across = new THREE.Vector3().subVectors(this.landing, this.lens).setY(0).normalize();
    const side = new THREE.Vector3(-across.z, 0, across.x);
    const positions = this.shaft.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < SIDES; i++) {
      const angle = (i / SIDES) * Math.PI * 2;
      const [u, v] = [Math.cos(angle), Math.sin(angle)];
      positions.setXYZ(
        i * 2,
        this.lens.x + side.x * u * 0.5,
        this.lens.y + v * 0.5,
        this.lens.z + side.z * u * 0.5,
      );
      const wide = this.radius * 0.6;
      positions.setXYZ(i * 2 + 1, this.landing.x + u * wide, 0.1, this.landing.z + v * wide);
    }
    positions.needsUpdate = true;

    (this.shaft.material.uniforms.strength as THREE.IUniform<number>).value = this.strength;
    this.shaft.visible = this.strength > 0.01;
    this.corona.material.opacity = 0.35 + this.strength * 0.6;
    this.corona.material.color.set(COLOUR.lamp).lerp(new THREE.Color(0xff5a24), heat * 0.75);
    this.corona.scale.setScalar(3.4 + this.strength * 3.6);
    lightUniforms.pool.value.set(this.landing.x, this.landing.z, this.radius);
    lightUniforms.poolLight.value = this.strength;
  }
}
