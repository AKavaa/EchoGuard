from contextlib import asynccontextmanager
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

import soundfile as sf
from fastapi import FastAPI, HTTPException, Request, UploadFile
from pydantic import BaseModel

from experiments.demo_cascade import (
    DETECTION_RATE,
    DETECTION_THRESHOLD,
    WindowPrediction,
    predict_windows,
    read_audio,
    train_models,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
STAGE1_MANIFEST = Path("data/EchoGuard_stage1_video_diversity.json")
WINDOW_SECONDS = 3.0
MAX_UPLOAD_BYTES = 100 * 1024 * 1024


# Defines the JSON response sent back to React.
class AnalysisResponse(BaseModel):
    filename: str
    duration: float
    threshold: float
    window_seconds: float
    windows: list[WindowPrediction]


@asynccontextmanager
async def lifespan(app: FastAPI):
    ffmpeg = which("ffmpeg")
    if ffmpeg is None:
        raise RuntimeError("FFmpeg must be available on PATH")
    app.state.ffmpeg = ffmpeg
    # Fit both models once when the API server starts.
    app.state.detector, app.state.classifier = train_models(REPO_ROOT, STAGE1_MANIFEST)
    yield


app = FastAPI(title="EchoGuard", version="0.1.0", lifespan=lifespan)


# Let the frontend check whether the pipeline is ready.
@app.get("/api/health")
def health():
    return {
        "status": "ready",
        "threshold": DETECTION_THRESHOLD,
        "window_seconds": WINDOW_SECONDS,
        "stage1_manifest": STAGE1_MANIFEST.name,
    }


@app.post("/api/analyze", response_model=AnalysisResponse)
def analyze(file: UploadFile, request: Request):
    if file.size is not None and file.size > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Choose a video smaller than 100 MB.")

    # Store video and extracted audio temporarily, then clean them up.
    with TemporaryDirectory(prefix="echoguard-") as directory:
        path = Path(directory) / "input.media"
        written = 0
        with path.open("wb") as target:
            for chunk in iter(lambda: file.file.read(1024 * 1024), b""):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413, detail="Choose a video smaller than 100 MB."
                    )
                target.write(chunk)

        if written == 0:
            raise HTTPException(status_code=422, detail="The uploaded file is empty.")

        try:
            audio = read_audio(request.app.state.ffmpeg, path, Path(directory) / "audio.wav")
        except (ValueError, sf.LibsndfileError) as error:
            raise HTTPException(
                status_code=422, detail="Could not extract usable audio from this video."
            ) from error

        # Analyse overlapping audio windows with the shared cascade.
        windows = list(
            predict_windows(
                audio, WINDOW_SECONDS, request.app.state.detector, request.app.state.classifier
            )
        )

    return AnalysisResponse(
        filename=Path(file.filename or "video").name,
        duration=len(audio) / DETECTION_RATE,
        threshold=DETECTION_THRESHOLD,
        window_seconds=WINDOW_SECONDS,
        windows=windows,
    )
