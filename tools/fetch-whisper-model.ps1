[CmdletBinding()]
param([string]$Destination = '')

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $Destination) { $Destination = Join-Path $root 'models\whisper-small' }
$Destination = [IO.Path]::GetFullPath($Destination)
if (-not $Destination.StartsWith([IO.Path]::GetFullPath((Join-Path $root 'models')), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Destination must remain inside models/.'
}
$revision = '2d67713f236afa48a18992566e7647f6ca848e13'
$base = "https://huggingface.co/Xenova/whisper-small/resolve/$revision/"
$files = @(
    @{ Path='added_tokens.json'; Hash='ce949fe720c14311cb6c446e69cfe340dc669d7b006077a6feed6ae571dd7e88' },
    @{ Path='config.json'; Hash='5a6429d21d7a3379dd0861b74510f9f7076f32b563bffc9fcb072482d55ab3be' },
    @{ Path='generation_config.json'; Hash='0b7407a4e53a677f826e03c75d409e6f830663932bf43dda3b08c5efa2223279' },
    @{ Path='merges.txt'; Hash='2df2990a395e35e8dfbc7511e08c12d56018d8d04691e0133e5d63b21e154dc6' },
    @{ Path='normalizer.json'; Hash='bf1c507dc8724ca9cf9903640dacfb69dae2f00edee4f21ceba106a7392f26dd' },
    @{ Path='onnx/decoder_model_merged_quantized.onnx'; Hash='fcfc6100dc7339e7507e10f8b274350be7c4f8d8b575f0293f94cc0e156d6d24' },
    @{ Path='onnx/encoder_model_quantized.onnx'; Hash='969f5ac12974340386bf7a02ea6626003e5e2dee396ffc6ab0eec282bf55ba06' },
    @{ Path='preprocessor_config.json'; Hash='a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
    @{ Path='quant_config.json'; Hash='757dc2d96699ce44e209c63c79ee4d41758a4baff39de9c5bc59ad90de454e81' },
    @{ Path='quantize_config.json'; Hash='8d753d43dd1af715b29f7b471008e5161aca34deaadfa347d109b60a1d474d84' },
    @{ Path='special_tokens_map.json'; Hash='e67ae3a0aaa99abcd9f187138e12db1f65c16a14761c50ef10eef2c174a7a691' },
    @{ Path='tokenizer_config.json'; Hash='2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce' },
    @{ Path='tokenizer.json'; Hash='27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
    @{ Path='vocab.json'; Hash='50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a' }
)

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
foreach ($entry in $files) {
    $target = Join-Path $Destination ($entry.Path -replace '/', '\')
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    $temporary = $target + '.download'
    Invoke-WebRequest -Uri ($base + $entry.Path + '?download=true') -OutFile $temporary -UseBasicParsing
    $actual = (Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $entry.Hash) {
        Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue
        throw "SHA-256 verification failed for pinned model file: $($entry.Path)"
    }
    Move-Item -LiteralPath $temporary -Destination $target -Force
}
Write-Output ("Verified pinned Whisper model revision " + $revision)
