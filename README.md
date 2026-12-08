# 纸径 · Paper Trail（立体书纸艺打怪 demo）

参考 [Papertrails](https://papertrails-kappa.vercel.app/) 的「立体书 / 纸片立牌」风格，做的一个可游玩的小 demo：
提灯旅人在一张纸上打墨怪，共 5 波，最后一波是 Boss「墨纸之王」。

**在线试玩：<https://lukezystudio.cn/papertrail/>**（HTTPS，无需安装）

![白天：小径、小桥与墨团](docs/01-day.jpg)
![夜晚：灯柱与墨纸之王](docs/02-night.jpg)
![手机横屏：触屏操作层](docs/06-mobile.jpg)

## 怎么玩

直接双击打开 `dist/index.html`（单文件，离线可用，不需要服务器），或用上面的在线地址。

### 键盘鼠标

| 按键 | 作用 |
| --- | --- |
| `WASD` / 方向键 | 移动 |
| `空格` / `J` / 鼠标左键 | 挥灯攻击（按住连打，第三下是回旋） |
| `Shift` / `K` | 冲刺（带无敌帧） |
| `E` | 在脚下挂一盏灯笼：照亮并持续灼烧、减速范围内的墨怪（最多 3 盏） |
| `N` | 昼夜切换（Boss 波会自动入夜） |
| `V` | 远近视角 |
| `M` | 音乐开关 |
| `Esc` / `P` | 暂停 |
| `Enter` | 开始 / 再来一次 |

### 安卓 / 触屏

手机上打开同一个地址就行，会自动切到触屏操作：左下摇杆移动，右下「挥灯 / 冲刺 / 挂灯」，右上暂停。
触屏不瞄准——挥灯会自动朝最近的目标打（和键鼠不移动鼠标时一样）。

- 手机默认走 `mid` 画质：保留移轴景深，但采样数、阴影贴图和地面贴图都降一档，DPR 上限 1.5；
  帧率持续低于 ~36fps 还会自动再降分辨率。想手动固定用 `?q=low` / `?q=high`。
- 建议横屏玩：竖屏会挡住画面，所以竖屏时显示「请把手机横过来」的提示层。平板横屏同理可用。
- 没做原生 APK，是网页版（浏览器直接打开 / 加到主屏幕都行）。

- 鼠标最近动过：朝鼠标方向打（会吸附到鼠标附近的怪）；只用键盘：自动瞄准最近的怪。
- 墨怪：**墨团**（跳过来撞人）、**折狐**（先亮出红色冲刺预警条，再直线扑咬）、**墨蛾**（绕圈飞，吐墨点，可以挥灯打掉）、**墨纸之王**（跳砸有预警圈，血少时会召唤墨团、狂暴）。
- 墨怪死后掉纸星（分数），偶尔掉纸心（回血）。

## 目录

```
dist/index.html      成品（单文件）
src/
  main.js            启动、画质档位、主循环
  game.js            状态机、波次、战斗结算、镜头与灯光
  entities.js        玩家、墨怪、墨弹、掉落物、灯笼
  world.js           场景摆放、小屋、小桥、立体书弹起/折叠
  ground.js          地面纸页绘制（底色斑驳、小径、河流、印花）
  layout.js          可活动范围、河流/小径/小桥/小屋的位置
  paper.js           纸张质感：纤维纹理、纸片材质、奶油纸边、卡片
  post.js            后期：景深（移轴微缩感）、调色、暗角、颗粒
  fx.js              纸屑/墨点、落叶、刀光、预警圈、墨渍、涟漪、萤火虫
  art.js             全部贴图（Canvas 2D 现画，无外部素材）
  audio.js           音效与音乐（WebAudio 现场合成）
  ui.js / index.html HUD 与界面
tools/               自动试玩、定点截图、内网服务与自检脚本
build.mjs            打包脚本
```

工具脚本一览：

| 脚本 | 作用 |
| --- | --- |
| `tools/play.mjs` | 无头浏览器自动试玩一整局并截图（可 `--god` 无敌跑通全流程） |
| `tools/mobile.mjs` | 手机仿真自检：触屏识别、摇杆真的能走、按钮真的能打、暂停/挂灯（`--portrait` 测竖屏提示） |
| `tools/seq.mjs` | 定点截图：`rise` / `attack` / `rig`（骨架姿势）/ `mouse` / `night` / `telegraph` / `south` / `slash` / `pause` |
| `tools/serve.mjs` | 内网静态服务，监听 `0.0.0.0:8123` |
| `tools/check-lan.mjs` | 用真实 URL 打开游戏自检（支持线上地址） |
| `tools/spritesheet.mjs` | 渲染全部贴图的对照大图到 `shots/spritesheet.png` |
| `tools/diag.mjs` | 启动失败时打印控制台报错 |

## 内网游玩链接

```bash
node tools/serve.mjs 8123      # 监听 0.0.0.0:8123，只能访问 dist/ 目录
```

启动后终端会打印可用地址（本机 / 各网卡 IP）。同事在同一个内网里打开：

- `http://10.1.21.247:8123/`（本机以太网 IP，按实际网络变化）
- `http://EELX-M0409:8123/`（用主机名，IP 变了也能用）

自检：`node tools/check-lan.mjs http://10.1.21.247:8123/` —— 会真实打开该地址、启动游戏、截图到 `shots/lan-check.png`。
改了代码先 `node build.mjs` 再刷新页面即可，服务不用重启。

## 部署（腾讯云 + nginx）

线上地址 <https://lukezystudio.cn/papertrail/> 就是一个静态文件：

| 项目 | 值 |
| --- | --- |
| 服务器 | `43.143.254.153`（ubuntu，nginx 1.24） |
| 站点目录 | `/var/www/papertrail/index.html` |
| nginx 片段 | `/etc/nginx/snippets/papertrail.conf`，被 `sites-enabled/dsh`（80 端口 / IP 访问）与 `sites-enabled/baby-food-recorder`（443 端口 / 域名访问）各 include 一次 |
| 证书 | 复用现有的 `www.lukezystudio.cn` Let's Encrypt 证书，没有单独签发 |

更新线上版本 = 重新打包再覆盖这一个文件：

```bash
node build.mjs
scp dist/index.html ubuntu@43.143.254.153:/tmp/papertrail-index.html
ssh ubuntu@43.143.254.153 "sudo install -m644 /tmp/papertrail-index.html /var/www/papertrail/index.html"
```

`Cache-Control` 设成了 `no-cache`，所以覆盖后刷新即生效，不用 reload nginx。
首次部署/重建站点的完整脚本见 `tools/deploy.sh`（幂等，会先备份 vhost 再改）。
想挂独立子域名（如 `papertrail.lukezystudio.cn`）：在 DNSPod 加一条指向 `43.143.254.153` 的 A 记录，
再 `certbot --nginx -d papertrail.lukezystudio.cn` 签证书即可，nginx 片段可直接复用。

## 开发

```bash
npm install
node build.mjs            # 生成 dist/index.html（压缩）
node build.mjs --dev      # 不压缩
node tools/play.mjs       # 无头浏览器自动试玩 + 截图到 shots/
node tools/seq.mjs rise   # 定点截图：rise / attack / mouse / night / pause
```

调试参数：`?q=low` / `?q=high` 强制画质档位（默认：有显卡用 high，软件渲染自动 low）；`?manual=1` 停掉主循环，用 `window.__pt.step(n, dt)` 手动步进。

## 实现要点

- **纸片立牌**：每个道具是一张带奶油色纸边的贴图卡片，锚点在底边；树是前后两层卡片。只投影、不接收阴影（纸是透光的），印刷面保持明亮。
- **手臂骨架**：手臂和灯杖是分开的两张卡，两节转动——肩（`arm`，支点在袖根）带一点、腕（`staff`，支点在握点）带大部分。
  立牌永远正对镜头，所以只能绕 z 轴在屏幕平面里转；早年绕 y 轴转会让卡片侧过去，手臂就甩到身体另一边去了。
- **立体书**：开局整页先折平，再按离中心的距离依次弹起（弹簧带过冲）；墨怪也是从纸面「折」出来的。
- **纸感**：所有材质共用一张可平铺的纤维纹理（世界坐标三平面投影），地面另有一张 4096 的手绘纸页。
- **微缩感**：场景先渲染到 MSAA + 半浮点离屏，再做基于深度的景深、ACES 调色、暗角和颗粒。
- **无素材**：贴图全部由 `art.js` 用 Canvas 2D 画出，声音全部现场合成。
