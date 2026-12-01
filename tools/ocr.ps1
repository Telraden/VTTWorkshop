# Распознавание текста встроенным OCR Windows (русский): каждая картинка папки -> строка текста.
# Запуск: powershell -ExecutionPolicy Bypass -File tools/ocr.ps1 <папка> <файл.json>
# Нужен для tools/kits-import.py: заголовки разделов наборов (текст и положение строк) читаются с листов.
# Результат: { "<имя файла>": [ { "t": текст строки, "x", "y", "w", "h": рамка строки в пикселях картинки } ] }
param([string]$Dir, [string]$Out)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) {
  $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op))
  $task.Wait() | Out-Null
  $task.Result
}
$lang = [Windows.Globalization.Language]::new('ru')
$eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
$res = [ordered]@{}
foreach ($f in Get-ChildItem $Dir -File -Filter *.png | Sort-Object Name) {
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f.FullName)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $r = Await ($eng.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
  $res[$f.BaseName] = @($r.Lines | ForEach-Object {
      $W = $_.Words | ForEach-Object { $_.BoundingRect }
      $x0 = ($W | Measure-Object -Property X -Minimum).Minimum
      $y0 = ($W | Measure-Object -Property Y -Minimum).Minimum
      $x1 = ($W | ForEach-Object { $_.X + $_.Width } | Measure-Object -Maximum).Maximum
      $y1 = ($W | ForEach-Object { $_.Y + $_.Height } | Measure-Object -Maximum).Maximum
      $ws = @($_.Words | ForEach-Object { [ordered]@{ t = $_.Text; x = [int]$_.BoundingRect.X; y = [int]$_.BoundingRect.Y; w = [int]$_.BoundingRect.Width; h = [int]$_.BoundingRect.Height } })
      [ordered]@{ t = $_.Text; x = [int]$x0; y = [int]$y0; w = [int]($x1 - $x0); h = [int]($y1 - $y0); words = $ws }
    })
  $stream.Dispose()
}
$json = $res | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($Out, $json, (New-Object System.Text.UTF8Encoding $false))
