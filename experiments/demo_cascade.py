import argparse
import json
import math
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

import librosa
import numpy as np
import soundfile as sf
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

# Support both the direct experiment command and imports from the web API.
if __package__:
    from .pilot_stage1_mfcc import extract_features as stage1_features
    from .pilot_stage1_mfcc import load_features as stage1_training_features
    from .pilot_stage2_mfcc import extract_features as stage2_features
    from .pilot_stage2_mfcc import load_features as stage2_training_features
else:
    from pilot_stage1_mfcc import extract_features as stage1_features
    from pilot_stage1_mfcc import load_features as stage1_training_features
    from pilot_stage2_mfcc import extract_features as stage2_features
    from pilot_stage2_mfcc import load_features as stage2_training_features

DETECTION_RATE = 44_100
CLASSIFICATION_RATE = 16_000
DETECTION_THRESHOLD = 0.51
STAGE1_MANIFEST = Path("data/EchoGuard_stage1_urban_negatives.json")


@dataclass(frozen=True)  # Store the prediction results for each audio window.
class WindowPrediction:
    start: float
    end: float
    gunfire_score: float
    stage2_label: str | None
    stage2_score: float | None


def train_detector(repo_root, stage1_manifest=STAGE1_MANIFEST):
    # Load the Stage 1 training data and fit the Random Forest.
    stage1 = json.loads((repo_root / stage1_manifest).read_text())
    train_clips = [clip for clip in stage1["clips"] if clip["split"] == "train"]
    x1 = stage1_training_features(
        train_clips, repo_root / stage1["path_root"], 10, add_loud_fraction=True
    )
    detector = RandomForestClassifier(n_estimators=50, random_state=42)
    detector.fit(x1, [clip["class"] for clip in train_clips])
    return detector


def train_classifier(repo_root):
    # Train the Stage 2 MLP using consistently resampled audio.
    stage2 = json.loads((repo_root / "data/EchoGuard_stage2_1000_train.json").read_text())
    stage2["path_root"] = str(repo_root / stage2["path_root"])
    x2, y2, _ = stage2_training_features(
        stage2, "train", per_class=250, target_rate=CLASSIFICATION_RATE
    )
    return make_stage2_classifier().fit(x2, y2)


def make_stage2_classifier(seed=42):
    return make_pipeline(
        StandardScaler(),
        MLPClassifier(
            hidden_layer_sizes=(32, 16), activation="relu", max_iter=500, random_state=seed
        ),
    )


def train_models(repo_root, stage1_manifest=STAGE1_MANIFEST):
    return train_detector(repo_root, stage1_manifest), train_classifier(repo_root)


def read_audio(ffmpeg, path, wav):
    result = subprocess.run(
        [
            ffmpeg,
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-c:a",
            "pcm_f32le",
            str(wav),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode:
        raise ValueError(f"Could not extract audio from {path}: {result.stderr.strip()}")
    samples, sample_rate = sf.read(wav, dtype="float32", always_2d=True)
    if not len(samples) or not np.isfinite(samples).all():
        raise ValueError(f"{path} has no usable audio samples")
    # Combine the audio channels and resample for Stage 1.
    mono = samples.mean(axis=1)
    if sample_rate != DETECTION_RATE:
        mono = librosa.resample(mono, orig_sr=sample_rate, target_sr=DETECTION_RATE)
    return mono


def audio_windows(audio, window_seconds):
    frames = round(window_seconds * DETECTION_RATE) if window_seconds else len(audio)
    # Advance by half a window to keep neighbouring windows overlapping.
    hop = max(1, frames // 2)
    last_start = max(0, len(audio) - frames)

    for start in [*range(0, last_start, hop), last_start]:
        end = min(start + frames, len(audio))
        yield start / DETECTION_RATE, end / DETECTION_RATE, audio[start:end]


def predict_source(window, classifier):
    features = stage2_features(window, DETECTION_RATE, target_rate=CLASSIFICATION_RATE)
    scores = classifier.predict_proba(features[None, :])[0]
    index = scores.argmax()
    return str(classifier.classes_[index]), float(scores[index])


def predict_windows(audio, window_seconds, detector, classifier):
    gunfire_column = detector.classes_.tolist().index("gunfire")
    for start, end, window in audio_windows(audio, window_seconds):
        features = stage1_features(window, DETECTION_RATE, 10, add_loud_fraction=True)
        gunfire_score = float(detector.predict_proba(features[None, :])[0, gunfire_column])
        label = None
        score = None
        # Run Stage 2 only when Stage 1 flags the window.
        if gunfire_score >= DETECTION_THRESHOLD:
            label, score = predict_source(window, classifier)

        # Return a structured prediction for the terminal or web API.
        yield WindowPrediction(
            start=start,
            end=end,
            gunfire_score=gunfire_score,
            stage2_label=label,
            stage2_score=score,
        )


def print_predictions(name, audio, window_seconds, detector, classifier):
    print(f"\n{name}")
    print(f"{'Start':>8} {'End':>8} {'Gunfire score':>15}  {'Stage 2 label':<20} {'Stage 2 score'}")
    for result in predict_windows(audio, window_seconds, detector, classifier):
        label = result.stage2_label or "—"
        score = f"{result.stage2_score:.3f}" if result.stage2_score is not None else "—"
        print(
            f"{result.start:7.2f}s {result.end:7.2f}s "
            f"{result.gunfire_score:15.3f}  {label:<20} {score}"
        )


def main():
    parser = argparse.ArgumentParser(description="Run EchoGuard's two stages on audio or video.")
    parser.add_argument("media", nargs="+", type=Path, help="Local audio or video files.")
    parser.add_argument(
        "--window-seconds",
        type=float,
        help="Scan in half-overlapping windows. Defaults to one prediction per file.",
    )
    parser.add_argument(
        "--join", action="store_true", help="Scan the files as one timeline. Default window: 3 s."
    )
    parser.add_argument(
        "--stage1-manifest",
        type=Path,
        default=STAGE1_MANIFEST,
        help="Choose the Stage 1 training data for a comparison experiment.",
    )
    args = parser.parse_args()
    seconds = args.window_seconds
    if seconds is not None and (not math.isfinite(seconds) or seconds < 1 / DETECTION_RATE):
        parser.error("--window-seconds must be a positive, finite duration of at least one sample")
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        parser.error("FFmpeg must be available on PATH")

    try:
        with TemporaryDirectory() as directory:
            wav = Path(directory) / "input.wav"
            inputs = [(path.name, read_audio(ffmpeg, path.resolve(), wav)) for path in args.media]
        print("Fitting the Stage 1 Random Forest and Stage 2 MLP from their training manifests.")
        print(f"Stage 1 training manifest: {args.stage1_manifest}")
        detector, classifier = train_models(
            Path(__file__).resolve().parents[1], args.stage1_manifest
        )
    except (OSError, ValueError, sf.LibsndfileError) as error:
        parser.exit(1, f"Unable to run EchoGuard: {error}\n")

    print(f"Stage 1 threshold {DETECTION_THRESHOLD:.2f}. A dash means Stage 1 filtered the window.")
    if args.join:
        offset = 0
        print("\nJoined input ranges:")
        for name, audio in inputs:
            end = offset + len(audio)
            print(f"  {offset / DETECTION_RATE:.2f}s–{end / DETECTION_RATE:.2f}s  {name}")
            offset = end
        joined = np.concatenate([audio for _, audio in inputs])
        print_predictions("Joined timeline", joined, seconds or 3.0, detector, classifier)
    else:
        for name, audio in inputs:
            print_predictions(name, audio, seconds, detector, classifier)


if __name__ == "__main__":
    main()
