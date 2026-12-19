"""从 ModelScope 下载 Angle Studio 需要的 4 个 ComfyUI 模型文件（支持断点续传、已存在自动跳过）。

用法：
    python download_models.py                         # 自动探测 ComfyUI 的 models 目录
    python download_models.py --models-dir D:\\ComfyUI\\models
"""
import argparse
import os
import sys

import requests

MODELS = [
    (
        "diffusion_models",
        "qwen_image_edit_2511_fp8_e4m3fn_scaled_lightning_comfyui_4steps_v1.0.safetensors",
        "https://www.modelscope.cn/models/lightx2v/Qwen-Image-Edit-2511-Lightning/resolve/master/"
        "qwen_image_edit_2511_fp8_e4m3fn_scaled_lightning_comfyui_4steps_v1.0.safetensors",
        20447469486,
    ),
    (
        "loras",
        "qwen-image-edit-2511-multiple-angles-lora.safetensors",
        "https://www.modelscope.cn/models/fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA/resolve/master/"
        "qwen-image-edit-2511-multiple-angles-lora.safetensors",
        295140688,
    ),
    (
        "text_encoders",
        "qwen_2.5_vl_7b_fp8_scaled.safetensors",
        "https://www.modelscope.cn/models/Comfy-Org/Qwen-Image_ComfyUI/resolve/master/"
        "split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors",
        9384670680,
    ),
    (
        "vae",
        "qwen_image_vae.safetensors",
        "https://www.modelscope.cn/models/Comfy-Org/Qwen-Image_ComfyUI/resolve/master/"
        "split_files/vae/qwen_image_vae.safetensors",
        253806246,
    ),
]


def _candidates():
    yield os.environ.get("COMFYUI_MODELS_DIR", "")
    if os.environ.get("COMFYUI_DIR"):
        yield os.path.join(os.environ["COMFYUI_DIR"], "models")
    yield r"E:\ComfyUI\ComfyUI\ComfyUI\models"
    yield r"D:\ComfyUI\models"
    yield r"C:\ComfyUI\models"
    yield os.path.expanduser("~/ComfyUI/models")
    yield "/opt/ComfyUI/models"


def find_models_dir():
    for path in _candidates():
        if path and os.path.isdir(os.path.join(path, "diffusion_models")):
            return path
    return None


def _human(num):
    return f"{num / 1e9:.2f} GB"


def download(url, dest, expected, label):
    if os.path.exists(dest) and (not expected or os.path.getsize(dest) == expected):
        print(f"[skip] {label} 已存在")
        return True

    part = dest + ".part"
    existing = os.path.getsize(part) if os.path.exists(part) else 0
    headers = {"Range": f"bytes={existing}-"} if existing else {}
    try:
        resp = requests.get(url, headers=headers, stream=True, timeout=60)
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"[fail] {label}: {exc}")
        return False

    # 服务器不支持续传时回到从头下载
    if existing and resp.status_code != 206:
        existing = 0
        resp.close()
        try:
            resp = requests.get(url, stream=True, timeout=60)
            resp.raise_for_status()
        except requests.RequestException as exc:
            print(f"[fail] {label}: {exc}")
            return False

    total = expected or (int(resp.headers.get("Content-Length", 0)) + existing)
    done = existing
    last_report = 0
    print(f"[get ] {label}  {_human(done)} / {_human(total)}")
    try:
        with open(part, "ab" if existing else "wb") as f:
            for chunk in resp.iter_content(chunk_size=1024 * 1024):
                if not chunk:
                    continue
                f.write(chunk)
                done += len(chunk)
                if done - last_report >= 512 * 1024 * 1024:
                    last_report = done
                    print(f"       {label}  {done / max(total, 1) * 100:5.1f}%  ({_human(done)})")
    except requests.RequestException as exc:
        print(f"[fail] {label} 中断：{exc}（重新运行可断点续传）")
        return False

    if expected and os.path.getsize(part) != expected:
        print(f"[warn] {label} 大小不匹配：期望 {expected}，实际 {os.path.getsize(part)}，已保留 .part 供续传")
        return False
    os.replace(part, dest)
    print(f"[ok  ] {label}")
    return True


def main():
    parser = argparse.ArgumentParser(description="下载 Angle Studio 所需的 ComfyUI 模型（来源 ModelScope）")
    parser.add_argument("--models-dir", help="ComfyUI 的 models 目录（含 diffusion_models / loras / text_encoders / vae）")
    args = parser.parse_args()

    models_dir = args.models_dir or find_models_dir()
    if not models_dir:
        print("未找到 ComfyUI 的 models 目录，请用 --models-dir 指定，例如：")
        print(r"    python download_models.py --models-dir D:\ComfyUI\models")
        return 1

    print("ComfyUI models 目录:", models_dir)
    failed = 0
    for sub, name, url, size in MODELS:
        folder = os.path.join(models_dir, sub)
        os.makedirs(folder, exist_ok=True)
        if not download(url, os.path.join(folder, name), size, f"{sub}/{name}"):
            failed += 1

    if failed:
        print(f"\n有 {failed} 个文件未完成，请检查网络后重新运行本脚本（支持断点续传）。")
        return 1
    print("\n全部模型就绪。下一步：运行 start_local.bat（Windows）或 ./start.sh（Linux/macOS）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
