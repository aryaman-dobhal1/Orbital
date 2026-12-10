"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { atmosphereFragment, atmosphereVertex, cloudsFragment, earthFragment, earthVertex } from "./earth-shaders";
import { cinematic, earthGroup, frame, sunDirection } from "./shared";
import { useStore } from "@/state/store";

/** 4k day, night and cloud maps on large high-DPR screens, 2k elsewhere and in low-quality mode. */
function textureSet(low: boolean) {
  const w = typeof window !== "undefined" ? Math.max(window.innerWidth, window.innerHeight) * Math.min(2, window.devicePixelRatio || 1) : 0;
  const r = !low && w >= 1200 ? "4k" : "2k";
  return { day: `/textures/day-${r}.webp`, night: `/textures/night-${r}.webp`, normal: "/textures/normal-2k.webp", spec: "/textures/specular-2k.webp", clouds: `/textures/clouds-${r}.webp` };
}

const gridVertex = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vPos = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Latitude/longitude graticule every 15°, the equator and prime meridian brighter, fading at the limb.
const gridFragment = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormalW;
varying vec3 vPosW;
uniform float uOpacity;
void main() {
  vec3 p = normalize(vPos);
  float lat = degrees(asin(clamp(p.y, -1.0, 1.0)));
  float lon = degrees(atan(p.z, -p.x)) - 180.0;
  float fl = abs(fract(lat / 15.0 + 0.5) - 0.5) * 15.0;
  float fo = abs(fract(lon / 15.0 + 0.5) - 0.5) * 15.0;
  float wl = fwidth(lat) * 0.8;
  float wo = fwidth(lon) * 0.8;
  float g = max(1.0 - smoothstep(0.0, wl, fl), 1.0 - smoothstep(0.0, wo, fo));
  float eq = 1.0 - smoothstep(0.0, wl * 1.5, abs(lat));
  float pm = 1.0 - smoothstep(0.0, wo * 1.5, abs(lon)) ;
  vec3 view = normalize(cameraPosition - vPosW);
  float facing = smoothstep(0.0, 0.35, dot(normalize(vNormalW), view));
  float a = (g * 0.22 + max(eq, pm) * 0.35) * facing * uOpacity;
  gl_FragColor = vec4(vec3(0.22, 0.74, 0.97), a);
}`;

export function Earth() {
  const low = useStore((s) => s.quality === "low");
  const set = useMemo(() => textureSet(low), [low]);
  const [day, night, normal, spec, clouds] = useTexture([set.day, set.night, set.normal, set.spec, set.clouds]);
  const gl = useThree((s) => s.gl);
  useMemo(() => {
    const aniso = Math.min(16, gl.capabilities.getMaxAnisotropy());
    for (const t of [day, night]) t.colorSpace = THREE.SRGBColorSpace;
    for (const t of [day, night, normal, spec, clouds]) {
      t.anisotropy = aniso;
      t.wrapS = THREE.RepeatWrapping;
    }
  }, [day, night, normal, spec, clouds, gl]);

  const earthMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthVertex,
        fragmentShader: earthFragment,
        uniforms: {
          uDay: { value: day },
          uNight: { value: night },
          uNormal: { value: normal },
          uSpec: { value: spec },
          uClouds: { value: clouds },
          uCloudOffset: { value: 0 },
          uCloudShadow: { value: 1 },
          uSun: { value: sunDirection },
          uExposure: { value: 1 },
          uNightBoost: { value: 1 },
        },
      }),
    [day, night, normal, spec, clouds],
  );
  const cloudMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthVertex,
        fragmentShader: cloudsFragment,
        uniforms: { uClouds: { value: clouds }, uSun: { value: sunDirection }, uExposure: { value: 1 }, uOffset: { value: 0 } },
        transparent: true,
        depthWrite: false,
      }),
    [clouds],
  );
  const atmoMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: atmosphereVertex,
        fragmentShader: atmosphereFragment,
        uniforms: { uSun: { value: sunDirection }, uExposure: { value: 1 } },
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  const gridMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: gridVertex,
        fragmentShader: gridFragment,
        uniforms: { uOpacity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        extensions: { derivatives: true } as never,
      }),
    [],
  );

  const showClouds = useStore((s) => s.layers.clouds);
  const showGrid = useStore((s) => s.layers.grid);

  useFrame((_, dt) => {
    const e = cinematic.exposure;
    earthMat.uniforms.uExposure.value = e;
    cloudMat.uniforms.uExposure.value = e;
    atmoMat.uniforms.uExposure.value = e;
    const st = useStore.getState();
    earthMat.uniforms.uNightBoost.value = st.lighting === "night" ? 1.7 : 1.15;
    // Clouds drift slowly against the surface (illustrative: the cloud map is a single static image).
    cloudMat.uniforms.uOffset.value = (cloudMat.uniforms.uOffset.value + dt * 0.0012) % 1;
    earthMat.uniforms.uCloudOffset.value = cloudMat.uniforms.uOffset.value;
    earthMat.uniforms.uCloudShadow.value = st.layers.clouds ? 1 : 0;
    if (earthGroup.current) earthGroup.current.rotation.y = frame.gmst;
  });

  return (
    <>
      <group ref={(g) => void (earthGroup.current = g)}>
        <mesh material={earthMat} renderOrder={0}>
          <sphereGeometry args={[1, 192, 96]} />
        </mesh>
        {showClouds && (
          <mesh material={cloudMat} scale={1.006} renderOrder={1}>
            <sphereGeometry args={[1, 128, 64]} />
          </mesh>
        )}
        {showGrid && (
          <mesh material={gridMat} scale={1.0025} renderOrder={2}>
            <sphereGeometry args={[1, 128, 64]} />
          </mesh>
        )}
      </group>
      <mesh material={atmoMat} scale={1.16} renderOrder={3}>
        <sphereGeometry args={[1, 96, 48]} />
      </mesh>
    </>
  );
}

/** Children are fixed to the ground: the group turns with the Earth (rotation = GMST). */
export function EarthFrame({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.rotation.y = frame.gmst;
  });
  return <group ref={ref}>{children}</group>;
}
