// Sokoban solver for make.fun's sokoban-solver-01-run-20261121 ($100, 10 places).
// Writes the player's moves (LURD, one letter a step) that push every box onto
// a goal in as few PUSHES as possible. Scored per level: 1000 points at the
// push-optimal count P*, 500*P*/pushes above it, 0 unsolved. So the search
// below is optimal over pushes, never over steps: breadth-first over pushes.
//
// How it works, in one paragraph: a level from this generator is a one-square
// hallway with one to four small rooms off it (3-4 boxes each), and a box can
// never leave its room, so the level optimum is the sum of the rooms' optima
// and each room is solved on its own. Inside a room the search is BFS over
// pushes: a state is the sorted box squares plus the player's reachable
// region (named by its lowest square - every square the player can walk to
// without moving a box is one region, so the exact square does not matter).
// Two prunings, both safe (they never remove a solvable state): dead squares,
// found by pulling boxes back from the goals over open floor, and frozen 2x2
// blocks of walls and boxes with a box off its goal. If the board does not
// split into rooms, the same BFS runs over the whole level as a fallback.
//
// Determinism: the budgets below count STATES, never the clock. No Date,
// no randomness, no environment reads, fixed neighbour order everywhere, so
// two runs on the same set write byte-identical answers. The program reads
// /input/<id>/level.txt (MAKEFUN_INPUT_DIR overrides) and writes
// /output/<id>/solution.txt (MAKEFUN_OUTPUT_DIR overrides), creating the
// output directory itself. Node 22, standard library only, no network.
//
// Local run: mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Work budgets (states), never the clock: a room this generator draws is
// kept only when a push search solves it inside a few hundred thousand
// states, so these caps are generous; the retry cap is the safety net.
const ROOM_STATE_CAP = 250_000;
const ROOM_STATE_CAP_RETRY = 1_000_000;
const WHOLE_STATE_CAP = 600_000;
const TOTAL_STATE_CAP = 3_000_000;

// Directions in fixed order: up, down, left, right. The order is the only
// tie-break the search and the walks use, so output is deterministic.
const DIRS: { dx: number; dy: number; step: string; push: string }[] = [
  { dx: 0, dy: -1, step: 'u', push: 'U' },
  { dx: 0, dy: 1, step: 'd', push: 'D' },
  { dx: -1, dy: 0, step: 'l', push: 'L' },
  { dx: 1, dy: 0, step: 'r', push: 'R' },
];

interface Board {
  w: number;
  h: number;
  wall: Uint8Array; // 1 = wall, 0 = floor
  goals: number[];
  goalSet: Uint8Array;
  boxes: number[];
  player: number;
}

interface Budget {
  used: number;
  limit: number;
}

function parseLevel(text: string): Board {
  const rows = text.split('\n').filter((r) => r.length > 0);
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const size = w * h;
  const wall = new Uint8Array(size).fill(1);
  const goalSet = new Uint8Array(size);
  const goals: number[] = [];
  const boxes: number[] = [];
  let player = -1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const i = y * w + x;
      if (ch === '#') continue;
      wall[i] = 0;
      if (ch === '.' || ch === '*' || ch === '+') {
        goalSet[i] = 1;
        goals.push(i);
      }
      if (ch === '$' || ch === '*') boxes.push(i);
      if (ch === '@' || ch === '+') player = i;
    }
  });
  boxes.sort((a, b) => a - b);
  return { w, h, wall, goals, goalSet, boxes, player };
}

// Squares from which a box, pulled back from the goals over open floor, can
// still reach a goal. A box on any other square is dead: no push sequence
// saves it. Pull rule: a box at x can be pulled to y = x - d when both y and
// the square the puller stands on, y - d, are floor.
function liveSquares(b: Board): Uint8Array {
  const { w, h, wall, goals } = b;
  const size = w * h;
  const live = new Uint8Array(size);
  const queue: number[] = [];
  for (const g of goals) {
    live[g] = 1;
    queue.push(g);
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const x = queue[qi];
    const x0 = x % w;
    const y0 = (x - x0) / w;
    for (const dir of DIRS) {
      const nx = x0 - dir.dx;
      const ny = y0 - dir.dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const y = ny * w + nx;
      const px = nx - dir.dx;
      const py = ny - dir.dy;
      if (px < 0 || px >= w || py < 0 || py >= h) continue;
      const p = py * w + px;
      if (wall[y] === 0 && wall[p] === 0 && live[y] === 0) {
        live[y] = 1;
        queue.push(y);
      }
    }
  }
  return live;
}

// Flood fill from `from` over floor squares that hold no box. Marks the
// region in `seen` with `stamp` and returns its lowest square: the region's
// name. `stack` is scratch space, reused across calls.
function floodRegion(
  b: Board,
  occupied: Uint8Array,
  from: number,
  seen: Int32Array,
  stamp: number,
  stack: Int32Array,
): number {
  const { w, h, wall } = b;
  let low = from;
  let n = 0;
  stack[n++] = from;
  seen[from] = stamp;
  while (n > 0) {
    const p = stack[--n];
    if (p < low) low = p;
    const x0 = p % w;
    const y0 = (p - x0) / w;
    for (const dir of DIRS) {
      const nx = x0 + dir.dx;
      const ny = y0 + dir.dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const q = ny * w + nx;
      if (wall[q] === 0 && occupied[q] === 0 && seen[q] !== stamp) {
        seen[q] = stamp;
        stack[n++] = q;
      }
    }
  }
  return low;
}

// Whether the box just pushed to `t` sits in a frozen 2x2 block: four squares
// of walls and boxes (out of bounds counts as wall), one of them a box off
// its goal. Such a box can never move again, so the state is dead.
function frozenBlock(
  b: Board,
  occupied: Uint8Array,
  t: number,
): boolean {
  const { w, h, wall, goalSet } = b;
  const tx = t % w;
  const ty = (t - tx) / w;
  const solid = (x: number, y: number): boolean => {
    if (x < 0 || x >= w || y < 0 || y >= h) return true;
    const i = y * w + x;
    return wall[i] === 1 || occupied[i] === 1;
  };
  const offGoalBox = (x: number, y: number): boolean => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const i = y * w + x;
    return occupied[i] === 1 && goalSet[i] === 0;
  };
  for (let ax = tx - 1; ax <= tx; ax++) {
    for (let ay = ty - 1; ay <= ty; ay++) {
      if (
        solid(ax, ay) &&
        solid(ax + 1, ay) &&
        solid(ax, ay + 1) &&
        solid(ax + 1, ay + 1) &&
        (offGoalBox(ax, ay) ||
          offGoalBox(ax + 1, ay) ||
          offGoalBox(ax, ay + 1) ||
          offGoalBox(ax + 1, ay + 1))
      ) {
        return true;
      }
    }
  }
  return false;
}

// The shortest walk from `from` to `to` around walls and boxes, in lower
// LURD letters, fixed direction order on ties. Throws when unreachable;
// callers only ask for squares the region flood already reached.
function walkTo(
  b: Board,
  occupied: Uint8Array,
  from: number,
  to: number,
): string {
  if (from === to) return '';
  const { w, h, wall } = b;
  const size = w * h;
  const prev = new Int32Array(size).fill(-1);
  const how = new Array<string>(size);
  const queue: number[] = [from];
  prev[from] = from;
  for (let qi = 0; qi < queue.length; qi++) {
    const p = queue[qi];
    if (p === to) break;
    const x0 = p % w;
    const y0 = (p - x0) / w;
    for (const dir of DIRS) {
      const nx = x0 + dir.dx;
      const ny = y0 + dir.dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const q = ny * w + nx;
      if (wall[q] === 1 || occupied[q] === 1 || prev[q] !== -1) continue;
      prev[q] = p;
      how[q] = dir.step;
      queue.push(q);
    }
  }
  if (prev[to] === -1) throw new Error('walkTo: push square out of reach');
  let s = '';
  for (let p = to; p !== from; p = prev[p]) s = how[p] + s;
  return s;
}

interface PushSolution {
  pushes: number;
  moves: string;
}

// Push-optimal BFS for one board (a room, or a whole level as fallback).
// Returns null when the state cap is hit or the board has no solution.
// `budget` counts states across the whole run; exceeding it also returns null.
function solvePushBfs(
  board: Board,
  stateCap: number,
  budget: Budget,
): PushSolution | null {
  const { w, h, wall, goalSet, goals } = board;
  const size = w * h;
  const live = liveSquares(board);
  if (board.boxes.some((x) => live[x] === 0)) return null;

  const solved = (boxes: number[]): boolean =>
    boxes.every((x) => goalSet[x] === 1);
  if (solved(board.boxes)) return { pushes: 0, moves: '' };

  const occupied = new Uint8Array(size);
  // Two mark arrays: `seen` holds the region of the state being expanded
  // (its push candidates are tested against it), `mark` holds the region of
  // a child state while its key is built. Sharing one array would let a
  // child's flood overwrite the parent's region mid-expansion.
  const seen = new Int32Array(size);
  const mark = new Int32Array(size);
  const stack = new Int32Array(size);
  let stamp = 0;
  let markStamp = 0;

  const stateBoxes: number[][] = [board.boxes.slice()];
  const statePlayer: number[] = [board.player];
  const parent: number[] = [-1];
  const pushFrom: number[] = [-1];
  const pushTo: number[] = [-1];
  const index = new Map<string, number>();
  const keyOf = (boxes: number[], low: number): string =>
    low + ':' + boxes.join(',');

  for (const x of board.boxes) occupied[x] = 1;
  const firstLow = floodRegion(board, occupied, board.player, seen, ++stamp, stack);
  for (const x of board.boxes) occupied[x] = 0;
  index.set(keyOf(board.boxes, firstLow), 0);

  let found = -1;
  let head = 0;
  while (found < 0 && head < stateBoxes.length) {
    const boxes = stateBoxes[head]!;
    const player = statePlayer[head]!;
    for (const x of boxes) occupied[x] = 1;
    const regionStamp = ++stamp;
    floodRegion(board, occupied, player, seen, regionStamp, stack);
    for (let bi = 0; bi < boxes.length && found < 0; bi++) {
      const box = boxes[bi]!;
      const bx = box % w;
      const by = (box - bx) / w;
      for (const dir of DIRS) {
        const tx = bx + dir.dx;
        const ty = by + dir.dy;
        if (tx < 0 || tx >= w || ty < 0 || ty >= h) continue;
        const t = ty * w + tx;
        if (wall[t] === 1 || occupied[t] === 1 || live[t] === 0) continue;
        const px = bx - dir.dx;
        const py = by - dir.dy;
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        const pusher = py * w + px;
        if (seen[pusher] !== regionStamp) continue;
        // Try the push: move the box, check the frozen block, key the state.
        occupied[box] = 0;
        occupied[t] = 1;
        const frozen = frozenBlock(board, occupied, t);
        let key = '';
        let next: number[] | null = null;
        if (!frozen) {
          next = boxes.slice();
          next[bi] = t;
          next.sort((a, b) => a - b);
          const low = floodRegion(board, occupied, box, mark, ++markStamp, stack);
          key = keyOf(next, low);
        }
        occupied[t] = 0;
        occupied[box] = 1;
        if (frozen || index.has(key)) continue;
        if (stateBoxes.length >= stateCap || budget.used >= budget.limit) {
          for (const x of boxes) occupied[x] = 0;
          return null;
        }
        budget.used++;
        index.set(key, stateBoxes.length);
        stateBoxes.push(next!);
        statePlayer.push(box);
        parent.push(head);
        pushFrom.push(box);
        pushTo.push(t);
        if (solved(next!)) {
          found = stateBoxes.length - 1;
          break;
        }
      }
    }
    for (const x of boxes) occupied[x] = 0;
    head++;
  }
  if (found < 0) return null;

  // Rebuild the push list, then the full move string: walk to each push's
  // square, then the push itself (upper-case letter).
  const chain: number[] = [];
  for (let s = found; s > 0; s = parent[s]!) chain.push(s);
  chain.reverse();
  let moves = '';
  let player = board.player;
  let boxes = board.boxes.slice();
  for (const s of chain) {
    const from = pushFrom[s]!;
    const to = pushTo[s]!;
    const dir = DIRS.find(
      (d) => d.dy * w + d.dx === to - from,
    )!;
    for (const x of boxes) occupied[x] = 1;
    moves += walkTo(board, occupied, player, from - (to - from));
    for (const x of boxes) occupied[x] = 0;
    moves += dir.push;
    player = from;
    boxes = stateBoxes[s]!.slice();
  }
  return { pushes: chain.length, moves };
}

// The level's rooms: cut the dead squares of the player's row (the hallway:
// a box there reaches no goal) out of the floor; each remaining part that
// holds a box is a room. Null when a box starts in the hallway, a goal is
// cut off, or some part holds a different count of boxes and goals: then the
// level is no set of rooms and the caller falls back to the whole level.
interface Room {
  boxes: number[];
  goals: number[];
  done: boolean;
}

function roomsOf(board: Board): Room[] | null {
  const { w, h, wall, goals, boxes, player } = board;
  const live = liveSquares(board);
  const row = Math.floor(player / w);
  const cut = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    const i = row * w + x;
    if (wall[i] === 0 && live[i] === 0) cut[i] = 1;
  }
  if (boxes.some((x) => cut[x] === 1)) return null;
  const part = new Int32Array(w * h).fill(-1);
  const parts: { boxes: number[]; goals: number[] }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (wall[s] === 1 || cut[s] === 1 || part[s] >= 0) continue;
    const squares: number[] = [s];
    part[s] = parts.length;
    for (let i = 0; i < squares.length; i++) {
      const p = squares[i]!;
      const x0 = p % w;
      const y0 = (p - x0) / w;
      for (const dir of DIRS) {
        const nx = x0 + dir.dx;
        const ny = y0 + dir.dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const q = ny * w + nx;
        if (wall[q] === 0 && cut[q] === 0 && part[q] < 0) {
          part[q] = parts.length;
          squares.push(q);
        }
      }
    }
    parts.push({ boxes: [], goals: [] });
  }
  for (const x of boxes) parts[part[x]!]!.boxes.push(x);
  for (const g of goals) {
    if (part[g]! < 0) return null;
    parts[part[g]!]!.goals.push(g);
  }
  if (parts.some((p) => p.boxes.length !== p.goals.length)) return null;
  return parts
    .filter((p) => p.boxes.length > 0)
    .map((p) => ({ ...p, done: false }));
}

// Solve a level room by room: each room's push-optimal solution in turn,
// the other rooms' boxes standing as walls (on their goals once done), the
// player walking on from where the last room left it. A box never leaves
// its room, so the rooms' optima add up to the level's. Null when a room's
// search gives up (the caller then writes an empty answer for the level).
function solveByRooms(board: Board, budget: Budget): PushSolution | null {
  const rooms = roomsOf(board);
  if (rooms === null) {
    return solvePushBfs(board, WHOLE_STATE_CAP, budget);
  }
  let player = board.player;
  let pushes = 0;
  let moves = '';
  for (const room of rooms) {
    const wall = board.wall.slice();
    for (const other of rooms) {
      if (other === room) continue;
      for (const x of other.done ? other.goals : other.boxes) wall[x] = 1;
    }
    const subGoalSet = new Uint8Array(board.w * board.h);
    for (const g of room.goals) subGoalSet[g] = 1;
    const sub: Board = {
      w: board.w,
      h: board.h,
      wall,
      goals: room.goals.slice().sort((a, b) => a - b),
      goalSet: subGoalSet,
      boxes: room.boxes.slice().sort((a, b) => a - b),
      player,
    };
    let sol = solvePushBfs(sub, ROOM_STATE_CAP, budget);
    if (sol === null) {
      // One retry with a larger work cap: still deterministic, still no clock.
      sol = solvePushBfs(sub, ROOM_STATE_CAP_RETRY, budget);
    }
    if (sol === null) return null;
    pushes += sol.pushes;
    moves += sol.moves;
    // Where the player stands after these moves, on the full board.
    for (const ch of sol.moves.toLowerCase()) {
      player += ch === 'u' ? -board.w : ch === 'd' ? board.w : ch === 'l' ? -1 : 1;
    }
    room.done = true;
  }
  return { pushes, moves };
}

// Replay a move string on a board exactly as the checker does: a step into a
// wall, or one pushing a box into a wall or another box, is illegal; solved
// only when every box ends on a goal. Returns the push count, or -1 when the
// replay is illegal or unsolved. The caller writes an empty answer unless
// this returns a non-negative count, so a bug can never ship an illegal move.
function replayPushes(board: Board, moves: string): number {
  const { w, h, wall, goalSet } = board;
  const box = new Uint8Array(w * h);
  for (const x of board.boxes) box[x] = 1;
  let player = board.player;
  let pushes = 0;
  for (const ch of moves.replace(/\s+/g, '')) {
    const lower = ch.toLowerCase();
    const dir = DIRS.find((d) => d.step === lower);
    if (dir === undefined) return -1;
    const x0 = player % w;
    const y0 = (player - x0) / w;
    const nx = x0 + dir.dx;
    const ny = y0 + dir.dy;
    if (nx < 0 || nx >= w || ny < 0 || ny >= h) return -1;
    const next = ny * w + nx;
    if (wall[next] === 1) return -1;
    if (box[next] === 1) {
      const bx = nx + dir.dx;
      const by = ny + dir.dy;
      if (bx < 0 || bx >= w || by < 0 || by >= h) return -1;
      const beyond = by * w + bx;
      if (wall[beyond] === 1 || box[beyond] === 1) return -1;
      box[next] = 0;
      box[beyond] = 1;
      pushes++;
    }
    player = next;
  }
  for (let i = 0; i < box.length; i++) {
    if (box[i] === 1 && goalSet[i] === 0) return -1;
  }
  return pushes;
}

function solveLevel(text: string, budget: Budget): string {
  try {
    const board = parseLevel(text);
    if (board.player < 0 || board.boxes.length === 0) return '';
    // A level already solved needs no moves (the empty answer is valid).
    if (board.boxes.every((x) => board.goalSet[x] === 1)) return '';
    const sol = solveByRooms(board, budget);
    if (sol === null) return '';
    return replayPushes(board, sol.moves) >= 0 ? sol.moves : '';
  } catch {
    // Never let one bad level sink the whole set: an empty answer is valid
    // (0 points) and keeps every other level's answer in play.
    return '';
  }
}

const budget: Budget = { used: 0, limit: TOTAL_STATE_CAP };
for (const id of readdirSync(I).sort()) {
  let moves = '';
  try {
    moves = solveLevel(readFileSync(join(I, id, 'level.txt'), 'utf8'), budget);
  } catch {
    moves = '';
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), `${moves}\n`);
}
