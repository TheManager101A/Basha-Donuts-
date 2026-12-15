'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api } from '@/lib/api'

type Branch = { id: string; name: string; address: string | null; phone: string | null; currency: string }
type AppSettings = { branch_id: string; allow_negative_stock: boolean; show_vat: boolean; vat_rate_pct: number; default_language: 'ar' | 'en'; receipt_footer: string | null }
type Role = { id: string; key: string; name_en: string; name_ar: string; permissions: string[]; discount_limit_pct: number; is_owner: boolean }

function SettingsContent() {
  const { db } = useAuth()
  const { t, lang } = useLang()
  const name = (en: string, ar: string) => (lang === 'ar' ? ar : en)

  const [branch, setBranch] = useState<Branch | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!db) return
    setLoading(true)
    Promise.all([api(db).branch(), api(db).appSettings(), api(db).roles()])
      .then(([b, s, r]) => {
        setBranch(b)
        setSettings(s)
        setRoles(r)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [db])

  const save = async () => {
    if (!db || !settings) return
    setBusy(true)
    setError(null)
    try {
      await api(db).updateAppSettings({
        allow_negative_stock: settings.allow_negative_stock,
        show_vat: settings.show_vat,
        vat_rate_pct: settings.vat_rate_pct,
        default_language: settings.default_language,
        receipt_footer: settings.receipt_footer,
      })
      setNotice(t('common_success'))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="text-[#6E5446]">{t('loading')}</p>
  if (!branch || !settings) return null

  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <h1 className="m-0 font-brand font-extrabold" style={{ fontSize: 32 }}>{t('nav_settings')}</h1>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}
      {notice && <p className="text-[#1F5C36] text-sm font-semibold">{notice}</p>}

      <section className="basha-card flex flex-col gap-2">
        <h2 className="m-0 font-brand font-bold text-xl">{t('set_branch_info')}</h2>
        <Row label={t('set_branch_name')} value={branch.name} />
        <Row label={t('set_address')} value={branch.address ?? '—'} />
        <Row label={t('common_phone')} value={branch.phone ?? '—'} />
        <Row label={t('set_currency')} value={branch.currency} />
      </section>

      <section className="basha-card flex flex-col gap-3">
        <h2 className="m-0 font-brand font-bold text-xl">{t('set_general')}</h2>
        <label className="flex items-center justify-between text-sm py-1">
          <span>{t('set_allow_negative_stock')}</span>
          <input type="checkbox" checked={settings.allow_negative_stock} onChange={(e) => setSettings({ ...settings, allow_negative_stock: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between text-sm py-1">
          <span>{t('set_show_vat')}</span>
          <input type="checkbox" checked={settings.show_vat} onChange={(e) => setSettings({ ...settings, show_vat: e.target.checked })} />
        </label>
        {settings.show_vat && (
          <Field label={t('set_vat_rate')}>
            <input className="basha-input" type="number" value={settings.vat_rate_pct} onChange={(e) => setSettings({ ...settings, vat_rate_pct: Number(e.target.value) })} />
          </Field>
        )}
        <Field label={t('set_default_language')}>
          <select className="basha-input" value={settings.default_language} onChange={(e) => setSettings({ ...settings, default_language: e.target.value as 'ar' | 'en' })}>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </Field>
        <Field label={t('set_receipt_footer')}>
          <textarea className="basha-input" style={{ height: 80 }} value={settings.receipt_footer ?? ''} onChange={(e) => setSettings({ ...settings, receipt_footer: e.target.value })} />
        </Field>
        <div><button className="basha-btn-primary" disabled={busy} onClick={save}>{t('common_save')}</button></div>
      </section>

      <section className="basha-card overflow-x-auto">
        <h2 className="m-0 mb-2 font-brand font-bold text-xl">{t('set_roles')}</h2>
        <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ color: '#6E5446', textAlign: lang === 'ar' ? 'right' : 'left' }}>
              <th className="pb-2 font-semibold">{t('common_name_en')}</th>
              <th className="pb-2 font-semibold">{t('set_discount_limit')}</th>
              <th className="pb-2 font-semibold">{t('set_permissions')}</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id} style={{ borderTop: '1px solid #F1E2D6' }}>
                <td className="py-2.5 font-semibold align-top">{name(r.name_en, r.name_ar)}</td>
                <td className="py-2.5 align-top" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.discount_limit_pct}%</td>
                <td className="py-2.5" style={{ color: '#6E5446' }}>
                  {r.is_owner ? '*' : (r.permissions ?? []).join(', ') || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm py-1" style={{ borderBottom: '1px solid #F1E2D6' }}>
      <span style={{ color: '#6E5446' }}>{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  )
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span style={{ color: '#6E5446' }}>{label}</span>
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
