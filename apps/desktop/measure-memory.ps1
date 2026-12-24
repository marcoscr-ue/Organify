# Mide la RAM privada residente de Organify y sus procesos WebView2 en Windows.
# Desde la raiz: .\apps\desktop\measure-memory.ps1 -Samples 12 -IntervalSeconds 5
[CmdletBinding()]
param(
    [ValidateRange(1, 2147483647)]
    [int]$Samples = 1,
    [ValidateRange(1, 86400)]
    [int]$IntervalSeconds = 5,
    [int]$ProcessId
)

$ErrorActionPreference = 'Stop'
$instances = @(Get-Process -Name 'organify' -ErrorAction SilentlyContinue)
if ($PSBoundParameters.ContainsKey('ProcessId')) {
    $instances = @($instances | Where-Object { $_.Id -eq $ProcessId })
}
if ($instances.Count -eq 0) {
    throw 'No se encuentra Organify en ejecucion. Abre la app y comprueba el PID.'
}
if ($instances.Count -gt 1) {
    throw "Hay varias instancias. Usa -ProcessId con uno de estos PID: $($instances.Id -join ', ')."
}
$app = $instances[0]
$filter = "IDProcess = $($app.Id) OR Name LIKE 'msedgewebview2%'"

for ($i = 0; $i -lt $Samples; $i++) {
    if ($i -gt 0) { Start-Sleep -Seconds $IntervalSeconds }
    if ($app.HasExited) { break }

    # Una sola lectura de los contadores. El uso de CPU y las rutas no son necesarios.
    $processes = Get-CimInstance -ClassName Win32_PerfRawData_PerfProc_Process -Filter $filter `
        -Property IDProcess, CreatingProcessID, ElapsedTime, WorkingSetPrivate, PrivateBytes
    $root = $processes | Where-Object { $_.IDProcess -eq $app.Id }
    if ($app.HasExited) { break }
    if (-not $root) { throw 'Windows no ha devuelto los contadores del proceso de Organify.' }

    # Solo descendientes de esta instancia. En los contadores sin procesar,
    # ElapsedTime es la marca de inicio y permite descartar PID reutilizados.
    $tree = @{}
    $tree[$root.IDProcess] = $root
    do {
        $previousCount = $tree.Count
        foreach ($process in $processes) {
            $parent = $tree[$process.CreatingProcessID]
            if ($parent -and $process.ElapsedTime -ge $parent.ElapsedTime) {
                $tree[$process.IDProcess] = $process
            }
        }
    } while ($tree.Count -gt $previousCount)

    $resident = ($tree.Values | Measure-Object -Property WorkingSetPrivate -Sum).Sum
    $committed = ($tree.Values | Measure-Object -Property PrivateBytes -Sum).Sum
    [pscustomobject]@{
        Timestamp          = (Get-Date).ToString('o')
        ProcessId          = $app.Id
        WebView2Processes  = $tree.Count - 1
        OrganifyMiB        = [math]::Round($root.WorkingSetPrivate / 1MB, 1)
        WebView2MiB        = [math]::Round(($resident - $root.WorkingSetPrivate) / 1MB, 1)
        PrivateRamMiB      = [math]::Round($resident / 1MB, 1)
        PrivateCommitMiB   = [math]::Round($committed / 1MB, 1)
    }
}
