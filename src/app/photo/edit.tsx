import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  ToastAndroid,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateTimeField } from '@/components/DateTimePicker';
import { EmptyState } from '@/components/EmptyState';
import { Coordinate } from '@/components/LocationPicker';
import { TagInput } from '@/components/TagInput';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { useLocationPick } from '@/context/LocationPickContext';
import { getAllCategories } from '@/db/categoryRepository';
import { Category, Photo } from '@/db/types';
import { getPhotoDetails, updatePhoto, ValidationError } from '@/services/photoService';

function numberToField(value: number | null): string {
  return value != null ? String(value) : '';
}

export default function EditPhotoScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const photoId = id && /^\d+$/.test(id) ? Number(id) : null;

  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];

  const { setRequest } = useLocationPick();
  const { accent } = useAccent();

  const [photo, setPhoto] = useState<Photo | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [bearing, setBearing] = useState('');
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);

  // Szándékosan csak az id-re fut: a térképes pontválasztóból visszatérve
  // nem tölt újra, így a megkezdett szerkesztés nem veszik el.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (photoId === null) {
        if (!cancelled) {
          setFailed(true);
          setLoading(false);
        }
        return;
      }

      try {
        const [row, categoryRows] = await Promise.all([
          getPhotoDetails(photoId),
          getAllCategories().catch(() => [] as Category[]),
        ]);
        if (cancelled) return;

        setCategories(categoryRows);
        setPhoto(row);
        setFailed(row === null);

        if (row) {
          setTitle(row.title ?? '');
          setDescription(row.description ?? '');
          setCategoryName(categoryRows.find(cat => cat.id === row.category_id)?.name ?? null);
          setTags((row.tags ?? []).map(tag => tag.name));
          setLatitude(numberToField(row.latitude));
          setLongitude(numberToField(row.longitude));
          setBearing(numberToField(row.bearing));
          setTime(row.created_at ?? '');
        }
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [photoId]);

  const previewAspectRatio =
    photo?.width && photo?.height && photo.width > 0 && photo.height > 0
      ? photo.width / photo.height
      : 4 / 3;

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.backgroundElement, color: colors.text },
  ];

  function notifySaved() {
    if (Platform.OS === 'android') {
      ToastAndroid.show('Módosítások elmentve', ToastAndroid.SHORT);
    } else {
      Alert.alert('Mentés sikeres', 'A módosítások elmentve.');
    }
  }

  function currentCoordinate(): Coordinate | null {
    const lat = Number(latitude.trim().replace(',', '.'));
    const lon = Number(longitude.trim().replace(',', '.'));

    const valid =
      latitude.trim() !== '' &&
      longitude.trim() !== '' &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180;

    return valid ? { latitude: lat, longitude: lon } : null;
  }

  function openMapPicker() {
    setRequest({
      initial: currentCoordinate(),
      onPicked: coordinate => {
        setLatitude(coordinate.latitude.toFixed(6));
        setLongitude(coordinate.longitude.toFixed(6));
      },
    });
    router.push('/photo/pick-location');
  }

  async function handleSave() {
    if (photoId === null || saving) return;

    setSaving(true);
    try {
      await updatePhoto(photoId, {
        title,
        description,
        category: categoryName,
        // A photoService vesszővel tagolt szöveget vár (parseTags)
        tags: tags.join(','),
        latitude,
        longitude,
        bearing,
        time,
      });
      notifySaved();
      router.back();
    } catch (err) {
      let message =
        err instanceof ValidationError
          ? err.message
          : 'A módosítások mentése nem sikerült. Próbáld újra.';
      if (__DEV__ && !(err instanceof ValidationError)) {
        message += `\n\n[dev] ${err instanceof Error ? err.message : String(err)}`;
      }
      Alert.alert('Mentés sikertelen', message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <ThemedText type="default" themeColor="textSecondary">
            Szerkesztés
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
            <ScrollView
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* A képfájl itt nem cserélhető, csak előnézet */}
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
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Cím
              </ThemedText>
              <TextInput
                style={inputStyle}
                placeholder="Cím..."
                placeholderTextColor={colors.textSecondary}
                value={title}
                onChangeText={setTitle}
                accessibilityLabel="Cím"
              />

              {/* Címkék */}
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Címkék
              </ThemedText>
              <TagInput
                value={tags}
                onChange={setTags}
                placeholder="Címkék vesszővel elválasztva..."
              />

              {/* Kategória lenyíló választó */}
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Kategória
              </ThemedText>
              <Pressable
                style={[
                  styles.categoryRow,
                  { backgroundColor: colors.backgroundElement, borderColor: accent },
                ]}
                onPress={() => setCategoryOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Kategória választása"
              >
                <ThemedText
                  type="small"
                  themeColor={categoryName ? 'text' : 'textSecondary'}
                  numberOfLines={1}
                >
                  {categoryName ?? 'Kategória'}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  ▼
                </ThemedText>
              </Pressable>

              {/* Leírás */}
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Leírás
              </ThemedText>
              <TextInput
                style={[inputStyle, styles.descriptionInput]}
                placeholder="Leírás..."
                placeholderTextColor={colors.textSecondary}
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                accessibilityLabel="Leírás"
              />

              {/* Helyszín */}
              <View style={styles.locationHeader}>
                <ThemedText type="small" themeColor="textSecondary">
                  Helyszín
                </ThemedText>
                <Pressable
                  onPress={openMapPicker}
                  accessibilityRole="button"
                  accessibilityLabel="Hely kijelölése térképen"
                >
                  <ThemedText type="small" style={[styles.pickOnMapLabel, { color: accent }]}>
                    Kijelölés a térképen
                  </ThemedText>
                </Pressable>
              </View>
              <View style={styles.locationRow}>
                <TextInput
                  style={[inputStyle, styles.locationInput]}
                  placeholder="Szélesség"
                  placeholderTextColor={colors.textSecondary}
                  value={latitude}
                  onChangeText={setLatitude}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Szélességi fok"
                />
                <ThemedText type="default" themeColor="textSecondary">
                  —
                </ThemedText>
                <TextInput
                  style={[inputStyle, styles.locationInput]}
                  placeholder="Hosszúság"
                  placeholderTextColor={colors.textSecondary}
                  value={longitude}
                  onChangeText={setLongitude}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Hosszúsági fok"
                />
              </View>

              {/* Időpont */}
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Időpont
              </ThemedText>
              <DateTimeField
                value={time || null}
                onChange={v => setTime(v ?? '')}
                mode="datetime"
                placeholder="Időpont választása"
                accessibilityLabel="Készítés ideje"
              />

              {/* Irányszög */}
              <ThemedText type="small" themeColor="textSecondary" style={styles.fieldLabel}>
                Irány (fok)
              </ThemedText>
              <TextInput
                style={inputStyle}
                placeholder="0-360"
                placeholderTextColor={colors.textSecondary}
                value={bearing}
                onChangeText={setBearing}
                keyboardType="decimal-pad"
                accessibilityLabel="Irányszög"
              />
            </ScrollView>

            {/* Alsó gombok */}
            <View style={styles.bottomBar}>
              <Pressable
                style={({ pressed }) => [
                  styles.bottomButton,
                  styles.bordered,
                  { backgroundColor: colors.backgroundElement, borderColor: accent },
                  pressed && styles.pressed,
                ]}
                onPress={() => router.back()}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Szerkesztés elvetése"
                accessibilityState={{ disabled: saving }}
              >
                <ThemedText type="small" style={styles.bottomButtonLabel}>
                  Mégse
                </ThemedText>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.bottomButton,
                  { backgroundColor: accent },
                  (pressed || saving) && styles.pressed,
                ]}
                onPress={handleSave}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Módosítások mentése"
                accessibilityState={{ disabled: saving, busy: saving }}
              >
                <ThemedText type="small" style={[styles.bottomButtonLabel, styles.saveButtonLabel]}>
                  {saving ? 'Mentés...' : 'Módosítások mentése'}
                </ThemedText>
              </Pressable>
            </View>
          </>
        )}
      </SafeAreaView>

      {/* Kategória dropdown modal */}
      <Modal
        visible={categoryOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryOpen(false)}
      >
        <Pressable style={styles.dropdownBackdrop} onPress={() => setCategoryOpen(false)}>
          <View style={[styles.dropdownCard, { backgroundColor: colors.background }]}>
            <ScrollView>
              <Pressable
                style={({ pressed }) => [
                  styles.dropdownItem,
                  categoryName === null && { backgroundColor: colors.backgroundSelected },
                  pressed && { backgroundColor: colors.backgroundElement },
                ]}
                onPress={() => {
                  setCategoryName(null);
                  setCategoryOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel="Nincs kategória"
              >
                <ThemedText type="default" themeColor="textSecondary">
                  Nincs kategória
                </ThemedText>
              </Pressable>

              {categories.map(category => (
                <Pressable
                  key={category.id}
                  style={({ pressed }) => [
                    styles.dropdownItem,
                    styles.dropdownItemRow,
                    category.name === categoryName && {
                      backgroundColor: colors.backgroundSelected,
                    },
                    pressed && { backgroundColor: colors.backgroundElement },
                  ]}
                  onPress={() => {
                    setCategoryName(category.name);
                    setCategoryOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={category.name}
                >
                  <View
                    style={[
                      styles.swatch,
                      { backgroundColor: category.color ?? colors.backgroundSelected },
                    ]}
                  />
                  <ThemedText type="default">{category.name}</ThemedText>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </ThemedView>
  );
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
    gap: Spacing.two,
  },
  preview: {
    width: '100%',
    borderRadius: Spacing.two,
    marginBottom: Spacing.one,
  },
  input: {
    height: 36,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.two,
    fontSize: 14,
  },
  fieldLabel: {
    marginBottom: -Spacing.one,
  },
  categoryRow: {
    height: 36,
    borderRadius: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.two,
    borderWidth: 1,
  },
  descriptionInput: {
    height: 88,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: -Spacing.one,
  },
  pickOnMapLabel: {
    fontWeight: '600',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  locationInput: {
    flex: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  bottomButton: {
    flex: 1,
    height: 44,
    borderRadius: Spacing.two,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bordered: {
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  bottomButtonLabel: {
    fontWeight: '600',
  },
  saveButtonLabel: {
    color: '#ffffff',
  },
  dropdownBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
  },
  dropdownCard: {
    width: '100%',
    maxHeight: '60%',
    borderRadius: Spacing.three,
    paddingVertical: Spacing.two,
  },
  dropdownItem: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  dropdownItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  swatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
});
