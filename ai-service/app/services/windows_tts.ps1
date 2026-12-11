param(
    [Parameter(Mandatory = $true)][string]$TextPath,
    [Parameter(Mandatory = $true)][string]$OutPath,
    [string]$Gender = 'Female',
    [int]$Rate = 0
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $voices = $synth.GetInstalledVoices() | Where-Object { $_.Enabled }
    $preferred = $voices | Where-Object { $_.VoiceInfo.Gender.ToString() -eq $Gender } | Select-Object -First 1
    if ($preferred) {
        $synth.SelectVoice($preferred.VoiceInfo.Name)
    }
    $synth.Rate = [Math]::Max(-4, [Math]::Min(4, $Rate))
    $synth.SetOutputToWaveFile($OutPath)
    $text = Get-Content -Raw -LiteralPath $TextPath -Encoding UTF8
    $synth.Speak($text)
} finally {
    $synth.Dispose()
}
