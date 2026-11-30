param(
  [Parameter(Mandatory = $true)][string]$ImagePath,
  [string]$PrinterName = ''
)

Add-Type -AssemblyName System.Drawing

$image = [System.Drawing.Image]::FromFile($ImagePath)
$document = New-Object System.Drawing.Printing.PrintDocument
$document.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
$document.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('WmsLabel', 228, 158)

if ([string]::IsNullOrWhiteSpace($PrinterName)) {
  $PrinterName = $document.PrinterSettings.PrinterName
}

$installed = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
if ($installed -notcontains $PrinterName) {
  $image.Dispose()
  $document.Dispose()
  throw "Printer tidak ditemukan: $PrinterName"
}

$document.PrinterSettings.PrinterName = $PrinterName
$document.add_PrintPage({
  param($sender, $event)
  $bounds = $event.PageBounds
  $event.Graphics.DrawImage($image, (New-Object System.Drawing.RectangleF(0, 0, $bounds.Width, $bounds.Height)))
})

try {
  $document.Print()
} finally {
  $document.Dispose()
  $image.Dispose()
}
