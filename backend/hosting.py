"""Validated settings for the opt-in hosted workspace."""

import os
from urllib.parse import urlsplit

HOSTED = os.getenv("CIVIQ_HOSTED") == "1" or os.getenv("RENDER") == "true"
FRONTEND_ORIGIN = os.getenv("CIVIQ_FRONTEND_ORIGIN", "")
BACKEND_HOST = os.getenv("RENDER_EXTERNAL_HOSTNAME", "")
PROXY_TOKEN = os.getenv("CIVIQ_PROXY_TOKEN", "")
DATABASE_URL = os.getenv("CIVIQ_DATABASE_URL", "")
EVIDENCE_UNAVAILABLE = "Hosted evidence storage is disabled. Use the local workspace to upload and process footage."

if HOSTED:
    origin = urlsplit(FRONTEND_ORIGIN)
    if (
        origin.scheme != "https"
        or not origin.hostname
        or not origin.hostname.endswith(".vercel.app")
        or FRONTEND_ORIGIN != f"https://{origin.hostname}"
    ):
        raise RuntimeError(
            "Set CIVIQ_FRONTEND_ORIGIN to the exact HTTPS Vercel production origin."
        )
    if (
        not BACKEND_HOST.endswith(".onrender.com")
        or not BACKEND_HOST.replace(".", "").replace("-", "").isalnum()
    ):
        raise RuntimeError("A valid Render service hostname is required.")
    if not PROXY_TOKEN.isascii() or len(PROXY_TOKEN) < 32:
        raise RuntimeError(
            "Configure CIVIQ_PROXY_TOKEN with a random secret of at least 32 characters."
        )
    if not DATABASE_URL:
        raise RuntimeError(
            "Hosted mode requires CIVIQ_DATABASE_URL. SQLite is available in the local workspace."
        )
    if os.getenv("CIVIQ_JURY_DEMO") == "1":
        raise RuntimeError("Automatic scenario access is disabled in hosted mode.")
