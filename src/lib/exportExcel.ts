import * as XLSX from 'xlsx'
import { getExportData } from './api'

export async function exportToExcel(locatorId?: string, locatorCode?: string) {
  const data = await getExportData(locatorId)

  if (data.length === 0) {
    throw new Error('Tidak ada data item untuk diekspor.')
  }

  const worksheet = XLSX.utils.json_to_sheet(data)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Item')

  // Set column widths for readability (10 columns matching ExportRow)
  worksheet['!cols'] = [
    { wch: 28 }, // Part
    { wch: 8 },  // Qty
    { wch: 28 }, // Unique
    { wch: 16 }, // Locator
    { wch: 24 }, // Time
    { wch: 28 }, // Keterangan
    { wch: 10 }, // MD
    { wch: 12 }, // Status
    { wch: 14 }, // NIK
    { wch: 22 }, // Nama User
  ]

  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const dateStr = `${yyyy}${mm}${dd}`

  const fileName = locatorCode
    ? `locator-${locatorCode}_${dateStr}.xlsx`
    : `locator-list_${dateStr}.xlsx`

  XLSX.writeFile(workbook, fileName)
}
