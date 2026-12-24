"""Compare both Stage 1 models and evaluate Stage 2 directly on annotated audio."""

import argparse
import json
from collections import Counter
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

import numpy as np

from experiments.demo_cascade import (
    DETECTION_RATE,
    DETECTION_THRESHOLD,
    STAGE1_MANIFEST,
    audio_windows,
    predict_source,
    read_audio,
    stage1_features,
    train_classifier,
    train_detector,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
ANNOTATIONS = REPO_ROOT / "data/EchoGuard_external_video_review.json"
VIDEO_DIVERSITY_MANIFEST = Path("data/EchoGuard_stage1_video_diversity.json")
WINDOW_SECONDS = 3.0


def reference_label(start, end, clip):
    if any(start <= time < end for time in clip["gunfire_times"]):
        return "gunfire"
    if clip["source"] == "no_gunfire" or any(
        left <= start and end <= right for left, right in clip.get("background_ranges", [])
    ):
        return "background"
    return "unscored"


def compare_clip(clip, audio, detectors, classifier, totals, source_totals):
    windows = list(audio_windows(audio, WINDOW_SECONDS))
    features = np.stack(
        [
            stage1_features(window, DETECTION_RATE, 10, add_loud_fraction=True)
            for _, _, window in windows
        ]
    )
    scores = [
        detector.predict_proba(features)[:, detector.classes_.tolist().index("gunfire")]
        for detector in detectors
    ]
    labels = [reference_label(start, end, clip) for start, end, _ in windows]
    print(f"\n{clip['file']} ({clip['source']})")
    print("  Flagged windows marked with *")
    print("    Start      End    Reference    Baseline    Video mix    Stage 2 direct")
    for (start, end, window), label, baseline, candidate in zip(
        windows, labels, *scores, strict=True
    ):
        stage2 = "—"
        if label == "gunfire":
            predicted, confidence = predict_source(window, classifier)
            stage2 = f"{predicted} ({confidence:.3f})"
            source_totals[clip["source"]]["windows"] += 1
            source_totals[clip["source"]]["correct"] += predicted == clip["source"]
        score_text = [
            f"{score:.3f}{'*' if score >= DETECTION_THRESHOLD else ' '}"
            for score in (baseline, candidate)
        ]
        print(
            f"  {start:7.2f}s {end:7.2f}s  {label:<12} {score_text[0]:>8}"
            f" {score_text[1]:>12}    {stage2}"
        )

    for name, model_scores, counts in zip(("Baseline", "Video mix"), scores, totals, strict=True):
        flagged = model_scores >= DETECTION_THRESHOLD
        missed = [
            time
            for time in clip["gunfire_times"]
            if not any(
                start <= time < end and flag
                for (start, end, _), flag in zip(windows, flagged, strict=True)
            )
        ]
        false_alerts = sum(
            label == "background" and flag for label, flag in zip(labels, flagged, strict=True)
        )
        counts["anchors"] += len(clip["gunfire_times"])
        counts["missed_anchors"] += len(missed)
        counts["background"] += labels.count("background")
        counts["false_alerts"] += false_alerts
        counts["unscored"] += labels.count("unscored")
        counts["unscored_flags"] += sum(
            label == "unscored" and flag for label, flag in zip(labels, flagged, strict=True)
        )
        print(f"  {name} missed reference times: {', '.join(f'{t:.2f}s' for t in missed) or '—'}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video_dir", type=Path, help="Folder containing the annotated videos.")
    parser.add_argument("--annotations", type=Path, default=ANNOTATIONS)
    args = parser.parse_args()
    ffmpeg = which("ffmpeg")
    if ffmpeg is None:
        parser.error("FFmpeg must be available on PATH.")
    clips = json.loads(args.annotations.read_text(encoding="utf-8"))["clips"]
    if not clips:
        parser.error("The annotations need at least one clip.")

    # Decode and check the files before fitting either model.
    inputs = []
    with TemporaryDirectory() as directory:
        wav = Path(directory) / "input.wav"
        for clip in clips:
            path = args.video_dir / clip["file"]
            audio = read_audio(ffmpeg, path, wav)
            duration = len(audio) / DETECTION_RATE
            if any(not 0 <= time < duration for time in clip["gunfire_times"]):
                parser.error(f"A reference timestamp is outside {path.name}.")
            inputs.append((clip, audio))

    print("Fitting the baseline, the video-diversity Random Forest and the shared MLP.", flush=True)
    detectors = (
        train_detector(REPO_ROOT, STAGE1_MANIFEST),
        train_detector(REPO_ROOT, VIDEO_DIVERSITY_MANIFEST),
    )
    classifier = train_classifier(REPO_ROOT)
    totals = (Counter(), Counter())
    source_totals = {label: Counter() for label in ("PUBG", "controlled_firearm")}
    print(f"3-second overlapping windows, shared threshold {DETECTION_THRESHOLD:.2f}.")
    print("Reference times are provisional. Unscored windows are excluded from error counts.")
    for clip, audio in inputs:
        compare_clip(clip, audio, detectors, classifier, totals, source_totals)

    print(f"\nStage 1 comparison on {len(inputs)} development videos")
    for name, counts in zip(("Baseline", "Video mix"), totals, strict=True):
        print(
            f"  {name}: missed {counts['missed_anchors']}/{counts['anchors']} reference times, "
            f"flagged {counts['false_alerts']}/{counts['background']} background windows, "
            f"flagged {counts['unscored_flags']}/{counts['unscored']} unscored windows."
        )
    print("\nStage 2 direct on windows with gunfire reference times, including filtered windows")
    for source, counts in source_totals.items():
        print(
            f"  {source}: {counts['correct']}/{counts['windows']} windows match the source label."
        )
    print("Overlapping windows and reference times from the same video are related observations.")


if __name__ == "__main__":
    main()
