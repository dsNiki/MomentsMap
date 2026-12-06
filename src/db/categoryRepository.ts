import { DEFAULT_CATEGORY_ENTRIES } from '@/constants/categories';
import { getConnection } from '@/db/database';
import { Category } from '@/db/types';

/**
 * Visszaadja az összes kategóriát névsorrendben.
 */
export async function getAllCategories(): Promise<Category[]> {
  const db = getConnection();
  return db.getAllAsync<Category>('SELECT * FROM categories ORDER BY name ASC');
}

/**
 * Betölti az előre definiált kategóriákat az adatbázisba.
 * INSERT OR IGNORE: ha már léteznek, nem fut le újra, így biztonságosan
 * hívható minden alkalmazásindításkor.
 */
export async function seedCategories(): Promise<void> {
  const db = getConnection();

  for (const { name, color } of DEFAULT_CATEGORY_ENTRIES) {
    await db.runAsync('INSERT OR IGNORE INTO categories (name) VALUES (?)', name);
    // Csak a még színtelen sorokat tölti fel, hogy a felhasználó választását ne írja felül
    await db.runAsync(
      'UPDATE categories SET color = ? WHERE name = ? AND color IS NULL',
      color,
      name,
    );
  }
}

/**
 * Új kategória felvétele. A név UNIQUE, így duplikátum esetén hibát dob.
 */
export async function insertCategory(name: string, color: string): Promise<number> {
  const db = getConnection();
  const result = await db.runAsync(
    'INSERT INTO categories (name, color) VALUES (?, ?)',
    name.trim(),
    color,
  );
  return result.lastInsertRowId;
}

export async function updateCategoryColor(id: number, color: string): Promise<void> {
  const db = getConnection();
  await db.runAsync('UPDATE categories SET color = ? WHERE id = ?', color, id);
}

/**
 * Kategória törlése. A photos.category_id ON DELETE SET NULL, így a fotók
 * megmaradnak, csak a kategória-hozzárendelésük szűnik meg.
 */
export async function deleteCategory(id: number): Promise<void> {
  const db = getConnection();
  await db.runAsync('DELETE FROM categories WHERE id = ?', id);
}
