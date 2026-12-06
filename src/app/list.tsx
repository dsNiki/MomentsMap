import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { FilterPanel } from '@/components/FilterPanel';
import { PhotoGridItem } from '@/components/PhotoGridItem';
import { PhotoPickerSheet } from '@/components/PhotoPickerSheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ViewToggle } from '@/components/ViewToggle';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { useFilters } from '@/hooks/useFilters';

const COLUMNS = 3;

export default function ListScreen() {
  const [pickerVisible, setPickerVisible] = useState(false);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const { width } = useWindowDimensions();
  const { accent } = useAccent();

  const { filteredPhotos, loading, failed, query, setQuery, isFiltering, clearFilters } =
    useFilters();

  // Fix elemszélesség, hogy az utolsó, nem teli sor elemei se nyúljanak meg
  const itemSize = (width - 2 * Spacing.three - (COLUMNS - 1) * Spacing.two) / COLUMNS;

  return (
    <ThemedView style={styles.container}>
      <Image
        source={require('@/assets/images/background_for_list.png')}
        style={styles.background}
        contentFit="cover"
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeArea}>
        {/* Header: Search + Toggle */}
        <View style={styles.header}>
          <TextInput
            style={[
              styles.searchBar,
              {
                backgroundColor: colors.backgroundElement,
                color: colors.text,
                borderColor: accent,
              },
            ]}
            placeholder="Keresés..."
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Keresés"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
          />
          <ViewToggle />
          <Pressable
            style={({ pressed }) => [
              styles.settingsButton,
              { borderColor: accent },
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Beállítások"
          >
            <ThemedText style={styles.settingsIcon}>⚙</ThemedText>
          </Pressable>
        </View>

        {/* Fotórács */}
        <View style={styles.content}>
          <ThemedText type="smallBold" style={styles.resultsTitle}>
            Találatok
          </ThemedText>
          <View style={[styles.titleRule, { backgroundColor: colors.backgroundSelected }]} />

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color={colors.textSecondary} />
            </View>
          ) : failed ? (
            <EmptyState
              icon="⚠️"
              title="A fotók betöltése nem sikerült"
              description="Lépj ki a nézetből és gyere vissza az újrapróbálkozáshoz."
            />
          ) : (
            <FlatList
              data={filteredPhotos}
              keyExtractor={item => String(item.id)}
              numColumns={COLUMNS}
              renderItem={({ item }) => <PhotoGridItem photo={item} size={itemSize} />}
              columnWrapperStyle={styles.row}
              contentContainerStyle={
                filteredPhotos.length === 0 ? styles.emptyContent : styles.gridContent
              }
              ListEmptyComponent={
                isFiltering ? (
                  <EmptyState
                    title="Nincs találat"
                    description="Nincs a szűrőknek megfelelő fotó. Próbáld módosítani a keresést."
                    actionLabel="Szűrők törlése"
                    onAction={clearFilters}
                  />
                ) : (
                  <EmptyState
                    title="Még nincs fénykép"
                    description="Készíts fényképet, vagy válassz egyet a galériából."
                    actionLabel="Fénykép hozzáadása"
                    onAction={() => setPickerVisible(true)}
                  />
                )
              }
              showsVerticalScrollIndicator={false}
            />
          )}
        </View>

        {/* Alsó sáv: Filters + kameraikon */}
        <View style={styles.bottomBar}>
          <Pressable
            style={[
              styles.filtersButton,
              { backgroundColor: colors.backgroundElement, borderColor: accent },
            ]}
            onPress={() => setFiltersVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={isFiltering ? 'Szűrők (aktív)' : 'Szűrők'}
          >
            <ThemedText type="small">Szűrők</ThemedText>
            {/* Aktív szűrő jelző pont */}
            {isFiltering && <View style={styles.filtersBadge} />}
          </Pressable>

          <Pressable
            style={[styles.cameraButton, { backgroundColor: accent }]}
            onPress={() => setPickerVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Fénykép hozzáadása"
          >
            <Image
              source={require('@/assets/images/camera_icon.png')}
              style={styles.cameraIcon}
              contentFit="contain"
              tintColor="#ffffff"
            />
          </Pressable>
        </View>
      </SafeAreaView>

      <PhotoPickerSheet visible={pickerVisible} onClose={() => setPickerVisible(false)} />
      <FilterPanel visible={filtersVisible} onClose={() => setFiltersVisible(false)} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  background: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.18,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  searchBar: {
    flex: 1,
    height: 36,
    borderWidth: 1,
    borderRadius: Spacing.five,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  content: {
    flex: 1,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  resultsTitle: {
    fontSize: 18,
  },
  titleRule: {
    height: 1,
    marginTop: Spacing.one,
    marginBottom: Spacing.two,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  row: {
    gap: Spacing.two,
  },
  gridContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  emptyContent: {
    flexGrow: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    paddingTop: Spacing.one,
    gap: Spacing.two,
  },
  filtersButton: {
    flex: 1,
    height: 44,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: 1,
  },
  filtersBadge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E53935',
  },
  cameraButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraIcon: {
    width: 24,
    height: 24,
  },
  settingsButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  settingsIcon: {
    fontSize: 20,
    lineHeight: 24,
  },
  pressed: {
    opacity: 0.7,
  },
});
