"""Train the five-class NSL-KDD attack-family classifier."""

import json
import pickle
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.optim as optim
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torch.utils.data import DataLoader, TensorDataset

if __package__:
    from .model import NSLKDDClassifier
    from .nsl_kdd import (
        CLASS_NAMES,
        DROPOUT,
        HIDDEN1,
        HIDDEN2,
        LABEL_COLUMN,
        NUMERICAL_FEATURES,
    )
else:
    from model import NSLKDDClassifier
    from nsl_kdd import (
        CLASS_NAMES,
        DROPOUT,
        HIDDEN1,
        HIDDEN2,
        LABEL_COLUMN,
        NUMERICAL_FEATURES,
    )


ROOT = Path(__file__).parent
DATA_FILE = ROOT / "data" / "real_data" / "processed_data.csv"
MODEL_DIR = ROOT / "models"
RESULTS_DIR = ROOT / "results"

SEED = 42
TEST_SIZE = 0.20
EPOCHS = 30
BATCH_SIZE = 512
LEARNING_RATE = 0.001


def main():
    if not DATA_FILE.is_file():
        raise FileNotFoundError(
            f"Processed NSL-KDD data not found: {DATA_FILE}. "
            "Run ml/prepare_real_data.py first."
        )

    MODEL_DIR.mkdir(exist_ok=True)
    RESULTS_DIR.mkdir(exist_ok=True)
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"[device] {device}")

    print("\n[1/5] Loading processed dataset...")
    data = pd.read_csv(DATA_FILE)
    if LABEL_COLUMN not in data:
        raise ValueError(f"Processed dataset must contain a {LABEL_COLUMN!r} column.")

    labels = data[LABEL_COLUMN].astype(str)
    unknown_classes = sorted(set(labels) - set(CLASS_NAMES))
    if unknown_classes:
        raise ValueError(f"Unexpected target classes: {', '.join(unknown_classes)}")

    feature_columns = [column for column in data.columns if column != LABEL_COLUMN]
    missing_numeric = sorted(set(NUMERICAL_FEATURES) - set(feature_columns))
    if missing_numeric:
        raise ValueError(
            "Processed dataset is missing numerical columns: "
            + ", ".join(missing_numeric)
        )
    if not feature_columns:
        raise ValueError("The processed dataset contains no features.")

    class_to_idx = {name: index for index, name in enumerate(CLASS_NAMES)}
    y = labels.map(class_to_idx).to_numpy(dtype=np.int64)
    X = data[feature_columns].to_numpy(dtype=np.float32)
    print(f"  rows: {len(data):,}")
    print(f"  classes: {CLASS_NAMES}")
    print(f"  features: {X.shape[1]}")

    print("\n[2/5] Splitting and scaling...")
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=TEST_SIZE,
        random_state=SEED,
        stratify=y,
    )
    numeric_indices = [
        feature_columns.index(column) for column in NUMERICAL_FEATURES
    ]
    scaler = StandardScaler()
    X_train[:, numeric_indices] = scaler.fit_transform(X_train[:, numeric_indices])
    X_test[:, numeric_indices] = scaler.transform(X_test[:, numeric_indices])

    with (MODEL_DIR / "scaler.pkl").open("wb") as file:
        pickle.dump(scaler, file)

    print("\n[3/5] Building MLP...")
    model = NSLKDDClassifier(X_train.shape[1], len(CLASS_NAMES)).to(device)
    train_dataset = TensorDataset(
        torch.tensor(X_train, dtype=torch.float32),
        torch.tensor(y_train, dtype=torch.long),
    )
    train_loader = DataLoader(
        train_dataset,
        batch_size=BATCH_SIZE,
        shuffle=True,
        generator=torch.Generator().manual_seed(SEED),
    )
    X_test_tensor = torch.tensor(X_test, dtype=torch.float32, device=device)
    y_test_tensor = torch.tensor(y_test, dtype=torch.long, device=device)
    criterion = nn.CrossEntropyLoss()
    optimizer = optim.Adam(model.parameters(), lr=LEARNING_RATE)

    train_losses = []
    train_accuracies = []
    test_losses = []
    test_accuracies = []

    print("\n[4/5] Training...")
    for epoch in range(1, EPOCHS + 1):
        model.train()
        total_loss = 0.0
        correct = 0
        total = 0
        for batch_features, batch_labels in train_loader:
            batch_features = batch_features.to(device)
            batch_labels = batch_labels.to(device)
            optimizer.zero_grad()
            logits = model(batch_features)
            loss = criterion(logits, batch_labels)
            loss.backward()
            optimizer.step()

            total_loss += loss.item() * batch_features.size(0)
            correct += (logits.argmax(dim=1) == batch_labels).sum().item()
            total += batch_labels.size(0)

        train_losses.append(total_loss / total)
        train_accuracies.append(correct / total)

        model.eval()
        with torch.no_grad():
            test_logits = model(X_test_tensor)
            test_loss = criterion(test_logits, y_test_tensor)
            test_predictions = test_logits.argmax(dim=1).cpu().numpy()
        test_losses.append(test_loss.item())
        test_accuracies.append(accuracy_score(y_test, test_predictions))

        if epoch == 1 or epoch % 5 == 0:
            print(
                f"  epoch {epoch:>2}/{EPOCHS} "
                f"train_loss={train_losses[-1]:.4f} "
                f"train_acc={train_accuracies[-1]:.4f} "
                f"test_loss={test_losses[-1]:.4f} "
                f"test_acc={test_accuracies[-1]:.4f}"
            )

    print("\n[5/5] Evaluating and saving...")
    model.eval()
    with torch.no_grad():
        y_pred = model(X_test_tensor).argmax(dim=1).cpu().numpy()

    accuracy = accuracy_score(y_test, y_pred)
    macro_f1 = f1_score(y_test, y_pred, average="macro", zero_division=0)
    report = classification_report(
        y_test,
        y_pred,
        labels=list(range(len(CLASS_NAMES))),
        target_names=CLASS_NAMES,
        digits=4,
        zero_division=0,
    )
    matrix = confusion_matrix(
        y_test,
        y_pred,
        labels=list(range(len(CLASS_NAMES))),
    )
    print(f"\n  Accuracy : {accuracy:.4f}")
    print(f"  Macro F1 : {macro_f1:.4f}")
    print(f"\n{report}")

    metrics = {
        "accuracy": float(accuracy),
        "macro_f1": float(macro_f1),
        "classes": CLASS_NAMES,
        "feature_count": len(feature_columns),
        "classification_report": classification_report(
            y_test,
            y_pred,
            labels=list(range(len(CLASS_NAMES))),
            target_names=CLASS_NAMES,
            digits=4,
            zero_division=0,
            output_dict=True,
        ),
    }
    with (RESULTS_DIR / "real_metrics.json").open("w", encoding="utf-8") as file:
        json.dump(metrics, file, indent=2, ensure_ascii=False)

    figure, axis = plt.subplots(figsize=(8, 7))
    axis.imshow(matrix, cmap="Blues")
    axis.set_xticks(range(len(CLASS_NAMES)), CLASS_NAMES, rotation=45, ha="right")
    axis.set_yticks(range(len(CLASS_NAMES)), CLASS_NAMES)
    axis.set_xlabel("Predicted")
    axis.set_ylabel("True")
    axis.set_title(f"NSL-KDD Confusion Matrix — Accuracy {accuracy:.2%}")
    for row in range(len(CLASS_NAMES)):
        for column in range(len(CLASS_NAMES)):
            axis.text(
                column,
                row,
                str(matrix[row, column]),
                ha="center",
                va="center",
                color="white" if matrix[row, column] > matrix.max() / 2 else "black",
            )
    figure.tight_layout()
    figure.savefig(RESULTS_DIR / "real_confusion_matrix.png", dpi=120)
    plt.close(figure)

    checkpoint = {
        "state_dict": model.cpu().state_dict(),
        "input_dim": len(feature_columns),
        "classes": CLASS_NAMES,
        "class_to_idx": class_to_idx,
        "feature_columns": feature_columns,
        "numerical_features": NUMERICAL_FEATURES,
        "hidden1": HIDDEN1,
        "hidden2": HIDDEN2,
        "dropout": DROPOUT,
    }
    model_path = MODEL_DIR / "real_classifier.pt"
    torch.save(checkpoint, model_path)
    print(f"  model: {model_path}")
    print(f"  scaler: {MODEL_DIR / 'scaler.pkl'}")
    print(f"  metrics: {RESULTS_DIR / 'real_metrics.json'}")
    print(f"  confusion matrix: {RESULTS_DIR / 'real_confusion_matrix.png'}")


if __name__ == "__main__":
    main()
