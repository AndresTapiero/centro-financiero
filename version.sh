#!/bin/sh
# Pone en index.html y service-worker.js la versión de css/ y js/ (sale de su contenido).
# Correr antes de cada commit que toque esos archivos; tests/version.test.js avisa si se olvidó.
cd "$(dirname "$0")" || exit 1
V=$(node tests/helpers/version.js) || exit 1
sed -i.bak -E "s#((href|src)=\"(css|js)/[^\"?]+)(\?v=[^\"]*)?\"#\1?v=$V\"#" index.html
sed -i.bak -E "s#^const VERSION = '[^']*'#const VERSION = '$V'#" service-worker.js
rm -f index.html.bak service-worker.js.bak
echo "Versión $V"
