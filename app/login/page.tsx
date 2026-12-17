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

  // Defense in depth: whenever this screen is shown with nobody signed in (fresh visit, or
  // landing back here after a sign-out), make sure no previously typed PIN/credentials linger.
  useEffect(() => {
    if (!loading && !whoami) {
      setPin('')
      setEmail('')
      setPassword('')
      setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, whoami])

  // Also clear the instant the tab/window regains visibility or focus, in case the device was left
  // on this screen unattended with a previous attempt still showing.
  useEffect(() => {
    const clearSensitive = () => {
      setPin('')
      setPassword('')
    }
    document.addEventListener('visibilitychange', clearSensitive)
    window.addEventListener('pageshow', clearSensitive)
    return () => {
      document.removeEventListener('visibilitychange', clearSensitive)
      window.removeEventListener('pageshow', clearSensitive)
    }
  }, [])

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

  // Let a physical keyboard drive the PIN pad too: digits, Backspace, Escape (clear), Enter (submit).
  useEffect(() => {
    if (tab !== 'pin') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy) return
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault()
        pressDigit(e.key)
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        backspace()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        clearPin()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        submitPin(pin)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, busy, pin])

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
    <div
      dir={dir}
      className="flex-1 flex flex-wrap min-h-screen relative"
      style={{ background: '#121212', color: '#fff' }}
    >
      {/* language toggle */}
      <div className="absolute z-10" style={{ top: 20, [dir === 'rtl' ? 'insetInlineEnd' : 'insetInlineStart']: 24 } as React.CSSProperties}>
        <div
          role="group"
          aria-label="Language"
          className="flex gap-0.5 p-[3px] rounded-xl bg-white"
          style={{ border: '1.5px solid #E6CFC0' }}
        >
          <button
            onClick={() => setLang('en')}
            className="flex items-center justify-center rounded-lg text-sm font-bold"
            style={{ minWidth: 44, height: 38, padding: '0 10px', background: lang === 'en' ? '#2B1A12' : 'transparent', color: lang === 'en' ? '#fff' : '#2B1A12' }}
          >
            EN
          </button>
          <button
            onClick={() => setLang('ar')}
            className="flex items-center justify-center rounded-lg text-sm font-bold font-brand"
            style={{ minWidth: 44, height: 38, padding: '0 10px', background: lang === 'ar' ? '#2B1A12' : 'transparent', color: lang === 'ar' ? '#fff' : '#2B1A12' }}
          >
            ع
          </button>
        </div>
      </div>

      {/* brand / decorative pane */}
      <div className="hidden md:flex relative flex-1 items-center justify-center overflow-hidden" style={{ minHeight: 420 }}>
        <div
          aria-hidden
          className="absolute"
          style={{ width: 560, height: 560, transform: 'rotate(45deg)', borderRadius: 72, background: '#F26522', opacity: 0.16 }}
        />
        <div
          aria-hidden
          className="absolute"
          style={{ width: 420, height: 420, transform: 'rotate(45deg)', borderRadius: 56, border: '2px solid #F26522', opacity: 0.45 }}
        />
        <div className="relative flex flex-col items-center gap-6">
          <img
            src="/logo.png"
            alt={t('appName')}
            style={{ width: 220, height: 220, borderRadius: 32, objectFit: 'cover' }}
          />
          <p className="m-0 font-brand font-bold text-2xl" style={{ color: '#FFE8DC' }}>
            {t('appTagline')}
          </p>
        </div>
      </div>

      {/* form pane */}
      <div
        className="flex-none w-full md:w-[560px] box-border flex flex-col gap-4"
        style={{ background: '#FFF8F2', color: '#2B1A12', padding: '84px 40px 40px' }}
      >
        <div className="flex flex-col gap-1">
          <div className="flex md:hidden items-center gap-2 mb-4">
            <img
              src="/logo.png"
              alt={t('appName')}
              className="rounded-xl"
              style={{ width: 44, height: 44, objectFit: 'cover' }}
            />
            <span className="font-brand text-xl font-bold">{t('appName')}</span>
          </div>
        </div>

        <div role="tablist" className="flex gap-2 bg-white rounded-2xl p-1.5" style={{ border: '1.5px solid #F1E2D6' }}>
          <button
            role="tab"
            aria-selected={tab === 'pin'}
            onClick={() => { setTab('pin'); setError(null) }}
            className="flex-1 h-11 rounded-xl font-bold text-[15px] font-brand"
            style={{ background: tab === 'pin' ? '#2B1A12' : 'transparent', color: tab === 'pin' ? '#fff' : '#2B1A12' }}
          >
            {t('login_pin_tab')}
          </button>
          <button
            role="tab"
            aria-selected={tab === 'email'}
            onClick={() => { setTab('email'); setError(null) }}
            className="flex-1 h-11 rounded-xl font-bold text-[15px] font-brand"
            style={{ background: tab === 'email' ? '#2B1A12' : 'transparent', color: tab === 'email' ? '#fff' : '#2B1A12' }}
          >
            {t('login_email_tab')}
          </button>
        </div>

        {tab === 'pin' ? (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>
                {t('login_pin_prompt')}
              </h1>
              <p className="m-0 text-[15px]" style={{ color: '#6E5446' }}>
                {t('login_pin_sub')}
              </p>
            </div>
            <div aria-label={t('login_pin_prompt')} className="flex gap-4 justify-center py-1" dir="ltr">
              {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
                <span
                  key={i}
                  className="rounded-full"
                  style={{
                    width: 18,
                    height: 18,
                    border: `2px solid ${error ? '#C62F2F' : '#F26522'}`,
                    background: i < pin.length ? (error ? '#C62F2F' : '#F26522') : 'transparent',
                  }}
                />
              ))}
            </div>
            <div dir="ltr" className="grid grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} className="basha-key" onClick={() => pressDigit(d)} disabled={busy}>
                  {d}
                </button>
              ))}
              <button className="basha-key" style={{ fontSize: 16, color: '#6E5446', fontFamily: 'Cairo, sans-serif' }} onClick={clearPin} disabled={busy}>
                {t('login_clear')}
              </button>
              <button className="basha-key" onClick={() => pressDigit('0')} disabled={busy}>
                0
              </button>
              <button
                className="basha-key"
                aria-label={t('login_backspace')}
                style={{ fontSize: 16, color: '#6E5446', fontFamily: 'Cairo, sans-serif' }}
                onClick={backspace}
                disabled={busy}
              >
                {t('login_backspace')}
              </button>
            </div>
            <button
              className="flex items-center justify-center rounded-2xl font-bold text-[17px] w-full"
              style={{ height: 56, border: 0, background: '#C94A12', color: '#fff', cursor: 'pointer', opacity: pin.length >= 4 && !busy ? 1 : 0.6 }}
              disabled={busy || pin.length < 4}
              onClick={() => submitPin(pin)}
            >
              {t('login_signin')}
            </button>
            <p role="status" className="m-0 text-sm text-center" style={{ minHeight: 20, color: error ? '#8E1F1F' : '#1F5C36' }}>
              {error}
            </p>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>
                {t('login_email_title')}
              </h1>
              <p className="m-0 text-[15px]" style={{ color: '#6E5446' }}>
                {t('login_email_sub')}
              </p>
            </div>
            <form className="flex flex-col gap-3" onSubmit={submitEmail}>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="lg-email" className="text-[13px] font-semibold" style={{ color: '#6E5446' }}>
                  {t('login_email')}
                </label>
                <input
                  id="lg-email"
                  className="basha-input"
                  dir="ltr"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="lg-pass" className="text-[13px] font-semibold" style={{ color: '#6E5446' }}>
                  {t('login_password')}
                </label>
                <input
                  id="lg-pass"
                  className="basha-input"
                  dir="ltr"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <button className="basha-btn-primary" style={{ height: 56, borderRadius: 16, fontSize: 17 }} disabled={busy} type="submit">
                {t('login_signin')}
              </button>
              <p role="status" className="m-0 text-sm text-center" style={{ minHeight: 20, color: error ? '#8E1F1F' : '#1F5C36' }}>
                {error}
              </p>
            </form>
          </>
        )}

        <p dir="ltr" className="m-0 text-center text-xs" style={{ color: '#9C8676' }}>
          Designed &amp; built by{' '}
          <a
            href="https://themanager101.com/ar#top"
            target="_blank"
            rel="noopener noreferrer"
            className="font-extrabold no-underline hover:underline"
            style={{ color: '#C94A12' }}
          >
            The Manager
          </a>
        </p>
      </div>
    </div>
  )
}
