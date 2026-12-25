# Ticket 26: 小米 14 八小时息屏耗电、唤醒、流量与常驻服务核查脚本（待统一验收执行）
param(
    [string]$PackageName = "com.ngyisland.mobile",
    [ValidateSet("start", "collect")][string]$Phase = "collect",
    [string]$OutDir = ".\screenoff-evidence"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if ($Phase -eq "start") {
    adb shell dumpsys batterystats --reset
    Write-Host "Battery stats reset. Unplug USB, lock screen, and wait 8 hours."
    exit 0
}

$ts = Get-Date -Format "yyyyMMdd-HHmmss"
adb shell dumpsys activity services $PackageName | Out-File "$OutDir\services-$ts.txt" -Encoding utf8
adb shell dumpsys alarm | Select-String $PackageName | Out-File "$OutDir\alarms-$ts.txt" -Encoding utf8
adb shell dumpsys batterystats $PackageName | Out-File "$OutDir\batterystats-$ts.txt" -Encoding utf8
adb shell dumpsys netstats detail | Select-String $PackageName | Out-File "$OutDir\netstats-$ts.txt" -Encoding utf8
Write-Host "Collected 8h screen-off evidence into $OutDir"
