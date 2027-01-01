import { tideFamily, type Circle } from '@holobiont/rules';
import * as THREE from 'three';
import { COLOUR, NOISE, SCALE } from '../scene/kit';

const MAX_SHOALS = 16;
const flat = ({ x, y, r }: Circle) => new THREE.Vector3(x / SCALE, -y / SCALE, r / SCALE);
const { west, east } = tideFamily.coast.beds;

/** Shared by the sea and the fog, so light opens the fog exactly where it lands on the water. */
export const lightUniforms = {
  time: { value: 0 },
  pool: { value: new THREE.Vector3(0, -30, 6) },
  poolLight: { value: 0 },
};

export class Water {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    ...lightUniforms,
    shoals: { value: Array.from({ length: MAX_SHOALS }, () => new THREE.Vector3(0, 999, 0)) },
    beds: { value: [flat(west), flat(east)] },
    silt: { value: new THREE.Vector2(0, 0) },
    channels: { value: 0 },
    rain: { value: 0 },
    river: { value: 0 },
    fogColour: { value: new THREE.Color(COLOUR.fog) },
    town: { value: new THREE.Vector3() },
    lanterns: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  };

  constructor() {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 170, 110, 85).rotateX(-Math.PI / 2).translate(0, 0, -62),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SEA_VERTEX, fragmentShader: SEA }),
    );
    const fog = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 110).rotateX(-Math.PI / 2).translate(0, 4.2, -62),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: FOG_VERTEX,
        fragmentShader: FOG,
        transparent: true,
        depthWrite: false,
      }),
    );
    fog.renderOrder = 3;
    this.group.add(sea, fog);
  }

  setTide(shoals: readonly Circle[], silted: 'west' | 'east' | null, channels: boolean): void {
    this.uniforms.channels.value = Number(channels);
    this.uniforms.shoals.value.forEach((slot, i) => {
      const shoal = shoals[i];
      if (shoal) slot.copy(flat(shoal));
      else slot.set(0, 999, 0);
    });
    this.uniforms.silt.value.set(silted === 'west' ? 1 : 0, silted === 'east' ? 1 : 0);
  }

  /** How brown the river is running, from 0 to 1. */
  setRiver(brown: number): void {
    this.uniforms.river.value = brown;
  }

  /** What the water gives back: each district's windows, and the lantern on any boat that is out. */
  reflect(town: readonly number[], boats: readonly THREE.Object3D[]): void {
    this.uniforms.town.value.fromArray(town);
    boats.forEach(({ position, visible }, i) =>
      this.uniforms.lanterns.value[i]?.set(position.x, position.z, Number(visible)),
    );
  }

  setRain(rain: number): void {
    this.uniforms.rain.value = rain;
  }
}

const SEA_VERTEX = /* glsl */ `
  uniform float time;
  varying vec3 place;
  void main() {
    place = position;
    place.y += sin(place.x * 0.32 + time * 0.8) * 0.16 + sin(place.z * 0.45 - time * 1.05 + place.x * 0.12) * 0.2;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.0);
  }`;

const SEA = /* glsl */ `
  uniform float time, poolLight, rain, channels, river;
  uniform vec3 pool, fogColour, town, lanterns[2], shoals[${MAX_SHOALS}], beds[2];
  uniform vec2 silt;
  varying vec3 place;
  ${NOISE}

  float height(vec2 p) {
    return fbm(p * 0.42 + vec2(time * 0.10, time * 0.16)) + 0.45 * noise(p * 1.5 - vec2(time * 0.32, 0.0));
  }

  void main() {
    vec2 p = place.xz;
    float h = height(p);
    // Fine chop fades with distance, where it would only shimmer.
    float detail = smoothstep(-95.0, -15.0, place.z);
    vec2 slope = vec2(height(p + vec2(0.18, 0.0)) - h, height(p + vec2(0.0, 0.18)) - h) / 0.18;
    vec3 normal = normalize(vec3(-slope.x * 0.42, 1.8, -slope.y * 0.42));
    vec3 toEye = normalize(cameraPosition - place);

    vec3 colour = mix(vec3(0.004, 0.019, 0.028), vec3(0.014, 0.058, 0.07), smoothstep(0.25, 1.15, h));

    // The two deep channels read as darker, stiller water. A silted one turns brown.
    for (int i = 0; i < 2; i++) {
      float deep = 1.0 - smoothstep(beds[i].z * 0.55, beds[i].z * 1.3, distance(p, beds[i].xy) + (h - 0.5) * 2.2);
      float brown = i == 0 ? silt.x : silt.y;
      colour = mix(colour, mix(vec3(0.004, 0.012, 0.045), vec3(0.04, 0.029, 0.018) * (0.7 + 0.5 * h), brown), deep * 0.9 * channels);
    }

    // Soil from the river bank fans out from the shore to the western deep.
    float reach_out = clamp((place.z + 8.0) / (beds[0].y + 8.0), 0.0, 1.15);
    float middle = mix(-17.0, beds[0].x, reach_out) + (noise(p * 0.35 + time * 0.2) - 0.5) * 3.0;
    float plume = smoothstep(mix(4.0, 7.5, reach_out), 0.6, abs(p.x - middle)) * smoothstep(1.15, 0.8, reach_out) * smoothstep(-6.5, -9.5, place.z);
    colour = mix(colour, vec3(0.105, 0.062, 0.028) * (0.75 + 0.6 * h), plume * river * 0.9);

    // Moon and sky off the wave faces.
    float fresnel = pow(1.0 - max(dot(normal, toEye), 0.0), 4.0);
    colour += vec3(0.07, 0.13, 0.155) * fresnel;
    vec3 halfway = normalize(toEye + normalize(vec3(-0.35, 0.5, -0.75)));
    colour += vec3(0.55, 0.7, 0.74) * pow(max(dot(normal, halfway), 0.0), 160.0) * 0.06 * detail;
    // The moon's road, broken into pieces by the swell.
    float road = smoothstep(15.0, 1.0, abs(p.x + 13.0 + p.y * 0.2 + (h - 0.5) * 5.0));
    float glint = smoothstep(0.56, 0.9, noise(vec2(p.x * 0.75, p.y * 2.3 + time * 0.7)) * 0.55 + h * 0.42);
    colour += vec3(0.16, 0.21, 0.21) * road * glint * smoothstep(-6.0, -34.0, place.z);

    // Window light lies on the harbour in long broken strokes, and goes out when the windows do.
    float broken_up = smoothstep(0.42, 0.85, noise(vec2(p.x * 0.9, p.y * 5.2 + time * 1.1)));
    vec3 across = vec3(p.x + 8.6, p.x - 15.0, p.x + 21.5) + (h - 0.5) * 1.6;
    vec3 strokes = exp(-across * across * vec3(0.05, 0.07, 0.08)) * town;
    float shore = smoothstep(-15.0, -3.0, place.z);
    colour += vec3(0.3, 0.145, 0.042) * (strokes.x + strokes.y + strokes.z) * shore * shore * (0.18 + broken_up);
    for (int i = 0; i < 2; i++) {
      vec2 off = p - lanterns[i].xy - vec2(0.0, 1.6);
      float stroke = exp(-off.x * off.x * 0.9) * smoothstep(5.2, 0.0, abs(off.y)) * lanterns[i].z;
      colour += vec3(0.5, 0.26, 0.08) * stroke * (0.25 + 0.75 * broken_up);
    }

    // Foam breaks where the rocks are, out to the edge that will really ground a boat.
    for (int i = 0; i < ${MAX_SHOALS}; i++) {
      float edge = distance(p, shoals[i].xy) - shoals[i].z;
      if (edge > 1.6) continue;
      float lap = sin(edge * 2.6 + time * 1.5 + noise(p * 0.8) * 5.0) * 0.5 + 0.5;
      float ring = smoothstep(1.2, -0.3, edge) * smoothstep(-3.6, -0.4, edge);
      float broken = smoothstep(0.38, 0.72, noise(p * 1.7 + time * 0.25) * 0.65 + lap * 0.45);
      colour = mix(colour, vec3(0.33, 0.42, 0.42), ring * broken * 0.75);
      colour = mix(colour, vec3(0.02, 0.065, 0.065), smoothstep(0.3, -2.4, edge) * 0.35);
    }

    // The lamp on the water: a warm core and a cold green rim, broken up by the waves.
    float reach = distance(p, pool.xy) / pool.z;
    float lit = poolLight * (smoothstep(1.0, 0.1, reach) * 0.65 + smoothstep(0.55, 0.0, reach) * 0.75);
    float web = pow(1.0 - abs(noise(p * 0.95 + time * 0.35) - noise(p * 1.25 - time * 0.28)), 9.0);
    colour += lit * (vec3(0.035, 0.15, 0.13) + vec3(0.42, 0.31, 0.15) * smoothstep(0.7, 0.0, reach));
    colour += lit * web * vec3(0.42, 0.37, 0.22);

    // Each splash is a small ring that opens and fades.
    vec2 cell = floor(p * 1.1);
    float clock = time * 1.8 + hash(cell) * 9.0;
    vec2 centre = 0.3 + 0.4 * vec2(hash(cell + floor(clock)), hash(cell - floor(clock)));
    float spread = distance(fract(p * 1.1), centre) - fract(clock) * 0.26;
    colour += smoothstep(0.05, 0.0, abs(spread)) * (1.0 - fract(clock)) * rain * detail * 0.16;

    float haze = smoothstep(-34.0, -96.0, place.z);
    gl_FragColor = vec4(mix(colour, fogColour, haze * (1.0 - lit * 0.55)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const FOG_VERTEX = /* glsl */ `
  varying vec2 p;
  void main() {
    p = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const FOG = /* glsl */ `
  uniform float time, poolLight;
  uniform vec3 pool, fogColour;
  varying vec2 p;
  ${NOISE}
  void main() {
    float bank = fbm(p * 0.055 + vec2(time * 0.018, time * 0.007)) + 0.5 * fbm(p * 0.13 - vec2(time * 0.03, 0.0));
    float alpha = smoothstep(0.42, 1.0, bank) * smoothstep(-16.0, -50.0, p.y) * 0.8;
    float open = poolLight * smoothstep(1.25, 0.35, distance(p, pool.xy - vec2(0.0, 1.5)) / pool.z);
    alpha *= 1.0 - open;
    alpha *= smoothstep(-117.0, -96.0, p.y);
    gl_FragColor = vec4(fogColour * 2.4, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
