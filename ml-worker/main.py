from fastapi import FastAPI

# @epshiv, 15/07/26, Phase 0 scaffold: health check only.
# NDVI/audio/vision workers land in Phase 2-4 per docs/07-ROADMAP.md.
app = FastAPI(title="ForestGuard ML Worker")


@app.get("/health")
def health():
    return {"status": "success", "http_code": 200, "message": "OK", "data": {"service": "ml-worker"}}
