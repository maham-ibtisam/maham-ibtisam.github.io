import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js'
import { DEFAULT_CATEGORIES } from './categories'
import type { Category, Expense, Store } from './types'

/**
 * Cloud sync (Supabase) for SpendWise.
 *
 * One row per user in public.user_data:
 *   user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
 *   data    jsonb  NOT NULL   -- the whole Store as JSON
 *   updated_at timestamptz NOT NULL DEFAULT now()
 * RLS: "Users can manage own data" (auth.uid() = user_id).
 *
 * localStorage stays the offline cache and the source of truth on the
 * device: the app works fully without the cloud, and sync only ever
 * merges — it never deletes local data and never overwrites local data
 * with an empty remote.
 *
 * Credentials come from Vite env vars (see .env.example). The anon key
 * is safe to embed in the client build — RLS protects every row.
 * When the vars are absent (or the dummy values used in local dev),
 * cloudEnabled is false and the app runs local-only.
 */

// import.meta.env exists in Vite; under tsx/node tests it is undefined.
const env =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}
const SUPABASE_URL = env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY

export const cloudEnabled =
  !!SUPABASE_URL &&
  !!SUPABASE_ANON_KEY &&
  SUPABASE_URL.startsWith('https://') &&
  SUPABASE_URL.includes('.supabase.co') &&
  SUPABASE_URL !== 'https://dummy.supabase.co' &&
  SUPABASE_ANON_KEY !== 'dummy-key'

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(SUPABASE_URL as string, SUPABASE_ANON_KEY as string)
  : null

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'local-only'

export type { Session, User }

// ---------------------------------------------------------------- auth ---

export async function signUp(
  email: string,
  password: string,
): Promise<{ user: User | null; session: Session | null; error: string | null }> {
  if (!supabase) return { user: null, session: null, error: 'Cloud sync is not set up yet.' }
  const { data, error } = await supabase.auth.signUp({ email, password })
  return {
    user: data.user,
    session: data.session,
    error: error ? friendlyAuthError(error.message) : null,
  }
}

export async function signIn(
  email: string,
  password: string,
): Promise<{ user: User | null; error: string | null }> {
  if (!supabase) return { user: null, error: 'Cloud sync is not set up yet.' }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  return { user: data.user, error: error ? friendlyAuthError(error.message) : null }
}

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut()
}

export async function getSession(): Promise<Session | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session
}

export function onAuthChange(
  callback: (session: Session | null) => void,
): (() => void) | null {
  if (!supabase) return null
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => callback(session))
  return () => subscription.unsubscribe()
}

/** Supabase error messages are technical; show plain language instead. */
function friendlyAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email ya password ghalat hai.'
  if (/user already registered|already registered/i.test(message))
    return 'Is email pe account pehle se hai — Login dabayein.'
  if (/password/i.test(message) && /at least|short|6 characters/i.test(message))
    return 'Password kam se kam 6 characters ka hona chahiye.'
  if (/email/i.test(message) && /invalid/i.test(message)) return 'Sahi email address likhein.'
  if (/email not confirmed/i.test(message))
    return 'Email confirm nahi hui — apni email mein confirmation link pe click karein, phir Login dabayein.'
  if (/network|fetch failed/i.test(message)) return 'Internet nahi mil raha — phir try karein.'
  return 'Login nahi ho saka — phir try karein.'
}

// ---------------------------------------------------------------- sync ---

function isValidStore(v: unknown): v is Store {
  if (!v || typeof v !== 'object') return false
  const s = v as Partial<Store>
  return Array.isArray(s.expenses) && Array.isArray(s.categories)
}

/** Upload the whole store for this user. Never throws — returns ok:false on failure. */
export async function pushStore(
  userId: string,
  store: Store,
): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: false }
  try {
    const { error } = await supabase
      .from('user_data')
      .upsert({ user_id: userId, data: store, updated_at: new Date().toISOString() })
    return { ok: !error }
  } catch {
    return { ok: false }
  }
}

/** Download this user's store. Returns { store: null } when the user has
 * no cloud row yet (first login). Never throws. */
export async function pullStore(
  userId: string,
): Promise<{ store: Store | null; ok: boolean }> {
  if (!supabase) return { store: null, ok: false }
  try {
    const { data, error } = await supabase
      .from('user_data')
      .select('data')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) return { store: null, ok: false }
    if (!data) return { store: null, ok: true }
    const store = (data as { data: unknown }).data
    return { store: isValidStore(store) ? store : null, ok: true }
  } catch {
    return { store: null, ok: false }
  }
}

/**
 * Merge a cloud store with the local store. Union of expenses by id —
 * for the same id the version with the later updatedAt wins (a tie keeps
 * the local copy). Categories: local wins, remote ones missing locally
 * are added. Currency: the remote one only when local is still the
 * default PKR. Never drops data either side has.
 */
export function mergeStores(local: Store, remote: Store): Store {
  const byId = new Map<string, Expense>()
  for (const e of local.expenses) byId.set(e.id, e)
  for (const e of remote.expenses) {
    const existing = byId.get(e.id)
    if (!existing) {
      byId.set(e.id, e)
    } else {
      const localTime = Date.parse(existing.updatedAt ?? '')
      const remoteTime = Date.parse(e.updatedAt ?? '')
      if (!Number.isNaN(remoteTime) && (Number.isNaN(localTime) || remoteTime > localTime)) {
        byId.set(e.id, e)
      }
    }
  }
  const knownCategories = new Set(local.categories.map((c) => c.id))
  const categories: Category[] = [
    ...local.categories,
    ...remote.categories.filter((c) => c && typeof c.id === 'string' && !knownCategories.has(c.id)),
  ]
  return {
    version: Math.max(local.version, remote.version),
    expenses: [...byId.values()],
    categories: categories.length ? categories : DEFAULT_CATEGORIES,
    currency: local.currency === 'PKR' && remote.currency && remote.currency !== 'PKR' ? remote.currency : local.currency,
  }
}
