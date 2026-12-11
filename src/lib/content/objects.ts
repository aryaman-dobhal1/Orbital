// Curated notes for notable objects. Each note cites where its facts come from. ORBITAL shows mission
// descriptions only from this file; every other object gets its SATCAT facts and links to the
// public records (NASA NSSDCA, CelesTrak) instead of an invented description.

export type ObjectNote = {
  id: number;
  title: string;
  summary: string;
  facts?: [string, string][];
  sources: { label: string; url: string }[];
  /** Eligible for "Space object of the day". */
  daily?: boolean;
};

const intdes = (cospar: string) => ({ label: "CelesTrak SATCAT: launch " + cospar.slice(0, 8), url: `https://celestrak.org/satcat/table-satcat.php?INTDES=${cospar.slice(0, 8)}` });
const nssdca = (cospar: string) => ({ label: "NASA NSSDCA Master Catalog", url: `https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=${cospar}` });

export const OBJECT_NOTES: ObjectNote[] = [
  {
    id: 25544,
    title: "International Space Station",
    summary: "Assembled in orbit since 1998 and continuously crewed since 2 November 2000, the ISS is a partnership of NASA, Roscosmos, ESA, JAXA and the Canadian Space Agency. It circles the Earth about every 93 minutes at roughly 400–420 km.",
    facts: [
      ["First module", "Zarya, launched 20 Nov 1998 (Proton, Baikonur)"],
      ["Continuously crewed since", "2 Nov 2000 (Expedition 1)"],
      ["Partners", "NASA, Roscosmos, ESA, JAXA, CSA"],
    ],
    sources: [{ label: "NASA: International Space Station", url: "https://www.nasa.gov/international-space-station/" }, intdes("1998-067A")],
    daily: true,
  },
  {
    id: 48274,
    title: "Tiangong space station (Tianhe core module)",
    summary: "China's modular space station, operated by the China Manned Space Agency. The Tianhe core module launched on 29 April 2021; the Wentian and Mengtian laboratory modules joined it in July and October 2022.",
    facts: [
      ["Tianhe launch", "29 Apr 2021, Long March 5B, Wenchang"],
      ["Wentian launch", "24 Jul 2022"],
      ["Mengtian launch", "31 Oct 2022"],
    ],
    sources: [{ label: "China Manned Space Agency", url: "https://en.cmse.gov.cn/" }, intdes("2021-035A")],
    daily: true,
  },
  {
    id: 20580,
    title: "Hubble Space Telescope",
    summary: "A NASA–ESA observatory deployed from Space Shuttle Discovery (STS-31) in April 1990. Shuttle astronauts serviced it five times between 1993 and 2009, which is why it still works decades after launch.",
    facts: [
      ["Launch", "24 Apr 1990, STS-31 (Discovery), Kennedy Space Center"],
      ["Servicing missions", "5 (1993–2009)"],
    ],
    sources: [{ label: "NASA: Hubble", url: "https://science.nasa.gov/mission/hubble/" }, intdes("1990-037B")],
    daily: true,
  },
  {
    id: 5,
    title: "Vanguard 1",
    summary: "Launched on 17 March 1958, the fourth artificial satellite is the oldest human-made object still in orbit. It was the first satellite powered by solar cells; it fell silent in 1964 but will stay up for centuries.",
    facts: [
      ["Launch", "17 Mar 1958, Vanguard rocket, Cape Canaveral"],
      ["Mass", "1.47 kg, a 16.5 cm sphere"],
    ],
    sources: [intdes("1958-002B")],
    daily: true,
  },
  {
    id: 29,
    title: "TIROS 1",
    summary: "The first successful weather satellite. Launched on 1 April 1960, it sent back television images of cloud cover for 78 days, the start of satellite meteorology.",
    sources: [nssdca("1960-002B")],
    daily: true,
  },
  {
    id: 694,
    title: "Atlas-Centaur 2",
    summary: "On 27 November 1963 this Centaur stage became the first liquid-hydrogen-fuelled rocket stage to reach orbit, proving the high-energy propulsion later used for planetary missions.",
    sources: [nssdca("1963-047A")],
  },
  {
    id: 3597,
    title: "OAO-2 (Orbiting Astronomical Observatory 2)",
    summary: "Launched in December 1968, the first successful space telescope, observing stars in ultraviolet light that never reaches the ground.",
    sources: [nssdca("1968-110A")],
    daily: true,
  },
  {
    id: 7530,
    title: "AMSAT-OSCAR 7",
    summary: "An amateur radio satellite launched in 1974. Its batteries failed in 1981, and in 2002 it came back to life when a shorted battery cell opened; it now works whenever it is in sunlight.",
    sources: [{ label: "AMSAT: AO-7", url: "https://www.amsat.org/ao-7/" }, nssdca("1974-089B")],
    daily: true,
  },
  {
    id: 22076,
    title: "TOPEX/Poseidon",
    summary: "A NASA–CNES radar altimeter that mapped sea-surface height from 1992 to 2006 and began the continuous satellite record of global sea-level rise.",
    sources: [nssdca("1992-052A")],
    daily: true,
  },
  {
    id: 27386,
    title: "Envisat",
    summary: "ESA's largest Earth-observation satellite, about eight tonnes, launched in 2002. Contact was lost on 8 April 2012. Dead, uncontrolled and in a crowded orbit near 770 km, it is one of the most-watched large debris objects.",
    facts: [
      ["Launch", "1 Mar 2002, Ariane 5, Kourou"],
      ["Contact lost", "8 Apr 2012"],
    ],
    sources: [{ label: "ESA Earth Online: Envisat", url: "https://earth.esa.int/eogateway/missions/envisat" }, nssdca("2002-009A")],
    daily: true,
  },
  {
    id: 22675,
    title: "Cosmos 2251",
    summary: "A retired Russian communications satellite. On 10 February 2009 it struck the active Iridium 33 at about 790 km over Siberia: the first accidental collision between two intact satellites, which created over two thousand cataloged fragments.",
    sources: [{ label: "NASA Orbital Debris Quarterly News 13-2 (2009)", url: "https://orbitaldebris.jsc.nasa.gov/quarterly-news/pdfs/odqnv13i2.pdf" }, nssdca("1993-036A")],
    daily: true,
  },
  {
    id: 24946,
    title: "Iridium 33",
    summary: "An active Iridium communications satellite destroyed in the February 2009 collision with Cosmos 2251. Pieces of both still orbit; filter by their CelesTrak debris groups to see them.",
    sources: [{ label: "NASA Orbital Debris Quarterly News 13-2 (2009)", url: "https://orbitaldebris.jsc.nasa.gov/quarterly-news/pdfs/odqnv13i2.pdf" }],
  },
  {
    id: 8820,
    title: "LAGEOS 1",
    summary: "A NASA geodetic satellite launched in 1976: a dense 60 cm sphere covered in retroreflectors. Ground stations bounce lasers off it to measure plate motion and the Earth's shape. It carries a plaque for anyone who finds it millions of years from now.",
    sources: [{ label: "ILRS: LAGEOS", url: "https://ilrs.gsfc.nasa.gov/missions/satellite_missions/current_missions/lag1_general.html" }, nssdca("1976-039A")],
    daily: true,
  },
  {
    id: 7646,
    title: "Starlette",
    summary: "A small, dense French (CNES) sphere launched in 1975 and covered in laser retroreflectors, still tracked by laser ranging stations to study the Earth's gravity field.",
    sources: [nssdca("1975-010A")],
  },
  {
    id: 49260,
    title: "Landsat 9",
    summary: "The latest in the NASA–USGS Landsat series, which has imaged the Earth's land continuously since 1972, the longest such record from space. Sun-synchronous, so it crosses the equator at the same local time on each orbit.",
    facts: [["Launch", "27 Sep 2021, Atlas V, Vandenberg"]],
    sources: [{ label: "NASA: Landsat 9", url: "https://landsat.gsfc.nasa.gov/satellites/landsat-9/" }],
    daily: true,
  },
  {
    id: 39084,
    title: "Landsat 8",
    summary: "NASA–USGS land-imaging satellite launched in February 2013, flying in a sun-synchronous orbit with Landsat 9 to revisit every place on Earth every eight days.",
    sources: [{ label: "NASA: Landsat 8", url: "https://landsat.gsfc.nasa.gov/satellites/landsat-8/" }],
  },
  {
    id: 25994,
    title: "Terra",
    summary: "The flagship of NASA's Earth Observing System, launched in December 1999, measuring land, oceans, atmosphere and radiation from a sun-synchronous morning orbit.",
    sources: [{ label: "NASA: Terra", url: "https://terra.nasa.gov/" }],
  },
  {
    id: 27424,
    title: "Aqua",
    summary: "NASA's Earth Observing System satellite for the water cycle, launched in May 2002 into an afternoon sun-synchronous orbit.",
    sources: [{ label: "NASA: Aqua", url: "https://aqua.nasa.gov/" }],
  },
  {
    id: 41866,
    title: "GOES-16",
    summary: "A NOAA geostationary weather satellite launched in November 2016, the first of the GOES-R series. From 35,786 km it watches the Americas continuously, so it appears fixed in the sky.",
    sources: [{ label: "NOAA: GOES-R series", url: "https://www.goes-r.gov/" }],
    daily: true,
  },
  {
    id: 39634,
    title: "Sentinel-1A",
    summary: "A Copernicus radar imaging satellite launched in 2014. In August 2016 a millimetre-size particle struck one of its solar arrays, a reminder that even untracked debris matters.",
    sources: [{ label: "ESA: Sentinel-1A hit by space particle", url: "https://www.esa.int/Applications/Observing_the_Earth/Copernicus/Sentinel-1/Copernicus_Sentinel-1A_satellite_hit_by_space_particle" }],
    daily: true,
  },
  {
    id: 36508,
    title: "CryoSat-2",
    summary: "ESA's ice mission, launched in 2010, measuring the thickness of sea ice and the elevation of ice sheets with a radar altimeter.",
    sources: [{ label: "ESA Earth Online: CryoSat", url: "https://earth.esa.int/eogateway/missions/cryosat" }],
  },
  {
    id: 37849,
    title: "Suomi NPP",
    summary: "A NASA–NOAA polar-orbiting weather and climate satellite launched in 2011; its night-time imager produced the famous 'Black Marble' views of city lights.",
    sources: [{ label: "NASA: Black Marble", url: "https://earthobservatory.nasa.gov/features/NightLights" }],
  },
];

export const NOTE_BY_ID = new Map(OBJECT_NOTES.map((n) => [n.id, n]));

/** Deterministic daily pick (same object for everyone on a UTC day). */
export function objectOfTheDay(ms = Date.now(), available?: (id: number) => boolean) {
  const pool = OBJECT_NOTES.filter((n) => n.daily && (!available || available(n.id)));
  const day = Math.floor(ms / 86_400_000);
  return pool[(day * 7919) % pool.length];
}
