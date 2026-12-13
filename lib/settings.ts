import 'server-only'
import { supabase, supabaseConfigured } from './supabase'

// Small key → value store (Supabase table `settings`) for things the agents need
// that aren't secrets: pay links, the attendee-sheet URL, the workshop date.

export async function getSetting<T = any>(key: string, fallback: T): Promise<T> {
  if (!supabaseConfigured) return fallback
  const { data, error } = await supabase.from('settings').select('value').eq('key', key).maybeSingle()
  if (error || !data) return fallback
  return (data.value as T) ?? fallback
}

export async function setSetting(key: string, value: unknown): Promise<boolean> {
  if (!supabaseConfigured) return false
  const { error } = await supabase
    .from('settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) console.error('[CFO] setSetting failed:', error.message)
  return !error
}

// A pay link the Lead Follow-up agent can attach. `price` (RM) lets it pick the
// link that matches the lead's GHL value; `default` is used when nothing matches.
export type PayLink = { label: string; url: string; price?: number; default?: boolean }
