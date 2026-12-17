# CyberShield-v0.1 inference

This private FastAPI service runs the owner's supplied MuRIL checkpoint. It loads local safetensors and tokenizer files only (`local_files_only=True`, `trust_remote_code=False`), uses CPU evaluation/inference mode, and never trains or downloads another model.

## Local setup

Python 3.11–3.14 is suitable with PyTorch 2.10.0 CPU. From the repository root:

```sh
python3 -m venv inference-service/.venv
inference-service/.venv/bin/python -m pip install torch==2.10.0 --index-url https://download.pytorch.org/whl/cpu
inference-service/.venv/bin/python -m pip install -r inference-service/requirements.txt
python3 scripts/extract-model.py CyberShield-v0.1.zip
```

The extractor writes inference artifacts to `.local/models/cybershield-model` and excludes the training split manifest. An existing installation is preserved; choose a fresh `--output` directory to install another version. Archives, weights, virtual environments and local data are ignored by Git.

Add to the existing root `.env` (preserve participant/admin configuration):

```dotenv
AI_API_URL=http://127.0.0.1:8004
AI_API_KEY=replace-with-a-separate-random-secret-of-at-least-32-characters
# Optional override; default is the extracted path above.
# MODEL_PATH=/absolute/path/to/cybershield-model
MODEL_THREADS=2
```

Generate the key using `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it server-side. Start these in separate terminals:

```sh
npm run dev:ai
npm run dev
```

Restart the web server after changing `.env`. The Python service binds to loopback port 8004; the browser talks only to the web API. `GET /health` and `POST /predict` both require `Authorization: Bearer <AI_API_KEY>`. Interactive docs and OpenAPI exposure are disabled.

## Prediction contract

POST `/predict` with `{ "message_id": "m-1", "text": "a fictional example" }` returns:

```json
{
  "message_id": "m-1",
  "predicted_label": "Offensive",
  "confidence": 0.08,
  "model_version": "CyberShield-v0.1"
}
```

The response above is an illustrative contract, not a claimed prediction. The actual model produces its own score. The service reads `threshold=0.06`, `max_length=128` and the positive class ID from `cybershield_metadata.json`. It flags when the offensive-class softmax score is **at least 0.06**, rather than using argmax or an invented 0.5 threshold. `confidence` is the softmax score for the returned class; it is **uncalibrated** and is not an empirical correctness probability.

This checkpoint is binary: `Not_offensive` / `Offensive`. It cannot distinguish individual/group/untargeted insults or unsupported languages. The five dataset labels remain human decisions. The supplied metadata reports offensive precision ≈0.459, recall ≈0.395 and F1=0.425 on its held-out test split; use human review for research decisions. These figures are from the supplied artifact, not a new evaluation.

The web API validates returned message IDs, binary labels, score ranges and model versions before saving predictions independently of human classifications. It saves messages first, bounds inference requests to four seconds and retains manual moderation if inference is unavailable, overloaded or malformed. New messages are analysed; older messages keep their existing AI fields. Model predictions never approve dataset rows or award XP.

## Tests and hosting

```sh
npm run test:ai
npm test
```

Service tests inject a test classifier, so they run without loading the large checkpoint. A real-weight smoke test must also be run after installation. There is one inference slot per process; concurrent overload returns 503 promptly. Torch threads are bounded; tune `MODEL_THREADS` for your host.

Deploy this service separately on a host with persistent model storage and enough RAM for the approximately 950 MB FP32 weights plus runtime overhead (at least 4 GB RAM is a reasonable starting allocation; benchmark your workload). Mount the artifact directory and set `MODEL_PATH` and `AI_API_KEY`. Use TLS and restrict ingress to your server deployment as appropriate. Expose the ASGI app using an explicit host/port command for that platform; the local npm command intentionally binds to loopback.

Set the deployed HTTPS base URL as Vercel's `AI_API_URL` and the same private key as `AI_API_KEY`. Do not put weights into Vercel functions, the frontend bundle or ordinary Git commits. Redeploy the updated Apps Script `Engine.gs` so production storage understands binary AI predictions. No Sheets column migration is needed. Keep keys separate across environments and rotate them together on the service and web server.

References: [PyTorch CPU installation](https://pytorch.org/get-started/locally/), [Transformers local model loading](https://huggingface.co/docs/transformers/en/model_doc/auto).
