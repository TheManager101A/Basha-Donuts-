'use client'
import RequirePermission from '@/components/RequirePermission'
import ComingSoon from '@/components/ComingSoon'

export default function Page() {
  return (
    <RequirePermission perms={['employees_manage']}>
      <ComingSoon titleKey="nav_employees" />
    </RequirePermission>
  )
}
