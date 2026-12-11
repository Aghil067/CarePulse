$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$arch = node -p 'process.arch'
$compiler = Join-Path $PSScriptRoot "node_modules\@esbuild\win32-$arch\esbuild.exe"
if (!(Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'Install frontend dependencies with npm ci before building.'
}

$build = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Path $build -Force | Out-Null
$defineNodeEnv = if ($PSVersionTable.PSVersion.Major -ge 7) {
    '--define:process.env.NODE_ENV="production"'
} else {
    '--define:process.env.NODE_ENV=\"production\"'
}
& $compiler src/main.jsx --bundle --minify --format=esm --jsx=automatic $defineNodeEnv --outfile=dist/carepulse.js
if ($LASTEXITCODE -ne 0) { throw 'Frontend compilation failed.' }

$html = (Get-Content -Raw -LiteralPath 'index.html').Replace('/src/main.jsx', '/carepulse.js')
$html = $html.Replace('</head>', '<link rel="stylesheet" href="/carepulse.css" /></head>')
Set-Content -LiteralPath (Join-Path $build 'index.html') -Value $html -Encoding utf8
