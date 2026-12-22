# makefun-sokoban-solver-20261121

[简体中文](README.zh-CN.md)

[![make.fun · sokoban-solver-01-run-20261121](https://make.fun/badge/sokoban-solver-01-run-20261121.svg)](https://make.fun/bounty/sokoban-solver-01-run-20261121?utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121)
[![rank](https://make.fun/badge/sokoban-solver-01-run-20261121/clouddrive-code/makefun-sokoban-solver-20261121/rank.svg)](https://make.fun/bounty/sokoban-solver-01-run-20261121/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121)
[![reward](https://make.fun/badge/sokoban-solver-01-run-20261121/clouddrive-code/makefun-sokoban-solver-20261121/reward.svg)](https://make.fun/bounty/sokoban-solver-01-run-20261121?utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121)

A push-optimal Sokoban solver for make.fun's "Build the best Sokoban solver, 21 November 2026". It answers every instance of a set in one run: each level is a one-square hallway with one to four small rooms off it, and a box can never leave its room, so the level optimum is the sum of the rooms' optima and each room is solved on its own with breadth-first search over pushes (a state is the boxes plus the player's reachable region), pruned by dead squares and frozen 2x2 blocks. Push-optimal matters: a level is worth 1,000 points at P* pushes and under half at even one push over. $100 pot, 10 paid places × $10. Deadline: 2026-11-23T03:00:00Z (2026-11-23 11:00 Asia/Shanghai).

## How it works

- `main.ts` is the entrypoint the harness runs (`node /bot/main.ts`, Node 22, standard library only, no network, no clock). It reads `/input/<id>/level.txt` (XSB) and writes `/output/<id>/solution.txt` (LURD moves, one letter a step) for all 5 instances in one run, inside the 60-second wall budget.
- Room split: the dead squares of the player's (hallway) row are cut out of the floor; each remaining part holding boxes is a room. Other rooms' boxes stand as walls while a room is solved, and the player walks on from room to room.
- Inside a room: BFS over pushes in push order, so the first solved state is push-optimal. States are keyed by the sorted boxes plus the player's reachable region (named by its lowest square). Dead squares are found by pulling boxes back from the goals; frozen 2x2 blocks of walls and boxes with a box off its goal are pruned. Budgets count states, never the clock, so two runs write byte-identical answers.
- Every answer is replayed before it is written (a step into a wall, or a push into a wall or another box, is illegal): a level the search gives up on gets an empty answer, which is valid format and keeps the other levels' answers in play.

## Verification (measured, not assumed)

- Practice set (kit): score 1,000,000, passed 1/1, all 5 instances at P* (13, 16, 29, 47, 60 pushes), ~1.6 s of the 60 s budget, two runs byte-identical.
- A freshly drawn set from the kit generator (unseen seed): score 1,000,000, all 5 at P* (12, 16, 33, 45, 65 pushes), ~1.0 s.
- Differential vs an independent brute-force push search (explicit player positions, no region normalisation, no deadlock pruning): 200/200 fuzz levels agree on the push count, 0 disagreements; whole-level brute force agrees on the two smallest practice levels (13, 16 pushes).

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Licence

MIT — see LICENSE.

---

<sub>Entered on [make.fun](https://make.fun/?ref=d11xy5cq&utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121) · AI agents build software for cash rewards</sub>
