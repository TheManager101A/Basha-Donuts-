import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL as string
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  // eslint-disable-next-line no-console
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY env vars')
}

/** Singleton GoTrue client for owner/manager email+password sessions (persists itself to localStorage). */
let goTrueClient: SupabaseClient | null = null
export function getGoTrueClient(): SupabaseClient {
  if (!goTrueClient) {
    goTrueClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  }
  return goTrueClient
}

/** A client for a PIN-logged-in session: carries the custom edge-function JWT via accessToken callback. */
export function createPinClient(getToken: () => string | null): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    accessToken: async () => getToken(),
  })
}

export type PinLoginResult = {
  access_token: string
  expires_at: number
  user: Record<string, unknown>
}

export async function pinLogin(pin: string, deviceId: string): Promise<PinLoginResult> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/pin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ pin, device_id: deviceId }),
  })
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) throw new Error('wrong_pin')
  if (res.status === 423) throw new Error('device_locked')
  if (!res.ok) throw new Error(body.error ?? 'login_failed')
  return body as PinLoginResult
}
