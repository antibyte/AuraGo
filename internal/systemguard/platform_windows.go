package systemguard

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

func socketCoveragePartial() bool { return false }

func powershellProbe(ctx context.Context, env []string, script string, output any) error {
	systemRoot := os.Getenv("SystemRoot")
	if !filepath.IsAbs(systemRoot) {
		return errUnavailable
	}
	exe := filepath.Join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	raw, err := probe(ctx, exe, env, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
		"$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); "+script)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, output)
}

func localFirewall(ctx context.Context) ([]Firewall, error) {
	var profiles []Firewall
	err := powershellProbe(ctx, nil, `
		$active = @(Get-NetConnectionProfile | ForEach-Object {
			if ($_.NetworkCategory -eq 'DomainAuthenticated') { 'Domain' } else { [string]$_.NetworkCategory }
		})
		$rows = @(Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { $_.Name -in $active } | ForEach-Object {
			$state = switch ([string]$_.Enabled) { 'True' { 'enabled' } 'False' { 'disabled' } default { 'unknown' } }
			@{ profile = $_.Name.ToLowerInvariant(); state = $state; inbound = ([string]$_.DefaultInboundAction).ToLowerInvariant() }
		})
		ConvertTo-Json -Compress -InputObject $rows
	`, &profiles)
	return profiles, err
}

func localFileAccess(ctx context.Context, path string, directory bool) (bool, error) {
	if path == "" {
		return false, errUnavailable
	}
	var broad bool
	err := powershellProbe(ctx, []string{"AURAGO_SYSTEMGUARD_FILE=" + path, "AURAGO_SYSTEMGUARD_DIRECTORY=" + strconv.FormatBool(directory)}, `
		$directory = $env:AURAGO_SYSTEMGUARD_DIRECTORY -eq 'true'
		if ((Get-Item -Force -LiteralPath $env:AURAGO_SYSTEMGUARD_FILE).PSIsContainer -ne $directory) { throw 'Unexpected file type' }
		$acl = Get-Acl -LiteralPath $env:AURAGO_SYSTEMGUARD_FILE
		$rules = $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
		$mask = [System.Security.AccessControl.FileSystemRights]::ReadData -bor [System.Security.AccessControl.FileSystemRights]::WriteData -bor [System.Security.AccessControl.FileSystemRights]::AppendData -bor [System.Security.AccessControl.FileSystemRights]::ChangePermissions
		if ($directory) { $mask = $mask -band (-bnot [int][System.Security.AccessControl.FileSystemRights]::ReadData) -bor [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles }
		$broad = @($rules | Where-Object {
			$_.IdentityReference.Value -in @('S-1-1-0','S-1-5-11','S-1-5-32-545') -and
			$_.AccessControlType -eq 'Allow' -and
			-not ($_.PropagationFlags -band [System.Security.AccessControl.PropagationFlags]::InheritOnly) -and
			($_.FileSystemRights -band $mask)
		}).Count -gt 0
		ConvertTo-Json -Compress -InputObject $broad
	`, &broad)
	return broad, err
}

func localUpdates(ctx context.Context) (*Updates, error) {
	var local struct {
		Count *int   `json:"count"`
		AsOf  string `json:"as_of"`
	}
	err := powershellProbe(ctx, nil, `
		$session = New-Object -ComObject Microsoft.Update.Session
		$searcher = $session.CreateUpdateSearcher()
		$searcher.Online = $false
		$searcher.CanAutomaticallyUpgradeService = $false
		$result = $searcher.Search("IsInstalled=0 and IsHidden=0 and Type='Software'")
		if ($result.ResultCode -ne 2) { throw 'Local update search did not complete' }
		$key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\Results\Detect'
		$date = (Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue).LastSuccessTime
		ConvertTo-Json -Compress -InputObject @{ count = $result.Updates.Count; as_of = [string]$date }
	`, &local)
	if err != nil || local.Count == nil || *local.Count < 0 {
		return nil, errUnavailable
	}
	result := &Updates{Source: "windows_update_cache", Count: *local.Count}
	if date, err := time.Parse("2006-01-02 15:04:05", local.AsOf); err == nil {
		result.AsOf = &date
	}
	return result, nil
}
