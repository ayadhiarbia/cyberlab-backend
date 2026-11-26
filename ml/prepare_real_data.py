"""Convert the raw NSL-KDD training file into a numeric, model-ready CSV."""

from pathlib import Path

import pandas as pd

if __package__:
    from .nsl_kdd import (
        CATEGORICAL_FEATURES,
        DIFFICULTY_COLUMN,
        FEATURE_COLUMNS,
        LABEL_COLUMN,
        NSL_KDD_COLUMNS,
    )
else:
    from nsl_kdd import (
        CATEGORICAL_FEATURES,
        DIFFICULTY_COLUMN,
        FEATURE_COLUMNS,
        LABEL_COLUMN,
        NSL_KDD_COLUMNS,
    )


DATA_DIR = Path(__file__).parent / "data" / "real_data"
SOURCE_FILE = DATA_DIR / "KDDTrain+.txt"
OUTPUT_FILE = DATA_DIR / "processed_data.csv"

DOS_ATTACKS = {
    "apache2", "back", "land", "mailbomb", "neptune", "pod",
    "processtable", "smurf", "teardrop", "udpstorm", "worm",
}
PROBE_ATTACKS = {"ipsweep", "mscan", "nmap", "portsweep", "saint", "satan"}
R2L_ATTACKS = {
    "ftp_write", "guess_passwd", "imap", "multihop", "named", "phf",
    "sendmail", "snmpgetattack", "snmpguess", "spy", "warezclient",
    "warezmaster", "xlock", "xsnoop",
}
U2R_ATTACKS = {
    "buffer_overflow", "loadmodule", "perl", "rootkit", "ps", "sqlattack",
    "xterm",
}
ATTACK_TO_CLASS = {
    **{attack: "DOS" for attack in DOS_ATTACKS},
    **{attack: "PROBE" for attack in PROBE_ATTACKS},
    **{attack: "R2L" for attack in R2L_ATTACKS},
    **{attack: "U2R" for attack in U2R_ATTACKS},
    "normal": "NORMAL",
}


def main():
    if not SOURCE_FILE.is_file():
        raise FileNotFoundError(f"NSL-KDD source file not found: {SOURCE_FILE}")

    data = pd.read_csv(SOURCE_FILE, header=None, names=NSL_KDD_COLUMNS)
    if len(data.columns) != 43:
        raise ValueError(f"Expected 43 NSL-KDD columns, found {len(data.columns)}.")

    labels = data[LABEL_COLUMN].astype(str).str.strip().str.lower().str.rstrip(".")
    mapped_labels = labels.map(ATTACK_TO_CLASS)
    unknown_labels = sorted(labels[mapped_labels.isna()].unique())
    if unknown_labels:
        raise ValueError(
            "NSL-KDD labels have no attack-family mapping: "
            + ", ".join(unknown_labels)
        )

    features = data[FEATURE_COLUMNS].copy()
    for column in CATEGORICAL_FEATURES:
        features[column] = features[column].astype(str).str.strip().str.lower()
    for column in FEATURE_COLUMNS:
        if column not in CATEGORICAL_FEATURES:
            features[column] = pd.to_numeric(features[column], errors="raise")

    processed = pd.get_dummies(
        features,
        columns=CATEGORICAL_FEATURES,
        dtype="uint8",
    )
    processed[LABEL_COLUMN] = mapped_labels
    processed = processed.drop(columns=[DIFFICULTY_COLUMN], errors="ignore")

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    processed.to_csv(OUTPUT_FILE, index=False)
    print(f"Processed {len(processed):,} rows to {OUTPUT_FILE}")
    print("Class distribution:")
    print(processed[LABEL_COLUMN].value_counts().reindex(
        ["NORMAL", "DOS", "PROBE", "R2L", "U2R"], fill_value=0
    ).to_string())
    print(f"Encoded feature count: {len(processed.columns) - 1}")


if __name__ == "__main__":
    main()
