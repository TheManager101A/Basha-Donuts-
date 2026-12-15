'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { firstAllowedHref } from '@/lib/nav'

function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server'
  let id = localStorage.getItem('basha_device_id')
  if (!id) {
    id = 'tablet-' + Math.random().toString(36).slice(2, 10)
    localStorage.setItem('basha_device_id', id)
  }
  return id
}

export default function LoginPage() {
  const router = useRouter()
  const { t, lang, setLang, dir } = useLang()
  const { whoami, loading, signInEmail, signInPin } = useAuth()
  const [tab, setTab] = useState<'pin' | 'email'>('pin')
  const [pin, setPin] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!loading && whoami) {
      router.replace(firstAllowedHref(whoami.permissions))
    }
  }, [loading, whoami, router])

  const pressDigit = (d: string) => {
    if (busy) return
    setError(null)
    setPin((p) => (p.length >= 6 ? p : p + d))
  }
  const backspace = () => setPin((p) => p.slice(0, -1))
  const clearPin = () => setPin('')

  const submitPin = async (value: string) => {
    if (value.length < 4) return
    setBusy(true)
    setError(null)
    try {
      await signInPin(value, getDeviceId())
    } catch (e: any) {
      if (e.message === 'wrong_pin') setError(t('login_wrong_pin'))
      else if (e.message === 'device_locked') setError(t('login_device_locked'))
      else setError(t('login_failed'))
      setPin('')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (pin.length >= 4 && pin.length <= 6 && !busy) {
      const timer = setTimeout(() => {
        if (pin.length === 6) submitPin(pin)
      }, 50)
      return () => clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin])

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signInEmail(email, password)
    } catch {
      setError(t('login_failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex-1 flex items-center justify-center p-6" dir={dir}>
      <div className="w-full max-w-sm flex flex-col gap-5">
        <div className="flex flex-col items-center gap-2">
          <div
            className="font-brand text-2xl font-bold"
            style={{ color: '#2B1A12' }}
          >
            {t('appName')}
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-white border border-[#E6CFC0]">
            <button
              onClick={() => setLang('ar')}
              className="h-9 min-w-11 px-3 rounded-lg text-sm font-bold"
              style={{ background: lang === 'ar' ? '#2B1A12' : 'transparent', color: lang === 'ar' ? '#fff' : '#2B1A12' }}
            >
              ع
            </button>
            <button
              onClick={() => setLang('en')}
              className="h-9 min-w-11 px-3 rounded-lg text-sm font-bold"
              style={{ background: lang === 'en' ? '#2B1A12' : 'transparent', color: lang === 'en' ? '#fff' : '#2B1A12' }}
            >
              EN
            </button>
          </div>
        </div>

        <div className="basha-card flex flex-col gap-4">
          <div className="flex gap-2 p-1 rounded-xl bg-[#FFF8F2]">
            <button
              onClick={() => { setTab('pin'); setError(null) }}
              className="flex-1 h-10 rounded-lg text-sm font-semibold"
              style={{ background: tab === 'pin' ? '#F26522' : 'transparent', color: tab === 'pin' ? '#121212' : '#2B1A12' }}
            >
              {t('login_pin_tab')}
            </button>
            <button
              onClick={() => { setTab('email'); setError(null) }}
              className="flex-1 h-10 rounded-lg text-sm font-semibold"
              style={{ background: tab === 'email' ? '#F26522' : 'transparent', color: tab === 'email' ? '#121212' : '#2B1A12' }}
            >
              {t('login_email_tab')}
            </button>
          </div>

          {error && (
            <p className="text-sm font-semibold rounded-lg px-3 py-2" style={{ background: '#F9DADA', color: '#8E1F1F' }}>
              {error}
            </p>
          )}

          {tab === 'pin' ? (
            <div className="flex flex-col items-center gap-4">
              <p className="text-sm text-[#6E5446]">{t('login_pin_prompt')}</p>
              <div className="flex gap-2" dir="ltr">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-9 h-11 rounded-lg border-2 flex items-center justify-center text-xl font-bold"
                    style={{ borderColor: i < pin.length ? '#F26522' : '#E6CFC0' }}
                  >
                    {i < pin.length ? '•' : ''}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 w-full" dir="ltr">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    onClick={() => pressDigit(d)}
                    disabled={busy}
                    className="h-14 rounded-xl text-xl font-bold bg-white border border-[#E6CFC0] active:bg-[#FFE8DC]"
                  >
                    {d}
                  </button>
                ))}
                <button onClick={clearPin} disabled={busy} className="h-14 rounded-xl text-sm font-semibold bg-white border border-[#E6CFC0]">
                  {t('login_clear')}
                </button>
                <button
                  onClick={() => pressDigit('0')}
                  disabled={busy}
                  className="h-14 rounded-xl text-xl font-bold bg-white border border-[#E6CFC0] active:bg-[#FFE8DC]"
                >
                  0
                </button>
                <button onClick={backspace} disabled={busy} className="h-14 rounded-xl text-sm font-semibold bg-white border border-[#E6CFC0]">
                  ⌫
                </button>
              </div>
              <button className="basha-btn-primary w-full" disabled={busy || pin.length < 4} onClick={() => submitPin(pin)}>
                {t('login_signin')}
              </button>
            </div>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={submitEmail}>
              <input
                className="basha-input"
                type="email"
                placeholder={t('login_email')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                className="basha-input"
                type="password"
                placeholder={t('login_password')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button className="basha-btn-primary" disabled={busy} type="submit">
                {t('login_signin')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
