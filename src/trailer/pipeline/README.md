# Trailer pipeline (dev only, never shipped)

Makes the trailer from real game footage: 1920x1080 at 60 fps, the game as you play it on a
computer (its HUD and key hints, first person, the chase cam) plus a few outside angles.
Needs this checkout's Vite on port 5180 and a headless Chrome with its own profile on a
debug port (9340 by default; set `CDP_PORT` to run a second Chrome and capture two takes at once):

    npx vite --port 5180 --strictPort
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
      --remote-debugging-port=9340 --user-data-dir=$TRAILER_ROOT/udata \
      --window-size=1920,1080 --use-angle=metal --ignore-gpu-blocklist --mute-audio

Output goes to `$TRAILER_ROOT` (default `~/.cache/drunk-nascar-trailer`), outside the repo.
Run the Python with `python3 -I`. Don't edit anything under `src/` while a capture runs:
Vite reloads the page and the capture dies.

1. Capture the takes (`../takes.js`; virtual time, 4 steps of 1/240 s per frame, 2 of them
   averaged for a 180° shutter, no afterimage smear) into `$TRAILER_ROOT/v2/frames/<take>`,
   each with `--max 4000 --q 92 --out $TRAILER_ROOT/v2/frames/<take>`:
   - `play_fp`: `capture.py play --opts '{"cams": "fp", "len": 34}'`: the game's opening
     scene, then an autopilot school run in first person with the real swigs, police and head-on.
   - `play_tp`: `capture.py play --opts '{"cams": "tp", "len": 34}' --from 760`: the same run
     on the chase cam (it drifts from the first-person run after the police turn up).
   - `chase_fp`, `chase_tp`, `chase_ext`, `chase_int`: `capture.py chase --opts '{"cams": "fp"}'`
     (and `tp`, `ext`, `int`): one staged chase and standoff from four cameras, frame for frame.
   - `crash_pov`: `capture.py crash --opts '{"cams": "pov", "tail": 7}'`; `crash_ext`:
     `capture.py crash --opts '{"cams": "ext", "talk": false}'`: the 72 mph crash and the end screen.

   `events.py <take dir>` lists what happens when (mode, camera, swigs, cutscenes, pursuit);
   `sheet.py` makes frame-numbered contact sheets for picking cuts.
2. Re-render each take's game sound offline: `sfx.py <take dir> --clear` (the game's own Audio
   class on an OfflineAudioContext, fed every logged call; `--clear` keeps the drunk muffle open).
3. Title card: `cards.py $TRAILER_ROOT/v2/cards 0 220 --h 1080 --fps 60`.
4. Cut, score, mix and encode: `edit2.py OUT.mp4`. The shot list is `cut_v2.py`. The sound
   design (whooshes, impacts, glass, metal, horn, police yelps, tyre screech, the HUD blip) is
   synthesized in `sfxlib.py` and the score in `edit2.py`; nothing is downloaded and there are
   no voices. `STEMS=1` prints the levels second by second; `AUDIO_ONLY=1` stops before the
   encode. `verify.py OUT.mp4` then checks the streams, runs of frozen frames, cuts and loudness.

`ev.py` and `look.py` evaluate JS or grab a still in the capture page. The first cut (30 fps,
letterboxed to 1920x816, `edit.py`) is in commit 416353d.
