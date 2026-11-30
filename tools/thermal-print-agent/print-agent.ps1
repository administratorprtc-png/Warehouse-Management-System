param(
  [int]$Port = 7482,
  [string]$PrinterName = 'EPSON TM-T88V Receipt',
  [string]$Token = '',
  [string]$AllowedOrigins = 'http://localhost:5173,http://127.0.0.1:5173'
)

Add-Type -AssemblyName System.Drawing

if ($env:PRINT_AGENT_PORT) { $Port = [int]$env:PRINT_AGENT_PORT }
if ($env:PRINT_AGENT_PRINTER) { $PrinterName = $env:PRINT_AGENT_PRINTER }
if ($env:PRINT_AGENT_TOKEN) { $Token = $env:PRINT_AGENT_TOKEN }
if ($env:PRINT_AGENT_ALLOWED_ORIGINS) { $AllowedOrigins = $env:PRINT_AGENT_ALLOWED_ORIGINS }

$allowedOriginList = @($AllowedOrigins -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$completedJobs = @{}

function Send-Response {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$Status,
    [object]$Body,
    [string]$Origin
  )

  $json = ($Body | ConvertTo-Json -Depth 8 -Compress)
  $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $statusText = switch ($Status) {
    200 { 'OK' }
    400 { 'Bad Request' }
    401 { 'Unauthorized' }
    404 { 'Not Found' }
    500 { 'Internal Server Error' }
    default { 'OK' }
  }

  $headers = @()
  $headers += "HTTP/1.1 $Status $statusText"
  $headers += "Content-Type: application/json; charset=utf-8"
  $headers += "Content-Length: $($bodyBytes.Length)"
  $headers += "Connection: close"
  $headers += "Access-Control-Allow-Headers: content-type, x-agent-token"
  $headers += "Access-Control-Allow-Methods: GET, POST, OPTIONS"
  if ($Origin -and ($allowedOriginList -contains $Origin)) {
    $headers += "Access-Control-Allow-Origin: $Origin"
  }

  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes(($headers -join "`r`n") + "`r`n`r`n")
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  $Stream.Write($bodyBytes, 0, $bodyBytes.Length)
  $Stream.Flush()
}

function Read-Request {
  param([System.Net.Sockets.NetworkStream]$Stream)

  $buffer = New-Object byte[] 8192
  $bytes = New-Object System.Collections.Generic.List[byte]
  $headerEnd = -1
  $headerText = ''

  while ($headerEnd -lt 0) {
    $read = $Stream.Read($buffer, 0, $buffer.Length)
    if ($read -le 0) { break }
    $bytes.AddRange([byte[]]$buffer[0..($read - 1)])
    $headerText = [System.Text.Encoding]::ASCII.GetString($bytes.ToArray())
    $headerEnd = $headerText.IndexOf("`r`n`r`n")
  }

  if ($headerEnd -lt 0) { return $null }

  $bodyStart = $headerEnd + 4
  $headerLines = $headerText.Substring(0, $headerEnd) -split "`r`n"
  $requestParts = $headerLines[0].Split(' ')
  if ($requestParts.Count -lt 2) { return $null }

  $headers = @{}
  if ($headerLines.Count -gt 1) {
    foreach ($line in $headerLines[1..($headerLines.Count - 1)]) {
      $separator = $line.IndexOf(':')
      if ($separator -le 0) { continue }
      $key = $line.Substring(0, $separator).Trim()
      $value = $line.Substring($separator + 1).Trim()
      $headers[$key] = $value
    }
  }

  $contentLength = 0
  if ($headers.ContainsKey('Content-Length')) {
    $contentLength = [int]$headers['Content-Length']
  }

  $allBytes = $bytes.ToArray()
  $bodyBytes = New-Object byte[] ([Math]::Max($contentLength, 0))
  $copied = 0
  $available = [Math]::Max($allBytes.Length - $bodyStart, 0)
  if ($available -gt 0) {
    $toCopy = [Math]::Min($available, $bodyBytes.Length)
    if ($toCopy -gt 0) {
      [Array]::Copy($allBytes, $bodyStart, $bodyBytes, 0, $toCopy)
      $copied = $toCopy
    }
  }
  while ($copied -lt $bodyBytes.Length) {
    $read = $Stream.Read($bodyBytes, $copied, $bodyBytes.Length - $copied)
    if ($read -le 0) { break }
    $copied += $read
  }

  return [pscustomobject]@{
    Method = $requestParts[0]
    Path = $requestParts[1].Split('?')[0]
    Headers = $headers
    Body = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
  }
}

function Get-InstalledPrinters {
  $names = @()
  foreach ($name in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) {
    $names += [string]$name
  }
  return $names
}

function Print-LabelImage {
  param(
    [string]$ImageDataUrl,
    [string]$TargetPrinter
  )

  if ($ImageDataUrl -notmatch '^data:image/png;base64,(.+)$') {
    throw 'Gambar label bukan PNG base64'
  }

  $bytes = [Convert]::FromBase64String($Matches[1])
  $tempPath = Join-Path $env:TEMP ("wms-label-{0}.png" -f [guid]::NewGuid().ToString('N'))
  [System.IO.File]::WriteAllBytes($tempPath, $bytes)

  $image = $null
  $document = $null
  $handler = $null
  try {
    $image = [System.Drawing.Image]::FromFile($tempPath)
    $document = New-Object System.Drawing.Printing.PrintDocument
    $document.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins -ArgumentList @(0, 0, 0, 0)
    $document.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize -ArgumentList @('WmsLabel', 228, 158)

    $actualPrinter = $TargetPrinter
    if ([string]::IsNullOrWhiteSpace($actualPrinter)) {
      $actualPrinter = $document.PrinterSettings.PrinterName
    }
    $installed = Get-InstalledPrinters
    if ($installed -notcontains $actualPrinter) {
      throw "Printer tidak ditemukan: $actualPrinter"
    }
    $document.PrinterSettings.PrinterName = $actualPrinter

    $handler = [System.Drawing.Printing.PrintEventHandler] {
      param($sender, $event)
      $bounds = $event.PageBounds
      $rectangle = New-Object System.Drawing.RectangleF -ArgumentList @(0, 0, $bounds.Width, $bounds.Height)
      $event.Graphics.DrawImage($image, $rectangle)
    }
    $document.add_PrintPage($handler)
    $document.Print()
  } finally {
    if ($document -and $handler) {
      $document.remove_PrintPage($handler)
    }
    if ($document) { $document.Dispose() }
    if ($image) { $image.Dispose() }
    if (Test-Path -LiteralPath $tempPath) {
      Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
    }
  }
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Host "Thermal print agent siap di http://127.0.0.1:$Port"
Write-Host "Printer default: $PrinterName"

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $request = Read-Request -Stream $stream
      if (-not $request) { continue }

      $origin = ''
      if ($request.Headers.ContainsKey('Origin')) { $origin = $request.Headers['Origin'] }

      if ($request.Method -eq 'OPTIONS') {
        Send-Response -Stream $stream -Status 200 -Body ([ordered]@{ ok = $true }) -Origin $origin
        continue
      }

      if ($Token -and $request.Headers['x-agent-token'] -ne $Token) {
        Send-Response -Stream $stream -Status 401 -Body ([ordered]@{ error = 'Token agent tidak valid' }) -Origin $origin
        continue
      }

      if ($request.Method -eq 'GET' -and $request.Path -eq '/health') {
        Send-Response -Stream $stream -Status 200 -Body ([ordered]@{
          ok = $true
          printer = $PrinterName
          runtime = 'powershell'
        }) -Origin $origin
        continue
      }

      if ($request.Method -eq 'GET' -and $request.Path -eq '/printers') {
        $printers = Get-InstalledPrinters
        Send-Response -Stream $stream -Status 200 -Body ([ordered]@{ printers = [string[]]$printers }) -Origin $origin
        continue
      }

      if ($request.Method -eq 'POST' -and $request.Path -eq '/print') {
        $body = $null
        if ($request.Body) { $body = $request.Body | ConvertFrom-Json }
        $jobId = ''
        if ($body -and $body.jobId) { $jobId = [string]$body.jobId }
        if (-not $jobId) {
          Send-Response -Stream $stream -Status 400 -Body ([ordered]@{ error = 'jobId wajib diisi' }) -Origin $origin
          continue
        }
        if ($completedJobs.ContainsKey($jobId)) {
          Send-Response -Stream $stream -Status 200 -Body ([ordered]@{
            jobId = $jobId
            results = [object[]]@($completedJobs[$jobId])
          }) -Origin $origin
          continue
        }

        $labels = @()
        if ($body -and $body.labels) { $labels = @($body.labels) }
        $targetPrinter = $PrinterName
        if ($body -and $body.printerName) { $targetPrinter = [string]$body.printerName }

        $results = @()
        foreach ($label in $labels) {
          $uniqueCode = if ($label.uniqueCode) { [string]$label.uniqueCode } else { '' }
          try {
            Print-LabelImage -ImageDataUrl ([string]$label.imageDataUrl) -TargetPrinter $targetPrinter
            $results += [pscustomobject]@{ uniqueCode = $uniqueCode; ok = $true }
          } catch {
            $results += [pscustomobject]@{
              uniqueCode = $uniqueCode
              ok = $false
              error = $_.Exception.Message
            }
          }
        }

        $completedJobs[$jobId] = [object[]]$results
        Send-Response -Stream $stream -Status 200 -Body ([ordered]@{
          jobId = $jobId
          results = [object[]]$results
        }) -Origin $origin
        continue
      }

      Send-Response -Stream $stream -Status 404 -Body ([ordered]@{ error = 'Endpoint tidak ditemukan' }) -Origin $origin
    } catch {
      try {
        Send-Response -Stream $stream -Status 500 -Body ([ordered]@{ error = $_.Exception.Message }) -Origin ''
      } catch {
      }
    } finally {
      if ($client) { $client.Close() }
    }
  }
} finally {
  $listener.Stop()
}
