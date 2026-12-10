// Earth, cloud and atmosphere shaders (shared with the sibling project Hypocenter).
// Lighting uses uSun, the real direction of the Sun at the simulated time in "real" lighting mode.
/* ── Earth ──────────────────────────────────────────────────── */

export const earthVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vUv = uv;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPosW = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
}`;

export const earthFragment = /* glsl */ `
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform sampler2D uNormal;
uniform sampler2D uSpec;
uniform sampler2D uClouds;
uniform float uCloudOffset;
uniform float uCloudShadow;
uniform vec3 uSun;
uniform float uExposure;
uniform float uNightBoost;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vec3 n = normalize(vNormalW);
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5));
  vec3 north = cross(n, east);
  vec3 tn = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
  vec3 nb = normalize(n + (east * tn.x + north * tn.y) * 0.9);

  vec3 viewDir = normalize(cameraPosition - vPosW);
  float sunN = dot(n, uSun);
  float lambert = max(dot(nb, uSun), 0.0);
  float dayMix = smoothstep(-0.16, 0.2, sunN);
  float ocean = texture2D(uSpec, vUv).r;

  // Grade: close to true colour, a touch cooler, with a gentle contrast curve so coastlines read crisply.
  vec3 day = texture2D(uDay, vUv).rgb;
  float lum = dot(day, vec3(0.299, 0.587, 0.114));
  day = mix(vec3(lum), day, 0.94) * vec3(0.92, 0.98, 1.04);
  day = mix(day, day * day * (3.0 - 2.0 * day), 0.35);
  // Oceans a little deeper and bluer than the source map.
  day = mix(day, day * vec3(0.72, 0.9, 1.12), ocean * 0.8);

  // Cloud shadows: the cloud layer sampled a little towards the sun.
  vec2 toSun = vec2(dot(uSun, east), dot(uSun, north));
  float cloudAbove = texture2D(uClouds, vec2(vUv.x + uCloudOffset, vUv.y) + toSun * 0.0035).r;
  float shadow = 1.0 - smoothstep(0.25, 0.9, cloudAbove) * 0.38 * uCloudShadow;

  vec3 lit = day * (0.03 + 1.08 * lambert) * shadow;

  // Sun on water: a tight glint plus a broad sheen; the sky reflected at grazing angles.
  vec3 h = normalize(uSun + viewDir);
  float nh = max(dot(nb, h), 0.0);
  float spec = (pow(nh, 140.0) * 0.9 + pow(nh, 14.0) * 0.07) * ocean * dayMix * shadow;
  lit += vec3(0.85, 0.92, 1.0) * spec;
  float fresW = pow(1.0 - max(dot(viewDir, n), 0.0), 5.0);
  lit += vec3(0.25, 0.5, 0.9) * fresW * ocean * dayMix * 0.35;

  // City lights, warm, dimmed where cloud sits over them.
  vec3 night = texture2D(uNight, vUv).rgb;
  night = pow(night, vec3(1.35)) * vec3(1.0, 0.76, 0.48) * 1.9 * uNightBoost;
  night *= 1.0 - smoothstep(0.3, 0.9, cloudAbove) * 0.6 * uCloudShadow;
  vec3 color = mix(night + day * 0.01, lit, dayMix);

  // A thin warm band where sunlight crosses the most air, at the terminator.
  color += vec3(1.0, 0.45, 0.2) * exp(-pow((sunN - 0.02) / 0.05, 2.0)) * 0.018 * smoothstep(0.0, 0.3, lum);

  // Inner atmosphere along the limb, stronger on the lit side.
  float fres = pow(1.0 - max(dot(viewDir, n), 0.0), 2.6);
  color += vec3(0.2, 0.52, 1.0) * fres * (0.12 + 0.75 * smoothstep(-0.25, 0.4, sunN));

  gl_FragColor = vec4(color * uExposure, 1.0);
  #include <colorspace_fragment>
}`;

/* ── Clouds ─────────────────────────────────────────────────── */

export const cloudsFragment = /* glsl */ `
uniform sampler2D uClouds;
uniform vec3 uSun;
uniform float uExposure;
uniform float uOffset;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vec2 uv = vec2(vUv.x + uOffset, vUv.y);
  float raw = texture2D(uClouds, uv).r;
  float a = smoothstep(0.14, 0.88, raw);
  vec3 n = normalize(vNormalW);
  float sunN = dot(n, uSun);
  float light = smoothstep(-0.14, 0.3, sunN);
  // Thick cloud is bright on top; thin cloud lets some of the surface colour through and reads greyer.
  vec3 top = mix(vec3(0.72, 0.78, 0.86), vec3(1.0), smoothstep(0.4, 0.95, raw));
  vec3 c = mix(vec3(0.015, 0.02, 0.035), top, light);
  // Sunset tint on clouds near the terminator.
  c = mix(c, c * vec3(1.0, 0.7, 0.52), exp(-pow((sunN - 0.03) / 0.07, 2.0)) * 0.35);
  vec3 viewDir = normalize(cameraPosition - vPosW);
  float limb = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
  gl_FragColor = vec4(c * uExposure, a * (0.1 + 0.72 * light) * (1.0 - limb * 0.5) * uExposure);
}`;

/* ── Atmosphere (outer glow, back faces, additive) ──────────── */

export const atmosphereVertex = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPosW = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const atmosphereFragment = /* glsl */ `
uniform vec3 uSun;
uniform float uExposure;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  // Back faces of a shell at 1.16 R. dot(n, view) runs from about -0.51 at the planet's limb to 0 at
  // the shell's silhouette, so t is 1 against the planet and fades to 0 at the edge of the air.
  vec3 viewDir = normalize(cameraPosition - vPosW);
  float d = -dot(normalize(vNormalW), viewDir);
  float t = clamp(d / 0.51, 0.0, 1.0);
  float glow = pow(t, 3.2);
  float sunN = dot(normalize(vNormalW), uSun);
  float sun = 0.14 + 0.86 * smoothstep(-0.35, 0.55, sunN);
  vec3 c = mix(vec3(0.02, 0.28, 0.95), vec3(0.45, 0.85, 1.0), glow) * glow * sun * 1.05;
  // Where the rim meets the terminator the light has crossed the most air: a faint warm edge.
  c += vec3(1.0, 0.45, 0.2) * glow * exp(-pow(sunN / 0.14, 2.0)) * 0.22;
  gl_FragColor = vec4(c * uExposure, 1.0);
}`;

