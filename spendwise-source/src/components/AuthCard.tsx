import { useState } from 'react'
import { cloudEnabled, signIn, signOut, signUp, type SyncStatus } from '../lib/cloud'
import { Card, GhostButton, PrimaryButton, inputCls, labelCls } from './ui'

/**
 * Login / cloud sync card.
 * - Not signed in: email + password, Login and Create account buttons.
 *   Login se data cloud mein save hota hai — mobile aur laptop dono pe
 *   hamesha updated data dikhta hai, bina Export/Import ke.
 * - Signed in: email, sync status, Logout button.
 * - When the cloud is not configured (no Supabase env vars), renders
 *   nothing — the app stays local-only.
 */
export default function AuthCard({
  userEmail,
  syncStatus,
  onSignedIn,
  onSignedOut,
  onSaved,
}: {
  userEmail: string | null
  syncStatus: SyncStatus
  onSignedIn: () => void
  onSignedOut: () => void
  onSaved: (message: string) => void
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!cloudEnabled) return null

  async function submit(mode: 'login' | 'signup') {
    if (!email.trim() || !password) {
      setError('Email aur password dono likhein.')
      return
    }
    if (password.length < 6) {
      setError('Password kam se kam 6 characters ka hona chahiye.')
      return
    }
    setBusy(true)
    setError('')
    if (mode === 'login') {
      const { error: err } = await signIn(email.trim(), password)
      setBusy(false)
      if (err) {
        setError(err)
        return
      }
      setPassword('')
      onSignedIn()
      return
    }
    const { session, error: err } = await signUp(email.trim(), password)
    setBusy(false)
    if (err) {
      setError(err)
      return
    }
    setPassword('')
    if (!session) {
      // Supabase email confirmation is on: the account exists, but the
      // user must click the link in their email before they can log in.
      onSaved('Account ban gaya — apni email mein confirmation link pe click karein, phir Login dabayein.')
      return
    }
    onSaved('Account ban gaya — ab aapka data cloud mein sync hoga.')
    onSignedIn()
  }

  if (userEmail) {
    const statusText =
      syncStatus === 'synced'
        ? 'Synced — sab devices pe updated'
        : syncStatus === 'syncing'
          ? 'Syncing…'
          : syncStatus === 'offline'
            ? 'Offline — changes is device pe save hain'
            : 'Local only'
    const statusCls =
      syncStatus === 'synced'
        ? 'bg-green-100 text-green-800'
        : syncStatus === 'syncing'
          ? 'bg-amber-100 text-amber-800'
          : 'bg-slate-100 text-slate-600'
    return (
      <Card className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-700">
          <span className="font-semibold text-slate-900">{userEmail}</span> se login hain
          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${statusCls}`}>
            {statusText}
          </span>
        </p>
        <GhostButton
          onClick={() => {
            void signOut()
            onSignedOut()
          }}
        >
          Logout
        </GhostButton>
      </Card>
    )
  }

  return (
    <Card>
      <h3 className="mb-1 font-semibold text-slate-900">Login — mobile aur laptop dono pe same data</h3>
      <p className="mb-3 text-sm text-slate-500">
        Login karein to aapka kharcha cloud mein save ho jayega — mobile pe add karein to laptop pe khud aa
        jayega, aur laptop pe add karein to mobile pe. Export/Import ki zaroorat nahi rahegi.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="auth-email">Email *</label>
          <input
            id="auth-email"
            className={inputCls}
            type="email"
            autoComplete="email"
            placeholder="aapki@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit('login')
            }}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="auth-password">Password *</label>
          <input
            id="auth-password"
            className={inputCls}
            type="password"
            autoComplete="current-password"
            placeholder="Kam se kam 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit('login')
            }}
          />
        </div>
      </div>
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <PrimaryButton disabled={busy} onClick={() => void submit('login')}>
          {busy ? 'Wait…' : 'Login'}
        </PrimaryButton>
        <GhostButton onClick={() => void submit('signup')}>Create account</GhostButton>
      </div>
    </Card>
  )
}
