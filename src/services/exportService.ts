// exportService – metaadat export GeoJSON és CSV formátumban

import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { getAllCategories } from '@/db/categoryRepository';
import { Photo } from '@/db/types';
import { getPhotos } from '@/services/photoService';

export type ExportFormat = 'geojson' | 'csv';

export type CategoryNames = Map<number, string>;

const CSV_COLUMNS = [
  'id',
  'title',
  'description',
  'created_at',
  'added_at',
  'latitude',
  'longitude',
  'bearing',
  'width',
  'height',
  'aperture',
  'shutter_speed',
  'iso',
  'category',
  'tags',
  'uri',
] as const;

const TAG_SEPARATOR = '; ';

function categoryName(photo: Photo, categoryNames: CategoryNames): string | null {
  if (photo.category_id === null) return null;
  return categoryNames.get(photo.category_id) ?? null;
}

function tagList(photo: Photo): string {
  return (photo.tags ?? []).map(tag => tag.name).join(TAG_SEPARATOR);
}

export function toGeoJSON(photos: Photo[], categoryNames: CategoryNames): string {
  const features = photos.map(photo => ({
    type: 'Feature' as const,
    id: photo.id,
    // GeoJSON tengelysorrend: [hosszúság, szélesség] – a tárolt/megjelenített sorrend fordítottja
    geometry:
      photo.latitude === null || photo.longitude === null
        ? null
        : { type: 'Point' as const, coordinates: [photo.longitude, photo.latitude] },
    properties: {
      title: photo.title,
      description: photo.description,
      created_at: photo.created_at,
      added_at: photo.added_at,
      category: categoryName(photo, categoryNames),
      tags: tagList(photo),
      bearing: photo.bearing,
      width: photo.width,
      height: photo.height,
      aperture: photo.aperture,
      shutter_speed: photo.shutter_speed,
      iso: photo.iso,
      uri: photo.uri,
    },
  }));

  return JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
}

/** RFC 4180 szerinti idézőjelezés. */
function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCSV(photos: Photo[], categoryNames: CategoryNames): string {
  const rows = [CSV_COLUMNS.join(',')];

  for (const photo of photos) {
    const cells: (string | number | null | undefined)[] = [
      photo.id,
      photo.title,
      photo.description,
      photo.created_at,
      photo.added_at,
      photo.latitude,
      photo.longitude,
      photo.bearing,
      photo.width,
      photo.height,
      photo.aperture,
      photo.shutter_speed,
      photo.iso,
      categoryName(photo, categoryNames),
      tagList(photo),
      photo.uri,
    ];
    rows.push(cells.map(escapeCell).join(','));
  }

  // CRLF, mert a fájl első olvasója jellemzően az Excel
  return rows.join('\r\n');
}

export function exportFileName(format: ExportFormat, now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`;

  return `momentsmap-${stamp}.${format === 'geojson' ? 'geojson' : 'csv'}`;
}

const MIME_TYPES: Record<ExportFormat, string> = {
  geojson: 'application/geo+json',
  csv: 'text/csv',
};

const UTIS: Record<ExportFormat, string> = {
  geojson: 'public.json',
  csv: 'public.comma-separated-values-text',
};

/**
 * A fájl a gyorsítótárba kerül: csak addig kell élnie, amíg a felhasználó
 * elküldi valahová.
 */
async function shareContents(format: ExportFormat, contents: string): Promise<void> {
  const file = new File(Paths.cache, exportFileName(format));
  file.create({ overwrite: true, intermediates: true });
  file.write(contents);

  try {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: MIME_TYPES[format],
        dialogTitle: 'Metaadatok exportálása',
        UTI: UTIS[format],
      });
      return;
    }
  } catch {
    // A telepített fejlesztői build még nem tartalmazhatja az expo-sharing
    // natív modulját, ezért itt nem állunk meg, hanem visszaesünk a Share API-ra.
  }

  await Share.share({ message: contents });
}

export async function exportPhotos(format: ExportFormat): Promise<void> {
  const [photos, categories] = await Promise.all([getPhotos(), getAllCategories()]);

  if (photos.length === 0) {
    throw new Error('Nincs exportálható fotó.');
  }

  const categoryNames: CategoryNames = new Map(categories.map(c => [c.id, c.name]));
  const contents =
    format === 'geojson' ? toGeoJSON(photos, categoryNames) : toCSV(photos, categoryNames);

  await shareContents(format, contents);
}
