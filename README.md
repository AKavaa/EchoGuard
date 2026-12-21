# EchoGuard

EchoGuard is a research project exploring how artificial intelligence and machine learning can analyse audio from videos. It focuses on identifying gunfire-like sounds and examining whether they resemble game audio or controlled firearm recordings. The intended prototype will show detected audio events, timestamps, and model estimates to support human review.

## Setup

Use Python 3.11–3.13. From the project folder, create and activate a virtual environment, then install the project and development tools:

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install -e '.[dev]'
pre-commit install
```

## Quality checks

Run the configured checks before pushing changes:

```bash
pre-commit run --all-files
```

## Local web MVP

The React and shadcn/ui frontend talks to the FastAPI backend. The backend fits
the current cascade once at startup using the existing training manifests. It
runs the same prediction logic as `experiments/demo_cascade.py`, with three-second
windows. FFmpeg and the local training data must be available.

From the repository root, install the web dependencies and start the API:

```bash
.venv/bin/python -m pip install -e '.[web]'
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, start the frontend:

```bash
cd frontend
npm ci
npm run dev
```

Open http://127.0.0.1:5173, drop a video into the upload area (up to 100 MB)
and choose **Analyse video**. Click a time range in the results to seek
the local video. The API returns window-level predictions and model scores.
The React frontend proxies API requests to the local backend during development.
