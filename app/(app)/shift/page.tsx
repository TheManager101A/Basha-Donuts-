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

  return (
    <div className="basha-card max-w-md mx-auto flex flex-col gap-4">
      <h1 className="font-brand text-2xl font-bold m-0">{t('shift_title')}</h1>
      {error && <p className="text-[#8E1F1F] text-sm font-semibold">{error}</p>}

      {step === 1 && (
        <>
          <div className="flex flex-col gap-2 text-sm">
            <Row label={t('shift_opening_float')} value={formatShekel(summary.opening_float, lang)} />
            <Row label={t('shift_cash_sales')} value={formatShekel(summary.cash_sales, lang)} />
            <Row label={t('shift_payouts')} value={formatShekel(summary.payouts, lang)} />
            <Row label={t('shift_expected_cash')} value={formatShekel(summary.expected_cash, lang)} bold />
          </div>
          <button className="basha-btn-primary" onClick={() => setStep(2)}>
            {t('common_continue')}
          </button>
        </>
      )}

      {step === 2 && (
        <>
          <h2 className="font-brand text-lg font-bold m-0">{t('shift_count_title')}</h2>
          <input className="basha-input" type="number" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} placeholder={t('shift_counted_cash')} autoFocus />
          <div className="flex gap-2">
            <button className="basha-btn-secondary flex-1" onClick={() => setStep(1)}>
              {t('common_back')}
            </button>
            <button className="basha-btn-primary flex-1" disabled={counted === ''} onClick={() => setStep(3)}>
              {t('common_continue')}
            </button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <div className="flex flex-col gap-2 text-sm">
            <Row label={t('shift_expected_cash')} value={formatShekel(summary.expected_cash, lang)} />
            <Row label={t('shift_counted_cash')} value={formatShekel(countedAgorot, lang)} />
            <Row
              label={t('shift_difference')}
              value={formatShekel(difference, lang)}
              bold
              color={difference === 0 ? '#1F5C36' : '#C62F2F'}
            />
          </div>
          {difference !== 0 && (
            <textarea className="basha-input" style={{ height: 80 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('shift_note')} />
          )}
          <div className="flex gap-2">
            <button className="basha-btn-secondary flex-1" onClick={() => setStep(2)}>
              {t('common_back')}
            </button>
            <button className="basha-btn-primary flex-1" disabled={busy || (difference !== 0 && note.trim() === '')} onClick={confirmClose}>
              {t('shift_close')}
            </button>
          </div>
        </>
      )}

      {step === 4 && result && (
        <div className="flex flex-col items-center gap-3 text-center py-6">
          <p
            className="px-3 py-1 rounded-full text-sm font-bold"
            style={{ background: result.status === 'closed' ? '#DFF3E6' : '#FDEFCF', color: result.status === 'closed' ? '#1F5C36' : '#7A4A00' }}
          >
            {result.status === 'closed' ? t('shift_closed_ok') : t('shift_closed_pending')}
          </p>
          <Row label={t('shift_difference')} value={formatShekel(result.difference, lang)} />
        </div>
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
