// 触屏操作层：左下虚拟摇杆 + 右下挥灯/冲刺/挂灯 + 右上暂停。
//
// 不碰游戏逻辑，只做两件事：
//   1. 摇杆写 input.move（-1..1 的模拟量）
//   2. 按钮合成键码（Space / ShiftLeft / KeyE / Escape）
// 所以键鼠和触屏走的是同一套输入。

const DEAD = 0.14; // 摇杆死区
const RADIUS = 46; // 摇杆最大位移（px，按屏幕缩放另算）

export function initTouch(input, game) {
  const layer = document.getElementById('touch');
  if (!layer) return null;

  const pad = document.getElementById('pad');
  const stick = document.getElementById('stick');
  const knob = document.getElementById('stick-knob');
  const btnAtk = document.getElementById('t-atk');
  const btnDash = document.getElementById('t-dash');
  const btnLamp = document.getElementById('t-lamp');
  const btnPause = document.getElementById('t-pause');

  let stickId = null;
  let ox = 0, oy = 0, radius = RADIUS;

  const showStick = (x, y) => {
    ox = x;
    oy = y;
    radius = Math.max(38, Math.min(64, Math.min(window.innerWidth, window.innerHeight) * 0.09));
    stick.style.setProperty('--x', `${x}px`);
    stick.style.setProperty('--y', `${y}px`);
    stick.classList.add('on');
    knob.style.transform = 'translate(-50%, -50%)';
  };
  const hideStick = () => {
    stickId = null;
    stick.classList.remove('on');
    input.move.x = input.move.y = 0;
  };

  pad.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    try {
      pad.setPointerCapture(e.pointerId);
    } catch {
      /* 合成的 pointer 事件可能没有真实指针，忽略 */
    }
    showStick(e.clientX, e.clientY);
    e.preventDefault();
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - ox;
    let dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    const lim = radius;
    if (d > lim) {
      dx = (dx / d) * lim;
      dy = (dy / d) * lim;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const nx = dx / lim;
    const ny = dy / lim;
    const len = Math.hypot(nx, ny);
    if (len < DEAD) {
      input.move.x = input.move.y = 0;
    } else {
      // 死区外重新映射到 0..1，轻推也走，但不会一碰就满速
      const k = (len - DEAD) / (1 - DEAD) / len;
      input.move.x = nx * k;
      input.move.y = ny * k;
    }
    e.preventDefault();
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    hideStick();
  };
  pad.addEventListener('pointerup', endStick);
  pad.addEventListener('pointercancel', endStick);
  pad.addEventListener('lostpointercapture', endStick);

  /** 按住 = 持续按住（挥灯可以压着连打三连） */
  const hold = (el, code) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('down');
      input.press(code);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* 同上 */
      }
    });
    const up = (e) => {
      if (e) e.preventDefault();
      el.classList.remove('down');
      input.release(code);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  };
  /** 点一下 = 一次性动作 */
  const once = (el, code) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('down');
      input.tap(code);
    });
    const up = (e) => {
      if (e) e.preventDefault();
      el.classList.remove('down');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  hold(btnAtk, 'Space');
  once(btnDash, 'ShiftLeft');
  once(btnLamp, 'KeyE');
  once(btnPause, 'Escape');

  // 界面层显示时收起摇杆，避免误触；同一状态不重复写 DOM
  let last = null;
  const sync = () => {
    if (game.state === last) return;
    last = game.state;
    document.body.dataset.state = game.state;
    if (game.state !== 'playing') {
      hideStick();
      input.move.x = input.move.y = 0;
    }
    layer.classList.toggle('hidden', game.state !== 'playing');
  };
  sync();

  // 触屏上浏览器还会做下拉刷新/双击放大，这里统一挡住
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  return { sync };
}