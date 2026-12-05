# Check a cut: python3 -I verify.py OUT.mp4
# Streams, frozen stretches (runs of near-identical frames), cuts, and loudness per half second.
import sys, json, subprocess
import numpy as np

p = sys.argv[1]
pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', p], capture_output=True, check=True).stdout)
for s in pr['streams']:
    if s['codec_type'] == 'video':
        print('video', s['codec_name'], s.get('profile'), f"{s['width']}x{s['height']}", s['r_frame_rate'], s.get('pix_fmt'), s.get('color_range'), s.get('color_space'), 'frames', s.get('nb_frames'))
    else:
        print('audio', s['codec_name'], s['sample_rate'], 'Hz', s['channels'], 'ch', s.get('bit_rate'))
print('duration', pr['format']['duration'], 's, size', round(int(pr['format']['size']) / 1e6, 1), 'MB')

w, h = 192, 108
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-vf', f'scale={w}:{h},format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
v = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.float32)
d = np.abs(np.diff(v, axis=0)).mean((1, 2))
print('frames decoded', len(v))
still = d < 0.25
runs, i = [], 0
while i < len(still):
    if still[i]:
        j = i
        while j < len(still) and still[j]:
            j += 1
        if j - i >= 4:
            runs.append((round((i + 1) / 60, 2), j - i))
        i = j
    else:
        i += 1
print('near-identical runs of 4+ frames (start s, frames):', runs if runs else 'none')
cuts = [(round((i + 1) / 60, 2), round(float(d[i]), 1)) for i in range(len(d)) if d[i] > 18]
print('big changes (cuts/flashes):', cuts)
lo = [(round((i + 1) / 60, 2), round(float(d[i]), 2)) for i in range(len(d)) if d[i] < 0.6]
print('frames that barely change:', len(lo))

raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', '48000', '-'], capture_output=True, check=True).stdout
a = np.frombuffer(raw, np.float32).reshape(-1, 2)
print('audio seconds', round(len(a) / 48000, 2), 'peak dBFS', round(20 * np.log10(np.abs(a).max() + 1e-9), 1), 'rms dBFS', round(20 * np.log10(np.sqrt((a ** 2).mean()) + 1e-9), 1))
row = []
for s0 in np.arange(0, len(a) / 48000, 0.5):
    seg = a[int(s0 * 48000):int((s0 + 0.5) * 48000)]
    row.append(f'{s0:4.1f}:{20 * np.log10(np.sqrt((seg ** 2).mean()) + 1e-9):5.0f}')
for k in range(0, len(row), 8):
    print('  '.join(row[k:k + 8]))
