// HUD 与各种纸片界面（DOM）
const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class UI {
  constructor(isTouch = false) {
    this.isTouch = isTouch;
    this.hearts = $('hearts');
    this.lanterns = $('lanterns');
    this.stars = $('stars');
    this.wave = $('wave');
    this.bossEl = $('boss');
    this.bossName = $('boss-name');
    this.bossBar = $('boss-bar').firstElementChild;
    this.bannerEl = $('banner');
    this.bannerTitle = $('banner-title');
    this.bannerSub = $('banner-sub');
    this.hintEl = $('hint');
    this.screenEl = $('screen');
    this.card = $('card');
    this.hud = $('hud');
    this.heartUrl = '';
    this.lanternUrl = '';
    this.bannerT = 0;
    this.hintT = 0;
    this.hp = -1;
    this.lan = -1;
    this.onButton = null;
    this.card.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && !b.disabled && this.onButton) this.onButton(b.dataset.act);
    });
  }

  setIcons(heartCanvas, lanternCanvas) {
    this.heartUrl = heartCanvas.toDataURL();
    this.lanternUrl = lanternCanvas.toDataURL();
  }

  _icons(el, n, max, url, cls) {
    if (el.childElementCount !== max) {
      el.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const img = document.createElement('img');
        img.src = url;
        img.alt = '';
        el.appendChild(img);
      }
    }
    if (el.dataset.n !== String(n)) {
      el.dataset.n = String(n);
      [...el.children].forEach((c, i) => c.classList.toggle(cls, i >= n));
    }
  }
  setHearts(hp, max) {
    this._icons(this.hearts, hp, max, this.heartUrl, 'off');
  }
  setLanterns(n, max) {
    this._icons(this.lanterns, n, max, this.lanternUrl, 'off');
  }
  setStars(n) {
    this.stars.textContent = `纸星 ${n}`;
  }
  setWave(i, n) {
    this.wave.textContent = `第 ${i} / ${n} 波`;
  }
  boss(show, frac = 1, name = '') {
    this.bossEl.classList.toggle('on', !!show);
    if (show) {
      this.bossName.textContent = name;
      this.bossBar.style.width = Math.max(0, frac * 100).toFixed(1) + '%';
    }
  }
  banner(title, sub = '', ms = 2400) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.bannerEl.classList.add('on');
    this.bannerT = ms / 1000;
  }
  hint(text, sec = 6) {
    this.hintEl.textContent = text;
    this.hintEl.classList.add('on');
    this.hintT = sec;
  }
  showHud(on) {
    this.hud.classList.toggle('on', on);
  }

  /** kind: 'loading' | 'title' | 'pause' | 'over' | 'win' | null */
  screen(kind, d = {}) {
    this.screenEl.classList.toggle('on', !!kind);
    if (!kind) return;
    const stats = `<div class="stats">纸星 <b>${d.stars ?? 0}</b> · 击退墨怪 <b>${d.kills ?? 0}</b> · 用时 <b>${fmtTime(d.time ?? 0)}</b></div>`;
    const keysTouch = `<ul>
      <li>左下 <b>摇杆</b> 移动　右下 <b>挥灯</b> 攻击</li>
      <li><b>挥灯</b> 可长按，连打三连击</li>
      <li><b>冲刺</b> 闪避（带无敌帧）</li>
      <li><b>挂灯</b> 照亮并灼烧周围的墨怪</li></ul>`;
    const keys = this.isTouch ? keysTouch : `<ul>
      <li><b>WASD</b> 移动　<b>Shift</b> 冲刺闪避</li>
      <li><b>空格</b> / <b>鼠标左键</b> 挥灯攻击（三连击）</li>
      <li><b>E</b> 挂灯笼：照亮并灼烧周围的墨怪</li>
      <li><b>N</b> 昼夜　<b>V</b> 视角　<b>M</b> 音乐　<b>Esc</b> 暂停</li></ul>`;
    const startLabel = this.isTouch ? '开始' : '开始 · Enter';
    const resumeLabel = this.isTouch ? '继续' : '继续 · Esc';
    const againLabel = this.isTouch ? '再来一次' : '再来一次 · Enter';
    let html = '';
    if (kind === 'loading') html = `<div class="kicker">PAPER TRAIL</div><h1>纸径</h1><p class="lead">正在折纸…</p>`;
    else if (kind === 'title')
      html = `<div class="kicker">POP-UP PAPER SKIRMISH · 立体书小样</div><h1>纸径</h1><div class="sub">PAPER TRAIL</div>
        <p class="lead">墨渍爬上了纸页。<br>提起你的灯，把它们赶回去。</p>${keys}<button data-act="start">${startLabel}</button>`;
    else if (kind === 'pause') html = `<div class="kicker">PAUSED</div><h1>暂停</h1><p class="lead">纸页先摊平一会儿。</p>${keys}<button data-act="resume">${resumeLabel}</button>`;
    else if (kind === 'over')
      html = `<div class="kicker">THE PAGE IS STAINED</div><h1>墨染纸页</h1><p class="lead">旅人倒在了第 ${d.wave ?? 1} 波。</p>${stats}<button data-act="restart">${againLabel}</button>`;
    else if (kind === 'win')
      html = `<div class="kicker">THE PAGE IS CLEAN</div><h1>纸径重明</h1><p class="lead">墨纸之王散成了碎纸，纸页又亮了起来。</p>${stats}<button data-act="restart">${againLabel}</button>`;
    this.card.innerHTML = html;
  }

  update(dt) {
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.bannerEl.classList.remove('on');
    }
    if (this.hintT > 0) {
      this.hintT -= dt;
      if (this.hintT <= 0) this.hintEl.classList.remove('on');
    }
  }
}
