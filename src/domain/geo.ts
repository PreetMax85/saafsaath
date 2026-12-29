export type LatLng = { lat: number; lng: number };

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceM(a: LatLng, b: LatLng) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Snap to the centre of a ~500 m grid cell. Unlike a random offset, repeated
 * cleanups from the same place always give the same answer, so nobody can
 * average several pins to work out the real location.
 */
export function coarsen({ lat, lng }: LatLng): LatLng {
  const step = 0.0045;
  const snap = (v: number) => Number(((Math.floor(v / step) + 0.5) * step).toFixed(5));
  return { lat: snap(lat), lng: snap(lng) };
}

/** Approximate neighbourhood centres; used only to label and group cleanups. */
export const AREAS: Record<string, LatLng> = {
  Aundh: { lat: 18.5590, lng: 73.8077 },
  Baner: { lat: 18.5590, lng: 73.7868 },
  Bibwewadi: { lat: 18.4743, lng: 73.8636 },
  Camp: { lat: 18.5135, lng: 73.8785 },
  Chinchwad: { lat: 18.6440, lng: 73.7850 },
  Deccan: { lat: 18.5167, lng: 73.8410 },
  Dhankawadi: { lat: 18.4660, lng: 73.8530 },
  Hadapsar: { lat: 18.5010, lng: 73.9350 },
  Hinjawadi: { lat: 18.5910, lng: 73.7390 },
  Karve_Nagar: { lat: 18.4900, lng: 73.8180 },
  Katraj: { lat: 18.4480, lng: 73.8580 },
  Kharadi: { lat: 18.5510, lng: 73.9410 },
  Koregaon_Park: { lat: 18.5362, lng: 73.8940 },
  Kothrud: { lat: 18.5074, lng: 73.8077 },
  Nigdi: { lat: 18.6510, lng: 73.7680 },
  Pashan: { lat: 18.5400, lng: 73.7930 },
  Pimpri: { lat: 18.6270, lng: 73.8010 },
  Shivajinagar: { lat: 18.5310, lng: 73.8470 },
  Sinhagad_Road: { lat: 18.4760, lng: 73.8200 },
  Swargate: { lat: 18.5010, lng: 73.8630 },
  Viman_Nagar: { lat: 18.5680, lng: 73.9140 },
  Wakad: { lat: 18.5990, lng: 73.7620 },
  Yerawada: { lat: 18.5530, lng: 73.8830 },
};
export const AREA_NAMES = Object.keys(AREAS).map((a) => a.replace("_", " "));
export const OUTSIDE = "Outside Pune";

export function areaFor(p: LatLng) {
  let best = OUTSIDE;
  let min = 9_000;
  for (const [name, c] of Object.entries(AREAS)) {
    const d = distanceM(p, c);
    if (d < min) { min = d; best = name.replace("_", " "); }
  }
  return best;
}
