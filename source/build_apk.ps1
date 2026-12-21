# Builds "LeasePad v<version>.apk" in the folder above.
# Needs the tools in %USERPROFILE%\AndroidBuild (JDK 17, Gradle 8.7, Android SDK 34): see ..\README.md.
$ErrorActionPreference = "Stop"
$tools = Join-Path $env:USERPROFILE "AndroidBuild"
$env:JAVA_HOME = "$tools\jdk"
$env:ANDROID_HOME = "$tools\sdk"
$env:PATH = "$tools\jdk\bin;$env:PATH"
$here = $PSScriptRoot
$keys = Join-Path (Split-Path $here) "keys"

if (-not (Test-Path "$keys\keystore.properties")) {
    New-Item -ItemType Directory -Force $keys | Out-Null
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    $pw = [Convert]::ToBase64String($bytes) -replace '[+/=]', 'x'
    & keytool -genkeypair -v -keystore "$keys\leasepad.jks" -alias leasepad -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $pw -keypass $pw -dname "CN=Oakridge Housing, O=Oakridge Housing, C=GB" 2>&1 | Select-Object -Last 1
    "storeFile=leasepad.jks`nstorePassword=$pw`nkeyAlias=leasepad`nkeyPassword=$pw" | Set-Content "$keys\keystore.properties" -Encoding ascii
}

# Gradle's project cache stays outside OneDrive as well
& "$tools\gradle\bin\gradle.bat" -p $here --no-daemon --console=plain --project-cache-dir "$tools\out\gradle-cache" assembleRelease
if ($LASTEXITCODE -ne 0) { throw "Build failed" }

$apk = Join-Path $tools "out\leasepad\app\outputs\apk\release\app-release.apk"
# The file is named from versionName in app\build.gradle, e.g. "LeasePad v1.1.apk"
$version = [regex]::Match((Get-Content -Raw "$here\app\build.gradle"), 'versionName\s+"([^"]+)"').Groups[1].Value
if (-not $version) { throw "versionName not found in app\build.gradle" }
$appFolder = Split-Path $here
$dest = Join-Path $appFolder "LeasePad v$version.apk"
Copy-Item $apk $dest -Force
# Only the newest APK stays in the main folder: older versions go to Archive
$archive = Join-Path $appFolder "Archive"
Get-ChildItem -LiteralPath $appFolder -Filter "*.apk" | Where-Object { $_.FullName -ne $dest } | ForEach-Object {
    New-Item -ItemType Directory -Force $archive | Out-Null
    Move-Item -LiteralPath $_.FullName -Destination $archive -Force
    Write-Output "Archived: $($_.Name)"
}
Write-Output "Built: $dest"
