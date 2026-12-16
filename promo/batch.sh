#!/bin/bash
# batch.sh <format> <clip...>: film (retrying until marks.json says ok), sync, edit.
fmt=$1; shift
cd /home/user/DoJo
for c in "$@"; do
  for try in 1 2 3; do
    rm -rf /tmp/promo/$c-$fmt
    if [ "$fmt" = 9x16 ] || [ "$fmt" = phone-land ]; then
      PROMO_FORMAT=$fmt PROMO_TOUCH=1 timeout 400 xvfb-run -a -s "-screen 0 1280x1100x24" npx playwright test -c promo/playwright.config.ts promo/clips.spec.ts -g "$c" --trace off > /tmp/run-$c-$fmt.log 2>&1 < /dev/null
    else
      PROMO_FORMAT=$fmt timeout 400 npx playwright test -c promo/playwright.config.ts promo/clips.spec.ts -g "$c" --trace off > /tmp/run-$c-$fmt.log 2>&1 < /dev/null
    fi
    ok=$(python3 -c "import json;print(json.load(open('/tmp/promo/$c-$fmt/marks.json')).get('ok'))" 2>/dev/null)
    echo "$c $fmt try $try ok=$ok"
    [ "$ok" = True ] && break
  done
  lat=$(python3 -c "import json;print(json.load(open('/tmp/promo/$c-$fmt/marks.json')).get('latency',0))" 2>/dev/null)
  (cd /home/user/promo && python3 -I tools/sync.py /tmp/promo/$c-$fmt ${lat:-0} < /dev/null > /dev/null && python3 -I tools/direct.py $c $fmt < /dev/null 2>&1 | tail -1)
done
