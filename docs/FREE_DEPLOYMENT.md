# Free hosting for CIVIQ GUARD

This configuration is intended for a small, non-commercial deployment on Vercel Hobby, Render Free and Neon Free. The public pages run on Vercel. Browser requests stay on the Vercel origin under `/api`. A Vercel Node function forwards approved requests to FastAPI on Render over HTTPS. Render connects to the Neon PostgreSQL database using TLS with hostname verification.

The browser-facing API base will be `https://<project>.vercel.app/api`. The Render health check is `https://<service>.onrender.com/api/health`. Both names are assigned by the providers. Treat these templates as placeholders until the dashboards show the actual URLs.

## Why PostgreSQL for hosted records

The local workspace uses SQLAlchemy with SQLite at `data/guard_v1.db`, or the equivalent under `CIVIQ_DATA_DIR`. The isolated local scenario workspace has a separate database under `jury/`. Local video and derived evidence live under `videos/`. Render Free storage is ephemeral and persistent disks require paid compute. Render Free PostgreSQL expires after 30 days. Neon Free supplies an external PostgreSQL database that can survive Render restarts, subject to Neon Free quotas and policies. [Render Free](https://render.com/docs/free) · [Render disks](https://render.com/docs/disks) · [Neon pricing](https://neon.com/pricing)

Hosted mode explicitly requires PostgreSQL and refuses to fall back to SQLite. It creates the current SQLAlchemy schema in a dedicated empty database. Advisory transaction locks coordinate schema creation and preserve run consistency. The existing SQLite upgrade path stays local. The hosted database gets the same packaged national references and seed scenario. Existing operator accounts, audits, evidence and interventions remain in their source database. Moving existing records is a separate reviewed migration with backups, reconciled row counts and a file-storage decision. Never point this service at a database used by another application.

Hosted evidence storage is disabled. Original uploads, synthetic video processing and physical serial or gateway input use the local workspace. Hosted fleet and audit metadata, simulated telemetry, risk analysis, maps, interventions, verification, local SOS review and reports remain available. The application reports these limitations in the UI. Manage public preview data separately from any sensitive field data. Local SOS records have no dispatch integration.

## Deployment sequence

### 1. Prepare GitHub and credentials

Review the local deployment changes. Publish a commit containing them to the repository and branch you deliberately choose, then connect that branch in both providers. Vercel Hobby supports personal or non-commercial use. A private repository owned by a GitHub organisation needs a supported repository arrangement rather than a paid upgrade for this deployment. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel Git integration](https://vercel.com/docs/git)

Use the server-only values in the ignored `.env.deploy.local` if provided on this machine. On another machine, generate new independent values. Run this PowerShell command in a private terminal and copy each result directly into the appropriate provider dashboard:

~~~powershell
python -c "import secrets; print('CIVIQ_PROXY_TOKEN=' + secrets.token_urlsafe(36)); print('CIVIQ_BOOTSTRAP_PASSWORD=' + secrets.token_urlsafe(36))"
~~~

Set a username such as `platform-admin`. Store the bootstrap password in your password manager. The hosted application uses it only while creating the first administrator in an empty database. Later changes to the bootstrap value do not reset the account password. Account creation after bootstrap is administrator-controlled inside CIVIQ GUARD. The proxy token is separate from the account password and database password.

### 2. Create Neon Free

1. Sign in to Neon and explicitly select **Free**. Create a dedicated PostgreSQL project and database. Choose a region close to your intended Render region.
2. In **Connect**, copy the **direct** connection URL to your password manager. Keep the database role and password server-side on Render.
3. Set the URL query to include `sslmode=verify-full&sslrootcert=system`. Keep `channel_binding=require` if present. The deployed Python driver uses modern libpq and verifies the server's hostname and certificate. [Neon secure connections](https://neon.com/docs/connect/connect-securely)

### 3. Reserve the Vercel production origin

1. Sign in to Vercel, select the **Hobby** workspace and choose **Add New → Project**. Connect GitHub and import CIVIQ GUARD.
2. Set Root Directory to **`frontend`**, Framework Preset to **Vite**, install command to **`npm ci`**, build command to **`npm run build`**, and output directory to **`dist`**. Use Node.js 22.x and keep Fluid Compute enabled so the proxy can wait for a Render cold start.
3. Deploy the static bundle or reserve the project name so you can copy the exact production `https://….vercel.app` origin. API access remains unavailable until the server-side environment values are in place. Leave preview deployments unconfigured for backend access. The static routing and API proxy are defined in `frontend/vercel.json`. [Vercel rewrites](https://vercel.com/docs/routing/rewrites) · [Function duration](https://vercel.com/docs/functions/configuring-functions/duration)

### 4. Create the Render Free Web Service

1. Sign in to Render and connect GitHub. Choose **New → Blueprint** and select the branch containing the root `render.yaml`. Review that the plan shows **Free** and that the Blueprint creates one web service.
2. Alternatively choose **New → Web Service**, select the repository and branch, and leave Root Directory blank so Render uses the repository root. Set Runtime to **Python**, Instance Type to **Free**, and configure the following settings.

| Render setting | Value |
| --- | --- |
| Build command | `pip install -r requirements-render.txt` |
| Start command | `uvicorn backend.main:app --host 0.0.0.0 --port "$PORT" --workers 1` |
| Health check path | `/api/health` |
| `PYTHON_VERSION` | `3.12.10` |
| `CIVIQ_HOSTED` | `1` |
| `CIVIQ_DATABASE_URL` | Neon direct PostgreSQL URL with hostname verification |
| `CIVIQ_FRONTEND_ORIGIN` | Exact Vercel production origin. Omit the trailing slash and any path |
| `CIVIQ_PROXY_TOKEN` | Generated shared proxy token |
| `CIVIQ_BOOTSTRAP_USER` | Chosen initial administrator name |
| `CIVIQ_BOOTSTRAP_PASSWORD` | Generated initial administrator password with at least 20 characters |
| `PORT`, `RENDER_EXTERNAL_HOSTNAME` | Supplied by Render |

3. Deploy, copy the provided `https://….onrender.com` origin and check `/api/health` after startup. Look for `status: ok`, `mode: HOSTED WORKSPACE` and `evidence_uploads: false`. Debug and OpenAPI routes are disabled in this mode. After you verify administrator sign-in, you can remove the two bootstrap variables. Keep the database and proxy variables. [Render Blueprint specification](https://render.com/docs/blueprint-spec) · [Render environment variables](https://render.com/docs/environment-variables) · [Render health checks](https://render.com/docs/health-checks)

### 5. Complete Vercel and redeploy

In **Project → Settings → Environment Variables**, set these variables for **Production** and redeploy. The API proxy reads them on the server. Keep the proxy token out of `VITE_*` variables.

| Vercel environment variable | Value |
| --- | --- |
| `CIVIQ_BACKEND_URL` | Render HTTPS origin. Omit the trailing slash and `/api` |
| `CIVIQ_FRONTEND_ORIGIN` | Exact Vercel production origin used on Render |
| `CIVIQ_PROXY_TOKEN` | Same generated token used on Render |

Production browser calls use same-origin `/api`, including for report downloads. Vite's local `VITE_API_BASE` only controls the loopback development proxy. The Render API allows CORS for the exact production origin. Requests also need the server-side proxy credential, with a public health-check exception. Authentication still requires a CIVIQ GUARD account and existing role checks. Hosted session cookies are Secure, HttpOnly and SameSite=Strict. The browser stores them against the Vercel host, which avoids a third-party cookie requirement.

## Smoke test and redeployment

- Open the production Vercel URL in a clean browser session. Sign in with the bootstrap administrator, reload, and confirm the session persists. Add a reviewer or viewer via Settings if required.
- Check Command Centre, the offline-data map, research references, fleet metadata and risk assessments. Confirm the audit page explains hosted video availability.
- Create a scenario, inject a speed into a simulated device, and check the warning and solar telemetry source. A running hosted device advances while an authenticated workspace is open and pauses background ticks when the workspace is idle.
- Update an intervention and verify its comparison. Create and close a practice SOS. Download a CSV and a PDF through the Vercel origin.
- Redeploy Render using the same Neon connection string. Confirm that accounts, the active run and the practice record remain available. To change the backend hostname or Vercel origin, update the affected dashboard environment variables and redeploy the corresponding service. Rotate the shared token in both dashboards together.
- Test the local repository with `python -m pytest -q`, `ruff check backend tests run.py`, `npm run lint --prefix frontend`, `npm run typecheck --prefix frontend`, `npm run build --prefix frontend` and `node --test tests/proxy.test.mjs`. For the hosted integration harness, install requirements-render.txt and requirements-dev.txt, configure the hosted environment against a **disposable empty TLS PostgreSQL database**, set `CIVIQ_DISPOSABLE_TEST=1` and run `python -m tests.hosted`. The harness creates accounts and scenario data.

## Free-tier operating limits

Render Free can spin down after 15 minutes without traffic. The first request may take about a minute while Render and Neon wake up. Invoke the site normally during use and avoid continuous keep-alive traffic. Avoid oversized report exports on the free proxy. Free accounts have compute, storage, transfer or request limits and may suspend service when exhausted. Monitor each provider dashboard and keep a private backup of hosted records. If a dashboard requires a paid plan or add-on for a capability, leave that capability disabled. [Render Free limits](https://render.com/docs/free) · [Vercel limits](https://vercel.com/docs/limits) · [Neon Free quotas](https://neon.com/pricing)
