'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { firstAllowedHref } from '@/lib/nav'

export default function RequirePermission({ perms, children }: { perms: string[]; children: React.ReactNode }) {
  const router = useRouter()
  const { whoami, loading, can } = useAuth()
  const { t } = useLang()
  const allowed = perms.some((p) => can(p))

  useEffect(() => {
    if (loading) return
    if (!whoami) {
      router.replace('/login')
      return
    }
    if (!allowed) {
      router.replace(firstAllowedHref(whoami.permissions))
    }
  }, [loading, whoami, allowed, router])

  if (loading || !whoami) {
    return (
      <div className="flex-1 flex items-center justify-center p-10">
        <p className="text-[#6E5446]">{t('loading')}</p>
      </div>
    )
  }
  if (!allowed) {
    return (
      <div className="flex-1 flex items-center justify-center p-10">
        <p className="text-[#6E5446]">{t('notAuthorized')}</p>
      </div>
    )
  }
  return <>{children}</>
}
