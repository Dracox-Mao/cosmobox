#!/bin/sh
# 把 p1.html（HTML+CSS 头）与 j0~j5.js 拼成单文件 cosmobox.html
set -e
cd "$(dirname "$0")"
head -n -1 p1.html > .part_head.html
cat .part_head.html > cosmobox.html
printf '<script>\n' >> cosmobox.html
cat j0.js j1.js j2.js j3.js j5.js j4.js >> cosmobox.html
printf '\n</script>\n</body>\n</html>\n' >> cosmobox.html
rm -f .part_head.html
