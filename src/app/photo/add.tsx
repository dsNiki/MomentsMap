import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateTimeField } from '@/components/DateTimePicker';
import { Coordinate } from '@/components/LocationPicker';
import { PhotoPickerSheet } from '@/components/PhotoPickerSheet';
import { TagInput } from '@/components/TagInput';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { useLocationPick } from '@/context/LocationPickContext';
import { PendingPhoto, usePendingPhoto } from '@/context/PendingPhotoContext';
import { getAllCategories } from '@/db/categoryRepository';
import { Category } from '@/db/types';
import { pickFromCamera, pickFromGallery } from '@/hooks/usePhotoPicker';
import { savePhoto, ValidationError } from '@/services/photoService';

function initialCoordinate(photo: PendingPhoto | null, key: 'latitude' | 'longitude'): string {
  const fromExif = photo?.exif[key];
  if (fromExif != null) return String(fromExif);

  const fromDevice = photo?.deviceLocation?.[key];
  return fromDevice != null ? String(fromDevice) : '';
}

function usesDeviceLocation(photo: PendingPhoto | null): boolean {
  if (!photo) return false;
  const missingExif = photo.exif.latitude == null || photo.exif.longitude == null;
  return missingExif && photo.deviceLocation != null;
}

export default function AddPhotoScreen() {
  const { pendingPhoto, setPendingPhoto } = usePendingPhoto();
  const { setRequest } = useLocationPick();

  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const insets = useSafeAreaInsets();
  const { accent } = useAccent();

  // Szerkesztőfelület állapota – EXIF adatokkal előtöltve (lazy initial state)
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const categoriesLoaded = useRef(false);
  const [description, setDescription] = useState('');
  const [latitude, setLatitude] = useState(() => initialCoordinate(pendingPhoto, 'latitude'));
  const [longitude, setLongitude] = useState(() => initialCoordinate(pendingPhoto, 'longitude'));
  const [time, setTime] = useState(() => pendingPhoto?.exif.createdAt ?? '');
  const [bearing, setBearing] = useState(() =>
    pendingPhoto?.exif.bearing != null ? String(pendingPhoto.exif.bearing) : '',
  );
  const [changePickerOpen, setChangePickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (categoriesLoaded.current) return;

    let active = true;
    categoriesLoaded.current = true;

    getAllCategories()
      .then(rows => {
        if (active) setCategories(rows);
      })
      .catch(() => {
        // Hibát elnyelünk – üres listával működik tovább a választó
        if (active) setCategories([]);
      });

    return () => {
      active = false;
    };
  }, []);

  const aspectRatio =
    pendingPhoto && pendingPhoto.width > 0 && pendingPhoto.height > 0
      ? pendingPhoto.width / pendingPhoto.height
      : 1;

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.backgroundElement, color: colors.text },
  ];

  function goBackToMain() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/map');
    }
  }

  function notifySaved() {
    if (Platform.OS === 'android') {
      ToastAndroid.show('Fotó elmentve', ToastAndroid.SHORT);
    } else {
      Alert.alert('Mentés sikeres', 'A fotó elmentve.');
    }
  }

  function handleClose() {
    setPendingPhoto(null);
    goBackToMain();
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

  async function replacePhoto(pick: () => Promise<PendingPhoto | null>) {
    const photo = await pick();
    if (!photo) return; // megszakítva – a régi kép marad

    setPendingPhoto(photo);
    setLatitude(initialCoordinate(photo, 'latitude'));
    setLongitude(initialCoordinate(photo, 'longitude'));
    setTime(photo.exif.createdAt ?? '');
    setBearing(photo.exif.bearing != null ? String(photo.exif.bearing) : '');
  }

  async function handleSave() {
    if (!pendingPhoto || saving) return;

    setSaving(true);
    try {
      await savePhoto({
        uri: pendingPhoto.uri,
        width: pendingPhoto.width,
        height: pendingPhoto.height,
        exif: pendingPhoto.exif,
        title,
        description,
        category,
        // A photoService vesszővel tagolt szöveget vár (parseTags)
        tags: tags.join(','),
        latitude,
        longitude,
        bearing,
        time,
      });
      setPendingPhoto(null);
      notifySaved();
      goBackToMain();
    } catch (err) {
      let message =
        err instanceof ValidationError ? err.message : 'A fotó mentése nem sikerült. Próbáld újra.';
      if (__DEV__ && !(err instanceof ValidationError)) {
        message += `\n\n[dev] ${err instanceof Error ? err.message : String(err)}`;
      }
      Alert.alert('Mentés sikertelen', message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.root}>
      {/* Backdrop – a felső üres rész, megnyomva bezár */}
      <Pressable style={styles.backdrop} onPress={handleClose} accessibilityLabel="Bezárás" />

      {/* Alulról felugró kártya */}
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.background, paddingBottom: insets.bottom + Spacing.two },
        ]}
      >
        {/* Húzócsík */}
        <View style={[styles.handle, { backgroundColor: colors.backgroundSelected }]} />

        {/* Header */}
        <View style={styles.header}>
          <ThemedText type="default" themeColor="textSecondary">
            Részletek
          </ThemedText>
          <Pressable onPress={handleClose} accessibilityRole="button" accessibilityLabel="Bezárás">
            <ThemedText type="default" style={{ color: accent }}>
              ✕ Bezárás
            </ThemedText>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Kép + cím/tag/kategória sor */}
          <View style={styles.topRow}>
            <View style={[styles.imageBox, { backgroundColor: colors.backgroundElement }]}>
              {pendingPhoto ? (
                <Image
                  source={{ uri: pendingPhoto.uri }}
                  style={[styles.image, { aspectRatio }]}
                  contentFit="cover"
                  accessibilityLabel="Kiválasztott fotó"
                />
              ) : (
                <ThemedText type="default" style={styles.imagePlaceholder}>
                  🖼️
                </ThemedText>
              )}
            </View>

            <View style={styles.metaColumn}>
              <TextInput
                style={inputStyle}
                placeholder="Cím..."
                placeholderTextColor={colors.textSecondary}
                value={title}
                onChangeText={setTitle}
                accessibilityLabel="Cím"
              />
              <TagInput
                value={tags}
                onChange={setTags}
                placeholder="Címkék vesszővel elválasztva..."
              />
              {/* Kategória lenyíló választó */}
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
                  themeColor={category ? 'text' : 'textSecondary'}
                  numberOfLines={1}
                >
                  {category ?? 'Kategória'}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  ▼
                </ThemedText>
              </Pressable>
            </View>
          </View>

          {/* Leírás */}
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
              {usesDeviceLocation(pendingPhoto) ? 'Helyszín (jelenlegi pozíció)' : 'Helyszín'}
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
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => setChangePickerOpen(true)}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Kép cseréje"
          >
            <ThemedText type="small" style={styles.bottomButtonLabel}>
              Kép cseréje
            </ThemedText>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.bottomButton,
              { backgroundColor: accent },
              (pressed || saving) && { opacity: 0.7 },
            ]}
            onPress={handleSave}
            disabled={saving || !pendingPhoto}
            accessibilityRole="button"
            accessibilityLabel="Fotó mentése"
            accessibilityState={{ disabled: saving || !pendingPhoto, busy: saving }}
          >
            <ThemedText type="small" style={[styles.bottomButtonLabel, styles.saveButtonLabel]}>
              {saving ? 'Mentés...' : 'Mentés'}
            </ThemedText>
          </Pressable>
        </View>
      </View>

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
              {categories.map(cat => (
                <Pressable
                  key={cat.id}
                  style={({ pressed }) => [
                    styles.dropdownItem,
                    styles.dropdownItemRow,
                    cat.name === category && { backgroundColor: colors.backgroundSelected },
                    pressed && { backgroundColor: colors.backgroundElement },
                  ]}
                  onPress={() => {
                    setCategory(cat.name);
                    setCategoryOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={cat.name}
                >
                  <View
                    style={[
                      styles.swatch,
                      { backgroundColor: cat.color ?? colors.backgroundSelected },
                    ]}
                  />
                  <ThemedText type="default">{cat.name}</ThemedText>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Kép cseréje: Camera / Gallery választó, a szerkesztőn belül marad */}
      <PhotoPickerSheet
        visible={changePickerOpen}
        onClose={() => setChangePickerOpen(false)}
        title="Kép cseréje"
        onCamera={() => replacePhoto(pickFromCamera)}
        onGallery={() => replacePhoto(pickFromGallery)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: Spacing.four,
    borderTopRightRadius: Spacing.four,
    paddingTop: Spacing.two,
    maxHeight: '85%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  scrollContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
    gap: Spacing.two,
  },
  topRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'flex-start',
  },
  imageBox: {
    width: 100,
    height: 100,
    borderRadius: Spacing.two,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    fontSize: 32,
  },
  metaColumn: {
    flex: 1,
    gap: Spacing.two,
  },
  input: {
    height: 36,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.two,
    fontSize: 14,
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
  fieldLabel: {
    marginBottom: -Spacing.one,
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
    paddingTop: Spacing.two,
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
