# Install only the user-local plugin and Codex skill. No global PATH, startup or service changes.
$ErrorActionPreference = 'Stop'
$runtime = Join-Path $env:LOCALAPPDATA 'com.ngyisland.shell.dev\todo-bridge'
$codex = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.agents' }
$skill = Join-Path $codex 'skills\ngy-island'
$source = Join-Path $PSScriptRoot 'runtime'
if (!(Test-Path -LiteralPath (Join-Path $source 'ngy-todo.cjs'))) { throw 'Run this from the extracted todo-tools folder.' }
if ((Test-Path -LiteralPath $skill) -and !(Test-Path -LiteralPath "$skill\scripts\todo.ps1")) { throw "Existing unrelated skill at $skill" }
New-Item -ItemType Directory -Force -Path $runtime,$skill | Out-Null
foreach ($file in @('node.exe','licenses','node_modules','ngy-todo.cjs')) {
  Copy-Item -LiteralPath (Join-Path $source $file) -Destination $runtime -Recurse -Force
}
foreach ($file in @('SKILL.md','scripts')) {
  Copy-Item -LiteralPath (Join-Path "$PSScriptRoot\ngy-island" $file) -Destination $skill -Recurse -Force
}
Write-Output "Runtime: $runtime"
Write-Output "Skill: $skill"
