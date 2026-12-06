import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { suggestCategory } from '../lib/categorize'
import AuthCard from '../components/AuthCard'
import DataTransfer from '../components/DataTransfer'
import type { ExpenseDraft } from '../components/ExpenseForm'
import { categoryTotals, dailyTotals, monthStats, monthlyTrend } from '../lib/analytics'
import type { BackupData } from '../lib/backup'
import type { SyncStatus } from '../lib/cloud'
import { DEFAULT_CATEGORIES, categoryById } from '../lib/categories'
import type { Category, Expense, Store } from '../lib/types'
import { formatMoney, monthKey, monthLabel, prevMonthKey, sum, todayISO } from '../lib/utils'
import { Card, CategoryChip, EmptyState, PrimaryButton, StatCard, inputCls, labelCls } from '../components/ui'

/** Dark text on light header colours, white text on dark ones. */
function headerTextColor(hex: string): string {
  const n = hex.replace('#', '')
  const r = parseInt(n.slice(0, 2), 16)
  const g = parseInt(n.slice(2, 4), 16)
  const b = parseInt(n.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.62 ? '#1e293b' : '#ffffff'
}

function QuickAdd({
  categories,
  onSave,
  onSaved,
}: {
  categories: Category[]
  onSave: (drafts: ExpenseDraft[]) => void
  onSaved: (msg: string) => void
}) {
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [categoryId, setCategoryId] = useState('grocery')
  const [categoryTouched, setCategoryTouched] = useState(false)
  const [error, setError] = useState('')

  function onDescription(value: string) {
    setDescription(value)
    if (!categoryTouched && value.trim().length >= 2) {
      const suggestion = suggestCategory(value)
      if (suggestion) setCategoryId(suggestion)
    }
  }

  function submit() {
    if (!description.trim()) {
      setError('Item ka naam likhein.')
      return
    }
    const amt = Number(amount)
    if (!amount || Number.isNaN(amt) || amt <= 0) {
      setError('Sahi amount (0 se zyada) likhein.')
      return
    }
    if (!date) {
      setError('Date select karein.')
      return
    }
    setError('')
    onSave([{ description: description.trim(), amount: amt, categoryId, date }])
    onSaved('Expense added.')
    setDescription('')
    setAmount('')
    setCategoryTouched(false)
  }

  return (
    <Card>
      <h3 className="font-semibold text-slate-900">Quick Add — aaj ka kharcha</h3>
      <p className="mb-3 text-xs text-slate-500">Roz ka kharcha seconds mein add karein — naam, amount, category chip, Add.</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_150px]">
        <div>
          <label className={labelCls} htmlFor="quick-desc">Item name *</label>
          <input
            id="quick-desc"
            className={inputCls}
            placeholder="e.g. Eggs, Milk, Chai..."
            value={description}
            onChange={(e) => onDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="quick-amt">Amount (PKR) *</label>
          <input
            id="quick-amt"
            className={inputCls}
            type="number"
            min="1"
            inputMode="decimal"
            placeholder="500"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="quick-date">Date *</label>
          <input id="quick-date" className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <p className={`${labelCls} mt-3`}>Category</p>
      <div className="flex flex-wrap gap-1.5">
        {categories.map((c) => {
          const selected = c.id === categoryId
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setCategoryId(c.id)
                setCategoryTouched(true)
              }}
              className={`rounded-full px-2.5 py-1.5 text-xs font-semibold ${selected ? 'ring-2 ring-slate-900 ring-offset-1' : 'opacity-85 hover:opacity-100'}`}
              style={{
                backgroundColor: selected ? c.color : `${c.color}26`,
                color: selected ? headerTextColor(c.color) : '#334155',
              }}
            >
              {c.name}
            </button>
          )
        })}
      </div>
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      <div className="mt-3">
        <PrimaryButton onClick={submit}>+ Add expense</PrimaryButton>
      </div>
    </Card>
  )
}

export default function Dashboard({
  store,
  expenses,
  categories,
  currency,
  onMonthChange,
  onSave,
  onSaved,
  onRestore,
  userEmail,
  syncStatus,
  onSignedIn,
  onSignedOut,
}: {
  store: Store
  expenses: Expense[]
  categories: Category[]
  currency: string
  onMonthChange?: (month: string) => void
  onSave?: (drafts: ExpenseDraft[]) => void
  onSaved?: (msg: string) => void
  onRestore?: (incoming: BackupData, mode: 'merge' | 'replace') => void
  userEmail?: string | null
  syncStatus?: SyncStatus
  onSignedIn?: () => void
  onSignedOut?: () => void
}) {
  const availableMonths = useMemo(() => {
    const keys = [...new Set(expenses.map((e) => monthKey(e.date)))].sort().reverse()
    const cur = monthKey(todayISO())
    if (!keys.includes(cur)) keys.unshift(cur)
    return keys
  }, [expenses])

  const [month, setMonth] = useState(() => availableMonths[0] ?? monthKey(todayISO()))

  // Report the selected month up so the header chip follows the filter.
  useEffect(() => {
    onMonthChange?.(month)
  }, [month, onMonthChange])

  // Table columns and Quick Add chips always follow the sheet order, even
  // for users whose stored category list predates the sheet redesign
  // (their stored list keeps the old order; new categories were appended).
  const orderedCategories = useMemo(() => {
    const order = new Map(DEFAULT_CATEGORIES.map((c, i) => [c.id, i]))
    return [...categories].sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99))
  }, [categories])

  const inMonth = useMemo(() => expenses.filter((e) => monthKey(e.date) === month), [expenses, month])
  const stats = monthStats(expenses, month)
  const prev = monthStats(expenses, prevMonthKey(month))
  const cats = categoryTotals(inMonth, categories)
  const topCat = cats[0]
  const trend = monthlyTrend(expenses, 6)
  const daily = dailyTotals(expenses, month)

  // Sheet-style Monthly Overview: months present in the data (oldest first),
  // plus the current month so December shows as a fresh Rs 0 row to fill in.
  const overviewMonths = useMemo(() => {
    const keys = [...new Set(expenses.map((e) => monthKey(e.date)))].sort()
    const cur = monthKey(todayISO())
    if (!keys.includes(cur)) keys.push(cur)
    return keys.sort()
  }, [expenses])
  const overview = useMemo(
    () =>
      overviewMonths.map((key) => {
        const inM = expenses.filter((e) => monthKey(e.date) === key)
        const byCat = new Map<string, number>()
        for (const e of inM) byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amount)
        return { key, byCat, total: sum(inM) }
      }),
    [overviewMonths, expenses],
  )
  const columnTotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of expenses) map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + e.amount)
    return map
  }, [expenses])
  const grandTotal = sum(expenses)
  const maxMonthTotal = Math.max(1, ...overview.map((o) => o.total))

  // This week: last 7 days ending today (Karachi date)
  const weekTotal = useMemo(() => {
    const today = todayISO()
    const d = new Date(`${today}T00:00:00`)
    const start = new Date(d)
    start.setDate(d.getDate() - 6)
    const startISO = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
    return sum(expenses.filter((e) => e.date >= startISO && e.date <= today))
  }, [expenses])

  const recent = useMemo(
    () => [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 8),
    [expenses],
  )

  const compareData = [
    { name: 'Last month', total: prev.total },
    { name: 'This month', total: stats.total },
  ]

  const authCard =
    onSaved && onSignedIn && onSignedOut ? (
      <AuthCard
        userEmail={userEmail ?? null}
        syncStatus={syncStatus ?? 'local-only'}
        onSignedIn={onSignedIn}
        onSignedOut={onSignedOut}
        onSaved={onSaved}
      />
    ) : null

  if (expenses.length === 0) {
    return (
      <div className="space-y-4">
        {authCard}
        {onSave && onSaved && <QuickAdd categories={orderedCategories} onSave={onSave} onSaved={onSaved} />}
        {onRestore && onSaved && <DataTransfer store={store} onRestore={onRestore} onSaved={onSaved} />}
        <EmptyState title="No expenses yet" body="Add your first expense — it takes a few seconds — and the dashboard will fill in automatically." />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {authCard}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Dashboard</h2>
        <select
          aria-label="Month filter"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        >
          {availableMonths.map((k) => (
            <option key={k} value={k}>{monthLabel(k)}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={monthLabel(month)} value={formatMoney(stats.total, currency)} sub={`${stats.count} transactions`} />
        <StatCard label="Last month" value={formatMoney(prev.total, currency)} sub={monthLabel(prevMonthKey(month))} />
        <StatCard label="This week" value={formatMoney(weekTotal, currency)} sub="Last 7 days" />
        <StatCard label="Avg daily" value={formatMoney(stats.avgDaily, currency)} sub={`${monthLabel(month)} · ${stats.daysWithSpending} spending days`} />
        <StatCard label="Transactions" value={String(stats.count)} sub={`${stats.items} individual items`} />
        <StatCard label="Highest category" value={topCat ? topCat.name : '—'} sub={topCat ? formatMoney(topCat.amount, currency) : 'No data'} />
      </div>

      {onSave && onSaved && <QuickAdd categories={orderedCategories} onSave={onSave} onSaved={onSaved} />}

      {onRestore && onSaved && <DataTransfer store={store} onRestore={onRestore} onSaved={onSaved} />}

      {/* Sheet-style Monthly Overview */}
      <Card>
        <h3 className="mb-1 font-semibold text-slate-900">Monthly Overview</h3>
        <p className="mb-3 text-xs text-slate-500">
          Har mahine ka kharcha, har category ke hisaab se — sheet ki tarah. Kisi month ki row pe tap karein to woh month select ho jayega.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 border border-slate-200 bg-slate-100 px-2 py-2 text-left font-bold text-slate-900">Month</th>
                {orderedCategories.map((c) => (
                  <th
                    key={c.id}
                    className="border border-slate-200 px-2 py-2 text-center text-[11px] font-bold leading-tight"
                    style={{ backgroundColor: c.color, color: headerTextColor(c.color) }}
                  >
                    {c.name}
                  </th>
                ))}
                <th className="border border-slate-200 px-2 py-2 text-center text-[11px] font-bold" style={{ backgroundColor: '#f28b82', color: '#1e293b' }}>
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {overview.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => setMonth(row.key)}
                  className={`cursor-pointer ${row.key === month ? 'bg-green-50 font-semibold' : 'hover:bg-slate-50'}`}
                  title="Is month ko select karein"
                >
                  <td className="sticky left-0 z-10 border border-slate-200 bg-white px-2 py-2 font-medium text-slate-900">{monthLabel(row.key)}</td>
                  {orderedCategories.map((c) => {
                    const amt = row.byCat.get(c.id) ?? 0
                    return (
                      <td key={c.id} className="border border-slate-200 px-2 py-2 text-right text-xs text-slate-700">
                        {amt > 0 ? formatMoney(amt, currency) : <span className="text-slate-300">—</span>}
                      </td>
                    )
                  })}
                  <td className="border border-slate-200 px-2 py-2 text-right text-xs font-bold text-slate-900">
                    {row.total > 0 ? formatMoney(row.total, currency) : <span className="font-normal text-slate-300">—</span>}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-200 font-bold">
                <td className="sticky left-0 z-10 border border-slate-200 bg-slate-200 px-2 py-2 text-slate-900">Total</td>
                {orderedCategories.map((c) => {
                  const amt = columnTotals.get(c.id) ?? 0
                  return (
                    <td key={c.id} className="border border-slate-200 px-2 py-2 text-right text-xs text-slate-900">
                      {amt > 0 ? formatMoney(amt, currency) : <span className="font-normal text-slate-400">—</span>}
                    </td>
                  )
                })}
                <td className="border border-slate-200 px-2 py-2 text-right text-xs text-slate-900">{formatMoney(grandTotal, currency)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Yearly Breakdown + Categories donut, like the sheet's bottom panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-1 font-semibold text-slate-900">Yearly Breakdown</h3>
          <p className="mb-3 text-xs text-slate-500">Har mahine ka total</p>
          <ul className="space-y-2.5">
            {overview.map((row) => (
              <li key={row.key} className="flex items-center gap-2 text-sm">
                <span className="w-20 shrink-0 text-slate-600">{monthLabel(row.key)}</span>
                <span className="h-4 flex-1 overflow-hidden rounded bg-slate-100">
                  <span
                    className="block h-full rounded bg-green-600"
                    style={{ width: `${Math.max(row.total > 0 ? 2 : 0, (row.total / maxMonthTotal) * 100)}%` }}
                  />
                </span>
                <span className="w-24 shrink-0 text-right font-semibold text-slate-900">{formatMoney(row.total, currency)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h3 className="mb-1 font-semibold text-slate-900">Categories</h3>
          <p className="mb-3 text-xs text-slate-500">{monthLabel(month)} — har category ka % share</p>
          {cats.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No spending in this month.</p>
          ) : (
            <div className="flex flex-col items-center gap-3 sm:flex-row">
              <div className="h-48 w-48 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={cats} dataKey="amount" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                      {cats.map((c) => (
                        <Cell key={c.id} fill={c.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatMoney(Number(v), currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="max-h-48 w-full space-y-1.5 overflow-y-auto pr-1">
                {cats.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                      {c.name}
                    </span>
                    <span className="font-semibold">{c.pct.toFixed(0)}% · {formatMoney(c.amount, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-1 font-semibold text-slate-900">Monthly spending trend</h3>
          <p className="mb-3 text-xs text-slate-500">Last 6 months, from your saved expenses</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v) => formatMoney(Number(v), currency)} />
                <Line type="monotone" dataKey="total" stroke="#16a34a" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="mb-1 font-semibold text-slate-900">This month vs last month</h3>
          <p className="mb-3 text-xs text-slate-500">{monthLabel(month)} vs {monthLabel(prevMonthKey(month))}</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v) => formatMoney(Number(v), currency)} />
                <Bar dataKey="total" fill="#16a34a" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="mb-1 font-semibold text-slate-900">Daily spending</h3>
          <p className="mb-3 text-xs text-slate-500">{monthLabel(month)}</p>
          {daily.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No spending in this month.</p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" fontSize={12} />
                  <YAxis fontSize={12} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v) => formatMoney(Number(v), currency)} labelFormatter={(d) => `Day ${d}`} />
                  <Bar dataKey="amount" fill="#22c55e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h3 className="mb-3 font-semibold text-slate-900">Recent transactions</h3>
        <ul className="divide-y divide-slate-100">
          {recent.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{e.description}</p>
                <p className="text-xs text-slate-500">{e.displayDate ?? new Date(`${e.date}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <CategoryChip category={categoryById(categories, e.categoryId)} size="sm" />
                <span className="text-sm font-bold text-slate-900">{formatMoney(e.amount, currency)}</span>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
