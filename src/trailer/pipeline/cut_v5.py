# The v5 shot list: v3's story, every cut moved onto a beat of edit5.py's 140 bpm phonk beat.
# A beat is 25.714 frames at 60 fps, a bar 102.857. The grid is anchored on the drop, the 'run'
# cue (SCHOOL RUN), 672 frames in; edit5.py checks every cue against it.
# (source, first frame, end frame (exclusive), options): see edit4.py for the options.
GAME_GAIN = {'run_fp': 4.2, 'arrive_fp': 3.6, 'arrive_low': 3.6, 'arrive_kids': 3.4, 'arrive_side': 3.6}  # v3's, +3 dB under the beat
FULL = (960, 540, 1920)
EDL = [
    # The backstory, under the intro (cuts on beats -17, -10 and -6 before the drop).
    ('run_fp', 20, 255, {'cue': 'open', 'g': 2.0, 'zoom': (FULL, (960, 525, 1780))}),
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
