from fastapi.testclient import TestClient
import pytest
from app import classify, create_app

KEY = "test-only-inference-key-" * 3
HEADERS = {"Authorization": "Bearer " + KEY}

class FakeClassifier:
    version = "test-version"
    threshold = 0.06
    max_length = 128
    def predict(self, text):
        return {"predicted_label": "Offensive", "confidence": 0.08, "model_version": self.version}


def test_trained_threshold_instead_of_argmax():
    assert classify(0.06, 0.06) == ("Offensive", 0.06)
    assert classify(0.08, 0.06) == ("Offensive", 0.08)
    label, score = classify(0.059, 0.06)
    assert label == "Not_offensive"
    assert score == pytest.approx(0.941)
    for invalid in [float("nan"), -0.1, 1.1]:
        with pytest.raises(ValueError):
            classify(invalid, 0.06)


def test_authenticated_inference_preserves_message_id_and_binary_label():
    with TestClient(create_app(FakeClassifier(), KEY)) as client:
        assert client.get("/health").status_code == 401
        assert client.post("/predict", json={"message_id": "m-1", "text": "മലയാളം"}).status_code == 401
        assert client.get("/health", headers=HEADERS).json()["threshold"] == 0.06
        result = client.post("/predict", headers=HEADERS, json={"message_id": "m-1", "text": "മലയാളം"})
        assert result.json() == {"message_id": "m-1", "predicted_label": "Offensive", "confidence": 0.08, "model_version": "test-version"}
        assert client.post("/predict", headers=HEADERS, json={"message_id": "u-1", "text": "hi"}).status_code == 422
        assert client.post("/predict", headers=HEADERS, json={"message_id": "m-1", "text": "x" * 2001}).status_code == 422
