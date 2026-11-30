import QRCode from 'qrcode'

export interface LabelForPrint {
  uniqueCode: string
  payload: string
  part: string
  qty: number
  description: string | null
  monthLabel: string | null
  fromLoc: string | null
  toLoc: string | null
}

export interface PrintAgentResult {
  ok: boolean
  failedUniqueCodes: string[]
  error?: string
}

export interface PrintAgentInfo {
  ok: boolean
  printer: string
  runtime?: string
}

const DEFAULT_AGENT_URL = 'http://127.0.0.1:7482'
const PRINTER_STORAGE_KEY = 'wms.printerName'

export function getPrintAgentUrl(): string {
  return ((import.meta.env.VITE_PRINT_AGENT_URL as string | undefined) ?? DEFAULT_AGENT_URL).replace(/\/$/, '')
}

function getPrintAgentHeaders(): Record<string, string> {
  const headers: Record<string, string> = {}
  const configuredToken = (import.meta.env.VITE_PRINT_AGENT_TOKEN as string | undefined) ?? ''
  if (configuredToken) headers['x-agent-token'] = configuredToken
  return headers
}

export async function checkPrintAgent(): Promise<boolean> {
  try {
    const response = await fetch(`${getPrintAgentUrl()}/health`, {
      method: 'GET',
      headers: getPrintAgentHeaders(),
    })
    return response.ok
  } catch {
    return false
  }
}

export function getSavedPrinterName(): string {
  try {
    return localStorage.getItem(PRINTER_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setSavedPrinterName(printerName: string): void {
  try {
    if (printerName) localStorage.setItem(PRINTER_STORAGE_KEY, printerName)
    else localStorage.removeItem(PRINTER_STORAGE_KEY)
  } catch {
    return
  }
}

export async function getPrintAgentInfo(): Promise<PrintAgentInfo | null> {
  try {
    const response = await fetch(`${getPrintAgentUrl()}/health`, {
      method: 'GET',
      headers: getPrintAgentHeaders(),
    })
    if (!response.ok) return null
    const body = (await response.json()) as Partial<PrintAgentInfo>
    return {
      ok: Boolean(body.ok),
      printer: typeof body.printer === 'string' ? body.printer : '',
      runtime: typeof body.runtime === 'string' ? body.runtime : undefined,
    }
  } catch {
    return null
  }
}

export async function getPrinterNames(): Promise<string[]> {
  try {
    const response = await fetch(`${getPrintAgentUrl()}/printers`, {
      method: 'GET',
      headers: getPrintAgentHeaders(),
    })
    if (!response.ok) return []
    const body = (await response.json()) as { printers?: unknown } | unknown[]
    const printers = Array.isArray(body) ? body : body.printers
    if (!Array.isArray(printers)) return []
    return printers
      .map((printer) => (typeof printer === 'string' ? printer.trim() : ''))
      .filter((printer) => printer.length > 0)
  } catch {
    return []
  }
}

export async function renderThermalLabelPng(label: LabelForPrint): Promise<string> {
  const pixelsPerMm = 8
  const canvas = document.createElement('canvas')
  canvas.width = 58 * pixelsPerMm
  canvas.height = 40 * pixelsPerMm
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Browser tidak mendukung canvas untuk label thermal')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#000000'
  context.textBaseline = 'top'

  context.font = 'bold 15px Arial'
  context.fillText('NO DSA', 16, 10)
  context.font = 'bold 28px Arial'
  context.fillText(label.part, 16, 30)
  context.font = '18px Arial'
  context.fillText((label.description ?? '').slice(0, 34), 16, 66)
  context.font = 'bold 20px Arial'
  context.fillText(`${label.qty} pcs`, 16, 90)
  context.font = '16px Arial'
  context.fillText(label.monthLabel ?? '', 16, 116)
  context.fillText('1 | 2 | 3', 16, 138)
  context.font = '13px Arial'
  context.fillText(`${label.fromLoc ?? 'PRINTEC'} to ${label.toLoc ?? 'MATTEL'}`, 16, 160)
  context.font = 'bold 13px monospace'
  context.fillText(label.uniqueCode, 16, 182)
  context.font = 'bold 14px Arial'
  context.fillText('PRINTEC to MATTEL', 16, 274)

  const qrCanvas = document.createElement('canvas')
  await QRCode.toCanvas(qrCanvas, label.payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 160,
    color: { dark: '#000000', light: '#FFFFFF' },
  })
  context.drawImage(qrCanvas, 296, 52, 152, 152)

  return canvas.toDataURL('image/png')
}

export async function sendPrintJob(params: {
  jobId: string
  printerName: string
  labels: Array<LabelForPrint & { imageDataUrl: string }>
}): Promise<PrintAgentResult> {
  const allUniqueCodes = params.labels.map((label) => label.uniqueCode)

  try {
    const response = await fetch(`${getPrintAgentUrl()}/print`, {
      method: 'POST',
      headers: { ...getPrintAgentHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: params.jobId,
        printerName: params.printerName,
        labels: params.labels.map((label) => ({
          uniqueCode: label.uniqueCode,
          imageDataUrl: label.imageDataUrl,
        })),
      }),
    })
    const body = (await response.json()) as {
      error?: string
      results?: Array<{ uniqueCode: string; ok: boolean; error?: string }>
    }

    if (!response.ok) {
      return {
        ok: false,
        failedUniqueCodes: allUniqueCodes,
        error: body.error ?? 'Print agent menolak job cetak',
      }
    }

    const failedUniqueCodes = (body.results ?? [])
      .filter((result) => !result.ok)
      .map((result) => result.uniqueCode)
    return {
      ok: failedUniqueCodes.length === 0,
      failedUniqueCodes,
      error: failedUniqueCodes.length > 0 ? 'Sebagian label gagal dikirim ke printer' : undefined,
    }
  } catch (error) {
    return {
      ok: false,
      failedUniqueCodes: allUniqueCodes,
      error: error instanceof Error ? error.message : 'Print agent tidak tersedia',
    }
  }
}
