#!/usr/bin/env bash
# Angle Studio launcher for Linux / macOS: starts ComfyUI (if needed) + local web UI.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMFY_URL="${COMFYUI_URL:-http://127.0.0.1:8188}"
APP_URL="http://127.0.0.1:${PORT:-7860}"

PY="$APP_DIR/.venv/bin/python"
[ -x "$PY" ] || PY="$(command -v python3 || command -v python)"

is_up() { curl -sf -o /dev/null --max-time 2 "$1"; }

# --- 1) ComfyUI (skipped in cloud mode: IMAGE_BACKEND=fal) ---
if [ "${IMAGE_BACKEND:-local}" != "fal" ] && ! is_up "$COMFY_URL/system_stats"; then
  COMFY_DIR="${COMFYUI_DIR:-}"
  if [ -z "$COMFY_DIR" ]; then
    for d in "$APP_DIR/../ComfyUI" "$APP_DIR/ComfyUI" "$HOME/ComfyUI" "/opt/ComfyUI"; do
      if [ -f "$d/main.py" ]; then COMFY_DIR="$d"; break; fi
    done
  fi
  if [ -z "$COMFY_DIR" ]; then
    echo "ComfyUI was not found. Install it, then run: COMFYUI_DIR=/path/to/ComfyUI ./start.sh"
    echo "Or use the cloud backend: IMAGE_BACKEND=fal FAL_KEY=your_key ./start.sh"
    exit 1
  fi
  COMFY_PY="$COMFY_DIR/.venv/bin/python"
  [ -x "$COMFY_PY" ] || COMFY_PY="$PY"
  echo "Starting ComfyUI from $COMFY_DIR ..."
  (cd "$COMFY_DIR" && nohup "$COMFY_PY" main.py --listen 127.0.0.1 --port 8188 >/tmp/comfyui.log 2>&1 &)
  for _ in $(seq 1 60); do
    is_up "$COMFY_URL/system_stats" && break
    sleep 2
  done
  is_up "$COMFY_URL/system_stats" || { echo "ComfyUI failed to start, see /tmp/comfyui.log"; exit 1; }
fi

# --- 2) Angle Studio web UI ---
if ! is_up "$APP_URL/"; then
  echo "Starting Angle Studio ..."
  (cd "$APP_DIR" && COMFYUI_URL="$COMFY_URL" PORT="${PORT:-7860}" nohup "$PY" server.py >/tmp/angle-studio.log 2>&1 &)
  for _ in $(seq 1 30); do
    is_up "$APP_URL/" && break
    sleep 1
  done
fi

echo "Angle Studio: $APP_URL"
if command -v open >/dev/null 2>&1; then open "$APP_URL" || true
elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$APP_URL" || true
fi
