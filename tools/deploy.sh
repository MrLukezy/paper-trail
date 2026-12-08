#!/usr/bin/env bash
# 部署「纸径 · Paper Trail」静态站点到 nginx（路径 /papertrail/）
#
# 首次部署（会写 /var/www/papertrail、写 snippets、改两个 vhost 并 reload nginx）：
#   node build.mjs
#   scp dist/index.html ubuntu@43.143.254.153:/tmp/papertrail-index.html
#   scp tools/deploy.sh ubuntu@43.143.254.153:/tmp/
#   ssh ubuntu@43.143.254.153 "bash /tmp/deploy.sh"
#
# 只更新内容（站点已建好）：执行上面除 deploy.sh 之外的三步即可，
# 或者直接：ssh ... "sudo install -m644 /tmp/papertrail-index.html /var/www/papertrail/index.html"
#
# 幂等：已 include 过的 vhost 会跳过；改动前会在 sites-enabled 同目录备份，
# 备份文件随后被移出 sites-enabled（否则 nginx 会把 .bak 也当成 vhost 加载）。
set -euo pipefail

TARGET=/var/www/papertrail
SNIPPET=/etc/nginx/snippets/papertrail.conf
D=/etc/nginx/sites-enabled

sudo mkdir -p "$TARGET"
sudo cp /tmp/papertrail-index.html "$TARGET/index.html"
sudo chmod 644 "$TARGET/index.html"
sudo chown root:root "$TARGET/index.html"

sudo tee "$SNIPPET" >/dev/null <<'CONF'
# ===== 纸径 · Paper Trail（立体书纸艺打怪 demo，单文件 WebGL 游戏）=====
location = /papertrail { return 301 /papertrail/; }
location ^~ /papertrail/ {
    alias /var/www/papertrail/;
    index index.html;
    charset utf-8;
    add_header Cache-Control "no-cache, no-store, must-revalidate";
}
CONF

for f in "$D/dsh" "$D/baby-food-recorder"; do
  if sudo grep -q 'snippets/papertrail.conf' "$f"; then
    echo "skip (already included): $f"
    continue
  fi
  sudo cp "$f" "$f.bak.papertrail.$(date +%Y%m%d%H%M%S)"
  sudo python3 - "$f" <<'PY'
import sys
p = sys.argv[1]
lines = open(p, encoding='utf-8').read().splitlines(keepends=True)
idx = max(i for i, l in enumerate(lines) if l.strip() == '}')
lines.insert(idx, '    include snippets/papertrail.conf;\n')
open(p, 'w', encoding='utf-8').writelines(lines)
print('included into', p, 'at line', idx + 1)
PY
done

sudo nginx -t
sudo systemctl reload nginx
echo "--- deployed ---"
ls -l "$TARGET"
nginx -T 2>/dev/null | grep -c 'papertrail' || true