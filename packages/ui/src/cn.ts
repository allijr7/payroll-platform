import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

// Joins class names and lets later Tailwind classes win over earlier ones (p-2 then p-4 gives p-4)
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
