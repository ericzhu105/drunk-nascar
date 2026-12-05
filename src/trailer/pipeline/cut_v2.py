# The v2 shot list for edit2.py (60 fps frame numbers in each take).
# (source, first frame, end frame (exclusive), options); see edit2.py for the options.
# No jump cuts inside one camera set-up: a cut changes the angle, the place or the time,
# or dips through black (fin/fout), so nothing reads as a dropped frame.
GAME_GAIN = {'play_fp': 3.0, 'play_tp': 3.0, 'chase_fp': 2.6, 'chase_tp': 2.6, 'chase_ext': 2.6, 'chase_int': 2.6, 'crash_pov': 1.3, 'crash_ext': 1.4}

EDL = [
    # The opening scene, as the game plays it (its own camera set-ups: house 1-260, car 261-460,
    # driver's seat 461-565, back seat 600-781).
    ('play_fp', 28, 118, {'cue': 'open', 'fout': 10, 'g': 2.0}),                      # "Dad's having a bad day."
    ('play_fp', 172, 256, {'fin': 10, 'g': 2.0}),                                     # "He's been drinking since breakfast."
    ('play_fp', 330, 430, {'g': 2.0}),                                              # "And he's driving Mia and Leo to preschool anyway."
    ('play_fp', 498, 566, {'wh': 0.3}),                                     # first person: the first swig
    ('play_fp', 640, 700, {'in': 1, 'g': 1.5, 'zoom': ((960, 540, 1920), (1010, 560, 1680))}),                                       # Mia: "What are you drinking?"
    # The run: the game's HUD, first person and the chase cam.
    ('play_fp', 826, 950, {'cue': 'run', 'wh': 0.5, 'ev': [(826, 'hit', 0.55, 0)]}),   # SCHOOL RUN, foot down
    ('play_tp', 1000, 1066, {'wh': 0.45}),                                  # chase cam over the crossing, 38-48 mph
    # One take: SHOT #3 at the wheel ("Dad, stop! Drunk driving isn't safe!"), the oncoming
    # SUV, the head-on, the game's FACT card and "What was that?!".
    ('play_fp', 1722, 2000, {'wh': 0.35, 'marks': [('headon', 1880)],
                             'ev': [(1724, 'blip', 0.45, 0), (1846, 'horn', 0.55, 0.15), (1860, 'screech', 0.45, 0),
                                    (1880, 'crunch', 0.7, 0), (1880, 'glass', 0.45, 0), (1880, 'hitlo', 0.4, 0)]}),
    ('play_fp', 2406, 2472, {'cue': 'shot5', 'wh': 0.4}),                   # SHOT #5 - VODKA: over the legal limit (after its fact card, already shown)
    ('play_fp', 1242, 1338, {'cue': 'police', 'wh': 0.5, 'ev': [(1244, 'yelp', 0.5, 0)]}),  # POLICE: "Speeding, 49 in a 30."
    # The chase (staged), cut across four cameras of the same run: 128-470 is one moment.
    ('chase_ext', 128, 196, {'wh': 0.5, 'ev': [(140, 'yelp', 0.4, -0.3)]}),  # the pass-by: "Are those police?"
    ('chase_int', 200, 262, {'in': 1}),                                     # Leo: "Are we in trouble?"
    ('chase_fp', 262, 350, {'ev': [(292, 'screech', 0.5, 0), (305, 'crunch', 0.5, 0), (316, 'crunch', 0.65, 0), (316, 'glass', 0.35, 0)]}),  # first person: 46 mph into the kerb
    ('chase_int', 350, 410, {'in': 1}),                                     # Mia: "My arm hit the door."
    ('chase_tp', 410, 470, {'wh': 0.3}),                                    # chase cam: the cruiser boxes him in
    ('chase_ext', 712, 792, {'wh': 0.35}),                                  # he gets out: "Where are you going?"
    ('chase_ext', 880, 980, {'cue': 'stand', 'wh': 0.4, 'zoom': ((960, 540, 1920), (960, 560, 1720))}),                   # the standoff, wide
    ('chase_fp', 1100, 1200, {'cue': 'gun', 'wh': 0.4}),                    # STANDOFF: "Put it on the ground! Do it now!"
    ('black', 0, 15, {'cue': 'black'}),
    # The crash: first person at 72 mph, then from outside.
    ('crash_pov', 84, 150, {'cue': 'crash', 'marks': [('hit', 146)], 'ev': [(146, 'crunch', 0.45, 0), (146, 'glass', 0.4, 0), (146, 'hit', 0.42, 0)]}),
    ('crash_ext', 130, 236, {'ev': [(146, 'crunch', 0.4, -0.3), (146, 'glass', 0.3, -0.3)]}),
    # The game's own end screen, then the title.
    ('crash_pov', 250, 420, {'cue': 'end', 'zoom': ((960, 540, 1920), (940, 548, 1560))}),
    ('card:logo', 1, 221, {'cue': 'logo', 'zoom': ((960, 540, 1920), (960, 540, 1800))}),
]
