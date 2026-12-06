import { buildSeedExpenses } from '../src/lib/seed.ts'
import { applyBackup, parseBackup, type BackupData } from '../src/lib/backup.ts'
import { cloudEnabled, mergeStores } from '../src/lib/cloud.ts'
import { mergeMissingSeedExpenses, migrateStoredCategories } from '../src/lib/storage.ts'
import { parseExpenseText } from '../src/lib/parse.ts'
import { suggestCategory } from '../src/lib/categorize.ts'
import { monthStats } from '../src/lib/analytics.ts'
import { DEFAULT_CATEGORIES } from '../src/lib/categories.ts'

let failures = 0
function check(name: string, cond: boolean, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`)
  if (!cond) failures++
}

const seed = buildSeedExpenses()
check('seed count = 101', seed.length === 101, `got ${seed.length}`)
check('seed total = 382623', seed.reduce((s, e) => s + e.amount, 0) === 382623)
check('seed Oct month total', monthStats(seed, '2026-10').total === 199619)
check('seed Oct count', monthStats(seed, '2026-10').count === 60)
check('seed Nov month total', monthStats(seed, '2026-11').total === 183004)
check('seed Nov count', monthStats(seed, '2026-11').count === 41)
check('seed undated displayDate', seed.filter((e) => e.displayDate === 'Oct 2026').length === 51)
check('seed Nov displayDate', seed.filter((e) => e.displayDate === 'Nov 2026').length === 41)
check('seed dated items', seed.filter((e) => !e.displayDate).length === 9)
check('seed amounts are numbers', seed.every((e) => typeof e.amount === 'number'))
// Migration: a stored October-only copy (60 items) must gain the 41 November items, keeping its own items.
const octOnly = seed.filter((e) => e.date.startsWith('2026-10'))
const merged = mergeMissingSeedExpenses(octOnly)
check('migration adds Nov to Oct-only copy', merged.length === 101, `got ${merged.length}`)
check('migration Nov total', monthStats(merged, '2026-11').total === 183004)
check('migration is idempotent', mergeMissingSeedExpenses(merged).length === 101)
// Category migration: a stored pre-redesign copy gets sheet names/colours;
// a category the user renamed herself is left alone.
const legacyCats = [
  { id: 'grocery', name: 'Grocery', icon: 'shopping-cart', color: '#16a34a', isDefault: true },
  { id: 'utilities', name: 'Utilities & Bills', icon: 'zap', color: '#ea580c', isDefault: true },
  { id: 'food', name: 'Mera Khana', icon: 'utensils', color: '#dc2626', isDefault: true },
]
const migratedCats = migrateStoredCategories(legacyCats)
check('category migration renames Groceries', migratedCats[0].name === 'Groceries' && migratedCats[0].color === '#7fb8a8', JSON.stringify(migratedCats[0]))
check('category migration renames Bills', migratedCats[1].name === 'Bills' && migratedCats[1].color === '#f28b82', JSON.stringify(migratedCats[1]))
check('category migration keeps user-renamed category', migratedCats[2].name === 'Mera Khana', JSON.stringify(migratedCats[2]))

const parsed = parseExpenseText(`Rainbow grocery = 9500
Buns = 450
Eggs = 280
Lettuce = 250
Kids items = 350
Water bill = 4500
Shawarma = 1000`)
check('whatsapp parse count = 7', parsed.length === 7, `got ${parsed.length}`)
check(
  'whatsapp parse total = 16330',
  parsed.reduce((s, r) => s + (r.amount ?? 0), 0) === 16330,
  `got ${parsed.reduce((s, r) => s + (r.amount ?? 0), 0)}`,
)
check('whatsapp first row', parsed[0].description === 'Rainbow grocery' && parsed[0].amount === 9500)
check('whatsapp water bill category', parsed[5].categoryId === 'utilities')

const alt = parseExpenseText('Eggs - 280\nMilk: 300\nBuns 450\n1 Dozen Eggs - 280\n2 Milk Packs - 600\nEggs = Rs. 280')
check('alt formats count = 6', alt.length === 6, `got ${alt.length}`)
check('alt formats amounts', JSON.stringify(alt.map((r) => r.amount)) === '[280,300,450,280,600,280]', JSON.stringify(alt.map((r) => r.amount)))
check('qty 1 dozen eggs', alt[3].quantity === 1 && alt[3].description === 'Eggs', JSON.stringify(alt[3]))
check('qty 2 milk packs', alt[4].quantity === 2 && alt[4].description === 'Milk Packs', JSON.stringify(alt[4]))

check('categorize milk->grocery', suggestCategory('Milk') === 'grocery')
check('categorize petrol->transport', suggestCategory('Petrol') === 'transport')
check('categorize taxi->transport', suggestCategory('Taxi to market') === 'transport')
check('categorize train->travelling', suggestCategory('Train ticket') === 'travelling')
check('categorize KFC->food', suggestCategory('KFC') === 'food')
check('categorize school fee->education', suggestCategory('School fee') === 'education')
check('categorize netflix->subscriptions', suggestCategory('Netflix') === 'subscriptions')
check('categorize gift->gifts', suggestCategory('Gift for friend') === 'gifts')
check('categorize birthday gift stays family', suggestCategory('Ahmad Birthday Cake + Gifts') === 'family')
check('categorize client->business', suggestCategory('Client meeting lunch') === 'business')
check('categorize unknown->null', suggestCategory('Xyzabc random') === null)
check('16 default categories', DEFAULT_CATEGORIES.length === 16, `got ${DEFAULT_CATEGORIES.length}`)
check('category ids stable for seed', ['grocery', 'utilities', 'food', 'healthcare', 'travelling'].every((id) => DEFAULT_CATEGORIES.some((c) => c.id === id)))
check('category colours unique', new Set(DEFAULT_CATEGORIES.map((c) => c.color)).size === DEFAULT_CATEGORIES.length)
check('sheet category labels', ['Bills', 'Subscriptions', 'Groceries', 'Food & Drink', 'Health & Wellbeing', 'Travel', 'Transport', 'Business', 'Gifts'].every((n) => DEFAULT_CATEGORIES.some((c) => c.name === n)))
// Seed category totals must be unchanged by the label/colour rename (ids stable).
check('seed education total still 162650', seed.filter((e) => e.categoryId === 'education').reduce((s, e) => s + e.amount, 0) === 162650)

const bad = parseExpenseText('just some words\n\n= 500')
check(
  'no amount invented: text-only line kept with blank amount, amount-only line dropped',
  bad.length === 1 && bad[0].amount === null && bad[0].description === 'just some words',
  `got ${JSON.stringify(bad)}`,
)

// Backup / transfer between laptops: parse a full store, merge without
// duplicating, replace wholesale. Invalid files must not invent data.
const seedExpenses = buildSeedExpenses()
const backupText = JSON.stringify({
  version: 2,
  expenses: seedExpenses,
  categories: [{ id: 'grocery', name: 'Groceries', icon: 'shopping-cart', color: '#7fb8a8', isDefault: true }],
  currency: 'PKR',
})
const parsedBackup = parseBackup(backupText)
check('backup parses full store', parsedBackup !== null && parsedBackup.expenses.length === 101 && parsedBackup.categories.length === 1, `got ${parsedBackup?.expenses.length}`)
check('backup rejects garbage', parseBackup('not json') === null)
check('backup rejects no valid expenses', parseBackup(JSON.stringify({ expenses: [{ description: 'x' }] })) === null)
const backupStore = { version: 2, expenses: seedExpenses.slice(0, 60), categories: [], currency: 'PKR' }
const mergedStore = applyBackup(backupStore, parsedBackup as BackupData, 'merge')
check('backup merge adds only missing', mergedStore.expenses.length === 101, `got ${mergedStore.expenses.length}`)
check('backup merge keeps existing first', mergedStore.expenses[0].id === seedExpenses[0].id)
const replacedStore = applyBackup(backupStore, parsedBackup as BackupData, 'replace')
check('backup replace uses file data', replacedStore.expenses.length === 101 && replacedStore.categories.length === 1 && replacedStore.currency === 'PKR')

// Cloud sync merge: union by id, later updatedAt wins, ties keep local;
// categories: local wins, missing remote ones are added; currency: remote
// only when local is still the default PKR.
check('cloud disabled without env vars', cloudEnabled === false)
const baseExpense = {
  id: 'e1',
  description: 'Eggs',
  amount: 280,
  categoryId: 'grocery',
  date: '2026-12-01',
  transactionId: 'e1',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}
const localStore = {
  version: 2,
  expenses: [baseExpense, { ...baseExpense, id: 'e2', description: 'Milk', amount: 300, updatedAt: '2026-12-01T11:00:00.000Z' }],
  categories: [{ id: 'grocery', name: 'Groceries', icon: 'shopping-cart', color: '#7fb8a8', isDefault: true }],
  currency: 'PKR',
}
const remoteStore = {
  version: 2,
  expenses: [
    { ...baseExpense, amount: 350, updatedAt: '2026-12-01T12:00:00.000Z' },
    { ...baseExpense, id: 'e3', description: 'Chai', amount: 300, updatedAt: '2026-12-01T09:00:00.000Z' },
    { ...baseExpense, id: 'e2', amount: 999, updatedAt: '2026-12-01T11:00:00.000Z' },
  ],
  categories: [
    { id: 'grocery', name: 'GROCERY-REMOTE', icon: 'shopping-cart', color: '#000000', isDefault: true },
    { id: 'food', name: 'Food & Drink', icon: 'utensils', color: '#a8d5a2', isDefault: true },
  ],
  currency: 'USD',
}
const cloudMerged = mergeStores(localStore, remoteStore)
check('cloud merge unions expenses', cloudMerged.expenses.length === 3, `got ${cloudMerged.expenses.length}`)
check('cloud merge later updatedAt wins', cloudMerged.expenses.find((e) => e.id === 'e1')?.amount === 350)
check('cloud merge tie keeps local', cloudMerged.expenses.find((e) => e.id === 'e2')?.amount === 300)
check('cloud merge adds remote-only expense', cloudMerged.expenses.some((e) => e.id === 'e3'))
check('cloud merge local category wins', cloudMerged.categories.find((c) => c.id === 'grocery')?.name === 'Groceries')
check('cloud merge adds missing remote category', cloudMerged.categories.some((c) => c.id === 'food'))
check('cloud merge remote currency when local is PKR', cloudMerged.currency === 'USD')
check('cloud merge keeps local currency when not PKR', mergeStores({ ...localStore, currency: 'AED' }, remoteStore).currency === 'AED')
check('cloud merge empty remote keeps local', mergeStores(localStore, { version: 2, expenses: [], categories: [], currency: 'PKR' }).expenses.length === 2)

if (failures) {
  console.error(`${failures} FAILURES`)
  process.exit(1)
}
console.log('ALL LOGIC TESTS PASSED')
