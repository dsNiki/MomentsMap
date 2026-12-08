export interface ExifData {
  createdAt: string | null;
  /** Szélességi fok (WGS84), pl. 47.4979 – vagy null */
  latitude: number | null;
  /** Hosszúsági fok (WGS84), pl. 19.0402 – vagy null */
  longitude: number | null;
  /** Mágneses irányszög fokban (0–360), pl. 270.5 – vagy null */
  bearing: number | null;
  /** Rekeszérték (f-szám), pl. 1.8 – vagy null */
  aperture: number | null;
  /** Záridő törtrészként, pl. "1/120" – vagy null */
  shutterSpeed: string | null;
  /** ISO érzékenység, pl. 100 – vagy null */
  iso: number | null;
}

export const EMPTY_EXIF: ExifData = {
  createdAt: null,
  latitude: null,
  longitude: null,
  bearing: null,
  aperture: null,
  shutterSpeed: null,
  iso: null,
};

/**
 * Normalizálja az expo-image-picker által visszaadott nyers EXIF objektumot.
 *
 * @param rawExif - Az ImagePickerAsset.exif értéke (Record<string, any> | null | undefined)
 * @returns Normalizált ExifData struktúra; hiányzó mezők null-ok
 */
export function readExif(rawExif: Record<string, unknown> | null | undefined): ExifData {
  if (!rawExif || typeof rawExif !== 'object') {
    return EMPTY_EXIF;
  }

  const latitude = parseLatitude(rawExif);
  const longitude = parseLongitude(rawExif);
  // Android a galériából visszaadott másolatban kinullázza a GPS tageket: a 0,0 pár hiányzó adat.
  const zeroedOut = latitude === 0 && longitude === 0;

  return {
    createdAt: parseDateTime(rawExif),
    latitude: zeroedOut ? null : latitude,
    longitude: zeroedOut ? null : longitude,
    bearing: parseBearing(rawExif),
    aperture: parseAperture(rawExif),
    shutterSpeed: parseShutterSpeed(rawExif),
    iso: parseIso(rawExif),
  };
}

function parseDateTime(exif: Record<string, unknown>): string | null {
  // Üres vagy csak whitespace tag nem nyomhatja el a tartalékokat (a ?? ezt nem szűrné).
  const raw = [exif['DateTimeOriginal'], exif['DateTimeDigitized'], exif['DateTime']].find(
    (value): value is string => typeof value === 'string' && value.trim() !== '',
  );

  if (!raw) return null;

  // "2024:06:15 14:32:00" → "2024-06-15T14:32:00"
  const normalized = raw.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T');

  // Érvényesség-ellenőrzés
  if (isNaN(Date.parse(normalized))) return null;

  return normalized;
}

function parseLatitude(exif: Record<string, unknown>): number | null {
  return parseCoordinate(exif['GPSLatitude'], exif['GPSLatitudeRef'], 'S');
}

function parseLongitude(exif: Record<string, unknown>): number | null {
  return parseCoordinate(exif['GPSLongitude'], exif['GPSLongitudeRef'], 'W');
}

/**
 * Egy GPS koordináta normalizálása tizedes fokra.
 *
 * Android (expo-image-picker) már tizedes fokot ad vissza, iOS DMS tömböt.
 * Ha van referencia tag, az a hiteles: abszolút értékből számolunk előjelet,
 * így a már előjeles Android-érték nem lesz kétszer negálva.
 */
function parseCoordinate(coords: unknown, ref: unknown, negativeRef: 'S' | 'W'): number | null {
  const decimal = coordinateToDecimal(coords);
  if (decimal === null) return null;

  if (ref === 'N' || ref === 'S' || ref === 'E' || ref === 'W') {
    const magnitude = Math.abs(decimal);
    return ref === negativeRef ? -magnitude : magnitude;
  }

  return decimal;
}

function coordinateToDecimal(coords: unknown): number | null {
  if (coords === null || coords === undefined) return null;

  if (Array.isArray(coords)) return dmsToDecimal(coords);

  if (typeof coords === 'number') return isFinite(coords) ? coords : null;

  if (typeof coords === 'string') {
    const parsed = parseFloat(coords);
    return isNaN(parsed) ? null : parsed;
  }

  return null;
}

function parseBearing(exif: Record<string, unknown>): number | null {
  const bearing = exif['GPSImgDirection'];
  if (bearing === null || bearing === undefined) return null;

  const value = typeof bearing === 'number' ? bearing : parseFloat(String(bearing));
  if (isNaN(value)) return null;

  return Math.round(value * 100) / 100; // 2 tizedesjegy pontossággal
}

function parseAperture(exif: Record<string, unknown>): number | null {
  // FNumber: f-szám közvetlen értékként (pl. 1.8) vagy törtként (pl. [9, 5] = 9/5)
  const fn = exif['FNumber'];
  if (fn === null || fn === undefined) return null;

  if (typeof fn === 'number') return Math.round(fn * 100) / 100;

  // Tömb esetén kizárólag ez az ág dönt: a String([9,0]) → "9,0" miatt a sztringes
  // ág egy érvénytelen törtből f/9-et csinálna.
  if (Array.isArray(fn)) {
    if (fn.length !== 2) return null;
    const [numerator, denominator] = fn;
    if (typeof numerator !== 'number' || typeof denominator !== 'number') return null;
    if (denominator === 0 || !isFinite(numerator) || !isFinite(denominator)) return null;
    return Math.round((numerator / denominator) * 100) / 100;
  }

  const parsed = parseFloat(String(fn));
  return isNaN(parsed) ? null : Math.round(parsed * 100) / 100;
}

function parseShutterSpeed(exif: Record<string, unknown>): string | null {
  // ExposureTime: törtszám pl. 0.008333 (= 1/120) vagy tömb [1, 120]
  const et = exif['ExposureTime'];
  if (et === null || et === undefined) return null;

  if (Array.isArray(et) && et.length === 2 && et[1] !== 0) {
    // Egyszerűsítjük: ha a számláló 1, "1/N" formátum
    if (et[0] === 1) return `1/${et[1]}`;
    const gcd = greatestCommonDivisor(Math.abs(et[0]), Math.abs(et[1]));
    return `${et[0] / gcd}/${et[1] / gcd}`;
  }
  if (typeof et === 'number' && et > 0) {
    if (et >= 1) return `${et}s`;
    const denominator = Math.round(1 / et);
    return `1/${denominator}`;
  }
  return null;
}

function parseIso(exif: Record<string, unknown>): number | null {
  const iso = exif['ISOSpeedRatings'] ?? exif['PhotographicSensitivity'];
  if (iso === null || iso === undefined) return null;

  // Néha tömb formában érkezik
  const value = Array.isArray(iso) ? iso[0] : iso;
  const parsed = typeof value === 'number' ? value : parseInt(String(value), 10);
  return isNaN(parsed) ? null : parsed;
}

function dmsToDecimal(dms: unknown): number | null {
  if (!Array.isArray(dms) || dms.length < 3) return null;

  function toFloat(v: unknown): number {
    if (typeof v === 'number') return v;
    if (Array.isArray(v) && v.length === 2 && v[1] !== 0) return v[0] / v[1];
    return parseFloat(String(v));
  }

  const degrees = toFloat(dms[0]);
  const minutes = toFloat(dms[1]);
  const seconds = toFloat(dms[2]);

  if (isNaN(degrees) || isNaN(minutes) || isNaN(seconds)) return null;

  return degrees + minutes / 60 + seconds / 3600;
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}
