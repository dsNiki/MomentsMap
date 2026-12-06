// exportService unit tesztek – csak a tiszta szerializálók: toGeoJSON, toCSV, exportFileName

import { Photo } from '@/db/types';
import { CategoryNames, exportFileName, toCSV, toGeoJSON } from '@/services/exportService';

let nextId = 1;

function makePhoto(overrides: Partial<Photo> = {}): Photo {
  return {
    id: nextId++,
    uri: 'file:///photo.jpg',
    title: null,
    description: null,
    created_at: null,
    latitude: null,
    longitude: null,
    bearing: null,
    width: null,
    height: null,
    aperture: null,
    shutter_speed: null,
    iso: null,
    category_id: null,
    added_at: '2024-01-01T00:00:00',
    ...overrides,
  };
}

const CATEGORY_NAMES: CategoryNames = new Map([
  [1, 'Természet'],
  [2, 'Város'],
]);

const HEADER =
  'id,title,description,created_at,added_at,latitude,longitude,bearing,width,height,aperture,shutter_speed,iso,category,tags,uri';

describe('exportService', () => {
  describe('toGeoJSON', () => {
    it('produces a FeatureCollection with one feature per photo', () => {
      const photos = [makePhoto(), makePhoto(), makePhoto()];
      const result = JSON.parse(toGeoJSON(photos, CATEGORY_NAMES));

      expect(result.type).toBe('FeatureCollection');
      expect(result.features).toHaveLength(3);
      expect(result.features.map((f: { id: number }) => f.id)).toEqual(photos.map(p => p.id));
      expect(result.features[0].type).toBe('Feature');
    });

    it('writes coordinates in [longitude, latitude] order', () => {
      const photo = makePhoto({ latitude: 47.5, longitude: 19.05 });
      const result = JSON.parse(toGeoJSON([photo], CATEGORY_NAMES));

      expect(result.features[0].geometry).toEqual({
        type: 'Point',
        coordinates: [19.05, 47.5],
      });
    });

    it('sets geometry to null when either coordinate is missing', () => {
      const photos = [
        makePhoto({ latitude: null, longitude: null }),
        makePhoto({ latitude: 47.5, longitude: null }),
        makePhoto({ latitude: null, longitude: 19.05 }),
      ];
      const result = JSON.parse(toGeoJSON(photos, CATEGORY_NAMES));

      expect(result.features).toHaveLength(3);
      for (const feature of result.features) {
        expect(feature.geometry).toBeNull();
      }
    });

    it('resolves the category name from the map', () => {
      const result = JSON.parse(toGeoJSON([makePhoto({ category_id: 2 })], CATEGORY_NAMES));
      expect(result.features[0].properties.category).toBe('Város');
    });

    it('uses null for an unknown or null category id', () => {
      const result = JSON.parse(
        toGeoJSON(
          [makePhoto({ category_id: 99 }), makePhoto({ category_id: null })],
          CATEGORY_NAMES,
        ),
      );
      expect(result.features[0].properties.category).toBeNull();
      expect(result.features[1].properties.category).toBeNull();
    });

    it('joins tag names with a semicolon', () => {
      const photo = makePhoto({
        tags: [
          { id: 1, name: 'hegyek' },
          { id: 2, name: 'tó' },
        ],
      });
      const result = JSON.parse(toGeoJSON([photo], CATEGORY_NAMES));
      expect(result.features[0].properties.tags).toBe('hegyek; tó');
    });
  });

  describe('toCSV', () => {
    it('starts with the documented header row', () => {
      expect(toCSV([], CATEGORY_NAMES)).toBe(HEADER);
      expect(toCSV([makePhoto()], CATEGORY_NAMES).split('\r\n')[0]).toBe(HEADER);
    });

    it('quotes cells containing a comma, a quote or a newline', () => {
      const photo = makePhoto({
        title: 'Balaton, este',
        description: 'A „tó” 12" hosszan',
        shutter_speed: 'egy\nkettő',
      });
      const row = toCSV([photo], CATEGORY_NAMES).split('\r\n')[1];

      expect(row).toContain('"Balaton, este"');
      expect(row).toContain('"A „tó” 12"" hosszan"');
      expect(row).toContain('"egy\nkettő"');
    });

    it('writes an empty cell for null values', () => {
      const photo = makePhoto({ id: 7, uri: 'file:///a.jpg', added_at: '2024-02-03T04:05:06' });
      const row = toCSV([photo], CATEGORY_NAMES).split('\r\n')[1];

      expect(row).toBe('7,,,,2024-02-03T04:05:06,,,,,,,,,,,file:///a.jpg');
    });

    it('separates rows with CRLF and emits photos + 1 rows', () => {
      const photos = [makePhoto(), makePhoto(), makePhoto()];
      const csv = toCSV(photos, CATEGORY_NAMES);

      expect(csv.split('\r\n')).toHaveLength(photos.length + 1);
      expect(csv).not.toMatch(/[^\r]\n/);
    });
  });

  describe('exportFileName', () => {
    it('builds the name from the injected local date', () => {
      const now = new Date(2024, 4, 7, 9, 3);

      expect(exportFileName('geojson', now)).toBe('momentsmap-20240507-0903.geojson');
      expect(exportFileName('csv', now)).toBe('momentsmap-20240507-0903.csv');
    });
  });
});
