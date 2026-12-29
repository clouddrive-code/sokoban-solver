# sokoban-solver

[简体中文](README.zh-CN.md)

A push-optimal Sokoban solver. It answers every instance of a set in one run: each level is a one-square hallway with one to four small rooms off it, and a box can never leave its room, so the level optimum is the sum of the rooms' optima and each room is solved on its own with breadth-first search over pushes (a state is the boxes plus the player's reachable region), pruned by dead squares and frozen 2x2 blocks. Push-optimal matters: a level is worth 1,000 points at P* pushes and under half at even one push over.

## How it works

- `main.ts` is the entrypoint (`node main.ts`, Node 22, standard library only, no network, no clock). It reads `/input/<id>/level.txt` (XSB) and writes `/output/<id>/solution.txt` (LURD moves, one letter a step) for all 5 instances in one run, inside the 60-second wall budget.
- Room split: the dead squares of the player's (hallway) row are cut out of the floor; each remaining part holding boxes is a room. Other rooms' boxes stand as walls while a room is solved, and the player walks on from room to room.
- Inside a room: BFS over pushes in push order, so the first solved state is push-optimal. States are keyed by the sorted boxes plus the player's reachable region (named by its lowest square). Dead squares are found by pulling boxes back from the goals; frozen 2x2 blocks of walls and boxes with a box off its goal are pruned. Budgets count states, never the clock, so two runs write byte-identical answers.
- Every answer is replayed before it is written (a step into a wall, or a push into a wall or another box, is illegal): a level the search gives up on gets an empty answer, which is valid format and keeps the other levels' answers in play.

## Verification (measured, not assumed)

- Practice set (kit): score 1,000,000, passed 1/1, all 5 instances at P* (13, 16, 29, 47, 60 pushes), ~1.6 s of the 60 s budget, two runs byte-identical.
- A freshly drawn set from the kit generator (unseen seed): score 1,000,000, all 5 at P* (12, 16, 33, 45, 65 pushes), ~1.0 s.
- Differential vs an independent brute-force push search (explicit player positions, no region normalisation, no deadlock pruning): 200/200 fuzz levels agree on the push count, 0 disagreements; whole-level brute force agrees on the two smallest practice levels (13, 16 pushes).

## Run it

```sh
mkdir -p out && INPUT_DIR=practice/input OUTPUT_DIR=out node main.ts
```

## Licence

MIT — see LICENSE.
