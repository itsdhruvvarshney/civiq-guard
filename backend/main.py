import json
import logging
import time

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from . import auth, corridor, ingestion, operations, processing, serial_bridge
from .dashboard import Snapshot, snapshot
from .database import ROOT, get_db
from .diagnostics import health
from .simulation import initialise

log = logging.getLogger("uvicorn.error")
initialise()
app = FastAPI(title="CIVIQ GUARD", version="1.0", docs_url=None, redoc_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])


@app.middleware("http")
async def requests(request: Request, call_next):
    start = time.monotonic()
    origin = request.headers.get("origin")
    if (
        request.method not in ("GET", "HEAD")
        and origin
        and origin != f"{request.url.scheme}://{request.headers.get('host')}"
    ):
        return JSONResponse({"detail": "Use the local application origin."}, status_code=403)
    try:
        response = await call_next(request)
    except Exception:
        log.exception(json.dumps({"event": "request_failure", "path": request.url.path}))
        return JSONResponse({"detail": "Local operation failed. Check backend logs."}, status_code=500)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
        "connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    )
    if request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
        log.info(
            json.dumps(
                {
                    "method": request.method,
                    "route": request.url.path,
                    "status": response.status_code,
                    "elapsed_ms": round((time.monotonic() - start) * 1000),
                }
            )
        )
    return response


@app.exception_handler(RequestValidationError)
async def invalid_payload(request, error):
    # Exclude submitted values, including credentials and large geometry payloads.
    problems = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in error.errors()]
    return JSONResponse({"detail": problems}, status_code=422)


@app.exception_handler(OperationalError)
@app.exception_handler(IntegrityError)
def database_error(request, error):
    log.error(json.dumps({"event": "database_error", "type": type(error).__name__}))
    return JSONResponse({"detail": "Storage conflict. Reload and retry."}, status_code=409)


app.include_router(auth.router)
app.get("/api/health")(health)
secured = [Depends(auth.workspace)]
app.include_router(corridor.router, dependencies=secured)
app.include_router(ingestion.router, dependencies=secured)
app.include_router(processing.router, dependencies=secured)
app.include_router(serial_bridge.router, prefix="/api", dependencies=secured)
app.include_router(operations.router, prefix="/api", dependencies=secured)


@app.get("/api/dashboard", dependencies=secured)
def dashboard(db: Session = Depends(get_db)) -> Snapshot:
    return snapshot(db, health())


dist = ROOT / "frontend/dist"
if (dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=dist, html=True))
else:

    @app.get("/")
    def root():
        return {"service": app.title, "schema": "/openapi.json", "api": "/api/health"}
