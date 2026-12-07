"""Small hashing helpers shared by the AI workflows."""

from __future__ import annotations

import hashlib


def sha256_hex(value: str) -> str:
    """Return the hex SHA-256 digest of a string value."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()
