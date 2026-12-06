import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { Marker } from 'react-native-maps';

import { Colors } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { Photo } from '@/db/types';

interface PhotoMarkerProps {
  photo: Photo;
  selected?: boolean;
  showBearing?: boolean;
  /** Kategória színe; ha nincs, a téma háttérszíne a tű teste */
  color?: string;
  onPress: (_photo: Photo) => void;
}

const BOX_SIZE = 76;
const DROP_SIZE = 44;
// A forgatás nem változtatja a layout méretet, ezért a hegy helyét számoljuk:
// a -45°-kal forgatott négyzet alsó sarka a középponttól a félátló hosszával lejjebb van
const TIP_Y = BOX_SIZE / 2 + (DROP_SIZE * Math.SQRT2) / 2;

export function PhotoMarker({
  photo,
  selected = false,
  showBearing = false,
  color,
  onPress,
}: PhotoMarkerProps) {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const { accent } = useAccent();
  const [imageLoaded, setImageLoaded] = useState(false);

  if (photo.latitude == null || photo.longitude == null) return null;

  return (
    <Marker
      coordinate={{ latitude: photo.latitude, longitude: photo.longitude }}
      onPress={() => onPress(photo)}
      tracksViewChanges={!imageLoaded}
      anchor={{ x: 0.5, y: TIP_Y / BOX_SIZE }}
    >
      <View style={styles.box}>
        {showBearing && photo.bearing !== null && (
          <View
            style={[styles.bearingLayer, { transform: [{ rotate: `${photo.bearing}deg` }] }]}
            pointerEvents="none"
          >
            <View style={styles.bearingArrow} />
          </View>
        )}

        <View
          style={[
            styles.drop,
            {
              backgroundColor: color ?? colors.background,
              borderColor: colors.background,
            },
            selected && [styles.selectedOutline, { borderColor: accent }],
          ]}
        >
          <View style={[styles.thumbnail, { backgroundColor: colors.backgroundElement }]}>
            <Image
              source={{ uri: photo.uri }}
              style={styles.image}
              contentFit="cover"
              recyclingKey={String(photo.id)}
              onLoadEnd={() => setImageLoaded(true)}
            />
          </View>
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  // A 76×76 box a forgó iránysáv helye, a tű ebben van középen
  box: {
    width: BOX_SIZE,
    height: BOX_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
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
  selectedOutline: {
    borderWidth: 3,
  },
  // A réteg forog, nem a kép: így a háromszög a kép körül kering, a kép áll
  bearingLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
  },
  bearingArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#E53935',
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
});
