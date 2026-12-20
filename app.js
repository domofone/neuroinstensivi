import { createStoryEngine, initLogoCarousel } from './scene.js?v=18';

// ---------- 1. Preloader ----------
function runPreloader() {
  const loader = document.querySelector('.app-loader');
  const countEl = document.querySelector('.app-loader__count');
  if (!loader || !countEl) {
    document.documentElement.classList.remove('is-loading');
    return;
  }

  let start = null;
  const duration = 720;
  function tick(ts) {
    if (!start) start = ts;
    const t = Math.min(1, (ts - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const val = Math.round(eased * 100);
    loader.setAttribute('aria-valuenow', String(val));
    countEl.innerHTML = String(val)
      .split('')
      .map((d) => `<span class="app-loader__digit">${d}</span>`)
      .join('');

    if (t < 1) {
      requestAnimationFrame(tick);
    } else {
      loader.classList.add('is-fading');
      document.documentElement.classList.remove('is-loading');
      setTimeout(() => {
        loader.classList.add('is-done');
      }, 360);
    }
  }
  requestAnimationFrame(tick);
}

// ---------- 2. Rolling Character Links ----------
function initRollingLinks() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  document.querySelectorAll('.app-link--roll').forEach((link) => {
    const wordsEl = link.querySelector('.app-link__words');
    const textEl = link.querySelector('.app-link__text');
    if (!wordsEl || !textEl || wordsEl.classList.contains('is-set')) return;

    const text = textEl.textContent || '';
    const cs = getComputedStyle(link);
    const fontSize = parseFloat(cs.fontSize) || 15;
    ctx.font = `${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`;

    const lines = document.createElement('span');
    lines.className = 'app-link__lines';
    lines.setAttribute('aria-hidden', 'true');
    lines.setAttribute('data-v-50f980ac', '');

    const line1 = document.createElement('span');
    line1.className = 'app-link__line';
    line1.setAttribute('data-v-50f980ac', '');
    const line2 = document.createElement('span');
    line2.className = 'app-link__line';
    line2.setAttribute('data-v-50f980ac', '');

    let accEm = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const w = ctx.measureText(ch).width / fontSize;

      const s1 = document.createElement('span');
      s1.className = 'app-link__char';
      s1.setAttribute('data-v-50f980ac', '');
      s1.dataset.char = ch;
      s1.style.left = `${accEm.toFixed(4)}em`;
      s1.style.transformOrigin = '50% 100%';
      s1.style.transform = 'translate(0px, 0px)';
      s1.style.transitionDelay = `${i * 12}ms`;

      const s2 = document.createElement('span');
      s2.className = 'app-link__char';
      s2.setAttribute('data-v-50f980ac', '');
      s2.dataset.char = ch;
      s2.style.left = `${accEm.toFixed(4)}em`;
      s2.style.transformOrigin = '50% 0%';
      s2.style.transform = 'translate(0%, 135%) scale(1, 1.3)';
      s2.style.transitionDelay = `${i * 12}ms`;

      line1.appendChild(s1);
      line2.appendChild(s2);
      accEm += w;
    }

    lines.appendChild(line1);
    lines.appendChild(line2);
    wordsEl.appendChild(lines);
    wordsEl.classList.add('is-set');
  });
}

// ---------- 3. Segmented Switch Helper ----------
function updateSwitch(switchEl, activeIndex) {
  if (!switchEl) return;
  const pill = switchEl.querySelector('.app-switch__pill');
  const light = switchEl.querySelector('.app-switch__light');
  const options = Array.from(switchEl.querySelectorAll('.app-switch__dark .app-switch__option'));
  const target = options[activeIndex];
  if (!pill || !light || !target) return;

  options.forEach((opt, idx) => {
    const isSel = idx === activeIndex;
    opt.setAttribute('aria-checked', String(isSel));
    if (opt.tagName === 'BUTTON') {
      opt.setAttribute('tabindex', isSel ? '0' : '-1');
    }
  });

  const pad = switchEl.classList.contains('app-switch--l') ? 6 : 4;
  const left = target.offsetLeft;
  const width = target.offsetWidth;
  const totalW = switchEl.offsetWidth;
  const right = Math.max(pad, totalW - left - width);

  pill.style.left = `${left}px`;
  pill.style.width = `${width}px`;
  light.style.clipPath = `inset(${pad}px ${right}px ${pad}px ${left}px round 999px)`;
}

// ---------- 4. Canvas Rulers ----------
function drawRulerCanvas(canvas, progress = 0, ticksCount = 48, highlightCenter = false) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const count = ticksCount;
  for (let i = 0; i <= count; i++) {
    const norm = i / count;
    const y = norm * (h - 4 * dpr) + 2 * dpr;
    const isMajor = i % 5 === 0;
    const dist = Math.abs(norm - progress);
    const active = Math.max(0, 1 - dist * 12);

    const baseLen = isMajor ? w * 0.62 : w * 0.34;
    const len = highlightCenter ? baseLen + active * (w * 0.35) : baseLen + active * (w * 0.28);
    ctx.strokeStyle = active > 0.25 ? `rgba(29, 29, 31, ${0.35 + active * 0.65})` : 'rgba(29, 29, 31, 0.22)';
    ctx.lineWidth = Math.max(1, dpr * (active > 0.35 ? 1.4 : 1));
    ctx.beginPath();
    ctx.moveTo(w - len, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

// ---------- 5. Mobile Menu ----------
function initMobileMenu() {
  const btn = document.querySelector('.app-menu-button');
  const menu = document.querySelector('.app-menu');
  const scrim = document.querySelector('.app-menu__scrim');
  if (!btn || !menu) return;

  function setOpen(open) {
    btn.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
    const bars = btn.querySelectorAll('.app-menu-button__bar');
    if (bars.length === 2) {
      bars[0].style.transform = open ? 'translateY(0.1875rem) rotate(45deg)' : '';
      bars[1].style.transform = open ? 'translateY(-0.1875rem) rotate(-45deg)' : '';
    }
  }

  btn.addEventListener('click', () => {
    const isOpen = btn.getAttribute('aria-expanded') === 'true';
    setOpen(!isOpen);
  });

  if (scrim) scrim.addEventListener('click', () => setOpen(false));
  menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setOpen(false);
  });
}

// ---------- 6. Cookie Consent ----------
function initCookieConsent() {
  const root = document.querySelector('.app-consent');
  if (!root) return;
  const skin = root.querySelector('.app-consent__skin');
  const bar = root.querySelector('.app-consent__bar');
  const panel = root.querySelector('.app-consent__panel');
  const toggleSwitch = root.querySelector('[data-consent-switch]');
  const footerBtn = document.querySelector('[data-open-cookie-settings]');

  let mode = localStorage.getItem('domofone_demo_consent') ? 'hidden' : 'bar';
  let analyticsOn = localStorage.getItem('domofone_demo_consent') === 'all';

  function syncSkin(targetEl) {
    if (!skin || !targetEl || mode === 'hidden') {
      if (skin) skin.style.opacity = '0';
      return;
    }
    const r = targetEl.getBoundingClientRect();
    skin.style.opacity = '1';
    skin.style.width = `${r.width}px`;
    skin.style.height = `${r.height}px`;
    skin.style.transform = `translate(${r.left}px, ${r.top}px)`;
    skin.style.borderRadius = mode === 'bar' ? '999px' : '1.25rem';
  }

  function renderConsent() {
    if (mode === 'bar') {
      bar.classList.add('is-visible');
      bar.removeAttribute('inert');
      panel.classList.remove('is-visible');
      panel.setAttribute('inert', '');
      requestAnimationFrame(() => syncSkin(bar));
    } else if (mode === 'panel') {
      bar.classList.remove('is-visible');
      bar.setAttribute('inert', '');
      panel.classList.add('is-visible');
      panel.removeAttribute('inert');
      requestAnimationFrame(() => syncSkin(panel));
    } else {
      bar.classList.remove('is-visible');
      bar.setAttribute('inert', '');
      panel.classList.remove('is-visible');
      panel.setAttribute('inert', '');
      syncSkin(null);
    }

    if (toggleSwitch) {
      toggleSwitch.classList.toggle('is-on', analyticsOn);
      toggleSwitch.setAttribute('aria-checked', String(analyticsOn));
    }
  }

  root.querySelector('[data-consent-manage]')?.addEventListener('click', () => {
    mode = 'panel';
    renderConsent();
  });
  root.querySelector('[data-consent-hide]')?.addEventListener('click', () => {
    mode = localStorage.getItem('domofone_demo_consent') ? 'hidden' : 'bar';
    renderConsent();
  });
  root.querySelectorAll('[data-consent-accept]').forEach((b) =>
    b.addEventListener('click', () => {
      analyticsOn = true;
      localStorage.setItem('domofone_demo_consent', 'all');
      mode = 'hidden';
      renderConsent();
    })
  );
  root.querySelectorAll('[data-consent-reject]').forEach((b) =>
    b.addEventListener('click', () => {
      analyticsOn = false;
      localStorage.setItem('domofone_demo_consent', 'necessary');
      mode = 'hidden';
      renderConsent();
    })
  );
  root.querySelector('[data-consent-save]')?.addEventListener('click', () => {
    localStorage.setItem('domofone_demo_consent', analyticsOn ? 'all' : 'necessary');
    mode = 'hidden';
    renderConsent();
  });
  toggleSwitch?.addEventListener('click', () => {
    analyticsOn = !analyticsOn;
    renderConsent();
  });
  root.querySelectorAll('[data-consent-toggle-list]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('aria-controls'));
      if (!target) return;
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      btn.textContent = open ? 'Показать детали' : 'Скрыть детали';
      if (open) target.setAttribute('inert', '');
      else target.removeAttribute('inert');
      setTimeout(() => syncSkin(panel), 380);
    });
  });

  footerBtn?.addEventListener('click', () => {
    mode = 'panel';
    renderConsent();
  });

  window.addEventListener('resize', () => {
    if (mode === 'bar') syncSkin(bar);
    else if (mode === 'panel') syncSkin(panel);
  });

  renderConsent();
}

// ---------- 7. Participation Program Switch ----------
function initPricing() {
  const switchEl = document.querySelector('[data-billing-switch]');
  const proPrice = document.querySelector('[data-pro-price]');
  const proUnit = document.querySelector('[data-pro-unit]');
  const proNote = document.querySelector('[data-pro-note]');
  if (!switchEl || !proPrice || !proNote) return;

  let isMain2027 = true;

  function applyProgram(main2027) {
    isMain2027 = main2027;
    updateSwitch(switchEl, main2027 ? 1 : 0);

    const hundreds = proPrice.querySelector('[data-digit="hundreds"]');
    const tens = proPrice.querySelector('[data-digit="tens"]');
    const ones = proPrice.querySelector('[data-digit="ones"]');
    const onesWrap = proPrice.querySelector('[data-digit-wrap="ones"]');

    if (main2027) {
      // ~150 человек
      if (hundreds) hundreds.style.transform = 'translateY(-1em)';
      if (tens) tens.style.transform = 'translateY(-5em)';
      if (ones) ones.style.transform = 'translateY(0em)';
      if (onesWrap) {
        onesWrap.classList.remove('is-gone');
        onesWrap.style.width = '';
      }
      if (proUnit) proUnit.textContent = 'человек';
    } else {
      // Межсезонье: 2026 -> 04 трека
      if (hundreds) hundreds.style.transform = 'translateY(0em)';
      if (tens) tens.style.transform = 'translateY(-4em)';
      if (ones) ones.style.transform = 'translateY(0em)';
      if (onesWrap) {
        onesWrap.classList.add('is-gone');
      }
      if (proUnit) proUnit.textContent = 'трека';
    }

    const line = proNote.querySelector('.text-roll__line');
    if (line) {
      line.style.opacity = '0';
      setTimeout(() => {
        line.textContent = main2027
          ? 'Июль 2027 · охват летнего потока (~150 чел.)'
          : 'Декабрь 2026 – март 2027 · Межсезонье';
        line.style.opacity = '1';
      }, 150);
    }
  }

  switchEl.querySelectorAll('.app-switch__dark .app-switch__option').forEach((btn, idx) => {
    btn.addEventListener('click', () => applyProgram(idx === 1));
  });

  requestAnimationFrame(() => applyProgram(true));
  window.addEventListener('resize', () => updateSwitch(switchEl, isMain2027 ? 1 : 0));
}

// ---------- 8. Lenis-like Smooth Scroll Controller ----------
function createSmoothScroller() {
  let targetY = window.scrollY;
  let currentY = window.scrollY;
  let isWheeling = false;
  let programmaticTimer = null;

  const clampMax = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

  window.addEventListener(
    'wheel',
    (e) => {
      // Allow scrolling inside cookie dialog scroll area
      if (e.target.closest?.('[data-lenis-prevent]')) return;
      e.preventDefault();
      isWheeling = true;
      clearTimeout(programmaticTimer);
      targetY = Math.max(0, Math.min(clampMax(), targetY + e.deltaY));
    },
    { passive: false }
  );

  window.addEventListener('scroll', () => {
    if (!isWheeling) {
      targetY = window.scrollY;
    }
  });

  function scrollTo(y, instant = false) {
    targetY = Math.max(0, Math.min(clampMax(), y));
    if (instant) {
      isWheeling = false;
      currentY = targetY;
      window.scrollTo(0, currentY);
    } else {
      isWheeling = true;
    }
  }

  function step(dt) {
    const k = 1 - Math.exp(-dt * 9.5);
    if (isWheeling) {
      currentY += (targetY - currentY) * k;
      if (Math.abs(targetY - currentY) < 0.35) {
        currentY = targetY;
        isWheeling = false;
      }
      window.scrollTo(0, currentY);
    } else {
      currentY += (window.scrollY - currentY) * Math.min(1, 1 - Math.exp(-dt * 14));
      targetY = window.scrollY;
    }
    return currentY;
  }

  return { scrollTo, step, getCurrentY: () => currentY };
}

// ---------- 8b. Per-letter Kinetic Reveal Animation ----------
function splitTextIntoLetters(rootEl, maxChars = 90) {
  if (!rootEl || rootEl.dataset.charReady === '1') return;
  rootEl.dataset.charReady = '1';
  let idx = 0;

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      if (!text.trim()) return;
      const frag = document.createDocumentFragment();
      const parts = text.split(/(\s+)/);
      parts.forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) {
          frag.appendChild(document.createTextNode(part));
          return;
        }
        const wordSpan = document.createElement('span');
        wordSpan.className = 'char-word';
        for (const ch of part) {
          const clip = document.createElement('span');
          clip.className = 'char-clip';
          const glyph = document.createElement('span');
          glyph.className = 'char-glyph';
          glyph.textContent = ch;
          glyph.style.setProperty('--ci', String(Math.min(idx++, maxChars)));
          clip.appendChild(glyph);
          wordSpan.appendChild(clip);
        }
        frag.appendChild(wordSpan);
      });
      node.parentNode.replaceChild(frag, node);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const cls = node.className || '';
      if (typeof cls === 'string' && (cls.includes('marquee-size') || cls.includes('marquee-copy'))) {
        return;
      }
      Array.from(node.childNodes).forEach(walk);
    }
  }

  walk(rootEl);
}

function initLetterReveals() {
  const selectors = [
    '.hero__title',
    '.library__title',
    '.shortcut__title',
    '.customization__more',
    '.agents__title',
    '.devices__title',
    '.export__title',
    '.pricing__title',
    '.start__title',
  ];
  selectors.forEach((sel) => {
    const el = document.querySelector(sel);
    if (el) splitTextIntoLetters(el);
  });

  document.querySelectorAll('section').forEach((sec) => {
    const texts = sec.querySelectorAll('[data-reveal="text"]');
    texts.forEach((t, k) => {
      t.classList.add('is-text-reveal');
      t.style.setProperty('--ti', String(k));
    });
  });

  // Trigger pricing & contact sections when entering viewport
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-char-visible');
        }
      });
    },
    { threshold: 0.16 }
  );
  const pricingSec = document.querySelector('section.pricing');
  const startSec = document.querySelector('section.start');
  if (pricingSec) io.observe(pricingSec);
  if (startSec) io.observe(startSec);
}

// ---------- 9. Main Story Scroll & WebGL Orchestration ----------
function initApp() {
  runPreloader();
  initRollingLinks();
  initLetterReveals();
  initMobileMenu();
  initCookieConsent();
  initPricing();

  const scroller = createSmoothScroller();
  const storyCanvas = document.querySelector('.story-scene');
  const contactCanvas = document.querySelector('.start__scene');
  const engine = createStoryEngine(storyCanvas, contactCanvas);

  const logoCanvas = document.querySelector('.logo-carousel__canvas');
  initLogoCarousel(logoCanvas);

  const storyEl = document.querySelector('.story');
  const stageSections = {
    hero: document.querySelector('section.hero'),
    library: document.querySelector('section.library'),
    categories: document.querySelector('section.categories'),
    shortcut: document.querySelector('section.shortcut'),
    customization: document.querySelector('section.customization'),
    agents: document.querySelector('section.agents'),
    devices: document.querySelector('section.devices'),
    export: document.querySelector('section.export'),
  };

  const RANGES = [
    ['hero', 0.0, 0.08],
    ['library', 0.08, 0.18],
    ['categories', 0.18, 0.37],
    ['shortcut', 0.37, 0.45],
    ['customization', 0.45, 0.69],
    ['agents', 0.69, 0.83],
    ['devices', 0.83, 0.91],
    ['export', 0.91, 1.005],
  ];

  function scrollToStoryProgress(targetP) {
    if (!storyEl) return;
    const maxRoom = storyEl.offsetHeight - window.innerHeight;
    scroller.scrollTo(targetP * maxRoom);
  }

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (e) => {
      const id = link.getAttribute('href').slice(1);
      if (!id || id === 'top') {
        e.preventDefault();
        scroller.scrollTo(0);
        return;
      }
      if (id === 'library') {
        e.preventDefault();
        scrollToStoryProgress(0.11);
      } else if (id === 'how-it-works') {
        e.preventDefault();
        scrollToStoryProgress(0.48);
      } else if (id === 'mcp') {
        e.preventDefault();
        scrollToStoryProgress(0.74);
      } else {
        const target = document.getElementById(id);
        if (target) {
          e.preventDefault();
          const top = target.getBoundingClientRect().top + window.scrollY;
          scroller.scrollTo(top);
        }
      }
    });
  });

  // Categories interaction
  const catItems = Array.from(document.querySelectorAll('.categories__item'));
  const catArrow = document.querySelector('.categories__arrow');
  const catRuler = document.querySelector('.categories__ruler canvas');
  catItems.forEach((li, idx) => {
    li.querySelector('button')?.addEventListener('click', () => {
      const frac = idx / Math.max(1, catItems.length - 1);
      scrollToStoryProgress(0.19 + frac * 0.165);
    });
  });

  // Customization elements & interaction
  const customEl = stageSections.customization;
  const customPanel = customEl?.querySelector('.customization__panel');
  const customCanvasEl = customEl?.querySelector('.customization__canvas');
  const customWordsDark = customEl?.querySelector('.customization__words--dark');
  const customTimeline = customEl?.querySelector('.customization__timeline');
  const customTrack = customEl?.querySelector('.customization__track');
  const customClips = Array.from(customEl?.querySelectorAll('.customization__clip') || []);
  const customStepsWrap = customEl?.querySelector('.customization__steps');
  const customView = customEl?.querySelector('.customization__view');
  const customList = customEl?.querySelector('.customization__list');
  const customSteps = Array.from(customEl?.querySelectorAll('.customization__step') || []);
  const customSwatches = Array.from(customEl?.querySelectorAll('.customization__swatch') || []);
  const customRing = customEl?.querySelector('.customization__ring');
  const customMore = customEl?.querySelector('.customization__more');
  const customRuler = customEl?.querySelector('.customization__ruler canvas');

  let userSwatchOverride = null;
  customSteps.forEach((step, idx) => {
    step.querySelector('.customization__pick')?.addEventListener('click', () => {
      userSwatchOverride = null;
      const stepTargets = [0.46, 0.52, 0.585, 0.64];
      scrollToStoryProgress(stepTargets[idx] ?? 0.46);
    });
  });
  customSwatches.forEach((btn, idx) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      userSwatchOverride = idx;
      engine.state.customSwatch = idx;
      if (customRing) {
        customRing.style.transform = `translateX(calc(${idx} * (var(--swatch) + var(--swatch-gap))))`;
      }
    });
  });

  // Export / Offseason Partner Applications interaction
  const exportSwitches = {
    ratio: document.querySelector('[data-export-group="ratio"]'),
    partner: document.querySelector('[data-export-group="partner"]'),
  };
  const exportShapes = document.querySelector('.export__shapes');
  const exportFormats = document.querySelector('.export__formats');
  const exportFrame = document.querySelector('.export__frame');
  const exportTitleEl = document.querySelector('.export__title');
  const exportLowerEl = document.querySelector('.export__lower');
  const caseBadgeEl = document.querySelector('[data-case-badge]');
  const caseTrackEl = document.querySelector('[data-case-track]');
  const casePromptEl = document.querySelector('[data-case-prompt]');
  const exportPartnerPlaque = document.querySelector('[data-export-partner-plaque]');
  const exportPartnerLogo = document.querySelector('[data-export-partner-logo]');
  const exportPartnerName = document.querySelector('[data-export-partner-name]');

  const PARTNER_CASES = [
    {
      badge: 'Кейс партнёра · DomoFone',
      prompt: '«Медиакоммуникации. Как научить молодёжь создавать, а не потреблять. Предложите своё решение проблемы»',
      logo: './assets/logo-domofone-inverted.png',
      plaqueLabel: 'Партнёр кейса · DomoFone',
    },
    {
      badge: 'Кейс партнёра · «Твоё место»',
      prompt: '«Представьте, что коллекция «Домовята-хранители» готовится пополниться новым персонажем. Ваша команда должна придумать такого домовёнка, у которого есть собственный характер, история и важное дело.»',
      logo: './assets/logo-tvoe-mesto.png',
      plaqueLabel: 'Партнёр кейса · «Твоё место»',
    },
    {
      badge: 'Кейс партнёра · Черняховский молодёжный центр',
      prompt: '«Новое Добровольчество. Как современные технологии могут помочь молодёжи найти себя в волонтёрстве?»',
      logo: './assets/logo-cmc.png',
      plaqueLabel: 'Партнёр · Молодёжный центр',
    },
  ];

  const TRACK_NAMES = ['Видео и кино', 'Визуальные миры', 'Игры и интерактив', 'Дизайн и брендинг'];
  const RATIO_DIMS = {
    '16:9': [540, 304],
    '4:3': [440, 330],
    '1:1': [380, 380],
    '4:5': [340, 425],
  };
  let userExportRatioIdx = null;
  let userExportPartnerIdx = null;

  function renderExportCaseCard(trackIdx, partnerIdx) {
    const pCase = PARTNER_CASES[partnerIdx % PARTNER_CASES.length];
    const tName = TRACK_NAMES[trackIdx % TRACK_NAMES.length];
    if (caseBadgeEl) caseBadgeEl.textContent = pCase.badge;
    if (caseTrackEl) caseTrackEl.textContent = `Трек: ${tName}`;
    if (casePromptEl) casePromptEl.textContent = pCase.prompt;
    if (exportPartnerLogo) {
      exportPartnerLogo.src = pCase.logo;
      exportPartnerLogo.alt = pCase.plaqueLabel;
    }
    if (exportPartnerName) exportPartnerName.textContent = pCase.plaqueLabel;
    if (exportPartnerPlaque) exportPartnerPlaque.dataset.activePartner = String(partnerIdx % 3);
  }

  Object.entries(exportSwitches).forEach(([key, sw]) => {
    sw?.querySelectorAll('.app-switch__dark .app-switch__option').forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        if (key === 'ratio') userExportRatioIdx = idx;
        if (key === 'partner') userExportPartnerIdx = idx;
        updateSwitch(sw, idx);
        const rI = userExportRatioIdx ?? 0;
        const pI = userExportPartnerIdx ?? 0;
        renderExportCaseCard(rI, pI);
        engine.state.exportPartner = pI;
      });
    });
  });

  // Right Scroll Ruler scrubbing
  const scrollRulerEl = document.querySelector('.scroll-ruler');
  const scrollRulerCanvas = document.querySelector('.scroll-ruler__canvas');
  if (scrollRulerEl) {
    let dragging = false;
    const scrub = (clientY) => {
      const frac = Math.max(0, Math.min(1, clientY / window.innerHeight));
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      scroller.scrollTo(frac * maxScroll, true);
    };
    scrollRulerEl.addEventListener('pointerdown', (e) => {
      dragging = true;
      scrub(e.clientY);
    });
    window.addEventListener('pointermove', (e) => {
      if (dragging) scrub(e.clientY);
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
    });
  }

  // Agents / Architectural Roadmap elements
  const agentsEl = stageSections.agents;
  const agentsGrown = agentsEl?.querySelector('.agents__grown');
  const milestoneBtns = Array.from(agentsEl?.querySelectorAll('[data-milestone]') || []);
  let userMilestoneOverride = null;
  milestoneBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      userMilestoneOverride = idx;
      milestoneBtns.forEach((b, k) => b.classList.toggle('is-active', k === idx));
      engine.state.agentsStage = (idx + 0.5) / 4;
    });
  });
  const shortcutRide = document.querySelector('.shortcut__ride');

  // Smooth damped state values for ultra-fluid DOM motion
  let smoothArrowY = 0;
  let smoothCatShifts = catItems.map(() => 0);
  let smoothListY = 0;
  let smoothShortcutX = 0;
  let smoothRatioIdx = -1;
  let smoothPartnerIdx = -1;

  function syncDOMWithScroll(scrollY, dt) {
    const docMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const docProgress = Math.max(0, Math.min(1, scrollY / docMax));

    drawRulerCanvas(scrollRulerCanvas, docProgress, 96, false);

    if (!storyEl) return;
    const storyTop = storyEl.offsetTop;
    const storySpan = Math.max(1, storyEl.offsetHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, (scrollY - storyTop) / storySpan));

    let activeName = 'hero';
    let localP = 0;
    for (const [name, start, end] of RANGES) {
      if (p >= start && p <= end) {
        activeName = name;
        localP = Math.max(0, Math.min(1, (p - start) / (end - start)));
        break;
      }
    }
    if (p >= 1) {
      activeName = 'export';
      localP = 1;
    }

    engine.state.sceneName = activeName;
    engine.state.sceneProgress = localP;
    engine.state.globalProgress = p;

    // Keep section non-isolated so mix-blend-mode: difference works natively against WebGL canvas
    for (const [name, sec] of Object.entries(stageSections)) {
      if (!sec) continue;
      const isOn = name === activeName;
      sec.classList.toggle('is-on', isOn);
      sec.style.visibility = isOn ? 'visible' : 'hidden';
      sec.style.opacity = '';
    }

    const dk = 1 - Math.exp(-dt * 12);

    // Scene 3: Categories
    if (activeName === 'categories') {
      const f = localP * (catItems.length - 1);
      const activeIdx = Math.round(f);
      engine.state.categoryFloat = f;
      engine.state.categoryIndex = activeIdx;

      const maxShift = window.innerWidth <= 640 ? 40 : 92;
      catItems.forEach((li, idx) => {
        const dist = Math.abs(idx - f);
        li.style.opacity = String(Math.max(0.28, 1 - dist * 0.22));
        if (idx === activeIdx) li.setAttribute('aria-current', 'true');
        else li.removeAttribute('aria-current');
        const nameEl = li.querySelector('.categories__name');
        if (nameEl) {
          const targetShift = Math.max(0, 1 - dist) * maxShift;
          smoothCatShifts[idx] += (targetShift - smoothCatShifts[idx]) * dk;
          nameEl.style.transform = `translateX(${smoothCatShifts[idx].toFixed(1)}px)`;
          nameEl.style.display = 'inline-block';
        }
      });

      if (catArrow && catItems[activeIdx]) {
        const targetBtn = catItems[activeIdx];
        const rowsRect = catArrow.parentElement.getBoundingClientRect();
        const itemRect = targetBtn.getBoundingClientRect();
        const targetY = itemRect.top - rowsRect.top + itemRect.height * 0.12;
        smoothArrowY += (targetY - smoothArrowY) * dk;
        catArrow.style.transform = `translateY(${smoothArrowY.toFixed(1)}px)`;
        catArrow.style.visibility = 'visible';
      }
      drawRulerCanvas(catRuler, f / (catItems.length - 1), 44, true);
    }

    // Scene 4: Shortcut
    if (activeName === 'shortcut' && shortcutRide) {
      const span = window.innerWidth <= 640 ? window.innerWidth * 0.52 : Math.max(window.innerWidth * 0.85, 960);
      const targetX = (0.35 - localP * 0.78) * span;
      smoothShortcutX += (targetX - smoothShortcutX) * dk;
      shortcutRide.style.transform = `translateX(${smoothShortcutX.toFixed(1)}px)`;
    }

    // Scene 5: Customization
    if (activeName === 'customization' && customPanel) {
      const pRect = customPanel.getBoundingClientRect();
      engine.state.panelRect = pRect;

      const isClosing = localP >= 0.86;
      let stepIdx = 0;
      if (localP >= 0.25 && localP < 0.50) stepIdx = 1;
      else if (localP >= 0.50 && localP < 0.72) stepIdx = 2;
      else if (localP >= 0.72) stepIdx = 3;

      const isZoomed = stepIdx === 2 && !isClosing;
      engine.state.customZoomed = isZoomed;
      engine.state.customStep = stepIdx;

      if (customStepsWrap && customMore) {
        customStepsWrap.style.visibility = isClosing ? 'hidden' : 'visible';
        customStepsWrap.style.opacity = isClosing ? '0' : '1';
        customMore.style.visibility = isClosing ? 'visible' : 'hidden';
        customMore.style.opacity = isClosing ? '1' : '0';
        customMore.classList.toggle('is-char-visible', isClosing);
      }

      customSteps.forEach((st, idx) => {
        st.style.opacity = idx === stepIdx ? '1' : '0.38';
        if (idx === stepIdx) st.setAttribute('aria-current', 'true');
        else st.removeAttribute('aria-current');
      });

      const activeStepEl = customSteps[stepIdx];
      if (customList && activeStepEl && customView) {
        const viewH = customView.clientHeight || 420;
        const maxNeg = Math.min(0, viewH - customList.scrollHeight - 28);
        const idealY = (viewH - activeStepEl.offsetHeight) * 0.42 - activeStepEl.offsetTop;
        const targetListY = Math.max(maxNeg, Math.min(0, idealY));
        smoothListY += (targetListY - smoothListY) * dk;
        customList.style.transform = `translateY(${smoothListY.toFixed(1)}px)`;
      }

      let sw = 0;
      if (userSwatchOverride !== null) {
        sw = userSwatchOverride;
      } else if (stepIdx === 2) {
        const sub = Math.max(0, Math.min(0.999, (localP - 0.50) / 0.22));
        sw = Math.floor(sub * 4);
      } else if (stepIdx === 3) {
        sw = 3;
      }
      engine.state.customSwatch = sw;
      if (customRing) {
        customRing.style.transform = `translateX(calc(${sw} * (var(--swatch) + var(--swatch-gap))))`;
      }

      if (customCanvasEl) {
        const innerW = pRect.width * 0.56;
        const innerH = pRect.height * 0.62;
        const innerLeft = pRect.left + (pRect.width - innerW) / 2;
        const innerTop = pRect.top + pRect.height * 0.44 - innerH / 2;
        customCanvasEl.style.left = `${innerLeft}px`;
        customCanvasEl.style.top = `${innerTop}px`;
        customCanvasEl.style.width = `${innerW}px`;
        customCanvasEl.style.height = `${innerH}px`;
        customCanvasEl.style.setProperty('--size', `${Math.max(18, innerW * 0.10)}px`);
        customCanvasEl.style.visibility = isZoomed ? 'visible' : 'hidden';

        const trackLbl = TRACK_NAMES[sw % 4] || 'Видео и кино';
        const cLightTxt = customCanvasEl.querySelector('.customization__type:not(.customization__type--dark)');
        const cDarkTxt = customCanvasEl.querySelector('.customization__type--dark');
        if (cLightTxt) cLightTxt.textContent = trackLbl;
        if (cDarkTxt) cDarkTxt.textContent = trackLbl;

        if (customWordsDark) {
          customWordsDark.style.clipPath = sw === 1 ? 'inset(0% 0px 0%)' : 'inset(0% 0px 100%)';
        }
      }

      if (customTimeline && customTrack) {
        const showTl = !isClosing && stepIdx >= 2;
        customTimeline.style.visibility = showTl ? 'visible' : 'hidden';
        customTimeline.style.left = `${pRect.left}px`;
        customTimeline.style.top = `${pRect.top}px`;
        customTimeline.style.width = `${pRect.width}px`;
        customTimeline.style.height = `${pRect.height}px`;
        customTimeline.style.setProperty('--rounded', `${(pRect.width * 20) / 755}px`);

        const trH = Math.max(24, pRect.height * 0.068);
        customTrack.style.left = `${pRect.width * 0.032}px`;
        customTrack.style.top = `${pRect.height * 0.895}px`;
        customTrack.style.width = `${pRect.width * 0.936}px`;
        customTrack.style.height = `${trH}px`;
        customTrack.style.setProperty('--track', `${trH}px`);

        const show2 = stepIdx >= 2;
        const show3 = stepIdx >= 3;
        if (customClips[0]) {
          customClips[0].style.visibility = showTl ? 'visible' : 'hidden';
          customClips[0].style.left = '0%';
          customClips[0].style.width = show3 ? '33.333%' : show2 ? '50%' : '100%';
        }
        if (customClips[1]) {
          customClips[1].style.visibility = showTl && show2 ? 'visible' : 'hidden';
          customClips[1].style.left = show3 ? '33.333%' : '50%';
          customClips[1].style.width = show3 ? '33.333%' : '50%';
        }
        if (customClips[2]) {
          customClips[2].style.visibility = showTl && show3 ? 'visible' : 'hidden';
          customClips[2].style.left = '66.667%';
          customClips[2].style.width = '33.333%';
        }
      }

      drawRulerCanvas(customRuler, stepIdx / 3, 28, true);
    }

    // Scene 6: Agents / Roadmap 2026–2027
    if (activeName === 'agents' && agentsEl) {
      const mIdx = userMilestoneOverride !== null
        ? userMilestoneOverride
        : Math.min(3, Math.floor(localP * 4));
      milestoneBtns.forEach((b, k) => b.classList.toggle('is-active', k === mIdx));
      engine.state.agentsStage = userMilestoneOverride !== null ? (mIdx + 0.5) / 4 : localP;

      if (agentsGrown) {
        agentsGrown.style.visibility = 'hidden';
        engine.state.agentsRect = agentsGrown.getBoundingClientRect();
      }
    }

    // Scene 9: Export / Offseason Applications
    if (activeName === 'export') {
      const rKeys = Object.keys(RATIO_DIMS);
      const rIdx = userExportRatioIdx !== null ? userExportRatioIdx : Math.min(rKeys.length - 1, Math.floor(localP * rKeys.length));
      const pIdx = userExportPartnerIdx !== null ? userExportPartnerIdx : Math.min(2, Math.floor(localP * 3));

      let changed = false;
      if (rIdx !== smoothRatioIdx) {
        smoothRatioIdx = rIdx;
        updateSwitch(exportSwitches.ratio, rIdx);
        changed = true;
      }
      if (pIdx !== smoothPartnerIdx) {
        smoothPartnerIdx = pIdx;
        updateSwitch(exportSwitches.partner, pIdx);
        changed = true;
      }
      if (changed) {
        renderExportCaseCard(rIdx, pIdx);
      }

      engine.state.exportPartner = pIdx;
      const ratioKey = rKeys[rIdx] || '16:9';
      engine.state.exportRatio = ratioKey;
      const [dw, dh] = RATIO_DIMS[ratioKey];

      if (exportFrame && exportTitleEl && exportLowerEl && stageSections.export) {
        const fTop = exportFrame.getBoundingClientRect().top;
        const tEnd = exportTitleEl.getBoundingClientRect().bottom - fTop;
        const lRect = exportLowerEl.getBoundingClientRect();
        stageSections.export.style.setProperty('--title-end', `${Math.round(tEnd)}px`);
        stageSections.export.style.setProperty('--lower-start', `${Math.round(lRect.top - fTop)}px`);
        stageSections.export.style.setProperty('--lower-end', `${Math.round(lRect.bottom - fTop)}px`);
      }

      if (exportFormats && exportShapes) {
        const fRect = exportFormats.getBoundingClientRect();
        const scale = Math.min(fRect.width / 560, fRect.height / 450, 1);
        const holeW = dw * scale;
        const holeH = dh * scale;
        exportShapes.style.setProperty('--hole-width', `${holeW.toFixed(1)}px`);
        exportShapes.style.setProperty('--hole-height', `${holeH.toFixed(1)}px`);
        engine.state.exportRect = {
          left: fRect.left + (fRect.width - holeW) / 2,
          top: fRect.top + (fRect.height - holeH) / 2,
          width: holeW,
          height: holeH,
        };
      }
    }
  }

  let prevNow = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) * 0.001));
    prevNow = now;
    const smoothScrollY = scroller.step(dt);
    syncDOMWithScroll(smoothScrollY, dt);
    engine.update(now * 0.001);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
