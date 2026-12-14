import { Check, QrCode, Smartphone } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useMemo, useState } from 'react'

import { inr } from '../lib/format'

function defaultUpiFromPhone(phone: string | null | undefined, fallbackId: string): string {
  const digits = (phone ?? '').replace(/\D+/g, '')
  if (digits.length >= 10) return `${digits.slice(-10)}@upi`
  return `${fallbackId.toLowerCase().replace(/[^a-z0-9]/g, '') || 'karigar'}@upi`
}

export function UpiQrPayCard({
  karigarId,
  karigarName,
  karigarPhone,
  period,
  amountInr,
  onMarkPaid,
  isPaid,
}: {
  karigarId: string
  karigarName: string
  karigarPhone?: string | null
  period: string
  amountInr: number
  onMarkPaid?: () => void
  isPaid?: boolean
}) {
  const [upiId, setUpiId] = useState(() => defaultUpiFromPhone(karigarPhone, karigarId))
  const [qrDataUrl, setQrDataUrl] = useState<string>('')

  const upiUri = useMemo(() => {
    const pa = upiId.trim() || defaultUpiFromPhone(karigarPhone, karigarId)
    const pn = karigarName.trim() || 'Karigar'
    const tn = `KarigarKhata ${period} Labour`
    return `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&am=${amountInr.toFixed(2)}&cu=INR&tn=${encodeURIComponent(tn)}`
  }, [upiId, karigarPhone, karigarId, karigarName, period, amountInr])

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 2,
      color: { dark: '#0F3D2E', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [upiUri])

  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-line bg-canvas p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-xl bg-primary-tint text-primary">
            <QrCode className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-heading text-[14px] font-bold text-ink">Scan &amp; Pay via UPI</p>
            <p className="text-[11.5px] text-muted">GPay · PhonePe · Paytm · BHIM</p>
          </div>
        </div>
        <span className="font-heading text-[16px] font-bold text-primary tabular-nums">{inr(amountInr)}</span>
      </div>

      <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-white p-3">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`UPI QR code to pay ${karigarName} ${inr(amountInr)}`}
            className="size-[196px] rounded-lg object-contain"
          />
        ) : (
          <div className="flex size-[196px] items-center justify-center text-[12px] text-muted">
            Generating QR…
          </div>
        )}
        <p className="text-center text-[11px] font-medium text-muted">
          Paying <span className="font-semibold text-ink">{karigarName}</span> · {period}
        </p>
      </div>

      <label className="flex flex-col gap-1 text-[11.5px] font-medium text-muted">
        Karigar UPI ID
        <div className="relative flex items-center">
          <Smartphone className="pointer-events-none absolute left-2.5 size-3.5 text-muted" aria-hidden="true" />
          <input
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="9876543210@upi"
            className="w-full rounded-lg border border-line bg-surface py-1.5 pr-3 pl-8 text-[12.5px] font-medium text-ink focus:border-primary focus:outline-none"
          />
        </div>
      </label>

      {!isPaid && onMarkPaid && (
        <button
          type="button"
          onClick={onMarkPaid}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-[13.5px] font-semibold text-on-dark transition-colors hover:bg-primary-dark"
        >
          <Check className="size-4" aria-hidden="true" />
          Confirm UPI Paid ({inr(amountInr)})
        </button>
      )}
    </div>
  )
}
