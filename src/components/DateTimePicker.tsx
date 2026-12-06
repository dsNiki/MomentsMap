import DateTimePicker from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, useColorScheme, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { useAccent } from '@/context/AccentContext';
import { formatDate, formatDateTime } from '@/utils/formatDate';

interface DateTimeFieldProps {
  value: string | null;
  onChange: (_value: string | null) => void;
  mode?: 'date' | 'datetime';
  placeholder?: string;
  accessibilityLabel?: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toLocalIso(date: Date, mode: 'date' | 'datetime'): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (mode === 'date') return day;

  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function toDate(value: string | null): Date {
  if (!value) return new Date();

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export function DateTimeField({
  value,
  onChange,
  mode = 'datetime',
  placeholder = 'Választás...',
  accessibilityLabel,
}: DateTimeFieldProps) {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme === 'unspecified' ? 'light' : colorScheme];
  const { accent } = useAccent();

  const [open, setOpen] = useState(false);

  const label = value ? (mode === 'date' ? formatDate(value) : formatDateTime(value)) : placeholder;

  function handleValueChange(_event: unknown, date: Date) {
    onChange(toLocalIso(date, mode));
  }

  return (
    <View style={styles.root}>
      <View style={styles.fieldRow}>
        <Pressable
          style={({ pressed }) => [
            styles.field,
            { backgroundColor: colors.backgroundElement },
            pressed && styles.pressed,
          ]}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
        >
          <ThemedText type="small" themeColor={value ? 'text' : 'textSecondary'} numberOfLines={1}>
            {label}
          </ThemedText>
        </Pressable>

        {value !== null && (
          <Pressable
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel="Törlés"
            style={({ pressed }) => pressed && styles.pressed}
          >
            <ThemedText type="small" style={[styles.clearLabel, { color: accent }]}>
              Törlés
            </ThemedText>
          </Pressable>
        )}
      </View>

      {open &&
        (Platform.OS === 'ios' ? (
          <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
            <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
              <Pressable style={[styles.card, { backgroundColor: colors.background }]}>
                <DateTimePicker
                  value={toDate(value)}
                  mode={mode}
                  onValueChange={handleValueChange}
                />

                <Pressable
                  style={({ pressed }) => [
                    styles.doneButton,
                    { backgroundColor: colors.backgroundElement, borderColor: accent },
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Kész"
                >
                  <ThemedText type="small" style={styles.doneLabel}>
                    Kész
                  </ThemedText>
                </Pressable>
              </Pressable>
            </Pressable>
          </Modal>
        ) : (
          <DateTimePicker
            presentation="dialog"
            value={toDate(value)}
            mode={mode}
            onValueChange={(event, date) => {
              setOpen(false);
              handleValueChange(event, date);
            }}
            onDismiss={() => setOpen(false)}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: Spacing.one,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  field: {
    flex: 1,
    height: 36,
    borderRadius: Spacing.two,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  clearLabel: {
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
  },
  card: {
    width: '100%',
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  doneButton: {
    height: 44,
    borderRadius: Spacing.two,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  doneLabel: {
    fontWeight: '600',
  },
});
