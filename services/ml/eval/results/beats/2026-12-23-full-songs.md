# Beats: full songs (2026-12-23)

- Git: `c9d8cf53+dirty`; model `beat_this/final0@1.1.0` (weights 8c328b45f59d)
- Metrics: mir_eval 0.8.2: beat and downbeat F-measure ±70 ms, CMLt/AMLt at 17.5 % tolerance, first 5 s trimmed. Half/double: share of the time between beats whose gap is 1.75-2.3 or 0.43-0.58 times the song's median gap. Odd bars: share of bars that do not have the song's most common number of beats
- Settings: `Settings(beats_per_bar=(3, 4), bpm_range=(55.0, 215.0), transition_lambda=100, tempo_window=1.8, free_explained=0.85, free_drift=0.2)`
- Beat maps that do not follow their own notes: babyslakh Track00009, babyslakh Track00012, babyslakh Track00013, babyslakh Track00020, slakh-test Track01903
- Left in free tempo: asap Balakirev_Islamey, asap Beethoven_Piano_Sonatas_22-1, asap Brahms_Six_Pieces_op_118_2, asap Debussy_Images_Book_1_1_Reflets_dans_lEau, asap Glinka_The_Lark, asap Haydn_Keyboard_Sonatas_39-2, asap Liszt_Annees_de_pelerinage_2_1_Gondoliera, asap Liszt_Gran_Etudes_de_Paganini_2_La_campanella, asap Liszt_Mephisto_Waltz, asap Rachmaninoff_Preludes_op_23_4, asap Rachmaninoff_Preludes_op_32_10, asap Rachmaninoff_Preludes_op_32_5, asap Ravel_Gaspard_de_la_Nuit_1_Ondine, asap Ravel_Miroirs_3_Une_Barque, asap Ravel_Miroirs_4_Alborada_del_gracioso, asap Schubert_Impromptu_op.90_D.899_2, asap Schubert_Moment_Musical_no_1, asap Schumann_Kreisleriana_2, asap Scriabin_Etudes_op_8_11, asap Scriabin_Sonatas_5, guitarset 02_BN1-147-Gb_solo, guitarset 02_SS1-68-E_solo, guitarset 04_BN1-129-Eb_solo, guitarset 04_SS1-68-E_solo, guitarset 05_BN1-147-Gb_solo, guitarset 05_SS1-68-E_solo, piano Beethoven_Op027No1-02_003_20090916-SMD, piano Brahms_Op005-01_002_20110315-SMD, piano Chopin_Op028-11_003_20100611-SMD, piano Chopin_Op028-17_005_20100611-SMD, piano Liszt_VariationenBachmotivWeinenKlagenSorgenZagen_001_20090916-SMD, piano MAPS_MUS-liz_rhap12_ENSTDkAm, piano MAPS_MUS-schub_d760_3_ENSTDkAm, piano Rachmaninoff_Op036-01_007_20110315-SMD, salami 1077, salami 1418, slakh-test Track01877
- Command: `uv run --no-sync python eval/beats.py report`

## Choices (written by hand)

`peaks` is what shipped before; `final` ships now. The methods are in the docstring of `eval/beats.py`.

- **Second DBN pass instead of inserting beats.** Inserting or dropping beats in the half/double stretches of the one-pass path was tried first. On the usable Slakh test maps it scored beat F 0.917, CMLt 0.828 and downbeat F 0.809, against 0.936, 0.848 and 0.873 for the second pass; on BabySlakh the beats tie and the downbeats lose (0.830 against 0.841).
- **Tempo window 1.8.** 1.7 to 1.9 score the same within 0.001 on BabySlakh, Slakh and GuitarSet. Below 2 is what matters.
- **Transition λ 100** is the library's default. 20 to 300 move beat F by at most 0.006 on the Slakh sets; 300 loses 0.02 to 0.04 on free piano.
- **Free tempo: explained < 0.85 and spread > 0.2.** Beat F on the two halves of `asap`: never free 0.653 / 0.731, chosen 0.745 / 0.798, peaks always 0.772 over both. A lower spread limit (0.1) gains 0.011 on one half only and frees more of the steady guitar clips. Both halves were seen before the values were fixed, so this is a plateau, not a blind confirmation.
- **What the rule costs.** One Slakh song (01877, 87 tempo events) goes free and loses 0.10 beat F: the whole gap between `dbn+octave` and `final` on that set. Six GuitarSet solos go free; on average solos end at beat F 0.625 against 0.606 before.
- **Bars in free tempo.** The raw downbeat peaks print bars of one beat (43 % of the bars). The most probable downbeats in bars of 2 to 7 beats score downbeat F 0.587 against 0.571 on the 21 labelled free songs, with no such bar.
- **Times between frames.** On the usable Slakh maps the spread around the true beat falls from 11.0 to 9.5 ms; Cemgil accuracy rises on both halves of all four labelled sets, beat F does not change.
- **Tempo.** On the Slakh maps 60 / median gap is off by 0.81 % (median) and within 0.5 BPM for 38 % of the songs; the regression by 0.004 % and 95 %, leaving out half/double errors.
- **Not adopted.** Allowing single bars of another length inside a steady song gained nothing (downbeat F 0.873 → 0.864 to 0.871 on the Slakh test, unchanged on BabySlakh). `tempo_octave_ambiguous` keeps its limits: the Slakh sets have 4 octave errors in 39 songs, too few to tune on.

### babyslakh: all songs (n = 20)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.796 | 0.701 | 0.722 | 0.676 | 4.4 | 19.3 | 2 | 5 | 0 |
| dbn | 0.813 | 0.752 | 0.774 | 0.690 | 3.6 | 0.0 | 2 | 0 | 0 |
| dbn+octave | 0.813 | 0.760 | 0.813 | 0.688 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.813 | 0.760 | 0.813 | 0.688 | 0.0 | 0.0 | 0 | 0 | 0 |

### babyslakh: usable beat maps only (n = 16)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.944 | 0.853 | 0.875 | 0.821 | 5.0 | 20.8 | 2 | 5 | 0 |
| dbn | 0.966 | 0.915 | 0.938 | 0.840 | 3.9 | 0.0 | 2 | 0 | 0 |
| dbn+octave | 0.967 | 0.925 | 0.987 | 0.841 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.967 | 0.925 | 0.987 | 0.841 | 0.0 | 0.0 | 0 | 0 | 0 |

### slakh-test: all songs (n = 24)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.881 | 0.740 | 0.839 | 0.845 | 7.5 | 22.4 | 5 | 13 | 0 |
| dbn | 0.881 | 0.755 | 0.881 | 0.820 | 5.8 | 0.0 | 3 | 0 | 0 |
| dbn+octave | 0.897 | 0.813 | 0.934 | 0.837 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.893 | 0.802 | 0.924 | 0.837 | 0.0 | 2.4 | 0 | 1 | 1 |

### slakh-test: usable beat maps only (n = 23)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.919 | 0.773 | 0.876 | 0.881 | 7.7 | 21.8 | 5 | 12 | 0 |
| dbn | 0.920 | 0.788 | 0.919 | 0.856 | 6.1 | 0.0 | 3 | 0 | 0 |
| dbn+octave | 0.936 | 0.848 | 0.975 | 0.873 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.932 | 0.837 | 0.964 | 0.874 | 0.0 | 2.5 | 0 | 1 | 1 |

### guitarset: comp (n = 60)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.944 | 0.848 | 0.941 | 0.882 | 2.6 | 13.7 | 5 | 16 | 0 |
| dbn | 0.940 | 0.847 | 0.975 | 0.904 | 0.0 | 0.0 | 0 | 0 | 0 |
| dbn+octave | 0.940 | 0.847 | 0.975 | 0.904 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.940 | 0.847 | 0.975 | 0.904 | 0.0 | 0.0 | 0 | 0 | 0 |

### guitarset: solo (n = 60)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.606 | 0.382 | 0.507 | 0.349 | 13.5 | 45.6 | 32 | 53 | 0 |
| dbn | 0.622 | 0.506 | 0.689 | 0.374 | 0.0 | 0.0 | 0 | 0 | 0 |
| dbn+octave | 0.623 | 0.507 | 0.688 | 0.377 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.625 | 0.502 | 0.680 | 0.379 | 2.0 | 4.7 | 5 | 6 | 6 |

### asap (n = 38)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | 0.772 | 0.542 | 0.578 | 0.657 | 13.0 | 44.6 | 16 | 32 | 0 |
| dbn | 0.693 | 0.519 | 0.608 | 0.529 | 4.0 | 0.0 | 6 | 0 | 0 |
| dbn+octave | 0.692 | 0.529 | 0.626 | 0.529 | 0.0 | 0.0 | 0 | 0 | 0 |
| final | 0.772 | 0.580 | 0.630 | 0.620 | 8.2 | 23.4 | 11 | 19 | 20 |

### musdb (n = 7)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | - | - | - | - | 7.3 | 17.2 | 2 | 2 | 0 |
| dbn | - | - | - | - | 5.1 | 0.0 | 1 | 0 | 0 |
| dbn+octave | - | - | - | - | 0.0 | 0.0 | 0 | 0 | 0 |
| final | - | - | - | - | 0.0 | 0.0 | 0 | 0 | 0 |

### salami (n = 31)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | - | - | - | - | 9.9 | 37.2 | 12 | 24 | 0 |
| dbn | - | - | - | - | 8.3 | 0.0 | 9 | 0 | 0 |
| dbn+octave | - | - | - | - | 0.2 | 0.0 | 0 | 0 | 0 |
| final | - | - | - | - | 0.6 | 3.2 | 1 | 2 | 2 |

### piano (n = 20)

| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % | Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |
|---|---|---|---|---|---|---|---|---|---|
| peaks | - | - | - | - | 12.9 | 44.7 | 13 | 17 | 0 |
| dbn | - | - | - | - | 3.8 | 0.0 | 3 | 0 | 0 |
| dbn+octave | - | - | - | - | 0.0 | 0.0 | 0 | 0 | 0 |
| final | - | - | - | - | 6.6 | 15.9 | 7 | 8 | 8 |
