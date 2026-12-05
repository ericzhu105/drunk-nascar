# The v7 shot list: v6 cleaner, smoother and shorter (30.0 s, the drop at 12.0 s).
# - No CAR HEALTH card and no controls line in any first-person shot. Shots up to frame 1237 take
#   their picture from run_fp2 / arrive_fp2 (the same runs, filmed again with the card and the
#   controls hidden); the rest are run_fp frames with both painted out (hudfix.py), 'hud': 1.
# - The flashback dips to white: the rewind takes three beats, eases from 1x up to 3.5x, drains
#   the colour and hazes over into white, and the morning fades up out of the white.
# - The middle is shorter: the backstory is 19 beats instead of 25 (it opens on "He's been
#   drinking since breakfast.", without "Dad's having a bad day.") and SHOT #2 is gone.
# Every cut is on edit7.py's 140 bpm grid: the cold open on beat -28, the morning on -19, the
# backstory's cuts on -15, -10 and -6, the drop on 0, the head-on on 14, SHOT #4 on 16, the
# school on 20, the stop on 30 and the title on 32.
# (source, first frame, end frame (exclusive), options): see edit4.py and edit7.py for the
# options; 'rewind' plays `src` backwards from `from`, its speed going through `speed` (x real
# time) on a curve of power `ease`; 'pic' takes the picture from another take of the same run.
GAME_GAIN = {'run_fp': 4.2, 'arrive_fp': 3.6, 'arrive_low': 3.6, 'arrive_kids': 3.4, 'arrive_side': 3.6}
FULL = (960, 540, 1920)
NOHUD = (757, 654, 1515)  # x 0-1515, y 228-1080: the BAC, the shot and the caption in; the pursuit banner out
EDL = [
    # The cold open: the flash-forward, then the rewind into white.
    ('run_fp', 3098, 3252, {'cue': 'cold', 'hud': 1, 'zoom': (NOHUD, NOHUD)}),
    ('rewind', 0, 77, {'src': 'run_fp', 'from': 3251, 'speed': (1.0, 3.5), 'ease': 2, 'hud': 1,
                       'zoom': (NOHUD, (757, 654, 1400))}),
    # The backstory, under the intro (cuts on beats -15, -10 and -6 before the drop).
    ('run_fp', 158, 261, {'cue': 'open', 'win': 40, 'g': 2.0, 'zoom': (FULL, (960, 530, 1840))}),
    ('run_fp', 326, 455, {'g': 2.0, 'zoom': (FULL, (980, 540, 1850))}),
    ('run_fp', 461, 564, {'g': 2.0, 'zoom': (FULL, (1190, 540, 1460))}),  # the vodka
    ('run_fp', 610, 764, {'in': 1, 'g': 1.5, 'zoom': (FULL, (1000, 560, 1700))}),  # "What are you drinking?" "Is that juice?"
    # The drive: the drop on SCHOOL RUN, then a bar per shot of vodka.
    ('run_fp', 826, 929, {'cue': 'run', 'pic': 'run_fp2'}),
    ('run_fp', 1140, 1243, {'pic': 'run_fp2'}),  # SHOT #1
    ('run_fp', 1726, 1931, {'hud': 1, 'marks': [('headon', 1880)], 'ev': [(1846, 'horn', 0.5, 0.15), (1864, 'screech', 0.4, 0), (1880, 'crunch', 0.6, 0), (1880, 'glass', 0.4, 0), (1880, 'hitlo', 0.35, 0)]}),  # SHOT #3 into the head-on
    ('run_fp', 2036, 2139, {'cue': 'drop2', 'hud': 1}),  # SHOT #4: the second drop
    # The school, four cameras on one arrival; the music stops with the car.
    ('arrive_low', 109, 212, {'cue': 'school', 'zoom': (FULL, (1000, 530, 1760)), 'ev': [(146, 'whoosh', 0.5, 0.7)]}),
    ('arrive_fp', 212, 263, {'pic': 'arrive_fp2', 'ev': [(240, 'screech', 0.5, 0)]}),
    ('arrive_kids', 263, 315, {'in': 1, 'ev': [(263, 'screech', 0.4, 0)]}),
    ('arrive_side', 315, 386, {'marks': [('stop', 366)], 'ev': [(322, 'screech', 0.45, 0.35), (364, 'hitlo', 0.3, 0)]}),
    ('black', 0, 32, {'cue': 'black'}),
    ('card:logo', 1, 261, {'cue': 'logo', 'zoom': (FULL, (960, 540, 1840))}),  # the third drop
]
