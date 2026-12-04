import { useId, useState, type ReactNode } from 'react'

import { AuthTextField, authInput, FieldShell, MobileField } from '../auth/fields'
import { channelLabels, karigarLanguages } from '../data/mock/demoData'
import type { Channel, Karigar } from '../data/models'
import { useAppStore } from '../data/store'
import { cn } from '../lib/cn'

const channels: Channel[] = ['whatsapp', 'sms', 'voice', 'none']

/**
 * Opens a karigar's gold account at 0.000 g: name, his language, phone and how to reach him.
 * The action buttons are passed as children (one of them must be type="submit").
 */
export function KarigarForm({
  onSaved,
  children,
  autoFocus = false,
  compact = false,
}: {
  onSaved: (k: Karigar) => void
  children: ReactNode
  autoFocus?: boolean
  /** Single column (side panel). */
  compact?: boolean
}) {
  const addKarigar = useAppStore((s) => s.addKarigar)
  const langId = useId()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [language, setLanguage] = useState<string>(karigarLanguages[0])
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [touched, setTouched] = useState(false)
  const nameError = name.trim().length < 2 ? "Enter the karigar's name" : null
  const phoneError =
    channel !== 'none' && !/^[6-9]\d{9}$/.test(phone) ? 'Enter a 10-digit number (his own, or family / helper)' : null

  return (
    <form
      noValidate
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (nameError || phoneError) return
        onSaved(addKarigar({ name: name.trim(), phone: channel === 'none' ? null : phone, language, channel, thumbEnrolled: false }))
      }}
    >
      <div className="flex flex-col gap-6">
        <AuthTextField
          label="Karigar's name"
          autoFocus={autoFocus}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={touched ? nameError : null}
        />
        <FieldShell label="Reach him by">
          <div role="radiogroup" aria-label="Reach him by" className={cn('grid grid-cols-2 gap-2', !compact && 'sm:grid-cols-4')}>
            {channels.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === channel}
                onClick={() => setChannel(c)}
                className={cn(
                  'rounded-button border px-3 py-3 text-[14px] font-semibold transition-colors',
                  c === channel ? 'border-primary bg-primary-tint text-primary ring-1 ring-primary ring-inset' : 'border-input-border hover:bg-canvas',
                )}
              >
                {channelLabels[c]}
              </button>
            ))}
          </div>
        </FieldShell>
        <div className={cn('grid gap-6', !compact && 'sm:grid-cols-2')}>
          <FieldShell label="His language" htmlFor={langId}>
            <select
              id={langId}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className={cn(authInput, 'cursor-pointer appearance-none border-input-border')}
            >
              {karigarLanguages.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </FieldShell>
          {channel !== 'none' && <MobileField value={phone} onChange={setPhone} error={touched ? phoneError : null} />}
        </div>
        <p className="text-[14px] text-muted">
          His gold account opens at 0.000 g. He enrols his thumb at the counter box on his first visit.
        </p>
      </div>
      {children}
    </form>
  )
}
