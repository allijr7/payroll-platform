import path from 'node:path'
import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  // Our workspace packages are TypeScript source, so Next must compile them too
  transpilePackages: ['@payroll/contracts', '@payroll/validation', '@payroll/ui'],
  // Build from the monorepo root so files from packages/* are found
  turbopack: { root: path.resolve(process.cwd(), '../..') },
}

export default config
