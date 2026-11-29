# Piano solo check on the chain's own outputs (step s49)

Code: `d0ee2d1+dirty`. Items: P2p (`eval/p2p.py`), 48 with a mixture on disk. Level = energy of the model's drums + bass + vocals outputs relative to the mixture (`stage_separation.separate.solo_bypass`); a song is solo piano below the threshold.

| Model | Solo items | Band items | Highest solo (dB) | Lowest band (dB) | Gap (dB) | Threshold (dB) | Solos caught | Wrong bypasses |
|---|---|---|---|---|---|---|---|---|
| htdemucs_6s | 24 | 24 | -19.5 | -8.3 | 11.2 | -15 | 24 of 24 | 0 of 24 |
| bs_roformer_sw | 24 | 24 | -9.7 | -8.9 | 0.8 | -15 | 23 of 24 | 0 of 24 |

| Item | Tier | Group | htdemucs_6s (dB) | BS-Roformer-SW (dB) |
|---|---|---|---|---|
| pop-solo-00 | pop-solo | solo | -58.5 | -67.5 |
| pop-solo-01 | pop-solo | solo | -35.6 | -66.4 |
| pop-solo-02 | pop-solo | solo | -27.2 | -62.2 |
| pop-solo-03 | pop-solo | solo | -27.6 | -9.7 |
| pop-solo-04 | pop-solo | solo | -48.6 | -81.4 |
| pop-solo-05 | pop-solo | solo | -47.7 | -82.5 |
| pop-solo-06 | pop-solo | solo | -43.7 | -65.4 |
| pop-solo-07 | pop-solo | solo | -19.7 | -74.8 |
| pop-solo-08 | pop-solo | solo | -31.0 | -79.2 |
| pop-solo-09 | pop-solo | solo | -49.5 | -68.6 |
| pop-solo-10 | pop-solo | solo | -33.9 | -66.1 |
| pop-solo-11 | pop-solo | solo | -19.5 | -34.2 |
| real-solo-00 | real-solo | solo | -52.7 | -78.2 |
| real-solo-01 | real-solo | solo | -56.4 | -85.2 |
| real-solo-02 | real-solo | solo | -41.0 | -77.8 |
| real-solo-03 | real-solo | solo | -53.2 | -77.5 |
| real-solo-04 | real-solo | solo | -53.8 | -81.6 |
| real-solo-05 | real-solo | solo | -46.7 | -71.1 |
| real-solo-06 | real-solo | solo | -47.9 | -79.9 |
| real-solo-07 | real-solo | solo | -49.4 | -77.9 |
| real-solo-08 | real-solo | solo | -31.0 | -79.2 |
| real-solo-09 | real-solo | solo | -56.0 | -75.2 |
| real-solo-10 | real-solo | solo | -47.9 | -72.8 |
| real-solo-11 | real-solo | solo | -59.0 | -72.7 |
| pop-band-00 | pop-band | band | -4.5 | -4.3 |
| pop-band-01 | pop-band | band | -1.8 | -1.7 |
| pop-band-02 | pop-band | band | -3.5 | -3.4 |
| pop-band-03 | pop-band | band | -0.6 | -0.6 |
| pop-band-04 | pop-band | band | -8.3 | -8.0 |
| pop-band-05 | pop-band | band | -7.0 | -6.7 |
| pop-band-06 | pop-band | band | -6.2 | -8.9 |
| pop-band-07 | pop-band | band | -0.8 | -0.8 |
| pop-band-08 | pop-band | band | -4.5 | -3.1 |
| pop-band-09 | pop-band | band | -2.4 | -2.9 |
| pop-band-10 | pop-band | band | -3.3 | -3.1 |
| pop-band-11 | pop-band | band | -3.6 | -3.7 |
| pop-band-12 | pop-band | band | -3.4 | -3.0 |
| pop-band-13 | pop-band | band | -3.4 | -3.4 |
| pop-band-14 | pop-band | band | -3.2 | -3.6 |
| pop-band-15 | pop-band | band | -4.2 | -4.4 |
| real-band-00 | real-band | band | -5.8 | -6.3 |
| real-band-01 | real-band | band | -1.7 | -1.6 |
| real-band-02 | real-band | band | -7.9 | -8.0 |
| real-band-03 | real-band | band | -2.7 | -3.6 |
| real-band-04 | real-band | band | -2.5 | -2.4 |
| real-band-05 | real-band | band | -1.7 | -1.7 |
| real-band-06 | real-band | band | -5.4 | -4.2 |
| real-band-07 | real-band | band | -1.5 | -1.4 |
