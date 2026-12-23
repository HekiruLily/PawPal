param(
    [ValidateSet('online', 'docker')]
    [string]$Database = 'online',
    [string]$FirebaseCredentialsFile = $env:GOOGLE_APPLICATION_CREDENTIALS,
    [switch]$Android,
    [switch]$SkipInstall,
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'PawPal-develop'
$runtime = Join-Path $root '.pawpal-runtime'
function Run([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed ($LASTEXITCODE)." }
}
function Setting([string]$Name, [string]$Value) {
    $path = Join-Path $backend '.env'
    $lines = @(Get-Content -LiteralPath $path)
    if ($lines -match "^$Name=") { $lines = $lines -replace "^$Name=.*", "$Name=$Value" }
    else { $lines += "$Name=$Value" }
    [IO.File]::WriteAllLines($path, [string[]]$lines, [Text.UTF8Encoding]::new($false))
}
foreach ($command in @('node', 'npm.cmd', 'java')) { $null = Get-Command $command -ErrorAction Stop }
$nodeVersion = [version]((& node -p 'process.versions.node').Trim())
if ($nodeVersion -lt [version]'22.11.0') { throw 'Install Node.js 22.11 or later.' }
if ($Database -eq 'docker') {
    $null = Get-Command docker -ErrorAction Stop
    Run 'docker' @('info', '--format', '{{.ServerVersion}}')
} else {
    $onlineFile = Join-Path $backend '.env.mysql-online'
    if (!(Test-Path -LiteralPath $onlineFile -PathType Leaf)) {
        throw 'Receive backend/.env.mysql-online privately from the database owner. Never commit this file.'
    }
    $onlineSettings = @{}
    foreach ($line in Get-Content -LiteralPath $onlineFile) {
        if ($line -match '^(PAWPAL_[A-Z_]+)=(.*)$') { $onlineSettings[$matches[1]] = $matches[2] }
    }
    foreach ($name in @('PAWPAL_DB_URL', 'PAWPAL_DB_USER', 'PAWPAL_DB_PASSWORD', 'PAWPAL_FIREBASE_BOOKING_SCOPE')) {
        if ([string]::IsNullOrWhiteSpace($onlineSettings[$name])) { throw "Missing $name in backend/.env.mysql-online." }
    }
    if ($onlineSettings['PAWPAL_DB_URL'] -notmatch '^jdbc:mysql://' -or
        $onlineSettings['PAWPAL_DB_URL'] -notmatch '[?&]sslMode=VERIFY_IDENTITY(&|$)' -or
        $onlineSettings['PAWPAL_DB_URL'] -notmatch '[?&]forceConnectionTimeZoneToSession=true(&|$)') {
        throw 'Use the shared JDBC URL with verified TLS and forceConnectionTimeZoneToSession=true.'
    }
    if ($onlineSettings['PAWPAL_FIREBASE_BOOKING_SCOPE'] -notmatch '^[A-Za-z0-9-]{1,64}$') {
        throw 'Keep the booking scope supplied with the shared database configuration.'
    }
    $onlineSettings = $null
}
$envFile = Join-Path $backend '.env'
if (!$FirebaseCredentialsFile -and (Test-Path $envFile)) {
    $entry = Get-Content $envFile | Where-Object { $_ -match '^PAWPAL_FIREBASE_CREDENTIALS_FILE=' } | Select-Object -First 1
    if ($entry) { $FirebaseCredentialsFile = ($entry -split '=', 2)[1] }
}
if (!$FirebaseCredentialsFile -or !(Test-Path -LiteralPath $FirebaseCredentialsFile -PathType Leaf)) {
    throw 'Supply -FirebaseCredentialsFile with a server service-account JSON path outside this repository.'
}
$key = Get-Content -Raw -LiteralPath $FirebaseCredentialsFile | ConvertFrom-Json
if ($key.type -ne 'service_account' -or $key.project_id -ne 'pawpal-e40a5') { throw 'Expected service account for pawpal-e40a5.' }
$key = $null
$maven = if (Get-Command mvn.cmd -ErrorAction SilentlyContinue) { 'mvn.cmd' } else { Join-Path $backend 'mvnw.cmd' }
if ($CheckOnly) { Write-Host "Prerequisites, $Database configuration and Firebase credential file checked. No services started."; return }
foreach ($port in @(8080, 8081)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw "Port $port is occupied. Stop the existing service first." }
}
New-Item -ItemType Directory -Force $runtime | Out-Null
if (!(Test-Path $envFile)) {
    if ($Database -eq 'docker') {
        $containers = & docker ps -a --filter 'name=^pawpal-local-mysql-1$' --format '{{.Names}}'
        if ($containers) { throw 'Existing PawPal MySQL found. Restore its backend/.env rather than generating different passwords.' }
    }
    Copy-Item (Join-Path $backend '.env.example') $envFile
    if ($Database -eq 'docker') {
        Setting 'MYSQL_PASSWORD' ([guid]::NewGuid().ToString('N'))
        Setting 'MYSQL_ROOT_PASSWORD' ([guid]::NewGuid().ToString('N'))
    }
}
Setting 'PAWPAL_FIREBASE_ENABLED' 'true'
Setting 'PAWPAL_FIREBASE_CREDENTIALS_FILE' ((Resolve-Path -LiteralPath $FirebaseCredentialsFile).Path.Replace('\', '/'))
if ($Database -eq 'docker') {
    $scope = Get-Content $envFile | Where-Object { $_ -match '^PAWPAL_FIREBASE_BOOKING_SCOPE=' }
    if (!$scope -or $scope -match '=(local-change-me)?$') { Setting 'PAWPAL_FIREBASE_BOOKING_SCOPE' ([guid]::NewGuid().ToString('N')) }
}
Push-Location $frontend
try { if (!$SkipInstall) { Run 'npm.cmd' @('ci') } } finally { Pop-Location }
Push-Location $backend
try {
    if ($Database -eq 'docker') { Run 'docker' @('compose', 'up', '-d', '--wait', 'mysql') }
    $env:JAVA_TOOL_OPTIONS = "$env:JAVA_TOOL_OPTIONS -Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8"
    Run $maven @('-DskipTests', 'package')
} finally { Pop-Location }
$jar = Get-ChildItem (Join-Path $backend 'target/*.jar') | Where-Object { $_.Name -notmatch 'original' } | Select-Object -First 1
if (!$jar) { throw 'Backend JAR was not created.' }
Copy-Item $jar.FullName (Join-Path $runtime 'backend.jar') -Force
$records = @()
try {
    # Keep the local online profile light while Metro and the emulator are running.
    $javaArgs = @('-Xmx512m')
    if ($Database -eq 'online') { $javaArgs = @('-Xmx360m', '-XX:TieredStopAtLevel=1') }
    $javaArgs += @('-jar', '../.pawpal-runtime/backend.jar', "--spring.profiles.active=$Database", '--server.address=127.0.0.1')
    $server = Start-Process java -WorkingDirectory $backend -ArgumentList $javaArgs -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'backend.log') -RedirectStandardError (Join-Path $runtime 'backend-error.log')
    $records += @{ pid = $server.Id; started = $server.StartTime.ToUniversalTime().ToString('o') }
    $metro = Start-Process node -WorkingDirectory $frontend -ArgumentList @('node_modules/react-native/cli.js', 'start', '--host', '127.0.0.1', '--max-workers', '1') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'metro.log') -RedirectStandardError (Join-Path $runtime 'metro-error.log')
    $records += @{ pid = $metro.Id; started = $metro.StartTime.ToUniversalTime().ToString('o') }
} finally { $records | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $runtime 'processes.json') }
Write-Host "Started local backend ($Database database) and Metro. Logs: $runtime. Use Stop-PawPal.ps1 to stop them."
if ($Android) {
    $sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
    $adb = Join-Path $sdkRoot 'platform-tools/adb.exe'
    Run $adb @('reverse', 'tcp:8080', 'tcp:8080')
    Run $adb @('reverse', 'tcp:8081', 'tcp:8081')
    Push-Location $frontend
    try { Run 'npm.cmd' @('run', 'android', '--', '--no-packager') } finally { Pop-Location }
}
