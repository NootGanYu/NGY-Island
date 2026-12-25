# Run on an authorized test phone with an existing, isolated signed-in profile.
param(
    [Parameter(Mandatory = $true)][string]$ApkPath,
    [string]$PackageName = "com.ngyisland.mobile",
    [string]$MainActivity = "com.ngyisland.mobile.MainActivity",
    [ValidateRange(1,100)][int]$ColdRuns = 20,
    [ValidateRange(1,100)][int]$WarmRuns = 20,
    [ValidateRange(0,600)][int]$SaveWindowSeconds = 0,
    [switch]$Install,
    [string]$Output = ".\launch-evidence.json"
)
$ErrorActionPreference = "Stop"
if ($PackageName -notmatch '^[a-zA-Z0-9.]+$' -or $MainActivity -notmatch '^[a-zA-Z0-9.]+$') {
    throw "Invalid activity"
}
function Invoke-PhoneAdb {
    $out = & adb @args
    if ($LASTEXITCODE -ne 0) { throw "adb failed" }
    $out
}
function Get-Percentile95([int[]]$Values) {
    if (!$Values.Count) { return $null }
    $sorted = @($Values | Sort-Object)
    $sorted[[math]::Ceiling($sorted.Count * 0.95) - 1]
}
$apk = Get-Item -LiteralPath $ApkPath
if ($Install) {
    if (((Invoke-PhoneAdb install -r $apk.FullName) -join ' ') -notmatch 'Success') { throw "APK install failed" }
}
function Get-StartupTiming([string]$Mode) {
    if ($Mode -eq "cold") { Invoke-PhoneAdb shell am force-stop $PackageName | Out-Null }
    else { Invoke-PhoneAdb shell input keyevent KEYCODE_HOME | Out-Null }
    Start-Sleep -Seconds 1
    $result = (Invoke-PhoneAdb shell "cat /proc/uptime && am start -W -n $PackageName/$MainActivity") -join "`n"
    if ($result -notmatch '^(\d+\.\d+) ') { throw "Missing device uptime" }
    $start = [long]([double]::Parse($Matches[1],[CultureInfo]::InvariantCulture) * 1000)
    $frame = $null
    if ($result -match 'TotalTime:\s*(\d+)') { $frame = [int]$Matches[1] }
    elseif ($Mode -eq "cold") { throw "No cold activity start timing" }
    $ready = $null
    for ($i=0; $i -lt 20 -and $null -eq $ready; $i++) {
        Start-Sleep -Milliseconds 150
        $samples = Invoke-PhoneAdb logcat -d -s NgyPerformance:I '*:S'
        foreach ($line in $samples) {
            if ($line -match 'home_ready_ms=(\d+)' -and [long]$Matches[1] -ge $start) {
                $ready = [long]$Matches[1] - $start
                break
            }
        }
    }
    if ($null -eq $ready) { throw "Missing home-ready mark. Check login, screen and current route." }
    [pscustomobject]@{ mode=$Mode; deviceStartMs=$start; activityTotalMs=$frame; homeReadyMs=$ready }
}
$results = @(
    for ($i=0; $i -lt $ColdRuns; $i++) { Get-StartupTiming cold }
    for ($i=0; $i -lt $WarmRuns; $i++) { Get-StartupTiming warm }
)
$cold = @($results | Where-Object mode -eq "cold")
$warm = @($results | Where-Object mode -eq "warm")
$pss = @(Invoke-PhoneAdb shell dumpsys meminfo $PackageName | Select-String 'TOTAL PSS:' | ForEach-Object { $_.Line.Trim() })
$save = @()
if ($SaveWindowSeconds -gt 0) {
    # Ignore historical samples from other runs without clearing any device logs.
    $from = [long]((Invoke-PhoneAdb shell date '+%s') -join '').Trim() + 1
    Start-Sleep -Seconds 1
    Write-Host "Save isolated test records now. Recording for $SaveWindowSeconds seconds."
    Start-Sleep -Seconds $SaveWindowSeconds
    $until = [long]((Invoke-PhoneAdb shell date '+%s') -join '').Trim()
    $save = @(Invoke-PhoneAdb logcat -v epoch -d -s NgyPerformance:I '*:S' | ForEach-Object {
        if ($_ -match '^\s*(\d+)\.\d+.*local_save_ms=(\d+)') {
            if ([long]$Matches[1] -ge $from -and [long]$Matches[1] -le $until) { [int]$Matches[2] }
        }
    })
}
$evidence = [ordered]@{
    packageName=$PackageName
    installedVersion=@(Invoke-PhoneAdb shell dumpsys package $PackageName | Select-String 'versionName=|versionCode=' | ForEach-Object { $_.Line.Trim() })
    apkBytes=$apk.Length
    apkHash=(Get-FileHash -LiteralPath $ApkPath).Hash
    samples=$results
    coldActivityTotalP95=Get-Percentile95 $cold.activityTotalMs
    coldHomeReadyP95=Get-Percentile95 $cold.homeReadyMs
    warmReadyP95=Get-Percentile95 $warm.homeReadyMs
    saveWindowSeconds=$SaveWindowSeconds
    saveSamplesMs=$save
    saveP95=Get-Percentile95 $save
    pss=$pss
}
$evidence | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Output -Encoding utf8
Write-Output $Output
