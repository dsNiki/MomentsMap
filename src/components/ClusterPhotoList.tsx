import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, Modal, Pressable, StyleSheet, useColorScheme, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { Photo } from '@/db/types';
import { formatDate } from '@/utils/formatDate';

interface ClusterPhotoListProps {
  /** null = zárt lista */
  photos: Photo[] | null;
  onClose: () => void;
}

export function ClusterPhotoList({ photos, onClose }: ClusterPhotoListProps) {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];

  function handlePress(photo: Photo) {
    onClose();
    router.push(`/photo/${photo.id}`);
  }

  return (
    <Modal
      visible={photos !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.overlay}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Lista bezárása"
      >
        {/* A kártya megnyomása ne terjedjen az overlay-re */}
        <Pressable style={[styles.card, { backgroundColor: colors.background }]}>
          <ThemedText type="subtitle" style={styles.title}>
            {`${photos?.length ?? 0} fénykép ezen a helyen`}
          </ThemedText>

          <FlatList
            data={photos ?? []}
            keyExtractor={photo => String(photo.id)}
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                onPress={() => handlePress(item)}
                accessibilityRole="button"
                accessibilityLabel={item.title ?? 'Névtelen fénykép'}
              >
                <Image
                  source={{ uri: item.uri }}
                  style={[styles.thumbnail, { backgroundColor: colors.backgroundElement }]}
                  contentFit="cover"
                  recyclingKey={String(item.id)}
                />

                <View style={styles.rowText}>
                  <ThemedText type="small" numberOfLines={1}>
                    {item.title || 'Névtelen fénykép'}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatDate(item.created_at)}
                  </ThemedText>
                </View>
              </Pressable>
            )}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
  },
  card: {
    width: '100%',
    maxHeight: '70%',
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
  },
  title: {
    textAlign: 'center',
    fontSize: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  rowText: {
    flex: 1,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
