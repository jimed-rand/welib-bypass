[CmdletBinding()]
param(
    [ValidateSet("", "auto-update", "manual")]
    [string]$Mode = "",
    [ValidateSet("all", "auto", "chrome", "edge", "brave")]
    [string]$Browser = "all",
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

if (-not $Uninstall -and [string]::IsNullOrWhiteSpace($Mode)) {
    if ([Environment]::UserInteractive) {
        Write-Host "Choose installation mode for WeLib Bypass:"
        Write-Host "  1) Auto-update (recommended) - installs & updates automatically via updates.xml"
        Write-Host "  2) Manual CRX                - lets you click/install .crx from GitHub Releases"
        $choice = Read-Host "Enter 1 or 2 [1]"
        if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }
        switch ($choice.Trim().ToLowerInvariant()) {
            { $_ -in @("1", "auto", "auto-update") } { $Mode = "auto-update" }
            { $_ -in @("2", "manual") }              { $Mode = "manual" }
            default {
                Write-Error "Invalid choice: $choice (expected 1 or 2)"
                exit 1
            }
        }
    } else {
        $Mode = "auto-update"
    }
}

$ExtId = "acdoapgnadkdcmeeicfpmlmcgabmlpmn"
$UpdateUrl = "https://github.com/jimed-rand/welib-bypass/releases/download/latest/updates.xml"
$PolicyValue = "$ExtId;$UpdateUrl"

# Require Administrator privileges to write HKLM policy keys
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Error "Please run PowerShell as Administrator."
    exit 1
}

$BrowserBaseKeys = [ordered]@{
    chrome = "HKLM:\SOFTWARE\Policies\Google\Chrome"
    edge   = "HKLM:\SOFTWARE\Policies\Microsoft\Edge"
    brave  = "HKLM:\SOFTWARE\Policies\BraveSoftware\Brave"
}

$InstallSources = @(
    "https://github.com/jimed-rand/welib-bypass/*",
    "https://objects.githubusercontent.com/*",
    "https://release-assets.githubusercontent.com/*"
)

function Set-ListEntry {
    param([string]$KeyPath, [string]$Value, [string]$MatchPrefix)
    if (-not (Test-Path $KeyPath)) {
        New-Item -Path $KeyPath -Force | Out-Null
    }
    $props = Get-ItemProperty -Path $KeyPath
    $existing = $props.PSObject.Properties | Where-Object {
        $_.Name -match '^\d+$' -and ($_.Value -eq $Value -or ($MatchPrefix -and $_.Value -like "$MatchPrefix*"))
    } | Select-Object -First 1
    if ($existing) {
        Set-ItemProperty -Path $KeyPath -Name $existing.Name -Value $Value
        return $existing.Name
    }
    $usedNums = @($props.PSObject.Properties | Where-Object { $_.Name -match '^\d+$' } | ForEach-Object { [int]$_.Name })
    $nextNum = 1
    while ($usedNums -contains $nextNum) { $nextNum++ }
    New-ItemProperty -Path $KeyPath -Name "$nextNum" -Value $Value -PropertyType String -Force | Out-Null
    return "$nextNum"
}

function Remove-ListEntry {
    param([string]$KeyPath, [string]$MatchPattern)
    if (-not (Test-Path $KeyPath)) { return }
    $props = Get-ItemProperty -Path $KeyPath
    foreach ($prop in $props.PSObject.Properties) {
        if ($prop.Name -match '^\d+$' -and $prop.Value -like $MatchPattern) {
            Remove-ItemProperty -Path $KeyPath -Name $prop.Name
        }
    }
}

$BrowserPaths = @{
    chrome = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
    )
    edge = @(
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    )
    brave = @(
        "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
        "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe"
    )
}

$Targets = @()
if ($Browser -eq "all") {
    $Targets = @($BrowserBaseKeys.Keys)
} elseif ($Browser -eq "auto") {
    foreach ($b in $BrowserBaseKeys.Keys) {
        if ($BrowserPaths[$b] | Where-Object { Test-Path $_ }) {
            $Targets += $b
        }
    }
    if ($Targets.Count -eq 0) {
        Write-Host "No specific Chromium binary found; applying policy to all supported browsers."
        $Targets = @($BrowserBaseKeys.Keys)
    }
} else {
    $Targets = @($Browser)
}

foreach ($b in $Targets) {
    $baseKey = $BrowserBaseKeys[$b]
    $forceKey = "$baseKey\ExtensionInstallForcelist"
    $allowKey = "$baseKey\ExtensionInstallAllowlist"
    $sourcesKey = "$baseKey\ExtensionInstallSources"

    if ($Uninstall) {
        Remove-ListEntry -KeyPath $forceKey -MatchPattern "$ExtId;*"
        Remove-ListEntry -KeyPath $allowKey -MatchPattern "$ExtId"
        foreach ($src in $InstallSources) {
            Remove-ListEntry -KeyPath $sourcesKey -MatchPattern $src
        }
        Write-Host "Removed WeLib Bypass policies for ${b}."
        continue
    }

    if ($Mode -eq "manual") {
        Remove-ListEntry -KeyPath $forceKey -MatchPattern "$ExtId;*"
        Set-ListEntry -KeyPath $allowKey -Value $ExtId -MatchPrefix "$ExtId" | Out-Null
        foreach ($src in $InstallSources) {
            Set-ListEntry -KeyPath $sourcesKey -Value $src -MatchPrefix $src | Out-Null
        }
        Write-Host "Installed WeLib Bypass manual-CRX policies for ${b}."
    } else {
        Remove-ListEntry -KeyPath $allowKey -MatchPattern "$ExtId"
        foreach ($src in $InstallSources) {
            Remove-ListEntry -KeyPath $sourcesKey -MatchPattern $src
        }
        $slot = Set-ListEntry -KeyPath $forceKey -Value $PolicyValue -MatchPrefix "$ExtId;"
        Write-Host "Installed WeLib Bypass auto-update policy for ${b} (Forcelist slot $slot)."
    }
}

Write-Host ""
if ($Uninstall) {
    Write-Host "Done. Restart your browser to apply the removal."
} else {
    Write-Host "Done. Restart your browser (or open chrome://policy and click 'Reload policies')."
    Write-Host "Extension ID: $ExtId"
}
