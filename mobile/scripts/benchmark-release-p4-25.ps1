# Ticket 25: 小米 14 发布版包体、冷热启动与首页总内存采样脚本（待统一验收时由 Codex/真机环境执行）
param(
    [Parameter(Mandatory = $true)][string]$ApkPath,
    [string]$PackageName = "com.ngyisland.mobile",
    [string]$MainActivity = "com.ngyisland.mobile.MainActivity",
    [int]$ColdRuns = 10,
    [int]$WarmRuns = 10
)

$ErrorActionPreference = "Stop"
$sizeBytes = (Get-Item $ApkPath).Length
$sizeMiB = [Math]::Round($sizeBytes / 1MB, 2)
Write-Host "APK Size: $sizeMiB MiB ($sizeBytes bytes) [Target <= 20 MiB]"

Write-Host "Installing release APK..."
adb install -r $ApkPath | Out-Null

$coldTotals = @()
for ($i = 1; $i -le $ColdRuns; $i++) {
    adb shell am force-stop $PackageName
    Start-Sleep -Seconds 1
    $out = adb shell am start -W -n "$PackageName/$MainActivity"
    $total = ($out | Select-String "TotalTime:\s*(\d+)").Matches.Groups[1].Value
    $coldTotals += [int]$total
    Write-Host "Cold run $i : ${total}ms"
}

$warmTotals = @()
for ($i = 1; $i -le $WarmRuns; $i++) {
    adb shell input keyevent KEYCODE_HOME
    Start-Sleep -Milliseconds 600
    $out = adb shell am start -W -n "$PackageName/$MainActivity"
    $total = ($out | Select-String "TotalTime:\s*(\d+)").Matches.Groups[1].Value
    $warmTotals += [int]$total
    Write-Host "Warm run $i : ${total}ms"
}

$memInfo = adb shell dumpsys meminfo $PackageName | Select-String "TOTAL PSS:"
Write-Host "Memory Snapshot: $memInfo [Target <= 100 MiB]"
