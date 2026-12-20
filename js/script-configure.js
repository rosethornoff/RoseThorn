/**
 * ROSETHORN — Shared Script & Lorebook Configure Modal
 * Used on script_editor.html and script.html when clicking "Configure".
 * Includes the same circular color wheel + independent saved script colors as create_script.html.
 */
window.RosethornScriptConfigModal = (() => {
  const SCRIPT_COLORS_KEY = 'rosethorn_script_theme_colors_v1:'+window.RT.owner();
  const MAX_COLOR_SLOTS = 6;
  const DEFAULT_THEME_HEX = '#C084FC';
  const FALLBACK_QUICK_COLORS = ['#C084FC', '#FB923C', '#F472B6', '#818CF8', '#39FF9E', '#38BDF8'];
  const NAMED_THEME_TO_HEX = {
    purple: '#C084FC', orange: '#FB923C', sunset: '#F472B6', midnight: '#818CF8',
    red: '#FB7185', candy: '#FF2F87', forest: '#39FF9E', sky: '#38BDF8',
    teal: '#2DD4BF', mint: '#34D399', green: '#4ADE80'
  };

  let backdrop = null;
  let activeScript = null;
  let initialVisibility = false;
  let onSaveCb = null;
  let draftThumbUrl = '';

  const colorState = {
    hue: 270,
    sat: 95,
    light: 75,
    themeHex: DEFAULT_THEME_HEX,
    savedScriptColors: []
  };

  function hslToRgb(h, s, l) {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
        case g: h = ((b - r) / d + 2) * 60; break;
        case b: h = ((r - g) / d + 4) * 60; break;
      }
    }
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
  }



  function drawWheel() {
    const canvas = document.getElementById('rtScfgWheelCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const radius = size / 2;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= radius) {
          let angle = Math.atan2(dy, dx) * (180 / Math.PI);
          if (angle < 0) angle += 360;
          const sat = Math.min(100, (dist / radius) * 100);
          const [r, g, b] = hslToRgb(angle, sat, colorState.light);
          const idx = (y * size + x) * 4;
          data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function renderSavedDots() {
    const row = document.getElementById('rtScfgSavedDots');
    const favBtn = document.getElementById('rtScfgFavBtn');
    const cntEl = document.getElementById('rtScfgSavedCount');
    if (!row) return;

    const currentHex = colorState.themeHex.toUpperCase();
    const isLiked = colorState.savedScriptColors.includes(currentHex);
    if (favBtn) {
      favBtn.classList.toggle('is-liked', isLiked);
      favBtn.textContent = isLiked ? '♥' : '♡';
      favBtn.setAttribute('aria-pressed', String(isLiked));
    }
    if (cntEl) cntEl.textContent = `${colorState.savedScriptColors.length} / ${MAX_COLOR_SLOTS} liked`;

    const slots = [...colorState.savedScriptColors];
    for (const fb of FALLBACK_QUICK_COLORS) {
      if (slots.length >= MAX_COLOR_SLOTS) break;
      if (!slots.includes(fb)) slots.push(fb);
    }

    row.innerHTML = slots.map(hex => {
      const saved = colorState.savedScriptColors.includes(hex);
      const active = hex === currentHex;
      return `<button type="button" class="rt-scfg-dot ${saved ? 'is-saved-fav' : ''} ${active ? 'is-active' : ''}" data-scfg-hex="${hex}" style="background:${hex};" title="${hex}${saved ? ' (Saved)' : ''}" aria-label="Pick ${hex}"></button>`;
    }).join('');
  }

  function applyColorUI(exactHexOverride = null) {
    let r, g, b, hex;
    if (exactHexOverride && hexToRgb(exactHexOverride)) {
      [r, g, b] = hexToRgb(exactHexOverride);
      hex = exactHexOverride.toUpperCase();
    } else {
      [r, g, b] = hslToRgb(colorState.hue, colorState.sat, colorState.light);
      hex = rgbToHex(r, g, b);
    }
    colorState.themeHex = hex;

    const swatch = document.getElementById('rtScfgHexSw');
    const hexIn = document.getElementById('rtScfgHexIn');
    const slider = document.getElementById('rtScfgBright');
    const bVal = document.getElementById('rtScfgBrightVal');
    const canvas = document.getElementById('rtScfgWheelCanvas');
    const handle = document.getElementById('rtScfgWheelHandle');

    if (swatch) swatch.style.background = hex;
    if (hexIn) hexIn.value = hex;
    if (slider) {
      slider.value = colorState.light;
      const [pr, pg, pb] = hslToRgb(colorState.hue, colorState.sat, 50);
      slider.style.background = `linear-gradient(90deg, #101010, rgb(${pr},${pg},${pb}), #ffffff)`;
    }
    if (bVal) bVal.textContent = `${colorState.light}%`;

    if (canvas && handle) {
      const radius = canvas.width / 2;
      const rad = (colorState.hue * Math.PI) / 180;
      const dist = (colorState.sat / 100) * (radius - 6);
      handle.style.left = `${radius + Math.cos(rad) * dist}px`;
      handle.style.top = `${radius + Math.sin(rad) * dist}px`;
      handle.style.background = hex;
    }

    renderSavedDots();
  }

  function setFromHex(hex) {
    const resolved = NAMED_THEME_TO_HEX[String(hex || '').toLowerCase()] || hex;
    const rgb = hexToRgb(resolved) || hexToRgb(DEFAULT_THEME_HEX);
    const [h, s, l] = rgbToHsl(...rgb);
    colorState.hue = h;
    colorState.sat = s;
    colorState.light = Math.min(86, Math.max(16, l));
    drawWheel();
    applyColorUI(rgbToHex(...rgb));
  }

  async function loadSavedColors() {
    try {
      const local = JSON.parse(localStorage.getItem(SCRIPT_COLORS_KEY) || '[]');
      if (Array.isArray(local)) {
        colorState.savedScriptColors = local.filter(c => hexToRgb(c)).map(c => c.toUpperCase()).slice(0, MAX_COLOR_SLOTS);
      }
    } catch {}
    try {
      const ep = window.ROSETHORN_API?.endpoints?.scriptThemeColors?.() || '/api/me/script-theme-colors';
      const res = await fetch(ep, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.colors || data.scriptThemeColors || []);
        if (Array.isArray(list)) {
          colorState.savedScriptColors = list.filter(c => hexToRgb(c)).map(c => c.toUpperCase()).slice(0, MAX_COLOR_SLOTS);
          localStorage.setItem(SCRIPT_COLORS_KEY, JSON.stringify(colorState.savedScriptColors));
        }
      }
    } catch {}
    renderSavedDots();
  }

  async function persistSavedColors() {
    try { localStorage.setItem(SCRIPT_COLORS_KEY, JSON.stringify(colorState.savedScriptColors)); } catch {}
    try {
      const ep = window.ROSETHORN_API?.endpoints?.scriptThemeColors?.() || '/api/me/script-theme-colors';
      await fetch(ep, {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ colors: colorState.savedScriptColors })
      });
    } catch {}
  }

  function ensureModal() {
    if (backdrop) return;

    backdrop = document.createElement('div');
    backdrop.className = 'rt-scfg-backdrop';
    backdrop.id = 'rtScriptConfigBackdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'rtScfgTitle');

    backdrop.innerHTML = `
      <form class="rt-scfg-modal" id="rtScfgForm">
        <div class="rt-scfg-head">
          <h2 id="rtScfgTitle">Edit Script</h2>
          <button type="button" class="rt-scfg-close" id="rtScfgCloseBtn" aria-label="Close">
            <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" height="18" width="18"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
          </button>
        </div>

        <div class="rt-scfg-body">
          <div class="rt-scfg-sec">
            <div class="rt-scfg-label-row">
              <label class="rt-scfg-label" for="rtScfgName">Script Name<span class="rt-scfg-req">*</span></label>
              <span class="rt-scfg-count" id="rtScfgNameCount">0/100</span>
            </div>
            <input id="rtScfgName" class="rt-scfg-input" type="text" maxlength="100" placeholder="Enter script name..." required />
          </div>

          <div class="rt-scfg-sec">
            <div class="rt-scfg-label-row">
              <span class="rt-scfg-label">Theme Color</span>
              <button type="button" class="rt-scfg-reset-btn" id="rtScfgResetColor">Reset</button>
            </div>
            <div class="rt-scfg-wheel-box">
              <div class="rt-scfg-wheel-wrap" id="rtScfgWheelWrap" aria-label="Circular theme color wheel">
                <canvas id="rtScfgWheelCanvas" width="156" height="156"></canvas>
                <div class="rt-scfg-wheel-handle" id="rtScfgWheelHandle"></div>
              </div>
              <div class="rt-scfg-wheel-ctrl">
                <div class="rt-scfg-slider-row">
                  <div class="rt-scfg-slider-head">
                    <span>Brightness</span>
                    <span id="rtScfgBrightVal">75%</span>
                  </div>
                  <input type="range" id="rtScfgBright" class="rt-scfg-bright" min="16" max="86" value="75" aria-label="Theme color brightness" />
                </div>
                <div class="rt-scfg-hex-row">
                  <div class="rt-scfg-hex-sw" id="rtScfgHexSw"></div>
                  <input type="text" id="rtScfgHexIn" class="rt-scfg-hex-in" value="#C084FC" maxlength="7" aria-label="HEX theme color code" />
                  <button type="button" class="rt-scfg-fav-btn" id="rtScfgFavBtn" title="Save color to Favorites" aria-pressed="false">♡</button>
                </div>
                <div class="rt-scfg-dots-head">
                  <span>Saved &amp; Quick Colors</span>
                  <span id="rtScfgSavedCount">0 / 6 liked</span>
                </div>
                <div class="rt-scfg-dots" id="rtScfgSavedDots"></div>
              </div>
            </div>
          </div>

          <div class="rt-scfg-sec">
            <div class="rt-scfg-label-row">
              <label class="rt-scfg-label" for="rtScfgDesc">Description<span class="rt-scfg-opt">(optional)</span></label>
              <span class="rt-scfg-count" id="rtScfgDescCount">0/120000</span>
            </div>
          <textarea id="rtScfgDesc" class="rt-scfg-textarea" maxlength="120000" rows="3" placeholder="Describe what this script or lorebook does..."></textarea>
          </div>

          <div class="rt-scfg-sec">
            <div class="rt-scfg-label-row">
              <label class="rt-scfg-label" for="rtScfgFile">Image<span class="rt-scfg-opt">(optional)</span></label>
            </div>
            <div class="rt-scfg-thumb-wrap">
              <button type="button" class="rt-scfg-clear-img" id="rtScfgClearImg" aria-label="Clear image">×</button>
              <label class="rt-scfg-dropzone" id="rtScfgDropzone" for="rtScfgFile">
                <img id="rtScfgImgPreview" alt="Cover preview" />
                <div class="rt-scfg-dz-hint">
                  <div style="font-size:20px; color:#FF8FBE;">＋</div>
                  <div style="font-size:13px; font-weight:650;">Upload cover image</div>
                  <div style="font-size:11.5px; color:#8BA79A;">PNG, JPG, WEBP or GIF (up to 5 MB)</div>
                </div>
                <input id="rtScfgFile" type="file" accept="image/*" hidden />
              </label>
            </div>
          </div>

          <div class="rt-scfg-sec">
            <h3 class="rt-scfg-vis-title">Visibility</h3>
            <div class="rt-scfg-settings">
              <label class="rt-scfg-row" for="rtScfgPublic">
                <span class="rt-scfg-row-text">
                  <span class="rt-scfg-row-title">Public script</span>
                  <span class="rt-scfg-row-desc">Allow anyone to view your script's public page</span>
                </span>
                <input id="rtScfgPublic" role="switch" class="rt-scfg-switch" type="checkbox" />
              </label>
              <label class="rt-scfg-row" for="rtScfgCopyDownload">
                <span class="rt-scfg-row-text">
                  <span class="rt-scfg-row-title">Allow copying &amp; downloading</span>
                  <span class="rt-scfg-row-desc">Let others copy or download the script / lorebook source</span>
                </span>
                <input id="rtScfgCopyDownload" role="switch" class="rt-scfg-switch" type="checkbox" />
              </label>
              <label class="rt-scfg-row" for="rtScfgComments">
                <span class="rt-scfg-row-text">
                  <span class="rt-scfg-row-title">Allow comments</span>
                  <span class="rt-scfg-row-desc">Let users leave comments and reviews</span>
                </span>
                <input id="rtScfgComments" role="switch" class="rt-scfg-switch" type="checkbox" />
              </label>
            </div>
          </div>

          <div class="rt-scfg-sec">
            <div class="rt-scfg-depth-row">
              <div>
                <label class="rt-scfg-label" for="rtScfgDepth">Message Depth<span class="rt-scfg-req">*</span></label>
                <p style="margin:4px 0 0; font-size:12px; color:#8BA79A;">How many recent chat messages are checked, starting from the newest (1–10).</p>
              </div>
              <input id="rtScfgDepth" class="rt-scfg-depth-input" type="number" inputmode="numeric" min="1" max="10" value="3" required />
            </div>
          </div>
        </div>

        <div class="rt-scfg-foot">
          <button type="button" class="rt-scfg-cancel" id="rtScfgCancelBtn">Cancel</button>
          <button type="submit" class="rt-scfg-submit">Save Changes</button>
        </div>
      </form>
    `;
    document.body.appendChild(backdrop);

    const close = () => {
      backdrop.classList.remove('open');
      document.body.classList.remove('no-scroll');
    };

    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
    document.getElementById('rtScfgCloseBtn').addEventListener('click', close);
    document.getElementById('rtScfgCancelBtn').addEventListener('click', close);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && backdrop.classList.contains('open')) close();
    });

    const nameEl = document.getElementById('rtScfgName');
    const descEl = document.getElementById('rtScfgDesc');
    nameEl.addEventListener('input', () => {
      document.getElementById('rtScfgNameCount').textContent = `${nameEl.value.length}/100`;
    });
    descEl.addEventListener('input', () => {
      document.getElementById('rtScfgDescCount').textContent = `${descEl.value.length}/120000`;
    });

    // Wheel pointer events
    const wheelWrap = document.getElementById('rtScfgWheelWrap');
    const wheelCanvas = document.getElementById('rtScfgWheelCanvas');
    let dragging = false;
    const pickWheel = e => {
      const rect = wheelCanvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const maxR = rect.width / 2;
      const dist = Math.min(maxR, Math.sqrt(dx * dx + dy * dy));
      let angle = Math.atan2(dy, dx) * (180 / Math.PI);
      if (angle < 0) angle += 360;
      colorState.hue = Math.round(angle);
      colorState.sat = Math.round((dist / maxR) * 100);
      applyColorUI();
    };
    wheelWrap.addEventListener('pointerdown', e => {
      dragging = true;
      wheelWrap.setPointerCapture(e.pointerId);
      pickWheel(e);
    });
    wheelWrap.addEventListener('pointermove', e => { if (dragging) pickWheel(e); });
    wheelWrap.addEventListener('pointerup', () => { dragging = false; });
    wheelWrap.addEventListener('pointercancel', () => { dragging = false; });

    document.getElementById('rtScfgBright').addEventListener('input', e => {
      colorState.light = Number(e.target.value);
      drawWheel();
      applyColorUI();
    });

    document.getElementById('rtScfgHexIn').addEventListener('input', e => {
      let val = e.target.value.trim();
      if (val && !val.startsWith('#')) val = '#' + val;
      if (/^#[0-9a-fA-F]{6}$/.test(val)) setFromHex(val);
    });

    document.getElementById('rtScfgResetColor').addEventListener('click', () => {
      setFromHex(DEFAULT_THEME_HEX);
      if (window.showToast) window.showToast('Theme color reset');
    });

    document.getElementById('rtScfgSavedDots').addEventListener('click', e => {
      const btn = e.target.closest('[data-scfg-hex]');
      if (btn) setFromHex(btn.dataset.scfgHex);
    });

    document.getElementById('rtScfgFavBtn').addEventListener('click', () => {
      const hex = colorState.themeHex.toUpperCase();
      const idx = colorState.savedScriptColors.indexOf(hex);
      if (idx !== -1) {
        colorState.savedScriptColors.splice(idx, 1);
        persistSavedColors();
        renderSavedDots();
        if (window.showToast) window.showToast(`Removed ${hex} from Script colors`);
      } else {
        colorState.savedScriptColors.unshift(hex);
        if (colorState.savedScriptColors.length > MAX_COLOR_SLOTS) {
          colorState.savedScriptColors = colorState.savedScriptColors.slice(0, MAX_COLOR_SLOTS);
        }
        persistSavedColors();
        renderSavedDots();
        if (window.showToast) window.showToast(`Saved ${hex} to Script colors ♥`);
      }
    });

    document.getElementById('rtScfgFile').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
        if (window.showToast) window.showToast('Choose an image under 5 MB');
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => setThumb(String(reader.result || ''));
      reader.readAsDataURL(file);
    });

    document.getElementById('rtScfgClearImg').addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      setThumb('');
    });

    document.getElementById('rtScfgForm').addEventListener('submit', e => {
      e.preventDefault();
      if (!activeScript) return;
      const title = nameEl.value.trim();
      if (!title) return;
      const depth = Math.min(10, Math.max(1, Number(document.getElementById('rtScfgDepth').value) || 3));
      const patch = {
        title,
        theme: colorState.themeHex,
        themeColor: colorState.themeHex,
        ...(descEl.value===(activeScript.aboutHtml||activeScript.description||'')?{}:{
          ...window.RTDescription(descEl),
          ...(/<[a-z][^>]*>/i.test(descEl.value)?{description:''}:{})
        }),
        thumbnailUrl: draftThumbUrl,
        ...(document.getElementById('rtScfgPublic').checked!==initialVisibility?{isPublic:document.getElementById('rtScfgPublic').checked}:{}),
        allowCopyDownload: document.getElementById('rtScfgCopyDownload').checked,
        allowComments: document.getElementById('rtScfgComments').checked,
        depth,
        settings: { ...(activeScript.settings || {}), depth },
        updatedAt: new Date().toISOString()
      };
      close();
      if (typeof onSaveCb === 'function') onSaveCb(patch);
    });
  }

  function setThumb(url) {
    draftThumbUrl = url || '';
    const dz = document.getElementById('rtScfgDropzone');
    const img = document.getElementById('rtScfgImgPreview');
    const clr = document.getElementById('rtScfgClearImg');
    if (draftThumbUrl) {
      img.src = draftThumbUrl;
      dz.classList.add('has-img');
      clr.classList.add('visible');
    } else {
      img.removeAttribute('src');
      dz.classList.remove('has-img');
      clr.classList.remove('visible');
      document.getElementById('rtScfgFile').value = '';
    }
  }

  function open(script, onSave) {
    if (!script) return;
    ensureModal();
    activeScript = script;
    onSaveCb = onSave;

    const kind = script.type === 'advanced' ? 'Script' : 'Lorebook';
    document.getElementById('rtScfgTitle').textContent = `Edit ${kind}`;

    const nameEl = document.getElementById('rtScfgName');
    const descEl = document.getElementById('rtScfgDesc');
    nameEl.value = script.title || '';
    descEl.value = script.aboutHtml || script.description || '';
    document.getElementById('rtScfgNameCount').textContent = `${nameEl.value.length}/100`;
    document.getElementById('rtScfgDescCount').textContent = `${descEl.value.length}/120000`;

    setFromHex(script.themeColor || script.theme || DEFAULT_THEME_HEX);
    loadSavedColors();
    setThumb(script.thumbnailUrl || '');

    initialVisibility=script.isPublic===true;
    document.getElementById('rtScfgPublic').checked=initialVisibility;
    document.getElementById('rtScfgCopyDownload').checked = Boolean(script.allowCopyDownload ?? script.isCodePublic ?? false);
    document.getElementById('rtScfgComments').checked = script.allowComments !== undefined ? Boolean(script.allowComments) : true;
    document.getElementById('rtScfgDepth').value = Number(script.settings?.depth ?? script.depth ?? 3);

    backdrop.classList.add('open');
    document.body.classList.add('no-scroll');
    setTimeout(() => nameEl.focus(), 40);
  }

  return { open };
})();
