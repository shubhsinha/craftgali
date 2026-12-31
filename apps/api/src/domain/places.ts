import { nearestCity, type City } from "@craftgali/shared/cities";
import PINCODES from "../data/pincodes.json";

/**
 * Indian postal codes to points.
 *
 * Data: GeoNames postal codes for India (CC BY 4.0, www.geonames.org), reduced
 * by scripts/build-pincodes.py to one centroid per pincode. Positions are
 * approximate — most within a few km, a few far off — which is fine for a
 * radius filter and is all the precision a listing may imply anyway.
 */

type Entry = [lat: number, lng: number, area: string, district: string];
const TABLE = PINCODES as unknown as Record<string, Entry>;

export interface PincodePlace {
  pincode: string;
  lat: number;
  lng: number;
  area: string;
  district: string;
  /** The listed city nearest the pincode, for labels and the city picker. */
  citySlug: string;
}

export function lookupPincode(code: string): PincodePlace | null {
  if (!/^[1-9][0-9]{5}$/.test(code)) return null;
  const entry = TABLE[code];
  if (!entry) return null;
  const [lat, lng, area, district] = entry;
  return { pincode: code, lat, lng, area, district, citySlug: nearestCity({ lat, lng }).city.slug };
}

/**
 * Where a shop is measured from: its pincode's centroid if the seller gave
 * one, otherwise its city's centre. The pincode itself stays private.
 */
export function shopLocation(city: City, pincode: string) {
  if (!pincode) return { pincode: null, lat: city.lat, lng: city.lng };
  const place = lookupPincode(pincode);
  if (!place) return null;
  return { pincode: place.pincode, lat: place.lat, lng: place.lng };
}
