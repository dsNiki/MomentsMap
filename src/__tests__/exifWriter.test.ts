// exifWriter unit tesztek – a tiszta függvények (degToDmsRational, toExifDateTime, buildExif)

import { ExifIFD, GPSIFD, ImageIFD, PiexifObject } from 'piexifjs';

import {
  buildExif,
  degToDmsRational,
  ExifWriteData,
  parseExifObject,
  toExifDateTime,
} from '@/services/exifWriter';

const data = (overrides: Partial<ExifWriteData> = {}): ExifWriteData => ({
  latitude: null,
  longitude: null,
  bearing: null,
  createdAt: null,
  ...overrides,
});

/** Az exifService dmsToDecimal-jának aritmetikája (az ott privát). */
const dmsToDecimal = (dms: [number, number][]): number => {
  const [d, m, s] = dms.map(([numerator, denominator]) => numerator / denominator);
  return d + m / 60 + s / 3600;
};

describe('exifWriter', () => {
  describe('degToDmsRational', () => {
    it('converts a known value to degrees, minutes and hundredths of seconds', () => {
      const [deg, min, sec] = degToDmsRational(47.4979);
      expect(deg).toEqual([47, 1]);
      expect(min).toEqual([29, 1]);
      expect(sec[1]).toBe(100);
      expect(sec[0]).toBeCloseTo(5244, 0);
    });

    it('drops the sign for a negative input', () => {
      expect(degToDmsRational(-47.4979)).toEqual(degToDmsRational(47.4979));
    });

    it('returns zero minutes and seconds for a whole degree', () => {
      expect(degToDmsRational(19)).toEqual([
        [19, 1],
        [0, 1],
        [0, 100],
      ]);
    });
  });

  describe('toExifDateTime', () => {
    it('formats an ISO timestamp with colons and zero padding', () => {
      expect(toExifDateTime('2024-06-05T04:03:02')).toBe('2024:06:05 04:03:02');
    });

    it('returns null for an unparsable string', () => {
      expect(toExifDateTime('nem datum')).toBeNull();
    });

    it('formats a date-only input as midnight', () => {
      expect(toExifDateTime('2024-06-15')).toMatch(/^2024:06:1[45] \d{2}:\d{2}:\d{2}$/);
    });
  });

  describe('buildExif', () => {
    it('sets the N and E references for positive coordinates', () => {
      const exif = buildExif(data({ latitude: 47.4979, longitude: 19.0402 }));
      expect(exif.GPS?.[GPSIFD.GPSLatitudeRef]).toBe('N');
      expect(exif.GPS?.[GPSIFD.GPSLongitudeRef]).toBe('E');
      expect(exif.GPS?.[GPSIFD.GPSLatitude]).toEqual(degToDmsRational(47.4979));
      expect(exif.GPS?.[GPSIFD.GPSLongitude]).toEqual(degToDmsRational(19.0402));
    });

    it('sets the S and W references for negative coordinates', () => {
      const exif = buildExif(data({ latitude: -33.8688, longitude: -70.6693 }));
      expect(exif.GPS?.[GPSIFD.GPSLatitudeRef]).toBe('S');
      expect(exif.GPS?.[GPSIFD.GPSLongitudeRef]).toBe('W');
    });

    it('omits the GPS coordinate tags when either coordinate is null', () => {
      expect(buildExif(data({ latitude: 47.4979 })).GPS).toEqual({});
      expect(buildExif(data({ longitude: 19.0402 })).GPS).toEqual({});
      expect(buildExif(data()).GPS).toEqual({});
    });

    it('sets the bearing reference and value', () => {
      const exif = buildExif(data({ bearing: 270.5 }));
      expect(exif.GPS?.[GPSIFD.GPSImgDirectionRef]).toBe('M');
      expect(exif.GPS?.[GPSIFD.GPSImgDirection]).toEqual([27050, 100]);
    });

    it('sets both date tags from createdAt', () => {
      const exif = buildExif(data({ createdAt: '2024-06-15T14:32:00' }));
      expect(exif.Exif?.[ExifIFD.DateTimeOriginal]).toBe('2024:06:15 14:32:00');
      expect(exif['0th']?.[ImageIFD.DateTime]).toBe('2024:06:15 14:32:00');
    });

    it('leaves the date tags unset for an invalid createdAt', () => {
      const exif = buildExif(data({ createdAt: 'nem datum' }));
      expect(exif.Exif).toEqual({});
      expect(exif['0th']).toEqual({});
    });

    it('preserves an unrelated pre-existing tag', () => {
      const existing: PiexifObject = {
        '0th': { [ImageIFD.Make]: 'Apple' },
        Exif: { [ExifIFD.LensModel]: 'wide' },
        GPS: {},
        thumbnail: null,
      };

      const exif = buildExif(data({ bearing: 10 }), existing);
      expect(exif['0th']?.[ImageIFD.Make]).toBe('Apple');
      expect(exif.Exif?.[ExifIFD.LensModel]).toBe('wide');
      expect(exif.thumbnail).toBeNull();
    });

    it('does not mutate the existing object', () => {
      const existing: PiexifObject = { '0th': {}, Exif: {}, GPS: {} };
      const snapshot = JSON.stringify(existing);

      buildExif(
        data({ latitude: 1, longitude: 2, bearing: 3, createdAt: '2024-06-15T14:32:00' }),
        existing,
      );

      expect(JSON.stringify(existing)).toBe(snapshot);
    });
  });

  describe('parseExifObject', () => {
    it('reads back everything buildExif wrote', () => {
      const parsed = parseExifObject(
        buildExif(
          data({
            latitude: 47.4979,
            longitude: 19.0402,
            bearing: 270.5,
            createdAt: '2024-06-15T14:32:00',
          }),
        ),
      );

      expect(parsed.latitude).toBeCloseTo(47.4979, 4);
      expect(parsed.longitude).toBeCloseTo(19.0402, 4);
      expect(parsed.bearing).toBe(270.5);
      expect(parsed.dateTimeOriginal).toBe('2024:06:15 14:32:00');
    });

    it('keeps the sign of negative coordinates via the reference tags', () => {
      const parsed = parseExifObject(buildExif(data({ latitude: -33.8688, longitude: -70.6693 })));

      expect(parsed.latitude).toBeCloseTo(-33.8688, 4);
      expect(parsed.longitude).toBeCloseTo(-70.6693, 4);
    });

    it('returns all nulls for an empty object', () => {
      expect(parseExifObject({})).toEqual({
        latitude: null,
        longitude: null,
        bearing: null,
        dateTimeOriginal: null,
      });
    });

    it('returns null coordinates for a truncated GPS array', () => {
      const parsed = parseExifObject({
        GPS: {
          [GPSIFD.GPSLatitude]: [
            [47, 1],
            [29, 1],
          ],
          [GPSIFD.GPSLatitudeRef]: 'N',
          [GPSIFD.GPSLongitude]: [[19, 1]],
          [GPSIFD.GPSLongitudeRef]: 'E',
        },
      });

      expect(parsed.latitude).toBeNull();
      expect(parsed.longitude).toBeNull();
    });

    it('treats a zeroed-out 0,0 coordinate pair as missing', () => {
      const parsed = parseExifObject({
        GPS: {
          [GPSIFD.GPSLatitude]: [
            [0, 1],
            [0, 1],
            [0, 100],
          ],
          [GPSIFD.GPSLatitudeRef]: 'N',
          [GPSIFD.GPSLongitude]: [
            [0, 1],
            [0, 1],
            [0, 100],
          ],
          [GPSIFD.GPSLongitudeRef]: 'E',
        },
      });

      expect(parsed.latitude).toBeNull();
      expect(parsed.longitude).toBeNull();
    });

    it('keeps a single zero coordinate when the other one is a real value', () => {
      const parsed = parseExifObject(buildExif(data({ latitude: 0, longitude: 19.0402 })));

      expect(parsed.latitude).toBe(0);
      expect(parsed.longitude).toBeCloseTo(19.0402, 4);
    });

    it('returns a null bearing when the denominator is zero', () => {
      const parsed = parseExifObject({ GPS: { [GPSIFD.GPSImgDirection]: [27050, 0] } });
      expect(parsed.bearing).toBeNull();
    });

    it('falls back to the 0th DateTime when DateTimeOriginal is absent', () => {
      const parsed = parseExifObject({
        '0th': { [ImageIFD.DateTime]: '2024:06:15 14:32:00' },
        Exif: {},
      });

      expect(parsed.dateTimeOriginal).toBe('2024:06:15 14:32:00');
    });
  });

  describe('round trip', () => {
    it.each([47.4979, 19.0402, 0, 89.999999, -33.8688, 180])(
      'converts %p back to within 0.0001 degrees',
      value => {
        expect(dmsToDecimal(degToDmsRational(value))).toBeCloseTo(Math.abs(value), 4);
      },
    );
  });
});
