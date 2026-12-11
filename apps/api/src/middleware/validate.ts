import type { RequestHandler } from 'express'
import type { ZodType } from 'zod'
import { AppError } from '../errors/app-error.js'

// Checks req.body against a Zod schema and replaces it with the cleaned result.
export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }))
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request', details))
      return
    }
    req.body = result.data
    next()
  }
}
