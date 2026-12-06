import { DEFAULT_CATEGORIES } from './categories'
import type { Category, Expense, Store } from './types'
import { downloadFile, expensesToCsv, todayISO } from './utils'

/**
 * Move SpendWise data between devices.
 *
 * The website itself opens from anywhere (GitHub Pages), but the data
 * lives in each browser's localStorage — it does not follow the user
 * from one laptop to another. The fix is a JSON backup file:
 * Export on laptop A, send the file to laptop B (WhatsApp / email / USB),
 * Import it there. JSON carries everything (expenses, categories,
 * currency); CSV is only for viewing in Excel/Sheets and cannot be
 * imported back with ids and dates intact.
 */
export interface BackupData {
  expenses: Expense[]
  categories: Category[]
  currency: string
}

function isValidExpense(e: unknown): e is Expense {
  if (!e || typeof e !== 'object') return false
  const x = e as Partial<Expense>
  return (
    typeof x.description === 'string' &&
    typeof x.amount === 'number' &&
    x.amount > 0 &&
    typeof x.date === 'string'
  )
}

function isValidCategory(c: unknown): c is Category {
  if (!c || typeof c !== 'object') return false
  const x = c as Partial<Category>
  return typeof x.id === 'string' && typeof x.name === 'string'
}

/** Parse a SpendWise JSON backup (full store object, or a plain expense
 * array from an older backup). Returns null when the file is not a
 * usable backup. Never invents or repairs data. */
export function parseBackup(text: string): BackupData | null {
  try {
    const parsed: unknown = JSON.parse(text)
    const rawExpenses: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { expenses?: unknown }).expenses)
        ? ((parsed as { expenses: unknown[] }).expenses)
        : []
    const expenses = rawExpenses.filter(isValidExpense)
    if (!expenses.length) return null
    const rawCategories: unknown[] = Array.isArray(parsed)
      ? []
      : Array.isArray((parsed as { categories?: unknown }).categories)
        ? ((parsed as { categories: unknown[] }).categories)
        : []
    const categories = rawCategories.filter(isValidCategory)
    const currency =
      !Array.isArray(parsed) && typeof (parsed as { currency?: unknown }).currency === 'string'
        ? ((parsed as { currency: string }).currency as string)
        : 'PKR'
    return { expenses, categories, currency }
  } catch {
    return null
  }
}

/** Merge a backup into the current store (keeps existing data, adds only
 * what is missing), or replace the current store with the backup. */
export function applyBackup(current: Store, incoming: BackupData, mode: 'merge' | 'replace'): Store {
  if (mode === 'replace') {
    return {
      ...current,
      expenses: incoming.expenses,
      categories: incoming.categories.length ? incoming.categories : DEFAULT_CATEGORIES,
      currency: incoming.currency || 'PKR',
    }
  }
  const knownExpenses = new Set(current.expenses.map((e) => e.id))
  const knownCategories = new Set(current.categories.map((c) => c.id))
  return {
    ...current,
    expenses: [...current.expenses, ...incoming.expenses.filter((e) => !knownExpenses.has(e.id))],
    categories: [
      ...current.categories,
      ...incoming.categories.filter((c) => !knownCategories.has(c.id)),
    ],
  }
}

export function backupFileName(): string {
  return `spendwise-backup-${todayISO()}.json`
}

export function exportBackup(store: Store): void {
  downloadFile(backupFileName(), JSON.stringify(store, null, 2), 'application/json')
}

export function exportCsvFile(store: Store): void {
  downloadFile(
    'spendwise-expenses.csv',
    expensesToCsv(store.expenses, (id) => store.categories.find((c) => c.id === id)?.name ?? id),
    'text/csv',
  )
}
