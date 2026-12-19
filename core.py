"""Angle Studio 核心模块：相机机位映射、LoRA 提示词构建与本地 ComfyUI 推理客户端。

提示词词表（front view / low-angle shot 等）来自 fal 的 Multiple-Angles LoRA 模型卡，
是 LoRA 训练时约定的触发格式；其余逻辑为本项目实现。
"""
import os
import random
import time
import uuid

import requests

COMFYUI_URL = os.environ.get("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")

# 本地 ComfyUI 模型目录（E:\ComfyUI\ComfyUI\ComfyUI\models）中的文件名
MODEL_UNET = os.environ.get(
    "ANGLE_UNET", "qwen_image_edit_2511_fp8_e4m3fn_scaled_lightning_comfyui_4steps_v1.0.safetensors"
)
MODEL_CLIP = "qwen_2.5_vl_7b_fp8_scaled.safetensors"
MODEL_VAE = "qwen_image_vae.safetensors"
LORA_ANGLES = "qwen-image-edit-2511-multiple-angles-lora.safetensors"

TRIGGER = "<sks>"

# 8 个水平机位（0° 为正前方，顺时针）
HORIZONTAL_VIEWS = {
    0: "front view",
    45: "front-right quarter view",
    90: "right side view",
    135: "back-right quarter view",
    180: "back view",
    225: "back-left quarter view",
    270: "left side view",
    315: "front-left quarter view",
}

# 4 个俯仰机位
VERTICAL_VIEWS = {
    -30: "low-angle shot",
    0: "eye-level shot",
    30: "elevated shot",
    60: "high-angle shot",
}

# 3 个景别（距离系数）
RANGE_VIEWS = {
    0.6: "close-up",
    1.0: "medium shot",
    1.4: "wide shot",
}


class ComfyUIError(RuntimeError):
    """ComfyUI 不可用或执行失败。"""


def _nearest(value, options):
    return min(options, key=lambda opt: abs(opt - value))


def normalize_pose(azimuth=0.0, elevation=0.0, distance=1.0):
    """把任意输入吸附到 LoRA 支持的 8×4×3 档位，返回 (方位角, 仰角, 距离)。"""
    return (
        _nearest(float(azimuth) % 360.0, HORIZONTAL_VIEWS),
        _nearest(float(elevation), VERTICAL_VIEWS),
        _nearest(float(distance), RANGE_VIEWS),
    )


def build_prompt(azimuth=0.0, elevation=0.0, distance=1.0):
    """根据机位生成 LoRA 提示词，例如 '<sks> right side view elevated shot wide shot'。"""
    az, el, dist = normalize_pose(azimuth, elevation, distance)
    return f"{TRIGGER} {HORIZONTAL_VIEWS[az]} {VERTICAL_VIEWS[el]} {RANGE_VIEWS[dist]}"


def build_workflow(image_name, prompt, seed, steps=4, cfg=1.0):
    """构建 ComfyUI API 工作流。

    节点关系按 fal 官方多角度工作流搭建；主模型使用已融合 Lightning 4 步的 fp8 版本，
    因此不需要单独挂 Lightning LoRA，只叠加 multiple-angles LoRA。
    """
    return {
        "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": MODEL_CLIP, "type": "qwen_image", "device": "default"}},
        "vae": {"class_type": "VAELoader", "inputs": {"vae_name": MODEL_VAE}},
        "unet": {"class_type": "UNETLoader", "inputs": {"unet_name": MODEL_UNET, "weight_dtype": "default"}},
        "angles_lora": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["unet", 0], "lora_name": LORA_ANGLES, "strength_model": 1.0}},
        "sampling": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["angles_lora", 0], "shift": 3.1}},
        "cfg_norm": {"class_type": "CFGNorm", "inputs": {"model": ["sampling", 0], "strength": 1.0}},
        "load_image": {"class_type": "LoadImage", "inputs": {"image": image_name}},
        "image_scale": {"class_type": "FluxKontextImageScale", "inputs": {"image": ["load_image", 0]}},
        "encode_image": {"class_type": "VAEEncode", "inputs": {"pixels": ["image_scale", 0], "vae": ["vae", 0]}},
        "encode_pos": {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {"clip": ["clip", 0], "vae": ["vae", 0], "image1": ["image_scale", 0], "prompt": prompt}},
        "encode_neg": {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {"clip": ["clip", 0], "vae": ["vae", 0], "image1": ["image_scale", 0], "prompt": ""}},
        "ref_pos": {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": ["encode_pos", 0], "reference_latents_method": "index_timestep_zero"}},
        "ref_neg": {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": ["encode_neg", 0], "reference_latents_method": "index_timestep_zero"}},
        "sample": {"class_type": "KSampler", "inputs": {
            "model": ["cfg_norm", 0], "positive": ["ref_pos", 0], "negative": ["ref_neg", 0], "latent_image": ["encode_image", 0],
            "seed": int(seed), "steps": int(steps), "cfg": float(cfg), "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0,
        }},
        "decode": {"class_type": "VAEDecode", "inputs": {"samples": ["sample", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["decode", 0], "filename_prefix": "AngleStudio"}},
    }


def comfyui_online(timeout=2.0):
    try:
        requests.get(f"{COMFYUI_URL}/system_stats", timeout=timeout).raise_for_status()
        return True
    except requests.RequestException:
        return False


def generate_view(image_bytes, azimuth=0.0, elevation=0.0, distance=1.0, steps=4, cfg=1.0, seed=None, on_progress=None, timeout=1800):
    """上传原图到 ComfyUI 并生成指定机位的新视角图。

    返回 dict: image(bytes) / prompt / seed / pose{azimuth, elevation, distance}
    """
    az, el, dist = normalize_pose(azimuth, elevation, distance)
    prompt = build_prompt(az, el, dist)
    seed = random.randint(0, 2**31 - 1) if seed is None else int(seed)

    def report(value):
        if on_progress:
            on_progress(value)

    try:
        upload = requests.post(
            f"{COMFYUI_URL}/upload/image",
            files={"image": (f"angle_{uuid.uuid4().hex[:10]}.png", image_bytes, "image/png")},
            data={"overwrite": "true"},
            timeout=60,
        )
        upload.raise_for_status()
        image_name = upload.json()["name"]

        queued = requests.post(
            f"{COMFYUI_URL}/prompt",
            json={"prompt": build_workflow(image_name, prompt, seed, steps, cfg)},
            timeout=60,
        )
        if queued.status_code != 200:
            raise ComfyUIError(f"ComfyUI 拒绝了工作流：{queued.text[:300]}")
        prompt_id = queued.json()["prompt_id"]
    except requests.RequestException as exc:
        raise ComfyUIError(f"无法连接 ComfyUI（{COMFYUI_URL}）：{exc}") from exc

    started = time.time()
    report(0.06)
    while time.time() - started < timeout:
        try:
            history = requests.get(f"{COMFYUI_URL}/history/{prompt_id}", timeout=15).json()
        except requests.RequestException as exc:
            raise ComfyUIError(f"读取 ComfyUI 任务状态失败：{exc}") from exc

        if prompt_id in history:
            entry = history[prompt_id]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise ComfyUIError(f"ComfyUI 执行出错：{str(status.get('messages'))[:300]}")
            for output in entry.get("outputs", {}).values():
                for item in output.get("images", []):
                    view = requests.get(
                        f"{COMFYUI_URL}/view",
                        params={"filename": item["filename"], "subfolder": item.get("subfolder", ""), "type": item.get("type", "output")},
                        timeout=60,
                    )
                    view.raise_for_status()
                    report(1.0)
                    return {
                        "image": view.content,
                        "prompt": prompt,
                        "seed": seed,
                        "pose": {"azimuth": az, "elevation": el, "distance": dist},
                    }
            raise ComfyUIError("ComfyUI 任务完成但没有返回图片")

        elapsed = time.time() - started
        report(min(0.9, 0.06 + elapsed / 55.0 * 0.84))
        time.sleep(0.8)
    raise ComfyUIError("等待 ComfyUI 出图超时")
