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
