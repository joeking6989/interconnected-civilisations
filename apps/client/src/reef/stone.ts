import * as THREE from 'three';
import { matte, NOISE } from '../scene/kit';

/** Shared by everything the daylight ripples over. */
export const caustic = { time: { value: 0 }, murk: { value: 0 } };

/**
 * Reef rock: banded, crusted on its upper faces, and crossed by rippling daylight that fades with depth and goes out in
 * brown water.
 */
export function reefStone(colour: number, crust = 1): THREE.MeshStandardMaterial {
  const material = matte(colour, { roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, caustic, { crust: { value: crust } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 stonePlace;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nstonePlace = (modelMatrix * vec4(position, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 stonePlace;
        uniform float time, murk, crust;
        ${NOISE}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        vec3 upright = normalize(cross(dFdx(stonePlace), dFdy(stonePlace)));
        float wander = fbm(stonePlace.xy * 0.32 + stonePlace.z * 0.21);
        float band = sin(stonePlace.y * 1.25 + wander * 7.0) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.62 + 0.5 * band * wander + 0.3 * noise(stonePlace.xy * 1.9);
        float growth = smoothstep(0.46, 0.72, fbm(stonePlace.xy * 0.55 + stonePlace.z * 0.4 + 11.0));
        vec3 living = mix(vec3(0.19, 0.3, 0.2), vec3(0.42, 0.16, 0.24), noise(stonePlace.xy * 0.34 + 5.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, living, growth * crust * (0.45 + 0.4 * max(upright.y, 0.0)));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        vec2 ripple = stonePlace.xy * 0.42 + stonePlace.zz * vec2(0.3, 0.2);
        float web = pow(1.0 - abs(noise(ripple + time * 0.22) - noise(ripple * 1.3 - time * 0.17)), 11.0);
        float depth = smoothstep(4.0, 58.0, stonePlace.y);
        totalEmissiveRadiance += vec3(0.1, 0.3, 0.29) * web * depth * depth * (1.0 - murk * 0.85);`,
      );
  };
  return material;
}
