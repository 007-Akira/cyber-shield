"""Private CPU inference for the supplied CyberShield model. No model downloads."""
import json
import math
import os
import secrets
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


def classify(offensive_score: float, threshold: float) -> tuple[str, float]:
    if not math.isfinite(offensive_score) or not 0 <= offensive_score <= 1:
        raise ValueError("Invalid model score")
    offensive = offensive_score >= threshold
    return ("Offensive", offensive_score) if offensive else ("Not_offensive", 1 - offensive_score)


class Classifier:
    def __init__(self, directory: Path):
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        self.metadata = json.loads((directory / "cybershield_metadata.json").read_text())
        self.threshold = float(self.metadata["threshold"])
        self.max_length = int(self.metadata["max_length"])
        self.version = str(self.metadata["model_version"])
        if not 0 < self.threshold < 1 or not 1 <= self.max_length <= 512:
            raise ValueError("Invalid model metadata")
        if self.metadata["labels"] != {"0": "Not_offensive", "1": "Offensive"} or self.metadata["positive_label_id"] != 1:
            raise ValueError("Expected the supplied binary label mapping")
        torch.set_num_threads(max(1, min(int(os.environ.get("MODEL_THREADS", "2")), 8)))
        self.tokenizer = AutoTokenizer.from_pretrained(directory, local_files_only=True, trust_remote_code=False)
        self.model = AutoModelForSequenceClassification.from_pretrained(
            directory, local_files_only=True, trust_remote_code=False, use_safetensors=True
        ).to("cpu").eval()
        if self.model.config.id2label != {0: "Not_offensive", 1: "Offensive"}:
            raise ValueError("Model labels do not match metadata")
        self.torch = torch

    def predict(self, text: str):
        encoded = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=self.max_length)
        with self.torch.inference_mode():
            logits = self.model(**encoded).logits
            score = float(self.torch.softmax(logits, dim=-1)[0, 1].item())
        label, confidence = classify(score, self.threshold)
        return {"predicted_label": label, "confidence": confidence, "model_version": self.version}


def create_app(classifier=None, api_key=None):
    gate = threading.BoundedSemaphore(1)

    @asynccontextmanager
    async def lifespan(app):
        app.state.api_key = api_key or os.environ.get("AI_API_KEY", "")
        if len(app.state.api_key) < 32:
            raise RuntimeError("AI_API_KEY must contain at least 32 random characters")
        directory = Path(os.environ.get("MODEL_PATH") or str(ROOT / ".local/models/cybershield-model"))
        app.state.classifier = classifier or Classifier(directory)
        yield

    app = FastAPI(title="CyberShield private inference", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    def authorized(authorization: str = Header(default="")):
        expected = "Bearer " + app.state.api_key
        if not secrets.compare_digest(authorization.encode(), expected.encode()):
            raise HTTPException(status_code=401, detail="Unauthorized")

    @app.get("/health", dependencies=[Depends(authorized)])
    def health():
        c = app.state.classifier
        return {"ready": True, "model_version": c.version, "threshold": c.threshold, "max_length": c.max_length, "labels": ["Not_offensive", "Offensive"]}

    @app.post("/predict", dependencies=[Depends(authorized)])
    def predict(message: InferenceRequest):
        if not gate.acquire(blocking=False):
            raise HTTPException(status_code=503, detail="Inference is busy; manual moderation remains available")
        try:
            result = app.state.classifier.predict(message.text)
            return {"message_id": message.message_id, **result}
        finally:
            gate.release()

    return app


class InferenceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message_id: str = Field(pattern=r"^m-[1-9]\d*$", max_length=32)
    text: str = Field(min_length=1, max_length=2000)


app = create_app()
