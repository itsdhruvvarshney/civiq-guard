"""Filesystem evidence for local runs and an explicit unavailable hosted policy."""

from fastapi import HTTPException

from .database import DATA_DIR
from .hosting import EVIDENCE_UNAVAILABLE, HOSTED


class EvidenceStorage:
    def __init__(self):
        self.directory = DATA_DIR / "videos"
        self.available = not HOSTED
        if self.available:
            self.directory.mkdir(parents=True, exist_ok=True)

    def require(self):
        if not self.available:
            raise HTTPException(503, EVIDENCE_UNAVAILABLE)


evidence_storage = EvidenceStorage()
