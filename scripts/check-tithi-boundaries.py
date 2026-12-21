"""Cross-check all JPL crossings with Swiss Ephemeris using its Moshier implementation.

Install pyswisseph in the audit environment only. No ephemeris library is linked to the app.
"""
import json
from pathlib import Path
from statistics import median
import swisseph as swe

series = Path(__file__).resolve().parents[1] / 'src/lib/tithiBoundaries.json'
residuals = []
for index, second in enumerate(json.loads(series.read_text())):
    jd = second / 86400 + 2440587.5
    moon, sun = [swe.calc_ut(jd, body, swe.FLG_MOSEPH | swe.FLG_SPEED)[0]
                 for body in (swe.MOON, swe.SUN)]
    error = (moon[0] - sun[0] - index % 30 * 12 + 180) % 360 - 180
    residuals.append(abs(error) * 86400 / (moon[3] - sun[3]))
print(f'{len(residuals)} crossings, median {median(residuals):.3f} s, max {max(residuals):.3f} s')
if max(residuals) >= 60:
    raise SystemExit('Crossing residual exceeds a minute')
