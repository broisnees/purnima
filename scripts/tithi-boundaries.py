"""Generate UTC tithi boundaries for the complete BS table and its edge months.

Install skyfield and numpy, then pass the local de440s.bsp path as the only argument.
Only the computed crossing times are shipped. The app needs no network or Python.
"""
import sys
from pathlib import Path
import numpy as np
from skyfield import almanac
from skyfield.api import load, load_file

ts = load.timescale()
eph = load_file(sys.argv[1])
# Start each series at new moon. Target i = i * 12 degrees, measured
# geocentrically using apparent ecliptic longitude of date.
indices = np.arange(-1080 * 30, 430 * 30)
seconds = []
for i in range(0, len(indices), 1500):
    n = indices[i:i+1500]
    jd = 2451550.09766 + n * (29.530588861 / 30)
    speed = 12.19
    for step in range(6):
        phase = almanac.moon_phase(eph, ts.tt_jd(jd)).degrees
        error = (phase - (n % 30) * 12 + 180) % 360 - 180
        if np.max(abs(error)) < 1e-7:
            break
        if step:
            speed = np.divide(error - prev_error, jd - prev_jd,
                              out=np.full_like(jd, 12.19), where=abs(jd - prev_jd) > 1e-7)
        prev_jd, prev_error = jd, error
        jd = jd - error / speed
    assert np.max(abs(error)) < 1e-6
    t = ts.tt_jd(jd)
    # UT1 before modern UTC. Future UTC assumes no unannounced leap seconds.
    seconds.extend(round((ut - 2440587.5) * 86400) if dt.year < 1972 else round(dt.timestamp())
                   for ut, dt in zip(t.ut1, t.utc_datetime()))
assert min(np.diff(seconds)) > 17 * 3600 and max(np.diff(seconds)) < 30 * 3600
out = Path(__file__).resolve().parents[1] / 'src/lib/tithiBoundaries.json'
out.write_text('[\n' + ',\n'.join('  ' + ','.join(map(str, seconds[i:i+30]))
                                  for i in range(0, len(seconds), 30)) + '\n]\n')
