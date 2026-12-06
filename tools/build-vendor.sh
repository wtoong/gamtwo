#!/bin/sh
# vendor/ 의 라이브러리를 다시 묶을 때 사용합니다. (개발자용, 게임 실행에는 필요 없음)
#   sh tools/build-vendor.sh
set -e
TMP=$(mktemp -d)
cd "$TMP"
npm init -y >/dev/null
npm i trystero@0.27.0 qrcode-generator@2.0.4 esbuild >/dev/null
echo "export { joinRoom, getRelaySockets, defaultRelayUrls } from 'trystero'" > t.js
printf "import q from 'qrcode-generator'\nexport default q\n" > q.js
OUT="$OLDPWD/vendor"
npx esbuild t.js --bundle --format=esm --minify --target=es2020 --outfile="$OUT/trystero.js"
npx esbuild q.js --bundle --format=esm --minify --target=es2020 --outfile="$OUT/qrcode.js"
