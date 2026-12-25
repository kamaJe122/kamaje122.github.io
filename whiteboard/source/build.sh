#!/bin/sh
# 改完 source/ 之後執行：whiteboard/source/build.sh
# 會重新產生 whiteboard/ 底下的 index.html、app.js、sw.js、version.json、manifest.webmanifest、relay.txt、rules.txt
# 每次更新都要先改 source/web/version.json 的 version，使用者才會收到「有新版本」
set -e
cd "$(dirname "$0")"
V=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' web/version.json)
C=$(tr -d "\n" < web/firebase.json)
A=$(sed -n 's/.*"authDomain": *"\([^"]*\)".*/\1/p' web/firebase.json)
{ sed "s/__VERSION__/$V/;s#__FIREBASE__#$C#" web/platform.js; echo '{'; cat src/00*.js src/01*.js src/02*.js src/03*.js src/04*.js src/05*.js src/06*.js src/09*.js src/1*.js src/07*.js src/08*.js; echo "setTool('select'); boot();"; echo '}'; } > ../app.js
{ sed "/<\/head>/,\$d;s/__VERSION__/$V/g;s/__AUTH__/$A/" web/head.html; echo '<style>'; cat src/style.css; echo '</style>'; cat src/body.html; echo "<script src=\"vendor/firebase.min.js?v=$V\"></script>"; echo "<script src=\"app.js?v=$V\"></script>"; echo '</body>'; echo '</html>'; } > ../index.html
sed "s/__VERSION__/$V/g" web/sw.js > ../sw.js
cp web/version.json web/manifest.webmanifest ..
K=$(sed -n 's/.*"apiKey": *"\([^"]*\)".*/\1/p' web/firebase.json)
sed "s/__KEY__/$K/" web/relay.txt > ../relay.txt
cp web/firestore.rules ../rules.txt
echo "KM 領域白板 $V"
