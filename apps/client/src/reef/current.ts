import { tideFamily } from '@holobiont/rules';
import type { Current } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, NOISE, SCALE, upright } from '../scene/kit';

const HALF = tideFamily.reef.current.halfWidth / SCALE;

/** Moving water, drawn exactly as wide and as long as the push it gives. */
export class CurrentView {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    time: { value: 0 },
    flow: { value: 0 },
    length: { value: 10 },
    colour: { value: new THREE.Color(COLOUR.air) },
  };
  private readonly head: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    const stream = new THREE.Mesh(
      new THREE.PlaneGeometry(1, HALF * 2).translate(0.5, 0, 0),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          uniform float length;
          varying vec2 at;
          void main() {
            at = vec2(uv.x * length, uv.y * 2.0 - 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * length, position.y, position.z, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time, flow, length;
          uniform vec3 colour;
          varying vec2 at;
          ${NOISE}
          void main() {
            float side = 1.0 - at.y * at.y;
            float ends = smoothstep(0.0, 2.0, at.x) * smoothstep(length, length - 3.0, at.x);
            float streak = noise(vec2(at.x * 0.42 - time * 9.0, at.y * 7.0 + 4.0));
            float lines = smoothstep(0.5, 0.78, streak) * flow;
            float body = 0.1 + 0.16 * flow;
            gl_FragColor = vec4(colour, side * ends * (body + lines * 0.62));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    stream.renderOrder = 6;
    const arrow = new THREE.Shape([
      new THREE.Vector2(1.9, 0),
      new THREE.Vector2(-0.8, 1.5),
      new THREE.Vector2(-0.2, 0),
      new THREE.Vector2(-0.8, -1.5),
    ]);
    this.head = new THREE.Mesh(
      new THREE.ShapeGeometry(arrow),
      new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, side: THREE.DoubleSide }),
    );
    this.head.renderOrder = 7;
    this.group.add(stream, this.head);
    this.group.visible = false;
  }

  /** `flowing` is false while the pump rests, so the hand is still answered but nothing claims to move. */
  update(current: Current | null, flowing: boolean, delta: number, time: number): void {
    this.group.visible = current !== null;
    if (!current) {
      this.uniforms.flow.value = 0;
      return;
    }
    const { from, to, strength } = current;
    const colour = strength === 'strong' ? COLOUR.ember : COLOUR.air;
    const { flow, length } = this.uniforms;
    this.group.position.copy(upright(from, 0.6));
    this.group.rotation.z = Math.atan2(to.y - from.y, to.x - from.x);
    length.value = Math.hypot(to.x - from.x, to.y - from.y) / SCALE;
    flow.value += (Number(flowing) - flow.value) * (1 - Math.exp(-delta * 16));
    this.uniforms.time.value = time;
    this.uniforms.colour.value.setHex(colour);
    this.head.position.x = length.value;
    this.head.material.color.setHex(colour);
    this.head.material.opacity = 0.35 + 0.55 * flow.value;
  }
}
