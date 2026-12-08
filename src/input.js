// 键盘 / 鼠标 / 触屏输入
//
// 触屏的按钮不单独做一套逻辑：把「挥灯 / 冲刺 / 挂灯 / 暂停」直接合成成键码塞进 keys/pressed，
// 游戏逻辑完全不用改；摇杆则写进 move（模拟量），由 axis() 和方向键合并。
const BLOCK = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  constructor(el) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false, lastMove: -1e9 };
    this.move = { x: 0, y: 0 }; // 虚拟摇杆，-1..1
    this.time = 0;
    this.onKey = null;
    window.addEventListener('keydown', (e) => {
      if (BLOCK.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (this.onKey) this.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.move.x = this.move.y = 0;
    });

    // 只认真鼠标：触屏/触控笔会再合成一套 mouse 事件，那套交给触屏层，否则摇杆会连带触发攻击
    const realMouse = (e) => !e.pointerType || e.pointerType === 'mouse';
    const mv = (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.lastMove = this.time;
    };
    el.addEventListener('pointermove', (e) => {
      if (!realMouse(e) || e.pointerType === 'touch') return;
      mv(e);
    });
    el.addEventListener('pointerdown', (e) => {
      if (!realMouse(e) || e.pointerType === 'touch') return;
      if (e.button !== 0) return;
      mv(e);
      this.mouse.down = true;
      this.pressed.add('Mouse');
    });
    window.addEventListener('pointerup', (e) => {
      if (!realMouse(e)) return;
      if (e.button === 0) this.mouse.down = false;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** 触屏按钮：按下一个合成键（长按保持） */
  press(code) {
    this.keys.add(code);
    this.pressed.add(code);
  }
  release(code) {
    this.keys.delete(code);
  }
  /** 点一下（自动松开），用于冲刺/挂灯/暂停这类一次性操作 */
  tap(code) {
    this.press(code);
    setTimeout(() => this.release(code), 80);
  }

  down(c) {
    return this.keys.has(c);
  }
  /** 本帧刚按下（读一次即消费） */
  hit(c) {
    if (this.pressed.has(c)) {
      this.pressed.delete(c);
      return true;
    }
    return false;
  }
  /** 键盘方向键 + 触屏摇杆合并，长度归一到 1 */
  axis() {
    let x = (this.down('KeyD') || this.down('ArrowRight') ? 1 : 0) - (this.down('KeyA') || this.down('ArrowLeft') ? 1 : 0);
    let z = (this.down('KeyS') || this.down('ArrowDown') ? 1 : 0) - (this.down('KeyW') || this.down('ArrowUp') ? 1 : 0);
    x += this.move.x;
    z += this.move.y;
    const l = Math.hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    return { x, z, len: Math.min(1, l) };
  }
  mouseFresh(sec) {
    return this.time - this.mouse.lastMove < sec;
  }
  tick(dt) {
    this.time += dt;
  }
  endFrame() {
    this.pressed.clear();
  }
}