'use client'
import RequirePermission from '@/components/RequirePermission'
import ComingSoon from '@/components/ComingSoon'

export default function Page() {
  return (
    <RequirePermission perms={['stocktake_count', 'stocktake_approve']}>
      <ComingSoon titleKey="nav_stocktake" />
    </RequirePermission>
  )
}
