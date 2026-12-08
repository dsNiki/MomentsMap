import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { router } from 'expo-router';
import { useContext } from 'react';
import { Alert, PermissionsAndroid, Platform } from 'react-native';

import { PendingPhoto, PendingPhotoContext } from '@/context/PendingPhotoContext';
import { ExifData, readExif } from '@/services/exifService';
import { readExifFromFile } from '@/services/exifWriter';
import { Coordinate, getCurrentCoordinates } from '@/services/locationService';

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  // `quality` szándékosan nincs beállítva: bármilyen érték újrakódolásra kényszeríti
  // a pickert, ami eldobja az EXIF metaadatokat.
  exif: true,
  // Androidon a rendszerszintű fotóválasztó nem ad MediaStore azonosítót, így nincs mihez
  // kérni a GPS-t a médiakönyvtárból. A legacy (MediaStore-alapú) választó viszont ad assetId-t.
  legacy: true,
};

/** Hány legfrissebb képet nézünk át, amikor assetId nélkül kell megtalálni a bejegyzést. */
const METADATA_SCAN_LIMIT = 300;

/** "2024:06:15 14:32:00" → "2024-06-15T14:32:00"; érvénytelen bemenetre null. */
function exifDateToIso(raw: string): string | null {
  const normalized = raw.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T');
  return isNaN(Date.parse(normalized)) ? null : normalized;
}

/**
 * A médiakönyvtár a legmegbízhatóbb GPS-forrás: Androidon a picker másolatából kinullázott
 * koordinátát is visszaadja, mert az ACCESS_MEDIA_LOCATION engedélyt tényleg felhasználja.
 * Soha nem dob hibát.
 */
async function readLocationByAssetId(
  assetId: string | null | undefined,
): Promise<Coordinate | null> {
  if (!assetId) return null;

  try {
    return await readLocationOfMediaLibraryId(assetId);
  } catch {
    return null;
  }
}

/** A 0,0 pár hiányzó adatot jelent, nem a Guineai-öblöt. */
async function readLocationOfMediaLibraryId(id: string): Promise<Coordinate | null> {
  const location = await new MediaLibrary.Asset(id).getLocation();
  if (!location) return null;
  if (location.latitude === 0 && location.longitude === 0) return null;

  return { latitude: location.latitude, longitude: location.longitude };
}

/** A fájlnév-alapú keresés részletei – a diagnosztika is ezt jeleníti meg. */
type MetadataLookup = {
  coordinate: Coordinate | null;
  scanned: number | null;
  matched: boolean;
  error: string | null;
};

/**
 * Tartalék út, ha a picker nem adott assetId-t: a médiakönyvtár legfrissebb képei között
 * fájlnév, annak híján méret alapján keresjük meg a bejegyzést. Több találatból a
 * legfrissebb nyer. Soha nem dob hibát.
 */
async function lookupLocationByMetadata(
  asset: ImagePicker.ImagePickerAsset,
): Promise<MetadataLookup> {
  try {
    const entries = await new MediaLibrary.Query()
      .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.IMAGE)
      .orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: false })
      .limit(METADATA_SCAN_LIMIT)
      .exeForMetadata();

    const byFileName =
      asset.fileName == null ? undefined : entries.find(e => e.filename === asset.fileName);

    const match =
      byFileName ??
      entries.find(entry => entry.width === asset.width && entry.height === asset.height);

    if (!match) {
      return { coordinate: null, scanned: entries.length, matched: false, error: null };
    }

    return {
      coordinate: await readLocationOfMediaLibraryId(match.id),
      scanned: entries.length,
      matched: true,
      error: null,
    };
  } catch (err) {
    return {
      coordinate: null,
      scanned: null,
      matched: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Először az assetId, és csak ha az nincs vagy nem adott pozíciót, akkor a fájlnév-keresés. */
async function readLocationFromMediaLibrary(
  asset: ImagePicker.ImagePickerAsset,
): Promise<Coordinate | null> {
  const byAssetId = await readLocationByAssetId(asset.assetId);
  if (byAssetId) return byAssetId;

  return (await lookupLocationByMetadata(asset)).coordinate;
}

/**
 * A fájl az elsődleges EXIF-forrás: az expo-image-picker Androidon nem adja vissza
 * a GPS-t az exif objektumban, ezért a piexifjs-szel olvasott fájlértékek töltik ki
 * a picker által nem szolgáltatott mezőket. Ha a koordináta még így is hiányzik,
 * a médiakönyvtár a harmadik forrás.
 */
async function resolveExif(asset: ImagePicker.ImagePickerAsset): Promise<ExifData> {
  const fromPicker = readExif(asset.exif as Record<string, unknown> | null | undefined);
  const merged: ExifData = { ...fromPicker };

  const fromFile = await readExifFromFile(asset.uri);
  if (fromFile) {
    // Koordináta csak párban értelmes
    const coordinatesMissing = merged.latitude == null || merged.longitude == null;
    if (coordinatesMissing && fromFile.latitude != null && fromFile.longitude != null) {
      merged.latitude = fromFile.latitude;
      merged.longitude = fromFile.longitude;
    }

    if (merged.bearing == null && fromFile.bearing != null) {
      merged.bearing = fromFile.bearing;
    }

    if (merged.createdAt == null && fromFile.dateTimeOriginal != null) {
      merged.createdAt = exifDateToIso(fromFile.dateTimeOriginal);
    }
  }

  if (merged.latitude == null || merged.longitude == null) {
    const fromMediaLibrary = await readLocationFromMediaLibrary(asset);
    if (fromMediaLibrary) {
      merged.latitude = fromMediaLibrary.latitude;
      merged.longitude = fromMediaLibrary.longitude;
    }
  }

  return merged;
}

/** IDEIGLENES DIAGNOSZTIKA – a médiakönyvtár válaszát nyersen mutatja, a hibát is. */
async function describeMediaLibraryLocation(assetId: string | null | undefined): Promise<string> {
  if (!assetId) return 'medialib(assetId): nincs assetId';

  try {
    const location = await new MediaLibrary.Asset(assetId).getLocation();
    return location === null
      ? 'medialib(assetId): null'
      : `medialib(assetId): lat=${location.latitude} lon=${location.longitude}`;
  } catch (err) {
    return `medialib(assetId): hiba: ${err instanceof Error ? err.message : String(err)}`;
  }
}

/** IDEIGLENES DIAGNOSZTIKA – a fájlnév-alapú tartalék keresés menetét mutatja. */
function describeMetadataLookup(lookup: MetadataLookup): string[] {
  if (lookup.error !== null) {
    return [`medialib(fajlnev): hiba: ${lookup.error}`];
  }

  const lines = [`medialib: ${lookup.scanned} bejegyzes`];
  const coordinate = lookup.coordinate;
  lines.push(
    `medialib(fajlnev): talalat=${lookup.matched ? 'igen' : 'nem'} ` +
      `lat=${coordinate?.latitude ?? '-'} lon=${coordinate?.longitude ?? '-'}`,
  );

  return lines;
}

/**
 * IDEIGLENES DIAGNOSZTIKA – törölhető, ha a galéria GPS-problémája tisztázódott.
 *
 * Megmutatja, mit ad vissza külön-külön a picker és a fájlból visszaolvasott EXIF,
 * hogy ne tippelni kelljen, melyik forrás hiányos. Soha nem dob hibát.
 */
export async function describePick(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  try {
    const lines: string[] = [
      `uri: ${asset.uri.slice(-44)}`,
      `mime: ${asset.mimeType ?? '-'}`,
      `fajlmeret: ${asset.fileSize ?? '-'}`,
      `fileName: ${asset.fileName ?? '-'}`,
      `meret: ${asset.width}x${asset.height}`,
    ];

    if (asset.exif == null) {
      lines.push('picker exif: nincs');
    } else {
      const keys = Object.keys(asset.exif);
      const gpsKeys = keys.filter(key => key.startsWith('GPS'));
      lines.push(
        `picker exif: ${keys.length} kulcs, ${gpsKeys.length > 0 ? gpsKeys.join(',') : 'GPS nincs'}`,
      );
    }

    const fromFile = await readExifFromFile(asset.uri);
    lines.push(
      fromFile === null
        ? 'fajl: null'
        : `fajl: lat=${fromFile.latitude} lon=${fromFile.longitude} ` +
            `dir=${fromFile.bearing} dt=${fromFile.dateTimeOriginal}`,
    );

    lines.push(`assetId: ${asset.assetId == null ? '-' : asset.assetId.slice(-24)}`);
    lines.push(await describeMediaLibraryLocation(asset.assetId));

    // A keresés a valódi sorrendet követi: csak akkor fut, ha az assetId nem adott pozíciót.
    const byAssetId = await readLocationByAssetId(asset.assetId);
    if (byAssetId) {
      lines.push('medialib(fajlnev): nem futott');
    } else {
      lines.push(...describeMetadataLookup(await lookupLocationByMetadata(asset)));
    }

    return lines.join('\n');
  } catch (err) {
    return `hiba: ${err instanceof Error ? err.message : String(err)}`;
  }
}

function toPendingPhoto(
  asset: ImagePicker.ImagePickerAsset,
  exif: ExifData,
  deviceLocation: Coordinate | null = null,
): PendingPhoto {
  return {
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    exif,
    deviceLocation,
  };
}

/** Kamera megnyitása engedélykéréssel. Megszakítás vagy elutasítás esetén null. */
export async function pickFromCamera(): Promise<PendingPhoto | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Kameraengedély szükséges',
      permission.canAskAgain
        ? 'Fénykép készítéséhez engedélyezd a kamera használatát.'
        : 'A kameraengedély meg lett tagadva. Az eszköz beállításaiban engedélyezheted.',
    );
    return null;
  }

  const result = await ImagePicker.launchCameraAsync(PICKER_OPTIONS);
  if (result.canceled) return null;

  const asset = result.assets[0];
  const exif = await resolveExif(asset);
  const needsLocation = exif.latitude == null || exif.longitude == null;
  const deviceLocation = needsLocation ? await getCurrentCoordinates() : null;

  return toPendingPhoto(asset, exif, deviceLocation);
}

/** Galéria megnyitása engedélykéréssel. Megszakítás vagy elutasítás esetén null. */
export async function pickFromGallery(): Promise<PendingPhoto | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Galériaengedély szükséges',
      permission.canAskAgain
        ? 'Kép kiválasztásához engedélyezd a galéria elérését.'
        : 'A galériaengedély meg lett tagadva. Az eszköz beállításaiban engedélyezheted.',
    );
    return null;
  }

  try {
    // A médiaolvasási engedélynek előbb meg kell lennie, különben az ACCESS_MEDIA_LOCATION
    // kérése értelmezhetetlen.
    await MediaLibrary.requestPermissionsAsync();
  } catch {
    // szándékosan elnyelve
  }

  if (Platform.OS === 'android') {
    try {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_MEDIA_LOCATION);
    } catch {
      // szándékosan elnyelve
    }
  }

  const result = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  if (result.canceled) return null;

  const asset = result.assets[0];
  const exif = await resolveExif(asset);

  // IDEIGLENES DIAGNOSZTIKA – törölhető, ha a galéria GPS-problémája tisztázódott.
  // A kiválasztás menetét nem befolyásolja.
  Alert.alert('Diagnosztika', await describePick(asset));

  const needsLocation = exif.latitude == null || exif.longitude == null;
  const deviceLocation = needsLocation ? await getCurrentCoordinates() : null;

  return toPendingPhoto(asset, exif, deviceLocation);
}

/**
 * Főképernyőkhöz: kiválasztás után a képet Context-be teszi és megnyitja a szerkesztőt.
 */
export function usePhotoPicker() {
  const ctx = useContext(PendingPhotoContext);

  async function openWith(pick: () => Promise<PendingPhoto | null>) {
    const photo = await pick();
    if (!photo) return; // megszakítva vagy engedély megtagadva
    ctx?.setPendingPhoto(photo);
    router.push('/photo/add');
  }

  return {
    openCamera: () => openWith(pickFromCamera),
    openGallery: () => openWith(pickFromGallery),
  };
}
