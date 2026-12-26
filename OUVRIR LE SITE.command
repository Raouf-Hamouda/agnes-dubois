#!/bin/zsh
# Double-click: shows the site of this folder in the browser. Nothing is put online.
cd -- "$(dirname "$0")/SITE"
for P in {8811..8840}; do
  curl -s -m 2 http://127.0.0.1:$P/index.html | cmp -s - index.html && break   # this site is already being served here
  lsof -nP -iTCP:$P -sTCP:LISTEN >/dev/null 2>&1 && continue                    # taken by something else
  nohup python3 -m http.server $P --bind 127.0.0.1 >/dev/null 2>&1 &
  sleep 1
  break
done
open -a Dia http://127.0.0.1:$P/ 2>/dev/null || open http://127.0.0.1:$P/
