'use client'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createPinClient, getGoTrueClient, pinLogin } from './supabaseClient'
import { api, hasPerm, type Whoami } from './api'

type AuthMode = 'gotrue' | 'pin' | null

type PinSession = { access_token: string; expires_at: number; user: Record<string, unknown> }

const PIN_SESSION_KEY = 'basha_pin_session'

type AuthCtx = {
  loading: boolean
  mode: AuthMode
  whoami: Whoami | null
  db: SupabaseClient | null
  can: (perm: string) => boolean
  signInEmail: (email: string, password: string) => Promise<void>
  signInPin: (pin: string, deviceId: string) => Promise<void>
  signOut: () => Promise<void>
  refreshWhoami: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<AuthMode>(null)
  const [whoami, setWhoami] = useState<Whoami | null>(null)
  const [db, setDb] = useState<SupabaseClient | null>(null)
  const pinTokenRef = useRef<string | null>(null)

  const loadFromPinSession = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false
    const raw = sessionStorage.getItem(PIN_SESSION_KEY)
    if (!raw) return false
    try {
      const sess: PinSession = JSON.parse(raw)
      if (!sess.expires_at || sess.expires_at * 1000 <= Date.now()) {
        sessionStorage.removeItem(PIN_SESSION_KEY)
        return false
      }
      pinTokenRef.current = sess.access_token
      const client = createPinClient(() => pinTokenRef.current)
      const who = await api(client).whoami()
      setDb(client)
      setWhoami(who)
      setMode('pin')
      return true
    } catch {
      sessionStorage.removeItem(PIN_SESSION_KEY)
      return false
    }
  }, [])

  const loadFromGoTrue = useCallback(async (): Promise<boolean> => {
    const client = getGoTrueClient()
    const { data } = await client.auth.getSession()
    if (!data.session) return false
    try {
      const who = await api(client).whoami()
      setDb(client)
      setWhoami(who)
      setMode('gotrue')
      return true
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const gotPin = await loadFromPinSession()
      if (!gotPin && !cancelled) {
        await loadFromGoTrue()
      }
      if (!cancelled) setLoading(false)
    })()

    const client = getGoTrueClient()
    const { data: sub } = client.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_OUT') {
        if (mode === 'gotrue') {
          setDb(null)
          setWhoami(null)
          setMode(null)
        }
      }
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const signInEmail = useCallback(async (email: string, password: string) => {
    const client = getGoTrueClient()
    const { error } = await client.auth.signInWithPassword({ email, password })
    if (error) throw error
    const who = await api(client).whoami()
    setDb(client)
    setWhoami(who)
    setMode('gotrue')
  }, [])

  const signInPin = useCallback(async (pin: string, deviceId: string) => {
    const result = await pinLogin(pin, deviceId)
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(PIN_SESSION_KEY, JSON.stringify(result))
    }
    pinTokenRef.current = result.access_token
    const client = createPinClient(() => pinTokenRef.current)
    const who = await api(client).whoami()
    setDb(client)
    setWhoami(who)
    setMode('pin')
  }, [])

  const signOut = useCallback(async () => {
    if (mode === 'gotrue') {
      await getGoTrueClient().auth.signOut()
    }
    if (typeof window !== 'undefined') sessionStorage.removeItem(PIN_SESSION_KEY)
    pinTokenRef.current = null
    setDb(null)
    setWhoami(null)
    setMode(null)
  }, [mode])

  const refreshWhoami = useCallback(async () => {
    if (!db) return
    const who = await api(db).whoami()
    setWhoami(who)
  }, [db])

  const can = useCallback((perm: string) => hasPerm(whoami?.permissions, perm), [whoami])

  return (
    <Ctx.Provider value={{ loading, mode, whoami, db, can, signInEmail, signInPin, signOut, refreshWhoami }}>
      {children}
    </Ctx.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
