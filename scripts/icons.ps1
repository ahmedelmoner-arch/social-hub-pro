Add-Type -AssemblyName System.Drawing
foreach ($size in 192,512) {
  $bitmap = [Drawing.Bitmap]::new($size,$size)
  $graphics = [Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.SmoothingMode = 'AntiAlias'
    $graphics.ScaleTransform($size / 192.0,$size / 192.0)
    $shape = [Drawing.Drawing2D.GraphicsPath]::new()
    $shape.AddArc(0,0,92,92,180,90)
    $shape.AddArc(100,0,92,92,270,90)
    $shape.AddArc(100,100,92,92,0,90)
    $shape.AddArc(0,100,92,92,90,90)
    $shape.CloseFigure()
    $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#6654e8'))
    $graphics.FillPath($brush,$shape)
    $pen = [Drawing.Pen]::new([Drawing.Color]::White,12)
    $pen.LineJoin = 'Round'
    $pen.StartCap = 'Round'
    $pen.EndCap = 'Round'
    $graphics.DrawPolygon($pen,@([Drawing.Point]::new(53,77),[Drawing.Point]::new(96,53),[Drawing.Point]::new(139,77),[Drawing.Point]::new(96,101)))
    foreach ($y in 99,122) {
      $graphics.DrawLines($pen,@([Drawing.Point]::new(53,$y),[Drawing.Point]::new(96,($y+24)),[Drawing.Point]::new(139,$y)))
    }
    $bitmap.Save((Join-Path $PSScriptRoot "../public/icon-$size.png"),[Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}
