import csv
import json
from collections import Counter
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from sklearn.ensemble import RandomForestClassifier


def load_shot_times(csv_path):
    """Read the shot timestamps for each controlled-firearm audio file."""
    with csv_path.open(encoding="utf-8", newline="") as handle:
        return {
            row["filename"]: [
                float(time)
                for time in row["gunshot_location_in_seconds"].strip("[]").replace(",", " ").split()
            ]
            for row in csv.DictReader(handle)
        }


def read_mono(audio_path):
    audio, sample_rate = sf.read(audio_path, dtype="float32", always_2d=True)
    return audio.mean(axis=1), sample_rate


def extract_features(mono, sample_rate):
    mfcc = librosa.feature.mfcc(y=mono, sr=sample_rate, n_mfcc=10)
    # Average and standard deviation for 10 coefficients give 20 features.
    return np.concatenate([mfcc.mean(axis=1), mfcc.std(axis=1)])


def sliding_windows(mono, sample_rate):
    """Yield one-second windows with a half-second hop and their time ranges."""
    window_size = sample_rate
    hop_size = sample_rate // 2
    if len(mono) < window_size:
        mono = np.pad(mono, (0, window_size - len(mono)))

    last_start = len(mono) - window_size
    starts = list(range(0, last_start + 1, hop_size))
    if starts[-1] != last_start:
        starts.append(last_start)

    for start in starts:
        end = start + window_size
        yield start / sample_rate, end / sample_rate, mono[start:end]


def load_training_features(clips, audio_root, shot_times_by_file):
    whole_clip_rows = []
    whole_clip_labels = []
    window_rows = []
    window_labels = []
    skipped = 0

    for clip in clips:
        label = clip["class"]
        audio_path = audio_root / clip["relative_path"]
        shot_times = []
        if label == "gunfire":
            shot_times = clip.get("shot_times_s")
            if shot_times is None and clip.get("source") == "controlled_firearm":
                shot_times = shot_times_by_file.get(audio_path.stem)
            if not shot_times:
                # A clip-level gunfire label does not locate the event in time.
                skipped += 1
                continue

        mono, sample_rate = read_mono(audio_path)
        duration = len(mono) / sample_rate
        if any(not 0 <= time < duration for time in shot_times):
            raise ValueError(f"Shot timestamp outside audio duration: {audio_path}")

        # Both models use the same recordings for this comparison.
        whole_clip_rows.append(extract_features(mono, sample_rate))
        whole_clip_labels.append(label)

        for start, end, window in sliding_windows(mono, sample_rate):
            window_rows.append(extract_features(window, sample_rate))
            contains_shot = any(start <= time < end for time in shot_times)
            window_labels.append("gunfire" if contains_shot else "no_gunfire")

    print(f"Training gunfire clips skipped because they have no shot timestamps: {skipped}")
    return (
        (np.stack(whole_clip_rows), whole_clip_labels),
        (np.stack(window_rows), window_labels),
    )


def evaluate(model, clips, audio_root, *, windowed):
    totals_by_source = Counter()
    correct_by_source = Counter()
    totals_by_label = Counter()
    errors_by_label = Counter()
    mistakes = []

    for clip in clips:
        audio_path = audio_root / clip["relative_path"]
        mono, sample_rate = read_mono(audio_path)
        if windowed:
            rows = [
                extract_features(window, sample_rate)
                for _, _, window in sliding_windows(mono, sample_rate)
            ]
            # Flag a clip when at least one window is predicted as gunfire.
            predicted = "gunfire" if "gunfire" in model.predict(np.stack(rows)) else "no_gunfire"
        else:
            features = extract_features(mono, sample_rate)
            predicted = model.predict(features.reshape(1, -1))[0]

        actual = clip["class"]
        source = clip["source"]
        totals_by_source[source] += 1
        totals_by_label[actual] += 1
        if predicted == actual:
            correct_by_source[source] += 1
        else:
            errors_by_label[actual] += 1
            mistakes.append((audio_path, actual, predicted))

    print(f"Misclassified files ({len(mistakes)}):")
    for audio_path, actual, predicted in mistakes:
        print(f"  {audio_path}")
        print(f"    Actual: {actual} | Predicted: {predicted}")

    for source, total in totals_by_source.items():
        print(f"{source}: {correct_by_source[source]}/{total} correct")
    print(f"Missed detections: {errors_by_label['gunfire']}/{totals_by_label['gunfire']}")
    print(f"False alerts: {errors_by_label['no_gunfire']}/{totals_by_label['no_gunfire']}")

    correct = len(clips) - len(mistakes)
    print(f"Clip-level accuracy: {correct}/{len(clips)} ({correct / len(clips):.1%})")


def main():
    repo_root = Path(__file__).resolve().parents[1]
    manifest_path = repo_root / "data" / "EchoGuard_stage1_mixed_training.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    audio_root = repo_root / manifest["path_root"]
    metadata_path = audio_root / "edge-collected-gunshot-audio" / "gunshot-audio-all-metadata.csv"
    shot_times = load_shot_times(metadata_path)
    training_clips = [clip for clip in manifest["clips"] if clip["split"] == "train"]
    comparison_clips = [clip for clip in manifest["clips"] if clip["split"] == "test"]
    whole_clip, windowed = load_training_features(training_clips, audio_root, shot_times)

    for name, (features, labels), use_windows in (
        ("Whole-clip baseline on the same training recordings", whole_clip, False),
        ("Sliding-window model", windowed, True),
    ):
        print(f"\n{name}")
        print(f"Training features: {features.shape}")
        print(f"Training labels: {dict(Counter(labels))}")
        model = RandomForestClassifier(n_estimators=50, random_state=42)
        model.fit(features, labels)
        evaluate(model, comparison_clips, audio_root, windowed=use_windows)


if __name__ == "__main__":
    main()
