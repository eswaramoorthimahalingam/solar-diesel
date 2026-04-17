param(
  [int]$Port = 8000
)

Set-Location $PSScriptRoot
$url = "http://localhost:$Port/"

Write-Host ""
Write-Host "Solar-Diesel Pump Dispatch local prototype"
Write-Host ""
Write-Host "Opening $url"
Write-Host "Keep this terminal open while testing. Press Ctrl+C to stop."
Write-Host ""

Start-Process $url
python -m http.server $Port --bind 127.0.0.1
