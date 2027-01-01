import type { BatchStatement, Database } from './database'

export type CatalogType = 'movie' | 'series'

export interface CustomCatalogRecord {
  id: number
  tokenId: number
  name: string
  type: CatalogType
  enabled: boolean
  position: number
  createdAt: string
  updatedAt: string
  itemCount: number
}

export interface CustomCatalogItemRecord {
  metaId: string
  position: number
  addedAt: string
}

interface CatalogRow {
  id: number
  token_id: number
  name: string
  type: CatalogType
  enabled: number
  position: number
  created_at: string
  updated_at: string
  item_count: number
}

function toRecord(row: CatalogRow): CustomCatalogRecord {
  return {
    id: row.id,
    tokenId: row.token_id,
    name: row.name,
    type: row.type,
    enabled: row.enabled !== 0,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: row.item_count,
  }
}

const SELECT_CATALOG = `
  SELECT c.id, c.token_id, c.name, c.type, c.enabled, c.position, c.created_at, c.updated_at,
    COUNT(i.meta_id) AS item_count
  FROM custom_catalogs c
  LEFT JOIN custom_catalog_items i ON i.catalog_id = c.id
`

export async function listCustomCatalogs(db: Database, tokenId: number, type?: CatalogType): Promise<CustomCatalogRecord[]> {
  const rows = await db.query(`
    ${SELECT_CATALOG}
    WHERE c.token_id = ? AND (? IS NULL OR c.type = ?)
    GROUP BY c.id
    ORDER BY c.position ASC, c.id ASC
  `).all(tokenId, type ?? null, type ?? null) as CatalogRow[]
  return rows.map(toRecord)
}

export async function getCustomCatalog(db: Database, id: number): Promise<CustomCatalogRecord | null> {
  const row = await db.query(`
    ${SELECT_CATALOG}
    WHERE c.id = ?
    GROUP BY c.id
  `).get(id) as CatalogRow | undefined
  return row ? toRecord(row) : null
}

export async function createCustomCatalog(
  db: Database,
  tokenId: number,
  name: string,
  type: CatalogType,
  now: string,
): Promise<CustomCatalogRecord> {
  const next = await db.query(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM custom_catalogs WHERE token_id = ?',
  ).get(tokenId) as { next: number }
  const info = await db.query(`
    INSERT INTO custom_catalogs (token_id, name, type, created_at, updated_at, position)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(tokenId, name, type, now, now, next.next)
  return (await getCustomCatalog(db, Number(info.lastInsertRowid)))!
}

export function setCatalogEnabledStatement(
  tokenId: number,
  id: number,
  enabled: boolean,
  now: string,
): BatchStatement {
  return {
    sql: 'UPDATE custom_catalogs SET enabled = ?, updated_at = ? WHERE id = ? AND token_id = ?',
    params: [enabled ? 1 : 0, now, id, tokenId],
  }
}

export async function setCatalogEnabled(
  db: Database,
  tokenId: number,
  id: number,
  enabled: boolean,
  now: string,
): Promise<boolean> {
  const statement = setCatalogEnabledStatement(tokenId, id, enabled, now)
  return (await db.query(statement.sql).run(...(statement.params as unknown[]))).changes > 0
}

export async function reorderCatalogs(db: Database, tokenId: number, orderedIds: number[]): Promise<boolean> {
  const custom = orderedIds.filter((id) => id !== 0)
  const owned = new Set((await listCustomCatalogs(db, tokenId)).map((catalog) => catalog.id))
  if (custom.some((id) => !owned.has(id))) return false
  // One atomic batch instead of an interactive transaction, which D1 lacks.
  const statements: BatchStatement[] = []
  for (const [index, id] of orderedIds.entries()) {
    if (id === 0) continue
    statements.push({
      sql: 'UPDATE custom_catalogs SET position = ? WHERE id = ? AND token_id = ?',
      params: [index, id, tokenId],
    })
  }
  await db.batch(statements)
  return true
}

export async function renameCustomCatalog(
  db: Database,
  tokenId: number,
  id: number,
  name: string,
  now: string,
): Promise<boolean> {
  return (await db.query('UPDATE custom_catalogs SET name = ?, updated_at = ? WHERE id = ? AND token_id = ?')
    .run(name, now, id, tokenId)).changes > 0
}

/** Statements that remove a catalog and its items without relying on foreign key cascades. */
export function deleteCustomCatalogStatements(tokenId: number, id: number): BatchStatement[] {
  return [
    {
      sql: `DELETE FROM custom_catalog_items WHERE catalog_id IN (
        SELECT id FROM custom_catalogs WHERE id = ? AND token_id = ?
      )`,
      params: [id, tokenId],
    },
    { sql: 'DELETE FROM custom_catalogs WHERE id = ? AND token_id = ?', params: [id, tokenId] },
  ]
}

export async function deleteCustomCatalog(db: Database, tokenId: number, id: number): Promise<boolean> {
  const owned = await db.query(
    'SELECT 1 AS present FROM custom_catalogs WHERE id = ? AND token_id = ?',
  ).get(id, tokenId)
  if (!owned) return false

  await db.batch(deleteCustomCatalogStatements(tokenId, id))
  return true
}

export async function catalogContainsItem(db: Database, catalogId: number, metaId: string): Promise<boolean> {
  const row = await db.query(
    'SELECT 1 AS present FROM custom_catalog_items WHERE catalog_id = ? AND meta_id = ? LIMIT 1',
  ).get(catalogId, metaId) as { present: number } | undefined
  return Boolean(row)
}

export async function addCatalogItem(
  db: Database,
  catalogId: number,
  metaId: string,
  now: string,
): Promise<void> {
  const row = await db.query(
    'SELECT COALESCE(MAX(position), -1) AS max FROM custom_catalog_items WHERE catalog_id = ?',
  ).get(catalogId) as { max: number }
  await db.query(`
    INSERT INTO custom_catalog_items (catalog_id, meta_id, position, added_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(catalog_id, meta_id) DO NOTHING
  `).run(catalogId, metaId, row.max + 1, now)
}

export async function removeCatalogItem(db: Database, catalogId: number, metaId: string): Promise<boolean> {
  return (await db.query('DELETE FROM custom_catalog_items WHERE catalog_id = ? AND meta_id = ?')
    .run(catalogId, metaId)).changes > 0
}

export async function listCatalogItems(db: Database, catalogId: number): Promise<CustomCatalogItemRecord[]> {
  const rows = await db.query(`
    SELECT meta_id, position, added_at FROM custom_catalog_items
    WHERE catalog_id = ?
    ORDER BY position ASC, added_at ASC
  `).all(catalogId) as Array<{ meta_id: string; position: number; added_at: string }>
  return rows.map((row) => ({ metaId: row.meta_id, position: row.position, addedAt: row.added_at }))
}
