# Collect start and finish readings without resetting global battery statistics.
param(
    [string]$PackageName = "com.ngyisland.mobile",
    [ValidateSet("start", "collect")][string]$Phase = "collect",
    [string]$OutDir = ".\screenoff-evidence"
)
$ErrorActionPreference = "Stop"
if ($PackageName -notmatch '^[a-zA-Z0-9.]+$') { throw "Invalid package" }
function Read-PhoneStats {
    $reading = & adb shell @args
    if ($LASTEXITCODE -ne 0) { throw "adb failed" }
    $reading
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$prefix = Join-Path $OutDir "$Phase-$ts"
$user = (Read-PhoneStats cmd package list packages -U $PackageName) -join " "
if ($user -notmatch "package:$([regex]::Escape($PackageName))\s+uid:(\d+)") { throw "Installed package not found" }
$uidValue = $Matches[1]
Read-PhoneStats dumpsys battery | Set-Content -LiteralPath "$prefix-battery.txt"
Read-PhoneStats dumpsys activity services $PackageName | Set-Content -LiteralPath "$prefix-services.txt"
Read-PhoneStats dumpsys meminfo $PackageName | Set-Content -LiteralPath "$prefix-memory.txt"
Read-PhoneStats dumpsys alarm | Select-String -SimpleMatch $PackageName | Set-Content -LiteralPath "$prefix-alarms.txt"
Read-PhoneStats dumpsys batterystats $PackageName | Set-Content -LiteralPath "$prefix-batterystats.txt"
Read-PhoneStats dumpsys netstats detail | Select-String "uid=$uidValue\b" | Set-Content -LiteralPath "$prefix-netstats.txt"
Read-PhoneStats dumpsys jobscheduler | Select-String -SimpleMatch $PackageName | Set-Content -LiteralPath "$prefix-jobs.txt"
Write-Output "Collected $Phase snapshot. Compare timestamped readings and validate the interval separately."
