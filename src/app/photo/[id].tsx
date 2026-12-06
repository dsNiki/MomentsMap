import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { Photo } from '@/db/types';
import { usePhotoDetails } from '@/hooks/usePhotoDetails';
import { usePhotos } from '@/hooks/usePhotos';
import { FileExif, readExifFromFile } from '@/services/exifWriter';
import { formatDate, MISSING } from '@/utils/formatDate';

export default function PhotoDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const photoId = id && /^\d+$/.test(id) ? Number(id) : null;

  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];

  const { accent } = useAccent();

  const { photo, loading, failed } = usePhotoDetails(photoId);
  const { deletePhoto } = usePhotos();
  const [deleting, setDeleting] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [fileExif, setFileExif] = useState<FileExif | null>(null);
  const [exifLoading, setExifLoading] = useState(false);

  const photoUri = photo?.uri;

  useEffect(() => {
    if (!photoUri) return;

    let cancelled = false;

    (async () => {
      if (!cancelled) setExifLoading(true);

      const result = await readExifFromFile(photoUri);

      if (!cancelled) {
        setFileExif(result);
        setExifLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [photoUri]);

  const hasCoordinates = photo?.latitude != null && photo?.longitude != null;

  const previewAspectRatio =
    photo?.width && photo?.height && photo.width > 0 && photo.height > 0
      ? photo.width / photo.height
      : 4 / 3;

  function handleShowOnMap() {
    if (!photo || !hasCoordinates) return;

    router.push({
      pathname: '/map',
      params: {
        focusId: String(photo.id),
        latitude: String(photo.latitude),
        longitude: String(photo.longitude),
      },
    });
  }

  function handleEdit() {
    if (!photo) return;

    router.push({ pathname: '/photo/edit', params: { id: String(photo.id) } });
  }

  /** Törlés megerősítéssel (FK-26, NFK-10) – a megerősítő dialog megnyitása */
  function handleDelete() {
    if (!photo || deleting) return;
    setConfirmVisible(true);
  }

  async function confirmDelete() {
    setConfirmVisible(false);
    if (!photo || deleting) return;

    setDeleting(true);
    try {
      await deletePhoto(photo.id);
      router.back();
    } catch {
      Alert.alert('Törlés sikertelen', 'A fotó törlése nem sikerült. Próbáld újra.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <ThemedText type="default" themeColor="textSecondary">
            Részletek
          </ThemedText>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Bezárás"
          >
            <ThemedText type="default" style={{ color: accent }}>
              ✕ Bezárás
            </ThemedText>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.textSecondary} />
          </View>
        ) : failed || !photo ? (
          <EmptyState
            icon="⚠️"
            title="A fénykép nem található"
            description="Lehet, hogy törölve lett."
            actionLabel="Vissza"
            onAction={() => router.back()}
          />
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {/* Nagy előnézet */}
              <Image
                source={{ uri: photo.uri }}
                style={[
                  styles.preview,
                  { aspectRatio: previewAspectRatio, backgroundColor: colors.backgroundElement },
                ]}
                contentFit="contain"
                accessibilityLabel={photo.title ?? 'Fénykép'}
              />

              {/* Cím */}
              <ThemedText type="default" style={styles.title}>
                {photo.title?.trim() || 'Névtelen fénykép'}
              </ThemedText>

              {/* Technikai adatok két hasábban */}
              <View style={styles.metaGrid}>
                <View style={styles.metaColumn}>
                  <MetaText>{formatDate(photo.created_at)}</MetaText>
                  <MetaText>{formatResolution(photo)}</MetaText>
                  <MetaText>{formatCoordinates(photo)}</MetaText>
                </View>
                <View style={[styles.metaColumn, styles.metaColumnRight]}>
                  <MetaText>{formatCameraSettings(photo)}</MetaText>
                  <MetaText>{formatBearing(photo)}</MetaText>
                </View>
              </View>

              {/* A fájlban tárolt EXIF visszaolvasva */}
              <View style={styles.exifSection}>
                <ThemedText type="small" themeColor="textSecondary">
                  EXIF a fájlban
                </ThemedText>
                {exifLoading ? (
                  <MetaText>Betöltés...</MetaText>
                ) : !fileExif ? (
                  <MetaText>A fájl nem tartalmaz olvasható EXIF-et</MetaText>
                ) : (
                  <>
                    <MetaText>{formatFileExifCoordinates(fileExif)}</MetaText>
                    <MetaText>
                      {fileExif.bearing != null ? `${fileExif.bearing}°` : MISSING}
                    </MetaText>
                    <MetaText>{fileExif.dateTimeOriginal ?? MISSING}</MetaText>
                  </>
                )}
              </View>

              {/* Leírás */}
              {photo.description?.trim() ? (
                <ThemedText type="small" style={styles.description}>
                  {photo.description}
                </ThemedText>
              ) : null}

              {/* Címkék */}
              {photo.tags && photo.tags.length > 0 ? (
                <View style={styles.tagRow}>
                  {photo.tags.map(tag => (
                    <View
                      key={tag.id}
                      style={[styles.tagChip, { borderColor: colors.backgroundSelected }]}
                    >
                      <ThemedText type="small">{tag.name}</ThemedText>
                    </View>
                  ))}
                </View>
              ) : null}
            </ScrollView>

            {/* Műveletek */}
            <View style={styles.bottomBar}>
              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  styles.bordered,
                  { backgroundColor: colors.backgroundElement, borderColor: accent },
                  !hasCoordinates && styles.actionDisabled,
                  pressed && hasCoordinates && styles.pressed,
                ]}
                onPress={handleShowOnMap}
                disabled={!hasCoordinates}
                accessibilityRole="button"
                accessibilityLabel="Megjelenítés a térképen"
                accessibilityState={{ disabled: !hasCoordinates }}
              >
                <ThemedText type="small" style={styles.actionLabel}>
                  Megjelenítés
                </ThemedText>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  styles.bordered,
                  { backgroundColor: colors.backgroundElement, borderColor: accent },
                  pressed && styles.pressed,
                ]}
                onPress={handleEdit}
                accessibilityRole="button"
                accessibilityLabel="Metaadatok szerkesztése"
              >
                <ThemedText type="small" style={styles.actionLabel}>
                  Szerkesztés
                </ThemedText>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.actionButton,
                  styles.deleteButton,
                  pressed && styles.pressed,
                ]}
                onPress={handleDelete}
                disabled={deleting}
                accessibilityRole="button"
                accessibilityLabel="Fénykép törlése"
                accessibilityState={{ disabled: deleting, busy: deleting }}
              >
                <ThemedText type="small" style={[styles.actionLabel, styles.deleteLabel]}>
                  {deleting ? '...' : 'Törlés'}
                </ThemedText>
              </Pressable>
            </View>
          </>
        )}
      </SafeAreaView>

      {/* Törlés megerősítése */}
      <ConfirmDialog
        visible={confirmVisible}
        title="Fotó törlése"
        message="Biztosan törlöd ezt a fényképet? Az eredeti képfájl a galériában megmarad."
        confirmLabel="Törlés"
        cancelLabel="Mégse"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setConfirmVisible(false)}
      />
    </ThemedView>
  );
}

function MetaText({ children }: { children: React.ReactNode }) {
  return (
    <ThemedText type="small" themeColor="textSecondary">
      {children}
    </ThemedText>
  );
}

// --- Formázó segédfüggvények ---

function formatResolution(photo: Photo): string {
  if (!photo.width || !photo.height) return MISSING;
  return `${photo.width}x${photo.height} px`;
}

function formatCoordinates(photo: Photo): string {
  if (photo.latitude == null || photo.longitude == null) return 'Nincs helyadat';
  return `${photo.latitude.toFixed(6)}, ${photo.longitude.toFixed(6)}`;
}

function formatFileExifCoordinates(exif: FileExif): string {
  if (exif.latitude == null || exif.longitude == null) return MISSING;
  return `${exif.latitude.toFixed(6)}, ${exif.longitude.toFixed(6)}`;
}

function formatCameraSettings(photo: Photo): string {
  const parts: string[] = [];
  if (photo.aperture != null) parts.push(`f/${photo.aperture}`);
  if (photo.shutter_speed) parts.push(`${photo.shutter_speed}s`);
  if (photo.iso != null) parts.push(`ISO${photo.iso}`);

  return parts.length > 0 ? parts.join(', ') : MISSING;
}

function formatBearing(photo: Photo): string {
  if (photo.bearing == null) return MISSING;
  return `${photo.bearing}° irány`;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
    gap: Spacing.three,
  },
  preview: {
    width: '100%',
    borderRadius: Spacing.two,
  },
  title: {
    textAlign: 'center',
    fontWeight: '700',
    fontSize: 18,
  },
  metaGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  metaColumn: {
    flex: 1,
    gap: Spacing.one,
  },
  metaColumnRight: {
    alignItems: 'flex-end',
  },
  exifSection: {
    gap: Spacing.one,
  },
  description: {
    lineHeight: 20,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  tagChip: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  actionButton: {
    flex: 1,
    height: 44,
    borderRadius: Spacing.two,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bordered: {
    borderWidth: 1,
  },
  actionDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
  actionLabel: {
    fontWeight: '600',
  },
  deleteButton: {
    backgroundColor: '#3C3C3E',
  },
  deleteLabel: {
    color: '#ffffff',
  },
});
