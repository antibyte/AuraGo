#Requires -Version 5.1

<#
.SYNOPSIS
Runs a command in a disposable detached AuraGo worktree.

.DESCRIPTION
Runs a synchronous check in a private temporary worktree. On success or failure,
Git removes only that checkout if its detached revision and contents are safe.

.EXAMPLE
.\scripts\invoke-clean-worktree.ps1 -Command go -ArgumentList @('test', './...')
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$Command,

    [string[]]$ArgumentList = @(),

    [ValidateNotNullOrEmpty()]
    [string]$Revision = 'HEAD',

    [ValidatePattern('^[A-Za-z0-9._-]+$')]
    [string]$Purpose = 'build'
)

$ErrorActionPreference = 'Stop'
$repoRoot = (& git -C $PSScriptRoot rev-parse --show-toplevel 2>$null)
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($repoRoot)) {
    throw 'Could not resolve the AuraGo repository root.'
}
$repoRoot = [System.IO.Path]::GetFullPath($repoRoot.Trim())

$tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\') + '\'
$worktreeName = 'aurago-{0}-{1}' -f $Purpose, [guid]::NewGuid().ToString('N').Substring(0, 10)
$worktreePath = Join-Path $tempRoot $worktreeName
$worktreePath = [System.IO.Path]::GetFullPath($worktreePath)
if (-not $worktreePath.StartsWith($tempRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing unsafe temporary worktree path: $worktreePath"
}

$worktreeCreated = $false
$locationPushed = $false
try {
    $commit = & git -C $repoRoot rev-parse --verify --end-of-options "${Revision}^{commit}"
    if ($LASTEXITCODE -ne 0) { throw "Cannot resolve revision $Revision." }
    & git -C $repoRoot worktree add --detach -- $worktreePath $commit
    if ($LASTEXITCODE -ne 0) {
        throw "Could not create temporary worktree for revision $Revision."
    }
    $worktreeCreated = $true

    Push-Location -LiteralPath $worktreePath
    $locationPushed = $true
    & $Command @ArgumentList
    $commandExitCode = $LASTEXITCODE
    if ($null -eq $commandExitCode) {
        $commandExitCode = if ($?) { 0 } else { 1 }
    }
    if ($commandExitCode -ne 0) {
        throw "Command failed with exit code ${commandExitCode}: $Command"
    }
} finally {
    if ($locationPushed) {
        Pop-Location
    }

    if ($worktreeCreated) {
        $tree = Get-Item -LiteralPath $worktreePath -Force
        if ($tree.FullName -ne $worktreePath -or ($tree.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Temporary checkout path changed: $worktreePath"
        }
        $head = & git -C $worktreePath rev-parse --verify HEAD
        if ($LASTEXITCODE -ne 0 -or $head -ne $commit) {
            throw "Preserving changed revision: $worktreePath"
        }
        & git -C $worktreePath symbolic-ref --quiet HEAD | Out-Null
        if ($LASTEXITCODE -ne 1) { throw "Preserving non-detached checkout: $worktreePath" }

        # Git quotes paths with spaces, including Phaser's installed documentation.
        $status = @(& git -C $worktreePath status --porcelain=v1 --untracked-files=all --ignored)
        $generated = '^!! ((bin/)?aurago(\.exe)?|bin/(aurago-remote|config-merger)(\.exe)?' +
            '|assets/web/[a-f0-9]{64}/.+|node_modules/.+|"node_modules/[^"\\]+"|\.trail/cache/.+' +
            '|internal/tools/__pycache__/sandbox_mcp_launch\.cpython-3[0-9]+\.pyc' +
            '|deploy/(phonon/.+|aurago-web-assets-[a-f0-9]{64}\.tar\.gz|web-assets\.(json|ldflags|name)))$'
        if ($LASTEXITCODE -ne 0 -or @($status | Where-Object { $_ -cnotmatch $generated }).Count) {
            throw "Preserving unexpected files or edits: $worktreePath"
        }
        if (Get-ChildItem -LiteralPath $worktreePath -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1) {
            throw "Preserving checkout containing links: $worktreePath"
        }
        & git -C $repoRoot worktree remove -- $worktreePath
        if ($LASTEXITCODE -ne 0 -or (Test-Path -LiteralPath $worktreePath)) {
            Write-Error "Failed to remove temporary worktree: $worktreePath"
        }
    }
}
