# pixel-duel

[![CI](https://github.com/wonderful-guy/pixel-duel/actions/workflows/ci.yml/badge.svg)](https://github.com/wonderful-guy/pixel-duel/actions/workflows/ci.yml)

An original 16-bit style one-on-one fighting game that runs in the browser, for two players on one keyboard or one player against the CPU.

**Play it:** https://wonderful-guy.github.io/pixel-duel/

![Screenshot](docs/screenshot.png)

Everything on screen is drawn in code and every sound is synthesized. There are no image files, no audio files and no runtime dependencies. The fighters, moves, stages and music are my own.

## What it does

- Four fighters with different size, speed, reach and health. Each has six normal attacks, two special moves and two finishers.
- Two players on one keyboard, or one player against a simple CPU.
- Blocking with high and low guard, chip damage, pushback, knockdowns, projectiles that cancel each other.
- Motion inputs for special moves (for example Down, Forward, Punch) with a short input buffer.
- Combos: normals cancel into specials, and each extra hit does less damage.
- Best of three rounds with a 60 second timer.
- Win the match by knockout and you get five seconds to enter a finisher. Each fighter has a plain one and a harder Overdrive finisher. It is cartoon violence: opponents get turned to stone, sealed in wax, floated off in a bubble.
- Two stages, hit sparks, screen shake, hit-stop, a chiptune loop, pause, restart, mute.
- A light page around the game: the screen sits in a frame and scales by whole pixels when there is room, with buttons for mode, pause and sound, a controls card whose keycaps light up as you press the keys, and a tabbed move list for every fighter.

![Tallow throws an Ember Bolt while Pikko jumps in](docs/gameplay.png)

![Ilva's Still Life finisher](docs/finisher.png)

## Controls

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | A / D | Left / Right |
| Jump | W | Up |
| Crouch | S | Down |
| Punch | F | J or Numpad 1 |
| Kick | G | K or Numpad 2 |
| Block | H | L or Numpad 3 |

| Key | What it does |
| --- | --- |
| Enter | Confirm in menus, pause during a fight |
| Esc or P | Pause and resume. The pause screen shows the move lists for both fighters |
| R (while paused) | Restart the match |
| M | Sound on or off |

Against the CPU, player 1 can also use the arrow keys and J, K, L.

Hold Block to guard. A standing guard stops everything except sweeps. A crouching guard (Down + Block) stops sweeps but not jump attacks.

## Move lists

"Forward" means toward the opponent, "Back" means away. Tap the keys one after another, then the button. Special moves need the whole motion inside about half a second.

| Fighter | Special move | Input |
| --- | --- | --- |
| Brakka | Rivet Shot (projectile) | Down, Forward, Punch |
| Brakka | Piston Rush (charge) | Back, Forward, Kick |
| Ilva | Gale Slice (projectile) | Down, Forward, Punch |
| Ilva | Rising Draft (anti-air) | Down, Back, Kick |
| Tallow | Ember Bolt (projectile) | Down, Back, Punch |
| Tallow | Flare Wheel (rolling attack) | Down, Forward, Kick |
| Pikko | Tongue Lash (long poke) | Back, Forward, Punch |
| Pikko | Pond Hop (leaping stomp) | Down, Back, Kick |

Finishers work only in the "Showtime" window after the last round is won by knockout. You have 1.5 seconds for a finisher input and 2.5 seconds for an Overdrive input.

| Fighter | Finisher | Input | Overdrive finisher | Input |
| --- | --- | --- | --- | --- |
| Brakka | Scrap Press | Down, Down, Forward, Punch | Magnet Storm | Back, Forward, Down, Up, Kick, Kick |
| Ilva | Still Life | Forward, Down, Forward, Kick | Thousand Leaves | Down, Back, Up, Forward, Punch, Punch |
| Tallow | Wax Seal | Back, Back, Down, Punch | Lights Out | Down, Up, Back, Forward, Kick, Kick |
| Pikko | Bubble Up | Down, Up, Down, Kick | Lily Launch | Forward, Forward, Back, Down, Punch, Punch |

## Quick start

```
git clone https://github.com/wonderful-guy/pixel-duel.git
cd pixel-duel
npm install
npm start
```

Then open http://localhost:5173/ (the terminal prints the address, and picks the next free port if 5173 is taken).

## Run it on macOS

You need Node 22.13 or newer. With [nvm](https://github.com/nvm-sh/nvm):

```
nvm install 22
nvm use 22
git clone https://github.com/wonderful-guy/pixel-duel.git
cd pixel-duel
npm install
npm start
```

Open http://localhost:5173/ in Chrome, Firefox or Safari. You should see the title screen with a menu. Press Enter.

## Run it on Windows

Install Node 22 or newer with winget (or with [nvm-windows](https://github.com/coreybutler/nvm-windows)), then in PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
git clone https://github.com/wonderful-guy/pixel-duel.git
cd pixel-duel
npm install
npm start
```

Open http://localhost:5173/ in Chrome, Edge or Firefox.

## Run it on Linux

Install Node 22 with nvm, or from NodeSource on Debian and Ubuntu:

```
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
git clone https://github.com/wonderful-guy/pixel-duel.git
cd pixel-duel
npm install
npm start
```

Open http://localhost:5173/.

## Configuration

The default game needs no configuration. No environment variables, no keys, no database. The only thing stored is the mute setting, in the browser's local storage.

### Optional phone controls

To use one or two phones instead of sharing a keyboard, make a separate Controller+ build. From this folder after installing the usual build tools:

```
git clone --depth 1 --branch v0.40.4 https://github.com/controller-plus/sdk.git ../sdk
npm run build -- --mode phones
npm run preview
```

Open http://localhost:4173/pixel-duel/ on the computer. The build reads the SDK's `src/*.mjs` and `LICENSE.md` directly from Git commit `6576f93d770b32155411834ddc157269d927481c` in the sibling checkout. Keep `dist/sdk/` together. The SDK has its own [Integration License](https://github.com/controller-plus/sdk/blob/6576f93d770b32155411834ddc157269d927481c/LICENSE.md). No SDK install is needed. Run `npm run build` to return to the keyboard-only build. The dev server and Pages use the default game.

- Choose **Connect** in Phone controls. Scan the QR on the computer, choose **Join in your browser**, press Play or Skip, then pick an open player. You can also use **Enter code** on controller.plus when a code is shown. Keep the invitation private.
- Pick P1 for a CPU match. For **2 Players**, either side can use the keyboard or a phone. Scan again for a second phone. Use the D-pad and Choose on the title screen. Select both fighters yourself against the CPU. In two-player mode each player selects their own.
- Keep the phone layout on Auto. Slide around the D-pad for diagonals and motions. Hold Down and Block to guard low. Start pauses and resumes. Use Up, Down and Choose for restart, fighter select and rematch.
- A dropped phone releases its inputs and keeps its seat for up to five minutes. The match keeps running, so pause if needed. Return in the same phone tab. Use Remove to free one seat or Disconnect to end the room. The keyboard always works.

Only Connect or Retry loads the local `sdk/src/relay-host.mjs` and its imports. It asks `https://controller.plus/relay/api/rooms` for a two-phone room and uses the returned WebSocket service for pairing, controller input and private control layouts. Peer links and local pad discovery are off. The game sends its title and ID, not the world or scores. The phones run the service's current web controller. It handles names, session and connection information and [usage counts](https://controller.plus/privacy). Internet access is required for phone play. Relay delay can affect timed moves.

## How it works

```
keyboard ──> key bits ──┐
                        ├──> step(world, p1, p2) ──> world ──> canvas 320x224 ──> scaled to its frame
CPU ───────> key bits ──┘         60 times a second       └──> events ──> sparks, shake, Web Audio
```

- `src/sim/` is the game itself and knows nothing about the browser. `step(world, p1Bits, p2Bits)` advances the match by one frame. It holds the fighter state machine (idle, walk, crouch, jump, attack startup, active and recovery, hitstun, blockstun, knockdown, getup, KO), hitboxes and hurtboxes, damage, the input buffer, rounds and finishers.
  - `fighters.ts`: the roster as plain data. Frame counts, damage, boxes, motions.
  - `input.ts`: key bits, the input history and motion matching.
  - `match.ts`: the step function.
  - `cpu.ts`: the computer opponent. It returns key bits like a player would.
- `src/render/` draws. `sprites.ts` builds each fighter from a small jointed rig: a pose is a set of joint angles, and a per-fighter routine paints the limbs, body and head onto an indexed pixel buffer, then adds an outline. `stage.ts` paints the two backgrounds once into canvases. `fightview.ts` draws the match, the HUD, particles and the finisher scenes. `font.ts` is a 5x7 pixel font written as rows of dots.
- `src/audio/sound.ts` makes every effect from oscillators and filtered noise, and plays the music with a small step sequencer.
- `src/main.ts` runs the fixed timestep loop and the menus.
- `src/app/page.ts` and `src/style.css` are the page around the canvas: the mode, pause and sound buttons, the status line, the live keycaps and the move list. The page reads game state and calls the same functions the keyboard does. The Inter font is bundled, so nothing is fetched from another site.

## Tests

```
npm test
npm run typecheck
npm run build
```

The tests run the simulation directly, with no browser: state transitions, hit detection, high and low blocking, chip damage, the input buffer and motion parsing, combo scaling, round and match flow, every finisher input, full CPU against CPU matches for every pairing, and determinism (the same inputs must give the same world). A few more check that every animation frame of every fighter draws inside its sprite box.

## Deploying

It is a static site. `npm run build` writes it to `dist/`, and `npm run preview` serves that build locally at http://localhost:4173/pixel-duel/.

`.github/workflows/pages.yml` builds and publishes to GitHub Pages on every push to `main`. The build assumes it is served from `/pixel-duel/`. To host it somewhere else, change `base` in `vite.config.ts`.

## Design notes

- Fixed timestep. The simulation always moves in 1/60 second steps, whatever the display refresh rate is. Rendering reads the world and never changes it.
- The simulation is deterministic: no clock, no `Math.random`, and the CPU has its own seeded random numbers. That is what makes long CPU matches usable as tests, and it would make replays or rollback netcode possible later.
- Particles, screen flashes and sound are driven by a list of events the simulation emits each frame. They live outside the simulation, so they can be as random as they like.
- Inputs are stored as key-down events relative to the way the fighter faces. A motion matches if its tokens appear in order within a time window, with other presses allowed in between. That is forgiving enough for a keyboard, where clean quarter circles are hard.
- A fighter's Overdrive input never contains the button that ends their plain finisher, so the plain one can not fire halfway through the longer input.
- Sprites are indexed pixels plus a palette. Mirror matches, the stone and wax looks in finishers and the white hit flash are the same sprite with another palette.
- Chip damage can not end a round. A round always ends on a hit that landed.

## Limitations

- The default build is keyboard only. No physical gamepad support.
- Many keyboards can not report more than a few keys held at once (ghosting). The two players use opposite ends of the keyboard and player 2 can use the numpad for buttons, which helps, and opposite directions held together cancel out instead of sticking. A keyboard with n-key rollover is still the real fix.
- No online play.
- The CPU has one difficulty level.
- The internal picture is 320x224. On small screens it is scaled by a fraction, so pixels are not perfectly even there.
- Tested in Chrome. It uses only standard canvas and Web Audio calls, so current Firefox and Safari should behave the same, but I have not measured them.

## Author

Built by Roman Baranov. [LinkedIn](https://www.linkedin.com/in/deserwantus) · [Portfolio](https://wonderful-guy.github.io) · [GitHub](https://github.com/wonderful-guy)

## License

MIT © Roman Baranov
