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

## v7 (current): no car-health card, a smoother flashback, a shorter middle

`cut_v7.py`, made with `edit7.py OUT.mp4` (30 s, the drop at 12.0 s):

- No CAR HEALTH card and no controls line in the first-person shots.
  - New takes are filmed without them: add `"nocar": true, "nokeys": true` to `--opts`.
    `director.js` hides both but keeps their space, so nothing else on the HUD moves.
    `run_fp2` and `arrive_fp2` are `run_fp` and `arrive_fp` filmed that way.
  - `run_fp` can't be filmed again past frame 1237. From there the game stops being
    deterministic: three captures part at frames 1238-1240, and the second run has no head-on.
    So shots up to 1237 take their picture from `run_fp2` (`'pic'`). The later ones (SHOT #3
    into the head-on, SHOT #4, the cold open) have both painted out (`'hud': 1`, `hudfix.py`).
  - How `hudfix.py` paints out the card. The card is a frosted panel: about 36% of the blurred
    scene behind it shows through its tint. `fitcard.py` fits that per pixel where the two runs
    match and writes `$TRAILER_ROOT/v7/cardfit.npz` and `keysmask.npy`. Inverting the fit gives
    back the blurred scene under the card. The card's text is filled in from around it, and the
    edge is blended into the real scene.
  - It also handles two things that cross the card, both from the game's CSS:
    - the BAC panel's gold ring on each swig;
    - the crash, where the card shakes and flashes red under the white flash. In those frames
      the card is found by matching its text, and its tint is matched to the scene around it.
  - The controls line is thin text over the road, so it's inpainted.
  - What's left is a softer patch where the card was. It's hard to see at full speed.
- The flashback dips to white.
  - The rewind now takes three beats. It eases from 1x up to 3.5x, the colour drains, and it
    hazes over into white.
  - The morning fades up out of the white, and its colour comes back over a second.
  - In the sound, the rewind closes down and fades into the white. Air swells into the white
    and the pad swells in under it. The beat comes up muffled over two beats, and there's no
    boom.
- The middle is shorter.
  - The backstory opens on "He's been drinking since breakfast." ("Dad's having a bad day." is
    gone) and runs 19 beats instead of 25.
  - SHOT #2 is gone. The score loses its bar, and every later cut moves up four beats.

Checks are the same as v6's, but with the grid at `12.0,140`.

## v6: v5 with a cold open in the car

The trailer opens with three seconds in the car at the worst of the drive, before the backstory
(`cut_v6.py`, 33.5 s):

- SHOT #7 at 50 mph, BAC 0.095 and over the limit, with Leo saying "Daddy, please stop drinking!
  You could crash!".
- It's cropped to x 0-1515, y 228-1080, so the game's pursuit banner stays out of frame and the
  BAC, the shot and the caption stay in.
- The beat plays at full tilt for six beats. On the seventh, it rewinds: the picture runs
  backwards, the colour drains, and the picture and sound speed up from 1x to 8x. Then it
  whites out into the morning.
- From there it's v5. The first backstory shot is 29 frames shorter, so every cut stays on the
  grid (the drop is at 13.7 s).

`edit6.py OUT.mp4` makes it. It works the same way as `edit5.py` (`STEMS`, `AUDIO_ONLY`, `REMUX`),
with a `rewind` source in the shot list. Two other changes from `edit5.py`:

- Flashes and bumps land on the frame nearest their beat, so a cut's first frame gets its flash
  (v5 could miss it by a frame).
- It repairs two dropped samples in `run_fp`'s sound, at 19.60 s and 19.86 s, just before a swig.
  Each was a one-sample tick, and v5 had them too. `declick` replaces any sample that jumps away
  from smooth neighbours and straight back. The swigs' own sharp starts are left alone.

Checks are the same as v5's, but with the grid at `13.7167,140`.

## v5: the phonk cut

v3's story re-cut to a 140 bpm drift-phonk beat, every cut on a beat (`cut_v5.py`, 31 s):

- The backstory runs under a muffled build: an 808 cowbell riff in F minor, then kick and clap,
  then hats and a distorted 808, the low-pass opening bar by bar; the bar before the drop loses
  its bass, rolls a snare and leaves the last beat empty for a reversed crash.
- The drop lands on SCHOOL RUN, then a bar per shot of vodka (a crash on each); the beat ducks
  under the gulps.
- A tape stop runs into the head-on, then silence, a boom and a riser into the second drop
  (SHOT #4).
- It gets harder into the school (16th hats, the riff doubled an octave up). The beat cuts dead
  when the car stops.
- The title slams in on the third drop. Two bars, then the last hit.

The picture bumps on the claps, punches in on the cuts and flashes on the drops.

1. Title card: `cards.py $TRAILER_ROOT/v2/cards5 0 260 --h 1080 --fps 60 --slam` (no fade in: it
   drops in on the beat).
2. `edit5.py OUT.mp4`: cut, beat, mix (-12.5 LUFS) and encode. Everything is synthesized in the
   script (no samples, nothing downloaded, no voices). `STEMS=1` prints each instrument's level in
   the first drop and the levels second by second, and writes `v2/edit/music.wav`;
   `AUDIO_ONLY=1` makes the sound only (seconds); `REMUX=<an earlier render of this cut>` keeps its
   picture.
3. Checks: `verify.py OUT.mp4`; `spec.py IN.wav OUT.png --beats 11.2,140` draws a spectrogram on the
   beat grid; `clicks.py OUT.mp4 --grid 11.2,140` lists spikes no drum hit explains;
   `diffscan.py FRAMES take:a-b ...` finds the game's own camera cuts, so a shot can be moved onto a
   beat without crossing one.

## v3: backstory, the drinking and driving, the school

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
