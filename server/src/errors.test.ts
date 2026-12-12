import { describe, expect, it } from 'vitest'
import { mapPgError } from './errors.js'

describe('mapPgError', () => {
  it('maps unique violations to 409', () => {
    expect(mapPgError({ code: '23505' })).toMatchObject({ status: 409 })
  })

  it('maps permission errors to 403', () => {
    expect(mapPgError({ code: '42501' })).toMatchObject({ status: 403 })
  })

  it('keeps raised exception messages for P0001', () => {
    expect(mapPgError({ code: 'P0001', message: 'Access denied' })).toMatchObject({
      status: 400,
      message: 'Access denied',
    })
  })

  it('falls back to 500', () => {
    expect(mapPgError({ code: 'XX000' })).toMatchObject({ status: 500 })
  })
})
