import * as THREE from 'three';
import { COLOUR, NOISE, roughen } from '../scene/kit';
import { lightUniforms } from './water';

const MOON = new THREE.Vector3(0.07, -0.16, -1).normalize();

/** Night sky: a low moon behind slow cloud, and stars where the cloud is thin. */
export function buildSky(): THREE.Mesh {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(240, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        time: lightUniforms.time,
        moon: { value: MOON },
        fogColour: { value: new THREE.Color(COLOUR.fog) },
      },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 way;
        void main() {
          way = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform vec3 moon, fogColour;
        varying vec3 way;
        ${NOISE}
        void main() {
          // The sea stops short of the true horizon, so the sky starts where the sea ends.
          vec3 d = normalize(way / 240.0 + vec3(0.0, 0.33, 0.0));
          float up = max(d.y, 0.0);
          vec2 p = vec2(atan(d.x, -d.z), up) * vec2(2.2, 5.0);
          vec3 colour = mix(fogColour * 1.15, vec3(0.01, 0.026, 0.042), smoothstep(0.0, 0.5, up));
          float cloud = fbm(p * 4.2 + vec2(time * 0.02, 0.0));
          float thick = smoothstep(0.46, 0.82, cloud);
          vec2 cell = floor(p * 15.0);
          float star = step(0.965, hash(cell)) * smoothstep(0.16, 0.02, length((fract(p * 15.0) - 0.5) * vec2(2.27, 1.0)));
          colour += vec3(0.55, 0.62, 0.66) * star * (1.0 - thick) * smoothstep(0.04, 0.16, up);
          // This high in a tall view, perspective would draw the moon as an egg.
          vec3 off = (normalize(way) - moon) * vec3(1.0, 1.4, 1.4);
          float near = max(1.0 - dot(off, off) * 0.5, 0.0);
          float disc = smoothstep(0.99925, 0.9995, near);
          float seas = 0.82 + 0.25 * noise(p * 16.0);
          colour = mix(colour, vec3(0.78, 0.84, 0.8) * seas, disc * (1.0 - thick * 0.75));
          colour += vec3(0.16, 0.22, 0.23) * (pow(near, 420.0) * 1.1 + pow(near, 30.0) * 0.4) * (0.35 + thick);
          colour += vec3(0.012, 0.02, 0.024) * thick;
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = -3;
  sky.frustumCulled = false;
  return sky;
}

/** Far headlands with their feet in the mist, so the open sea has an end. */
export function buildHeadlands(): THREE.Group {
  const group = new THREE.Group();
  const stone = new THREE.ShaderMaterial({
    uniforms: { fogColour: { value: new THREE.Color(COLOUR.fog) } },
    vertexShader: /* glsl */ `
      varying vec3 place;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        place = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 fogColour;
      varying vec3 place;
      void main() {
        vec3 facing = normalize(cross(dFdx(place), dFdy(place)));
        float moonlit = max(dot(facing, normalize(vec3(-0.55, 0.7, -0.1))), 0.0);
        vec3 rock = vec3(0.008, 0.017, 0.023) + vec3(0.05, 0.085, 0.095) * moonlit;
        gl_FragColor = vec4(mix(fogColour, rock, smoothstep(0.5, 11.0, place.y)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  for (const [x, z, wide, tall] of [
    [-46, -118, 24, 27],
    [-27, -124, 15, 15],
    [14, -130, 13, 9],
    [44, -120, 26, 20],
    [62, -128, 24, 30],
  ] as const) {
    const cone = new THREE.ConeGeometry(wide, tall, 11, 6);
    const peak = new THREE.Mesh(roughen(cone, 2.1, `far/${x}`), stone);
    peak.position.set(x, tall * 0.42, z);
    group.add(peak);
  }
  return group;
}
