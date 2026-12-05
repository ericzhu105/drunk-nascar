# Trailer v3 shot list (edit3.py): backstory, then the drinking and driving on the way to
# school, cut to black right as he pulls up at the school. No fact card, no end screen,
# no police. run_fp is the game's opening and a police-free school run in first person;
# arrive_* is the last 100 m to Maple Street Preschool, the same run from four cameras.
GAME_GAIN = {'run_fp': 3.0, 'arrive_fp': 2.6, 'arrive_low': 2.6, 'arrive_kids': 2.4, 'arrive_side': 2.6}
FULL = (960, 540, 1920)
EDL = [
    # Act 1: the backstory, on the game's own opening cameras. No dips, no whooshes.
    ('run_fp', 20, 250, {'cue': 'open', 'g': 2.0, 'zoom': (FULL, (960, 525, 1780))}),
    ('run_fp', 290, 455, {'g': 2.0, 'zoom': (FULL, (985, 540, 1820))}),
    ('run_fp', 461, 562, {'g': 2.0, 'zoom': (FULL, (1190, 540, 1460))}),  # the vodka
    ('run_fp', 605, 781, {'in': 1, 'g': 1.5, 'zoom': (FULL, (1000, 560, 1700))}),
    # Act 2: the school run, a shot of vodka every few seconds; each cut lands on the bottle.
    ('run_fp', 826, 960, {'cue': 'run'}),
    ('run_fp', 1140, 1228, {}),  # SHOT #1
    ('run_fp', 1446, 1546, {}),  # SHOT #2, "Dad, stop! Drunk driving isn't safe!"
    # SHOT #3 under Leo's "My teacher said drunk driving kills somebody every 44 minutes!",
    # then he drifts into the oncoming lane: the head-on, in one shot.
    ('run_fp', 1732, 1956, {'marks': [('headon', 1880)], 'ev': [(1846, 'horn', 0.5, 0.15), (1864, 'screech', 0.4, 0), (1880, 'crunch', 0.6, 0), (1880, 'glass', 0.4, 0), (1880, 'hitlo', 0.35, 0)]}),
    ('run_fp', 2036, 2130, {}),  # SHOT #4, "I want to go home."
    # Act 3: the school, in real time across the cameras. It opens low on the street, the school
    # down the road; the car blasts past the lens.
    ('arrive_low', 108, 200, {'cue': 'school', 'zoom': (FULL, (1000, 530, 1760)), 'ev': [(146, 'whoosh', 0.5, 0.7)]}),  # "There's my school!"
    ('arrive_fp', 200, 262, {'ev': [(240, 'screech', 0.5, 0)]}),
    ('arrive_kids', 262, 322, {'in': 1, 'ev': [(262, 'screech', 0.4, 0)]}),
    ('arrive_side', 322, 386, {'marks': [('stop', 366)], 'ev': [(322, 'screech', 0.45, 0.35), (364, 'hitlo', 0.3, 0)]}),
    ('black', 0, 20, {'cue': 'black'}),
    ('card:logo', 1, 221, {'cue': 'logo', 'zoom': (FULL, (960, 540, 1800))}),
]
