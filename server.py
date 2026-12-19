"""Angle Studio 本地服务：托管前端页面并提供出图 API（推理交给本机 ComfyUI）。

启动：.venv\\Scripts\\python.exe server.py    （默认 http://127.0.0.1:7860，可用环境变量 PORT 覆盖）
"""
import json
import os
import threading
import time
import uuid
from pathlib import Path

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import core

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
# 页面里保存的后端设置 / API Key 只存在本机用户目录，不进仓库
CONFIG_PATH = Path(os.environ.get("ANGLE_STUDIO_CONFIG", Path.home() / ".angle-studio" / "config.json"))

app = FastAPI(title="Angle Studio", openapi_url="/openapi.json", docs_url=None, redoc_url=None)


def _load_saved_settings():
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    if data.get("backend") in ("local", "fal"):
        core.IMAGE_BACKEND = data["backend"]
    if isinstance(data.get("fal_key"), str):
        core.FAL_KEY = data["fal_key"].strip()


def _save_settings():
    try:
        CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
        CONFIG_PATH.write_text(
            json.dumps({"backend": core.IMAGE_BACKEND, "fal_key": core.FAL_KEY}, ensure_ascii=False),
            encoding="utf-8",
        )
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"无法保存设置：{exc}") from exc


_load_saved_settings()


def _settings_dict():
    return {
        "backend": core.IMAGE_BACKEND,
        "has_fal_key": bool(core.FAL_KEY),
        "fal_endpoint": core.FAL_ENDPOINT,
        "comfyui_url": core.COMFYUI_URL,
    }


class SettingsPayload(BaseModel):
    backend: str | None = None
    fal_key: str | None = None
    clear_fal_key: bool = False

_tasks: dict = {}
_lock = threading.Lock()
_MAX_TASKS = 30


def _update(task_id, **fields):
    with _lock:
        if task_id in _tasks:
            _tasks[task_id].update(fields)


def _run_task(task_id, image_bytes, azimuth, elevation, distance, steps, cfg, seed):
    _update(task_id, status="running", started=time.time())
    try:
        result = core.generate_view(
            image_bytes,
            azimuth=azimuth,
            elevation=elevation,
            distance=distance,
            steps=steps,
            cfg=cfg,
            seed=seed,
            on_progress=lambda p: _update(task_id, progress=round(p * 100)),
        )
        _update(task_id, status="done", progress=100, finished=time.time(), result=result)
    except Exception as exc:  # 错误信息直接回传给前端展示
        _update(task_id, status="error", error=str(exc), finished=time.time())


@app.get("/api/health")
def health():
    return {"ok": True, **core.backend_status(), "has_fal_key": bool(core.FAL_KEY), "fal_endpoint": core.FAL_ENDPOINT}


@app.get("/api/settings")
def get_settings():
    return _settings_dict()


@app.post("/api/settings")
def update_settings(payload: SettingsPayload):
    backend = (payload.backend or core.IMAGE_BACKEND).strip().lower()
    if backend not in ("local", "fal"):
        raise HTTPException(status_code=400, detail="backend must be 'local' or 'fal'")
    core.IMAGE_BACKEND = backend
    if payload.clear_fal_key:
        core.FAL_KEY = ""
    elif payload.fal_key is not None and payload.fal_key.strip():
        core.FAL_KEY = payload.fal_key.strip()
    _save_settings()
    return _settings_dict()


@app.post("/api/generate")
async def generate(
    image: UploadFile = File(...),
    azimuth: float = Form(0.0),
    elevation: float = Form(0.0),
    distance: float = Form(1.0),
    steps: int = Form(4),
    cfg: float = Form(1.0),
    seed: int | None = Form(None),
):
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty image file")
    if not core.backend_status()["ready"]:
        raise HTTPException(status_code=503, detail="backend not ready")

    task_id = uuid.uuid4().hex[:12]
    with _lock:
        _tasks[task_id] = {"id": task_id, "status": "queued", "progress": 0, "created": time.time(), "result": None, "error": None}
        for old in sorted(_tasks, key=lambda k: _tasks[k]["created"])[:-_MAX_TASKS]:
            _tasks.pop(old, None)

    threading.Thread(
        target=_run_task,
        args=(task_id, data, azimuth, elevation, distance, steps, cfg, seed),
        daemon=True,
    ).start()
    return {"task_id": task_id}


@app.get("/api/tasks/{task_id}")
def task_status(task_id: str):
    with _lock:
        task = _tasks.get(task_id)
        if task is None:
            raise HTTPException(status_code=404, detail="task not found")
        result = task.get("result")
        return {
            "id": task_id,
            "status": task["status"],
            "progress": task["progress"],
            "elapsed": round((task.get("finished") or time.time()) - task["created"], 1),
            "error": task.get("error"),
            "prompt": result["prompt"] if result else None,
            "seed": result["seed"] if result else None,
            "pose": result["pose"] if result else None,
        }


@app.get("/api/tasks/{task_id}/image")
def task_image(task_id: str):
    with _lock:
        task = _tasks.get(task_id)
        result = task.get("result") if task else None
    if not result:
        raise HTTPException(status_code=404, detail="result not ready")
    return Response(content=result["image"], media_type="image/png", headers={"Cache-Control": "no-store"})


app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


if __name__ == "__main__":
    uvicorn.run(
        app,
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "7860")),
        log_level="warning",
    )
