'use client'
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { NAV_ITEMS, canSee } from '@/lib/nav'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { whoami, loading, signOut } = useAuth()
  const { t, lang, setLang } = useLang()

  useEffect(() => {
    if (!loading && !whoami) router.replace('/login')
  }, [loading, whoami, router])

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-[#6E5446]">{t('loading')}</p>
      </div>
    )
  }
  if (!whoami) return null

  const items = NAV_ITEMS.filter((i) => canSee(whoami.permissions, i))

  return (
    <div className="flex flex-wrap" style={{ height: '100vh', overflow: 'hidden' }}>
      <nav
        aria-label="Main"
        className="basha-nav flex-1 flex flex-col gap-1 box-border"
        style={{
          flexBasis: 220,
          maxWidth: 248,
          background: '#121212',
          padding: '24px 16px',
          height: '100vh',
          overflowY: 'auto',
          position: 'sticky',
          top: 0,
        }}
      >
        <Link href={items[0]?.href ?? '/dashboard'} className="flex items-center gap-3 px-1 pb-4 no-underline">
          <img
            src="/logo.png"
            alt={t('appName')}
            className="w-11 h-11 rounded-xl object-cover flex-none"
            style={{ background: '#121212' }}
          />
          <span className="font-brand text-xl font-bold text-white">{t('appName')}</span>
        </Link>

        <div
          className="flex items-center gap-2.5 rounded-2xl mb-2"
          style={{ padding: '10px 12px', background: '#1E1E1E' }}
        >
          <span
            className="rounded-full flex items-center justify-center font-extrabold flex-none"
            style={{ width: 36, height: 36, background: '#F26522', color: '#121212' }}
          >
            {whoami.full_name?.slice(0, 1)}
          </span>
          <span className="flex flex-col min-w-0">
            <b className="text-white text-sm truncate">{whoami.full_name}</b>
            <span className="text-xs truncate" style={{ color: '#BFB3AA' }}>
              {lang === 'ar' ? whoami.role_ar : whoami.role_en}
            </span>
          </span>
        </div>

        {items.map((item) => {
          const active = pathname?.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 h-11 px-3.5 rounded-xl text-[15px] font-medium no-underline"
              style={{
                background: active ? '#F26522' : 'transparent',
                color: active ? '#121212' : '#D9CFC8',
                fontWeight: active ? 700 : 500,
              }}
            >
              {t(item.labelKey)}
            </Link>
          )
        })}

        <div className="flex-1 min-h-4" />

        <div className="flex gap-1 p-1 rounded-xl" style={{ background: '#1d1d1d' }}>
          <button
            onClick={() => setLang('ar')}
            className="flex-1 h-9 rounded-lg text-sm font-bold"
            style={{ background: lang === 'ar' ? '#F26522' : 'transparent', color: lang === 'ar' ? '#121212' : '#D9CFC8' }}
          >
            ع
          </button>
          <button
            onClick={() => setLang('en')}
            className="flex-1 h-9 rounded-lg text-sm font-bold"
            style={{ background: lang === 'en' ? '#F26522' : 'transparent', color: lang === 'en' ? '#121212' : '#D9CFC8' }}
          >
            EN
          </button>
        </div>
        <button
          onClick={() => {
            // Use a full page navigation (not client-side router) on sign-out: this guarantees every
            // in-memory React state (including a typed PIN) is wiped, not just the stored session.
            signOut().then(() => {
              window.location.href = '/login'
            })
          }}
          className="flex items-center gap-2.5 h-11 px-3.5 rounded-xl text-[15px] font-medium text-left"
          style={{ color: '#D9CFC8', background: 'transparent', border: 0, cursor: 'pointer' }}
        >
          {t('signOut')}
        </button>
      </nav>
      <main
        className="box-border flex flex-col gap-5"
        style={{ flex: '999 1 560px', minWidth: 0, padding: '32px 40px', height: '100vh', overflowY: 'auto' }}
      >
        {children}
      </main>
    </div>
  )
}
