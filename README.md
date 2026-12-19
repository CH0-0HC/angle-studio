# Angle Studio · 3D 相机视角工作台

上传一张图片，在 3D 机位台上转动相机、点一下生成，就能得到同一主体的新视角图。全部在本机运行：**Qwen-Image-Edit-2511 + fal Multiple-Angles LoRA**，推理交给本地 ComfyUI。

![深色主题](docs/screenshots/dark.png)

| 浅色主题 |
| --- |
| ![浅色主题](docs/screenshots/light.png) |

## 功能特性

- **原创 3D 机位台**：Three.js 自建场景（极坐标地台、照片卡、相机模型、方位环、俯仰弧、距离线）
  - 按住舞台拖动：左右 = 方位角、上下 = 仰角；滚轮 = 距离；双击 = 重置；支持触屏拖动
- **连续无极调节，生成时吸附**：滑块范围 方位 −180°~+180°、仰角 −30°~+60°、距离 0.6–1.4 连续可调；提示词框下方实时显示「实际生效档位」，生成时自动吸附到 LoRA 的最近档位（方位 45° / 仰角 30° / 距离 0.4 档）
- **快捷机位**：正面 / 右侧 / 背面 / 左侧 / 高位俯拍 / 低机位 / 特写 / 远景
- **输出体验**：骨架加载 + 进度条 + 计时、点击输出图全屏预览（再点图片切换 1:1 原尺寸，Esc / 点空白关闭）、最近生成缩略图（点击回看 / 清空）、下载、一键复制提示词
- **双语 + 双主题**：中文 / EN、深色 / 浅色主题，一键切换并本地记忆
- **响应式布局**：桌面三栏 → 平板两栏 → 手机单栏
- **两种推理后端**：本地 ComfyUI（默认，免费离线）或 fal.ai 云端 API（`IMAGE_BACKEND=fal` + `FAL_KEY`，**无需本地显卡和 30GB 模型**，托管的就是同一个 Multiple-Angles LoRA）
- **简单 HTTP API**：FastAPI 后端解耦，可自行接其他前端或服务

## 工作方式

```
浏览器 web/  ──HTTP──►  server.py (FastAPI :7860)  ──HTTP──►  ComfyUI (:8188)  ──►  Qwen-Image-Edit-2511 + LoRA (本机 GPU)
                        core.py：机位映射 / 提示词 / 工作流 / 推理客户端
```

## 环境要求

- NVIDIA 显卡，**≥ 8GB 显存**（已实测 RTX 4060 Laptop 8GB，单张约 45–60 秒）
- 内存 ≥ 32GB；磁盘空余 ≥ 45GB（模型合计约 30.4GB）
- Python 3.10+；ComfyUI ≥ 0.39（带 `TextEncodeQwenImageEditPlus` 等 Qwen-Image-Edit 节点）
- 4 个模型文件（放在 ComfyUI 的 `models` 目录下）：

| 子目录 | 文件名 | 大小 | 来源（ModelScope） |
| --- | --- | --- | --- |
| `diffusion_models` | `qwen_image_edit_2511_fp8_e4m3fn_scaled_lightning_comfyui_4steps_v1.0.safetensors` | 20.45 GB | `lightx2v/Qwen-Image-Edit-2511-Lightning` |
| `loras` | `qwen-image-edit-2511-multiple-angles-lora.safetensors` | 0.30 GB | `fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA` |
| `text_encoders` | `qwen_2.5_vl_7b_fp8_scaled.safetensors` | 9.38 GB | `Comfy-Org/Qwen-Image_ComfyUI` |
| `vae` | `qwen_image_vae.safetensors` | 0.25 GB | `Comfy-Org/Qwen-Image_ComfyUI` |

> 主模型用的是 lightx2v 提供的「已融合 Lightning 4 步采样、ComfyUI 格式」fp8 版本，所以不需要再单独挂 Lightning LoRA。
> 注意：同仓库里名字带 `scaled` 但不带 `lightning_comfyui` 的旧式逐行量化文件，ComfyUI 0.39 不识别其 `weight_scale`，会出噪声图，请勿使用。

## 快速开始

1. 安装 [ComfyUI](https://github.com/comfyanonymous/ComfyUI)，确认能启动到 `http://127.0.0.1:8188`
2. 下载模型（自动探测 ComfyUI 目录，支持断点续传、已存在自动跳过）：

   ```bash
   python download_models.py
   # 或手动指定 ComfyUI 的 models 目录
   python download_models.py --models-dir D:\ComfyUI\models
   ```

3. 安装依赖：

   ```bash
   python -m venv .venv
   # Windows
   .venv\Scripts\pip install -r requirements.txt
   # Linux / macOS
   .venv/bin/pip install -r requirements.txt
   ```

4. 启动：

   - Windows：双击 `start_local.bat`（如自动找不到 ComfyUI，先执行 `set COMFYUI_DIR=D:\ComfyUI`）
   - Linux / macOS：`./start.sh`（同理可设 `COMFYUI_DIR=/path/to/ComfyUI`）
   - 手动：先启动 ComfyUI，再执行 `python server.py`，浏览器打开 <http://127.0.0.1:7860>

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `7860` | Angle Studio 监听端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `COMFYUI_URL` | `http://127.0.0.1:8188` | ComfyUI 服务地址 |
| `COMFYUI_DIR` | 自动探测 | 启动脚本用来定位 ComfyUI |
| `ANGLE_UNET` | 见 `core.py` | 自定义主模型文件名 |
| `IMAGE_BACKEND` | `local` | 推理后端：`local`（本地 ComfyUI）或 `fal`（fal.ai 云端） |
| `FAL_KEY` | 空 | 云端模式必填：fal.ai API Key |
| `FAL_ENDPOINT` | `fal-ai/qwen-image-edit-2511-multiple-angles` | 云端模型端点 |
| `FAL_API_BASE` | `https://queue.fal.run` | fal 队列 API 地址（走代理/网关时修改） |

### 云端模式（无需本地显卡和模型）

没有 NVIDIA 显卡、不想下载 30GB 模型、或想把项目部署到普通服务器给其他人用时，用 fal.ai 托管的 `fal-ai/qwen-image-edit-2511-multiple-angles` 端点（fal 官方托管的就是这个 Multiple-Angles LoRA）：

1. 在 <https://fal.ai> 注册账号并创建 API Key，模型页：<https://fal.ai/models/fal-ai/qwen-image-edit-2511-multiple-angles>
2. **在页面里填 Key（推荐，不用改环境变量、不用重启）**：启动应用后，点右上角 **⚙ 齿轮** 或直接点状态胶囊，打开「推理设置」→ 后端选「fal.ai 云端」→ 粘贴 API Key → 点「保存」，立即生效。
   - Key 只保存在本机用户目录 `~/.angle-studio/config.json`（可用环境变量 `ANGLE_STUDIO_CONFIG` 改路径），不会写入仓库，页面接口也只会返回“是否已配置”、不会把 Key 回传给浏览器；下次启动自动沿用，优先级高于环境变量。
   - 也可以继续用环境变量方式（适合无界面 / 服务器部署，**不需要安装 ComfyUI，也不需要下载任何模型**）：

     Windows：
     ```bat
     set IMAGE_BACKEND=fal
     set FAL_KEY=你的fal_key
     start_local.bat
     ```
     Linux / macOS：
     ```bash
     IMAGE_BACKEND=fal FAL_KEY=你的fal_key ./start.sh
     ```
     或直接 `IMAGE_BACKEND=fal FAL_KEY=... python server.py` 后打开 <http://127.0.0.1:7860>。
3. 切换成功后页面右上角状态胶囊显示「云端 API 就绪」；高级设置里「推理步数 / 引导系数」会隐藏（云端用 fal 默认参数），角度直接以连续值传给云端（`horizontal_angle` / `vertical_angle` / `zoom`），不再需要吸附到 96 档。
4. 说明：云端模式按 fal 定价计费、图片会上传到 fal 服务器、默认开启 fal 的内容安全审核；介意隐私或想免费离线使用请用本地模式。未配置 Key 时状态会显示「云端 API 未配置」，此时点「生成」会自动弹出设置窗口让你填写。

## 使用说明

1. **上传**：拖入或点击上传图片（JPG / PNG / WebP，≤ 20MB），照片会出现在 3D 机位台中央
2. **选机位**：拖 3D 舞台（左右旋转 / 上下俯仰）、滚轮调距离；或拖连续滑块；或点快捷机位
3. **看生效档位**：提示词框是真正发给 LoRA 的 `<sks> ...` 文本；下方「实际生效档位」显示吸附结果（例如方位拖到 −137° 会吸附到 左侧 −90°）
4. **生成**：点「生成新视角」，约 50 秒出图，可下载，也会进入「最近生成」
5. 右上角可切换 中文 / EN、深色 / 浅色主题

## HTTP API

以下是后端 HTTP 接口（页面本身也通过它们工作，可用脚本直接调用）；机器可读的 OpenAPI 描述在 `/openapi.json`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 服务、当前后端与就绪状态：`{backend, ready, comfyui, comfyui_url}` |
| `POST` | `/api/generate` | multipart：`image`（文件）、`azimuth`、`elevation`、`distance`、`steps`、`cfg`、`seed`（可选）→ `{task_id}` |
| `GET` | `/api/tasks/{id}` | 任务状态：`status`（queued/running/done/error）、`progress`、`elapsed`、`prompt`、`seed`、`pose`、`error` |
| `GET` | `/api/tasks/{id}/image` | 任务结果 PNG |
| `GET` | `/api/settings` | 当前后端与是否已配置 Key（不返回 Key 本身） |
| `POST` | `/api/settings` | JSON：`backend`（`local`/`fal`）、`fal_key`（可选，留空保持不变）、`clear_fal_key`（可选）→ 保存并立即生效 |
| `GET` | `/openapi.json` | OpenAPI 3.1 接口描述 |

```bash
curl -F "image=@demo.png" -F "azimuth=-90" -F "elevation=30" -F "distance=1.4" http://127.0.0.1:7860/api/generate
```

## 项目结构

```
core.py              机位映射 / 提示词 / ComfyUI 工作流 / 推理客户端
server.py            FastAPI 服务（静态页面 + /api/*）
web/                 前端：index.html / styles.css / app.js / three.min.js
download_models.py   模型下载脚本（ModelScope，断点续传）
start_local.bat      Windows 一键启动
start.sh             Linux / macOS 启动
docs/screenshots/    README 截图
```

## 说明与 FAQ

- **为什么角度要吸附？** fal 的 Multiple-Angles LoRA 按 96 个离散机位训练（8 方位 × 4 仰角 × 3 景别），提示词只有离散 token（`front view` / `low-angle shot` / `close-up` 等）。界面可以连续无极，但真正出图只能落在最近的 96 档之一。
- **仰角为什么不能到 ±180°？** 仰角的物理范围是 −90°（正下方仰拍）~ +90°（正上方俯拍），不存在 −180°；而且该 LoRA 只训练了 −30° / 0° / 30° / 60° 四档，超出部分没有对应 token，会被吸附到两端档位。
- **显存不够 / 想让别人直接用？** 用云端模式即可：`IMAGE_BACKEND=fal` + `FAL_KEY`（见上文「云端模式」），不需要显卡和本地模型，前端完全一样；也可以自己租云端 GPU 跑 ComfyUI，把 `COMFYUI_URL` 指过去。本地想省显存可用 GGUF 量化（如 Q4 约 12GB，需 ComfyUI-GGUF 插件，更慢且细节略降）。
- **为什么需要 ComfyUI？** 8GB 显存能跑 20B fp8 模型靠的是 ComfyUI 的动态显存换页；本项目负责机位台、提示词与任务调度。
- 生成内容的使用责任由使用者承担，请勿用于侵权、滥用真人肖像或违法用途。

## 许可与致谢

- 本项目新写的代码（`core.py`、`server.py`、`web/`、脚本）以 **MIT** 许可发布，见 [LICENSE](LICENSE)。
- 灵感与交互概念来自 [multimodalart / Qwen Image Multiple Angles 3D Camera](https://huggingface.co/spaces/multimodalart/Qwen-Image-Multiple-Angles-3D-Camera)（Hugging Face Space）；本项目重写了界面、3D 控件、提示词映射与后端实现，未使用其代码。
- 模型与依赖：
  - [Qwen-Image-Edit-2511](https://huggingface.co/Qwen/Qwen-Image-Edit-2511)（Apache-2.0）
  - [fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA](https://huggingface.co/fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA)（Apache-2.0）
  - [lightx2v/Qwen-Image-Edit-2511-Lightning](https://huggingface.co/lightx2v/Qwen-Image-Edit-2511-Lightning)（Apache-2.0）
  - [Three.js r128](https://threejs.org)（MIT，许可头保留在 `web/three.min.js`）
  - [ComfyUI](https://github.com/comfyanonymous/ComfyUI)（GPL-3.0，独立安装的外部程序，未打包进本仓库）

## English Quick Start

- **Requirements**: NVIDIA GPU ≥ 8GB VRAM, ≥ 32GB RAM, ~45GB free disk, Python 3.10+, ComfyUI 0.39+.
- **Models**: `python download_models.py --models-dir <ComfyUI>/models` — downloads 4 files (~30.4GB) from ModelScope, resumable.
- **Deps**: `python -m venv .venv && .venv/Scripts/pip install -r requirements.txt` (Windows) or `.venv/bin/pip install -r requirements.txt`.
- **Run**: double-click `start_local.bat` (set `COMFYUI_DIR` if ComfyUI is not auto-detected), or `./start.sh` on Linux/macOS, or start ComfyUI then run `python server.py`. Open <http://127.0.0.1:7860>.
- **Controls**: drag the 3D stage (horizontal = azimuth, vertical = elevation, wheel = distance) or use the continuous sliders. The "Effective pose" row shows the nearest LoRA pose (8×4×3 = 96 poses) that will actually be sent on generate.
- **Cloud mode (no GPU / no models)**: set `IMAGE_BACKEND=fal` and `FAL_KEY=<your fal.ai key>`, then run `start_local.bat` / `./start.sh` / `python server.py`. Requests go to fal.ai's hosted `fal-ai/qwen-image-edit-2511-multiple-angles` endpoint; local ComfyUI and model downloads are not needed.
