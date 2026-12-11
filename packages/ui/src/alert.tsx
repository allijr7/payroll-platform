import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from './cn'

const alertVariants = cva('rounded-md border px-4 py-3 text-sm', {
  variants: {
    variant: {
      info: 'border-accent-border bg-accent-soft text-foreground',
      success: 'border-green-300 bg-green-50 text-green-900',
      error: 'border-red-300 bg-red-50 text-red-900',
    },
  },
  defaultVariants: { variant: 'info' },
})

export function Alert({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div role={variant === 'error' ? 'alert' : 'status'} className={cn(alertVariants({ variant }), className)} {...props} />
}
