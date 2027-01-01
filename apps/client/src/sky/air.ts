import { tideFamily } from '@holobiont/rules';
import type { SkyView } from '@holobiont/simulation';
import * as THREE from 'three';
import { NOISE, SCALE, softDot } from '../scene/kit';

const law = tideFamily.sky;
const CEILING = law.ceiling / SCALE;
const LAYER = CEILING / law.layers;
const WISPS = 88;
const MOTES = 60;
const WIDE = 46;
const fraction = (n: number) => n - Math.floor(n);

/** The far sky: last light on the horizon, stars above it, and a floor of cloud below. */
export class FarSky {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    time: { value: 0 },
    west: { value: 0 },
    east: { value: 0 },
    flash: { value: 0 },
  };

  constructor() {
    const shared = {
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 p;
        void main() {
          p = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    };
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 190).translate(0, 40, -34),
      new THREE.ShaderMaterial({
        ...shared,
        depthWrite: false,
        fragmentShader: /* glsl */ `
          uniform float time, west, east, flash;
          varying vec2 p;
          ${NOISE}
          void main() {
            float up = clamp((p.y + 10.0) / 96.0, 0.0, 1.0);
            vec3 colour = mix(vec3(0.42, 0.17, 0.13), vec3(0.13, 0.07, 0.17), smoothstep(0.06, 0.42, up));
            colour = mix(colour, vec3(0.022, 0.024, 0.075), smoothstep(0.36, 0.9, up));
            vec2 cell = floor(p * 0.8);
            float star = step(0.972, hash(cell)) * smoothstep(0.17, 0.03, distance(fract(p * 0.8), vec2(0.5)));
            colour += vec3(0.75, 0.7, 0.85) * star * smoothstep(0.4, 0.75, up);
            // Long bars of cloud, lit from underneath by what is left of the day.
            float bar = fbm(vec2(p.x * 0.035 + time * 0.012, p.y * 0.17));
            float under = fbm(vec2(p.x * 0.035 + time * 0.012, p.y * 0.17 + 0.16));
            float thick = smoothstep(0.5, 0.74, bar);
            vec3 lit = mix(vec3(0.5, 0.23, 0.17), vec3(0.15, 0.11, 0.23), smoothstep(0.1, 0.7, up));
            colour = mix(colour, lit * (0.55 + 1.1 * smoothstep(0.0, 0.14, bar - under)), thick * 0.75);
            // Moonlight comes down in a shaft where the cloud has been drawn apart.
            float shaft = west * smoothstep(13.0, 3.0, abs(p.x + 17.0 - (60.0 - p.y) * 0.1))
                        + east * smoothstep(13.0, 3.0, abs(p.x - 17.0 - (60.0 - p.y) * 0.1));
            colour += vec3(0.26, 0.33, 0.42) * shaft * (0.7 + 0.3 * noise(vec2(p.x * 0.7, time * 0.4)));
            colour += vec3(0.2, 0.2, 0.32) * flash * smoothstep(0.2, 0.8, up);
            gl_FragColor = vec4(colour, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    wall.renderOrder = -2;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 26).translate(0, -3.5, 6),
      new THREE.ShaderMaterial({
        ...shared,
        transparent: true,
        depthWrite: false,
        fragmentShader: /* glsl */ `
          uniform float time, flash;
          varying vec2 p;
          ${NOISE}
          void main() {
            float swell = fbm(vec2(p.x * 0.09 + time * 0.05, p.y * 0.14 - time * 0.03));
            float top = 4.5 + 4.5 * fbm(vec2(p.x * 0.11 + time * 0.03, 3.0));
            float body = smoothstep(top, top - 5.0, p.y);
            vec3 colour = mix(vec3(0.07, 0.05, 0.12), vec3(0.46, 0.25, 0.24), smoothstep(-8.0, 8.0, p.y) * swell * 1.6);
            gl_FragColor = vec4(colour + flash * 0.1, body * (0.62 + 0.38 * swell));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    floor.renderOrder = 6;
    this.group.add(wall, floor);
  }

  update({ parted }: SkyView, flash: number, delta: number, time: number): void {
    const { uniforms } = this;
    const ease = 1 - Math.exp(-delta * 2.5);
    uniforms.time.value = time;
    uniforms.flash.value = flash;
    uniforms.west.value += (Number(parted?.side === 'west') - uniforms.west.value) * ease;
    uniforms.east.value += (Number(parted?.side === 'east') - uniforms.east.value) * ease;
  }
}

/** Long wisps that run with the wind in each layer, so the way each one blows can be seen at a glance. */
export class Wisps {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: softDot(),
      color: 0xffe3da,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
    }),
    WISPS,
  );
  private readonly ride = new Array<number>(law.layers).fill(0);

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  update({ winds }: SkyView, delta: number): void {
    const shape = new THREE.Object3D();
    const beatsPerSecond = 1000 / tideFamily.beatMs;
    winds.forEach((wind, layer) => {
      this.ride[layer] = (this.ride[layer] ?? 0) + (wind * beatsPerSecond * delta) / SCALE;
    });
    for (let i = 0; i < WISPS; i++) {
      const layer = i % law.layers;
      const along = fraction((fraction(i * 0.618) * WIDE * 2 + (this.ride[layer] ?? 0)) / (WIDE * 2));
      // Faster air draws its wisps out longer.
      const long = (2.2 + fraction(i * 0.37) * 3) * (0.5 + Math.abs(winds[layer] ?? 0) / 5);
      shape.position.set(
        along * WIDE * 2 - WIDE,
        (layer + 0.08 + fraction(i * 0.755) * 0.84) * LAYER,
        -6 + (i % 5),
      );
      shape.scale.set(long * 1.4, 0.34, 1);
      shape.updateMatrix();
      this.mesh.setMatrixAt(i, shape.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Sparks of warm air climbing one side of the sky. They answer within a beat, so their rhythm can be read by eye. */
export class WarmAir {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly strength = { west: 0, east: 0 };

  constructor() {
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'color'])
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MOTES * 6), 3));
    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: softDot(),
        size: 1.5,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  update({ warm }: SkyView, delta: number, time: number): void {
    const { position, color } = this.points.geometry.attributes as Record<
      'position' | 'color',
      THREE.BufferAttribute
    >;
    const { from, to, top } = law.warmAir;
    (['west', 'east'] as const).forEach((side, s) => {
      const goal = Math.min(1, warm[side]);
      this.strength[side] += (goal - this.strength[side]) * (1 - Math.exp(-delta * (goal > 0 ? 12 : 4)));
      for (let m = 0; m < MOTES; m++) {
        const i = s * MOTES + m;
        const climb = fraction(fraction(m * 0.618) + time * (0.28 + fraction(m * 0.31) * 0.2));
        const across = from + fraction(m * 0.754) * (to - from) + Math.sin(time * 2 + m) * 12;
        position.setXYZ(i, ((s === 0 ? -1 : 1) * across) / SCALE, (climb * top) / SCALE, 1.5);
        const bright = this.strength[side] * Math.sin(climb * Math.PI) * 0.95;
        color.setXYZ(i, bright, bright * 0.5, bright * 0.2);
      }
    });
    position.needsUpdate = color.needsUpdate = true;
  }
}
