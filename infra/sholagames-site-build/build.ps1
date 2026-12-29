# Builds the pages of sholagames.com into ../sholagames-site (the folder that is copied to the server).
# Run:  powershell -ExecutionPolicy Bypass -File infra/sholagames-site-build/build.ps1
# Sources: pages/*.html (a "title: / desc:" head, then "---", then the page's body) and games.txt (one block a game).
# This file is ASCII on purpose: Windows PowerShell 5.1 reads a script without a BOM in the system's own code page.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path (Split-Path -Parent $here) 'sholagames-site'
$utf8 = New-Object Text.UTF8Encoding($false)
$origin = 'https://sholagames.com'
# Cloudflare and browsers keep site.css for hours: its address changes when its content does, so new pages never get the old style.
$cssMark = (Get-FileHash (Join-Path $out 'site.css') -Algorithm SHA256).Hash.Substring(0, 8).ToLower()
$play = 'https://play.sholagames.com/'
$dot = [string][char]0xB7
$copy = [string][char]0xA9

$groups = [ordered]@{
  puzzle  = @('Puzzles and words', 'No hurry, mostly. These are for when you want to think a little: blocks, jewels, chess, words, numbers and one very full car park.')
  reflex  = @('Quick reflexes', 'Short runs and fast thumbs. Most of these end with one mistake, and most of them make you want one more try.')
  physics = @('Fall, roll and swing', 'Games where the fun is in how things move: a jar of blobs, a bouncy jeep, a rope and a falling drop of water.')
  sport   = @('Sports', 'A short round, a frame, a shoot-out or a match, all with one or two thumbs.')
  plan    = @('Plan and build', 'Spend well, build in the right place, and be ready for what comes next.')
}

function Esc([string]$s) { $s.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;') }
function Rich([string]$s) { [regex]::Replace((Esc $s), '\*\*(.+?)\*\*', '<strong>$1</strong>') }
function JsonText([string]$s) { $s.Replace('\', '\\').Replace('"', '\"') }

function Read-Games {
  $games = New-Object System.Collections.ArrayList
  $g = $null
  foreach ($line in ([IO.File]::ReadAllText((Join-Path $here 'games.txt'), $utf8) -split "\r?\n")) {
    if ($line -match '^=== (\w+) \| (\w+) \| (.+)$') {
      $g = @{ id = $Matches[1]; group = $Matches[2]; title = $Matches[3].Trim(); facts = @(); body = @(); inBody = $false }
      if (-not $groups.Contains($g.group)) { throw "Unknown group in games.txt: $($g.group)" }
      [void]$games.Add($g)
      continue
    }
    if ($null -eq $g -or $line -eq '') { continue }
    if ($line.StartsWith('## ')) { $g.inBody = $true }
    if ($g.inBody) { $g.body += $line; continue }
    if ($line -match '^fact: (.+?) \| (.+)$') { $g.facts += , @($Matches[1], $Matches[2]); continue }
    if ($line -match '^(short|desc|alt|lead|more): (.+)$') { $g[$Matches[1]] = $Matches[2]; continue }
    throw "games.txt, $($g.id): a line I can't read: $line"
  }
  foreach ($x in $games) {
    foreach ($k in 'short', 'desc', 'alt', 'lead', 'more') { if (-not $x[$k]) { throw "games.txt, $($x.id): '$k' is missing" } }
    if (-not (Test-Path (Join-Path $out "img\$($x.id).webp"))) { throw "No picture for $($x.id)" }
  }
  $games
}

function Body-Html($lines) {
  $sb = New-Object Text.StringBuilder
  $list = $false
  foreach ($l in $lines) {
    $item = $l.StartsWith('- ')
    if ($item -and -not $list) { [void]$sb.AppendLine('      <ul class="list">'); $list = $true }
    if (-not $item -and $list) { [void]$sb.AppendLine('      </ul>'); $list = $false }
    if ($item) { [void]$sb.AppendLine('        <li>' + (Rich $l.Substring(2)) + '</li>') }
    elseif ($l.StartsWith('## ')) { [void]$sb.AppendLine('      <h2>' + (Rich $l.Substring(3)) + '</h2>') }
    else { [void]$sb.AppendLine('      <p>' + (Rich $l) + '</p>') }
  }
  if ($list) { [void]$sb.AppendLine('      </ul>') }
  $sb.ToString()
}

function Cards($ids, [string]$cls) {
  $sb = New-Object Text.StringBuilder
  [void]$sb.AppendLine("<ul class=`"cards $cls`">")
  foreach ($id in $ids) {
    $g = $byId[$id]
    if ($null -eq $g) { throw "No game called $id" }
    [void]$sb.AppendLine("      <li><a href=`"/games/$id.html`"><img src=`"/img/$id.webp`" width=`"480`" height=`"854`" loading=`"lazy`" alt=`"`"><b>$(Esc $g.title)</b><span>$(Esc $g.short)</span></a></li>")
  }
  [void]$sb.Append('    </ul>')
  $sb.ToString()
}

function Nav-Html($items, [string]$path, [string]$label) {
  $li = foreach ($i in $items) {
    $here = if ($path -eq $i[0]) { ' aria-current="page"' } else { '' }
    "<li><a href=`"$($i[0])`"$here>$($i[1])</a></li>"
  }
  "<nav aria-label=`"$label`"><ul>$($li -join '')</ul></nav>"
}

$top = @(@('/games/', 'Games'), @('/about.html', 'About'), @('/contact.html', 'Contact'))
$foot = @(@('/games/', 'Games'), @('/about.html', 'About'), @('/privacy.html', 'Privacy'), @('/terms.html', 'Terms'), @('/contact.html', 'Contact'))
$written = New-Object System.Collections.ArrayList

function Write-Page([string]$path, [string]$title, [string]$desc, [string]$body, [string]$image, [bool]$wide, [string]$ld) {
  $file = if ($path.EndsWith('/')) { $path + 'index.html' } else { $path }
  $full = if ($title -like '*Shola Games*') { $title } else { "$title $dot Shola Games" }
  $cls = if ($wide) { ' class="wide"' } else { '' }
  $extra = if ($ld) { "`n<script type=`"application/ld+json`">$ld</script>" } else { '' }
  $html = @"
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>$(Esc $full)</title>
<meta name="description" content="$(Esc $desc)">
<link rel="canonical" href="$origin$path">
<meta name="theme-color" content="#0E0A14">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Shola Games">
<meta property="og:title" content="$(Esc $title)">
<meta property="og:description" content="$(Esc $desc)">
<meta property="og:url" content="$origin$path">
<meta property="og:image" content="$origin/img/$image.webp">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="stylesheet" href="/site.css?v=$cssMark">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5658004124209467"
     crossorigin="anonymous"></script>
<script defer src="https://analytics.sholagames.com/script.js" data-website-id="af018e43-8b14-403b-8b13-9f7a57d23d8a"></script>$extra
</head>
<body>
<header class="bar">
  <a class="brand" href="/">Shola Games</a>
  $(Nav-Html $top $path 'Site')
</header>
<main$cls>
$($body.TrimEnd())
</main>
<footer>
  <div class="bar">
    <span>$copy 2026 Shola Games $dot Senegal</span>
    $(Nav-Html $foot $path 'Footer')
  </div>
</footer>
</body>
</html>
"@
  $target = Join-Path $out ($file.TrimStart('/').Replace('/', '\'))
  New-Item -ItemType Directory -Force (Split-Path -Parent $target) | Out-Null
  [IO.File]::WriteAllText($target, ($html -replace "\r\n", "`n") + "`n", $utf8)
  [void]$written.Add($path)
}

$games = @(Read-Games)
$byId = @{}
foreach ($g in $games) { $byId[$g.id] = $g }

# The pages written by hand
foreach ($f in (Get-ChildItem (Join-Path $here 'pages') -Filter *.html | Sort-Object Name)) {
  $text = [IO.File]::ReadAllText($f.FullName, $utf8) -replace "\r\n", "`n"
  $cut = $text.IndexOf("`n---`n")
  if ($cut -lt 0) { throw "$($f.Name) has no --- line" }
  $head = @{}
  foreach ($l in ($text.Substring(0, $cut) -split "`n")) { if ($l -match '^(\w+): (.+)$') { $head[$Matches[1]] = $Matches[2] } }
  $body = [regex]::Replace($text.Substring($cut + 5), '\{\{cards:([\w,]+)\}\}', { param($m) Cards ($m.Groups[1].Value -split ',') 'six' })
  $path = if ($f.Name -eq 'index.html') { '/' } else { "/$($f.Name)" }
  Write-Page $path $head.title $head.desc $body 'hillclimber' ($head.wide -eq 'yes') ''
}

# The list of games
$sb = New-Object Text.StringBuilder
[void]$sb.AppendLine('  <h1>Our game guides</h1>')
[void]$sb.AppendLine("  <p class=`"lead`">Swipe And Play has more than 80 games. These are $($games.Count) we like a lot, each with its rules, its scoring and a few tips from the people who made it.</p>")
[void]$sb.AppendLine('  <h2>Not sure where to start?</h2>')
[void]$sb.AppendLine('  <ul class="list">')
[void]$sb.AppendLine('    <li><strong>You have one minute:</strong> <a href="/games/stacktower.html">Stack Tower</a>. One tap a stone, and you will know at once if it was a good one.</li>')
[void]$sb.AppendLine('    <li><strong>You want to relax:</strong> <a href="/games/meldrop.html">Meldrop</a>. No clock, just a jar of smiling blobs.</li>')
[void]$sb.AppendLine('    <li><strong>You want to think:</strong> <a href="/games/numberplace.html">Number Place</a> or <a href="/games/fiveletters.html">Five Letters</a>.</li>')
[void]$sb.AppendLine('    <li><strong>You want a challenge:</strong> <a href="/games/beatcube.html">Beat Cube</a>. Put your sound on for this one.</li>')
[void]$sb.AppendLine('  </ul>')
foreach ($key in $groups.Keys) {
  $ids = @($games | Where-Object { $_.group -eq $key } | ForEach-Object { $_.id })
  $cls = if ($ids.Count % 6 -eq 0) { 'six' } else { 'four' }
  [void]$sb.AppendLine("  <section>`n    <h2 id=`"$key`">$($groups[$key][0])</h2>`n    <p>$($groups[$key][1])</p>`n    $(Cards $ids $cls)`n  </section>")
}
Write-Page '/games/' 'Game guides: rules, scoring and tips' "Guides to $($games.Count) games in Swipe And Play: puzzles, runners, physics games, sports and strategy, with rules, scoring and tips for each." $sb.ToString() 'crownswap' $true ''

# One page a game
foreach ($g in $games) {
  $facts = ($g.facts | ForEach-Object { "        <div><dt>$(Esc $_[0])</dt><dd>$(Esc $_[1])</dd></div>" }) -join "`n"
  $body = @"
  <p class="crumb"><a href="/games/#$($g.group)">$($groups[$g.group][0])</a></p>
  <div class="game">
    <div class="intro">
      <h1>$(Esc $g.title)</h1>
      <p class="lead">$(Esc $g.lead)</p>
    </div>
    <aside>
      <img class="shot" src="/img/$($g.id).webp" width="480" height="854" alt="$(Esc $g.alt)">
      <a class="cta" href="$play`?g=$($g.id)">Play $(Esc $g.title)</a>
      <dl class="facts">
$facts
      </dl>
    </aside>
    <div class="text">
$(Body-Html $g.body)    </div>
  </div>
  <section>
    <h2>If you like $(Esc $g.title)</h2>
    $(Cards ($g.more -split ',\s*') 'three')
  </section>
"@
  $ld = '{"@context":"https://schema.org","@type":"VideoGame","name":"' + (JsonText $g.title) + '","description":"' + (JsonText $g.short) + '","url":"' + "$origin/games/$($g.id).html" + '","image":"' + "$origin/img/$($g.id).webp" + '","gamePlatform":"Web browser","inLanguage":"en","author":{"@type":"Organization","name":"Shola Games","url":"' + $origin + '/"}}'
  Write-Page "/games/$($g.id).html" "How to play $($g.title)" $g.desc $body $g.id $true $ld
}

# For search engines
$day = Get-Date -Format 'yyyy-MM-dd'
$map = ($written | Sort-Object | ForEach-Object { "  <url><loc>$origin$_</loc><lastmod>$day</lastmod></url>" }) -join "`n"
[IO.File]::WriteAllText((Join-Path $out 'sitemap.xml'), "<?xml version=`"1.0`" encoding=`"UTF-8`"?>`n<urlset xmlns=`"http://www.sitemaps.org/schemas/sitemap/0.9`">`n$map`n</urlset>`n", $utf8)
[IO.File]::WriteAllText((Join-Path $out 'robots.txt'), "User-agent: *`nAllow: /`n`nSitemap: $origin/sitemap.xml`n", $utf8)
"Built $($written.Count) pages into $out"
