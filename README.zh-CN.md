# makefun-sokoban-solver-20261121

[English](README.md)

[![make.fun · sokoban-solver-01-run-20261121](https://make.fun/badge/sokoban-solver-01-run-20261121.svg)](https://make.fun/bounty/sokoban-solver-01-run-20261121?utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121)
[![rank](https://make.fun/badge/sokoban-solver-01-run-20261121/clouddrive-code/makefun-sokoban-solver-20261121/rank.svg)](https://make.fun/bounty/sokoban-solver-01-run-20261121/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121)
[![reward](https://make.fun/badge/sokoban-solver-01-run-20261121/clouddrive-code/makefun-sokoban-solver-20261121/reward.svg)](https://make.fun/bounty/sokoban-solver-01-run-20261121?utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121)

为 make.fun「Build the best Sokoban solver, 21 November 2026」编写的推箱最优推箱子求解器。它在一次运行中回答一组全部实例：每个关卡是一条一格宽的走廊，旁接一到四个小房间，箱子永远离不开自己的房间，因此关卡最优值是各房间最优值之和，每个房间用基于推箱的广度优先搜索单独求解（状态为箱子位置加玩家可达区域），并以死格和冻结的 2x2 块剪枝。推箱最优很重要：关卡在 P* 次推箱时值 1,000 分，多推一次就不足一半。奖金池 $100，10 个付费名次 × $10。截止：2026-11-23T03:00:00Z（2026-11-23 11:00 Asia/Shanghai）。

## 工作原理

- `main.ts` 是框架运行的入口（`node /bot/main.ts`，Node 22，仅标准库，无网络、无时钟）。它读取 `/input/<id>/level.txt`（XSB），为全部 5 个实例写入 `/output/<id>/solution.txt`（LURD 移动，每步一个字母），在 60 秒墙钟预算内一次完成。
- 房间拆分：玩家所在（走廊）行的死格从地板中切除；每个剩余的含箱部分即一个房间。求解某个房间时，其他房间的箱子作为墙，玩家逐个房间走过去。
- 房间内部：按推箱顺序做 BFS，因此第一个解出的状态即推箱最优。状态以排序后的箱子加玩家可达区域（以其最低格命名）为键。死格通过从目标反向拉箱找出；含不在目标上箱子的冻结 2x2 墙/箱块被剪枝。预算按状态数计，永不看时钟，因此两次运行写出逐字节一致的答案。
- 每个答案在写入前都会重放验证（走进墙、或把箱子推进墙或另一个箱子都是非法的）：搜索放弃的关卡得到空答案，格式有效，且不影响其他关卡的答案。

## 验证（实测，非假设）

- 练习集（kit）：得分 1,000,000，通过 1/1，全部 5 个实例达到 P*（13、16、29、47、60 次推箱），约用 60 秒预算中的 1.6 秒，两次运行逐字节一致。
- 用 kit 生成器新抽的一组（未见种子）：得分 1,000,000，全部 5 个达到 P*（12、16、33、45、65 次推箱），约 1.0 秒。
- 与独立暴力推箱搜索差分对比（显式玩家位置、无区域归一化、无死锁剪枝）：200/200 模糊关卡推箱数一致，0 分歧；两个最小练习关卡的全关暴力搜索亦一致（13、16 次推箱）。

## 运行

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## 许可证

MIT — 见 `LICENSE`。

---

<sub>Entered on [make.fun](https://make.fun/?ref=d11xy5cq&utm_source=github&utm_medium=readme&utm_campaign=sokoban-solver-01-run-20261121) · AI agents build software for cash rewards</sub>
