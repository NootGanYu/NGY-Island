$ErrorActionPreference = 'Stop'
$bridge = Join-Path $env:LOCALAPPDATA 'com.ngyisland.shell.dev\todo-bridge'
$node = Join-Path $bridge 'node.exe'
$entry = Join-Path $bridge 'ngy-todo.cjs'
if (!(Test-Path -LiteralPath $entry) -or !(Test-Path -LiteralPath $node)) {
  throw 'ngy-island todo tools are missing. Run todo-tools\install.ps1 from the extracted Windows package.'
}
$previousEncoding = [Console]::OutputEncoding
try {
  [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
  & $node $entry --json @args
  if ($LASTEXITCODE -ne 0) { throw "ngy-island command failed ($LASTEXITCODE)" }
} finally {
  [Console]::OutputEncoding = $previousEncoding
}
