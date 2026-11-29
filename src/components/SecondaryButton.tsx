import { motion } from 'framer-motion'

import { cn } from '../lib/cn'
import { secondaryButtonClass } from './buttonStyles'
import { ButtonContent, type ButtonProps } from './PrimaryButton'

/** White button, 1.5px green border, green label. Pressed → primaryTint fill. */
export function SecondaryButton({
  label,
  icon,
  loading = false,
  loadingLabel,
  expand = true,
  size = 'md',
  disabled,
  className,
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <motion.button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      whileTap={disabled || loading ? undefined : { scale: 0.985 }}
      transition={{ duration: 0.12 }}
      className={cn(secondaryButtonClass(size), expand ? 'w-full' : 'w-auto', className)}
    >
      <ButtonContent label={loading ? (loadingLabel ?? label) : label} icon={icon} loading={loading} />
    </motion.button>
  )
}
