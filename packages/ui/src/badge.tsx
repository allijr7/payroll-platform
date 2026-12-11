import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from './cn'

const badgeVariants = cva('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', {
  variants: {
    variant: {
      default: 'border-accent-border bg-accent-soft text-primary',
      success: 'border-green-300 bg-green-50 text-green-800',
      warning: 'border-amber-300 bg-amber-50 text-amber-800',
      danger: 'border-red-300 bg-red-50 text-red-800',
      muted: 'border-border bg-muted text-muted-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
})

export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
