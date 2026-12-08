import argparse
import json
from collections import Counter
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from sklearn.ensemble import RandomForestClassifier


def parse_args():
    parser = argparse.ArgumentParser(description="Train and evaluate the Stage 1 Random Forest.")
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path("data/EchoGuard_stage1_mixed_training.json"),
        help="Choose the clips to train and evaluate on.",
    )
    parser.add_argument(
        "--training-manifest",
        type=Path,
        help="Train on a different set of clips while keeping the same evaluation set.",
    )
    parser.add_argument(
        "--split",
        choices=("validation", "test"),
        help="Defaults to validation if the manifest has it, otherwise test.",
    )
    parser.add_argument("--n-mfcc", type=int, default=10)
    parser.add_argument("--trees", type=int, default=50)
    parser.add_argument(
        "--loud-fraction", action="store_true", help="Add the fraction of loud audio frames."
    )
    parser.add_argument(
        "--threshold", type=float, default=0.5, help="Minimum score to flag gunfire."
    )
    args = parser.parse_args()
    if not 1 <= args.n_mfcc <= 128 or args.trees < 1:
        parser.error("Use 1–128 MFCCs and at least one tree.")
    if not 0 <= args.threshold <= 1:
        parser.error("The gunfire threshold must be between 0 and 1.")
    return args


def extract_features(mono, sample_rate, n_mfcc, *, add_loud_fraction=False):
    mfcc = librosa.feature.mfcc(y=mono, sr=sample_rate, n_mfcc=n_mfcc)

    # Each coefficient contributes its mean and standard deviation.
    features = np.concatenate([mfcc.mean(axis=1), mfcc.std(axis=1)])
    if add_loud_fraction:
        frame_size = round(0.025 * sample_rate)
        rms = librosa.feature.rms(y=mono, frame_length=frame_size, hop_length=frame_size)[0]
        # Count frames louder than half the clip’s loudest frame.
        loud_fraction = (rms > 0.5 * rms.max()).mean()
        features = np.append(features, loud_fraction)
    return features


def load_features(clips, audio_root, n_mfcc, *, add_loud_fraction=False):
    rows = []
    for clip in clips:
        audio, sample_rate = sf.read(
            audio_root / clip["relative_path"], dtype="float32", always_2d=True
        )
        rows.append(
            extract_features(
                audio.mean(axis=1), sample_rate, n_mfcc, add_loud_fraction=add_loud_fraction
            )
        )
    return np.stack(rows)


def print_results(clips, predictions, gunfire_scores, audio_root, split):
    # A new label or dataset starts with a count of zero.
    totals_by_label = Counter()
    errors_by_label = Counter()
    totals_by_source = Counter()
    correct_by_source = Counter()
    mistakes = []

    # Pair each prediction with its clip and look up the known label.
    for clip, predicted, score in zip(clips, predictions, gunfire_scores, strict=True):
        actual = clip["class"]
        source = clip.get("source", "PUBG")
        totals_by_label[actual] += 1
        totals_by_source[source] += 1
        if predicted == actual:
            correct_by_source[source] += 1
        else:
            errors_by_label[actual] += 1
            mistakes.append((clip["relative_path"], actual, predicted, score))

    print(f"\nMisclassified files ({len(mistakes)}):")
    for relative_path, actual, predicted, score in mistakes:
        print(f"  {audio_root / relative_path}")
        print(f"    Actual: {actual} | Predicted: {predicted} | Gunfire score: {score:.3f}")

    print("\nCorrect predictions by source:")
    for source, count in totals_by_source.items():
        print(f"  {source}: {correct_by_source[source]}/{count}")

    # A missed gunfire clip is a missed detection. Flagging other audio is a false alert.
    gunfire_total = totals_by_label["gunfire"]
    no_gunfire_total = totals_by_label["no_gunfire"]
    print(f"\nMissed detections: {errors_by_label['gunfire']}/{gunfire_total} gunfire clips")
    print(f"False alerts: {errors_by_label['no_gunfire']}/{no_gunfire_total} no-gunfire clips")
    total = len(clips)
    correct = total - len(mistakes)
    print(f"{split.capitalize()} accuracy: {correct}/{total} ({correct / total:.1%})")


def main():
    args = parse_args()
    repo_root = Path(__file__).resolve().parents[1]
    manifest = json.loads((repo_root / args.manifest).read_text(encoding="utf-8"))
    training_manifest = manifest
    if args.training_manifest is not None:
        training_path = repo_root / args.training_manifest
        training_manifest = json.loads(training_path.read_text(encoding="utf-8"))

    has_validation = any(clip["split"] == "validation" for clip in manifest["clips"])
    split = args.split or ("validation" if has_validation else "test")
    train_clips = [clip for clip in training_manifest["clips"] if clip["split"] == "train"]
    eval_clips = [clip for clip in manifest["clips"] if clip["split"] == split]
    if not train_clips or not eval_clips:
        raise SystemExit(f"The manifests need a non-empty train split and {split} split.")

    # Keep the same clip or recording group out of both splits.
    for key in ("relative_path", "group"):
        train_keys = {clip[key] for clip in train_clips}
        eval_keys = {clip[key] for clip in eval_clips}
        if train_keys & eval_keys:
            raise SystemExit(f"Training and {split} share a {key}; use separate recordings.")

    train_root = repo_root / training_manifest["path_root"]
    train_features = load_features(
        train_clips, train_root, args.n_mfcc, add_loud_fraction=args.loud_fraction
    )
    train_labels = [clip["class"] for clip in train_clips]
    if set(train_labels) != {"gunfire", "no_gunfire"}:
        raise SystemExit("Training clips must include both gunfire and no_gunfire labels.")
    print(f"Settings: {args.n_mfcc} MFCCs, {args.trees} trees, random seed 42")
    if args.loud_fraction:
        print("Extra feature: loud-frame fraction")
    print(f"Training features: {train_features.shape}")
    model = RandomForestClassifier(n_estimators=args.trees, random_state=42)
    model.fit(train_features, train_labels)

    eval_root = repo_root / manifest["path_root"]
    eval_features = load_features(
        eval_clips, eval_root, args.n_mfcc, add_loud_fraction=args.loud_fraction
    )
    print(f"{split.capitalize()} features: {eval_features.shape}")
    # Find the gunfire column and apply the cutoff to that score for each clip.
    gunfire_column = model.classes_.tolist().index("gunfire")
    gunfire_scores = model.predict_proba(eval_features)[:, gunfire_column]
    predictions = np.where(gunfire_scores >= args.threshold, "gunfire", "no_gunfire")
    print(f"Gunfire threshold: {args.threshold:g}")
    print_results(eval_clips, predictions, gunfire_scores, eval_root, split)


if __name__ == "__main__":
    main()
