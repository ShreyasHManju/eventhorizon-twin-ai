# Stop EventHorizon Twin AI Backend (8000) and Frontend (5173)
$ports = @(8000, 5173)
$procs = Get-NetTCPConnection -LocalPort $ports -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
if ($procs) {
    foreach ($p in $procs) {
        Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped PID $p" -ForegroundColor Yellow
    }
} else {
    Write-Host "No EventHorizon servers running on ports 8000 or 5173." -ForegroundColor Gray
}
