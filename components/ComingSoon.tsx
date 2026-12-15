'use client'
import { useLang, type DictKey } from '@/lib/i18n'

export default function ComingSoon({ titleKey }: { titleKey: DictKey }) {
  const { t } = useLang()
  return (
    <div className="basha-card flex flex-col items-center justify-center text-center gap-3 py-16">
      <h1 className="font-brand text-2xl font-bold">{t(titleKey)}</h1>
      <p
        className="px-3 py-1 rounded-full text-xs font-bold"
        style={{ background: '#FFD31A' }}
      >
        {t('comingSoon')}
      </p>
      <p className="text-[#6E5446] text-sm max-w-sm">{t('comingSoonBody')}</p>
    </div>
  )
}
