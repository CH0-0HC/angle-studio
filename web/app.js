/* ==========================================================================
   Angle Studio 前端逻辑
   - 机位模型：8 方位 × 4 俯仰 × 3 景别
   - 3D 机位台：Three.js 自定义场景 + 舞台拖拽/滚轮交互
   - 与后端 /api/* 通信完成出图，支持中英切换与深浅双主题
   ========================================================================== */
(() => {
  "use strict";

  // ---------------------------------------------------------------------
  // 机位模型与词表（token 为 fal Multiple-Angles LoRA 约定的提示词格式）
  // ---------------------------------------------------------------------
  const TRIGGER = "<sks>";

  const AZIMUTHS = [
    { deg: 0, token: "front view", zh: "正面", en: "Front" },
    { deg: 45, token: "front-right quarter view", zh: "右前", en: "Front-right" },
    { deg: 90, token: "right side view", zh: "右侧", en: "Right" },
    { deg: 135, token: "back-right quarter view", zh: "右后", en: "Back-right" },
    { deg: 180, token: "back view", zh: "背面", en: "Back" },
    { deg: 225, token: "back-left quarter view", zh: "左后", en: "Back-left" },
    { deg: 270, token: "left side view", zh: "左侧", en: "Left" },
    { deg: 315, token: "front-left quarter view", zh: "左前", en: "Front-left" },
  ];

  const ELEVATIONS = [
    { deg: -30, token: "low-angle shot", zh: "低机位仰拍", en: "Low angle" },
    { deg: 0, token: "eye-level shot", zh: "平视", en: "Eye level" },
    { deg: 30, token: "elevated shot", zh: "微俯", en: "Elevated" },
    { deg: 60, token: "high-angle shot", zh: "高位俯拍", en: "High angle" },
  ];

  const DISTANCES = [
    { factor: 0.6, token: "close-up", zh: "特写", en: "Close-up" },
    { factor: 1.0, token: "medium shot", zh: "中景", en: "Medium" },
    { factor: 1.4, token: "wide shot", zh: "远景", en: "Wide" },
  ];

  const PRESETS = [
    { azimuth: 0, elevation: 0, distance: 1.0, zh: "正面", en: "Front" },
    { azimuth: 90, elevation: 0, distance: 1.0, zh: "右侧", en: "Right" },
    { azimuth: 180, elevation: 0, distance: 1.0, zh: "背面", en: "Back" },
    { azimuth: 270, elevation: 0, distance: 1.0, zh: "左侧", en: "Left" },
    { azimuth: 0, elevation: 60, distance: 1.0, zh: "高位俯拍", en: "High angle" },
    { azimuth: 0, elevation: -30, distance: 1.0, zh: "低机位", en: "Low angle" },
    { azimuth: 0, elevation: 0, distance: 0.6, zh: "特写", en: "Close-up" },
    { azimuth: 0, elevation: 0, distance: 1.4, zh: "远景", en: "Wide" },
  ];

  const DEFAULT_POSE = { azimuth: 0, elevation: 0, distance: 1.0 };
  const THEME_KEY = "angle-studio-theme";
  const LANG_KEY = "angle-studio-lang";
  const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

  // ---------------------------------------------------------------------
  // 界面文案
  // ---------------------------------------------------------------------
  const I18N = {
    zh: {
      pageTitle: "Angle Studio · 3D 相机视角工作台",
      brandSub: "Qwen-Image-Edit-2511 · 3D 相机视角工作台",
      statusChecking: "检测 ComfyUI…",
      statusOnline: "ComfyUI 在线",
      statusOffline: "ComfyUI 离线",
      toLight: "切换到浅色主题",
      toDark: "切换到深色主题",
      inputTitle: "输入图片",
      inputTip: "主体清晰、背景简单效果最好",
      dropMain: "拖放图片到此处，或点击上传",
      dropSub: "支持 JPG / PNG / WebP",
      replace: "更换",
      remove: "移除",
      presetTitle: "快捷机位",
      cameraTitle: "相机参数",
      azLabel: "方位角",
      elLabel: "仰角",
      distLabel: "拍摄距离",
      distNear: "特写",
      distMid: "中景",
      distFar: "远景",
      promptTitle: "LoRA 提示词",
      copy: "复制",
      effectiveLabel: "实际生效档位",
      advTitle: "高级设置",
      stepsLabel: "推理步数",
      cfgLabel: "引导系数 CFG",
      seedLabel: "随机种子",
      seedRandom: "每次随机",
      seedPh: "留空随机",
      generate: "生成新视角",
      generating: "生成中…",
      stageTitle: "3D 机位台",
      chipAz: "方位",
      chipEl: "仰角",
      chipDist: "距离",
      stageHint: "按住拖动旋转 · 上下调俯仰 · 滚轮调距离 · 生成时吸附档位",
      reset: "重置视角",
      legendAz: "方位环",
      legendEl: "俯仰弧",
      legendDist: "距离线",
      outputTitle: "输出结果",
      outEmptyTitle: "生成结果会显示在这里",
      outEmptySub: "选好机位后点击「生成新视角」，约 1 分钟出图",
      loadingLabel: "ComfyUI 正在生成…",
      loadingSub: "Lightning 4 步采样，本机约 40–90 秒",
      download: "下载",
      zoomHint: "点击放大",
      lightboxHint: "点击图片切换 1:1 原尺寸 · 点击空白处或按 Esc 关闭",
      closePreview: "关闭预览",
      statusCloudChecking: "检测云端 API…",
      statusCloudReady: "云端 API 就绪",
      statusCloudMissing: "云端 API 未配置",
      loadingLabelCloud: "云端 API 正在生成…",
      loadingSubCloud: "fal.ai 托管推理，通常约 10–30 秒",
      toastNoCloud: "云端 API 未配置：填写下方 fal.ai API Key 后保存即可",
      errCloud: "云端 API 请求被拒绝：请检查 fal API Key 或账户额度",
      settingsTitle: "推理设置",
      settingsSub: "选择本地 ComfyUI 或 fal.ai 云端生成，保存后立即生效",
      settingsBackend: "推理后端",
      settingsFalKey: "fal.ai API Key",
      settingsClose: "关闭设置",
      backendLocalHint: "本地 ComfyUI：免费、离线、图片不出本机；需要本机 ComfyUI 与约 30GB 模型。",
      backendFalHint: "fal.ai 云端：无需本地显卡和模型，按次计费、图片会上传到 fal；请填写下方 API Key。",
      keyPlaceholder: "粘贴 fal.ai API Key",
      keyPlaceholderSet: "已配置，留空保持不变",
      keyConfigured: "当前状态：已配置 Key",
      keyMissing: "当前状态：未配置 Key",
      keyStorageHint: "Key 只保存在本机用户目录（~/.angle-studio/config.json），不会上传或写入仓库",
      show: "显示",
      hide: "隐藏",
      clearKey: "清除",
      saveSettings: "保存",
      saved: "已保存",
      settingsSaveFailed: "保存失败，请重试",
      toastSettingsSaved: "设置已保存",
      keyCleared: "已清除 Key",
      statusClickTip: "点击打开推理设置",
      historyTitle: "最近生成",
      clearHistory: "清空",
      historyEmpty: "还没有记录",
      footNote: "Angle Studio · 全部在本机运行 · Qwen-Image-Edit-2511 + fal Multiple-Angles LoRA",
      toastCopied: "提示词已复制",
      toastNoImage: "请先上传一张图片",
      toastBadFile: "请选择图片文件（JPG / PNG / WebP）",
      toastTooBig: "图片太大（上限 20MB）",
      toastNoComfy: "ComfyUI 未启动，请先启动 ComfyUI",
      errOffline: "ComfyUI 离线：请确认本机 8188 端口的 ComfyUI 已启动",
      errBadResp: "提交失败，请稍后重试",
      errLost: "任务状态丢失，请重试",
      errGeneric: "生成失败",
    },
    en: {
      pageTitle: "Angle Studio · 3D Camera Angle Workbench",
      brandSub: "Qwen-Image-Edit-2511 · 3D Camera Angle Workbench",
      statusChecking: "Checking ComfyUI…",
      statusOnline: "ComfyUI online",
      statusOffline: "ComfyUI offline",
      toLight: "Switch to light theme",
      toDark: "Switch to dark theme",
      inputTitle: "Source image",
      inputTip: "Clear subject, simple background works best",
      dropMain: "Drop an image here, or click to upload",
      dropSub: "JPG / PNG / WebP",
      replace: "Replace",
      remove: "Remove",
      presetTitle: "Quick poses",
      cameraTitle: "Camera",
      azLabel: "Azimuth",
      elLabel: "Elevation",
      distLabel: "Distance",
      distNear: "Close",
      distMid: "Medium",
      distFar: "Wide",
      promptTitle: "LoRA prompt",
      copy: "Copy",
      effectiveLabel: "Effective pose",
      advTitle: "Advanced",
      stepsLabel: "Steps",
      cfgLabel: "CFG scale",
      seedLabel: "Seed",
      seedRandom: "Random each run",
      seedPh: "blank = random",
      generate: "Generate new view",
      generating: "Generating…",
      stageTitle: "3D stage",
      chipAz: "Azimuth",
      chipEl: "Elevation",
      chipDist: "Distance",
      stageHint: "Drag to orbit · drag to tilt · scroll to zoom · snaps on generate",
      reset: "Reset view",
      legendAz: "Azimuth ring",
      legendEl: "Elevation arc",
      legendDist: "Distance",
      outputTitle: "Result",
      outEmptyTitle: "Your result will appear here",
      outEmptySub: "Pick a camera pose and hit Generate — about a minute",
      loadingLabel: "ComfyUI is generating…",
      loadingSub: "4-step Lightning sampling, ~40–90 s on this machine",
      download: "Download",
      zoomHint: "Click to zoom",
      lightboxHint: "Click the image to toggle 1:1 · click outside or press Esc to close",
      closePreview: "Close preview",
      statusCloudChecking: "Checking cloud API…",
      statusCloudReady: "Cloud API ready",
      statusCloudMissing: "Cloud API not configured",
      loadingLabelCloud: "Cloud API is generating…",
      loadingSubCloud: "Hosted on fal.ai — usually 10–30 s",
      toastNoCloud: "Cloud API is not configured — enter your fal.ai API key below and save",
      errCloud: "Cloud API request rejected — check your fal API key or account credits",
      settingsTitle: "Inference settings",
      settingsSub: "Choose local ComfyUI or fal.ai cloud generation — applies as soon as you save",
      settingsBackend: "Backend",
      settingsFalKey: "fal.ai API key",
      settingsClose: "Close settings",
      backendLocalHint: "Local ComfyUI: free, offline, images stay on this machine; requires local ComfyUI + ~30GB models.",
      backendFalHint: "fal.ai cloud: no local GPU or models required, pay per use, images are uploaded to fal; enter your API key below.",
      keyPlaceholder: "Paste your fal.ai API key",
      keyPlaceholderSet: "Configured — leave blank to keep",
      keyConfigured: "Status: key configured",
      keyMissing: "Status: no key yet",
      keyStorageHint: "The key is stored only on this machine (~/.angle-studio/config.json) and is never uploaded or committed",
      show: "Show",
      hide: "Hide",
      clearKey: "Clear",
      saveSettings: "Save",
      saved: "Saved",
      settingsSaveFailed: "Save failed, please retry",
      toastSettingsSaved: "Settings saved",
      keyCleared: "Key cleared",
      statusClickTip: "Click to open inference settings",
      historyTitle: "Recent",
      clearHistory: "Clear",
      historyEmpty: "No results yet",
      footNote: "Angle Studio · 100% local · Qwen-Image-Edit-2511 + fal Multiple-Angles LoRA",
      toastCopied: "Prompt copied",
      toastNoImage: "Upload an image first",
      toastBadFile: "Pick an image file (JPG / PNG / WebP)",
      toastTooBig: "Image is too large (max 20 MB)",
      toastNoComfy: "ComfyUI is not running — start it first",
      errOffline: "ComfyUI is offline — make sure it is running on port 8188",
      errBadResp: "Request failed, please try again",
      errLost: "Task state was lost, please retry",
      errGeneric: "Generation failed",
    },
  };

  // ---------------------------------------------------------------------
  // 工具函数
  // ---------------------------------------------------------------------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function pickNearest(value, items, key) {
    let best = items[0];
    for (const item of items) {
      if (Math.abs(key(item) - value) < Math.abs(key(best) - value)) best = item;
    }
    return best;
  }

  function snapPose(pose) {
    let az = Number(pose.azimuth) || 0;
    az = ((az % 360) + 360) % 360;
    return {
      azimuth: pickNearest(az, AZIMUTHS, (a) => a.deg).deg,
      elevation: pickNearest(Number(pose.elevation) || 0, ELEVATIONS, (e) => e.deg).deg,
      distance: pickNearest(Number(pose.distance) || 1, DISTANCES, (d) => d.factor).factor,
    };
  }

  // 连续机位：内部方位角用 0~360 存储，界面按 -180~+180 显示
  const roundTo = (step, value) => Math.round(value / step) * step;

  function canonicalAzimuth(deg) {
    return (((Number(deg) || 0) % 360) + 360) % 360;
  }

  function signedAzimuth(deg) {
    const c = canonicalAzimuth(deg);
    return c > 180 ? c - 360 : c;
  }

  function clampPose(pose) {
    return {
      azimuth: canonicalAzimuth(pose.azimuth),
      elevation: clamp(Number(pose.elevation) || 0, -30, 60),
      distance: clamp(roundTo(0.05, Number(pose.distance) || 1), 0.6, 1.4),
    };
  }

  function formatDeg(value) {
    const v = Math.round(value);
    if (v === 0) return "0°";
    if (v === 180 || v === -180) return `${v}°`;
    return `${v > 0 ? "+" : ""}${v}°`;
  }

  function promptFor(pose) {
    const p = snapPose(pose);
    const az = AZIMUTHS.find((a) => a.deg === p.azimuth);
    const elv = ELEVATIONS.find((e) => e.deg === p.elevation);
    const dist = DISTANCES.find((d) => d.factor === p.distance);
    return `${TRIGGER} ${az.token} ${elv.token} ${dist.token}`;
  }

  function poseWords(pose, lang) {
    const p = snapPose(pose);
    const az = AZIMUTHS.find((a) => a.deg === p.azimuth);
    const elv = ELEVATIONS.find((e) => e.deg === p.elevation);
    const dist = DISTANCES.find((d) => d.factor === p.distance);
    return { az: az[lang], el: elv[lang], dist: dist[lang] };
  }

  // ---------------------------------------------------------------------
  // 3D 机位台（Three.js 自定义场景与交互）
  // ---------------------------------------------------------------------
  class AngleStage {
    constructor(container, canvas, { onLive, onPose } = {}) {
      this.container = container;
      this.canvas = canvas;
      this.onLive = onLive || (() => {});
      this.onPose = onPose || (() => {});

      this.pose = { ...DEFAULT_POSE };
      this.live = { ...DEFAULT_POSE };
      this.dragging = false;
      this.touched = false;
      this._ptr = null;
      this._lastWheel = 0;

      this._center = new THREE.Vector3(0, 0.95, 0);
      this._azRadius = 2.1;
      this._elRadius = 1.45;
      this._elX = -0.95;
      this._baseDist = 1.35;

      this._initScene();
      this._bindEvents();
      this._applyLive();
      this._frame = this._frame.bind(this);
      requestAnimationFrame(this._frame);
    }

    // ---------- 场景 ----------
    _initScene() {
      const w = this.container.clientWidth || 640;
      const h = this.container.clientHeight || 500;

      this.scene = new THREE.Scene();
      this.view = new THREE.PerspectiveCamera(34, w / h, 0.1, 100);
      this.view.position.set(4.9, 3.15, 5.5);
      this.view.lookAt(0, 0.85, 0);

      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);

      this.scene.add(new THREE.AmbientLight(0xffffff, 0.85));
      const key = new THREE.DirectionalLight(0xffffff, 0.85);
      key.position.set(4, 8, 6);
      this.scene.add(key);

      // 极坐标地台：8 条辐条呼应 8 个方位档
      const floor = new THREE.PolarGridHelper(this._azRadius + 0.45, 8, 3, 96, 0x263349, 0x1a2434);
      floor.material.transparent = true;
      floor.material.opacity = 0.75;
      floor.position.y = 0.001;
      this.scene.add(floor);

      // 中心照片卡：画框 + 照片（使用缩放适配任意宽高比）
      this.card = new THREE.Group();
      this.card.position.copy(this._center);
      this.frameMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: 0x1b2536, side: THREE.DoubleSide })
      );
      this.frameMesh.position.z = -0.015;
      this.photoMat = new THREE.MeshBasicMaterial({ map: this._placeholderTexture(), side: THREE.DoubleSide });
      this.photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.photoMat);
      this.card.add(this.frameMesh, this.photoMesh);
      this.scene.add(this.card);
      this._setCardSize(1.35, 1.35);

      // 方位环
      this.azRing = new THREE.Mesh(
        new THREE.TorusGeometry(this._azRadius, 0.016, 10, 120),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.38 })
      );
      this.azRing.rotation.x = Math.PI / 2;
      this.azRing.position.y = 0.02;
      this.scene.add(this.azRing);

      // 8 个刻度点
      const tickGeo = new THREE.SphereGeometry(0.04, 12, 12);
      const tickMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
      for (const az of AZIMUTHS) {
        const rad = THREE.MathUtils.degToRad(az.deg);
        const tick = new THREE.Mesh(tickGeo, tickMat);
        tick.position.set(this._azRadius * Math.sin(rad), 0.04, this._azRadius * Math.cos(rad));
        this.scene.add(tick);
      }

      // 当前方位指示点
      this.azMarker = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 20, 20),
        new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x2dd4bf, emissiveIntensity: 0.55, roughness: 0.3 })
      );
      this.scene.add(this.azMarker);

      // 俯仰弧
      const elPts = [];
      for (let i = 0; i <= 36; i++) {
        const a = THREE.MathUtils.degToRad(-30 + (90 * i) / 36);
        elPts.push(new THREE.Vector3(this._elX, this._center.y + this._elRadius * Math.sin(a), this._elRadius * Math.cos(a)));
      }
      const elCurve = new THREE.CatmullRomCurve3(elPts);
      this.elArc = new THREE.Mesh(
        new THREE.TubeGeometry(elCurve, 48, 0.013, 8, false),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.42 })
      );
      this.scene.add(this.elArc);

      this.elKnob = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 18, 18),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.45, roughness: 0.3 })
      );
      this.scene.add(this.elKnob);

      // 相机到主体的距离线
      this.distGeo = new THREE.BufferGeometry();
      this.distGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      this.distLine = new THREE.Line(
        this.distGeo,
        new THREE.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.32 })
      );
      this.scene.add(this.distLine);

      // 相机模型：机身 + 取景器 + 镜头 + 镜头环
      this.gizmo = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x93a7c4, metalness: 0.35, roughness: 0.38 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.3, roughness: 0.45 });
      const lensRingMat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x2dd4bf, emissiveIntensity: 0.35, metalness: 0.2, roughness: 0.35 });

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.24), bodyMat);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.1), darkMat);
      top.position.set(0, 0.14, -0.03);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.17, 24), darkMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.016, 8, 24), lensRingMat);
      ring.position.z = 0.285;
      this.gizmo.add(body, top, lens, ring);
      this.scene.add(this.gizmo);
    }

    _placeholderTexture() {
      const c = document.createElement("canvas");
      c.width = c.height = 512;
      const g = c.getContext("2d");

      const grad = g.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, "#182234");
      grad.addColorStop(1, "#0f1624");
      g.fillStyle = grad;
      g.fillRect(0, 0, 512, 512);

      g.strokeStyle = "rgba(148,163,184,0.22)";
      g.lineWidth = 2;
      g.strokeRect(22, 22, 468, 468);

      // 简约山景占位图
      g.strokeStyle = "rgba(148,163,184,0.42)";
      g.fillStyle = "rgba(148,163,184,0.12)";
      g.lineWidth = 10;
      g.lineJoin = "round";
      g.beginPath();
      g.arc(338, 172, 38, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(88, 388);
      g.lineTo(214, 236);
      g.lineTo(300, 330);
      g.lineTo(352, 282);
      g.lineTo(424, 388);
      g.closePath();
      g.fill();
      g.stroke();

      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      return tex;
    }

    _setCardSize(w, h) {
      this.photoMesh.scale.set(w, h, 1);
      this.frameMesh.scale.set(w + 0.16, h + 0.16, 1);
    }

    setImage(url) {
      if (!url) {
        this.photoMat.map = this._placeholderTexture();
        this.photoMat.needsUpdate = true;
        this._setCardSize(1.35, 1.35);
        return;
      }
      const loader = new THREE.TextureLoader();
      loader.load(url, (tex) => {
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        this.photoMat.map = tex;
        this.photoMat.needsUpdate = true;
        const iw = (tex.image && tex.image.width) || 1;
        const ih = (tex.image && tex.image.height) || 1;
        const aspect = iw / ih;
        const max = 1.5;
        if (aspect >= 1) this._setCardSize(max, max / aspect);
        else this._setCardSize(max * aspect, max);
      });
    }

    // ---------- 姿态（连续值，不在这里吸附；吸附只发生在提示词/生成时） ----------
    setPose(pose, { animate = true, silent = false } = {}) {
      const next = clampPose(pose);
      this.pose = next;
      if (!animate) {
        this.live = { ...next };
        this._applyLive();
      }
      if (!silent) this.onPose({ ...next });
    }

    markTouched() {
      if (this.touched) return;
      this.touched = true;
      this.container.classList.add("touched");
    }

    _applyLive() {
      const { azimuth, elevation, distance } = this.live;
      const azRad = THREE.MathUtils.degToRad(azimuth);
      const elRad = THREE.MathUtils.degToRad(elevation);
      const r = this._baseDist * distance;

      const px = r * Math.sin(azRad) * Math.cos(elRad);
      const py = this._center.y + r * Math.sin(elRad);
      const pz = r * Math.cos(azRad) * Math.cos(elRad);

      this.gizmo.position.set(px, py, pz);
      this.gizmo.lookAt(this._center);

      this.azMarker.position.set(this._azRadius * Math.sin(azRad), 0.05, this._azRadius * Math.cos(azRad));
      this.elKnob.position.set(this._elX, this._center.y + this._elRadius * Math.sin(elRad), this._elRadius * Math.cos(elRad));

      const arr = this.distGeo.attributes.position.array;
      arr[0] = px; arr[1] = py; arr[2] = pz;
      arr[3] = this._center.x; arr[4] = this._center.y; arr[5] = this._center.z;
      this.distGeo.attributes.position.needsUpdate = true;
    }

    _frame() {
      requestAnimationFrame(this._frame);
      if (!this.dragging) {
        const k = 0.16;
        let dAz = this.pose.azimuth - this.live.azimuth;
        while (dAz > 180) dAz -= 360;
        while (dAz < -180) dAz += 360;
        this.live.azimuth = (this.live.azimuth + dAz * k + 360) % 360;
        this.live.elevation += (this.pose.elevation - this.live.elevation) * k;
        this.live.distance += (this.pose.distance - this.live.distance) * k;

        if (Math.abs(dAz) < 0.02) this.live.azimuth = this.pose.azimuth;
        if (Math.abs(this.pose.elevation - this.live.elevation) < 0.01) this.live.elevation = this.pose.elevation;
        if (Math.abs(this.pose.distance - this.live.distance) < 0.0005) this.live.distance = this.pose.distance;
      }
      this._applyLive();
      this.renderer.render(this.scene, this.view);
    }

    // ---------- 交互：舞台拖拽 / 滚轮 / 双击重置 ----------
    _bindEvents() {
      this.canvas.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        if (this.dragging) return;
        this.canvas.setPointerCapture(e.pointerId);
        this.dragging = true;
        this._ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, az: this.live.azimuth, el: this.live.elevation };
        this.container.classList.add("dragging");
        this.markTouched();
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (!this.dragging || !this._ptr || e.pointerId !== this._ptr.id) return;
        const dx = e.clientX - this._ptr.x;
        const dy = e.clientY - this._ptr.y;
        let az = (this._ptr.az + dx * 0.42) % 360;
        if (az < 0) az += 360;
        const el = clamp(this._ptr.el - dy * 0.24, -30, 60);
        this.live.azimuth = az;
        this.live.elevation = el;
        this.onLive(clampPose({ azimuth: az, elevation: el, distance: this.pose.distance }));
      });

      const release = (e) => {
        if (!this.dragging) return;
        if (e && this._ptr && e.pointerId !== undefined && e.pointerId !== this._ptr.id) return;
        this.dragging = false;
        this._ptr = null;
        this.container.classList.remove("dragging");
        this.setPose({ azimuth: this.live.azimuth, elevation: this.live.elevation, distance: this.pose.distance }, { animate: true });
      };
      this.canvas.addEventListener("pointerup", release);
      this.canvas.addEventListener("pointercancel", release);

      this.canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        const now = performance.now();
        if (now - this._lastWheel < 160) return;
        this._lastWheel = now;
        this.markTouched();
        const next = clamp(roundTo(0.05, this.pose.distance + (e.deltaY > 0 ? 0.1 : -0.1)), 0.6, 1.4);
        if (next !== this.pose.distance) this.setPose({ ...this.pose, distance: next }, { animate: true });
      }, { passive: false });

      this.canvas.addEventListener("dblclick", () => {
        this.markTouched();
        this.setPose({ ...DEFAULT_POSE }, { animate: true });
      });

      new ResizeObserver(() => this.resize()).observe(this.container);
      this.resize();
    }

    resize() {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (!w || !h) return;
      this.view.aspect = w / h;
      this.view.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }
  }

  // ---------------------------------------------------------------------
  // 页面元素与状态
  // ---------------------------------------------------------------------
  const el = {
    comfyStatus: $("#comfy-status"),
    comfyStatusText: $("#comfy-status-text"),
    langSwitch: $("#lang-switch"),
    themeToggle: $("#theme-toggle"),
    settingsBtn: $("#settings-btn"),
    settingsModal: $("#settings-modal"),
    settingsClose: $("#settings-close"),
    backendSwitch: $("#backend-switch"),
    backendHint: $("#backend-hint"),
    falKeyInput: $("#fal-key-input"),
    falKeyToggle: $("#fal-key-toggle"),
    falKeyClear: $("#fal-key-clear"),
    falKeyStatus: $("#fal-key-status"),
    settingsSaved: $("#settings-saved"),
    settingsSave: $("#settings-save"),
    dropzone: $("#dropzone"),
    fileInput: $("#file-input"),
    dzEmpty: $("#dz-empty"),
    dzPreview: $("#dz-preview"),
    inputPreview: $("#input-preview"),
    inputName: $("#input-name"),
    btnReplace: $("#btn-replace"),
    btnRemove: $("#btn-remove"),
    presetGrid: $("#preset-grid"),
    azRange: $("#az-range"),
    azValue: $("#az-value"),
    elRange: $("#el-range"),
    elValue: $("#el-value"),
    distRange: $("#dist-range"),
    distValue: $("#dist-value"),
    promptText: $("#prompt-text"),
    effectiveText: $("#effective-text"),
    btnCopy: $("#btn-copy"),
    stepsRange: $("#steps-range"),
    stepsValue: $("#steps-value"),
    cfgRange: $("#cfg-range"),
    cfgValue: $("#cfg-value"),
    seedInput: $("#seed-input"),
    seedRandom: $("#seed-random"),
    generateBtn: $("#generate-btn"),
    chipAz: $("#chip-az"),
    chipEl: $("#chip-el"),
    chipDist: $("#chip-dist"),
    stage: $("#stage"),
    stageCanvas: $("#stage-canvas"),
    stagePromptText: $("#stage-prompt-text"),
    btnReset: $("#btn-reset"),
    outputMeta: $("#output-meta"),
    outEmpty: $("#out-empty"),
    outLoading: $("#out-loading"),
    outError: $("#out-error"),
    outErrorText: $("#out-error-text"),
    outResult: $("#out-result"),
    outMedia: $("#output-media"),
    outputImg: $("#output-img"),
    outPrompt: $("#out-prompt"),
    btnDownload: $("#btn-download"),
    lightbox: $("#lightbox"),
    lightboxImg: $("#lightbox-img"),
    lightboxClose: $("#lightbox-close"),
    lightboxPrompt: $("#lightbox-prompt"),
    lightboxMeta: $("#lightbox-meta"),
    loadingElapsed: $("#loading-elapsed"),
    loadingLabel: $("#loading-label"),
    loadingSub: $("#loading-sub"),
    progressFill: $("#progress-fill"),
    historyStrip: $("#history-strip"),
    historyEmpty: $("#history-empty"),
    btnClearHistory: $("#btn-clear-history"),
    toast: $("#toast"),
  };

  const state = {
    lang: "zh",
    theme: "dark",
    pose: { ...DEFAULT_POSE },
    inputFile: null,
    inputDataUrl: null,
    busy: false,
    taskId: null,
    online: null,
    backend: "local",
    history: [],
    activeHistoryId: null,
    current: null,
    settingsBackend: "local",
    hasFalKey: false,
    showFalKey: false,
    settingsSavedTimer: null,
  };

  const t = (key) => I18N[state.lang][key];

  // ---------------------------------------------------------------------
  // 轻提示
  // ---------------------------------------------------------------------
  let toastTimer = null;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2400);
  }

  // ---------------------------------------------------------------------
  // 3D 机位台实例与姿态展示
  // ---------------------------------------------------------------------
  const stage = new AngleStage(el.stage, el.stageCanvas, {
    onLive: (previewPose) => renderPoseDisplay(previewPose),
    onPose: (pose) => {
      state.pose = { ...pose };
      renderPoseDisplay(state.pose);
    },
  });

  function renderPoseDisplay(pose) {
    const snapped = snapPose(pose);
    const eff = poseWords(snapped, state.lang);
    const prompt = promptFor(pose);
    const signed = signedAzimuth(pose.azimuth);

    el.promptText.textContent = prompt;
    el.stagePromptText.textContent = prompt;
    el.effectiveText.textContent =
      `${eff.az} ${formatDeg(signedAzimuth(snapped.azimuth))} · ${eff.el} ${formatDeg(snapped.elevation)} · ${eff.dist} ${snapped.distance.toFixed(1)}`;

    el.chipAz.textContent = formatDeg(signed);
    el.chipEl.textContent = formatDeg(pose.elevation);
    el.chipDist.textContent = pose.distance.toFixed(2);

    el.azValue.textContent = formatDeg(signed);
    el.elValue.textContent = formatDeg(pose.elevation);
    el.distValue.textContent = pose.distance.toFixed(2);
    el.azRange.value = String(signed);
    el.elRange.value = String(pose.elevation);
    el.distRange.value = String(pose.distance);

    Array.from(el.presetGrid.children).forEach((btn, i) => {
      const p = PRESETS[i];
      btn.classList.toggle(
        "active",
        p.azimuth === snapped.azimuth && p.elevation === snapped.elevation && p.distance === snapped.distance
      );
    });
  }

  function setPoseFromUI(pose) {
    stage.markTouched();
    stage.setPose(pose, { animate: true });
  }

  function renderPresets() {
    el.presetGrid.innerHTML = "";
    PRESETS.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn";
      btn.textContent = p[state.lang];
      btn.addEventListener("click", () => setPoseFromUI(p));
      el.presetGrid.appendChild(btn);
    });
    renderPoseDisplay(state.pose);
  }

  // 滑块 -> 机位台（连续无极；界面方位为 -180~+180，内部换算为 0~360）
  el.azRange.addEventListener("input", () =>
    setPoseFromUI({ ...state.pose, azimuth: canonicalAzimuth(Number(el.azRange.value)) })
  );
  el.elRange.addEventListener("input", () => setPoseFromUI({ ...state.pose, elevation: Number(el.elRange.value) }));
  el.distRange.addEventListener("input", () => setPoseFromUI({ ...state.pose, distance: Number(el.distRange.value) }));
  el.btnReset.addEventListener("click", () => setPoseFromUI({ ...DEFAULT_POSE }));

  // 高级设置
  el.stepsRange.addEventListener("input", () => { el.stepsValue.textContent = el.stepsRange.value; });
  el.cfgRange.addEventListener("input", () => { el.cfgValue.textContent = Number(el.cfgRange.value).toFixed(1); });
  el.seedRandom.addEventListener("change", () => {
    el.seedInput.disabled = el.seedRandom.checked;
  });
  el.seedInput.disabled = el.seedRandom.checked;

  // 复制提示词
  el.btnCopy.addEventListener("click", async () => {
    const text = el.promptText.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast(t("toastCopied"));
  });

  // ---------------------------------------------------------------------
  // 上传图片
  // ---------------------------------------------------------------------
  function acceptFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast(t("toastBadFile"));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast(t("toastTooBig"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      state.inputFile = file;
      state.inputDataUrl = String(reader.result);
      el.inputPreview.src = state.inputDataUrl;
      el.inputName.textContent = file.name || "image";
      el.dzEmpty.classList.add("hidden");
      el.dzPreview.classList.remove("hidden");
      el.dropzone.classList.remove("dragover");
      stage.setImage(state.inputDataUrl);
    };
    reader.readAsDataURL(file);
  }

  function clearInput() {
    state.inputFile = null;
    state.inputDataUrl = null;
    el.fileInput.value = "";
    el.inputPreview.removeAttribute("src");
    el.dzPreview.classList.add("hidden");
    el.dzEmpty.classList.remove("hidden");
    stage.setImage(null);
  }

  el.dropzone.addEventListener("click", (e) => {
    if (e.target.closest(".dz-bar")) return;
    el.fileInput.click();
  });
  el.dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      el.fileInput.click();
    }
  });
  el.fileInput.addEventListener("change", () => acceptFile(el.fileInput.files[0]));
  el.btnReplace.addEventListener("click", (e) => {
    e.stopPropagation();
    el.fileInput.click();
  });
  el.btnRemove.addEventListener("click", (e) => {
    e.stopPropagation();
    clearInput();
  });

  ["dragenter", "dragover"].forEach((type) => {
    el.dropzone.addEventListener(type, (e) => {
      e.preventDefault();
      el.dropzone.classList.add("dragover");
    });
  });
  el.dropzone.addEventListener("dragleave", (e) => {
    if (!el.dropzone.contains(e.relatedTarget)) el.dropzone.classList.remove("dragover");
  });
  el.dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    el.dropzone.classList.remove("dragover");
    acceptFile(e.dataTransfer.files && e.dataTransfer.files[0]);
  });

  // ---------------------------------------------------------------------
  // 输出区状态
  // ---------------------------------------------------------------------
  function showOutput(mode, payload) {
    el.outEmpty.classList.toggle("hidden", mode !== "empty");
    el.outLoading.classList.toggle("hidden", mode !== "loading");
    el.outError.classList.toggle("hidden", mode !== "error");
    el.outResult.classList.toggle("hidden", mode !== "result");

    if (mode === "empty" || mode === "loading") el.outputMeta.textContent = "";
    if (mode === "error") {
      el.outErrorText.textContent = payload || t("errGeneric");
      el.outputMeta.textContent = "";
    }
  }

  function showResult(item) {
    state.activeHistoryId = item.id;
    state.current = item;
    el.outputImg.src = item.url;
    el.outputImg.alt = item.prompt || "generated result";
    el.outPrompt.textContent = item.prompt;
    el.outPrompt.title = item.prompt;
    el.btnDownload.href = item.url;
    el.btnDownload.download = `angle-studio-${item.id}.png`;
    el.outputMeta.textContent = item.meta || "";
    showOutput("result");
    renderHistory();
  }

  // ---------------------------------------------------------------------
  // 大图预览（灯箱）：点击输出图放大，再点图片切换 1:1，点空白 / Esc 关闭
  // ---------------------------------------------------------------------
  function openLightbox() {
    const item = state.current;
    if (!item) return;
    const hint = t("lightboxHint");
    el.lightboxImg.src = item.url;
    el.lightboxImg.alt = item.prompt || "preview";
    el.lightboxPrompt.textContent = item.prompt || "";
    el.lightboxMeta.textContent = item.meta ? `${item.meta} · ${hint}` : hint;
    el.lightbox.classList.remove("hidden", "zoomed");
    document.body.style.overflow = "hidden";
    el.lightboxClose.focus();
  }

  function closeLightbox() {
    if (el.lightbox.classList.contains("hidden")) return;
    el.lightbox.classList.add("hidden");
    el.lightbox.classList.remove("zoomed");
    document.body.style.overflow = "";
    el.outMedia.focus();
  }

  el.outMedia.addEventListener("click", openLightbox);
  el.lightboxClose.addEventListener("click", closeLightbox);
  el.lightbox.addEventListener("click", (e) => {
    if (e.target === el.lightbox) closeLightbox();
  });
  el.lightboxImg.addEventListener("click", () => {
    el.lightbox.classList.toggle("zoomed");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!el.settingsModal.classList.contains("hidden")) closeSettings();
      else closeLightbox();
    }
  });

  // ---------------------------------------------------------------------
  // 推理设置弹窗：切换 本地 ComfyUI / fal.ai 云端，并在页面里填写 fal API Key
  // ---------------------------------------------------------------------
  function syncSettingsUI() {
    const cloud = state.settingsBackend === "fal";
    el.backendSwitch.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.backend === state.settingsBackend);
    });
    el.backendHint.textContent = t(cloud ? "backendFalHint" : "backendLocalHint");
    el.falKeyInput.type = state.showFalKey ? "text" : "password";
    el.falKeyInput.placeholder = t(state.hasFalKey ? "keyPlaceholderSet" : "keyPlaceholder");
    el.falKeyToggle.textContent = t(state.showFalKey ? "hide" : "show");
    el.falKeyStatus.textContent = t(state.hasFalKey ? "keyConfigured" : "keyMissing");
    el.falKeyStatus.classList.toggle("ok", state.hasFalKey);
    el.falKeyStatus.classList.toggle("warn", !state.hasFalKey && cloud);
    el.falKeyClear.disabled = !state.hasFalKey;
  }

  async function loadSettings() {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      const data = await res.json();
      state.settingsBackend = data.backend === "fal" ? "fal" : "local";
      state.hasFalKey = Boolean(data.has_fal_key);
    } catch (err) {
      // 读取失败时保持当前显示
    }
    syncSettingsUI();
  }

  async function openSettings() {
    closeLightbox();
    el.settingsSaved.classList.add("hidden");
    el.falKeyInput.value = "";
    state.showFalKey = false;
    await loadSettings();
    el.settingsModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    el.settingsClose.focus();
  }

  function closeSettings() {
    if (el.settingsModal.classList.contains("hidden")) return;
    el.settingsModal.classList.add("hidden");
    document.body.style.overflow = "";
    el.settingsBtn.focus();
  }

  async function saveSettings() {
    const payload = { backend: state.settingsBackend };
    const key = el.falKeyInput.value.trim();
    if (key) payload.fal_key = key;
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("save failed");
      const data = await res.json();
      state.settingsBackend = data.backend === "fal" ? "fal" : "local";
      state.hasFalKey = Boolean(data.has_fal_key);
      el.falKeyInput.value = "";
      syncSettingsUI();
      el.settingsSaved.classList.remove("hidden");
      clearTimeout(state.settingsSavedTimer);
      state.settingsSavedTimer = setTimeout(() => el.settingsSaved.classList.add("hidden"), 1800);
      await refreshHealth();
      toast(t("toastSettingsSaved"));
    } catch (err) {
      toast(t("settingsSaveFailed"));
    }
  }

  el.settingsBtn.addEventListener("click", openSettings);
  el.comfyStatus.addEventListener("click", openSettings);
  el.settingsClose.addEventListener("click", closeSettings);
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) closeSettings();
  });
  el.backendSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-backend]");
    if (!btn) return;
    state.settingsBackend = btn.dataset.backend === "fal" ? "fal" : "local";
    syncSettingsUI();
  });
  el.falKeyToggle.addEventListener("click", () => {
    state.showFalKey = !state.showFalKey;
    syncSettingsUI();
  });
  el.falKeyClear.addEventListener("click", async () => {
    if (!state.hasFalKey) return;
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear_fal_key: true }),
      });
      const data = await res.json();
      state.hasFalKey = Boolean(data.has_fal_key);
      el.falKeyInput.value = "";
      syncSettingsUI();
      await refreshHealth();
      toast(t("keyCleared"));
    } catch (err) {
      toast(t("settingsSaveFailed"));
    }
  });
  el.settingsSave.addEventListener("click", saveSettings);
  el.falKeyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") saveSettings();
  });

  function updateLoadingUI(elapsed, progress) {
    el.loadingElapsed.textContent = `${Math.max(0, Math.round(elapsed))}s`;
    el.progressFill.style.width = `${clamp(progress, 0, 100)}%`;
  }

  // ---------------------------------------------------------------------
  // 最近生成
  // ---------------------------------------------------------------------
  function renderHistory() {
    el.historyStrip.querySelectorAll(".thumb").forEach((node) => node.remove());
    el.historyEmpty.classList.toggle("hidden", state.history.length > 0);
    el.historyEmpty.textContent = t("historyEmpty");
    state.history.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "thumb" + (state.activeHistoryId === item.id ? " active" : "");
      btn.title = item.prompt;
      const img = document.createElement("img");
      img.src = item.url;
      img.alt = item.prompt;
      btn.appendChild(img);
      btn.addEventListener("click", () => showResult(item));
      el.historyStrip.appendChild(btn);
    });
  }

  el.btnClearHistory.addEventListener("click", () => {
    state.history = [];
    state.activeHistoryId = null;
    renderHistory();
  });

  // ---------------------------------------------------------------------
  // 健康检查
  // ---------------------------------------------------------------------
  function renderStatus() {
    const cloud = state.backend === "fal";
    if (state.online === null) {
      el.comfyStatus.dataset.state = "checking";
      el.comfyStatusText.textContent = t(cloud ? "statusCloudChecking" : "statusChecking");
    } else if (state.online) {
      el.comfyStatus.dataset.state = "online";
      el.comfyStatusText.textContent = t(cloud ? "statusCloudReady" : "statusOnline");
    } else {
      el.comfyStatus.dataset.state = "offline";
      el.comfyStatusText.textContent = t(cloud ? "statusCloudMissing" : "statusOffline");
    }
  }

  function syncBackendUI() {
    const cloud = state.backend === "fal";
    document.body.classList.toggle("backend-fal", cloud);
    el.loadingLabel.textContent = t(cloud ? "loadingLabelCloud" : "loadingLabel");
    el.loadingSub.textContent = t(cloud ? "loadingSubCloud" : "loadingSub");
    el.comfyStatus.title = t("statusClickTip");
    renderStatus();
  }

  async function refreshHealth() {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const data = await res.json();
      state.backend = data.backend === "fal" ? "fal" : "local";
      state.online = state.backend === "fal" ? Boolean(data.ready) : Boolean(data.comfyui);
      if (typeof data.has_fal_key === "boolean") state.hasFalKey = data.has_fal_key;
    } catch (err) {
      state.online = false;
    }
    syncBackendUI();
  }

  // ---------------------------------------------------------------------
  // 生成流程
  // ---------------------------------------------------------------------
  function setGenerating(flag) {
    state.busy = flag;
    el.generateBtn.disabled = flag;
    el.generateBtn.querySelector("span").textContent = t(flag ? "generating" : "generate");
  }

  function failGeneration(message) {
    setGenerating(false);
    state.taskId = null;
    showOutput("error", message);
  }

  async function pollTask(id) {
    if (state.taskId !== id) return;
    let task;
    try {
      const res = await fetch(`/api/tasks/${id}`, { cache: "no-store" });
      if (!res.ok) {
        failGeneration(t("errLost"));
        return;
      }
      task = await res.json();
    } catch (err) {
      failGeneration(t("errLost"));
      return;
    }

    updateLoadingUI(task.elapsed || 0, task.progress || 0);
    if (task.status === "done") {
      finishGeneration(task);
      return;
    }
    if (task.status === "error") {
      failGeneration(task.error || t("errGeneric"));
      return;
    }
    setTimeout(() => pollTask(id), 700);
  }

  function finishGeneration(task) {
    setGenerating(false);
    state.taskId = null;
    const words = poseWords(task.pose || state.pose, state.lang);
    const item = {
      id: task.id,
      url: `/api/tasks/${task.id}/image?t=${Date.now()}`,
      prompt: task.prompt || promptFor(state.pose),
      meta: `${words.az} · ${words.el} · ${words.dist}`,
    };
    state.history.unshift(item);
    if (state.history.length > 8) state.history.pop();
    showResult(item);
  }

  async function generate() {
    if (state.busy) return;
    if (!state.inputFile) {
      el.dropzone.classList.remove("shake");
      void el.dropzone.offsetWidth;
      el.dropzone.classList.add("shake");
      toast(t("toastNoImage"));
      return;
    }
    if (state.online === false) {
      toast(t(state.backend === "fal" ? "toastNoCloud" : "toastNoComfy"));
      openSettings();
      return;
    }

    closeLightbox();
    setGenerating(true);
    showOutput("loading");
    updateLoadingUI(0, 0);

    const form = new FormData();
    form.append("image", state.inputFile, state.inputFile.name || "input.png");
    form.append("azimuth", String(state.pose.azimuth));
    form.append("elevation", String(state.pose.elevation));
    form.append("distance", String(state.pose.distance));
    form.append("steps", el.stepsRange.value);
    form.append("cfg", el.cfgRange.value);
    if (!el.seedRandom.checked && el.seedInput.value !== "") form.append("seed", el.seedInput.value);

    try {
      const res = await fetch("/api/generate", { method: "POST", body: form });
      if (res.status === 503) {
        failGeneration(t(state.backend === "fal" ? "errCloud" : "errOffline"));
        refreshHealth();
        return;
      }
      if (!res.ok) {
        failGeneration(t("errBadResp"));
        return;
      }
      const data = await res.json();
      state.taskId = data.task_id;
      pollTask(data.task_id);
    } catch (err) {
      failGeneration(t("errBadResp"));
    }
  }

  el.generateBtn.addEventListener("click", generate);

  // ---------------------------------------------------------------------
  // 主题与语言
  // ---------------------------------------------------------------------
  function setTheme(theme) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
    const tip = t(theme === "dark" ? "toLight" : "toDark");
    el.themeToggle.title = tip;
    el.themeToggle.setAttribute("aria-label", tip);
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
    $$("[data-i18n]").forEach((node) => {
      const key = node.dataset.i18n;
      if (I18N[state.lang][key] !== undefined) node.textContent = I18N[state.lang][key];
    });
    document.title = t("pageTitle");
    el.seedInput.placeholder = t("seedPh");
    el.outMedia.setAttribute("aria-label", t("zoomHint"));
    el.lightboxClose.setAttribute("aria-label", t("closePreview"));
    $$("#lang-switch button").forEach((b) => b.classList.toggle("active", b.dataset.lang === state.lang));
    localStorage.setItem(LANG_KEY, state.lang);

    renderPresets();
    syncBackendUI();
    syncSettingsUI();
    renderHistory();
    setTheme(state.theme);
    if (state.busy) el.generateBtn.querySelector("span").textContent = t("generating");
  }

  el.langSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-lang]");
    if (!btn || btn.dataset.lang === state.lang) return;
    state.lang = btn.dataset.lang;
    applyLanguage();
  });

  el.themeToggle.addEventListener("click", () => {
    setTheme(state.theme === "dark" ? "light" : "dark");
  });

  // ---------------------------------------------------------------------
  // 启动
  // ---------------------------------------------------------------------
  const savedTheme = localStorage.getItem(THEME_KEY);
  const savedLang = localStorage.getItem(LANG_KEY);
  state.theme = savedTheme === "light" ? "light" : "dark";
  state.lang = savedLang === "en" ? "en" : "zh";

  applyLanguage();
  renderPoseDisplay(state.pose);
  showOutput("empty");
  refreshHealth();
  setInterval(refreshHealth, 12000);
})();
