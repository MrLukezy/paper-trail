// 场景布局：可活动范围、河流、小径、小桥、小屋的位置
import { catmullRom, distToPolyline } from './util.js';

export const PAGE = 96; // 纸页边长（世界单位）
export const BOUNDS = { minX: -22, maxX: 22, minZ: -19, maxZ: 19 };
export const RIVER_HALF = 2.1;

export function riverZ(x) {
  return -7.5 + 2.0 * Math.sin(x * 0.17 + 0.5) + 0.7 * Math.sin(x * 0.43 + 1.3);
}

export const BRIDGE = { x: 3, z: riverZ(3), halfLen: 3.3, halfW: 1.55, arch: 0.85 };

const TRAIL_PTS = [
  [-6, 30], [-4.5, 21], [-2.6, 14], [-0.4, 8.5], [1.8, 3.2], [2.9, -1.2],
  [3, -2.2], [3, -8.7], [3.4, -11.5], [5.2, -16], [6.5, -23], [7, -32],
];
export const TRAIL = catmullRom(TRAIL_PTS, 18);

export const distToTrail = (x, z) => distToPolyline(TRAIL, x, z);
export const inRiver = (x, z, pad = 0) => Math.abs(z - riverZ(x)) < RIVER_HALF + pad;
export const onBridge = (x, z) => Math.abs(x - BRIDGE.x) < BRIDGE.halfW && Math.abs(z - BRIDGE.z) < BRIDGE.halfLen;

/** 地面高度：只有小桥是拱起的 */
export function groundY(x, z) {
  if (onBridge(x, z)) {
    const u = (z - BRIDGE.z) / BRIDGE.halfLen;
    return BRIDGE.arch * Math.max(0, Math.cos((u * Math.PI) / 2));
  }
  return 0;
}

export const HOUSE = { x: -13, z: -14.8, yaw: 0.32, w: 5.0, d: 4.0, wallH: 2.5, roofH: 1.9 };
export const PLAYER_START = { x: 0.2, z: 7.5 };

// 战斗留白区：不放树和石头
export const OPEN_ZONES = [
  { x: 0.5, z: 6.5, r: 7.5 },
  { x: 4.5, z: -13.5, r: 5.5 },
  { x: -9, z: -1.5, r: 4.5 },
  { x: 11, z: 3, r: 4.5 },
];

export function clampToBounds(p, margin = 0.6) {
  p.x = Math.min(BOUNDS.maxX - margin, Math.max(BOUNDS.minX + margin, p.x));
  p.z = Math.min(BOUNDS.maxZ - margin, Math.max(BOUNDS.minZ + margin, p.z));
}
