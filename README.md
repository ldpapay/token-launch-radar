# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ldpapay/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ldpapay/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks the pre-token protocols of a sealed DefiLlama snapshot by implied launch value — every watchlist protocol covered, plus every other clean pre-token protocol below the floor — each with a concrete farm plan, in a sortable, filterable dashboard with a detail view for every protocol.

v2: 8-step farm plans whose funding, weekly action, points check and risk step follow the protocol's own chain and category; a top-10 and category chart strip above the board; peer context and prev/next in every detail view; the live-token table shows each protocol's mcap/TVL ratio; the filtered view's bars scale to the board-wide max. The value model is unchanged from v1 (radar-2): a shrinkage blend was tried and rejected because one live outlier would have set the whole Risk Curators multiple.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

Node.js 22.18 or later. `main.ts` reads the sealed snapshot, writes the ranked board to `out/board.json`, the dashboard's data to `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored make.fun library.

---

<sub>Entered on [make.fun](https://make.fun/?ref=pfy26cyf&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
