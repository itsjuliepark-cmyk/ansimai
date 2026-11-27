#!/bin/sh
# Concatenates src/ into the single-file demo page index.html (the published artifact).
# Order matters: CSS style2 -> style3 -> style4; JS core -> ... -> events (all inside one block scope).
set -e
cd "$(dirname "$0")"
{
  sed '$d' src/head.html
  cat src/style2.css src/style3.css src/style4.css; echo '</style>'
  echo '</head>'
  cat src/body.html
  echo '<script>'; echo '{'; cat src/core.js src/member.js src/intake.js src/reader.js src/callcues.js src/callconv.js src/journey.js src/care.js src/console1.js src/console2.js src/console3.js src/events.js; echo '}'; echo '</script>'
  echo '</body>'; echo '</html>'
} > index.html
echo "built index.html ($(wc -c < index.html) bytes)"
