# Trailer pipeline (dev only, never shipped)

Makes the 40-second trailer from real game footage. Needs this checkout's Vite on
port 5180 and a headless Chrome with its own profile on debug port 9340:

    npx vite --port 5180 --strictPort
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
      --remote-debugging-port=9340 --user-data-dir=$TRAILER_ROOT/udata \
      --window-size=1920,1080 --use-angle=metal --ignore-gpu-blocklist --mute-audio

Output goes to `$TRAILER_ROOT` (default `~/.cache/drunk-nascar-trailer`), outside the repo.
Run the Python with `python3 -I`.

1. Capture the takes (`../takes.js`; virtual time, 8 steps of 1/240 s per frame, 180° shutter):
   `capture.py intro`, `capture.py drive`,
   `capture.py chase --opts '{"cams": "ext"}' --out $TRAILER_ROOT/frames/chase_ext` (and `int`),
   `capture.py crash --opts '{"cams": "ext", "talk": false}' --out $TRAILER_ROOT/frames/crash_ext`.
2. Re-render each take's game sound offline: `sfx.py $TRAILER_ROOT/frames/<take>` (the game's
   own Audio class on an OfflineAudioContext, fed every logged call and the shot camera).
3. Title cards: `cards.py $TRAILER_ROOT/cards 93 140`.
4. Cut, score, mix and encode: `edit.py OUT.mp4` (the shot list is `EDL` at the top).

`sheet.py` makes frame-numbered contact sheets for picking cuts; `ev.py` and `look.py`
evaluate JS or grab a still in the capture page.
