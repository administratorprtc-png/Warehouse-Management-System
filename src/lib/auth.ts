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
