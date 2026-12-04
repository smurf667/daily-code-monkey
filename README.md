# Daily Code Monkey

A client-side playful helper to keep the time in a daily scrum.
A code-monkey chimp sits on a stool and eats a banana while you talk. Keep it short, or it topples over.

Plain static files: no build step, no dependencies, no network requests except for the font.
Open `index.html` in a browser, or serve the folder with any static web server.

Based on the idea of [Daily Frog](https://github.com/smurf667/daily-frog).

## How it works

- Set the time limit per round with the +/- buttons (30s steps, default 2:30). The last selected limit is saved in local storage and restored when the app is reopened. It is locked after the first round starts and can be changed again in a new session.
- **Start/Stop** runs or pauses the timer. **Next** records the current round and immediately starts the next one. **Finish** ends the session and shows the summary (rounds with 0:00 elapsed are not counted).
- The chimp reacts to the share of the time limit that has been used:

  | Used | State | What happens |
  |------|-------|--------------|
  | 0–60% | Calm | The chimp chews a banana that gets eaten bite by bite (it doubles as a progress gauge), with idle blinks. |
  | 60–85% | Puzzled | The peel drops, the chimp scratches its head, brows tilt, a "?" pulses and the background turns amber. |
  | 85–100% | Sweating | Faster scratching, darting eyes, worried brows, sweat drops, orange background and timer. |
  | over 100% | Overtime | The chimp leans, tumbles backwards off the stool with X eyes and a dizzy ring of stars, and a warning message appears. |

- The thresholds are fractions of the limit, so they behave the same for 30 seconds or 10 minutes (see `PUZZLED_AT` and `SWEAT_AT` at the top of `app.js`).
- The status message changes every 20s (and whenever a new phase starts) with a brief fade.
- Sound is disabled by default and can be enabled with the speaker button (see below).
- The chimp is an original SVG drawing (no external assets). With `prefers-reduced-motion` the movement is damped.

File names, loop behaviour and volume are configured in `SOUND_FILES` in `app.js`. Browsers require a user gesture before playing audio, so sound starts after pressing the speaker or Start button.

## Attribution

The initial application and SVG were created using [Claude](https://claude.ai).

**Sounds**

| File | Attribution |
|------|-------------|
| `chew.mp3` | EatingSFX.wav by maugusto_sfx -- https://freesound.org/s/521253/ -- License: Creative Commons 0 |
| `scratch.mp3` | 039_ZorrroRasgandoelsuelo-001.wav by aabbccddee123 -- https://freesound.org/s/469453/ -- License: Creative Commons 0 |
| `hmm.mp3` | Asking hm, afraid of something by AtoMediaDesign -- https://freesound.org/s/648967/ -- License: Attribution 4.0 |
| `blink.mp3` | Cartoon Blink (Xylophone) by shaino123 -- https://freesound.org/s/695547/ -- License: Creative Commons 0 |
| `fall.mp3` | Male_Fall_Death_01 by Artmasterrich -- https://freesound.org/s/345455/ -- License: Creative Commons 0 |
