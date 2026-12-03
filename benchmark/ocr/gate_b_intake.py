"""Validate a private Gate B manifest and two independently submitted label files.

Verifies manifest integrity, recorded usage approval reference, disjoint development/holdout
splits per source document, two distinct reviewer IDs, and exact label reconciliation.
Does not establish legal consent or prove submissions were blind; those require human sign-off.
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path
from typing import Any


def _read_json(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_bytes())
    _require(isinstance(data, dict), f"Expected JSON object in {path.name}.")
    return data


def _require(condition: Any, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _non_empty_str(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _validate_capture_labels(capture_id: str, label_map: Any) -> None:
    _require(
        isinstance(label_map, dict) and len(label_map) > 0,
        f"Capture '{capture_id}' must contain at least one structured label.",
    )
    for metric_key, entry in label_map.items():
        _require(_non_empty_str(metric_key), f"Capture '{capture_id}' has an empty label key.")
        _require(
            isinstance(entry, dict),
            f"Label '{metric_key}' on capture '{capture_id}' must be a structured object.",
        )
        value = entry.get("value")
        _require(
            isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value),
            f"Label '{metric_key}' on capture '{capture_id}' requires a finite numeric value.",
        )
        _require(
            _non_empty_str(entry.get("unit")),
            f"Label '{metric_key}' on capture '{capture_id}' requires a non-empty unit.",
        )
        if "region" in entry and entry["region"] is not None:
            _require(
                _non_empty_str(entry["region"]),
                f"Label '{metric_key}' on capture '{capture_id}' region must be null or a non-empty string.",
            )


def verify(folder: Path) -> dict[str, Any]:
    folder = folder.resolve()
    manifest = _read_json(folder / "manifest.json")
    review_a = _read_json(folder / "labels-a.json")
    review_b = _read_json(folder / "labels-b.json")

    _require(_non_empty_str(manifest.get("approval_ref")), "Manifest needs a recorded usage approval reference.")
    reviewer_a = review_a.get("reviewer")
    reviewer_b = review_b.get("reviewer")
    _require(
        _non_empty_str(reviewer_a)
        and _non_empty_str(reviewer_b)
        and reviewer_a.strip() != reviewer_b.strip(),
        "Two distinct reviewers are required.",
    )

    captures_list = manifest.get("captures")
    _require(isinstance(captures_list, list) and len(captures_list) > 0, "Manifest must record at least one capture.")

    captures: set[str] = set()
    sources: dict[str, str] = {}
    hashes: set[str] = set()
    for record in captures_list:
        _require(isinstance(record, dict), "Each capture entry must be a JSON object.")
        capture, source, split = (record[name] for name in ("capture_id", "source_id", "split"))
        _require(
            _non_empty_str(capture)
            and _non_empty_str(source)
            and capture not in captures
            and split in {"development", "holdout"},
            "Duplicate ID or invalid split.",
        )
        _require(sources.setdefault(source, split) == split, "One source crosses dataset splits.")
        _require(
            all(_non_empty_str(record.get(name)) for name in ("vendor", "model", "layout", "condition")),
            "Missing capture metadata.",
        )
        image = (folder / record["file"]).resolve()
        _require(image.is_relative_to(folder), "Capture must be stored in the dataset folder.")
        with image.open("rb") as handle:
            image_hash = hashlib.file_digest(handle, "sha256").hexdigest()
        _require(image_hash == record["sha256"] and image_hash not in hashes, "Capture digest mismatch or duplicate.")
        captures.add(capture)
        hashes.add(image_hash)

    holdout_sources = sum(split == "holdout" for split in sources.values())
    _require(holdout_sources > 0, "No holdout sources recorded.")
    labels_a = review_a.get("labels")
    labels_b = review_b.get("labels")
    _require(isinstance(labels_a, dict) and isinstance(labels_b, dict), "Review files must contain a labels object.")
    _require(set(labels_a) == captures == set(labels_b), "A review is missing captures.")
    _require(labels_a == labels_b, "Labels disagree and need reconciliation.")
    for capture_id in sorted(captures):
        _validate_capture_labels(capture_id, labels_a[capture_id])

    return {
        "captures": len(captures),
        "sources": len(sources),
        "holdout_sources": holdout_sources,
        "manifest_sha256": hashlib.sha256((folder / "manifest.json").read_bytes()).hexdigest(),
    }


if __name__ == "__main__":
    print(json.dumps(verify(Path(sys.argv[1]).resolve()), indent=2))
