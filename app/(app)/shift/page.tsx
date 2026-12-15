'use client'
import { useEffect, useState } from 'react'
import RequirePermission from '@/components/RequirePermission'
import { useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { api, formatShekel, toAgorot } from '@/lib/api'

type Summary = {
  shift_id: string
  employee_id: string
  opened_at: string
  status: string
  opening_float: number
  cash_sales: number
  cash_sales_count: number
  refunds: number
  payouts: number
  handovers: number
  expected_cash: number
}

function ShiftContent() {
  const { db, whoami, refreshWhoami } = useAuth()
  const { t, lang } = useLang()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ expected_cash: number; counted_cash: number; difference: number; status: string } | null>(null)

  useEffect(() => {
    if (!db || !whoami?.open_shift_id) return
    api(db)
      .shiftSummary(whoami.open_shift_id)
      .then((s) => setSummary(s as unknown as Summary))
      .catch((e) => setError(e.message))
  }, [db, whoami?.open_shift_id])

  if (!whoami?.open_shift_id) {
    return (
      <div className="basha-card max-w-sm mx-auto text-center">
        <h1 className="font-brand text-2xl font-bold mb-2">{t('shift_title')}</h1>
        <p className="text-[#6E5446]">{t('shift_no_open')}</p>
      </div>
    )
  }

  if (!summary) return <p className="text-[#6E5446]">{t('loading')}</p>

  const countedAgorot = toAgorot(Number(counted) || 0)
  const difference = countedAgorot - summary.expected_cash

  const confirmClose = async () => {
    if (!db) return
    setBusy(true)
    setError(null)
    try {
      const r = await api(db).closeShift(countedAgorot, note || undefined)
      setResult(r)
      setStep(4)
      await refreshWhoami()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const stepLabels = [t('shift_step_review'), t('shift_step_count'), t('shift_step_confirm'), t('shift_step_done')]
  const diffTone =
    step < 3
      ? ['#F1E2D6', '#4A362B']
      : difference === 0
        ? ['#DFF3E6', '#1F5C36']
        : difference < 0
          ? ['#F9DADA', '#8E1F1F']
          : ['#FDEFCF', '#7A4A00']

  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <div>
        <p className="m-0 text-sm" style={{ color: '#6E5446' }}>
          {new Date(summary.opened_at).toLocaleTimeString(lang === 'ar' ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit' })} · {t('shift_open_since')}
        </p>
        <h1 className="m-0 mt-0.5 font-brand font-extrabold" style={{ fontSize: 36 }}>{t('shift_title')}</h1>
      </div>

      <ol aria-label={t('shift_title')} className="list-none m-0 p-0 flex flex-wrap gap-2">
        {stepLabels.map((label, i) => (
          <li
            key={label}
            className="rounded-full text-[13px] font-semibold"
            style={{
              padding: '8px 14px',
              background: i + 1 === step ? '#2B1A12' : i + 1 < step ? '#DFF3E6' : '#fff',
              color: i + 1 === step ? '#fff' : i + 1 < step ? '#1F5C36' : '#6E5446',
              border: i + 1 >= step ? '1px solid #F1E2D6' : 'none',
            }}
          >
            {i + 1} · {label}
          </li>
        ))}
      </ol>

      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}

      {step === 1 && (
        <section className="basha-card flex flex-col gap-3 max-w-md">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 22 }}>{t('shift_expected_cash')}</h2>
          <div className="flex flex-col gap-2 text-sm">
            <Row label={t('shift_opening_float')} value={formatShekel(summary.opening_float, lang)} />
            <Row label={t('shift_cash_sales')} value={formatShekel(summary.cash_sales, lang)} />
            <Row label={t('shift_payouts')} value={formatShekel(summary.payouts, lang)} />
            <Row label={t('shift_expected_cash')} value={formatShekel(summary.expected_cash, lang)} bold />
          </div>
          <button className="basha-btn-primary" style={{ height: 56, fontSize: 17 }} onClick={() => setStep(2)}>
            {t('common_continue')}
          </button>
        </section>
      )}

      {step === 2 && (
        <section className="basha-card flex flex-col gap-3 max-w-md">
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 22 }}>{t('shift_count_title')}</h2>
          <input className="basha-input" type="number" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} placeholder={t('shift_counted_cash')} autoFocus />
          <div className="flex justify-between items-baseline pt-2" style={{ borderTop: '1px dashed #E6CFC0' }}>
            <span className="font-semibold">{t('shift_counted_cash')}</span>
            <b style={{ fontSize: 30 }}>{formatShekel(countedAgorot, lang)}</b>
          </div>
          <div className="flex gap-2">
            <button className="basha-btn-secondary flex-1" onClick={() => setStep(1)}>
              {t('common_back')}
            </button>
            <button className="basha-btn-primary flex-1" style={{ height: 56, fontSize: 17 }} disabled={counted === ''} onClick={() => setStep(3)}>
              {t('common_continue')}
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="basha-card flex flex-col gap-3.5 max-w-md" style={{ padding: 28 }}>
          <h2 className="m-0 font-brand font-bold" style={{ fontSize: 26 }}>{t('shift_confirm_title')}</h2>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl" style={{ padding: 14, background: '#FFF8F2' }}>
              <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{t('shift_counted_cash')}</p>
              <b style={{ fontSize: 22 }}>{formatShekel(countedAgorot, lang)}</b>
            </div>
            <div className="rounded-2xl" style={{ padding: 14, background: '#FFF8F2' }}>
              <p className="m-0 text-[13px]" style={{ color: '#6E5446' }}>{t('shift_expected_cash')}</p>
              <b style={{ fontSize: 22 }}>{formatShekel(summary.expected_cash, lang)}</b>
            </div>
            <div className="rounded-2xl" style={{ padding: 14, background: diffTone[0] }}>
              <p className="m-0 text-[13px]" style={{ color: diffTone[1] }}>{t('shift_difference')}</p>
              <b style={{ fontSize: 22, color: diffTone[1] }}>{formatShekel(difference, lang)}</b>
            </div>
          </div>
          {difference !== 0 && (
            <textarea className="basha-input" style={{ height: 80 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('shift_note')} />
          )}
          <div className="flex gap-2.5 flex-wrap">
            <button className="basha-btn-primary flex-1" style={{ height: 56 }} disabled={busy || (difference !== 0 && note.trim() === '')} onClick={confirmClose}>
              {t('shift_close')}
            </button>
            <button className="basha-btn-secondary flex-1" style={{ height: 56 }} onClick={() => setStep(2)}>
              {t('common_back')}
            </button>
          </div>
        </section>
      )}

      {step === 4 && result && (
        <section className="basha-card flex flex-col gap-3.5 max-w-md" style={{ padding: 28 }}>
          <div className="flex items-center gap-3.5">
            <span
              aria-hidden
              className="rounded-full flex items-center justify-center font-extrabold flex-none"
              style={{ width: 52, height: 52, background: diffTone[0], color: diffTone[1], fontSize: 26 }}
            >
              ✓
            </span>
            <div>
              <h2 className="m-0 font-brand font-bold" style={{ fontSize: 26 }}>{t('shift_closed_title')}</h2>
              <p className="m-0.5 mt-0.5 font-semibold" style={{ color: diffTone[1] }}>
                {result.status === 'closed' ? t('shift_closed_ok') : t('shift_closed_pending')}
              </p>
            </div>
          </div>
          <div className="flex flex-col pt-3" style={{ borderTop: '1px dashed #E6CFC0' }}>
            <Row label={t('shift_expected_cash')} value={formatShekel(result.expected_cash, lang)} />
            <Row label={t('shift_counted_cash')} value={formatShekel(result.counted_cash, lang)} />
            <Row label={t('shift_difference')} value={formatShekel(result.difference, lang)} bold color={diffTone[1]} />
          </div>
        </section>
      )}
    </div>
  )
}

function Row({ label, value, bold, color }: { label: string; value: string; bold?: boolean; color?: string }) {
  return (
    <div className="flex justify-between" style={{ fontWeight: bold ? 700 : 400, color }}>
      <span>{label}</span>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</span>
    </div>
  )
}

export default function ShiftPage() {
  return (
    <RequirePermission perms={['pos_sell', 'cash_all']}>
      <ShiftContent />
    </RequirePermission>
  )
}
