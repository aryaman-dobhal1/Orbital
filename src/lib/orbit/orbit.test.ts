import { describe, expect, it } from "vitest";
import { twoline2satrec, propagate } from "satellite.js";
import { satrecOf, stateAt } from "./sgp4";
import { packState, packedPosition, STRIDE } from "./kepler";
import { derive, ssoInclination, semiMajorAxis } from "./elements";
import { earthToScene, sceneToTeme, temeToScene } from "./frames";
import { predictPasses } from "./passes";

// Vallado, Crawford, Hujsak & Kelso, "Revisiting Spacetrack Report #3" (AIAA 2006-6753), test case 00005.
const L1 = "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753";
const L2 = "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667";

describe("SGP4 reference", () => {
  it("matches the published verification state for catalog 00005 at epoch", () => {
    const s = twoline2satrec(L1, L2);
    const pv = propagate(s, new Date(Date.UTC(2000, 5, 27, 18, 50, 19, 733)));
    // Reference at tsince = 0: r = (7022.46529266, −1400.08296755, 0.03995155) km
    expect(pv!.position.x).toBeCloseTo(7022.465, 0);
    expect(pv!.position.y).toBeCloseTo(-1400.083, 0);
    expect(pv!.position.z).toBeCloseTo(0.04, 0);
  });

  it("builds the same record from OMM fields as from the TLE", () => {
    const tle = twoline2satrec(L1, L2);
    const omm = satrecOf({ id: 5, name: "VANGUARD 1", cospar: "1958-002B", epoch: Date.UTC(2000, 5, 27, 18, 50, 19, 733.6), mm: 10.82419157, ecc: 0.1859667, inc: 34.2682, raan: 348.7242, argp: 331.7664, ma: 19.3264, bstar: 0.28098e-4, ndot: 0.00000023, nddot: 0, rev: 41366 })!;
    const t = Date.UTC(2000, 5, 28, 6, 0, 0);
    const a = propagate(tle, new Date(t))!.position;
    const b = stateAt(omm, t)!.r;
    expect(Math.hypot(a.x - b[0], a.y - b[1], a.z - b[2])).toBeLessThan(0.5);
  });
});

describe("two-body render path", () => {
  it("reproduces the SGP4 state at the reference time and stays close for minutes", () => {
    const iss = satrecOf({ id: 25544, name: "ISS", cospar: "1998-067A", epoch: Date.parse("2026-12-10T13:12:38.179Z"), mm: 15.49820634, ecc: 0.00071983, inc: 51.63, raan: 147.2492, argp: 114.5231, ma: 245.6509, bstar: 0.00013702797, ndot: 7.326e-5, nddot: 0, rev: 59909 })!;
    const t0 = Date.parse("2026-12-10T18:00:00Z");
    const s0 = stateAt(iss, t0)!;
    const buf = new Float32Array(STRIDE);
    expect(packState(s0.r, s0.v, buf, 0)).toBe(true);
    const p0 = packedPosition(buf, 0, 0)!;
    const km = (a: number[], b: number[]) => Math.hypot(...sceneToTeme(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    expect(km(p0, s0.scene)).toBeLessThan(0.1);
    const s5 = stateAt(iss, t0 + 300_000)!;
    const p5 = packedPosition(buf, 0, 300)!;
    // J2 is ignored between refreshes; after five minutes the error should still be a few km at most.
    expect(km(p5, s5.scene)).toBeLessThan(15);
  });
});

describe("derived elements", () => {
  it("gives the ISS a ~92 minute LEO orbit near 420 km", () => {
    const d = derive(15.4982, 0.00072, 51.63);
    expect(d.period).toBeCloseTo(92.9, 0);
    expect(d.regime).toBe("LEO");
    expect(d.perigee).toBeGreaterThan(380);
    expect(d.apogee).toBeLessThan(450);
  });
  it("identifies a geostationary orbit", () => {
    const d = derive(1.00271, 0.0002, 0.05);
    expect(d.regime).toBe("GEO");
    expect(d.a).toBeCloseTo(42164, -2);
  });
  it("puts the sun-synchronous inclination for 700 km near 98.2°", () => {
    expect(ssoInclination(6378.137 + 700)).toBeCloseTo(98.19, 0);
    expect(semiMajorAxis(14.57)).toBeGreaterThan(7000);
  });
});

describe("frames", () => {
  it("round-trips TEME ↔ scene", () => {
    const s = temeToScene(7000, -1400, 300);
    const t = sceneToTeme(...s);
    expect(t[0]).toBeCloseTo(7000, 6);
    expect(t[1]).toBeCloseTo(-1400, 6);
    expect(t[2]).toBeCloseTo(300, 6);
  });
  it("rotates Earth-fixed vectors eastward with sidereal angle", () => {
    // Greenwich (scene +x) after a quarter turn points to TEME +y, which is scene −z.
    const v = earthToScene([1, 0, 0], Math.PI / 2);
    expect(v[0]).toBeCloseTo(0, 9);
    expect(v[2]).toBeCloseTo(-1, 9);
  });
});

describe("pass prediction", () => {
  it("finds ISS passes whose rise and set are at the horizon and whose culmination is the highest point", () => {
    const iss = satrecOf({ id: 25544, name: "ISS", cospar: "1998-067A", epoch: Date.parse("2026-12-10T13:12:38.179Z"), mm: 15.49820634, ecc: 0.00071983, inc: 51.63, raan: 147.2492, argp: 114.5231, ma: 245.6509, bstar: 0.00013702797, ndot: 7.326e-5, nddot: 0, rev: 59909 })!;
    const obs = { lat: 28.6139, lon: 77.209, elevation: 216 };
    const passes = predictPasses(iss, obs, Date.parse("2026-12-10T13:00:00Z"), 3);
    expect(passes.length).toBeGreaterThan(3);
    for (const p of passes) {
      expect(p.set).toBeGreaterThan(p.rise);
      expect(p.max).toBeGreaterThanOrEqual(p.rise);
      expect(p.max).toBeLessThanOrEqual(p.set);
      expect(p.duration).toBeLessThan(15 * 60);
      for (const q of p.path) expect(q.el).toBeLessThanOrEqual(p.maxEl + 0.05);
    }
  });
});
