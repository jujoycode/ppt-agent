export interface Place {
  readonly id: string;
  readonly name: string;
  readonly englishName: string;
  readonly kind: 'city' | 'airport';
  readonly country: 'KR' | 'KP';
  readonly region: Readonly<{ ko: string; en: string }>;
  readonly position: Readonly<{ lat: number; lon: number }>;
  readonly aliases: readonly string[];
  readonly codes?: Readonly<{ iata?: string; icao?: string }>;
  readonly source: Readonly<{ name: string; url: string; asOf: string }>;
  readonly summary: Readonly<{ ko: string; en: string }>;
}

export const places: readonly Place[];
export function getPlaceById(id: string): Place | undefined;
export function lookupPlace(query: string):
  | { kind: 'found'; place: Place }
  | { kind: 'ambiguous'; candidates: readonly Place[] }
  | { kind: 'missing' };

export type PlaceRequest =
  | { kind: 'text' }
  | { kind: 'place'; place: Place; operation: 'deck' | 'append'; count: number; korean: boolean }
  | { kind: 'rejected'; reason: 'map-only' | 'unknown' | 'ambiguous' | 'multiple' | 'capacity' | 'needs-append'; message: string };

export function resolvePlaceDeckRequest(prompt: string, existingCount: number, maxSlides: number): PlaceRequest;
export function placeExplanation(place: Place, textCount: number, korean: boolean): Array<{
  title: string;
  subtitle: string;
  kicker: string;
  footer: string;
  details: string[];
}>;
