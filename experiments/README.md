# Experiments

Keep each experiment reproducible: record its objective, dataset version and terms, preprocessing, split strategy, model settings, random seed, metrics, and known limitations.

## EchoGuard cascade pilots

| Stage | Question | Script |
| --- | --- | --- |
| 1 · Gunfire detection | Does this clip contain gunfire-like audio? | [pilot_stage1_mfcc.py](pilot_stage1_mfcc.py) |
| 2 · Gunfire source classification | Does the flagged clip resemble controlled-firearm or in-game PUBG audio? | [pilot_stage2_mfcc.py](pilot_stage2_mfcc.py) |

The Stage 2 script uses the [original Stage 2 manifest](../data/EchoGuard_stage2_pilot_split.json).
The [300-training-clip Stage 2 manifest](../data/EchoGuard_stage2_pilot_split_300_train.json)
records the larger training experiment.

## Existing preliminary pilot

The earlier Kaggle notebook used UrbanSound8K to explore a binary `gunfire_like` versus `other_sound` task with MFCC summary features and a scikit-learn classifier. Preserve the original notebook and its outputs when exporting it into this folder. Treat its scores as preliminary event-detection results only; they do not answer the game-versus-real source question.

Before using those results in the thesis, verify the exact split construction, thresholds, metrics, and whether any related recordings crossed between splits.

## External video diagnostics

Compare the original and video-diversity Stage 1 models across the same six
review videos. The script reuses the app's three-second overlapping windows
and 0.51 cutoff. It also runs the shared Stage 2 classifier directly on windows
containing labelled gunfire, including windows filtered by either detector.

```bash
.venv/bin/python -m experiments.evaluate_cascade "$HOME/Desktop/EchoGuard-test-videos"
```

[Video annotations](../data/EchoGuard_external_video_review.json) use provisional
reference times from frames and audio transients. Confirm them by listening
before reporting them as ground truth. A reference time is covered if any flagged
window contains it. False alerts are counted only on windows labelled as
background. Overlapping windows from the same video are related observations.
These recordings have already been reviewed during development. A final
comparison needs new source videos, including several independent background-only
videos.

With the initial annotations, the baseline covered 22 of 31 reference times
and the video-diversity model covered 25. All three additional points were in
Camp Perry. Both flagged 1 of 13 background windows. Direct Stage 2 inference
matched 3 of 3 PUBG windows and 12 of 24 controlled-firearm windows. The MLP
labelled all 8 annotated windows in `02-controlled-range.mp4` as PUBG. It also
correctly labelled the 5 Camp Perry windows the video-diversity detector
filtered. Treat these counts as provisional pending the listening pass.

## Stage 2 whole-clip versus window training

[Training review](../data/EchoGuard_stage2_window_review.csv) contains 30 PUBG
and 30 controlled-firearm candidates from the app's Stage 2 training split.
Each candidate contributes one complete three-second app window. The range
windows contain shot times from the dataset metadata. Listen to the matching
`data/processed/stage2-benchmark/pubg-review/PUBG-XX.wav` preview and change its
CSV `status` to `confirmed` if it contains gunfire or `rejected` if it does not.
Leave uncertain windows pending. The script uses a balanced subset of the
confirmed recordings for both matched models.

[Fresh video benchmark](../data/EchoGuard_stage2_video_benchmark.json) records
source, credit, split and review status. The four starter files are development
candidates. Add independently recorded PUBG gameplay in
`data/processed/stage2-benchmark/videos`. Before checking model scores, review
each video and fill `gunfire_times` with confirmed shot times in seconds and
`background_ranges` with confirmed background intervals. Leave uncertain audio
outside both. Set `reviewed` to `true` after review. Mark a whole video
`no_gunfire` only after confirming that its entire audio is background. Keep
alternate edits from one source in the same `source_group` and reserve new
independent sources for the `final` split before comparing models.

```bash
.venv/bin/python -m experiments.compare_stage2_windows --check-inputs
.venv/bin/python -m experiments.compare_stage2_windows --split development
```

The comparison reports the existing 500-clip app MLP as a reference and fits
both matched MLPs on the same approved source clips at 16 kHz. Only the signal
length changes between the matched models. All three are checked on the same
annotated gunfire windows, both directly and after the shared Stage 1 gate.
The script also reports misses and grouped alerts per minute of labelled
background. Interpret pooled window counts alongside the per-video results,
since neighbouring windows overlap. Repeat the matched comparison with
additional `--seed` values before selecting a model. Use `--split final` after
freezing that decision.
