// Előre definiált kategóriák – a seedCategories() ezeket tölti be az adatbázisba

/** Kategória- és klaszterszínek: világos és sötét térképen is jól látható paletta */
export const CATEGORY_PALETTE: string[] = [
  '#E53935', // vörös
  '#FB8C00', // narancs
  '#FDD835', // sárga
  '#43A047', // zöld
  '#00ACC1', // türkiz
  '#1E88E5', // kék
  '#5E35B1', // lila
  '#D81B60', // rózsaszín
  '#6D4C41', // barna
  '#546E7A', // palakék
];

export interface DefaultCategory {
  name: string;
  color: string;
}

export const DEFAULT_CATEGORY_ENTRIES: DefaultCategory[] = [
  { name: 'Természet', color: CATEGORY_PALETTE[0] },
  { name: 'Város', color: CATEGORY_PALETTE[1] },
  { name: 'Épület', color: CATEGORY_PALETTE[2] },
  { name: 'Emberek', color: CATEGORY_PALETTE[3] },
  { name: 'Esemény', color: CATEGORY_PALETTE[4] },
  { name: 'Utazás', color: CATEGORY_PALETTE[5] },
  { name: 'Étel', color: CATEGORY_PALETTE[6] },
  { name: 'Sport', color: CATEGORY_PALETTE[7] },
  { name: 'Állatok', color: CATEGORY_PALETTE[8] },
  { name: 'Egyéb', color: CATEGORY_PALETTE[9] },
];

export const DEFAULT_CATEGORIES: string[] = DEFAULT_CATEGORY_ENTRIES.map(entry => entry.name);
