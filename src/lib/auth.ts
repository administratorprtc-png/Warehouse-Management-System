export function normalizeNik(value: string): string {
  return value.trim().replace(/\s+/g, '')
}

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function getEmailDomain(): string {
  return ((import.meta.env.VITE_AUTH_EMAIL_DOMAIN as string | undefined) ?? '')
    .trim()
    .toLowerCase()
}

export function authEmailForNik(nik: string): string {
  return `${normalizeNik(nik).toLowerCase()}@${getEmailDomain()}`
}

export function describeAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '')
  const lower = message.toLowerCase()
  const status = typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : ''

  if (
    status === 429 ||
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    lower.includes('rate limit')
  ) {
    return 'Too many sign-in or email attempts. Wait a few minutes, then try again. If this keeps happening, disable Confirm email in Supabase or set up SMTP.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Account not confirmed. Contact an administrator or make sure Confirm email is disabled in Supabase.'
  }
  if (lower.includes('invalid login credentials')) {
    return 'Invalid name, NIK, or password.'
  }
  return message || 'Authentication failed.'
}
