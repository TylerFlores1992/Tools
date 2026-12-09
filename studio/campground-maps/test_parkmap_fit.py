"""Pure parts of parkmap_fit.py: python3 -I studio/campground-maps/test_parkmap_fit.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from parkmap_fit import apply, fit, key_variants, norm

# Site names: leading zeros and a loop letter don't stop a match; a non-number is no site.
assert norm("007") == ("", 7, "") and norm("A07") == ("A", 7, "") and norm("12B") == ("", 12, "B")
assert norm("Restroom") is None
assert set(key_variants("A007")) == {"A7", "7"} and key_variants("Host") == []

# A known similarity (scale 0.8, 30 degrees, shift) is recovered exactly from clean points.
th, s, t = np.radians(30), 0.8, np.array([12.0, -40.0])
R = s * np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])
P = np.array([[0, 0], [100, 0], [0, 100], [60, 70]], float)
Q = P @ R.T + t
for model in ("sim", "affine"):
    M = fit(P, Q, model)
    assert np.allclose(apply(M, P), Q, atol=1e-6), model
print("parkmap_fit: ok")
