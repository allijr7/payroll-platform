'use client'

import { Button } from '@payroll/ui'

// Shown when something unexpected fails while rendering a page (for example the API is down)
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        We could not load this page. The server may be restarting. Your login has not been affected.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  )
}
