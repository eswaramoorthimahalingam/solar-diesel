param(
  [int]$Port = 8000
)

$connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue

if (-not $connections) {
  Write-Host "No local prototype server is listening on port $Port."
  exit 0
}

foreach ($connection in $connections) {
  $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
  if ($process -and $process.ProcessName -like "python*") {
    Stop-Process -Id $process.Id
    Write-Host "Stopped local prototype server on port $Port. PID: $($process.Id)"
  } elseif ($process) {
    Write-Host "Port $Port is used by $($process.ProcessName), PID $($process.Id). Not stopping it automatically."
  }
}
