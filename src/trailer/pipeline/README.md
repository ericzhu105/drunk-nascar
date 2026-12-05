# Trailer pipeline (dev only, never shipped)

Makes the trailer from real game footage: 1920x1080 at 60 fps, the game as you play it on a
computer (its HUD, first person) plus a few outside angles.
Needs this checkout's Vite on port 5180 and a headless Chrome with its own profile on a
debug port (9340 by default; set `CDP_PORT` to run a second Chrome and capture two takes at once):

    npx vite --port 5180 --strictPort
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
      --remote-debugging-port=9340 --user-data-dir=$TRAILER_ROOT/udata \
      --window-size=1920,1080 --use-angle=metal --ignore-gpu-blocklist --mute-audio

Output goes to `$TRAILER_ROOT` (default `~/.cache/drunk-nascar-trailer`), outside the repo.
Run the Python with `python3 -I`. Don't edit anything under `src/` while a capture runs:
Vite reloads the page and the capture dies.

## v3 (current): backstory, the drinking and driving, the school

About 31 s in three acts: the game's opening scene, the school run in first person with the
shots of vodka, and the last 100 m to Maple Street Preschool from four cameras, cut to black
on the stop, then the title. No fact card, no end screen, no police.

1. Capture the takes (`../takes.js`; virtual time, 4 steps of 1/240 s per frame, 2 of them
   averaged for a 180° shutter) into `$TRAILER_ROOT/v2/frames/<take>`, each with
   `--q 92 --out $TRAILER_ROOT/v2/frames/<take>`:
   - `run_fp`: `capture.py play --opts '{"cams": "fp", "cops": false, "school": true, "len": 80, "tail": 2.5}' --max 6000`:
     the opening scene, then an autopilot school run in first person with the real swigs, no police.
   - `arrive_fp`, `arrive_low`, `arrive_kids`, `arrive_side`: `capture.py arrive --max 1500` with
     `--opts` set to `'{"cams": "fp"}'`, then
     `'{"cams": "still", "pos": [154.5, 0.6, 178], "at": [162, 1.0, 112], "fov": 32}'`, then
     `'{"cams": "kids"}'`, then
     `'{"cams": "still", "pos": [147, 1.4, 117], "pos2": [148.4, 1.4, 117.5], "dolly": 9, "at": [175, 3.5, 121.5], "fov": 40}'`.
     It's one staged arrival (heading north, the sun behind) with the same stop in every take.

   `events.py <take dir>` lists what happens when (mode, camera, swigs, cutscenes);
   `sheet.py` makes frame-numbered contact sheets for picking cuts; `look2.py` grabs stills
   from several candidate cameras around one spot.
2. Re-render each take's game sound offline: `sfx.py <take dir> --clear` (the game's own Audio
   class on an OfflineAudioContext, fed every logged call; `--clear` keeps the drunk muffle open).
3. Title card: `cards.py $TRAILER_ROOT/v2/cards 0 220 --h 1080 --fps 60`.
4. Storyboard (optional): `board.py SPEC.json OUT.jpg` lays out stills with the shot notes.
5. Cut, score, mix and encode: `edit3.py OUT.mp4`. The shot list is `cut_v3.py`. The sound
   design (whooshes, impacts, glass, metal, horn, tyre screech) is synthesized in `sfxlib.py`
   and the score in `edit3.py`; nothing is downloaded and there are no voices. `STEMS=1`
   prints the levels second by second; `AUDIO_ONLY=1` stops before the encode.
   `verify.py OUT.mp4` then checks the streams, runs of frozen frames, cuts and loudness.
6. The film score (v4, the same cut): `edit4.py OUT.mp4` scores it with a felt piano and strings in
   A minor, a heartbeat that quickens through the drive, a low note on every bottle with the piano
   further out of tune each time, silence and a ringing ear at the head-on, strings climbing over a
   cello ostinato and toms into the school, and a stop with the car. `REMUX=<an earlier render of
   this cut>` keeps that render's picture and replaces only the sound (about a minute).

## v2 and v1

v2 (`cut_v2.py`, `edit2.py`) also had the police chase, the standoff and the 72 mph crash:
`play`, `chase` and `crash` takes in `../takes.js`, captured as shown in commit 3cd8397.
The first cut (30 fps, letterboxed to 1920x816, `edit.py`) is in commit 416353d.
`ev.py` and `look.py` evaluate JS or grab a still in the capture page.
