import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { CATEGORY_PALETTE } from '@/constants/categories';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import {
  deleteCategory,
  getAllCategories,
  insertCategory,
  updateCategoryColor,
} from '@/db/categoryRepository';
import { getSetting, setSetting } from '@/db/settingsRepository';
import { Category } from '@/db/types';
import { ExportFormat, exportPhotos } from '@/services/exportService';

const CLUSTER_COLOR_KEY = 'clusterColor';
const DEFAULT_CLUSTER_COLOR = '#E53935';

type PermissionKind = 'camera' | 'media' | 'location' | 'mediaLocation';

interface PermissionRow {
  granted: boolean;
  canAskAgain: boolean;
}

type PermissionState = Record<PermissionKind, PermissionRow>;

const UNKNOWN_PERMISSIONS: PermissionState = {
  camera: { granted: false, canAskAgain: true },
  media: { granted: false, canAskAgain: true },
  location: { granted: false, canAskAgain: true },
  mediaLocation: { granted: false, canAskAgain: true },
};

const PERMISSION_LABELS: Record<PermissionKind, { title: string; purpose: string }> = {
  camera: { title: 'Kamera', purpose: 'Fényképek készítéséhez' },
  media: { title: 'Galéria', purpose: 'Meglévő képek beolvasásához' },
  location: { title: 'Helyadatok', purpose: 'A fotók térképre helyezéséhez' },
  mediaLocation: {
    title: 'Média helyadat',
    purpose: 'Ezzel olvasható ki a galériás képek GPS-adata',
  },
};

const PERMISSION_KINDS: PermissionKind[] =
  Platform.OS === 'android'
    ? ['camera', 'media', 'location', 'mediaLocation']
    : ['camera', 'media', 'location'];

async function readPermission(kind: PermissionKind): Promise<PermissionRow> {
  if (kind === 'mediaLocation') {
    if (Platform.OS !== 'android') return { granted: false, canAskAgain: true };
    const granted = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.ACCESS_MEDIA_LOCATION,
    );
    return { granted, canAskAgain: true };
  }

  const result =
    kind === 'camera'
      ? await ImagePicker.getCameraPermissionsAsync()
      : kind === 'media'
        ? await ImagePicker.getMediaLibraryPermissionsAsync()
        : await Location.getForegroundPermissionsAsync();

  return { granted: result.granted, canAskAgain: result.canAskAgain };
}

async function requestPermission(kind: PermissionKind): Promise<PermissionRow> {
  if (kind === 'mediaLocation') {
    if (Platform.OS !== 'android') return { granted: false, canAskAgain: true };
    const outcome = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_MEDIA_LOCATION,
    );
    return { granted: outcome === 'granted', canAskAgain: outcome !== 'never_ask_again' };
  }

  const result =
    kind === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : kind === 'media'
        ? await ImagePicker.requestMediaLibraryPermissionsAsync()
        : await Location.requestForegroundPermissionsAsync();

  return { granted: result.granted, canAskAgain: result.canAskAgain };
}

export default function SettingsScreen() {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const { accent, setAccent } = useAccent();

  const [categories, setCategories] = useState<Category[]>([]);
  const [paletteForCategory, setPaletteForCategory] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null);
  const [newName, setNewName] = useState('');

  const [clusterColor, setClusterColor] = useState(DEFAULT_CLUSTER_COLOR);
  const [clusterPaletteOpen, setClusterPaletteOpen] = useState(false);

  const [accentPaletteOpen, setAccentPaletteOpen] = useState(false);

  const [permissions, setPermissions] = useState<PermissionState>(UNKNOWN_PERMISSIONS);

  const [exporting, setExporting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      (async () => {
        try {
          const [rows, stored, permissionRows] = await Promise.all([
            getAllCategories(),
            getSetting(CLUSTER_COLOR_KEY),
            Promise.all(PERMISSION_KINDS.map(kind => readPermission(kind))),
          ]);

          if (cancelled) return;

          setCategories(rows);
          setClusterColor(stored ?? DEFAULT_CLUSTER_COLOR);
          setPermissions(current => {
            const next = { ...current };
            PERMISSION_KINDS.forEach((kind, index) => {
              next[kind] = permissionRows[index];
            });
            return next;
          });
        } catch {
          // A képernyő üres listával is használható marad
        }
      })();

      return () => {
        cancelled = true;
      };
    }, []),
  );

  async function handlePickCategoryColor(id: number, color: string) {
    setPaletteForCategory(null);
    try {
      await updateCategoryColor(id, color);
      setCategories(rows => rows.map(row => (row.id === id ? { ...row, color } : row)));
    } catch {
      Alert.alert('Mentés sikertelen', 'A szín mentése nem sikerült. Próbáld újra.');
    }
  }

  async function handleConfirmDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;

    try {
      await deleteCategory(target.id);
      setCategories(rows => rows.filter(row => row.id !== target.id));
    } catch {
      Alert.alert('Törlés sikertelen', 'A kategória törlése nem sikerült. Próbáld újra.');
    }
  }

  async function handleAddCategory() {
    const name = newName.trim();
    if (!name) return;

    const color = CATEGORY_PALETTE[categories.length % CATEGORY_PALETTE.length];

    try {
      const id = await insertCategory(name, color);
      setCategories(rows => [...rows, { id, name, color }]);
      setNewName('');
    } catch {
      Alert.alert('Már létezik', 'Ez a kategórianév már használatban van.');
    }
  }

  async function handlePickClusterColor(color: string) {
    setClusterPaletteOpen(false);
    setClusterColor(color);
    try {
      await setSetting(CLUSTER_COLOR_KEY, color);
    } catch {
      Alert.alert('Mentés sikertelen', 'A szín mentése nem sikerült. Próbáld újra.');
    }
  }

  async function handlePickAccentColor(color: string) {
    setAccentPaletteOpen(false);
    try {
      await setAccent(color);
    } catch {
      Alert.alert('Mentés sikertelen', 'A szín mentése nem sikerült. Próbáld újra.');
    }
  }

  async function handleRequestPermission(kind: PermissionKind) {
    const result = await requestPermission(kind);
    setPermissions(current => ({ ...current, [kind]: result }));

    if (!result.granted && !result.canAskAgain) {
      await Linking.openSettings();
    }
  }

  async function handleExport(format: ExportFormat) {
    setExporting(true);
    try {
      await exportPhotos(format);
    } catch (err) {
      Alert.alert('Export sikertelen', err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  }

  function renderPalette(selected: string | null, onPick: (_color: string) => void) {
    return (
      <View style={styles.palette}>
        {CATEGORY_PALETTE.map(color => (
          <Pressable
            key={color}
            style={({ pressed }) => [
              styles.paletteSwatch,
              { backgroundColor: color },
              color === selected && { borderColor: colors.text, borderWidth: 2 },
              pressed && styles.pressed,
            ]}
            onPress={() => onPick(color)}
            accessibilityRole="button"
            accessibilityLabel={`Szín: ${color}`}
          />
        ))}
      </View>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="default" themeColor="textSecondary">
            Beállítások
          </ThemedText>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Bezárás"
          >
            <ThemedText type="default" style={styles.closeButton}>
              ✕ Bezárás
            </ThemedText>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Kategóriák */}
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Kategóriák
          </ThemedText>
          <View style={[styles.titleRule, { backgroundColor: colors.backgroundSelected }]} />

          {categories.map(category => (
            <View key={category.id} style={styles.section}>
              <View style={styles.row}>
                <ThemedText type="small" style={styles.rowName}>
                  {category.name}
                </ThemedText>

                <Pressable
                  style={({ pressed }) => [
                    styles.swatch,
                    {
                      backgroundColor: category.color ?? colors.backgroundElement,
                      borderColor: colors.backgroundSelected,
                    },
                    pressed && styles.pressed,
                  ]}
                  onPress={() =>
                    setPaletteForCategory(current => (current === category.id ? null : category.id))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${category.name} színének módosítása`}
                />

                <Pressable
                  style={({ pressed }) => [
                    styles.deleteButton,
                    { backgroundColor: colors.backgroundElement, borderColor: accent },
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setPendingDelete(category)}
                  accessibilityRole="button"
                  accessibilityLabel={`${category.name} törlése`}
                >
                  <ThemedText type="small">Törlés</ThemedText>
                </Pressable>
              </View>

              {paletteForCategory === category.id &&
                renderPalette(category.color, color => handlePickCategoryColor(category.id, color))}
            </View>
          ))}

          <View style={styles.row}>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.backgroundElement, color: colors.text },
              ]}
              placeholder="Új kategória"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Új kategória neve"
              value={newName}
              onChangeText={setNewName}
              autoCorrect={false}
            />
            <Pressable
              style={({ pressed }) => [
                styles.addButton,
                { backgroundColor: colors.backgroundElement, borderColor: accent },
                pressed && styles.pressed,
              ]}
              onPress={handleAddCategory}
              accessibilityRole="button"
              accessibilityLabel="Kategória hozzáadása"
            >
              <ThemedText type="small" style={styles.bold}>
                Hozzáadás
              </ThemedText>
            </Pressable>
          </View>

          {/* Kiemelő szín */}
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Kiemelő szín
          </ThemedText>
          <View style={[styles.titleRule, { backgroundColor: colors.backgroundSelected }]} />

          <View style={styles.section}>
            <View style={styles.row}>
              <ThemedText type="small" style={styles.rowName}>
                Kiemelő szín
              </ThemedText>
              <Pressable
                style={({ pressed }) => [
                  styles.swatch,
                  { backgroundColor: accent, borderColor: colors.backgroundSelected },
                  pressed && styles.pressed,
                ]}
                onPress={() => setAccentPaletteOpen(open => !open)}
                accessibilityRole="button"
                accessibilityLabel="Kiemelő szín módosítása"
              />
            </View>

            {accentPaletteOpen && renderPalette(accent, handlePickAccentColor)}
          </View>

          {/* Klaszterszín – a 2. körben a térkép klaszterei ezt használják majd */}
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Klaszterszín
          </ThemedText>
          <View style={[styles.titleRule, { backgroundColor: colors.backgroundSelected }]} />

          <View style={styles.section}>
            <View style={styles.row}>
              <ThemedText type="small" style={styles.rowName}>
                Klaszterek színe
              </ThemedText>
              <Pressable
                style={({ pressed }) => [
                  styles.swatch,
                  { backgroundColor: clusterColor, borderColor: colors.backgroundSelected },
                  pressed && styles.pressed,
                ]}
                onPress={() => setClusterPaletteOpen(open => !open)}
                accessibilityRole="button"
                accessibilityLabel="Klaszterszín módosítása"
              />
            </View>

            {clusterPaletteOpen && renderPalette(clusterColor, handlePickClusterColor)}
          </View>

          {/* Engedélyek */}
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Engedélyek
          </ThemedText>
          <View style={[styles.titleRule, { backgroundColor: colors.backgroundSelected }]} />

          {PERMISSION_KINDS.map(kind => (
            <View key={kind} style={styles.section}>
              <View style={styles.row}>
                <View style={styles.rowName}>
                  <ThemedText type="small">{PERMISSION_LABELS[kind].title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {PERMISSION_LABELS[kind].purpose}
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {permissions[kind].granted ? 'Engedélyezve' : 'Nincs engedélyezve'}
                </ThemedText>
              </View>

              {!permissions[kind].granted && (
                <Pressable
                  style={({ pressed }) => [
                    styles.permissionButton,
                    { backgroundColor: colors.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                  onPress={() => handleRequestPermission(kind)}
                  accessibilityRole="button"
                  accessibilityLabel={`${PERMISSION_LABELS[kind].title} engedélyezése`}
                >
                  <ThemedText type="small" style={styles.bold}>
                    Engedélyezés
                  </ThemedText>
                </Pressable>
              )}
            </View>
          ))}

          {/* Export */}
          <ThemedText type="smallBold" style={styles.sectionTitle}>
            Export
          </ThemedText>
          <View style={[styles.titleRule, { backgroundColor: colors.backgroundSelected }]} />

          <View style={styles.section}>
            <View style={styles.row}>
              {(['geojson', 'csv'] as ExportFormat[]).map(format => (
                <Pressable
                  key={format}
                  style={({ pressed }) => [
                    styles.exportButton,
                    { backgroundColor: colors.backgroundElement, borderColor: accent },
                    exporting && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => handleExport(format)}
                  disabled={exporting}
                  accessibilityRole="button"
                  accessibilityLabel={
                    format === 'geojson'
                      ? 'Metaadatok exportálása GeoJSON formátumban'
                      : 'Metaadatok exportálása CSV formátumban'
                  }
                >
                  <ThemedText type="small" style={styles.bold}>
                    {exporting ? 'Exportálás…' : format === 'geojson' ? 'GeoJSON' : 'CSV'}
                  </ThemedText>
                </Pressable>
              ))}
            </View>

            <ThemedText type="small" themeColor="textSecondary">
              Az export minden fotó metaadatait tartalmazza, a képfájlokat nem.
            </ThemedText>
          </View>
        </ScrollView>
      </SafeAreaView>

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Kategória törlése"
        message={`A(z) „${pendingDelete?.name ?? ''}” törlése után a fotók megmaradnak, csak ezt a kategóriát veszítik el.`}
        confirmLabel="Törlés"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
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
  closeButton: {
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.one,
  },
  sectionTitle: {
    fontSize: 18,
    marginTop: Spacing.three,
  },
  titleRule: {
    height: 1,
    marginTop: Spacing.one,
    marginBottom: Spacing.two,
  },
  section: {
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  rowName: {
    flex: 1,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
  },
  deleteButton: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  palette: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  paletteSwatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  input: {
    flex: 1,
    height: 36,
    borderRadius: Spacing.five,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  addButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  permissionButton: {
    alignSelf: 'flex-start',
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
  },
  exportButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  bold: {
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.7,
  },
});
