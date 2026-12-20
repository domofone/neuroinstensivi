import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';

const CARD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CARD_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uDispersion;
  uniform float uRadius;
  uniform float uAspect;     // quad height / width
  uniform float uTexAspect;  // image width / height
  varying vec2 vUv;

  float roundedBoxSDF(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec2 coverUv(vec2 uv, float quadWH, float texWH) {
    vec2 c = uv - 0.5;
    if (texWH > quadWH) {
      c.x *= quadWH / max(0.01, texWH);
    } else {
      c.y *= texWH / max(0.01, quadWH);
    }
    return c + 0.5;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * vec2(1.0, uAspect);
    vec2 halfSize = vec2(0.5, 0.5 * uAspect);
    float d = roundedBoxSDF(centered, halfSize, uRadius);
    float alphaMask = 1.0 - smoothstep(-0.008, 0.008, d);
    if (alphaMask <= 0.01) discard;

    float quadWH = 1.0 / max(0.01, uAspect);
    vec2 uv = coverUv(vUv, quadWH, uTexAspect);
    vec2 dir = normalize(vUv - 0.5 + vec2(0.0001));
    float edgeDist = smoothstep(0.15, 0.55, length(vUv - 0.5));
    vec2 shift = dir * uDispersion * (0.005 + 0.015 * edgeDist);

    float r = texture2D(uMap, clamp(uv + shift, 0.002, 0.998)).r;
    float g = texture2D(uMap, clamp(uv, 0.002, 0.998)).g;
    float b = texture2D(uMap, clamp(uv - shift, 0.002, 0.998)).b;

    float outAlpha = alphaMask * uOpacity;
    if (outAlpha <= 0.01) discard;
    gl_FragColor = vec4(r, g, b, outAlpha);
  }
`;

const FRAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAME_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uRadius;
  uniform float uAspect;     // quad height / width
  uniform float uTexAspect;  // texture width / height
  uniform vec3 uBgColor;
  uniform float uBgMix;
  uniform int uMode;       // 0=none, 1=flare, 2=prism, 3=bend
  uniform float uAmount;   // 0..3
  uniform float uTime;
  varying vec2 vUv;

  float roundedBoxSDF(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec2 coverUv(vec2 uv, float quadWH, float texWH) {
    vec2 c = uv - 0.5;
    if (texWH > quadWH) {
      c.x *= quadWH / max(0.01, texWH);
    } else {
      c.y *= texWH / max(0.01, quadWH);
    }
    return c + 0.5;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * vec2(1.0, uAspect);
    vec2 halfSize = vec2(0.5, 0.5 * uAspect);
    float d = roundedBoxSDF(centered, halfSize, uRadius);
    float mask = 1.0 - smoothstep(-0.004, 0.004, d);
    if (mask <= 0.005) discard;

    float quadWH = 1.0 / max(0.01, uAspect);
    vec2 baseUv = coverUv(vUv, quadWH, uTexAspect);
    vec2 uv = baseUv;
    float amt = uAmount;

    if (uMode == 3) {
      vec2 p = vUv - 0.5;
      float r2 = dot(p, p);
      uv = coverUv(0.5 + p * (1.0 - 0.24 * amt * r2), quadWH, uTexAspect);
    }

    vec3 col;
    if (uMode == 2) {
      vec2 dir = vUv - 0.5;
      float s = 0.014 * amt;
      col.r = texture2D(uMap, clamp(uv + dir * s, 0.002, 0.998)).r;
      col.g = texture2D(uMap, clamp(uv, 0.002, 0.998)).g;
      col.b = texture2D(uMap, clamp(uv - dir * s, 0.002, 0.998)).b;
    } else if (uMode == 1) {
      vec2 p = vUv - 0.5;
      float dist = length(p);
      vec2 dir = normalize(p + vec2(0.0001));
      float s = 0.009 * amt * smoothstep(0.15, 0.55, dist);
      col.r = texture2D(uMap, clamp(uv + dir * s, 0.002, 0.998)).r;
      col.g = texture2D(uMap, clamp(uv, 0.002, 0.998)).g;
      col.b = texture2D(uMap, clamp(uv - dir * s, 0.002, 0.998)).b;
      float streak = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.2);
      float halo = exp(-dist * 3.4) * 0.24;
      col += vec3(0.78, 1.0, 0.16) * (streak * 0.28 + halo * 0.65) * clamp(amt * 0.42, 0.0, 1.0);
    } else {
      col = texture2D(uMap, clamp(uv, 0.002, 0.998)).rgb;
    }

    if (uMode != 0) {
      float rim = smoothstep(0.38, 0.52, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));
      col.b += rim * 0.09 * clamp(amt, 0.0, 1.5);
    }

    float innerD = roundedBoxSDF(centered, halfSize - vec2(0.012), max(0.008, uRadius - 0.008));
    float innerMask = 1.0 - smoothstep(-0.004, 0.004, innerD);
    vec3 finalCol = mix(uBgColor, col, mix(innerMask, 1.0, uBgMix));

    gl_FragColor = vec4(finalCol, mask * uOpacity);
  }
`;

// Solid rounded panel shader for clean rounded swatch backgrounds (never harsh flat rectangles)
const ROUNDED_SOLID_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uRadius;
  uniform float uAspect;
  varying vec2 vUv;

  float roundedBoxSDF(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * vec2(1.0, uAspect);
    vec2 halfSize = vec2(0.5, 0.5 * uAspect);
    float d = roundedBoxSDF(centered, halfSize, uRadius);
    float mask = 1.0 - smoothstep(-0.005, 0.005, d);
    if (mask <= 0.01) discard;
    gl_FragColor = vec4(uColor, mask * uOpacity);
  }
`;

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCover(ctx, img, x, y, w, h, r = 0) {
  ctx.save();
  if (r > 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.clip();
  }
  if (img && img.naturalWidth > 0) {
    const ir = img.naturalWidth / img.naturalHeight;
    const tr = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (ir > tr) {
      dw = h * ir;
      dx = x - (dw - w) / 2;
    } else {
      dh = w / ir;
      dy = y - (dh - h) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = '#141418';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

// Minimal editorial poster canvas for 3D iPhone display (zero cramped UI lists, pure DomoFone visual branding)
function makePhonePosterTexture(imgs, mode = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 1360;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function render() {
    ctx.fillStyle = mode === 1 ? '#110b24' : mode === 2 ? '#121216' : '#0b0b0e';
    ctx.fillRect(0, 0, 640, 1360);

    const art = mode === 0 ? imgs.tg11 : mode === 1 ? imgs.tg02 : imgs.tg06;
    drawCover(ctx, art, 0, 0, 640, 1360, 0);

    // Subtle dark gradient at bottom & top for clean editorial legibility
    const topG = ctx.createLinearGradient(0, 0, 0, 260);
    topG.addColorStop(0, 'rgba(10,10,14,0.78)');
    topG.addColorStop(1, 'rgba(10,10,14,0)');
    ctx.fillStyle = topG;
    ctx.fillRect(0, 0, 640, 260);

    const botG = ctx.createLinearGradient(0, 880, 0, 1360);
    botG.addColorStop(0, 'rgba(10,10,14,0)');
    botG.addColorStop(1, 'rgba(10,10,14,0.92)');
    ctx.fillStyle = botG;
    ctx.fillRect(0, 880, 640, 480);

    // Top notch status
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Golos Text", sans-serif';
    ctx.fillText('9:41', 42, 62);
    ctx.font = '600 20px "Golos Text", sans-serif';
    ctx.fillText('домофонъ.рф', 454, 62);

    if (imgs.domofone) {
      ctx.save();
      ctx.fillStyle = '#14121d';
      ctx.beginPath();
      ctx.roundRect(40, 1010, 128, 76, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(168,125,255,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.drawImage(imgs.domofone, 52, 1020, 104, 56);
      ctx.restore();
    }
    if (imgs.neuro) {
      ctx.save();
      ctx.drawImage(imgs.neuro, 182, 1014, 152, 70);
      ctx.restore();
    }

    const titles = [
      ['НейроИнтенсивы', 'Творческая среда и наставники'],
      ['Живые интенсивы', 'Черняховск и область · 2026–2027'],
      ['Идея в деле', 'Кино · Миры · Игры · Дизайн'],
    ];
    const [t1, t2] = titles[mode % titles.length];

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Unbounded", "Golos Text", sans-serif';
    ctx.fillText(t1, 40, 1146);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '500 23px "Golos Text", sans-serif';
    ctx.fillText(t2, 40, 1192);

    ctx.fillStyle = '#c8ff00';
    ctx.beginPath();
    ctx.roundRect(40, 1236, 560, 74, 37);
    ctx.fill();
    ctx.fillStyle = '#111114';
    ctx.font = '700 24px "Golos Text", sans-serif';
    ctx.fillText('домофонъ.рф  →', 206, 1282);

    tex.needsUpdate = true;
  }

  return { tex, render };
}

// Dedicated editorial workflow stage canvases for Customization ("Найти · Исследовать · Создать · Представить")
function makeProcessStageTexture(imgs, stageIdx = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 800;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.aspect = 1080 / 800;

  function render() {
    ctx.fillStyle = '#14121d';
    ctx.fillRect(0, 0, 1080, 800);

    const configs = [
      {
        bg: imgs.tg08,
        inset: imgs.tg09,
        num: '01 · НАЙТИ',
        title: 'Определить замысел и визуал',
        sub: 'Референсы, цель проекта и настроение команды',
        accent: '#c8ff00',
      },
      {
        bg: imgs.tg13,
        inset: imgs.tg11,
        num: '02 · ИССЛЕДОВАТЬ',
        title: 'Пайплайны и нейросети',
        sub: 'Тестирование ИИ-моделей, промптов и форматов',
        accent: '#9f6bff',
      },
      {
        bg: imgs.tg12,
        inset: imgs.tg07,
        num: '03 · СОЗДАТЬ',
        title: 'Сборка проекта в команде',
        sub: 'Кино, визуальные миры, игры и дизайн с наставниками',
        accent: '#c8ff00',
      },
      {
        bg: imgs.tg04,
        inset: imgs.tg14,
        num: '04 · ПРЕДСТАВИТЬ',
        title: 'Защита проекта перед жюри',
        sub: 'Слайды презентации, показ результата и разбор с экспертами',
        accent: '#c8ff00',
      },
    ];
    const cfg = configs[stageIdx % configs.length];
    drawCover(ctx, cfg.bg, 0, 0, 1080, 800, 0);

    // Viewfinder grid on step 0, subtle dark vignette elsewhere
    const grad = ctx.createLinearGradient(0, 0, 0, 800);
    grad.addColorStop(0, 'rgba(14,12,20,0.42)');
    grad.addColorStop(0.5, 'rgba(14,12,20,0.12)');
    grad.addColorStop(1, 'rgba(14,12,20,0.90)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 800);

    if (stageIdx === 0) {
      ctx.strokeStyle = 'rgba(200,255,0,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 48, 984, 704);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(376, 48); ctx.lineTo(376, 752);
      ctx.moveTo(704, 48); ctx.lineTo(704, 752);
      ctx.stroke();
    }

    // Top stage pill (auto-sized to text width so Cyrillic labels never overflow)
    ctx.font = '700 24px "Unbounded", "Golos Text", sans-serif';
    const pillW = Math.max(240, ctx.measureText(cfg.num).width + 52);
    ctx.fillStyle = cfg.accent;
    ctx.beginPath();
    ctx.roundRect(54, 54, pillW, 54, 27);
    ctx.fill();
    ctx.fillStyle = cfg.accent === '#c8ff00' ? '#14121d' : '#ffffff';
    ctx.fillText(cfg.num, 80, 90);

    // Bottom companion preview thumbnail
    if (cfg.inset) {
      drawCover(ctx, cfg.inset, 780, 480, 246, 266, 22);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(780, 480, 246, 266, 22);
      ctx.stroke();
    }

    // Bottom clean editorial caption
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px "Unbounded", "Golos Text", sans-serif';
    ctx.fillText(cfg.title, 54, 678);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '500 24px "Golos Text", sans-serif';
    ctx.fillText(cfg.sub, 54, 728);

    tex.needsUpdate = true;
  }

  return { tex, render };
}

// Clear architectural timeline & venues board for Roadmap 2026-2027 ("План -> 2026-2027")
function makeRoadmapStageTexture(imgs, stageIdx = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.aspect = 1080 / 720;

  function render() {
    const stages = [
      {
        date: 'ДЕКАБРЬ 2026',
        title: 'Межсезонье · Приём заявок',
        desc: 'Старт сбора заявок и эссе от 3 партнёров с 20 декабря.',
        place: 'домофонъ.рф · Черняховск и Краснополянское',
        art: imgs.tg15,
        progress: 0.25,
      },
      {
        date: 'ЯНВАРЬ 2027',
        title: 'Зимний практический запуск',
        desc: 'Работа команд над кейсами партнёров и первые прототипы (~2 янв).',
        place: '«Наша территория» · п. Краснополянское',
        art: imgs.tg12,
        progress: 0.50,
      },
      {
        date: 'МАРТ 2027',
        title: 'Партнёры и творческие треки',
        desc: 'Методическая поддержка, новые команды и совместные коллаборации.',
        place: 'DomoFone × Твоё место × Молодёжный центр',
        art: imgs.tvoeCard,
        progress: 0.75,
      },
      {
        date: 'ИЮЛЬ 2027',
        title: 'Основной летний интенсив',
        desc: 'Охват ~150 участников · публичная защита готовых медиапроектов.',
        place: 'Молодёжный центр г. Черняховска · Главная сцена',
        art: imgs.tg04,
        progress: 1.0,
      },
    ];
    const st = stages[stageIdx % stages.length];
    const grd = ctx.createLinearGradient(0, 0, 1080, 720);
    grd.addColorStop(0, '#14121d');
    grd.addColorStop(1, '#1d1633');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 1080, 720);

    // Subtle right ambient artwork
    if (st.art) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      drawCover(ctx, st.art, 460, 0, 620, 720, 0);
      ctx.restore();
    }

    // Left clean showcase image card
    drawCover(ctx, st.art, 56, 56, 500, 420, 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(56, 56, 500, 420, 28);
    ctx.stroke();

    // Right architectural milestone info
    ctx.fillStyle = '#c8ff00';
    ctx.font = '700 22px "Unbounded", sans-serif';
    ctx.fillText(st.date, 592, 108);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px "Unbounded", sans-serif';
    const words = st.title.split(' ');
    let line = '', ty = 174;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 430) {
        ctx.fillText(line, 592, ty);
        line = w;
        ty += 42;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 592, ty);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '500 22px "Golos Text", sans-serif';
    const dwords = st.desc.split(' ');
    let dline = '', dy = ty + 52;
    for (const w of dwords) {
      const test = dline ? `${dline} ${w}` : w;
      if (ctx.measureText(test).width > 430) {
        ctx.fillText(dline, 592, dy);
        dline = w;
        dy += 32;
      } else {
        dline = test;
      }
    }
    if (dline) ctx.fillText(dline, 592, dy);

    // Venue badge
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(592, 412, 432, 54, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 18px "Golos Text", sans-serif';
    ctx.fillText(st.place, 612, 446);

    // Bottom horizontal 4-step progress track
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(56, 542, 968, 10, 5);
    ctx.fill();

    ctx.fillStyle = '#c8ff00';
    ctx.beginPath();
    ctx.roundRect(56, 542, 968 * st.progress, 10, 5);
    ctx.fill();

    const labels = ['Дек 2026', 'Янв 2027', 'Март 2027', 'Июль 2027'];
    labels.forEach((lbl, idx) => {
      const lx = 56 + (968 / 4) * (idx + 0.5);
      const isDone = idx <= stageIdx;
      ctx.fillStyle = isDone ? '#c8ff00' : 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(lx, 547, idx === stageIdx ? 12 : 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = idx === stageIdx ? '#ffffff' : 'rgba(255,255,255,0.58)';
      ctx.font = idx === stageIdx ? '700 22px "Unbounded", sans-serif' : '500 20px "Golos Text", sans-serif';
      const lw = ctx.measureText(lbl).width;
      ctx.fillText(lbl, lx - lw / 2, 608);
    });

    // Bottom-left partners row (DOMOFONE white + Neuro sticker)
    if (imgs.domofone) ctx.drawImage(imgs.domofone, 56, 636, 104, 58);
    if (imgs.neuro) ctx.drawImage(imgs.neuro, 178, 634, 126, 58);

    tex.needsUpdate = true;
  }

  return { tex, render };
}

// Build a clean procedural studio PMREM environment so the 3D iPhone metallic rim & camera lenses shine realistically
function createStudioEnvTexture(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1c1c24);

  const panelGeo = new THREE.PlaneGeometry(8, 8);
  const p1 = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  p1.position.set(4, 5, 5);
  p1.lookAt(0, 0, 0);
  envScene.add(p1);

  const p2 = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xb08eff, side: THREE.DoubleSide }));
  p2.position.set(-5, 2, 4);
  p2.lookAt(0, 0, 0);
  envScene.add(p2);

  const p3 = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xc8ff00, side: THREE.DoubleSide }));
  p3.position.set(0, -5, 4);
  p3.lookAt(0, 0, 0);
  envScene.add(p3);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function getCategoryPose(catIdx, i, count, t) {
  const frac = i / count;
  const ang = frac * Math.PI * 2 + t * 0.42;
  let x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sc = 0.56;

  if (catIdx === 0) {
    x = Math.sin(ang) * 2.15;
    y = Math.cos(ang) * 0.24;
    z = Math.cos(ang) * 1.55;
    ry = Math.sin(ang) * 0.52;
    rx = 0.14;
    sc = 0.60;
  } else if (catIdx === 1) {
    x = Math.cos(ang) * 1.78;
    y = Math.sin(ang) * 1.08;
    z = Math.sin(ang) * 1.38;
    rx = 0.46;
    ry = Math.sin(ang) * 0.52;
    rz = 0.20;
    sc = 0.54;
  } else if (catIdx === 2) {
    const gx = (i % 4) - 1.5;
    const gy = Math.floor(i / 4) - 1.5;
    x = gx * 1.04;
    y = gy * 1.30;
    z = Math.sin(t * 1.4 + gx + gy) * 0.28;
    rx = -0.18;
    ry = -0.32;
    sc = 0.50;
  } else if (catIdx === 3) {
    const layer = Math.floor(i / 8);
    const a2 = ((i % 8) / 8) * Math.PI * 2 + t * 0.55 + layer * 0.4;
    x = Math.sin(a2) * 1.38;
    y = (layer - 0.5) * 1.9 + Math.sin(t + i) * 0.12;
    z = Math.cos(a2) * 1.38;
    ry = Math.sin(a2) * 0.55;
    rz = 0.12;
    sc = 0.56;
  } else if (catIdx === 4) {
    x = Math.sin(i * 2.3 + t * 0.32) * 2.1;
    y = Math.cos(i * 1.7 + t * 0.35) * 1.7;
    z = Math.sin(i * 3.1 + t * 0.28) * 1.6;
    rx = Math.sin(t * 0.4 + i) * 0.28;
    ry = Math.cos(t * 0.35 + i) * 0.42;
    sc = 0.56;
  } else if (catIdx === 5) {
    const offset = i - 7.5;
    x = offset * 0.22 + Math.sin(t * 0.8 + i * 0.4) * 0.22;
    y = offset * -0.14;
    z = offset * 0.18;
    ry = -0.42;
    rz = offset * 0.04;
    sc = 0.66;
  } else {
    const u = (i / count - 0.5) * 4.4;
    x = u;
    y = Math.sin(u * 1.5 + t * 1.4) * 1.15;
    z = Math.cos(u * 1.5 + t * 1.4) * 1.1;
    ry = Math.cos(u + t) * 0.42;
    rz = Math.sin(u + t) * 0.2;
    sc = 0.54;
  }
  return { x, y, z, rx, ry, rz, sc };
}

export function createStoryEngine(canvas, contactCanvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.environment = createStudioEnvTexture(renderer);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 10);

  const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
  scene.add(ambientLight);
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(4, 6, 8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xc8a8ff, 1.3);
  rimLight.position.set(-5, -3, 5);
  scene.add(rimLight);

  const loader = new THREE.TextureLoader();

  // Curated expressive DomoFone photos & posters (zero conference flyers, official Твоё место & DOMOFONE art)
  const cardUrls = [
    './assets/tg-04-stage-red.jpg',       // 0: Защита проекта у экрана
    './assets/tg-11-purple-rocket.jpg',   // 1: Визуальные миры DOMOFONE
    './assets/tg-03-youth-group.jpg',     // 2: Команда участников
    './assets/tg-09-class-biksh.jpg',     // 3: Работа команд за ноутбуками
    './assets/logo-tvoe-mesto-card.png',  // 4: Официальный бренд «Твоё место · Придумано в DomoFone»
    './assets/tg-08-rockets.jpg',         // 5: Съёмочная группа / видео
    './assets/tg-12-bootcamp-laptops.jpg',// 6: Буткемп за ноутбуками
    './assets/tg-05-performer.jpg',       // 7: Выступление со сцены
    './assets/tg-10-games-toy.jpg',       // 8: Игры / «Домовята-хранители»
    './assets/tg-14-3d-trophy.jpg',       // 9: Кубок результата
    './assets/tg-07-biksh-film.jpg',      // 10: Постер фильма «БИКШ»
    './assets/tg-13-comfy-nodes.jpg',     // 11: ComfyUI нейросетевой граф
    './assets/tg-02-stage-purple.jpg',    // 12: Сцена молодёжного центра
    './assets/card-gladiators.png',       // 13: Брендинг кейс
    './assets/tg-15-offseason-poster.jpg',// 14: Межсезонье официальная афиша
    './assets/card-success.png',          // 15: Результат проекта
  ];

  // Primary & companion card indices in posterTextures[] that enlarge prominently when each category is active
  const CATEGORY_SPOTLIGHT = [
    [10, 5], // 0: Видео и кино -> БИКШ постер + съёмка
    [1, 14], // 1: Миры -> 3D мир DOMOFONE + афиша
    [8, 4],  // 2: Игры -> Домовята-хранители + официальное лого Твоё место
    [4, 13], // 3: Брендинг -> Официальное Твоё место + дизайн
    [11, 6], // 4: Нейросети -> ComfyUI ноды + буткемп
    [3, 2],  // 5: Команда -> Работа команд + участники
    [0, 9],  // 6: Защита -> Презентация у экрана + 3D-кубок
  ];

  const posterTextures = cardUrls.map((u) => {
    const tex = loader.load(u, (loaded) => {
      if (loaded.image) {
        tex.userData.aspect = loaded.image.width / Math.max(1, loaded.image.height);
      }
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.userData.aspect = 1.0;
    return tex;
  });

  // Dedicated showcase textures for 4 Practice Tracks (Slot 6) and Partner Export Backdrops (Slot 9)
  const showcaseTexUrls = [
    './assets/tg-12-bootcamp-laptops.jpg',  // 0: Fallback
    './assets/tg-07-biksh-film.jpg',        // 1: Трек 0 (Видео и кино)
    './assets/tg-11-purple-rocket.jpg',     // 2: Трек 1 (Визуальные миры)
    './assets/tg-10-games-toy.jpg',         // 3: Трек 2 (Игры)
    './assets/logo-tvoe-mesto-card.png',    // 4: Трек 3 (Дизайн) & Partner 1 (Твоё место)
    './assets/tg-04-stage-red.jpg',         // 5: Export Partner 2 (Молодёжный центр)
    './assets/logo-tvoe-mesto-card.png',    // 6: Export Partner 1 (Твоё место официальное лого)
    './assets/tg-15-offseason-poster.jpg',  // 7: Export Partner 0 (DomoFone афиша Межсезонья)
  ];
  const showcaseTextures = showcaseTexUrls.map((u) => {
    const tex = loader.load(u, (loaded) => {
      if (loaded.image) {
        tex.userData.aspect = loaded.image.width / Math.max(1, loaded.image.height);
      }
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.userData.aspect = 1.45;
    return tex;
  });

  const uiImgs = {};
  const phoneScreens = [];
  for (let m = 0; m < 3; m++) {
    phoneScreens.push(makePhonePosterTexture(uiImgs, m));
  }
  const processScreens = [];
  for (let st = 0; st < 4; st++) {
    processScreens.push(makeProcessStageTexture(uiImgs, st));
  }
  const roadmapScreens = [];
  for (let rm = 0; rm < 4; rm++) {
    roadmapScreens.push(makeRoadmapStageTexture(uiImgs, rm));
  }

  Promise.all([
    document.fonts?.ready || Promise.resolve(),
    loadImg('./assets/tg-11-purple-rocket.jpg').then((im) => (uiImgs.tg11 = im)),
    loadImg('./assets/tg-04-stage-red.jpg').then((im) => (uiImgs.tg04 = im)),
    loadImg('./assets/tg-09-class-biksh.jpg').then((im) => (uiImgs.tg09 = im)),
    loadImg('./assets/tg-08-rockets.jpg').then((im) => (uiImgs.tg08 = im)),
    loadImg('./assets/tg-15-offseason-poster.jpg').then((im) => (uiImgs.tg15 = im)),
    loadImg('./assets/tg-13-comfy-nodes.jpg').then((im) => (uiImgs.tg13 = im)),
    loadImg('./assets/tg-12-bootcamp-laptops.jpg').then((im) => (uiImgs.tg12 = im)),
    loadImg('./assets/tg-07-biksh-film.jpg').then((im) => (uiImgs.tg07 = im)),
    loadImg('./assets/tg-14-3d-trophy.jpg').then((im) => (uiImgs.tg14 = im)),
    loadImg('./assets/logo-tvoe-mesto-card.png').then((im) => (uiImgs.tvoeCard = im)),
    loadImg('./assets/logo-domofone-tight.png').then((im) => (uiImgs.domofone = im)),
    loadImg('./assets/logo-neuro-tight.png').then((im) => (uiImgs.neuro = im)),
    loadImg('./assets/tg-02-stage-purple.jpg').then((im) => (uiImgs.tg02 = im)),
    loadImg('./assets/tg-10-games-toy.jpg').then((im) => (uiImgs.tg06 = im)),
  ]).then(() => {
    phoneScreens.forEach((p) => p.render());
    processScreens.forEach((p) => p.render());
    roadmapScreens.forEach((p) => p.render());
  });

  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  });

  // 18 WebGL floating gallery cards with cover UV preservation
  const cardGeo = new THREE.PlaneGeometry(1.5, 2.0, 1, 1);
  const cards = [];
  const cardGroup = new THREE.Group();
  scene.add(cardGroup);

  for (let i = 0; i < 18; i++) {
    const tex = posterTextures[i % posterTextures.length];
    const mat = new THREE.ShaderMaterial({
      vertexShader: CARD_VERTEX,
      fragmentShader: CARD_FRAGMENT,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: tex },
        uOpacity: { value: 1.0 },
        uDispersion: { value: 0.35 },
        uRadius: { value: 0.05 },
        uAspect: { value: 1.333 },
        uTexAspect: { value: 1.0 },
      },
    });
    const mesh = new THREE.Mesh(cardGeo, mat);
    cardGroup.add(mesh);
    cards.push({
      mesh,
      mat,
      tex,
      targetPos: new THREE.Vector3(),
      targetRot: new THREE.Euler(),
      targetScale: 1,
      targetOpacity: 1,
      targetDisp: 0.3,
    });
  }

  const heroSeeds = cards.map((_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const radius = 2.8 + (i % 3) * 1.45;
    const y = ((i % 5) - 2) * 1.25 + Math.sin(i * 2.1) * 0.5;
    const z = -2.4 + (i % 4) * 1.35;
    return { angle, radius, y, z, speed: 0.14 + (i % 4) * 0.04, tilt: (i % 2 === 0 ? 1 : -1) * (0.24 + (i % 3) * 0.18) };
  });

  // Main rounded showcase frame for Customization, Distortion, Roadmap (with true cover UVs!)
  const frameGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const frameMat = new THREE.ShaderMaterial({
    vertexShader: FRAME_VERTEX,
    fragmentShader: FRAME_FRAGMENT,
    transparent: true,
    uniforms: {
      uMap: { value: showcaseTextures[0] },
      uOpacity: { value: 0 },
      uRadius: { value: 0.036 },
      uAspect: { value: 0.66 },
      uTexAspect: { value: 1.45 },
      uBgColor: { value: new THREE.Color('#141418') },
      uBgMix: { value: 0.0 },
      uMode: { value: 0 },
      uAmount: { value: 0.0 },
      uTime: { value: 0.0 },
    },
  });
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.visible = false;
  scene.add(frameMesh);

  // Customization interactive swatch showcase (clean rounded shaders instead of harsh unrounded flat boxes)
  const customGroup = new THREE.Group();
  customGroup.visible = false;
  scene.add(customGroup);

  const customOuterMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX,
    fragmentShader: ROUNDED_SOLID_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(0xe6e6ee) }, uOpacity: { value: 0.96 }, uRadius: { value: 0.036 }, uAspect: { value: 0.72 } },
  });
  const customOuterMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), customOuterMat);
  customGroup.add(customOuterMesh);

  const customInnerMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX,
    fragmentShader: ROUNDED_SOLID_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(0x0f0f14) }, uOpacity: { value: 1 }, uRadius: { value: 0.055 }, uAspect: { value: 0.95 } },
  });
  const customInnerMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), customInnerMat);
  customInnerMesh.position.z = 0.01;
  customGroup.add(customInnerMesh);

  const customCards = [];
  const customCardIndices = [10, 1, 8, 4, 11];
  for (let i = 0; i < customCardIndices.length; i++) {
    const tex = posterTextures[customCardIndices[i]];
    const m = new THREE.ShaderMaterial({
      vertexShader: CARD_VERTEX,
      fragmentShader: CARD_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uMap: { value: tex },
        uOpacity: { value: 1 },
        uDispersion: { value: 0.04 },
        uRadius: { value: 0.05 },
        uAspect: { value: 1.25 },
        uTexAspect: { value: 1.0 },
      },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.25), m);
    mesh.position.z = 0.03 + i * 0.002;
    customGroup.add(mesh);
    customCards.push({ mesh, mat: m, tex });
  }

  // Export backdrop showcase
  const exportBgMat = new THREE.ShaderMaterial({
    vertexShader: FRAME_VERTEX,
    fragmentShader: FRAME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: showcaseTextures[7] },
      uOpacity: { value: 0 },
      uRadius: { value: 0.04 },
      uAspect: { value: 0.5625 },
      uTexAspect: { value: 1.5 },
      uBgColor: { value: new THREE.Color('#141418') },
      uBgMix: { value: 0.12 },
      uMode: { value: 0 },
      uAmount: { value: 0 },
      uTime: { value: 0 },
    },
  });
  const exportBgMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), exportBgMat);
  exportBgMesh.visible = false;
  scene.add(exportBgMesh);

  // 3D iPhone Hero Device (with environment reflections on titanium/glass)
  const phonePivot = new THREE.Group();
  phonePivot.visible = false;
  scene.add(phonePivot);

  let phoneScreenMat = null;
  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  gltfLoader.load(
    './devices/iphone.glb',
    (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 4.35 / maxDim;
      model.scale.setScalar(scale);
      model.position.sub(center.multiplyScalar(scale));

      model.traverse((child) => {
        if (child.isMesh) {
          const name = (child.name || '').toLowerCase();
          const matName = (child.material?.name || '').toLowerCase();
          if (name.includes('screen') || name.includes('display') || matName.includes('screen') || matName.includes('display')) {
            // Compute planar UVs from geometry vertices (iphone.glb Display mesh has no TEXCOORD_0)
            const posAttr = child.geometry.attributes.position;
            if (posAttr && !child.geometry.attributes.uv) {
              child.geometry.computeBoundingBox();
              const bb = child.geometry.boundingBox;
              const dx = Math.max(1e-5, bb.max.x - bb.min.x);
              const dy = Math.max(1e-5, bb.max.y - bb.min.y);
              const uvs = new Float32Array(posAttr.count * 2);
              for (let k = 0; k < posAttr.count; k++) {
                uvs[k * 2] = (posAttr.getX(k) - bb.min.x) / dx;
                uvs[k * 2 + 1] = (posAttr.getY(k) - bb.min.y) / dy;
              }
              child.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
            }
            phoneScreenMat = new THREE.MeshBasicMaterial({
              map: phoneScreens[0].tex,
              toneMapped: false,
              side: THREE.DoubleSide,
            });
            child.material = phoneScreenMat;
          } else if (matName === 'glass') {
            child.material = new THREE.MeshPhysicalMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.04,
              roughness: 0.06,
              metalness: 0.0,
              envMapIntensity: 0.35,
              depthWrite: false,
            });
          } else if (child.material) {
            if (child.material.isMeshStandardMaterial) {
              child.material.envMapIntensity = 1.65;
            }
            child.material.needsUpdate = true;
          }
        }
      });

      if (!phoneScreenMat) {
        phoneScreenMat = new THREE.MeshBasicMaterial({ map: phoneScreens[0].tex, toneMapped: false });
        const fallbackScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 4.25), phoneScreenMat);
        fallbackScreen.position.z = 0.14;
        phonePivot.add(fallbackScreen);
      }

      phonePivot.add(model);
    }
  );

  // Contact Footer 3D Card Orbit
  let contactEngine = null;
  if (contactCanvas) {
    const cRenderer = new THREE.WebGLRenderer({ canvas: contactCanvas, alpha: true, antialias: true });
    cRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    cRenderer.setClearColor(0x000000, 0);
    const cScene = new THREE.Scene();
    const cCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    cCamera.position.set(0, 0, 10);
    const cGroup = new THREE.Group();
    cScene.add(cGroup);
    const cCards = [];
    for (let i = 0; i < 12; i++) {
      const tex = posterTextures[i % posterTextures.length];
      const mat = new THREE.ShaderMaterial({
        vertexShader: CARD_VERTEX,
        fragmentShader: CARD_FRAGMENT,
        transparent: true,
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: tex },
          uOpacity: { value: 1 },
          uDispersion: { value: 0.35 },
          uRadius: { value: 0.05 },
          uAspect: { value: 1.333 },
          uTexAspect: { value: 1.0 },
        },
      });
      const m = new THREE.Mesh(cardGeo, mat);
      cGroup.add(m);
      cCards.push({ mesh: m, mat, tex });
    }
    contactEngine = { cRenderer, cScene, cCamera, cGroup, cCards };
  }

  function getWorldSizeAtZ(z = 0) {
    const dist = camera.position.z - z;
    const vFov = (camera.fov * Math.PI) / 180;
    const height = 2 * Math.tan(vFov / 2) * dist;
    const width = height * camera.aspect;
    return { width, height };
  }

  function screenCenterToWorld(cx, cy, z = 0) {
    const { width, height } = getWorldSizeAtZ(z);
    const nx = cx / window.innerWidth - 0.5;
    const ny = -(cy / window.innerHeight - 0.5);
    return { x: nx * width, y: ny * height };
  }

  const state = {
    sceneName: 'hero',
    sceneProgress: 0,
    globalProgress: 0,
    categoryIndex: 0,
    categoryFloat: 0,
    customStep: 0,
    customSwatch: 0,
    customZoomed: false,
    distortionMode: 1,
    distortionAmount: 2.16,
    agentsStage: 0,
    exportRatio: '16:9',
    exportPartner: 0,
    panelRect: null,
    agentsRect: null,
    exportRect: null,
  };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    if (contactEngine && contactCanvas) {
      const rect = contactCanvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        contactEngine.cRenderer.setSize(rect.width, rect.height, false);
        contactEngine.cCamera.aspect = rect.width / rect.height;
        contactEngine.cCamera.updateProjectionMatrix();
      }
    }
  }
  resize();
  window.addEventListener('resize', resize);

  const SWATCH_COLORS = [
    new THREE.Color('#121217'),
    new THREE.Color('#ebe7df'),
    new THREE.Color('#7b4dff'),
    new THREE.Color('#1b2e22'),
  ];
  const currentBgColor = new THREE.Color('#121217');
  const smoothExportBox = { left: 0, top: 0, width: 420, height: 240, init: false };
  let lastTime = performance.now() * 0.001;

  function update(timeSec) {
    const dt = Math.min(0.05, Math.max(0.001, timeSec - lastTime));
    lastTime = timeSec;
    const t = timeSec;

    const pk = 1 - Math.exp(-dt * 5.0);
    pointer.x += (pointer.tx - pointer.x) * pk;
    pointer.y += (pointer.ty - pointer.y) * pk;

    camera.position.x = pointer.x * 0.24;
    camera.position.y = -pointer.y * 0.16;
    camera.lookAt(0, 0, 0);

    const { width: worldW, height: worldH } = getWorldSizeAtZ(0);
    const isTablet = window.innerWidth <= 1024;
    const isMobile = window.innerWidth <= 640;
    const s = state.sceneName;
    const p = state.sceneProgress;

    const showCards = ['hero', 'library', 'categories', 'shortcut'].includes(s);
    cardGroup.visible = showCards;
    frameMesh.visible = ['customization', 'agents'].includes(s) && !(s === 'customization' && state.customZoomed);
    customGroup.visible = s === 'customization' && state.customZoomed;
    phonePivot.visible = s === 'devices';
    exportBgMesh.visible = s === 'export';

    const cardRate = 1 - Math.exp(-dt * (s === 'hero' ? 10 : 8.5));

    if (showCards) {
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        c.mesh.visible = true;
        c.mat.uniforms.uTexAspect.value = c.tex.userData.aspect || 1.0;

        if (s === 'hero') {
          const hs = heroSeeds[i];
          const a = hs.angle + t * hs.speed + p * 2.2;
          const heroSpread = isMobile ? worldW / 8.8 : worldW / 12.5;
          c.targetPos.set(
            Math.cos(a) * hs.radius * heroSpread,
            hs.y * (isMobile ? 0.82 : 1) + Math.sin(t * 0.4 + i) * 0.35 + p * 2.2,
            hs.z + Math.sin(a * 0.7) * 1.4
          );
          c.targetRot.set(
            Math.sin(t * 0.35 + i) * 0.24,
            Math.sin(a * 0.65 + hs.tilt) * 0.42,
            Math.cos(t * 0.3 + i) * 0.18
          );
          c.targetScale = (isMobile ? 0.56 : 0.84) + (i % 3) * (isMobile ? 0.08 : 0.12);
          c.targetOpacity = 1.0 - Math.max(0, (p - 0.78) * 4.5);
          c.targetDisp = 0.36 + Math.abs(Math.sin(a)) * 0.32;
        } else if (s === 'library') {
          // Seamless 3 cols x 6 rows vertical waterfall (zero empty diagonal holes!)
          const cols = 3;
          const rows = 6;
          const col = i % cols;
          const row = Math.floor(i / cols);
          const spacingY = isMobile ? 1.55 : 1.95;
          const spanY = rows * spacingY;
          const travel = t * 0.55 + p * 6.0;
          const rawY = ((row * spacingY + travel) % spanY + spanY) % spanY - spanY * 0.5;
          const baseX = isMobile
            ? (col - 1.0) * 1.42
            : isTablet
            ? (col - 1.0) * 1.85
            : -worldW * 0.20 + (col - 1.0) * 1.72;
          const baseY = isMobile ? worldH * 0.22 + rawY : isTablet ? worldH * 0.14 + rawY : rawY;
          c.targetPos.set(baseX + rawY * 0.14, baseY, -0.8 + col * 0.18);
          c.targetRot.set(-0.24, 0.22, -0.26);
          c.targetScale = isMobile ? 0.72 : isTablet ? 0.98 : 1.08;
          c.targetOpacity = 1.0;
          c.targetDisp = 0.14;
        } else if (s === 'categories') {
          const cat = Math.max(0, Math.min(6, state.categoryFloat));
          const idxA = Math.floor(cat);
          const idxB = Math.min(6, idxA + 1);
          const blend = cat - idxA;
          const smoothBlend = blend * blend * (3 - 2 * blend);

          const count = 16;
          if (i >= count) {
            c.mesh.visible = false;
            continue;
          }

          const poseA = getCategoryPose(idxA, i, count, t);
          const poseB = getCategoryPose(idxB, i, count, t);
          const fieldX = isMobile ? 0 : isTablet ? worldW * 0.22 : worldW * 0.19;
          const fieldY = isMobile ? worldH * 0.18 : isTablet ? 0 : 0.04;
          const mobScale = isMobile ? 0.52 : 1;

          const [pA, sA] = CATEGORY_SPOTLIGHT[idxA];
          const [pB, sB] = CATEGORY_SPOTLIGHT[idxB];
          const primaryW = (i === pA ? (1 - smoothBlend) : 0) + (i === pB ? smoothBlend : 0);
          const secondaryW = (i === sA ? (1 - smoothBlend) : 0) + (i === sB ? smoothBlend : 0);
          const spotlightW = Math.min(1, primaryW + secondaryW);

          const baseX = fieldX + THREE.MathUtils.lerp(poseA.x, poseB.x, smoothBlend) * mobScale;
          const baseY = fieldY + THREE.MathUtils.lerp(poseA.y, poseB.y, smoothBlend) * mobScale;
          const baseZ = THREE.MathUtils.lerp(poseA.z, poseB.z, smoothBlend) - 1.15 * (1 - spotlightW);
          const baseSc = THREE.MathUtils.lerp(poseA.sc, poseB.sc, smoothBlend) * mobScale * (1 - 0.22 * (1 - spotlightW));

          const targetPriX = isMobile ? -0.22 : fieldX - (isTablet ? 0.25 : 0.35);
          const targetPriY = (isMobile ? fieldY : 0.08) + Math.sin(t * 0.8) * 0.05;
          const targetPriZ = isMobile ? 2.1 : 2.65;
          const targetPriSc = isMobile ? 0.96 : isTablet ? 1.56 : 1.88;

          const targetSecX = isMobile ? 0.82 : fieldX + (isTablet ? 1.35 : 1.85);
          const targetSecY = (isMobile ? fieldY - 0.16 : -0.45) + Math.cos(t * 0.7) * 0.05;
          const targetSecZ = isMobile ? 1.1 : 1.45;
          const targetSecSc = isMobile ? 0.62 : isTablet ? 0.96 : 1.14;

          const fx = primaryW > 0.01 ? targetPriX : secondaryW > 0.01 ? targetSecX : baseX;
          const fy = primaryW > 0.01 ? targetPriY : secondaryW > 0.01 ? targetSecY : baseY;
          const fz = primaryW > 0.01 ? targetPriZ : secondaryW > 0.01 ? targetSecZ : baseZ;
          const fSc = primaryW > 0.01
            ? THREE.MathUtils.lerp(baseSc, targetPriSc, primaryW)
            : secondaryW > 0.01
            ? THREE.MathUtils.lerp(baseSc, targetSecSc, secondaryW)
            : baseSc;

          c.targetPos.set(
            THREE.MathUtils.lerp(baseX, fx, spotlightW),
            THREE.MathUtils.lerp(baseY, fy, spotlightW),
            THREE.MathUtils.lerp(baseZ, fz, spotlightW)
          );
          c.targetRot.set(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(poseA.rx, poseB.rx, smoothBlend), 0.04, spotlightW),
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(poseA.ry, poseB.ry, smoothBlend), -0.14 + Math.sin(t * 0.65) * 0.07, spotlightW),
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(poseA.rz, poseB.rz, smoothBlend), 0, spotlightW)
          );
          c.targetScale = fSc;
          c.targetOpacity = spotlightW > 0.15 ? 1.0 : 0.56;
          c.targetDisp = THREE.MathUtils.lerp(0.24, 0.04, spotlightW);
        } else if (s === 'shortcut') {
          if (i >= 9) {
            c.mesh.visible = false;
            continue;
          }
          const spread = i - 4;
          const fan = 0.075 + p * 0.065;
          c.targetPos.set(spread * (isMobile ? 0.05 : 0.08), spread * 0.02, i * 0.06);
          c.targetRot.set(0, 0, -spread * fan + Math.sin(t * 0.5 + i * 0.2) * 0.03);
          c.targetScale = isMobile ? 0.86 : isTablet ? 1.25 : 1.45;
          c.targetOpacity = 1;
          c.targetDisp = 0.05;
        } else if (s === 'export') {
          const count = 16;
          if (i >= count) {
            c.mesh.visible = false;
            continue;
          }
          const box = state.exportRect;
          if (box && box.width > 10) {
            if (!smoothExportBox.init) {
              Object.assign(smoothExportBox, box, { init: true });
            } else {
              const ek = 1 - Math.exp(-dt * 10);
              smoothExportBox.left += (box.left - smoothExportBox.left) * ek;
              smoothExportBox.top += (box.top - smoothExportBox.top) * ek;
              smoothExportBox.width += (box.width - smoothExportBox.width) * ek;
              smoothExportBox.height += (box.height - smoothExportBox.height) * ek;
            }
          }
          const wc = screenCenterToWorld(
            smoothExportBox.left + smoothExportBox.width / 2,
            smoothExportBox.top + smoothExportBox.height / 2,
            0
          );
          const pxToWorld = worldW / window.innerWidth;
          const bw = smoothExportBox.width * pxToWorld;
          const bh = smoothExportBox.height * pxToWorld;

          const ang = (i / count) * Math.PI * 2 + t * 0.45;
          const radX = Math.min(bw * 0.36, bh * 0.62);
          const radZ = radX * 0.72;
          c.targetPos.set(
            wc.x + Math.cos(ang) * radX,
            wc.y + Math.sin(ang) * radX * 0.32,
            0.3 + Math.sin(ang) * radZ
          );
          c.targetRot.set(0.32, Math.sin(ang) * 0.55, 0.12);
          c.targetScale = Math.min(bw, bh) * 0.25;
          c.targetOpacity = 1;
          c.targetDisp = 0.05;
        }

        c.mesh.position.lerp(c.targetPos, cardRate);
        c.mesh.rotation.x += (c.targetRot.x - c.mesh.rotation.x) * cardRate;
        c.mesh.rotation.y += (c.targetRot.y - c.mesh.rotation.y) * cardRate;
        c.mesh.rotation.z += (c.targetRot.z - c.mesh.rotation.z) * cardRate;
        const sc = c.mesh.scale.x + (c.targetScale - c.mesh.scale.x) * cardRate;
        c.mesh.scale.setScalar(sc);
        c.mat.uniforms.uOpacity.value += (c.targetOpacity - c.mat.uniforms.uOpacity.value) * cardRate;
        c.mat.uniforms.uDispersion.value += (c.targetDisp - c.mat.uniforms.uDispersion.value) * cardRate;
      }
    }

    if (s === 'export') {
      const box = state.exportRect;
      if (box && box.width > 10) {
        if (!smoothExportBox.init) {
          Object.assign(smoothExportBox, box, { init: true });
        } else {
          const ek = 1 - Math.exp(-dt * 12);
          smoothExportBox.left += (box.left - smoothExportBox.left) * ek;
          smoothExportBox.top += (box.top - smoothExportBox.top) * ek;
          smoothExportBox.width += (box.width - smoothExportBox.width) * ek;
          smoothExportBox.height += (box.height - smoothExportBox.height) * ek;
        }
      }
      if (smoothExportBox.init) {
        const worldCenter = screenCenterToWorld(
          smoothExportBox.left + smoothExportBox.width / 2,
          smoothExportBox.top + smoothExportBox.height / 2,
          0
        );
        const pxToWorld = worldW / window.innerWidth;
        exportBgMesh.position.set(worldCenter.x, worldCenter.y, 0);
        exportBgMesh.scale.set(smoothExportBox.width * pxToWorld, smoothExportBox.height * pxToWorld, 1);
        const partnerTexMap = [showcaseTextures[7], showcaseTextures[6], showcaseTextures[5]];
        const partnerTex = partnerTexMap[state.exportPartner % 3] || showcaseTextures[7];
        exportBgMat.uniforms.uMap.value = partnerTex;
        exportBgMat.uniforms.uOpacity.value = 1;
        exportBgMat.uniforms.uAspect.value = smoothExportBox.height / Math.max(1, smoothExportBox.width);
        exportBgMat.uniforms.uTexAspect.value = partnerTex.userData.aspect || 1.45;
        exportBgMat.uniforms.uRadius.value = 0.04;
        exportBgMat.uniforms.uBgMix.value = 0.02;
      }
    }

    // Properly proportioned showcase frames (never window-stretched!)
    if (frameMesh.visible) {
      frameMat.uniforms.uTime.value = t;
      let rect = null;
      let activeTex = showcaseTextures[0];

      if (s === 'customization' && state.panelRect) {
        const pr = state.panelRect;
        const fh = Math.min(pr.height, pr.width * 0.74);
        rect = {
          left: pr.left,
          top: pr.top + (pr.height - fh) / 2,
          width: pr.width,
          height: fh,
        };
        const stIdx = Math.max(0, Math.min(3, state.customStep));
        activeTex = processScreens[stIdx]?.tex || showcaseTextures[0];
        frameMat.uniforms.uMode.value = 0;
        frameMat.uniforms.uAmount.value = 0;
        frameMat.uniforms.uBgColor.value.set('#14121d');
        frameMat.uniforms.uBgMix.value = 0.04;
      } else if (s === 'agents' && state.agentsRect) {
        const ar = state.agentsRect;
        const ratio = 1.5;
        let fw = ar.width;
        let fh = fw / ratio;
        if (fh > ar.height) {
          fh = ar.height;
          fw = fh * ratio;
        }
        rect = {
          left: ar.left + (ar.width - fw) / 2,
          top: ar.top + (ar.height - fh) / 2,
          width: fw,
          height: fh,
        };
        const rmIdx = Math.min(3, Math.floor(Math.max(0, Math.min(0.999, state.agentsStage)) * 4));
        activeTex = roadmapScreens[rmIdx]?.tex || showcaseTextures[7];
        frameMat.uniforms.uMode.value = 0;
        frameMat.uniforms.uAmount.value = 0;
        frameMat.uniforms.uBgColor.value.set('#14121d');
        frameMat.uniforms.uBgMix.value = 0.02;
      }

      frameMat.uniforms.uMap.value = activeTex;
      frameMat.uniforms.uTexAspect.value = activeTex.userData.aspect || 1.45;

      if (rect && rect.width > 10) {
        const wc = screenCenterToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2, 0);
        const pxToWorld = worldW / window.innerWidth;
        const fk = 1 - Math.exp(-dt * 14);
        frameMesh.position.x += (wc.x - frameMesh.position.x) * fk;
        frameMesh.position.y += (wc.y - frameMesh.position.y) * fk;
        frameMesh.scale.x += (rect.width * pxToWorld - frameMesh.scale.x) * fk;
        frameMesh.scale.y += (rect.height * pxToWorld - frameMesh.scale.y) * fk;
        if (frameMesh.scale.x < 0.01) frameMesh.scale.set(rect.width * pxToWorld, rect.height * pxToWorld, 1);
        frameMat.uniforms.uAspect.value = rect.height / rect.width;
        frameMat.uniforms.uOpacity.value = 1;
      }
    }

    if (customGroup.visible && state.panelRect) {
      const r = state.panelRect;
      const wc = screenCenterToWorld(r.left + r.width / 2, r.top + r.height / 2, 0);
      const pxToWorld = worldW / window.innerWidth;
      const pw = r.width * pxToWorld;
      const ph = r.height * pxToWorld;
      customGroup.position.set(wc.x, wc.y, 0);
      customOuterMesh.scale.set(pw, ph, 1);
      customOuterMat.uniforms.uAspect.value = ph / Math.max(0.01, pw);

      const innerW = pw * 0.56;
      const innerH = ph * 0.62;
      customInnerMesh.scale.set(innerW, innerH, 1);
      customInnerMesh.position.y = ph * 0.06;
      customInnerMat.uniforms.uAspect.value = innerH / Math.max(0.01, innerW);

      const targetColor = SWATCH_COLORS[state.customSwatch] || SWATCH_COLORS[0];
      currentBgColor.lerp(targetColor, 1 - Math.exp(-dt * 8));
      customInnerMat.uniforms.uColor.value.copy(currentBgColor);

      for (let i = 0; i < customCards.length; i++) {
        const cc = customCards[i];
        cc.mat.uniforms.uTexAspect.value = cc.tex.userData.aspect || 1.0;
        const loop = ((i / customCards.length + t * 0.075) % 1) - 0.5;
        const x = loop * innerW * 1.95;
        const maxVisX = innerW * 0.34;
        cc.mesh.visible = Math.abs(x) < maxVisX;
        cc.mesh.position.set(x, ph * 0.10, 0.03 + i * 0.002);
        const cardW = Math.min(innerW * 0.32, innerH * 0.44);
        cc.mesh.scale.set(cardW, cardW, 1);
        const safeHalf = innerW * 0.18;
        const inBounds = Math.abs(x) < safeHalf ? 1 : Math.max(0, 1 - (Math.abs(x) - safeHalf) / (maxVisX - safeHalf));
        cc.mat.uniforms.uOpacity.value = inBounds;
      }
    }

    if (phonePivot.visible) {
      phonePivot.position.set(0, isMobile ? 0.16 : isTablet ? 0.05 : -0.1, 0);
      const targetRotY = -0.32 + p * 1.55 + Math.sin(t * 0.6) * 0.12 + pointer.x * 0.18;
      const targetRotX = 0.06 * Math.sin(t * 0.5) - pointer.y * 0.12;
      const phk = 1 - Math.exp(-dt * 8);
      phonePivot.rotation.x += (targetRotX - phonePivot.rotation.x) * phk;
      phonePivot.rotation.y += (targetRotY - phonePivot.rotation.y) * phk;
      phonePivot.rotation.z = -0.04;
      const phScale = isMobile ? 0.68 : isTablet ? 0.86 : 1.02;
      phonePivot.scale.setScalar(phScale);

      if (phoneScreenMat) {
        const idx = p < 0.35 ? 0 : p < 0.7 ? 1 : 2;
        if (phoneScreenMat.map !== phoneScreens[idx].tex) {
          phoneScreenMat.map = phoneScreens[idx].tex;
          phoneScreenMat.needsUpdate = true;
        }
      }
    }

    renderer.render(scene, camera);

    if (contactEngine) {
      const { cRenderer, cScene, cCamera, cCards } = contactEngine;
      const cw = contactCanvas.clientWidth;
      if (cw > 0) {
        const cWorldW = 2 * Math.tan((42 * Math.PI) / 360) * 10 * cCamera.aspect;
        const rad = Math.min(cWorldW * 0.34, 4.2);
        for (let i = 0; i < cCards.length; i++) {
          const ang = (i / cCards.length) * Math.PI * 2 + t * 0.22;
          const entry = cCards[i];
          entry.mat.uniforms.uTexAspect.value = entry.tex.userData.aspect || 1.0;
          entry.mesh.position.set(Math.cos(ang) * rad, Math.sin(ang) * 2.15, Math.sin(ang) * 2.1 - 1.2);
          entry.mesh.rotation.set(0.26 * Math.sin(ang), 0.34 * Math.cos(ang), 0.20 * Math.sin(ang * 2));
          entry.mesh.scale.setScalar(0.95);
        }
        cRenderer.render(cScene, cCamera);
      }
    }
  }

  return { state, update, resize };
}

export function initLogoCarousel(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const size = canvas.width;

  const badgeImg = new Image();
  badgeImg.src = './assets/logo-domofone-tight.png';

  function draw(t) {
    ctx.clearRect(0, 0, size, size);
    const r = size * 0.235;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, r);
    ctx.clip();

    const grd = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.1, size * 0.5, size * 0.5, size * 0.75);
    grd.addColorStop(0, '#2a1858');
    grd.addColorStop(1, '#14121d');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, size, size);

    if (badgeImg.complete && badgeImg.naturalWidth > 0) {
      const pulse = 1 + Math.sin(t * 2.2) * 0.035;
      const w = size * 0.78 * pulse;
      const h = (w * badgeImg.naturalHeight) / Math.max(1, badgeImg.naturalWidth);
      ctx.drawImage(badgeImg, (size - w) / 2, (size - h) / 2, w, h);
    }
    ctx.restore();
  }

  let raf;
  const loop = (now) => {
    draw(now * 0.001);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
