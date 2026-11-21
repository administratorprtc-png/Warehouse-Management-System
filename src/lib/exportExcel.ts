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

  // Set column widths for readability
  worksheet['!cols'] = [
    { wch: 16 }, // Lokator
    { wch: 25 }, // Nama Item
    { wch: 10 }, // Qty
    { wch: 30 }, // Unique ID
    { wch: 14 }, // MD
    { wch: 20 }, // Status
    { wch: 20 }, // NIK
    { wch: 20 }, // Nama User
    { wch: 22 }, // Waktu Scan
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
