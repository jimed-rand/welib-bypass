[CmdletBinding()]
param(
    [ValidateSet("", "mv3", "mv2")]
    [string]$Variant = "",
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$ExtIdMv3 = "welib-bypass@jimed-rand.github.io"
$ExtIdMv2 = "welib-bypass-mv2@jimed-rand.github.io"
$BaseUrl = "https://github.com/jimed-rand/welib-bypass/releases/download/latest"

if (-not $Uninstall -and [string]::IsNullOrWhiteSpace($Variant)) {
    if ([Environment]::UserInteractive) {
        Write-Host "Choose WeLib Bypass build for Firefox:"
        Write-Host "  1) Manifest V3 (recommended) - Firefox 109+ / ESR / Dev / Nightly / forks"
        Write-Host "  2) Manifest V2               - Firefox 91+ / legacy forks"
        $choice = Read-Host "Enter 1 or 2 [1]"
        if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }
        switch ($choice.Trim().ToLowerInvariant()) {
            { $_ -in @("1", "mv3") } { $Variant = "mv3" }
            { $_ -in @("2", "mv2") } { $Variant = "mv2" }
            default {
                Write-Error "Invalid choice: $choice (expected 1 or 2)"
                exit 1
            }
        }
    } else {
        $Variant = "mv3"
    }
}

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Error "Please run PowerShell as Administrator."
    exit 1
}

$InstallRoots = @(
    "$env:ProgramFiles\Mozilla Firefox",
    "${env:ProgramFiles(x86)}\Mozilla Firefox",
    "$env:ProgramFiles\Firefox Developer Edition",
    "$env:ProgramFiles\Firefox Nightly",
    "$env:ProgramFiles\LibreWolf",
    "$env:ProgramFiles\Waterfox",
    "$env:ProgramFiles\Floorp",
    "$env:ProgramFiles\Zen Browser"
)

$FoundDirs = @($InstallRoots | Where-Object { Test-Path $_ })
if ($FoundDirs.Count -eq 0) {
    Write-Error "No supported Firefox / Firefox-based browser installation found."
    exit 1
}

$ExtId = if ($Variant -eq "mv2") { $ExtIdMv2 } else { $ExtIdMv3 }
$InstallUrl = "$BaseUrl/welib-bypass-firefox-$Variant-latest.xpi"

foreach ($root in $FoundDirs) {
    $distDir = Join-Path $root "distribution"
    $policyFile = Join-Path $distDir "policies.json"

    if ($Uninstall) {
        if (-not (Test-Path $policyFile)) { continue }
        $json = Get-Content -Path $policyFile -Raw | ConvertFrom-Json
        if ($json.policies -and $json.policies.ExtensionSettings) {
            $json.policies.ExtensionSettings.PSObject.Properties.Remove($ExtIdMv3)
            $json.policies.ExtensionSettings.PSObject.Properties.Remove($ExtIdMv2)
            $json | ConvertTo-Json -Depth 10 | Set-Content -Path $policyFile -Encoding UTF8
        }
        Write-Host "Removed WeLib Bypass from: $policyFile"
        continue
    }

    if (-not (Test-Path $distDir)) {
        New-Item -Path $distDir -ItemType Directory -Force | Out-Null
    }

    if (Test-Path $policyFile) {
        try {
            $data = Get-Content -Path $policyFile -Raw | ConvertFrom-Json
        } catch {
            $data = [pscustomobject]@{}
        }
    } else {
        $data = [pscustomobject]@{}
    }

    if (-not $data.PSObject.Properties["policies"]) {
        $data | Add-Member -NotePropertyName "policies" -NotePropertyValue ([pscustomobject]@{})
    }
    if (-not $data.policies.PSObject.Properties["ExtensionSettings"]) {
        $data.policies | Add-Member -NotePropertyName "ExtensionSettings" -NotePropertyValue ([pscustomobject]@{})
    }
    if (-not $data.policies.PSObject.Properties["Preferences"]) {
        $data.policies | Add-Member -NotePropertyName "Preferences" -NotePropertyValue ([pscustomobject]@{})
    }

    $entry = [pscustomobject]@{
        installation_mode = "force_installed"
        install_url       = $InstallUrl
    }
    if ($data.policies.ExtensionSettings.PSObject.Properties[$ExtId]) {
        $data.policies.ExtensionSettings.$ExtId = $entry
    } else {
        $data.policies.ExtensionSettings | Add-Member -NotePropertyName $ExtId -NotePropertyValue $entry
    }

    $prefVal = [pscustomobject]@{ Value = $false; Status = "default" }
    if ($data.policies.Preferences.PSObject.Properties["xpinstall.signatures.required"]) {
        $data.policies.Preferences."xpinstall.signatures.required" = $prefVal
    } else {
        $data.policies.Preferences | Add-Member -NotePropertyName "xpinstall.signatures.required" -NotePropertyValue $prefVal
    }

    $data | ConvertTo-Json -Depth 10 | Set-Content -Path $policyFile -Encoding UTF8
    Write-Host "Installed Firefox policy ($Variant): $policyFile"
}

Write-Host ""
if ($Uninstall) {
    Write-Host "Done. Restart Firefox to apply the removal."
} else {
    Write-Host "Done. Restart Firefox (check about:policies to verify)."
    Write-Host "Extension ID: $ExtId"
    Write-Host "Note: Standard release Firefox blocks unsigned .xpi at compile time."
    Write-Host "      Use Firefox ESR / Developer Edition / Nightly / LibreWolf / Waterfox / Floorp / Zen."
}
