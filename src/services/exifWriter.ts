import { File } from 'expo-file-system';
import { dump, ExifIFD, GPSIFD, ImageIFD, insert, load, PiexifObject } from 'piexifjs';

export interface ExifWriteData {
  latitude: number | null;
  longitude: number | null;
  bearing: number | null;
  createdAt: string | null;
}

export interface FileExif {
  latitude: number | null;
  longitude: number | null;
  bearing: number | null;
  dateTimeOriginal: string | null;
}

const BASE64_PREFIX = 'data:image/jpeg;base64,';

/** Tizedes fok → EXIF DMS racionális hármas; az előjelet a Ref tag hordozza. */
export function degToDmsRational(degrees: number): [number, number][] {
  const absolute = Math.abs(degrees);
  const deg = Math.floor(absolute);
  const minutesFloat = (absolute - deg) * 60;
  const min = Math.floor(minutesFloat);
  const sec = Math.round((minutesFloat - min) * 60 * 100);

  return [
    [deg, 1],
    [min, 1],
    [sec, 100],
  ];
}

/**
 * ISO időbélyeg → EXIF formátum ("ÉÉÉÉ:HH:NN ÓÓ:PP:MM) helyi időben.
 * Az exifService parseDateTime inverze.
 */
export function toExifDateTime(iso: string): string | null {
  const ms = Date.parse(iso);
  if (isNaN(ms)) return null;

  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');

  return (
    `${date.getFullYear()}:${pad(date.getMonth() + 1)}:${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/**
 * Összeállítja a kiírandó EXIF struktúrát. Tiszta függvény: az `existing`
 * objektumot nem módosítja, az általunk nem kezelt tagek változatlanul maradnak.
 */
export function buildExif(data: ExifWriteData, existing?: PiexifObject | null): PiexifObject {
  const zeroth: Record<string, unknown> = { ...(existing?.['0th'] ?? {}) };
  const exifIfd: Record<string, unknown> = { ...(existing?.Exif ?? {}) };
  const gps: Record<string, unknown> = { ...(existing?.GPS ?? {}) };

  const { latitude, longitude, bearing, createdAt } = data;

  if (latitude !== null && longitude !== null) {
    gps[GPSIFD.GPSLatitudeRef] = latitude >= 0 ? 'N' : 'S';
    gps[GPSIFD.GPSLatitude] = degToDmsRational(latitude);
    gps[GPSIFD.GPSLongitudeRef] = longitude >= 0 ? 'E' : 'W';
    gps[GPSIFD.GPSLongitude] = degToDmsRational(longitude);
  }

  if (bearing !== null) {
    gps[GPSIFD.GPSImgDirectionRef] = 'M';
    gps[GPSIFD.GPSImgDirection] = [Math.round(bearing * 100), 100];
  }

  if (createdAt !== null) {
    const exifDate = toExifDateTime(createdAt);
    if (exifDate !== null) {
      exifIfd[ExifIFD.DateTimeOriginal] = exifDate;
      zeroth[ImageIFD.DateTime] = exifDate;
    }
  }

  return { ...(existing ?? {}), '0th': zeroth, Exif: exifIfd, GPS: gps };
}

type Rational = number | [number, number];

function rationalToNumber(value: Rational): number | null {
  if (typeof value === 'number') return value;
  if (!Array.isArray(value) || value.length < 2) return null;

  const [numerator, denominator] = value;
  if (denominator === 0) return null;

  return numerator / denominator;
}

function dmsToDecimal(dms: unknown, ref: unknown, negativeRef: string): number | null {
  if (!Array.isArray(dms) || dms.length < 3) return null;

  const [deg, min, sec] = dms.slice(0, 3).map(part => rationalToNumber(part as Rational));
  if (deg === null || min === null || sec === null) return null;

  const decimal = deg + min / 60 + sec / 3600;

  return ref === negativeRef ? -decimal : decimal;
}

/** A buildExif inverze. Tiszta függvény; a dátumot nyers EXIF alakban adja vissza. */
export function parseExifObject(exif: PiexifObject): FileExif {
  const gps = exif.GPS ?? {};
  const exifIfd = exif.Exif ?? {};
  const zeroth = exif['0th'] ?? {};

  const latitude = dmsToDecimal(gps[GPSIFD.GPSLatitude], gps[GPSIFD.GPSLatitudeRef], 'S');
  const longitude = dmsToDecimal(gps[GPSIFD.GPSLongitude], gps[GPSIFD.GPSLongitudeRef], 'W');
  // Android a galériából visszaadott másolatban kinullázza a GPS tageket: a 0,0 pár hiányzó adat.
  const zeroedOut = latitude === 0 && longitude === 0;

  const direction = gps[GPSIFD.GPSImgDirection];
  const bearing = Array.isArray(direction) ? rationalToNumber(direction as [number, number]) : null;

  const rawDate = exifIfd[ExifIFD.DateTimeOriginal] ?? zeroth[ImageIFD.DateTime];

  return {
    latitude: zeroedOut ? null : latitude,
    longitude: zeroedOut ? null : longitude,
    bearing,
    dateTimeOriginal: typeof rawDate === 'string' ? rawDate : null,
  };
}

/**
 * Visszaolvassa a fájlban tárolt EXIF-et. Soha nem dob hibát; null, ha az atob
 * nem elérhető, vagy az olvasás hibára futott.
 */
export async function readExifFromFile(fileUri: string): Promise<FileExif | null> {
  try {
    // Olvasáskor szándékosan nem vizsgálunk kiterjesztést: a picker cache-példánya
    // gyakran nem hordoz felismerhetőt. Nem JPEG esetén a load dob, és null-t adunk.
    if (typeof atob === 'undefined') return null;

    const base64 = await new File(fileUri).base64();
    const dataUrl = `${BASE64_PREFIX}${base64}`;

    return parseExifObject(load(dataUrl));
  } catch (err) {
    if (__DEV__) console.warn('EXIF visszaolvasás sikertelen:', err);
    return null;
  }
}

/**
 * Beírja a koordinátákat, az irányszöget és a felvétel idejét az alkalmazás
 * saját példányába. A galéria eredeti képét soha nem módosítja.
 *
 * @returns true, ha az írás sikerült; false, ha kimaradt vagy hibára futott
 */
export async function writeExif(fileUri: string, data: ExifWriteData): Promise<boolean> {
  try {
    const lowered = fileUri.toLowerCase();
    if (!lowered.endsWith('.jpg') && !lowered.endsWith('.jpeg')) return false;

    // A piexifjs atob-ot használ, amit a React Native globálisan biztosít.
    if (typeof atob === 'undefined') return false;

    const base64 = await new File(fileUri).base64();
    const dataUrl = `${BASE64_PREFIX}${base64}`;

    let existing: PiexifObject | null = null;
    try {
      existing = load(dataUrl);
    } catch {
      // Olvashatatlan vagy hiányzó EXIF: nulláról építjük fel
      existing = null;
    }

    const result = insert(dump(buildExif(data, existing)), dataUrl);
    new File(fileUri).write(result.slice(BASE64_PREFIX.length), { encoding: 'base64' });

    return true;
  } catch (err) {
    if (__DEV__) console.warn('EXIF írás sikertelen:', err);
    return false;
  }
}
