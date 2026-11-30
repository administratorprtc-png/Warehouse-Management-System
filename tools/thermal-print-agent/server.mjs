import http from 'node:http'
import crypto from 'node:crypto'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { unlink, writeFile } from 'node:fs/promises'

const port = Number(process.env.PORT ?? 7482)
const token = process.env.AGENT_TOKEN ?? ''
const defaultPrinter = process.env.PRINTER_NAME ?? 'EPSON TM-T88V Receipt'
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const scriptPath = path.join(process.cwd(), 'print-label.ps1')
const completedJobs = new Map()

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(body))
}

function applyCors(request, response) {
  const origin = request.headers.origin
  if (origin && allowedOrigins.includes(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin)
  }
  response.setHeader('Access-Control-Allow-Headers', 'content-type, x-agent-token')
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
}

function isAuthorized(request) {
  if (!token) return true
  return request.headers['x-agent-token'] === token
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let raw = ''
    request.on('data', (chunk) => {
      raw += chunk
    })
    request.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch (error) {
        reject(error)
      }
    })
    request.on('error', reject)
  })
}

function runPowerShell(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', args, { windowsHide: true })
    let stderr = ''
    let stdout = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve(stdout.trim())
      else reject(new Error(stderr.trim() || `PowerShell keluar dengan kode ${code}`))
    })
  })
}

async function printImage(imageDataUrl, printerName) {
  const match = /^data:image\/png;base64,(.+)$/.exec(imageDataUrl ?? '')
  if (!match) throw new Error('Gambar label bukan PNG base64')

  const imagePath = path.join(os.tmpdir(), `wms-label-${crypto.randomUUID()}.png`)
  await writeFile(imagePath, Buffer.from(match[1], 'base64'))
  try {
    await runPowerShell([
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
      '-ImagePath',
      imagePath,
      '-PrinterName',
      printerName,
    ])
  } finally {
    await unlink(imagePath).catch(() => {})
  }
}

async function handlePrint(request, response) {
  const body = await readJson(request)
  const jobId = typeof body.jobId === 'string' && body.jobId ? body.jobId : ''
  if (!jobId) {
    sendJson(response, 400, { error: 'jobId wajib diisi' })
    return
  }
  if (completedJobs.has(jobId)) {
    sendJson(response, 200, { jobId, results: completedJobs.get(jobId) })
    return
  }
  if (!Array.isArray(body.labels)) {
    sendJson(response, 400, { error: 'labels harus berupa array' })
    return
  }

  const printerName = typeof body.printerName === 'string' && body.printerName
    ? body.printerName
    : defaultPrinter
  const results = []

  for (const label of body.labels) {
    try {
      await printImage(label.imageDataUrl, printerName)
      results.push({ uniqueCode: label.uniqueCode, ok: true })
    } catch (error) {
      results.push({
        uniqueCode: label.uniqueCode,
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mencetak label',
      })
    }
  }

  completedJobs.set(jobId, results)
  sendJson(response, 200, { jobId, results })
}

const server = http.createServer(async (request, response) => {
  applyCors(request, response)

  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }

  if (!isAuthorized(request)) {
    sendJson(response, 401, { error: 'Token agent tidak valid' })
    return
  }

  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`)

  if (request.method === 'GET' && url.pathname === '/health') {
    sendJson(response, 200, { ok: true, printer: defaultPrinter })
    return
  }

  if (request.method === 'GET' && url.pathname === '/printers') {
    try {
      const output = await runPowerShell([
        '-NoProfile',
        '-Command',
        'Add-Type -AssemblyName System.Drawing; [System.Drawing.Printing.PrinterSettings]::InstalledPrinters',
      ])
      sendJson(response, 200, {
        printers: output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      })
    } catch (error) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : 'Gagal membaca daftar printer',
      })
    }
    return
  }

  if (request.method === 'POST' && url.pathname === '/print') {
    try {
      await handlePrint(request, response)
    } catch (error) {
      sendJson(response, 400, {
        error: error instanceof Error ? error.message : 'Request cetak tidak valid',
      })
    }
    return
  }

  sendJson(response, 404, { error: 'Endpoint tidak ditemukan' })
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Thermal print agent siap di http://127.0.0.1:${port}`)
  console.log(`Printer default: ${defaultPrinter}`)
})
