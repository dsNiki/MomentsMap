import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { Marker } from 'react-native-maps';

import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { ClusterMarkerData } from '@/services/clusterService';

interface ClusterMarkerProps {
  cluster: ClusterMarkerData;
  /** A tű színe: a csepp teste és a jelvény háttere */
  color?: string;
  onPress: (_cluster: ClusterMarkerData) => void;
}

const DEFAULT_BADGE_COLOR = '#E53935';

const BOX_SIZE = 76;
const DROP_SIZE = 44;
// A forgatás nem változtatja a layout méretet, ezért a hegy helyét számoljuk:
// a -45°-kal forgatott négyzet alsó sarka a középponttól a félátló hosszával lejjebb van
const TIP_Y = BOX_SIZE / 2 + (DROP_SIZE * Math.SQRT2) / 2;

export function ClusterMarker({ cluster, color, onPress }: ClusterMarkerProps) {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const [imageLoaded, setImageLoaded] = useState(false);

  const cover = cluster.photos[0];

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      onPress={() => onPress(cluster)}
      tracksViewChanges={!imageLoaded}
      anchor={{ x: 0.5, y: TIP_Y / BOX_SIZE }}
    >
      <View style={styles.box}>
        <View
          style={[
            styles.drop,
            {
              backgroundColor: color ?? colors.background,
              borderColor: colors.background,
            },
          ]}
        >
          <View style={[styles.thumbnail, { backgroundColor: colors.backgroundElement }]}>
            <Image
              source={{ uri: cover.uri }}
              style={styles.image}
              contentFit="cover"
              recyclingKey={String(cover.id)}
              onLoadEnd={() => setImageLoaded(true)}
            />
          </View>
        </View>

        {/* A jelvény a nem forgó boxban van, hogy ne dőljön meg a szám */}
        <View
          style={[
            styles.badge,
            { borderColor: colors.background, backgroundColor: color ?? DEFAULT_BADGE_COLOR },
          ]}
        >
          <ThemedText style={styles.badgeText}>{cluster.count}</ThemedText>
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  box: {
    width: BOX_SIZE,
    height: BOX_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Három lekerekített sarok + egy éles sarok, -45°-ban: egybefüggő csepp alak
  drop: {
    width: DROP_SIZE,
    height: DROP_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopLeftRadius: DROP_SIZE / 2,
    borderTopRightRadius: DROP_SIZE / 2,
    borderBottomRightRadius: DROP_SIZE / 2,
    borderBottomLeftRadius: 0,
    borderWidth: 2,
    transform: [{ rotate: '-45deg' }],
  },
  // Ellenforgatás, hogy a kép ne tűnjön ferdének
  thumbnail: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: 'hidden',
    transform: [{ rotate: '45deg' }],
  },
  image: {
    width: '100%',
    height: '100%',
  },
  badge: {
    position: 'absolute',
    top: 12,
    right: 12,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    backgroundColor: DEFAULT_BADGE_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
});
