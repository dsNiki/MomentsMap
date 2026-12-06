import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';

export function ViewToggle() {
  const pathname = usePathname();
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const { accent } = useAccent();

  const isMap = pathname === '/map';
  const isList = pathname === '/list';

  return (
    <View
      style={[styles.container, { backgroundColor: colors.backgroundElement, borderColor: accent }]}
    >
      <Pressable
        style={[styles.button, isMap && { backgroundColor: accent }]}
        onPress={() => router.replace('/map')}
        accessibilityRole="button"
        accessibilityLabel="Térkép nézet"
        accessibilityState={{ selected: isMap }}
      >
        <ThemedText
          type="small"
          style={[styles.label, { color: isMap ? colors.background : colors.text }]}
        >
          Térkép
        </ThemedText>
      </Pressable>

      <Pressable
        style={[styles.button, isList && { backgroundColor: accent }]}
        onPress={() => router.replace('/list')}
        accessibilityRole="button"
        accessibilityLabel="Lista nézet"
        accessibilityState={{ selected: isList }}
      >
        <ThemedText
          type="small"
          style={[styles.label, { color: isList ? colors.background : colors.text }]}
        >
          Lista
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: Spacing.five,
    padding: Spacing.half,
    gap: Spacing.half,
  },
  button: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
  },
  label: {
    fontWeight: '600',
  },
});
