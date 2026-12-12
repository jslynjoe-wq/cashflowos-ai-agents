'use server'

// "Sync from GHL now" on the Leads tab — the same sync the daily cron runs.
import { revalidatePath } from 'next/cache'
import { syncGhlLeads } from '@/lib/ghl-sync'

export async function syncNow(): Promise<void> {
  await syncGhlLeads()
  revalidatePath('/leads')
  revalidatePath('/')
}
