'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { firstAllowedHref } from '@/lib/nav'

export default function Home() {
  const router = useRouter()
  const { loading, whoami } = useAuth()

  useEffect(() => {
    if (loading) return
    if (!whoami) {
      router.replace('/login')
    } else {
      router.replace(firstAllowedHref(whoami.permissions))
    }
  }, [loading, whoami, router])

  return (
    <div className="flex-1 flex items-center justify-center">
      <p className="text-[#6E5446]">…</p>
    </div>
  )
}
