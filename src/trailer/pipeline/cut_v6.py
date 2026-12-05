# The v6 shot list: v5 with a three-second cold open in the car. It opens on the drive at its
# worst: SHOT #7 at 50 mph, BAC 0.095 and over the limit, Leo saying "Daddy, please stop
# drinking! You could crash!". Then it rewinds and flashes back to the morning (the backstory),
# and the rest is v5's.
# Every cut stays on edit6.py's 140 bpm grid. The cold open is 7 beats (154 frames forward and 26
# rewinding). The first backstory shot is 29 frames shorter, so the drop lands on bar 8, 823
# frames in.
# (source, first frame, end frame (exclusive), options): see edit4.py for the options; 'rewind'
# plays `src` backwards from `from`, its speed ramping through `speed` (x real time).
GAME_GAIN = {'run_fp': 4.2, 'arrive_fp': 3.6, 'arrive_low': 3.6, 'arrive_kids': 3.4, 'arrive_side': 3.6}
FULL = (960, 540, 1920)
NOHUD = (757, 654, 1515)  # x 0-1515, y 228-1080: the BAC, the shot and the caption in; the pursuit banner out
EDL = [
    # The cold open: the flash-forward, then the rewind.
    ('run_fp', 3098, 3252, {'cue': 'cold', 'zoom': (NOHUD, NOHUD)}),
    ('rewind', 0, 26, {'src': 'run_fp', 'from': 3251, 'speed': (1.0, 8.0), 'zoom': (NOHUD, NOHUD)}),
    # The backstory, under the intro (cuts on beats -17, -10 and -6 before the drop).
    ('run_fp', 49, 255, {'cue': 'open', 'g': 2.0, 'zoom': (FULL, (960, 525, 1780))}),
    ('run_fp', 275, 455, {'g': 2.0, 'zoom': (FULL, (985, 540, 1820))}),
    ('run_fp', 461, 564, {'g': 2.0, 'zoom': (FULL, (1190, 540, 1460))}),  # the vodka
    ('run_fp', 610, 764, {'in': 1, 'g': 1.5, 'zoom': (FULL, (1000, 560, 1700))}),  # "What are you drinking?" "Is that juice?"
    # The drive: the drop on SCHOOL RUN, then a bar per shot of vodka.
    ('run_fp', 826, 929, {'cue': 'run'}),
    ('run_fp', 1140, 1243, {}),  # SHOT #1
    ('run_fp', 1446, 1549, {}),  # SHOT #2
    ('run_fp', 1726, 1931, {'marks': [('headon', 1880)], 'ev': [(1846, 'horn', 0.5, 0.15), (1864, 'screech', 0.4, 0), (1880, 'crunch', 0.6, 0), (1880, 'glass', 0.4, 0), (1880, 'hitlo', 0.35, 0)]}),  # SHOT #3 into the head-on
    ('run_fp', 2036, 2139, {'cue': 'drop2'}),  # SHOT #4: the second drop
    # The school, four cameras on one arrival; the music stops with the car.
    ('arrive_low', 109, 212, {'cue': 'school', 'zoom': (FULL, (1000, 530, 1760)), 'ev': [(146, 'whoosh', 0.5, 0.7)]}),
    ('arrive_fp', 212, 263, {'ev': [(240, 'screech', 0.5, 0)]}),
    ('arrive_kids', 263, 315, {'in': 1, 'ev': [(263, 'screech', 0.4, 0)]}),
    ('arrive_side', 315, 386, {'marks': [('stop', 366)], 'ev': [(322, 'screech', 0.45, 0.35), (364, 'hitlo', 0.3, 0)]}),
    ('black', 0, 32, {'cue': 'black'}),
    ('card:logo', 1, 261, {'cue': 'logo', 'zoom': (FULL, (960, 540, 1840))}),  # the third drop
]
