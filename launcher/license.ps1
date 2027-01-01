# Yaori (Windows): the one place that asks for and records this device's and this user's consent to Yaori's LICENSE (T305).
# Same as license.sh on Linux and macOS; license.cmd runs it. A record is a copy of the whole LICENSE with the time of the
# consent (with its time zone) after it, one file per consent, in the user's own folder (%LOCALAPPDATA%\Yaori, not the roaming
# profile and not the Yaori folder: the folder can be carried to another device or used by another user), under a folder named
# by a hash of this device's MachineGuid. No name or other personal information is written. The question is a window (it can be
# answered without a console), in the words of the screen language Akane Chat keeps (launcher\i18n; the Windows display language
# while none is saved: Words). Beside it, this Yaori folder keeps in
# launcher\data\license-consents.txt (data\ is never replaced by an update, and a backup copies it) one line per user: a hash of
# the user's SID and the SHA-256 of the record file agreed to. A start goes on only when this user's line is there, one of the
# user's records has that SHA-256 and that record holds the LICENSE as it is now; else it asks again (license.sh does the same).
#     license.cmd            asks when there is no record of the LICENSE as it is now
#     license.cmd node       the same, and Node.js (node-runtime.txt) is to be downloaded: its license is in the same window
#     license.cmd newer      the same, and a newer Node.js than the one in use is offered: it is in the same window, and can be left out
#     license.cmd check    asks nothing; exit 0 only when a record of the LICENSE as it is now is there
#     license.ps1 update   asks as with none, for the start after an update (launcher.js askAfterUpdate): no window to show is exit 5
# Exit codes: 0 agreed before (nothing asked), 3 agreed now (recorded), 4 (newer only) agreed now to Yaori's license and the newer
# Node.js not taken, 1 not agreed (refused or the window closed), 2 the record
# cannot be read or written, 5 (update only) no window could be shown (Yaori starts, and the next start-all asks).
param([string]$Mode = '')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$licenseFile = Join-Path (Split-Path -Parent $here) 'LICENSE'
$mark = 'Agreed at: '
$utf8 = New-Object System.Text.UTF8Encoding($false)

function UserFolder {
    if ($env:YAORI_USER_DATA) { return $env:YAORI_USER_DATA }
    return (Join-Path $env:LOCALAPPDATA 'Yaori')
}

function DeviceKey {
    $id = $env:YAORI_DEVICE_ID
    if (-not $id) { try { $id = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Cryptography' -Name MachineGuid).MachineGuid } catch { $id = $env:COMPUTERNAME } }
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $hash = $sha.ComputeHash($utf8.GetBytes([string]$id))
    return (($hash | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 16)
}

$records = Join-Path (Join-Path (UserFolder) 'license') (DeviceKey)
$consents = Join-Path $here 'data\license-consents.txt'

# The SHA-256 of bytes (hex).
function Sha256Hex([byte[]]$bytes) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    return (($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') }) -join '')
}
# This user's SID (YAORI_USER_ID in the tests) as a hash: the user's line in the consents of this Yaori folder.
function UserKey {
    $id = $env:YAORI_USER_ID
    if (-not $id) { $id = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value }
    return (Sha256Hex ($utf8.GetBytes([string]$id)))
}
# The SHA-256 of the record this user agreed to in this Yaori folder (null: none).
function ConsentHash {
    if (-not (Test-Path -LiteralPath $consents)) { return $null }
    $key = UserKey
    $line = [System.IO.File]::ReadAllLines($consents, $utf8) | Where-Object { $_.StartsWith($key + ' ') } | Select-Object -Last 1
    if (-not $line) { return $null }
    return $line.Substring($key.Length + 1).Trim()
}

function AgreedBefore([byte[]]$license) {
    $hash = ConsentHash
    if (-not $hash) { return $false }
    if (-not (Test-Path -LiteralPath $records)) { return $false }
    $markBytes = $utf8.GetBytes("`n`n" + $mark)
    foreach ($record in Get-ChildItem -LiteralPath $records -Filter 'agreed-*.txt' -File) {
        $bytes = [System.IO.File]::ReadAllBytes($record.FullName)
        if ((Sha256Hex $bytes) -ne $hash) { continue }
        $script:agreedBefore = $true # T305: this user agreed here to a LICENSE: one not this text is a changed one (the window says so)
        if ($bytes.Length -lt $license.Length + $markBytes.Length) { continue }
        $same = $true
        for ($i = 0; $i -lt $license.Length; $i++) { if ($bytes[$i] -ne $license[$i]) { $same = $false; break } }
        if (-not $same) { continue }
        for ($i = 0; $i -lt $markBytes.Length; $i++) { if ($bytes[$license.Length + $i] -ne $markBytes[$i]) { $same = $false; break } }
        if ($same) { return $true }
    }
    return $false
}

function NowWithZone {
    $now = Get-Date
    $offset = $now.ToString('zzz')
    $zone = [System.TimeZoneInfo]::Local
    $name = if ($zone.IsDaylightSavingTime($now)) { $zone.DaylightName } else { $zone.StandardName }
    return $now.ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $offset + ' (' + $name + ')'
}

function RecordConsent([byte[]]$license) {
    $file = Join-Path $records ('agreed-' + (Get-Date).ToString('yyyyMMdd-HHmmss') + '-' + $PID + '.txt')
    $tail = $utf8.GetBytes("`n`n" + $mark + (NowWithZone) + "`n")
    $all = New-Object byte[] ($license.Length + $tail.Length)
    [System.Array]::Copy($license, 0, $all, 0, $license.Length)
    [System.Array]::Copy($tail, 0, $all, $license.Length, $tail.Length)
    [System.IO.File]::WriteAllBytes($file + '.part', $all)
    Move-Item -LiteralPath ($file + '.part') -Destination $file
    # this user's line in this Yaori folder (the others' kept), written whole and moved over (a start at the same time leaves a whole file)
    $key = UserKey
    $lines = @()
    if (Test-Path -LiteralPath $consents) { $lines = @([System.IO.File]::ReadAllLines($consents, $utf8) | Where-Object { -not $_.StartsWith($key + ' ') }) }
    $lines += ($key + ' ' + (Sha256Hex $all))
    $part = $consents + '.' + $PID + '.part'
    [System.IO.File]::WriteAllText($part, (($lines -join "`n") + "`n"), $utf8)
    Move-Item -LiteralPath $part -Destination $consents -Force
    Write-Output "Your consent is recorded in $file"
}

# T330: the screen language Akane Chat keeps (servers\akane-chat\config\settings.json ui.locale; "auto": ui.autoLocale, the one it
# took from the browser), as starting-window.js savedUiLanguage reads it; $null while none is saved (no settings file yet, or "auto"
# before any page was opened). Settings that cannot be read are an error (R10).
function SavedLanguage {
    $file = Join-Path (Split-Path -Parent $here) 'servers\akane-chat\config\settings.json'
    if (-not (Test-Path -LiteralPath $file)) { return $null }
    $ui = ([System.IO.File]::ReadAllText($file, $utf8) | ConvertFrom-Json).ui
    if ($null -eq $ui -or $ui.locale -isnot [string] -or -not $ui.locale) { throw "$file ui.locale is not a language or `"auto`"" }
    if ($ui.locale -ne 'auto') { return $ui.locale }
    if ($ui.autoLocale -isnot [string]) { throw "$file ui.autoLocale is not a string" }
    if ($ui.autoLocale) { return $ui.autoLocale }
    return $null
}

# T330: the words of a UI language the user added (Akane Chat's data\ui-languages\<code>: language.json, and the Launcher's words
# translated with the other bundles) over the English ones, as starting-window.js addedLanguage; $null when $code is none (a
# language of the product is none: its words are the product's).
function AddedWords([string]$code, $english) {
    if ($code -notmatch '^[A-Za-z0-9-]{2,20}$' -or (Test-Path -LiteralPath (Join-Path $here ('i18n\' + $code + '.json')))) { return $null }
    $folder = Join-Path (Split-Path -Parent $here) ('servers\akane-chat\data\ui-languages\' + $code)
    $about = Join-Path $folder 'language.json'
    if (-not (Test-Path -LiteralPath $about)) { return $null }
    $language = [System.IO.File]::ReadAllText($about, $utf8) | ConvertFrom-Json
    if ($language.code -cne $code -or @('ltr', 'rtl') -notcontains $language.dir) { throw "$about is not a UI language (code, name, dir)" }
    $script:rightToLeft = ($language.dir -eq 'rtl')
    $script:language = $code
    $words = New-Object PSObject
    $file = Join-Path $folder ('launcher\i18n\' + $code + '.json')
    $own = if (Test-Path -LiteralPath $file) { ([System.IO.File]::ReadAllText($file, $utf8) | ConvertFrom-Json).license } else { $null }
    foreach ($word in $english.PSObject.Properties) {
        $translated = if ($null -ne $own) { $own.($word.Name) } else { $null }
        $text = if ($translated -is [string] -and $translated) { $translated } else { $word.Value }
        $words | Add-Member -NotePropertyName $word.Name -NotePropertyValue $text
    }
    return $words
}

# The words of the window. T330: in the screen language Akane Chat keeps (SavedLanguage), one the user added too; only while none is
# saved (the first start) in the Windows display language. Among the product's languages the closest (ja-JP -> ja, zh-CN -> zh-Hans,
# zh-TW / zh-HK -> zh-TW), else English.
function Words {
    $saved = SavedLanguage
    $english = ([System.IO.File]::ReadAllText((Join-Path $here 'i18n\en.json'), $utf8) | ConvertFrom-Json).license
    if ($saved) { $added = AddedWords $saved $english; if ($null -ne $added) { return $added } }
    $name = if ($saved) { $saved } else { (Get-UICulture).Name }
    $candidates = @($name, ($name -split '-')[0])
    if ($name -match '^zh-(CN|SG|Hans)') { $candidates = @('zh-Hans') } elseif ($name -match '^zh') { $candidates = @('zh-TW') }
    foreach ($candidate in $candidates) {
        $file = Join-Path $here ('i18n\' + $candidate + '.json')
        if (Test-Path -LiteralPath $file) { $script:language = $candidate; return ([System.IO.File]::ReadAllText($file, $utf8) | ConvertFrom-Json).license }
    }
    $script:language = 'en'
    return $english
}

# $node: the words of the Node.js to be downloaded ('' for none); $skip: those of the box that leaves it out (T323; '' for none).
# The answer: 'agree', 'agree-skip' (the box is checked) or 'refuse'.
function Ask([string]$licenseText, [string]$node, [string]$skip, $words) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $w = $words
    $form = New-Object System.Windows.Forms.Form
    # a small screen (or large text): the window fits the screen's working area; the text box gives up its height, the buttons stay
    $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $form.Text = $w.title; $form.Width = [Math]::Min(820, $area.Width - 20); $form.Height = [Math]::Min(680, $area.Height - 20); $form.StartPosition = 'CenterScreen'; $form.TopMost = $true
    $wrap = New-Object System.Drawing.Size(($form.ClientSize.Width - 50), 0)
    $form.Font = New-Object System.Drawing.Font('Segoe UI', 10)
    if ($script:rightToLeft -or @('ar', 'fa', 'he', 'ur') -contains $script:language) { $form.RightToLeft = 'Yes'; $form.RightToLeftLayout = $true } # right-to-left words, as the screens show them
    $layout = New-Object System.Windows.Forms.TableLayoutPanel
    $layout.Dock = 'Fill'; $layout.Padding = New-Object System.Windows.Forms.Padding(16); $layout.ColumnCount = 1
    $form.Controls.Add($layout)
    $intro = New-Object System.Windows.Forms.Label
    $intro.Text = if ($script:agreedBefore) { $w.changed + "`n" + $w.intro } else { $w.intro }; $intro.AutoSize = $true; $intro.MaximumSize = $wrap
    $layout.Controls.Add($intro)
    $fees = New-Object System.Windows.Forms.Label # T351: the fees of the AI services, in the screen's language (the LICENSE is in English and Japanese)
    $fees.Text = $w.fees; $fees.AutoSize = $true; $fees.MaximumSize = $wrap
    $layout.Controls.Add($fees)
    $box = New-Object System.Windows.Forms.TextBox
    $box.Multiline = $true; $box.ReadOnly = $true; $box.ScrollBars = 'Vertical'; $box.Dock = 'Fill'; $box.BackColor = [System.Drawing.Color]::White
    $box.Text = $licenseText -replace "`r?`n", "`r`n"
    $layout.Controls.Add($box)
    $layout.RowStyles.Add((New-Object System.Windows.Forms.RowStyle('AutoSize'))) | Out-Null
    $layout.RowStyles.Add((New-Object System.Windows.Forms.RowStyle('AutoSize'))) | Out-Null
    $layout.RowStyles.Add((New-Object System.Windows.Forms.RowStyle('Percent', 100))) | Out-Null
    if ($node) {
        $version = $env:YAORI_NODE_VERSION; $url = $env:YAORI_NODE_LICENSE # node.cmd version (license.cmd), the one place on Windows
        $nodeText = New-Object System.Windows.Forms.LinkLabel
        $nodeText.Text = ($node -replace '\{version\}', $version) + ' ' + $url
        $nodeText.AutoSize = $true; $nodeText.MaximumSize = $wrap
        $nodeText.LinkArea = New-Object System.Windows.Forms.LinkArea(($nodeText.Text.Length - $url.Length), $url.Length)
        $nodeText.add_LinkClicked({ Start-Process $url })
        $layout.Controls.Add($nodeText)
    }
    $skipBox = New-Object System.Windows.Forms.CheckBox
    if ($skip) {
        $skipBox.Text = $skip; $skipBox.AutoSize = $true
        $layout.Controls.Add($skipBox)
    }
    $buttons = New-Object System.Windows.Forms.FlowLayoutPanel
    $buttons.FlowDirection = 'RightToLeft'; $buttons.AutoSize = $true; $buttons.Dock = 'Fill'
    $agree = New-Object System.Windows.Forms.Button
    $agree.Text = $w.agree; $agree.AutoSize = $true; $agree.DialogResult = 'OK'
    $refuse = New-Object System.Windows.Forms.Button
    $refuse.Text = $w.refuse; $refuse.AutoSize = $true; $refuse.DialogResult = 'Cancel'
    $buttons.Controls.Add($agree); $buttons.Controls.Add($refuse)
    $note = New-Object System.Windows.Forms.Label
    $note.Text = $w.note; $note.AutoSize = $true; $note.MaximumSize = New-Object System.Drawing.Size([Math]::Max(200, $wrap.Width - 280), 0)
    $buttons.Controls.Add($note)
    $layout.Controls.Add($buttons)
    $form.AcceptButton = $agree; $form.CancelButton = $refuse
    if ($form.ShowDialog() -ne 'OK') { return 'refuse' } # closed by its [X] or Alt+F4: Cancel, not agreed
    if ($skipBox.Checked) { return 'agree-skip' }
    return 'agree'
}

if (-not (Test-Path -LiteralPath $licenseFile)) { [Console]::Error.WriteLine("ERROR: Yaori's LICENSE was not found: $licenseFile"); exit 2 }
$license = [System.IO.File]::ReadAllBytes($licenseFile)
try { if (AgreedBefore $license) { exit 0 } } catch { [Console]::Error.WriteLine("ERROR: the records of your consent cannot be read ($records): $($_.Exception.Message)"); exit 2 }
if ($Mode -eq 'check') { exit 1 }
try { New-Item -ItemType Directory -Force -Path $records | Out-Null; New-Item -ItemType Directory -Force -Path (Split-Path -Parent $consents) | Out-Null } catch {
    [Console]::Error.WriteLine("ERROR: Yaori cannot write the record of your consent to $records. Make that folder writable and run start-all again."); exit 2
}
# no desktop to show the window on (a service, a remote shell): said, nothing recorded
$noWindow = "Yaori needs your consent to its license, and its window cannot be shown here. Run start-all.cmd on the desktop."
$noWindowExit = if ($Mode -eq 'update') { 5 } else { 1 } # T305: an update's start goes on without the window, start-all's does not
if (-not [Environment]::UserInteractive) { [Console]::Error.WriteLine($noWindow); exit $noWindowExit }
# T330: the window's words, read before it is shown: Akane Chat's settings or a UI language the user added that cannot be read are said as such (R10)
try { $words = Words } catch { [Console]::Error.WriteLine("ERROR: the language of the license window cannot be read: $($_.Exception.Message)"); exit 2 }
$node = ''; $skip = ''
if ($Mode -eq 'node') { $node = $words.node }
if ($Mode -eq 'newer') { $node = $words.nodeNewer; $skip = $words.nodeSkip }
try { $answer = Ask ($utf8.GetString($license)) $node $skip $words } catch { [Console]::Error.WriteLine("$noWindow ($($_.Exception.Message))"); exit $noWindowExit }
if ($answer -eq 'refuse') {
    [Console]::Error.WriteLine('You did not agree, so Yaori does not start. No consent was recorded.'); exit 1
}
try { RecordConsent $license } catch { [Console]::Error.WriteLine("ERROR: Yaori cannot write the record of your consent to ${records}: $($_.Exception.Message)"); exit 2 }
if ($answer -eq 'agree-skip') { exit 4 }
exit 3
