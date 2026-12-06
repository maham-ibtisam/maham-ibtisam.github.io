import { useRef, useState } from 'react'
import { applyBackup, exportBackup, exportCsvFile, parseBackup, type BackupData } from '../lib/backup'
import type { Store } from '../lib/types'
import { Card, GhostButton, PrimaryButton } from './ui'

/**
 * Export / Import buttons for moving SpendWise data between laptops.
 * Used on the Dashboard (prominent) — the same flow also lives in Settings.
 *
 * How it works: Export downloads a JSON backup file. Send that file to
 * the other laptop (WhatsApp / email / USB), open SpendWise there, press
 * Import, pick the file, then choose Merge (keep what is already there,
 * add the new expenses) or Replace (throw away this laptop's data and
 * use the file's data instead).
 */
export default function DataTransfer({
  store,
  onRestore,
  onSaved,
}: {
  store: Store
  onRestore: (incoming: BackupData, mode: 'merge' | 'replace') => void
  onSaved: (message: string) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<BackupData | null>(null)

  async function onFile(file: File | undefined) {
    if (!file) return
    const backup = parseBackup(await file.text())
    if (!backup) {
      onSaved('Could not read that file — is it a SpendWise JSON backup?')
      return
    }
    setPending(backup)
  }

  return (
    <Card>
      <h3 className="mb-1 font-semibold text-slate-900">Doosre laptop pe le jayein / layein</h3>
      <p className="mb-3 text-sm text-slate-500">
        Website kahin se bhi khulti hai, lekin data is browser mein save hota hai — is liye doosre laptop pe
        khud nahi aata. Export dabayein, file doosre laptop pe bhejein (WhatsApp / email / USB), wahan
        SpendWise khol ke Import dabayein aur file select karein. JSON file se sab kuch aa jata hai —
        expenses, categories, sab.
      </p>
      <div className="flex flex-wrap gap-2">
        <PrimaryButton
          onClick={() => {
            exportBackup(store)
            onSaved('JSON backup download ho gayi — is file ko doosre laptop pe bhejein.')
          }}
        >
          Export — JSON backup
        </PrimaryButton>
        <GhostButton onClick={() => fileRef.current?.click()}>Import — JSON backup…</GhostButton>
        <GhostButton
          onClick={() => {
            exportCsvFile(store)
            onSaved('CSV export downloaded — Excel / Sheets mein dekhne ke liye.')
          }}
        >
          Export CSV (Excel)
        </GhostButton>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {pending && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-800">
            Backup mein {pending.expenses.length} expenses hain
            {pending.categories.length ? ` aur ${pending.categories.length} categories` : ''}. Aapka
            maujooda data khud overwrite <strong>nahi</strong> hoga — choose karein:
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <PrimaryButton
              onClick={() => {
                const merged = applyBackup(store, pending, 'merge')
                const added = merged.expenses.length - store.expenses.length
                onRestore(pending, 'merge')
                onSaved(`Merge ho gaya — ${added} naye expenses add hue, purana data waise hi hai.`)
                setPending(null)
              }}
            >
              Merge — purana bhi rahe, naya bhi aaye
            </PrimaryButton>
            <GhostButton
              onClick={() => {
                if (window.confirm('Is laptop ka saara data backup wale data se replace ho jayega. Pakka?')) {
                  onRestore(pending, 'replace')
                  onSaved(`Replace ho gaya — ab ${pending.expenses.length} expenses backup wale hain.`)
                  setPending(null)
                }
              }}
            >
              Replace — sirf backup wala data
            </GhostButton>
            <GhostButton onClick={() => setPending(null)}>Cancel</GhostButton>
          </div>
        </div>
      )}
    </Card>
  )
}
