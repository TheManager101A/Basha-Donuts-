'use client'
import RequirePermission from '@/components/RequirePermission'
import ComingSoon from '@/components/ComingSoon'

export default function Page() {
  return (
    <RequirePermission perms={['materials_manage']}>
      <ComingSoon titleKey="nav_inventory" />
    </RequirePermission>
  )
}
