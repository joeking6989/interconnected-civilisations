import { tideFamily, type BedName } from '@holobiont/rules';
import { balance, stream, type ReefView } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, matte, mesh, roughen, SCALE, softDot } from '../scene/kit';

const FRONDS = 22;
const MOTES = 70;
/** Silt that hides a bed completely. */
const BURIED = tideFamily.reef.lessonSilt;

/** One kelp bed: fronds that brighten in the light, and the silt that smothers them. */
export class KelpBed {
  readonly group = new THREE.Group();
  private readonly uniforms = { time: { value: 0 }, light: { value: 0 }, silt: { value: 0 } };
  private readonly mound: THREE.Mesh;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;

  constructor(private readonly bed: BedName) {
    const { x, y, r } = tideFamily.reef.beds[bed];
    const reach = r / SCALE;
    this.group.position.set(x / SCALE, (y - r) / SCALE, 0);
    const draw = stream('kelp', bed);

    const fronds = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.3, 1, 1, 9).translate(0, 0.5, 0),
      new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, colour: { value: new THREE.Color(COLOUR.kelp) } },
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          uniform float time, silt;
          varying vec2 at;
          varying float shade;
          void main() {
            at = uv;
            vec4 base = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            vec4 place = instanceMatrix * vec4(position, 1.0);
            float bend = uv.y * uv.y;
            place.x += sin(time * 0.9 + base.x * 1.7 + uv.y * 2.4) * bend * 0.95;
            place.z += cos(time * 0.7 + base.x * 2.3) * bend * 0.5;
            place.y -= bend * silt * 3.2;
            shade = 0.72 + 0.28 * sin(base.x * 5.0 + base.z * 3.0);
            gl_Position = projectionMatrix * modelViewMatrix * place;
          }`,
        fragmentShader: /* glsl */ `
          uniform float light, silt;
          uniform vec3 colour;
          varying vec2 at;
          varying float shade;
          void main() {
            float across = abs(at.x - 0.5) * 2.0;
            float width = 0.95 * sqrt(1.0 - at.y) + 0.1 * sin(at.y * 15.0) - 0.06;
            if (across > width) discard;
            float rib = smoothstep(0.16, 0.0, across) * 0.35;
            vec3 leaf = colour * shade * (0.16 + 0.34 * at.y + rib) * (1.0 + light * 2.4);
            leaf += vec3(0.35, 0.3, 0.08) * light * at.y;
            gl_FragColor = vec4(mix(leaf, vec3(0.09, 0.062, 0.038), silt * 0.86), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      FRONDS,
    );
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < FRONDS; i++) {
      const across = (i / (FRONDS - 1) - 0.5) * 2 * reach * 0.92 + draw(-30, 30) / 100;
      const height = reach * (1.35 + draw(0, 75) / 100) * (1 - Math.abs(across / reach) * 0.35);
      matrix.compose(
        new THREE.Vector3(across, 0, draw(-220, 120) / 100),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), draw(-70, 70) / 100),
        new THREE.Vector3(1, height, 1),
      );
      fronds.setMatrixAt(i, matrix);
    }
    fronds.frustumCulled = false;

    this.mound = mesh(roughen(new THREE.SphereGeometry(1, 12, 7), 0.12, `mound-${bed}`), matte(COLOUR.silt));
    const spots = Array.from({ length: MOTES }, () => [
      (draw(-100, 100) / 100) * reach * 1.1,
      (draw(0, 100) / 100) * reach * 1.7,
      draw(-150, 220) / 100,
    ]).flat();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    this.motes = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: softDot(),
        color: 0x9a7650,
        size: 4.2,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.motes.renderOrder = 3;
    this.group.add(fronds, this.mound, this.motes);
  }

  update(state: ReefView, delta: number, time: number): void {
    const { light, silt } = this.uniforms;
    const buried = Math.min(1, balance(state.ledger, 'soil', `silt-${this.bed}`) / BURIED);
    this.uniforms.time.value = time;
    const lit = Math.min(1, state.shining[this.bed]) * (1 - buried);
    light.value += (lit - light.value) * (1 - Math.exp(-delta * 9));
    // Even a little silt should be seen, so the look starts a good way in.
    const shown = buried === 0 ? 0 : 0.35 + 0.65 * buried;
    silt.value += (shown - silt.value) * (1 - Math.exp(-delta * 4));
    const reach = tideFamily.reef.beds[this.bed].r / SCALE;
    this.mound.visible = silt.value > 0.03;
    this.mound.scale.set(reach * 1.15, silt.value * 2.6, 2.4);
    this.motes.visible = silt.value > 0.03;
    this.motes.material.opacity = silt.value * 0.42;
    this.motes.position.set(Math.sin(time * 0.4) * 0.5, Math.sin(time * 0.6) * 0.3, 0);
  }
}
