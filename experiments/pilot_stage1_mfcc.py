import json
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from sklearn.ensemble import RandomForestClassifier


def load_features(manifest, audio_root, split):
    rows = []
    labels = []
    paths = []

    for clip in manifest["clips"]:
        if clip["split"] != split:
            continue

        audio_path = audio_root / clip["relative_path"]
        audio, sample_rate = sf.read(audio_path, dtype="float32", always_2d=True)
        mono = audio.mean(axis=1)
        mfcc = librosa.feature.mfcc(y=mono, sr=sample_rate, n_mfcc=10)

        # Summarise each coefficient across time to get 20 features per clip.
        rows.append(np.concatenate([mfcc.mean(axis=1), mfcc.std(axis=1)]))
        labels.append(clip["class"])
        paths.append(audio_path)

    return np.stack(rows), labels, paths


def main():
    repo_root = Path(__file__).resolve().parents[1]
    manifest_path = repo_root / "data" / "EchoGuard_stage1_mixed_training.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    audio_root = repo_root / manifest["path_root"]

    # Fit the model using only the training split.
    X_train, y_train, _ = load_features(manifest, audio_root, "train")
    print(f"Training features: {X_train.shape}")

    model = RandomForestClassifier(n_estimators=50, random_state=42)
    model.fit(X_train, y_train)

    # The known test labels are used to score predictions after training.
    X_test, y_test, test_paths = load_features(manifest, audio_root, "test")
    print(f"Test features: {X_test.shape}")
    predictions = model.predict(X_test)

    missed_detections = 0
    false_alerts = 0
    misclassified = []

    for audio_path, actual, predicted in zip(test_paths, y_test, predictions, strict=True):
        if actual == predicted:
            continue

        if actual == "gunfire":
            missed_detections += 1
        else:
            false_alerts += 1

        misclassified.append((audio_path, actual, predicted))

    print(f"\nMisclassified files ({len(misclassified)}):")
    for audio_path, actual, predicted in misclassified:
        print(f"  {audio_path}")
        print(f"    Actual: {actual} | Predicted: {predicted}")

    print(f"\nMissed detections: {missed_detections}/{y_test.count('gunfire')} gunfire clips")
    print(f"False alerts: {false_alerts}/{y_test.count('no_gunfire')} no-gunfire clips")

    total = len(y_test)
    correct = total - len(misclassified)
    print(f"Test accuracy: {correct}/{total} ({correct / total:.1%})")


if __name__ == "__main__":
    main()
