import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import MapView, { MapType, Polyline, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClusterMarker } from '@/components/ClusterMarker';
import { ClusterPhotoList } from '@/components/ClusterPhotoList';
import { FilterPanel } from '@/components/FilterPanel';
import { PhotoMarker } from '@/components/PhotoMarker';
import { PhotoPickerSheet } from '@/components/PhotoPickerSheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ViewToggle } from '@/components/ViewToggle';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { Photo } from '@/db/types';
import { useFilters } from '@/hooks/useFilters';
import { useMapColors } from '@/hooks/useMapColors';
import {
  boundsRegion,
  ClusterMarkerData,
  locatedPhotos,
  prepareMarkers,
} from '@/services/clusterService';
import { Coordinate, routeCoordinates, routeLengthMeters, spanMeters } from '@/services/geoService';

const FALLBACK_REGION: Region = {
  latitude: 47.4979,
  longitude: 19.0402,
  latitudeDelta: 0.2,
  longitudeDelta: 0.2,
};

const CLUSTER_ZOOM_PADDING = 2;
const CLUSTER_ZOOM_MIN_DELTA = 0.002;

// Ez alatti kiterjedésnél a nagyítás már nem választja szét a markereket – lista kell helyette
const CLUSTER_SPLIT_MIN_SPAN_M = 25;

// `satellite` and `mutedStandard` render unreliably with PROVIDER_GOOGLE; `hybrid` covers imagery.
const MAP_TYPES: { value: MapType; label: string }[] = [
  { value: 'hybrid', label: 'Műhold' },
  { value: 'standard', label: 'Térkép' },
  { value: 'terrain', label: 'Domborzat' },
];

function formatRouteLength(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  // Magyar tizedesjel
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

export default function MapScreen() {
  const [pickerVisible, setPickerVisible] = useState(false);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [routeVisible, setRouteVisible] = useState(false);
  const [mapTypeIndex, setMapTypeIndex] = useState(0);
  const [clusterPhotos, setClusterPhotos] = useState<Photo[] | null>(null);

  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const { accent } = useAccent();

  const { focusId, latitude, longitude } = useLocalSearchParams<{
    focusId?: string;
    latitude?: string;
    longitude?: string;
  }>();

  const { filteredPhotos, loading, failed, query, setQuery, isFiltering, clearFilters } =
    useFilters();
  const { categoryColors, clusterColor } = useMapColors();
  const geotagged = locatedPhotos(filteredPhotos);

  const mapRef = useRef<MapView | null>(null);
  const didFit = useRef(false);

  const focusLat = latitude ? Number(latitude) : NaN;
  const focusLon = longitude ? Number(longitude) : NaN;
  const hasFocus = Number.isFinite(focusLat) && Number.isFinite(focusLon);

  const initialRegion: Region = hasFocus
    ? { latitude: focusLat, longitude: focusLon, latitudeDelta: 0.01, longitudeDelta: 0.01 }
    : FALLBACK_REGION;

  const [region, setRegion] = useState<Region>(initialRegion);

  const markers = useMemo(() => prepareMarkers(filteredPhotos, region), [filteredPhotos, region]);

  const route = useMemo(() => routeCoordinates(filteredPhotos), [filteredPhotos]);

  const routeLength = useMemo(() => routeLengthMeters(route), [route]);

  useEffect(() => {
    if (hasFocus || didFit.current || geotagged.length === 0) return;

    didFit.current = true;
    mapRef.current?.animateToRegion(boundsRegion(filteredPhotos, FALLBACK_REGION), 400);
  }, [filteredPhotos, geotagged.length, hasFocus]);

  function handleClusterPress(cluster: ClusterMarkerData) {
    const coordinates: Coordinate[] = [];
    for (const photo of cluster.photos) {
      if (photo.latitude != null && photo.longitude != null) {
        coordinates.push({ latitude: photo.latitude, longitude: photo.longitude });
      }
    }

    if (spanMeters(coordinates) < CLUSTER_SPLIT_MIN_SPAN_M) {
      setClusterPhotos(cluster.photos);
      return;
    }

    const target = boundsRegion(
      cluster.photos,
      FALLBACK_REGION,
      CLUSTER_ZOOM_PADDING,
      CLUSTER_ZOOM_MIN_DELTA,
    );
    mapRef.current?.animateToRegion(target, 350);
  }

  function handleRoutePress() {
    if (route.length < 2) {
      Alert.alert(
        'Útvonal nem elérhető',
        'Az útvonalhoz legalább két olyan fotó kell, amelynek van koordinátája és felvételi ideje.',
      );
      return;
    }

    setRouteVisible(visible => !visible);
  }

  const showEmptyOverlay = !loading && !failed && geotagged.length === 0;

  return (
    <ThemedView style={styles.container}>
      <Image
        source={require('@/assets/images/background_map.png')}
        style={styles.background}
        contentFit="cover"
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeArea}>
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

        <View style={styles.mapWrapper}>
          <MapView
            ref={mapRef}
            style={styles.map}
            provider={PROVIDER_GOOGLE}
            initialRegion={initialRegion}
            mapType={MAP_TYPES[mapTypeIndex].value}
            onRegionChangeComplete={setRegion}
          >
            {markers.map(marker => {
              if (marker.type === 'cluster') {
                return (
                  <ClusterMarker
                    key={`${marker.key}-${clusterColor}`}
                    cluster={marker}
                    color={clusterColor}
                    onPress={handleClusterPress}
                  />
                );
              }

              const color =
                marker.photo.category_id !== null
                  ? categoryColors.get(marker.photo.category_id)
                  : undefined;

              // A marker natív view-ja a kép betöltése után megfagy, ezért a szín
              // értéke a kulcs része: csak tényleges színváltáskor mountol újra
              return (
                <PhotoMarker
                  key={`${marker.key}-${color ?? ''}`}
                  photo={marker.photo}
                  selected={focusId === String(marker.photo.id)}
                  showBearing={focusId === String(marker.photo.id)}
                  color={color}
                  onPress={() => router.push(`/photo/${marker.photo.id}`)}
                />
              );
            })}

            {/* Kept mounted and hidden by styling: unmounting leaves a stale line on Android. */}
            {route.length >= 2 && (
              <Polyline
                coordinates={route}
                strokeWidth={routeVisible ? 3 : 0}
                strokeColor={routeVisible ? accent : 'transparent'}
              />
            )}
          </MapView>

          <Pressable
            style={({ pressed }) => [
              styles.routeButton,
              {
                backgroundColor: routeVisible ? colors.backgroundSelected : colors.background,
                borderColor: accent,
              },
              pressed && styles.pressed,
            ]}
            onPress={handleRoutePress}
            accessibilityRole="button"
            accessibilityLabel={routeVisible ? 'Útvonal elrejtése' : 'Útvonal megjelenítése'}
          >
            <ThemedText type="small">
              {routeVisible ? `Útvonal ${formatRouteLength(routeLength)}` : 'Útvonal'}
            </ThemedText>
          </Pressable>

          <Pressable
            style={[
              styles.mapTypeButton,
              { backgroundColor: colors.background, borderColor: accent },
            ]}
            onPress={() => setMapTypeIndex(index => (index + 1) % MAP_TYPES.length)}
            accessibilityRole="button"
            accessibilityLabel={`Váltás ${
              MAP_TYPES[(mapTypeIndex + 1) % MAP_TYPES.length].label
            } nézetre`}
          >
            <ThemedText type="small">{MAP_TYPES[mapTypeIndex].label}</ThemedText>
          </Pressable>

          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color={colors.textSecondary} />
            </View>
          )}

          {showEmptyOverlay && (
            <View style={styles.emptyOverlay} pointerEvents="box-none">
              <View style={[styles.emptyCard, { backgroundColor: colors.background }]}>
                <ThemedText type="small" style={styles.emptyTitle}>
                  {isFiltering
                    ? 'A szűrésnek megfelelő fényképnek nincs koordinátája'
                    : 'Nincs koordinátával rendelkező fénykép'}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
                  {isFiltering
                    ? 'A jelenlegi szűrőkre illeszkedő fényképek egyikének sincs koordinátája.'
                    : 'Adj hozzá fényképet, vagy állíts be helyet egy meglévőhöz.'}
                </ThemedText>
                <Pressable
                  style={({ pressed }) => [
                    styles.emptyAction,
                    { backgroundColor: colors.backgroundElement, borderColor: accent },
                    pressed && styles.pressed,
                  ]}
                  onPress={isFiltering ? clearFilters : () => setPickerVisible(true)}
                  accessibilityRole="button"
                  accessibilityLabel={isFiltering ? 'Szűrők törlése' : 'Fénykép hozzáadása'}
                >
                  <ThemedText type="small" style={styles.emptyActionLabel}>
                    {isFiltering ? 'Szűrők törlése' : 'Fénykép hozzáadása'}
                  </ThemedText>
                </Pressable>
              </View>
            </View>
          )}
        </View>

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
      <ClusterPhotoList photos={clusterPhotos} onClose={() => setClusterPhotos(null)} />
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
  mapWrapper: {
    flex: 1,
    marginHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  loadingOverlay: {
    position: 'absolute',
    bottom: Spacing.three,
    right: Spacing.three,
  },
  routeButton: {
    position: 'absolute',
    top: Spacing.three,
    left: Spacing.three,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  mapTypeButton: {
    position: 'absolute',
    top: Spacing.three,
    right: Spacing.three,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  emptyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
  },
  emptyCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
    alignItems: 'center',
  },
  emptyTitle: {
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyAction: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  emptyActionLabel: {
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    paddingTop: Spacing.two,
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
});
