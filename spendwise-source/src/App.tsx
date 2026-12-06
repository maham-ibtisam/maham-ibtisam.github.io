import {
  BarChart3,
  Camera,
  History as HistoryIcon,
  LayoutDashboard,
  PlusCircle,
  Settings as SettingsIcon,
  Upload,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ExpenseDraft } from './components/ExpenseForm'
import { applyBackup, type BackupData } from './lib/backup'
import { DEFAULT_CATEGORIES } from './lib/categories'
import {
  cloudEnabled,
  getSession,
  mergeStores,
  onAuthChange,
  pullStore,
  pushStore,
  type SyncStatus,
  type User,
} from './lib/cloud'
import { SEED_VERSION } from './lib/seed'
import { localStorageAdapter, newExpense } from './lib/storage'
import type { Category, Expense, ParsedRow, Store, View } from './lib/types'
import { formatMoney, monthKey, monthLabel, sum, todayISO, uid } from './lib/utils'
import AddExpensePage from './pages/AddExpensePage'
import Analytics from './pages/Analytics'
import Dashboard from './pages/Dashboard'
import History from './pages/History'
import ImportPage from './pages/ImportPage'
import ScannerPage from './pages/ScannerPage'
import SettingsPage from './pages/SettingsPage'

const NAV: Array<{ id: View; label: string; short: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { id: 'add', label: 'Add Expense', short: 'Add', icon: PlusCircle },
  { id: 'history', label: 'History', short: 'History', icon: HistoryIcon },
  { id: 'analytics', label: 'Analytics', short: 'Insights', icon: BarChart3 },
  { id: 'import', label: 'Import', short: 'Import', icon: Upload },
  { id: 'scanner', label: 'Smart Scanner', short: 'Scan', icon: Camera },
  { id: 'settings', label: 'Settings', short: 'Settings', icon: SettingsIcon },
]

export default function App() {
  const [store, setStore] = useState<Store>(() => localStorageAdapter.load())
  const [view, setView] = useState<View>('dashboard')
  const [toast, setToast] = useState('')
  // Month selected in the Dashboard filter; the header chip follows it while on Dashboard.
  const [dashboardMonth, setDashboardMonth] = useState<string | null>(null)

  // --- Cloud sync (Supabase). localStorage stays the offline cache; the
  // cloud only ever merges, never deletes local data. When the cloud is
  // not configured, user stays null and everything works local-only.
  const [user, setUser] = useState<User | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local-only')
  const [syncReady, setSyncReady] = useState(false)
  const storeRef = useRef(store)
  const lastInitialSyncUser = useRef<string | null>(null)
  const initialSyncRunning = useRef(false)

  useEffect(() => {
    storeRef.current = store
  }, [store])

  async function handleSignedIn(u: User) {
    if (lastInitialSyncUser.current === u.id) return
    lastInitialSyncUser.current = u.id
    setUser((prev) => (prev?.id === u.id ? prev : u))
    if (initialSyncRunning.current) return
    initialSyncRunning.current = true
    setSyncReady(false)
    setSyncStatus('syncing')
    const { store: remote, ok } = await pullStore(u.id)
    if (!ok) {
      // Network / cloud error: keep working locally, do not lose anything.
      setSyncStatus('offline')
    } else if (!remote) {
      // First login: nothing in the cloud yet — upload this device's data.
      const pushed = await pushStore(u.id, storeRef.current)
      setSyncStatus(pushed.ok ? 'synced' : 'offline')
      if (pushed.ok) setToast('Cloud sync on — data updated on all devices.')
    } else {
      const merged = mergeStores(storeRef.current, remote)
      setStore(merged)
      storeRef.current = merged
      const pushed = await pushStore(u.id, merged)
      setSyncStatus(pushed.ok ? 'synced' : 'offline')
      setToast('Cloud sync on — data updated on all devices.')
    }
    setSyncReady(true)
    initialSyncRunning.current = false
  }

  function handleSignedOut() {
    setUser(null)
    setSyncReady(false)
    setSyncStatus('local-only')
    lastInitialSyncUser.current = null
  }

  // Pick up an existing session on load and follow sign-in / sign-out.
  useEffect(() => {
    if (!cloudEnabled) return
    let cancelled = false
    void getSession().then((session) => {
      if (!cancelled && session?.user) void handleSignedIn(session.user)
    })
    const unsubscribe = onAuthChange((session) => {
      if (session?.user) void handleSignedIn(session.user)
      else handleSignedOut()
    })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
    // handleSignedIn/handleSignedOut are stable enough for this listener;
    // re-subscribing on every render would drop the session listener.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Debounced push: ~2s after the last local change, upload the store.
  // Only while signed in and after the first pull/merge has finished, so
  // a pre-merge local copy can never overwrite the cloud.
  useEffect(() => {
    if (!cloudEnabled || !user || !syncReady) return
    setSyncStatus('syncing')
    const t = setTimeout(() => {
      void pushStore(user.id, storeRef.current).then(({ ok }) =>
        setSyncStatus(ok ? 'synced' : 'offline'),
      )
    }, 2000)
    return () => clearTimeout(t)
  }, [store, user, syncReady])

  useEffect(() => {
    localStorageAdapter.save(store)
  }, [store])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const { expenses, categories, currency } = store
  // Header chip: follows the Dashboard month filter while on Dashboard,
  // otherwise shows the current calendar month.
  const headerMonthKey = view === 'dashboard' && dashboardMonth ? dashboardMonth : monthKey(todayISO())
  const headerTotal = sum(expenses.filter((e) => monthKey(e.date) === headerMonthKey))

  function addDrafts(drafts: ExpenseDraft[], transactionId = uid()) {
    const now = new Date().toISOString()
    const made: Expense[] = drafts.map((d) => {
      const e = newExpense({ ...d, transactionId })
      e.createdAt = now
      e.updatedAt = now
      return e
    })
    setStore((s) => ({ ...s, expenses: [...made, ...s.expenses] }))
  }

  function addParsedRows(rows: ParsedRow[], date: string) {
    const transactionId = uid()
    addDrafts(
      rows
        .filter((r) => r.amount !== null && r.description.trim())
        .map((r) => ({
          description: r.description.trim(),
          amount: r.amount as number,
          categoryId: r.categoryId,
          date,
          quantity: r.quantity,
        })),
      transactionId,
    )
  }

  function updateExpense(id: string, draft: ExpenseDraft) {
    setStore((s) => ({
      ...s,
      expenses: s.expenses.map((e) =>
        e.id === id
          ? { ...e, ...draft, quantity: draft.quantity, notes: draft.notes, merchant: draft.merchant, updatedAt: new Date().toISOString() }
          : e,
      ),
    }))
    setToast('Expense updated.')
  }

  function deleteExpense(id: string) {
    setStore((s) => ({ ...s, expenses: s.expenses.filter((e) => e.id !== id) }))
    setToast('Expense deleted.')
  }

  function restore(incoming: BackupData, mode: 'merge' | 'replace') {
    setStore((s) => applyBackup(s, incoming, mode))
  }

  function clearAll() {
    setStore({ version: SEED_VERSION, expenses: [], categories: DEFAULT_CATEGORIES, currency: 'PKR' })
    setToast('All data cleared.')
  }

  function deleteCategory(id: string) {
    setStore((s) => ({
      ...s,
      categories: s.categories.filter((c) => c.id !== id),
      expenses: s.expenses.map((e) => (e.categoryId === id ? { ...e, categoryId: 'other' } : e)),
    }))
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <button type="button" onClick={() => setView('dashboard')} className="flex items-center gap-2.5">
            <span className="rounded-xl bg-green-600 p-2 text-white">
              <Wallet className="h-5 w-5" />
            </span>
            <span className="text-left">
              <span className="block text-lg font-bold leading-tight">SpendWise</span>
              <span className="block text-[11px] text-slate-500">Personal expense tracker · PKR</span>
            </span>
          </button>
          <div className="hidden text-right sm:block">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">{monthLabel(headerMonthKey)}</p>
            <p className="text-base font-bold text-green-700">{formatMoney(headerTotal, currency)}</p>
          </div>
          <button
            type="button"
            onClick={() => setView('add')}
            className="rounded-xl bg-green-600 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
          >
            + Add expense
          </button>
        </div>
        {/* Desktop nav */}
        <nav className="mx-auto hidden max-w-6xl gap-1 overflow-x-auto px-4 pb-2 lg:flex" aria-label="Main navigation">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setView(n.id)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium ${
                view === n.id ? 'bg-green-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <n.icon className="h-4 w-4" />
              {n.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:pt-6 lg:pb-10">
        {view === 'dashboard' && (
          <Dashboard
            store={store}
            expenses={expenses}
            categories={categories}
            currency={currency}
            onMonthChange={setDashboardMonth}
            onSave={addDrafts}
            onSaved={setToast}
            onRestore={restore}
            userEmail={user?.email ?? null}
            syncStatus={syncStatus}
            onSignedIn={() => {}}
            onSignedOut={handleSignedOut}
          />
        )}
        {view === 'add' && <AddExpensePage categories={categories} onSave={addDrafts} onSaved={setToast} />}
        {view === 'history' && (
          <History expenses={expenses} categories={categories} currency={currency} onUpdate={updateExpense} onDelete={deleteExpense} />
        )}
        {view === 'analytics' && <Analytics expenses={expenses} categories={categories} currency={currency} />}
        {view === 'import' && <ImportPage categories={categories} onSave={addParsedRows} onSaved={setToast} />}
        {view === 'scanner' && <ScannerPage categories={categories} onSave={addParsedRows} onSaved={setToast} />}
        {view === 'settings' && (
          <SettingsPage
            store={store}
            onCurrencyChange={(c) => setStore((s) => ({ ...s, currency: c }))}
            onAddCategory={(c: Category) => setStore((s) => ({ ...s, categories: [...s.categories, c] }))}
            onUpdateCategory={(id, patch) =>
              setStore((s) => ({ ...s, categories: s.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
            }
            onDeleteCategory={deleteCategory}
            onRestore={restore}
            onClearAll={clearAll}
            onSaved={setToast}
          />
        )}
        <p className="mt-8 text-center text-xs text-slate-400">
          {cloudEnabled
            ? 'Login karein to data cloud mein sync hota hai — warna data sirf is browser (localStorage) mein save hota hai. Export a JSON backup regularly.'
            : 'Data is stored only in this browser (localStorage). Export a JSON backup regularly.'}{' '}
          OCR runs locally with free Tesseract.js — no API key, no uploads.
        </p>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white lg:hidden" aria-label="Mobile navigation">
        <div className="grid grid-cols-7">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setView(n.id)}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${
                view === n.id ? 'text-green-700' : 'text-slate-500'
              }`}
            >
              <n.icon className="h-5 w-5" />
              {n.short}
            </button>
          ))}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg lg:bottom-6" role="status">
          <span>{toast}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setToast('')} className="rounded-lg p-1 hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
