// 键盘 / 鼠标输入
const BLOCK = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  constructor(el) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false, lastMove: -1e9 };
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
    });
    const mv = (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.lastMove = this.time;
    };
    el.addEventListener('mousemove', mv);
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      mv(e);
      this.mouse.down = true;
      this.pressed.add('Mouse');
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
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
