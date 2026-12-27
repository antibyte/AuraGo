[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $Packages
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if (-not $env:LOCALAPPDATA -and $env:OS -eq 'Windows_NT') {
    $env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData')
}

if (-not $Packages -or $Packages.Count -eq 0) {
    $Packages = @("./...")
}

$Packages = @($Packages | ForEach-Object {
    if ($_ -eq './...') {
        './cmd/...', './internal/...', './ui/...', './prompts/...',
        './disposable/export_tools', './disposable/import_training_traces'
    } else {
        $_
    }
})

& go -C $repoRoot test @Packages
exit $LASTEXITCODE
