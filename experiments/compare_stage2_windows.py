"""Compare Stage 2 whole-clip and window training on matched recordings."""

import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

import librosa
import numpy as np
import soundfile as sf

from experiments.demo_cascade import (
    CLASSIFICATION_RATE,
    DETECTION_RATE,
    DETECTION_THRESHOLD,
    audio_windows,
    make_stage2_classifier,
    read_audio,
    stage1_features,
    stage2_features,
    train_classifier,
    train_detector,
)
from experiments.evaluate_cascade import reference_label

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
TRAINING = DATA / "EchoGuard_stage2_1000_train.json"
REVIEW = DATA / "EchoGuard_stage2_window_review.csv"
BENCHMARK = DATA / "EchoGuard_stage2_video_benchmark.json"
DETECTOR = DATA / "EchoGuard_stage1_video_diversity.json"
SOURCE_LABELS = ("PUBG", "controlled_firearm")
WINDOW_SECONDS = 3.0


def load_review(path):
    manifest = json.loads(TRAINING.read_text(encoding="utf-8"))
    app_paths = {}
    for label in SOURCE_LABELS:
        clips = [r for r in manifest["clips"] if r["split"] == "train" and r["class"] == label]
        app_paths.update({r["relative_path"]: label for r in clips[:250]})
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if len({r["relative_path"] for r in rows}) != len(rows):
        raise ValueError("The review file contains repeated training clips.")
    for row in rows:
        if app_paths.get(row["relative_path"]) != row["label"]:
            raise ValueError(f"{row['id']} is outside the app's Stage 2 training split.")
        if row["status"] not in {"confirmed", "pending", "rejected"}:
            raise ValueError(f"Invalid review status for {row['id']}.")
    return ROOT / manifest["path_root"], rows


def matched_features(audio_root, rows):
    confirmed = {
        label: [r for r in rows if r["status"] == "confirmed" and r["label"] == label]
        for label in SOURCE_LABELS
    }
    count = min(map(len, confirmed.values()))
    if count == 0:
        raise ValueError("Confirm training windows from both classes before comparing the models.")
    whole, cropped, labels = [], [], []
    for label in SOURCE_LABELS:
        for row in confirmed[label][:count]:
            audio, rate = sf.read(
                audio_root / row["relative_path"], dtype="float32", always_2d=True
            )
            mono = audio.mean(axis=1)
            if rate != DETECTION_RATE:
                mono = librosa.resample(mono, orig_sr=rate, target_sr=DETECTION_RATE)
            start_sample = round(float(row["start_seconds"]) * DETECTION_RATE)
            # Select the reviewed window from the same window grid used by the app.
            window = next(
                (
                    window
                    for start, _, window in audio_windows(mono, WINDOW_SECONDS)
                    if round(start * DETECTION_RATE) == start_sample
                ),
                None,
            )
            if window is None or len(window) != WINDOW_SECONDS * DETECTION_RATE:
                raise ValueError(f"{row['id']} does not identify a complete app window.")
            whole.append(stage2_features(mono, DETECTION_RATE, target_rate=CLASSIFICATION_RATE))
            cropped.append(stage2_features(window, DETECTION_RATE, target_rate=CLASSIFICATION_RATE))
            labels.append(label)
    return np.stack(whole), np.stack(cropped), labels


def load_benchmark(path, split):
    manifest = json.loads(path.read_text(encoding="utf-8"))
    groups = {}
    filenames = set()
    for clip in manifest["clips"]:
        group, clip_split = clip["source_group"], clip["split"]
        if groups.setdefault(group, clip_split) != clip_split:
            raise ValueError(f"Source group {group} appears in multiple splits.")
        if clip["file"] in filenames:
            raise ValueError(f"Repeated benchmark file: {clip['file']}.")
        filenames.add(clip["file"])
    clips = [c for c in manifest["clips"] if c["split"] == split and c["reviewed"] is True]
    return ROOT / manifest["video_root"], clips


def extract_video_windows(video_root, clips):
    ffmpeg = which("ffmpeg")
    if ffmpeg is None:
        raise ValueError("FFmpeg must be on PATH.")
    videos = []
    with TemporaryDirectory() as directory:
        wav = Path(directory) / "audio.wav"
        for clip in clips:
            mono = read_audio(ffmpeg, video_root / clip["file"], wav)
            duration = len(mono) / DETECTION_RATE
            times = clip["gunfire_times"]
            background = sorted(clip.get("background_ranges", []))
            if any(not 0 <= t < duration for t in times) or len(set(times)) != len(times):
                raise ValueError(f"Invalid gunfire times in {clip['file']}.")
            if any(not 0 <= left < right <= duration for left, right in background):
                raise ValueError(f"Invalid background ranges in {clip['file']}.")
            if any(a[1] > b[0] for a, b in zip(background, background[1:])) or any(
                left <= time < right for left, right in background for time in times
            ):
                raise ValueError(f"Overlapping reference labels in {clip['file']}.")
            if clip["source"] == "no_gunfire" and times:
                raise ValueError(f"Background-only clip has gunfire timestamps: {clip['file']}.")
            if clip["source"] in SOURCE_LABELS and not times:
                raise ValueError(f"Add a confirmed shot timestamp to {clip['file']}.")
            background_seconds = sum(right - left for left, right in background)
            if clip["source"] == "no_gunfire":
                background_seconds = duration
            windows = [
                (start, end, samples, reference_label(start, end, clip))
                for start, end, samples in audio_windows(mono, WINDOW_SECONDS)
            ]
            videos.append((clip, windows, background_seconds))
    return videos


def compare_videos(videos, detector, models):
    totals = Counter()
    for clip, windows, background_seconds in videos:
        print(f"\n{clip['file']} ({clip['source']})")
        features = np.stack(
            [
                stage1_features(x, DETECTION_RATE, 10, add_loud_fraction=True)
                for _, _, x, _ in windows
            ]
        )
        gunfire_column = detector.classes_.tolist().index("gunfire")
        flagged = detector.predict_proba(features)[:, gunfire_column] >= DETECTION_THRESHOLD
        missed = sum(
            not any(
                start <= time < end and flag
                for (start, end, _, _), flag in zip(windows, flagged, strict=True)
            )
            for time in clip["gunfire_times"]
        )
        background_alerts = 0
        previous_end = -1.0
        for (start, end, _, reference), flag in zip(windows, flagged, strict=True):
            if flag and reference == "background":
                background_alerts += start > previous_end
                previous_end = end
        print(f"  Stage 1 missed {missed}/{len(clip['gunfire_times'])} annotated shots")
        if background_seconds:
            rate = background_alerts / (background_seconds / 60)
            print(f"  Stage 1 background alerts: {background_alerts} ({rate:.2f}/minute)")
        totals["missed"] += missed
        totals["shots"] += len(clip["gunfire_times"])
        totals["alerts"] += background_alerts
        totals["background_seconds"] += background_seconds
        source = clip["source"]
        positive = [
            (x, flag)
            for (_, _, x, ref), flag in zip(windows, flagged, strict=True)
            if ref == "gunfire"
        ]
        if not positive:
            continue
        x = np.stack(
            [
                stage2_features(samples, DETECTION_RATE, target_rate=CLASSIFICATION_RATE)
                for samples, _ in positive
            ]
        )
        passed = np.array([flag for _, flag in positive], dtype=bool)
        totals[source, "windows"] += len(x)
        totals[source, "passed"] += int(passed.sum())
        for name, model in models.items():
            matches = model.predict(x) == source
            direct, gated = int(matches.sum()), int(matches[passed].sum())
            print(f"  {name}: direct {direct}/{len(x)}, after Stage 1 {gated}/{passed.sum()}")
            totals[name, source, "direct"] += direct
            totals[name, source, "gated"] += gated

    print(
        f"\nStage 1 missed {totals['missed']}/{totals['shots']} annotated shots across the videos."
    )
    minutes = totals["background_seconds"] / 60
    if minutes:
        print(
            f"Stage 1 background alerts: {totals['alerts'] / minutes:.2f}/minute "
            f"({minutes:.1f} min)."
        )
    print("\nStage 2 results by class (windows from the same video overlap)")
    for source in SOURCE_LABELS:
        for name in models:
            print(
                f"  {source} | {name}: "
                f"direct {totals[name, source, 'direct']}/{totals[source, 'windows']}, "
                f"after Stage 1 {totals[name, source, 'gated']}/{totals[source, 'passed']}"
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review", type=Path, default=REVIEW)
    parser.add_argument("--benchmark", type=Path, default=BENCHMARK)
    parser.add_argument("--split", choices=("development", "final"), default="development")
    parser.add_argument("--seed", type=int, default=42, help="Shared seed for the matched models.")
    parser.add_argument(
        "--check-inputs", action="store_true", help="Check readiness without fitting."
    )
    args = parser.parse_args()

    try:
        audio_root, rows = load_review(args.review)
        video_root, clips = load_benchmark(args.benchmark, args.split)
        prepared = Counter((r["label"], r["status"]) for r in rows)
        for label in SOURCE_LABELS:
            print(
                f"{label}: {prepared[label, 'confirmed']} confirmed, "
                f"{prepared[label, 'pending']} pending"
            )
        video_counts = Counter(c["source"] for c in clips)
        print(f"Reviewed {args.split} videos: {dict(video_counts) or 'none'}")
        if args.check_inputs:
            for path in [
                *(audio_root / r["relative_path"] for r in rows),
                *(video_root / c["file"] for c in clips),
            ]:
                if not path.is_file():
                    raise ValueError(f"Missing audio or video: {path}")
            extract_video_windows(video_root, clips)
            return
        if not all(video_counts[label] for label in (*SOURCE_LABELS, "no_gunfire")):
            raise ValueError(
                "Review PUBG, controlled-range and background videos in this split first."
            )
        whole, cropped, labels = matched_features(audio_root, rows)
        videos = extract_video_windows(video_root, clips)
    except (OSError, ValueError, sf.LibsndfileError) as error:
        parser.exit(1, f"Unable to run the Stage 2 comparison: {error}\n")

    print(f"Matched training: {len(labels) // 2} recordings per class, seed {args.seed}.")
    print(f"Frozen Stage 1: {DETECTOR.name}, cutoff {DETECTION_THRESHOLD:.2f}")
    models = {
        "App reference (500 clips)": train_classifier(ROOT),
        "Matched whole clip": make_stage2_classifier(args.seed).fit(whole, labels),
        "Matched 3-second window": make_stage2_classifier(args.seed).fit(cropped, labels),
    }
    compare_videos(videos, train_detector(ROOT, DETECTOR), models)


if __name__ == "__main__":
    main()
