param(
    [Parameter(Mandatory=$true)][ValidateSet('list','transcribe')][string]$Action,
    [string]$AudioPath
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$recognizer = [System.Speech.Recognition.SpeechRecognitionEngine]::new()
try {
    $engine = $recognizer.RecognizerInfo
    if ($engine.Culture.TwoLetterISOLanguageName -ne 'en') {
        throw 'English offline dictation is unavailable.'
    }
    $recognizer.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    if ($Action -eq 'list') {
        @{ language = $engine.Culture.Name; engine = $engine.Description } | ConvertTo-Json -Compress
        return
    }
    $recognizer.SetInputToWaveFile($AudioPath)
    $segments = @()
    while ($null -ne ($result = $recognizer.Recognize())) {
        if ($result.Text -and $result.Audio) {
            $start = $result.Audio.AudioPosition.TotalSeconds
            $segments += @{
                text = $result.Text
                start = [Math]::Round($start, 2)
                end = [Math]::Round($start + $result.Audio.Duration.TotalSeconds, 2)
                review = ($result.Confidence -lt 0.65)
            }
        }
    }
    @{ segments = $segments; engine = $engine.Description } | ConvertTo-Json -Depth 5 -Compress
} finally {
    $recognizer.Dispose()
}
