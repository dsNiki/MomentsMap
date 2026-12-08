// clusterService unit tesztek – locatedPhotos, prepareMarkers, boundsRegion

import type { Region } from 'react-native-maps';

import { Photo } from '@/db/types';
import {
  boundsRegion,
  ClusterMarkerData,
  locatedPhotos,
  MarkerData,
  prepareMarkers,
} from '@/services/clusterService';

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

const ids = (photos: Photo[]) => photos.map(p => p.id);

// A rács cellamérete delta / 8, a cellaindex Math.floor(koordinata / cellameret).
const ZOOMED_OUT: Region = {
  latitude: 47.0,
  longitude: 19.0,
  latitudeDelta: 0.8, // cella: 0.1
  longitudeDelta: 0.8,
};

const ZOOMED_IN: Region = {
  latitude: 47.0,
  longitude: 19.0,
  latitudeDelta: 0.008, // cella: 0.001
  longitudeDelta: 0.008,
};

const FALLBACK: Region = {
  latitude: 47.4979,
  longitude: 19.0402,
  latitudeDelta: 2,
  longitudeDelta: 2,
};

const isCluster = (marker: MarkerData): marker is ClusterMarkerData => marker.type === 'cluster';

describe('clusterService', () => {
  describe('locatedPhotos', () => {
    it('returns an empty array for an empty input', () => {
      expect(locatedPhotos([])).toEqual([]);
    });

    it('keeps only photos that have both coordinates', () => {
      const full = makePhoto({ latitude: 47.1, longitude: 19.1 });
      const noLatitude = makePhoto({ latitude: null, longitude: 19.1 });
      const noLongitude = makePhoto({ latitude: 47.1, longitude: null });
      const neither = makePhoto();

      const result = locatedPhotos([full, noLatitude, noLongitude, neither]);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ photo: full, latitude: 47.1, longitude: 19.1 });
    });

    it('keeps zero coordinates (null Island is a valid location)', () => {
      const origin = makePhoto({ latitude: 0, longitude: 0 });

      expect(locatedPhotos([origin])).toEqual([{ photo: origin, latitude: 0, longitude: 0 }]);
    });

    it('preserves the input order and the photo object identity', () => {
      const first = makePhoto({ latitude: 3, longitude: 3 });
      const skipped = makePhoto({ latitude: null, longitude: 9 });
      const second = makePhoto({ latitude: 1, longitude: 1 });

      const result = locatedPhotos([first, skipped, second]);

      expect(ids(result.map(item => item.photo))).toEqual([first.id, second.id]);
      expect(result[0].photo).toBe(first);
      expect(result[1].photo).toBe(second);
    });

    it('does not mutate its input', () => {
      const photos = [
        makePhoto({ latitude: 47.1, longitude: 19.1 }),
        makePhoto({ latitude: null, longitude: null }),
      ];
      const snapshot = JSON.parse(JSON.stringify(photos));

      locatedPhotos(photos);

      expect(photos).toEqual(snapshot);
    });
  });

  describe('prepareMarkers', () => {
    it('returns an empty array for an empty photo list', () => {
      expect(prepareMarkers([], ZOOMED_OUT)).toEqual([]);
    });

    it('returns an empty array when no photo has coordinates', () => {
      const photos = [makePhoto(), makePhoto({ latitude: 47.1, longitude: null })];

      expect(prepareMarkers(photos, ZOOMED_OUT)).toEqual([]);
    });

    it('emits a photo marker for a cell that holds a single photo', () => {
      const photo = makePhoto({ latitude: 47.01, longitude: 19.01 });

      const markers = prepareMarkers([photo], ZOOMED_OUT);

      expect(markers).toEqual([
        {
          type: 'photo',
          key: `photo-${photo.id}`,
          latitude: 47.01,
          longitude: 19.01,
          photo,
        },
      ]);
    });

    it('emits a cluster marker at the centroid for a cell that holds several photos', () => {
      // Mindhárom a lat 47.0..47.1 / lon 19.0..19.1 cellába esik.
      const a = makePhoto({ latitude: 47.01, longitude: 19.01 });
      const b = makePhoto({ latitude: 47.02, longitude: 19.02 });
      const c = makePhoto({ latitude: 47.03, longitude: 19.06 });

      const markers = prepareMarkers([a, b, c], ZOOMED_OUT);

      expect(markers).toHaveLength(1);
      const [marker] = markers;
      expect(marker.type).toBe('cluster');
      if (!isCluster(marker)) throw new Error('expected a cluster marker');

      expect(marker.count).toBe(3);
      expect(ids(marker.photos)).toEqual([a.id, b.id, c.id]);
      expect(marker.latitude).toBeCloseTo((47.01 + 47.02 + 47.03) / 3, 10);
      expect(marker.longitude).toBeCloseTo((19.01 + 19.02 + 19.06) / 3, 10);
    });

    it('merges on a zoomed-out region the photos a zoomed-in region keeps separate', () => {
      const a = makePhoto({ latitude: 47.01, longitude: 19.01 });
      const b = makePhoto({ latitude: 47.02, longitude: 19.02 });

      const zoomedIn = prepareMarkers([a, b], ZOOMED_IN);
      expect(zoomedIn).toHaveLength(2);
      expect(zoomedIn.every(marker => marker.type === 'photo')).toBe(true);
      expect(zoomedIn.map(marker => marker.key).sort()).toEqual(
        [`photo-${a.id}`, `photo-${b.id}`].sort(),
      );

      const zoomedOut = prepareMarkers([a, b], ZOOMED_OUT);
      expect(zoomedOut).toHaveLength(1);
      expect(zoomedOut[0].type).toBe('cluster');
    });

    it('leaves photos without coordinates out of the markers', () => {
      const located = makePhoto({ latitude: 47.01, longitude: 19.01 });
      const noLatitude = makePhoto({ latitude: null, longitude: 19.01 });
      const noLongitude = makePhoto({ latitude: 47.01, longitude: null });

      const markers = prepareMarkers([located, noLatitude, noLongitude], ZOOMED_OUT);

      expect(markers).toHaveLength(1);
      expect(markers[0].key).toBe(`photo-${located.id}`);
    });

    it('known, intentional behaviour: two very close photos stay separate when a cell boundary falls between them', () => {
      // A csoportosítás egy abszolút rácshoz igazodik, nem a fotók egymáshoz mért
      // távolságához. 0.1-es cellánál a 47.1 egy cellahatár, ezért a 0.0002 fokra
      // (kb. 22 m) lévő két fotó külön markeren marad, míg a 0.01 fokra (kb. 1,1 km)
      // lévő pár egy cellába esik.
      const below = makePhoto({ latitude: 47.0999, longitude: 19.05 });
      const above = makePhoto({ latitude: 47.1001, longitude: 19.05 });

      const markers = prepareMarkers([below, above], ZOOMED_OUT);

      expect(markers).toHaveLength(2);
      expect(markers.map(marker => marker.type)).toEqual(['photo', 'photo']);

      const farApart = [
        makePhoto({ latitude: 47.01, longitude: 19.05 }),
        makePhoto({ latitude: 47.09, longitude: 19.05 }),
      ];
      expect(prepareMarkers(farApart, ZOOMED_OUT)).toHaveLength(1);
    });

    it('falls back to the minimum cell size for a zero or near-zero delta', () => {
      const zeroDelta: Region = {
        latitude: 47.01,
        longitude: 19.01,
        latitudeDelta: 0,
        longitudeDelta: 0,
      };
      const nearZeroDelta: Region = { ...zeroDelta, latitudeDelta: 1e-12, longitudeDelta: 1e-12 };

      const samePlaceA = makePhoto({ latitude: 47.01, longitude: 19.01 });
      const samePlaceB = makePhoto({ latitude: 47.01, longitude: 19.01 });
      const elsewhere = makePhoto({ latitude: 48.5, longitude: 20.5 });
      const photos = [samePlaceA, samePlaceB, elsewhere];

      for (const region of [zeroDelta, nearZeroDelta]) {
        const markers = prepareMarkers(photos, region);

        expect(markers).toHaveLength(2);
        for (const marker of markers) {
          expect(Number.isFinite(marker.latitude)).toBe(true);
          expect(Number.isFinite(marker.longitude)).toBe(true);
        }

        const cluster = markers.find(isCluster);
        expect(cluster?.count).toBe(2);
        expect(ids(cluster?.photos ?? [])).toEqual([samePlaceA.id, samePlaceB.id]);
        expect(markers.find(marker => marker.type === 'photo')?.key).toBe(`photo-${elsewhere.id}`);
      }
    });

    it('does not mutate its input', () => {
      const photos = [
        makePhoto({ latitude: 47.01, longitude: 19.01 }),
        makePhoto({ latitude: 47.02, longitude: 19.02 }),
        makePhoto({ latitude: null, longitude: null }),
      ];
      const snapshot = JSON.parse(JSON.stringify(photos));

      prepareMarkers(photos, ZOOMED_OUT);

      expect(photos).toEqual(snapshot);
    });
  });

  describe('boundsRegion', () => {
    it('returns the fallback unchanged for an empty photo list', () => {
      expect(boundsRegion([], FALLBACK)).toBe(FALLBACK);
    });

    it('returns the fallback unchanged when no photo has coordinates', () => {
      const photos = [makePhoto(), makePhoto({ latitude: null, longitude: 19.1 })];

      expect(boundsRegion(photos, FALLBACK)).toBe(FALLBACK);
    });

    it('centres on a single photo and floors the deltas at minDelta', () => {
      const photo = makePhoto({ latitude: 47.25, longitude: 19.75 });

      expect(boundsRegion([photo], FALLBACK)).toEqual({
        latitude: 47.25,
        longitude: 19.75,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      });
    });

    it('centres on the bounding box and scales the deltas by the padding', () => {
      const photos = [
        makePhoto({ latitude: 47.0, longitude: 19.0 }),
        makePhoto({ latitude: 47.5, longitude: 19.0 }),
        makePhoto({ latitude: 48.0, longitude: 20.0 }),
      ];

      const region = boundsRegion(photos, FALLBACK);

      expect(region.latitude).toBeCloseTo(47.5, 10);
      expect(region.longitude).toBeCloseTo(19.5, 10);
      expect(region.latitudeDelta).toBeCloseTo(1 * 1.6, 10);
      expect(region.longitudeDelta).toBeCloseTo(1 * 1.6, 10);
    });

    it('applies the minDelta floor when the extent is tiny', () => {
      const photos = [
        makePhoto({ latitude: 47.0, longitude: 19.0 }),
        makePhoto({ latitude: 47.00001, longitude: 19.00001 }),
      ];

      const region = boundsRegion(photos, FALLBACK);

      expect(region.latitudeDelta).toBe(0.005);
      expect(region.longitudeDelta).toBe(0.005);
    });

    it('honours explicit padding and minDelta arguments', () => {
      const photos = [
        makePhoto({ latitude: 47.0, longitude: 19.0 }),
        makePhoto({ latitude: 47.2, longitude: 19.4 }),
      ];

      const region = boundsRegion(photos, FALLBACK, 3, 0.001);

      expect(region.latitudeDelta).toBeCloseTo(0.2 * 3, 10);
      expect(region.longitudeDelta).toBeCloseTo(0.4 * 3, 10);

      const floored = boundsRegion(photos, FALLBACK, 0, 0.123);
      expect(floored.latitudeDelta).toBe(0.123);
      expect(floored.longitudeDelta).toBe(0.123);
    });

    it('computes the centre correctly for negative coordinates', () => {
      const photos = [
        makePhoto({ latitude: -22.9, longitude: -43.2 }),
        makePhoto({ latitude: -34.6, longitude: -58.4 }),
      ];

      const region = boundsRegion(photos, FALLBACK);

      expect(region.latitude).toBeCloseTo((-22.9 + -34.6) / 2, 10);
      expect(region.longitude).toBeCloseTo((-43.2 + -58.4) / 2, 10);
      expect(region.latitudeDelta).toBeCloseTo(11.7 * 1.6, 10);
      expect(region.longitudeDelta).toBeCloseTo(15.2 * 1.6, 10);
    });

    it('does not mutate its input', () => {
      const photos = [
        makePhoto({ latitude: 47.0, longitude: 19.0 }),
        makePhoto({ latitude: 48.0, longitude: 20.0 }),
      ];
      const snapshot = JSON.parse(JSON.stringify(photos));

      boundsRegion(photos, FALLBACK);

      expect(photos).toEqual(snapshot);
    });
  });
});
