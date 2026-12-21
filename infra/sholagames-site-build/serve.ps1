# Shows ../sholagames-site at http://localhost:8090/ to look at it before it goes live. Only this computer can open it.
# The ad and statistics scripts are left out of what it serves, so a test is never counted as a visit.
param([int]$Port = 8090)
$root = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) 'sholagames-site'
$utf8 = New-Object Text.UTF8Encoding($false)
$types = @{ '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.webp' = 'image/webp'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon'; '.woff2' = 'font/woff2'; '.txt' = 'text/plain; charset=utf-8'; '.xml' = 'application/xml' }
$l = New-Object Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Output "Serving $root at http://localhost:$Port/"
while ($l.IsListening) {
  $c = $l.GetContext()
  try {
    $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath)
    if ($p.EndsWith('/')) { $p += 'index.html' }
    $f = [IO.Path]::GetFullPath((Join-Path $root $p.TrimStart('/')))
    if (-not $f.StartsWith($root) -or -not (Test-Path $f -PathType Leaf)) {
      $c.Response.StatusCode = 404
      $b = $utf8.GetBytes("Not found: $p")
      Write-Output "404 $p"
    } else {
      $ext = [IO.Path]::GetExtension($f).ToLower()
      $b = [IO.File]::ReadAllBytes($f)
      if ($ext -eq '.html') {
        $b = $utf8.GetBytes([regex]::Replace($utf8.GetString($b), '(?s)<script (async|defer) src="https://[^"]+".*?</script>\s*', ''))
      }
      $c.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $c.Response.Headers.Add('Cache-Control', 'no-store')
    }
    $c.Response.ContentLength64 = $b.Length
    if ($c.Request.HttpMethod -ne 'HEAD') { $c.Response.OutputStream.Write($b, 0, $b.Length) }
  } catch { Write-Output "error: $($_.Exception.Message)" } finally { try { $c.Response.Close() } catch { } }
}
