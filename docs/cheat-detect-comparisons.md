# Cheat Detect comparison audit · 1 January 2027

## Findings in 95861a2

The importer requested separate sites and time controls. The scoring tables then treated the same numeric rating as equivalent across sites and applied fixed speed offsets. Per-game PGN inference used an eight-minute rapid cutoff on both sites. Missing formats could silently use blitz. The dashboard also used Lichess lifetime counters in a format-specific label, compared trimmed loss with a different loss measure, and showed fixed ranges as normal play.

## Source contracts

| Source | Game rating and format | Current profile context |
| --- | --- | --- |
| [Chess.com public API](https://www.chess.com/news/view/published-data-api) | Rated standard monthly archive, white and black rating fields, time_class | chess_bullet, chess_blitz or chess_rapid, using last.rating and that record alone |
| [Lichess game export](https://github.com/lichess-org/api/blob/master/doc/specs/tags/games/api-games-user-username.yaml) | Rated standard export, players by colour, speed and matching perf | perfs for that speed only. All-format wins and counts stay out of the format summary. |

Current ratings never substitute for the rating recorded when a game was played. [Lichess explains why ratings cannot be transferred across sites](https://lichess.org/page/rating-systems).

Imported classifications take precedence. For pasted games, read Site and TimeControl and add 40 increments to the base time. [Chess.com](https://support.chess.com/en/articles/8705367-why-are-there-different-ratings-in-live-chess) starts rapid at 600 seconds. [Lichess](https://github.com/lichess-org/scalachess/blob/master/core/src/main/scala/Speed.scala) starts rapid at 480 and classical at 1500. Unsupported, unknown and mixed pools receive no combined score. Pasted headers are self-reported.

## What the reference range means

1. Keep games from one site and one speed with at least ten checked decisions on each side. Require both ratings to be within 150 points of each other and the median player rating of the candidate games. Exclude known provisional and explicitly casual games.
2. Measure both sides using the same positions filter, depth and scoring functions. A big mistake loses at least 100 centipawns. Its frequency is the share of checked decisions. Trimmed loss excludes the worst tenth within each game on both sides.
3. Average rematches by opponent. Compare the player's mean across these opponents with their median. The displayed bands cover the 25th to 75th percentiles of opponent results. A higher-is-better measure must reach the upper quartile and clear its minimum margin. For loss or mistakes, use the lower quartile. The minimum gaps are five percentage points for accuracy or engine agreement, four for mistakes, 12 centipawns for trimmed loss and two percentage points for weighted loss.
4. Withhold the index below four distinct opponents or 60 decisions per side. A full sample requires five and 120 respectively. Recalculate ranges after removing one game, keeping the original rating window. Omit subsets below the minimum.
5. A separate time-pressure check uses the final tenth of the estimated time budget with a 30-second cap. Absolute opening pace is descriptive only.

These thresholds are ChessReview heuristics. The reviewed public endpoints do not supply population distributions for this engine configuration. [Chess.com accuracy](https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined) and [Lichess accuracy](https://lichess.org/page/accuracy) are separate full-game metrics. This report uses selected positions. A run of wins, an unbalanced set of opponents or repeated openings can affect the comparison. Opponents are not verified controls. The score cannot establish guilt, innocence or a calibrated probability of assistance.

## Verification

Run `npm test -- src/fair server/fairGames.test.mjs` for importer, clock, summary and report regressions. Synthetic tests span the six supported pools and game ratings of 650, 1450, 2250 and 3150. Live spot checks compared both game ratings with PGN headers in 12 Chess.com blitz, 30 Chess.com rapid and 30 Lichess rapid records. All 72 matched. These checks verify the data path. Measuring detection quality would require independent held-out samples split by account, site, rating and speed, with false-positive rates reported separately.
