// exifService unit tesztek – readExif

import { EMPTY_EXIF, readExif } from '@/services/exifService';

/** Tests pass raw EXIF-shaped objects; values are intentionally loosely typed. */
const raw = (exif: Record<string, unknown>) => readExif(exif);

describe('exifService', () => {
  describe('empty input', () => {
    it('returns EMPTY_EXIF for null and undefined', () => {
      expect(readExif(null)).toEqual(EMPTY_EXIF);
      expect(readExif(undefined)).toEqual(EMPTY_EXIF);
    });

    it('returns EMPTY_EXIF for a non-object value', () => {
      expect(readExif(42 as unknown as Record<string, unknown>)).toEqual(EMPTY_EXIF);
      expect(readExif('2024:06:15' as unknown as Record<string, unknown>)).toEqual(EMPTY_EXIF);
    });

    it('returns all-null fields for an empty object', () => {
      expect(raw({})).toEqual({
        createdAt: null,
        latitude: null,
        longitude: null,
        bearing: null,
        aperture: null,
        shutterSpeed: null,
        iso: null,
      });
    });
  });

  describe('createdAt', () => {
    it('normalises DateTimeOriginal to ISO 8601', () => {
      expect(raw({ DateTimeOriginal: '2024:06:15 14:32:00' }).createdAt).toBe(
        '2024-06-15T14:32:00',
      );
    });

    it('prefers DateTimeOriginal over DateTimeDigitized and DateTime', () => {
      expect(
        raw({
          DateTimeOriginal: '2024:06:15 14:32:00',
          DateTimeDigitized: '2023:01:02 03:04:05',
          DateTime: '2022:11:12 13:14:15',
        }).createdAt,
      ).toBe('2024-06-15T14:32:00');
    });

    it('falls back to DateTimeDigitized, then to DateTime', () => {
      expect(
        raw({
          DateTimeDigitized: '2023:01:02 03:04:05',
          DateTime: '2022:11:12 13:14:15',
        }).createdAt,
      ).toBe('2023-01-02T03:04:05');

      expect(raw({ DateTime: '2022:11:12 13:14:15' }).createdAt).toBe('2022-11-12T13:14:15');
    });

    it('returns null for a non-string value', () => {
      expect(raw({ DateTimeOriginal: 20240615 }).createdAt).toBeNull();
    });

    it('skips an empty DateTimeOriginal and uses DateTimeDigitized', () => {
      expect(
        raw({ DateTimeOriginal: '', DateTimeDigitized: '2023:01:02 03:04:05' }).createdAt,
      ).toBe('2023-01-02T03:04:05');
    });

    it('skips a whitespace-only DateTimeOriginal and uses DateTimeDigitized', () => {
      expect(
        raw({ DateTimeOriginal: '   ', DateTimeDigitized: '2023:01:02 03:04:05' }).createdAt,
      ).toBe('2023-01-02T03:04:05');
    });

    it('skips empty tags down to DateTime', () => {
      expect(
        raw({
          DateTimeOriginal: '',
          DateTimeDigitized: '  ',
          DateTime: '2022:11:12 13:14:15',
        }).createdAt,
      ).toBe('2022-11-12T13:14:15');
    });

    it('returns null when all three tags are empty', () => {
      expect(
        raw({ DateTimeOriginal: '', DateTimeDigitized: '', DateTime: '   ' }).createdAt,
      ).toBeNull();
    });

    it('returns null for an unparsable date string', () => {
      expect(raw({ DateTimeOriginal: 'nem datum' }).createdAt).toBeNull();
    });
  });

  describe('latitude', () => {
    it('converts a DMS array to decimal degrees', () => {
      expect(raw({ GPSLatitude: [47, 29, 52.44] }).latitude).toBeCloseTo(47.4979, 4);
    });

    it('accepts [numerator, denominator] rational pairs inside the DMS array', () => {
      expect(raw({ GPSLatitude: [47, [29, 1], 52.44] }).latitude).toBeCloseTo(47.4979, 4);
      expect(
        raw({
          GPSLatitude: [
            [47, 1],
            [29, 1],
            [5244, 100],
          ],
        }).latitude,
      ).toBeCloseTo(47.4979, 4);
    });

    it('negates the value for the S reference and keeps N positive', () => {
      expect(raw({ GPSLatitude: [47, 29, 52.44], GPSLatitudeRef: 'S' }).latitude).toBeCloseTo(
        -47.4979,
        4,
      );
      expect(raw({ GPSLatitude: [47, 29, 52.44], GPSLatitudeRef: 'N' }).latitude).toBeCloseTo(
        47.4979,
        4,
      );
    });

    it('returns null for a missing or too-short array, but accepts a plain decimal', () => {
      expect(raw({ GPSLatitudeRef: 'N' }).latitude).toBeNull();
      expect(raw({ GPSLatitude: [47, 29] }).latitude).toBeNull();
      expect(raw({ GPSLatitude: 47.4979 }).latitude).toBeCloseTo(47.4979, 4);
    });

    it('returns null when a DMS part is not numeric', () => {
      expect(raw({ GPSLatitude: [47, 'eszak', 52.44] }).latitude).toBeNull();
    });

    it('keeps a plain decimal positive for N and negates it for S', () => {
      expect(raw({ GPSLatitude: 47.4979, GPSLatitudeRef: 'N' }).latitude).toBeCloseTo(47.4979, 4);
      expect(raw({ GPSLatitude: 47.4979, GPSLatitudeRef: 'S' }).latitude).toBeCloseTo(-47.4979, 4);
    });

    it('does not double-negate an already signed decimal', () => {
      expect(raw({ GPSLatitude: -47.4979, GPSLatitudeRef: 'S' }).latitude).toBeCloseTo(-47.4979, 4);
      expect(raw({ GPSLatitude: -47.4979, GPSLatitudeRef: 'N' }).latitude).toBeCloseTo(47.4979, 4);
    });

    it('parses a decimal supplied as a numeric string', () => {
      expect(raw({ GPSLatitude: '47.4979', GPSLatitudeRef: 'N' }).latitude).toBeCloseTo(47.4979, 4);
      expect(raw({ GPSLatitude: 'eszak' }).latitude).toBeNull();
    });

    it('keeps the value sign when no reference tag is present', () => {
      expect(raw({ GPSLatitude: -47.4979 }).latitude).toBeCloseTo(-47.4979, 4);
      expect(raw({ GPSLatitude: 47.4979 }).latitude).toBeCloseTo(47.4979, 4);
    });
  });

  describe('longitude', () => {
    it('converts a DMS array to decimal degrees', () => {
      expect(raw({ GPSLongitude: [19, 2, 24.72] }).longitude).toBeCloseTo(19.0402, 4);
    });

    it('accepts [numerator, denominator] rational pairs inside the DMS array', () => {
      expect(raw({ GPSLongitude: [19, [2, 1], 24.72] }).longitude).toBeCloseTo(19.0402, 4);
    });

    it('negates the value for the W reference and keeps E positive', () => {
      expect(raw({ GPSLongitude: [19, 2, 24.72], GPSLongitudeRef: 'W' }).longitude).toBeCloseTo(
        -19.0402,
        4,
      );
      expect(raw({ GPSLongitude: [19, 2, 24.72], GPSLongitudeRef: 'E' }).longitude).toBeCloseTo(
        19.0402,
        4,
      );
    });

    it('returns null for a missing or too-short array', () => {
      expect(raw({ GPSLongitudeRef: 'E' }).longitude).toBeNull();
      expect(raw({ GPSLongitude: [19] }).longitude).toBeNull();
    });

    it('returns null when a DMS part is not numeric', () => {
      expect(raw({ GPSLongitude: [19, 2, 'masodperc'] }).longitude).toBeNull();
    });

    it('keeps a plain decimal positive for E and negates it for W', () => {
      expect(raw({ GPSLongitude: 19.0402, GPSLongitudeRef: 'E' }).longitude).toBeCloseTo(
        19.0402,
        4,
      );
      expect(raw({ GPSLongitude: 19.0402, GPSLongitudeRef: 'W' }).longitude).toBeCloseTo(
        -19.0402,
        4,
      );
    });

    it('does not double-negate an already signed decimal', () => {
      expect(raw({ GPSLongitude: -19.0402, GPSLongitudeRef: 'W' }).longitude).toBeCloseTo(
        -19.0402,
        4,
      );
    });

    it('keeps the value sign when no reference tag is present', () => {
      expect(raw({ GPSLongitude: -19.0402 }).longitude).toBeCloseTo(-19.0402, 4);
    });
  });

  describe('zeroed-out coordinate pair', () => {
    it('treats a 0,0 pair as missing, with and without reference tags', () => {
      const withRefs = raw({
        GPSLatitude: 0,
        GPSLatitudeRef: 'N',
        GPSLongitude: 0,
        GPSLongitudeRef: 'E',
      });
      expect(withRefs.latitude).toBeNull();
      expect(withRefs.longitude).toBeNull();

      const withoutRefs = raw({ GPSLatitude: [0, 0, 0], GPSLongitude: [0, 0, 0] });
      expect(withoutRefs.latitude).toBeNull();
      expect(withoutRefs.longitude).toBeNull();
    });

    it('keeps a single zero when the other coordinate is a real value', () => {
      const parsed = raw({ GPSLatitude: 0, GPSLatitudeRef: 'N', GPSLongitude: 19.0402 });
      expect(parsed.latitude).toBe(0);
      expect(parsed.longitude).toBeCloseTo(19.0402, 4);
    });

    it('passes real decimal coordinates through unchanged', () => {
      const parsed = raw({
        GPSLatitude: 47.4979,
        GPSLatitudeRef: 'N',
        GPSLongitude: 19.0402,
        GPSLongitudeRef: 'E',
      });
      expect(parsed.latitude).toBeCloseTo(47.4979, 4);
      expect(parsed.longitude).toBeCloseTo(19.0402, 4);
    });
  });

  describe('bearing', () => {
    it('passes a number through, rounded to 2 decimals', () => {
      expect(raw({ GPSImgDirection: 270.5 }).bearing).toBe(270.5);
      expect(raw({ GPSImgDirection: 270.456 }).bearing).toBe(270.46);
      expect(raw({ GPSImgDirection: 0 }).bearing).toBe(0);
    });

    it('parses a numeric string', () => {
      expect(raw({ GPSImgDirection: '180.567' }).bearing).toBe(180.57);
    });

    it('returns null for a non-numeric string', () => {
      expect(raw({ GPSImgDirection: 'eszak' }).bearing).toBeNull();
    });

    it('returns null for null and undefined', () => {
      expect(raw({ GPSImgDirection: null }).bearing).toBeNull();
      expect(raw({ GPSImgDirection: undefined }).bearing).toBeNull();
      expect(raw({}).bearing).toBeNull();
    });
  });

  describe('aperture', () => {
    it('accepts a plain number', () => {
      expect(raw({ FNumber: 1.8 }).aperture).toBe(1.8);
      expect(raw({ FNumber: 2.7999 }).aperture).toBe(2.8);
    });

    it('converts a [9, 5] rational pair to 1.8', () => {
      expect(raw({ FNumber: [9, 5] }).aperture).toBe(1.8);
    });

    it('parses a numeric string', () => {
      expect(raw({ FNumber: '2.8' }).aperture).toBe(2.8);
    });

    it('returns null for an invalid rational pair instead of falling back to string parsing', () => {
      expect(raw({ FNumber: [9, 0] }).aperture).toBeNull();
      expect(raw({ FNumber: [9] }).aperture).toBeNull();
      expect(raw({ FNumber: [] }).aperture).toBeNull();
      expect(raw({ FNumber: [9, 5, 1] }).aperture).toBeNull();
      expect(raw({ FNumber: ['9', '5'] }).aperture).toBeNull();
    });

    it('still accepts plain numbers and numeric strings', () => {
      expect(raw({ FNumber: 9 }).aperture).toBe(9);
      expect(raw({ FNumber: '9' }).aperture).toBe(9);
      expect(raw({ FNumber: '1.8' }).aperture).toBe(1.8);
    });

    it('returns null for a non-numeric value', () => {
      expect(raw({ FNumber: 'rekesz' }).aperture).toBeNull();
      expect(raw({ FNumber: null }).aperture).toBeNull();
    });
  });

  describe('shutterSpeed', () => {
    it('formats a [1, 120] rational pair as "1/120"', () => {
      expect(raw({ ExposureTime: [1, 120] }).shutterSpeed).toBe('1/120');
    });

    it('reduces a non-unit numerator by the greatest common divisor', () => {
      expect(raw({ ExposureTime: [2, 240] }).shutterSpeed).toBe('1/120');
      expect(raw({ ExposureTime: [10, 25] }).shutterSpeed).toBe('2/5');
    });

    it('converts a decimal below 1 to "1/N"', () => {
      expect(raw({ ExposureTime: 0.008333 }).shutterSpeed).toBe('1/120');
      expect(raw({ ExposureTime: 0.5 }).shutterSpeed).toBe('1/2');
    });

    it('adds the "s" suffix from 1 second upwards', () => {
      expect(raw({ ExposureTime: 1 }).shutterSpeed).toBe('1s');
      expect(raw({ ExposureTime: 2.5 }).shutterSpeed).toBe('2.5s');
    });

    it('returns null for zero and negative values', () => {
      expect(raw({ ExposureTime: 0 }).shutterSpeed).toBeNull();
      expect(raw({ ExposureTime: -0.5 }).shutterSpeed).toBeNull();
    });
  });

  describe('iso', () => {
    it('accepts ISOSpeedRatings as a number', () => {
      expect(raw({ ISOSpeedRatings: 100 }).iso).toBe(100);
    });

    it('takes the first element when ISOSpeedRatings is an array', () => {
      expect(raw({ ISOSpeedRatings: [200, 0] }).iso).toBe(200);
    });

    it('parses a numeric string', () => {
      expect(raw({ ISOSpeedRatings: '400' }).iso).toBe(400);
    });

    it('falls back to PhotographicSensitivity', () => {
      expect(raw({ PhotographicSensitivity: 800 }).iso).toBe(800);
      expect(raw({ ISOSpeedRatings: null, PhotographicSensitivity: 800 }).iso).toBe(800);
      expect(raw({ ISOSpeedRatings: 100, PhotographicSensitivity: 800 }).iso).toBe(100);
    });

    it('returns null for a non-numeric value', () => {
      expect(raw({ ISOSpeedRatings: 'magas' }).iso).toBeNull();
      expect(raw({ ISOSpeedRatings: null, PhotographicSensitivity: null }).iso).toBeNull();
    });
  });

  describe('combined EXIF object', () => {
    it('normalises every field of a realistic payload', () => {
      expect(
        raw({
          DateTimeOriginal: '2024:06:15 14:32:00',
          GPSLatitude: [47, 30, 0],
          GPSLatitudeRef: 'N',
          GPSLongitude: [19, 15, 0],
          GPSLongitudeRef: 'E',
          GPSImgDirection: 270.456,
          FNumber: [9, 5],
          ExposureTime: [1, 120],
          ISOSpeedRatings: [100],
          Make: 'Apple',
          Model: 'iPhone 15',
        }),
      ).toEqual({
        createdAt: '2024-06-15T14:32:00',
        latitude: 47.5,
        longitude: 19.25,
        bearing: 270.46,
        aperture: 1.8,
        shutterSpeed: '1/120',
        iso: 100,
      });
    });
  });
});
