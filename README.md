# Tournament games for ChessReview

The game data in the bundled snapshot and on the fide-data branch is adapted from [Lichess Broadcasts](https://database.lichess.org/#broadcasts) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The derived game data is shared under the same licence. ChessReview filters finished games for FIDE IDs, date and time control, extracts ratings, results and the first eight plies, and groups them for lookup. Coverage depends on event publication and tag quality. These records are a sample of published play.

The refresh workflow runs daily and after changes to the importer on main. It reads recent completed broadcasts and backfills the previous six monthly archives once each. Each game expires after 180 days. The browser retrieves one JSON file per distinct FIDE ID remainder modulo 512, then selects up to 80 games per player per format. Only the remainder is sent to the static host. Changing colors or format reuses those records. Personal PGNs are processed locally.

Run `node scripts/fide-games.ts /tmp/fide-index` with Node 24 in the application checkout to build a local index. Reuse that directory to avoid repeating downloads. The workflow publishes only the data and documentation to the dedicated branch and disables Vercel builds there.

The fallback snapshot uses the following Lichess broadcast exports with clocks and comments disabled. Rebuild it from the corresponding files with

```sh
node scripts/fide-games.ts public/fide-broadcasts.json standard=tiF6tzsb.pgn rapid=wUgQa6Qd.pgn blitz=6IfWO9Z4.pgn blitz=PVuyLaQd.pgn
```

- [Hong Kong International Open](https://lichess.org/api/broadcast/tiF6tzsb.pgn)
- [World Rapid Open](https://lichess.org/api/broadcast/wUgQa6Qd.pgn)
- [World Blitz Open](https://lichess.org/api/broadcast/6IfWO9Z4.pgn)
- [World Blitz Finals](https://lichess.org/api/broadcast/PVuyLaQd.pgn)
