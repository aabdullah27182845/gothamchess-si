# gothamchess.si

A nice, normal game of chess. Until move two.

A fan-made joke about the Evil GothamChess meme: you play a chill chess bot, it turns, and then it lasers your pieces off the board and offers to do the same to the planet.

**This is an unofficial parody.** It is not made by, affiliated with or endorsed by Levy Rozman, GothamChess or Chess.com. The villain is an original 3D cartoon. There are no photos or recordings of him, no voice clones and no Chess.com assets in here, and the bot's lines were written for this site.

**Levy: the domain is yours, free.** [Open an issue](https://github.com/aabdullah27182845/gothamchess-si/issues/new?title=Domain%20handover) and it will be handed over.

## Pages

| Path | What it is |
| --- | --- |
| `/` | The game |
| `/?reel` | The game plays itself with the controls hidden, for screen recording. Tap once to start. |
| `/takeover/` | Laser every chess piece on Earth |
| `/system-card/` | The safety evaluation. It went badly. |
| `/handover/` | The honest page |

## Run it

```sh
npm install
npm run dev
npm run build   # static output in dist/
```

Vite, three.js and chess.js. Sound effects are synthesised in the browser. The voice is a stock text-to-speech preset, processed to sound worse each turn. Map data is Natural Earth (public domain), regenerated with `npm run land`.
