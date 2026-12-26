import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from .database import DEMO, get_db
from .field import EvidenceAsset
from .models import Audit
from .storage import evidence_storage

router = APIRouter()
VIDEO_DIR = evidence_storage.directory
MAX_UPLOAD_BYTES = 250 * 1024 * 1024
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}


def evidence_path(name: str, folder: Path = VIDEO_DIR) -> Path:
    evidence_storage.require()
    if not name or Path(name).name != name:
        raise HTTPException(404, "Evidence unavailable.")
    target = folder / name
    resolved = target.resolve()
    if (
        folder.is_symlink()
        or target.is_symlink()
        or resolved.parent != folder.resolve()
        or not resolved.is_relative_to(VIDEO_DIR.resolve())
    ):
        raise HTTPException(404, "Evidence unavailable.")
    return target


def require_original_access(db):
    if db.info.get("role") == "Viewer":
        raise HTTPException(403, "Original footage requires an authorised operator.")


@router.get("/api/audits")
def get_audits(db: Session = Depends(get_db)):
    rows = db.scalars(select(Audit).order_by(desc(Audit.uploaded_at))).all()
    return {
        "items": [
            {
                "id": a.id,
                "filename": a.original_filename,
                "status": a.status,
                "source": a.source,
                "run_id": a.run_id,
                "uploaded_at": a.uploaded_at,
                "result": json.loads(a.result_json) if a.result_json else None,
            }
            for a in rows
        ]
    }


@router.post("/api/audits/upload")
async def upload_audit_video(
    file: UploadFile = File(...), db: Session = Depends(get_db)
):
    evidence_storage.require()
    if DEMO:
        raise HTTPException(403, "Use the private workspace for original footage.")
    original_name = Path(file.filename or "road-video").name
    suffix = Path(original_name).suffix.lower()
    if suffix not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported video type. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}",
        )
    stored_name = f"{uuid.uuid4().hex}{suffix}"
    target = VIDEO_DIR / stored_name
    written = 0
    try:
        with target.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail="Video exceeds the 250 MB prototype upload limit.",
                    )
                output.write(chunk)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    if written == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    row = Audit(
        original_filename=original_name,
        stored_filename=stored_name,
        status="UPLOADED",
        run_id=db.info["run"],
        source="VIDEO_INFERENCE",
    )
    try:
        db.add(row)
        db.flush()
        db.add(
            EvidenceAsset(
                run_id=row.run_id,
                source=row.source,
                audit_id=row.id,
                kind="Local upload",
                size_bytes=written,
            )
        )
        db.commit()
    except Exception:
        target.unlink(missing_ok=True)
        raise
    db.refresh(row)
    return {
        "id": row.id,
        "filename": row.original_filename,
        "size_bytes": written,
        "source": row.source,
        "run_id": row.run_id,
        "status": row.status,
        "message": "Video stored. Run analysis to calculate actual OpenCV metrics.",
    }


@router.get("/api/uploads/{stored_filename}")
def serve_upload(stored_filename: str, db: Session = Depends(get_db)):
    require_original_access(db)
    safe_name = stored_filename
    path = evidence_path(safe_name)
    if (
        not db.scalar(select(Audit.id).filter_by(stored_filename=safe_name))
        or not path.is_file()
        or path.parent != VIDEO_DIR
    ):
        raise HTTPException(status_code=404, detail="Upload not found")
    return FileResponse(path)
