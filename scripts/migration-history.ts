import { readdirSync } from 'node:fs'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import journal from '../drizzle/meta/_journal.json' with { type: 'json' }

export const config = { migrationsFolder: './drizzle' }

export function localHistory() {
  const files = new Set(readdirSync(config.migrationsFolder).filter(name => name.endsWith('.sql')))
  let previous = 0
  for (const [index, entry] of journal.entries.entries()) {
    if (entry.idx !== index || !Number.isSafeInteger(entry.when) || entry.when <= previous ||
        !files.delete(entry.tag + '.sql')) {
      throw new Error(`Invalid migration journal at index ${index}.`)
    }
    previous = entry.when
  }
  if (files.size || !previous) throw new Error('Missing journal entries or untracked SQL migrations.')
  return readMigrationFiles(config)
}

type Applied = { created_at: string | number; hash: string }

export function checkHistory(applied: Applied[], complete = false) {
  const local = localHistory()
  for (const [index, row] of applied.entries()) {
    const expected = local[index]
    if (!expected || Number(row.created_at) !== expected.folderMillis || row.hash !== expected.hash) {
      throw new Error(`Migration history mismatch at index ${index}. Restore the original SQL and journal before proceeding.`)
    }
  }
  if (complete && applied.length !== local.length) throw new Error('Database has pending migrations.')
}
