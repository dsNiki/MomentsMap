import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getAllCategories } from '@/db/categoryRepository';
import { getSetting } from '@/db/settingsRepository';

const DEFAULT_CLUSTER_COLOR = '#E53935';

interface UseMapColorsResult {
  categoryColors: Map<number, string>;
  clusterColor: string;
}

/**
 * A térkép színei: kategóriánkénti szín és a klaszter jelvény színe.
 *
 * A képernyő fókuszba kerülésekor újratölt, így a beállításokban elvégzett
 * módosítás a térképre visszatérve azonnal látszik.
 */
export function useMapColors(): UseMapColorsResult {
  const [categoryColors, setCategoryColors] = useState<Map<number, string>>(new Map());
  const [clusterColor, setClusterColor] = useState(DEFAULT_CLUSTER_COLOR);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      (async () => {
        try {
          const rows = await getAllCategories();
          const map = new Map<number, string>();
          for (const row of rows) {
            if (row.color !== null) map.set(row.id, row.color);
          }
          if (!cancelled) setCategoryColors(map);
        } catch {
          if (!cancelled) setCategoryColors(new Map());
        }

        try {
          const stored = await getSetting('clusterColor');
          if (!cancelled) setClusterColor(stored ?? DEFAULT_CLUSTER_COLOR);
        } catch {
          if (!cancelled) setClusterColor(DEFAULT_CLUSTER_COLOR);
        }
      })();

      return () => {
        cancelled = true;
      };
    }, []),
  );

  return { categoryColors, clusterColor };
}
