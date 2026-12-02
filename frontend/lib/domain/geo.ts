/** Stand-in geocoder (production: geocoding service → WGS84 / SRID 4326, FR-OMS-002). */
export const POSTCODES: Record<string, [number, number]> = {
  "400050": [19.0596, 72.8295],
  "400069": [19.1136, 72.8697],
  "400601": [19.2183, 72.9781],
  "411038": [18.5074, 73.8077],
  "400703": [19.0771, 72.9986],
  "110001": [28.6315, 77.2167],
  "122002": [28.4595, 77.0266],
};

export function geocode(line1: string, postcode: string): { lat: number | null; lng: number | null; confidence: number } {
  const hit = POSTCODES[postcode];
  const structured = /\d/.test(line1) && line1.trim().length >= 8;
  if (!hit) return { lat: null, lng: null, confidence: 0.35 };
  return { lat: hit[0], lng: hit[1], confidence: structured ? 0.94 : 0.58 };
}

