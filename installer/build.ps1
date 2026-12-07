param([string]$Version = "0.1.0")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
$sampleChanges = git status --porcelain -- sample_data
if ($LASTEXITCODE -ne 0) { throw "Could not verify the sample-data fixture." }
if ($sampleChanges) {
  throw "The checked-in sample-data fixture has local changes. Refusing to package unreviewed or company data."
}
New-Item -ItemType Directory -Force build,dist | Out-Null
Push-Location src
try {
  npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw "Nuxt build failed." }
} finally {
  Pop-Location
}
$options = @('--noconfirm','--windowed','--onedir','--name','Launcher','--workpath','build/pyinstaller','--distpath','dist','--specpath','build','--paths','src/importer','--add-data',"$PSScriptRoot\edition.txt;installer",'--hidden-import','defusedxml.ElementTree')
python -m PyInstaller @options installer/launcher.py
if ($LASTEXITCODE -ne 0) { throw "Launcher packaging failed." }
Copy-Item -Recurse sample_data dist/Launcher/sample_data -Force
Copy-Item -Recurse prompts dist/Launcher/prompts -Force
Copy-Item -Recurse -LiteralPath src/.output -Destination dist/Launcher/.output -Force
Copy-Item -Recurse -LiteralPath src/scripts -Destination dist/Launcher/scripts -Force
New-Item -ItemType Directory -Force dist/Launcher/server,dist/Launcher/node_modules | Out-Null
Copy-Item -Recurse -LiteralPath src/server/lib -Destination dist/Launcher/server/lib -Force
Copy-Item -Recurse -LiteralPath src/node_modules/zod,src/node_modules/bcryptjs -Destination dist/Launcher/node_modules -Force
Copy-Item -LiteralPath (Get-Command node.exe).Source -Destination dist/Launcher/node.exe -Force
$iscc = Join-Path ${env:ProgramFiles(x86)} "Inno Setup 6/ISCC.exe"
if (!(Test-Path $iscc)) { $iscc = "ISCC.exe" }
& $iscc "/DReleaseVersion=$Version" installer/setup.iss
if ($LASTEXITCODE -ne 0) { throw "Installer compilation failed." }
