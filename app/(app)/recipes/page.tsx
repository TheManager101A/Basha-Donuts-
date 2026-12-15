'use client'
import RequirePermission from '@/components/RequirePermission'
import ComingSoon from '@/components/ComingSoon'

export default function Page() {
  return (
    <RequirePermission perms={['recipes_manage', 'production_record']}>
      <ComingSoon titleKey="nav_recipes" />
    </RequirePermission>
  )
}
