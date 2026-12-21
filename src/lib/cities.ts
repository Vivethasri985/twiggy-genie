/**
 * City-centre coordinates. Users created through /api/eval/token only give a city,
 * so they get a deterministic address at the centre — which makes ETAs reproducible
 * across eval runs. Every seeded restaurant is within ~13 km of its centre.
 */
export const CITY_CENTRES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: "MG Road, Bengaluru 560001" },
  Mumbai: { lat: 19.076, lng: 72.8777, address: "Dadar, Mumbai 400014" },
  Delhi: { lat: 28.6139, lng: 77.209, address: "Connaught Place, New Delhi 110001" },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: "Abids, Hyderabad 500001" },
  Chennai: { lat: 13.0827, lng: 80.2707, address: "Park Town, Chennai 600003" },
  Pune: { lat: 18.5204, lng: 73.8567, address: "Shivajinagar, Pune 411005" },
} as const;

export type City = keyof typeof CITY_CENTRES;
export const CITIES = Object.keys(CITY_CENTRES) as City[];

/** Case-insensitive city lookup that also accepts common aliases. */
export function normaliseCity(input: string): City | null {
  const s = input.trim().toLowerCase();
  const aliases: Record<string, City> = {
    bangalore: "Bengaluru", bengaluru: "Bengaluru", blr: "Bengaluru",
    mumbai: "Mumbai", bombay: "Mumbai",
    delhi: "Delhi", "new delhi": "Delhi",
    hyderabad: "Hyderabad",
    chennai: "Chennai", madras: "Chennai",
    pune: "Pune",
  };
  return Object.hasOwn(aliases, s) ? aliases[s] : null;
}
