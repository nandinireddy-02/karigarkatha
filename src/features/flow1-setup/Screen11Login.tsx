import { useNavigate } from 'react-router-dom'

import { paths } from '../../app/paths'
import { TextField } from '../../components/Field'
import { Logo } from '../../components/Logo'
import { PrimaryButton } from '../../components/PrimaryButton'
import { Screen, Spacer } from '../../components/Screen'

/** Login — owner signs in with mobile number + OTP. */
export function Screen11Login() {
  const navigate = useNavigate()
  return (
    <Screen>
      <form
        className="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-4 px-[22px] pt-12 pb-[22px]"
        onSubmit={(e) => {
          e.preventDefault()
          navigate(paths.language)
        }}
      >
        <Logo size={56} />
        <h2 className="font-heading text-[28px] font-bold">KarigarKhata</h2>
        <p className="text-[15px] text-muted">Fair gold tracking for your shop and your karigars.</p>
        <TextField
          label="Mobile number"
          gap={6}
          wrapperClassName="mt-3"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+91 98XXX XXXXX"
        />
        <TextField
          label="OTP"
          gap={6}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="• • • • • •"
        />
        <Spacer />
        <PrimaryButton type="submit" label="Verify & continue" />
      </form>
    </Screen>
  )
}
