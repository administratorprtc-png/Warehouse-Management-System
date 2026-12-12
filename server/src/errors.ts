export class ApiError extends Error {
  status: number
  code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

interface PgErrorLike {
  code?: string
  message?: string
  detail?: string
}

export function mapPgError(error: unknown): { status: number; message: string; code?: string } {
  const err = (error ?? {}) as PgErrorLike
  const code = err.code

  switch (code) {
    case '23505':
      return { status: 409, message: 'Data sudah ada (duplikat).', code }
    case '23503':
      return { status: 409, message: 'Data masih dipakai oleh data lain.', code }
    case '23514':
      return { status: 400, message: 'Data tidak valid.', code }
    case '22P02':
      return { status: 400, message: 'Format input tidak valid.', code }
    case '22001':
      return { status: 400, message: 'Input terlalu panjang.', code }
    case '42501':
      return { status: 403, message: 'Akses ditolak.', code }
    case 'P0001':
      return { status: 400, message: err.message ?? 'Operasi ditolak.', code }
    default:
      return { status: 500, message: 'Terjadi kesalahan server.', code }
  }
}
