import type { ErrorRequestHandler, RequestHandler } from 'express'
import type { ApiErrorBody } from '@payroll/contracts'
import { AppError } from '../errors/app-error.js'

export const notFoundHandler: RequestHandler = (_req, res) => {
  const body: ApiErrorBody = { error: { code: 'NOT_FOUND', message: 'Route not found' } }
  res.status(404).json(body)
}

// Express recognises an error handler by its four parameters, so `_next` must stay.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined && { details: err.details }),
      },
    }
    res.status(err.status).json(body)
    return
  }

  // Errors raised by Express itself (for example a request body that is not valid JSON)
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    const invalidJson = err.type === 'entity.parse.failed'
    const body: ApiErrorBody = {
      error: {
        code: invalidJson ? 'INVALID_JSON' : 'BAD_REQUEST',
        message: invalidJson ? 'Request body is not valid JSON' : 'Bad request',
      },
    }
    res.status(err.status).json(body)
    return
  }

  console.error('Unhandled error:', err)
  const body: ApiErrorBody = { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } }
  res.status(500).json(body)
}
