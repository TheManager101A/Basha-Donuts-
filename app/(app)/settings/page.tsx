'use client'
import { useEffect, useMemo, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api } from '@/lib/api'

type Branch = { id: string; name: string; address: string | null; phone: string | null; currency: string }
type AppSettings = { branch_id: string; allow_negative_stock: boolean; show_vat: boolean; vat_rate_pct: number; default_language: 'ar' | 'en'; receipt_footer: string | null }
type Role = { id: string; key: string; name_en: string; name_ar: string; permissions: string[]; discount_limit_pct: number; is_owner: boolean }
type AuditRow = { id: number; user_id: string | null; action: string; table_name: string; record_id: string | null; before: any; after: any; created_at: string }

function SettingsContent() {
  const { db, can } = useAuth()
  const { t, lang } = useLang()
  const canEditRoles = can('employees_manage')

  const [branch, setBranch] = useState<Branch | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [saved, setSaved] = useState<AppSettings | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [limits, setLimits] = useState<Record<string, string>>({})
  const [savedLimits, setSavedLimits] = useState<Record<string, string>>({})
  const [profiles, setProfiles] = useState<{ id: string; full_name: string }[]>([])
  const [audit, setAudit] = useState<AuditRow[]>([])
  const [auditUser, setAuditUser] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).branch(), api(db).appSettings(), api(db).roles(), api(db).profiles(), api(db).auditLog(100)])
      .then(([b, s, r, p, a]) => {
        setBranch(b)
        setSavedBranch(b)
        setSettings(s)
        setSaved(s)
        setRoles(r)
        const l: Record<string, string> = {}
        r.forEach((role: Role) => {
          if (role.key === 'manager' || role.key === 'cashier') l[role.key] = String(role.discount_limit_pct)
        })
        setLimits(l)
        setSavedLimits(l)
        setProfiles(p)
        setAudit(a)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [db])

  const managerRole = roles.find((r) => r.key === 'manager')
  const cashierRole = roles.find((r) => r.key === 'cashier')

  const [savedBranch, setSavedBranch] = useState<Branch | null>(null)

  const dirty = useMemo(() => {
    if (!settings || !saved) return false
    const keys: (keyof AppSettings)[] = ['allow_negative_stock', 'show_vat', 'vat_rate_pct', 'default_language', 'receipt_footer']
    const settingsChanged = keys.some((k) => settings[k] !== saved[k])
    const limitsChanged = Object.keys(limits).some((k) => limits[k] !== savedLimits[k])
    const branchChanged = !!branch && !!savedBranch && (branch.name !== savedBranch.name || branch.address !== savedBranch.address || branch.phone !== savedBranch.phone)
    return settingsChanged || limitsChanged || branchChanged
  }, [settings, saved, limits, savedLimits, branch, savedBranch])

  const save = async () => {
    if (!db || !settings || !branch) return
    const vat = Number(settings.vat_rate_pct)
    const limM = managerRole ? Number(limits.manager) : 0
    const limC = cashierRole ? Number(limits.cashier) : 0
    if (!(vat >= 0 && vat <= 100) || (managerRole && !(limM >= 0 && limM <= 100)) || (cashierRole && !(limC >= 0 && limC <= 100))) {
      setError(t('emp_limits_bad'))
      return
    }
    if (!branch.name.trim()) {
      setError(t('set_branch_name_required'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api(db).updateAppSettings({
        allow_negative_stock: settings.allow_negative_stock,
        show_vat: settings.show_vat,
        vat_rate_pct: vat,
        default_language: settings.default_language,
        receipt_footer: settings.receipt_footer,
      })
      if (savedBranch && (branch.name !== savedBranch.name || branch.address !== savedBranch.address || branch.phone !== savedBranch.phone)) {
        await api(db).updateBranch({ name: branch.name.trim(), address: branch.address, phone: branch.phone })
      }
      if (canEditRoles) {
        if (managerRole && limits.manager !== savedLimits.manager) await api(db).updateRoleDiscountLimit(managerRole.id, limM)
        if (cashierRole && limits.cashier !== savedLimits.cashier) await api(db).updateRoleDiscountLimit(cashierRole.id, limC)
      }
      setSaved(settings)
      setSavedLimits(limits)
      setSavedBranch(branch)
      setToast(t('common_success'))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const profileName = (id: string | null) => (id ? profiles.find((p) => p.id === id)?.full_name ?? id.slice(0, 8) : '—')
  const tableLabel = (tbl: string) => tbl.replace(/_/g, ' ')
  const detailsOf = (a: AuditRow) => {
    if (a.action === 'INSERT') return `${tableLabel(a.table_name)}`
    if (a.action === 'DELETE') return `${tableLabel(a.table_name)}`
    const before = a.before ?? {}
    const after = a.after ?? {}
    const keys = Object.keys(after).filter((k) => !['id', 'branch_id', 'created_at', 'updated_at', 'created_by'].includes(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    if (keys.length === 0) return tableLabel(a.table_name)
    return `${tableLabel(a.table_name)} · ${keys.map((k) => `${k}: ${before[k] ?? '—'} → ${after[k] ?? '—'}`).join(', ')}`
  }
  const shownAudit = auditUser === 'all' ? audit : audit.filter((a) => a.user_id === auditUser)
  const auditUsers = useMemo(() => {
    const ids = Array.from(new Set(audit.map((a) => a.user_id).filter(Boolean))) as string[]
    return ids.map((id) => ({ id, name: profileName(id) }))
  }, [audit, profiles])

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>
  if (!branch || !settings) return null

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_settings')}</h1>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-sm font-semibold" style={{ color: '#7A4A00' }}>{t('set_unsaved')}</span>}
          <button className="basha-btn-primary" disabled={busy} onClick={save}>{t('common_save')}</button>
        </div>
      </div>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {toast && <p className="text-[#1F5C36] text-sm font-semibold">{toast}</p>}

      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(380px,1fr))', alignItems: 'start' }}>
        <section className="basha-card flex flex-col gap-3">
          <h2 className="m-0 font-brand font-bold text-xl">{t('set_branch_info')}</h2>
          <Field label={t('set_branch_name')}>
            <input className="basha-input" value={branch.name} onChange={(e) => setBranch({ ...branch, name: e.target.value })} />
          </Field>
          <Field label={t('common_phone')}>
            <input className="basha-input" value={branch.phone ?? ''} onChange={(e) => setBranch({ ...branch, phone: e.target.value || null })} dir="ltr" />
          </Field>
          <Field label={t('set_address')}>
            <input className="basha-input" value={branch.address ?? ''} onChange={(e) => setBranch({ ...branch, address: e.target.value || null })} />
          </Field>
          <Field label={t('set_receipt_footer')}>
            <input className="basha-input" value={settings.receipt_footer ?? ''} onChange={(e) => setSettings({ ...settings, receipt_footer: e.target.value })} />
          </Field>
        </section>

        <section className="basha-card flex flex-col gap-3">
          <h2 className="m-0 font-brand font-bold text-xl">{t('set_general')}</h2>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('set_currency')}>
              <input className="basha-input" value={branch.currency} disabled style={{ background: '#F8F1EB' }} title={t('set_branch_readonly_note')} />
            </Field>
            <Field label={t('set_vat_rate')}>
              <input className="basha-input" inputMode="decimal" value={settings.vat_rate_pct} onChange={(e) => setSettings({ ...settings, vat_rate_pct: e.target.value as any })} />
            </Field>
          </div>
          <Toggle label={t('set_allow_negative_stock')} on={settings.allow_negative_stock} onToggle={() => setSettings({ ...settings, allow_negative_stock: !settings.allow_negative_stock })} />
          <Toggle label={t('set_show_vat')} on={settings.show_vat} onToggle={() => setSettings({ ...settings, show_vat: !settings.show_vat })} />
          <Field label={t('set_default_language')}>
            <select className="basha-input" value={settings.default_language} onChange={(e) => setSettings({ ...settings, default_language: e.target.value as 'ar' | 'en' })}>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </Field>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
            <Field label={t('set_manager_discount_limit')}>
              <input
                className="basha-input"
                inputMode="numeric"
                disabled={!managerRole || !canEditRoles}
                value={limits.manager ?? ''}
                onChange={(e) => setLimits({ ...limits, manager: e.target.value })}
                style={!managerRole || !canEditRoles ? { background: '#F8F1EB' } : undefined}
              />
            </Field>
            <Field label={t('set_cashier_discount_limit')}>
              <input
                className="basha-input"
                inputMode="numeric"
                disabled={!cashierRole || !canEditRoles}
                value={limits.cashier ?? ''}
                onChange={(e) => setLimits({ ...limits, cashier: e.target.value })}
                style={!cashierRole || !canEditRoles ? { background: '#F8F1EB' } : undefined}
              />
            </Field>
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <h2 className="m-0 font-brand font-bold text-xl">{t('set_audit_log')}</h2>
          <span className="text-sm" style={{ color: '#6E5446' }}>{t('set_audit_readonly_note')}</span>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setAuditUser('all')}
            className="rounded-full font-semibold text-sm"
            style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${auditUser === 'all' ? '#2B1A12' : '#fff'}`, background: auditUser === 'all' ? '#2B1A12' : '#fff', color: auditUser === 'all' ? '#fff' : '#2B1A12' }}
          >
            {t('exp_all')}
          </button>
          {auditUsers.map((u) => (
            <button
              key={u.id}
              onClick={() => setAuditUser(u.id)}
              className="rounded-full font-semibold text-sm"
              style={{ height: 40, padding: '0 14px', cursor: 'pointer', border: `2px solid ${auditUser === u.id ? '#2B1A12' : '#fff'}`, background: auditUser === u.id ? '#2B1A12' : '#fff', color: auditUser === u.id ? '#fff' : '#2B1A12' }}
            >
              {u.name}
            </button>
          ))}
        </div>
        <div className="basha-card overflow-x-auto" style={{ padding: 0 }}>
          <table className="w-full text-sm" style={{ borderCollapse: 'collapse', minWidth: 760 }}>
            <thead>
              <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
                <th className="p-3 font-semibold">{t('set_col_time')}</th>
                <th className="p-3 font-semibold">{t('set_col_user')}</th>
                <th className="p-3 font-semibold">{t('set_col_action')}</th>
                <th className="p-3 font-semibold">{t('set_col_details')}</th>
              </tr>
            </thead>
            <tbody>
              {shownAudit.map((a) => (
                <tr key={a.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                  <td className="p-3" style={{ fontVariantNumeric: 'tabular-nums' }}>{new Date(a.created_at).toLocaleString(lang === 'ar' ? 'ar-PS' : 'en-IL', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <th scope="row" className="p-3 font-semibold" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>{profileName(a.user_id)}</th>
                  <td className="p-3">{t(`set_action_${a.action}` as any)}</td>
                  <td className="p-3" style={{ color: '#6E5446' }}>{detailsOf(a)}</td>
                </tr>
              ))}
              {shownAudit.length === 0 && <tr><td colSpan={4} className="p-3 text-sm" style={{ color: '#6E5446' }}>{t('set_no_audit')}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function Toggle({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5" style={{ borderBottom: '1px solid #F4E8DE' }}>
      <span className="text-sm font-semibold">{label}</span>
      <button
        onClick={onToggle}
        aria-pressed={on}
        aria-label={label}
        className="flex-none border-0 cursor-pointer"
        style={{ width: 52, height: 30, borderRadius: 999, background: on ? '#1F7A45' : '#BFB3AA', position: 'relative' }}
      >
        <span style={{ position: 'absolute', top: 4, insetInlineStart: on ? 26 : 4, width: 22, height: 22, borderRadius: 999, background: '#fff' }} />
      </button>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span style={{ color: '#6E5446', fontWeight: 600 }}>{label}</span>
      {children}
    </label>
  )
}

export default function SettingsPage() {
  return (
    <RequirePermission perms={['settings_manage']}>
      <SettingsContent />
    </RequirePermission>
  )
}
