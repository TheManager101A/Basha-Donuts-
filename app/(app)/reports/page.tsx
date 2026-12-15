'use client'
import RequirePermission from '@/components/RequirePermission'
import ComingSoon from '@/components/ComingSoon'

export default function Page() {
  return (
    <RequirePermission perms={['reports_view']}>
      <ComingSoon titleKey="nav_reports" />
    </RequirePermission>
  )
}
