import argparse
import json
from collections import Counter
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def extract_features(mono, sample_rate, *, target_rate=None):
    if target_rate is not None and sample_rate != target_rate:
        mono = librosa.resample(mono, orig_sr=sample_rate, target_sr=target_rate)
        sample_rate = target_rate
    mfcc = librosa.feature.mfcc(y=mono, sr=sample_rate, n_mfcc=13)
    return np.concatenate([mfcc.mean(axis=1), mfcc.std(axis=1)])


def load_features(manifest, split, per_class=None, *, target_rate=None):
    rows = []
    labels = []
    paths = []
    audio_root = Path(manifest["path_root"])

    for label in ("PUBG", "controlled_firearm"):
        clips = [
            clip for clip in manifest["clips"] if clip["split"] == split and clip["class"] == label
        ]

        for clip in clips[:per_class]:
            audio_path = audio_root / clip["relative_path"]
            audio, sample_rate = sf.read(audio_path, dtype="float32", always_2d=True)
            rows.append(extract_features(audio.mean(axis=1), sample_rate, target_rate=target_rate))
            labels.append(label)
            paths.append(audio_path)

    return np.stack(rows), labels, paths


def main():
    parser = argparse.ArgumentParser(description="Compare classifiers for Stage 2 audio.")
    parser.add_argument("--model", choices=("random-forest", "mlp"), default="random-forest")
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path("data/EchoGuard_stage2_pilot_split.json"),
        help="JSON manifest listing the clips in each split.",
    )
    parser.add_argument(
        "--split",
        choices=("validation", "test"),
        help="Evaluation split. Defaults to validation for MLP and test for Random Forest.",
    )
    parser.add_argument(
        "--test-manifest",
        type=Path,
        help="Separate manifest with test clips. Use with --split test.",
    )
    parser.add_argument(
        "--train-per-class",
        type=int,
        help="Use only the first N training clips per class. Defaults to all training clips.",
    )
    args = parser.parse_args()
    if args.train_per_class is not None and args.train_per_class < 1:
        parser.error("--train-per-class must be at least 1")
    split = args.split or ("validation" if args.model == "mlp" else "test")
    if args.test_manifest is not None and split != "test":
        parser.error("--test-manifest requires --split test")
    split_name = split.capitalize()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    eval_manifest = manifest
    is_pubg_probe = False
    if args.test_manifest is not None:
        eval_manifest = json.loads(args.test_manifest.read_text(encoding="utf-8"))
        is_pubg_probe = eval_manifest.get("evaluation_type") == "pubg_weapon_effects_probe"
        test_labels = {clip["class"] for clip in eval_manifest["clips"] if clip["split"] == "test"}
        expected_labels = {"PUBG"} if is_pubg_probe else {"PUBG", "controlled_firearm"}
        if test_labels != expected_labels:
            label_names = ", ".join(sorted(expected_labels))
            parser.error(f"--test-manifest must contain test labels {label_names}")
    if not any(clip["split"] == split for clip in eval_manifest["clips"]):
        parser.error(f"{args.test_manifest or args.manifest} has no {split} clips")

    # Load training data used by the model to learn classification patterns
    X_train, y_train, _ = load_features(manifest, "train", args.train_per_class)
    print(f"Training features: {X_train.shape}")

    if args.model == "mlp":
        # Fit the scaler on training features before training the neural network.
        model = make_pipeline(
            StandardScaler(),
            MLPClassifier(
                hidden_layer_sizes=(32, 16),  # Neurons in each hidden layer
                activation="relu",
                max_iter=500,
                random_state=42,
            ),
        )
        print("Model: MLP (32 and 16 hidden neurons)")
    else:
        # Initialise Random Forest classifier with N decision trees
        model = RandomForestClassifier(n_estimators=50, random_state=42)
        print("Model: Random Forest (50 trees)")
    model.fit(X_train, y_train)

    X_eval, y_eval, eval_paths = load_features(eval_manifest, split)
    print(f"{split_name} features: {X_eval.shape}")

    # Predict the classes of the evaluation audio samples
    predictions = model.predict(X_eval)
    if is_pubg_probe:
        counts = Counter(predictions)
        print("\nBattleSound weapon-effect probe predictions:")
        for label in ("PUBG", "controlled_firearm"):
            count = counts[label]
            print(f"  {label}: {count}/{len(predictions)} ({count / len(predictions):.1%})")
        print("Gunfire content is unverified. These figures are prediction rates.")
        return

    misclassified = []

    # compare predicted labels with the actual labels
    for audio_path, actual, predicted in zip(eval_paths, y_eval, predictions, strict=True):
        if actual != predicted:
            misclassified.append((audio_path, actual, predicted))

    print(f"\nMisclassified files ({len(misclassified)}):")
    for audio_path, actual, predicted in misclassified:
        print(f"  {audio_path.resolve()}")
        print(f"    Actual: {actual} | Predicted: {predicted}")

    print("\nCorrect by class:")
    for label in ("PUBG", "controlled_firearm"):
        class_total = y_eval.count(label)
        class_errors = sum(actual == label for _, actual, _ in misclassified)
        print(f"  {label}: {class_total - class_errors}/{class_total}")

    # Calculate model's classification accuracy on the evaluation split
    total = len(y_eval)
    correct = total - len(misclassified)
    print(f"\n{split_name} accuracy: {correct}/{total} ({correct / total:.1%})")


if __name__ == "__main__":
    main()
