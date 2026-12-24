# Makes a backup on the server and downloads it to this computer. Run it on your own Windows computer:
#
#   powershell -ExecutionPolicy Bypass -File deploy\get-backup.ps1 -Server pranav@1.2.3.4
#
# The file (database, photos and .env in one .tar) goes to Documents\KrushiSetu-Backups.
# It holds all the passwords (.env): keep it private. Older files there can be deleted by hand.
# Needs: the SSH key that logs you in to the server (the same as for "ssh pranav@1.2.3.4").

param(
  [Parameter(Mandatory = $true)][string]$Server,
  [string]$Folder = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'KrushiSetu-Backups'),
  [string]$Project = '/opt/krushisetu'
)

function Stop-WithError([string]$Message) {
  Write-Host "ERROR: $Message" -ForegroundColor Red
  exit 1
}

New-Item -ItemType Directory -Force -Path $Folder | Out-Null

Write-Host "==> Making the backup on the server (this can take a few minutes)" -ForegroundColor Green
$lines = @()
ssh $Server "cd $Project && bash deploy/local-backup.sh" | Tee-Object -Variable lines
if ($LASTEXITCODE -ne 0) { Stop-WithError 'The backup on the server failed (see above).' }

$saved = $lines | Select-String -Pattern '^Saved: (\S+)' | Select-Object -Last 1
if (-not $saved) { Stop-WithError "The server didn't say where it saved the backup." }
$remote = $saved.Matches[0].Groups[1].Value
$name = $remote.Split('/')[-1]
$target = Join-Path $Folder $name

Write-Host "==> Downloading $name" -ForegroundColor Green
scp "${Server}:$Project/$remote" "$target"
if ($LASTEXITCODE -ne 0) { Stop-WithError 'The download failed. Run it again.' }

# The same size as on the server, and Windows' own tar can read it.
$want = [long](ssh $Server "stat -c %s $Project/$remote")
$got = (Get-Item $target).Length
if ($want -ne $got) { Stop-WithError "The downloaded file is incomplete ($got of $want bytes). Run it again." }
tar -tf "$target" | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-WithError "The downloaded file can't be read. Run it again." }

$mb = [math]::Round($got / 1MB, 1)
Write-Host "==> Done: $target ($mb MB)" -ForegroundColor Green
Write-Host 'It holds all the passwords (.env): keep it private.'
