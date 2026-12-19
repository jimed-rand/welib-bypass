[CmdletBinding()]
param(
    [ValidateSet("all", "auto", "chrome", "edge", "brave")]
    [string]$Browser = "all",
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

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

$BrowserKeys = [ordered]@{
    chrome = "HKLM:\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist"
    edge   = "HKLM:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist"
    brave  = "HKLM:\SOFTWARE\Policies\BraveSoftware\Brave\ExtensionInstallForcelist"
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
    $Targets = @($BrowserKeys.Keys)
} elseif ($Browser -eq "auto") {
    foreach ($b in $BrowserKeys.Keys) {
        if ($BrowserPaths[$b] | Where-Object { Test-Path $_ }) {
            $Targets += $b
        }
    }
    if ($Targets.Count -eq 0) {
        Write-Host "No specific Chromium binary found; applying policy to all supported browsers."
        $Targets = @($BrowserKeys.Keys)
    }
} else {
    $Targets = @($Browser)
}

foreach ($b in $Targets) {
    $regPath = $BrowserKeys[$b]

    if ($Uninstall) {
        if (-not (Test-Path $regPath)) {
            Write-Host "No policy key found for ${b}: $regPath"
            continue
        }
        $props = Get-ItemProperty -Path $regPath
        $removed = $false
        foreach ($prop in $props.PSObject.Properties) {
            if ($prop.Name -match '^\d+$' -and $prop.Value -like "$ExtId;*") {
                Remove-ItemProperty -Path $regPath -Name $prop.Name
                Write-Host "Removed policy entry $($prop.Name) for ${b}."
                $removed = $true
            }
        }
        if (-not $removed) {
            Write-Host "WeLib Bypass entry not found for ${b}."
        }
        continue
    }

    if (-not (Test-Path $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }

    $props = Get-ItemProperty -Path $regPath
    $existing = $props.PSObject.Properties | Where-Object {
        $_.Name -match '^\d+$' -and $_.Value -like "$ExtId;*"
    }

    if ($existing) {
        Set-ItemProperty -Path $regPath -Name $existing.Name -Value $PolicyValue
        Write-Host "Updated policy entry $($existing.Name) for ${b}."
    } else {
        $usedNums = @($props.PSObject.Properties | Where-Object { $_.Name -match '^\d+$' } | ForEach-Object { [int]$_.Name })
        $nextNum = 1
        while ($usedNums -contains $nextNum) { $nextNum++ }
        New-ItemProperty -Path $regPath -Name "$nextNum" -Value $PolicyValue -PropertyType String -Force | Out-Null
        Write-Host "Installed policy entry $nextNum for ${b}."
    }
}

Write-Host ""
if ($Uninstall) {
    Write-Host "Done. Restart your browser to apply the removal."
} else {
    Write-Host "Done. Restart your browser (or open chrome://policy and click 'Reload policies')."
    Write-Host "Extension ID: $ExtId"
}
