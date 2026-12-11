import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  // Our own workspace packages are TypeScript source, so they are bundled into the output.
  // Everything listed in this package's "dependencies" (express, pg, Prisma...) stays external
  // and is installed normally at runtime.
  noExternal: [/^@payroll\//],
})
