(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const CUSTOM_GALLERY_KEY = 'crevasse_seam_gallery_custom_v1';
  const IMAGEN_KEY_SESSION = 'crevasse_seam_imagen_key';
  const IMAGEN_ENDPOINT =
    'https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict';

  const ARCHIVAL_SNAPSHOTS = [
    {
      id: 'exp-1924',
      year: '1924',
      title: 'Serac Ridge Survey',
      category: 'rigging',
      sector: 'Upper Serac Shelf · Elev. 4,120m',
      windLog: '→ 22 kt · Steady',
      src: 'assets/gallery/exp-1924-survey.jpg',
      note: 'Early winter survey crew anchoring brass cable bobbins and steel pulleys across the primary serac seam before afternoon spindrift.',
      prompt:
        'Vintage 1924 silver-gelatin archival expedition photograph of mountaineers rigging brass cable bobbins across a deep glacial crevasse.',
    },
    {
      id: 'exp-1953',
      year: '1953',
      title: 'High Camp Calibration',
      category: 'rigging',
      sector: 'Glacial Research Camp · Elev. 4,680m',
      windLog: '← 18 kt · Easing',
      src: 'assets/gallery/exp-1953-camp.jpg',
      note: 'Kodachrome plate recording the first dual-polarity magnetic marker calibration beside the east crevasse rim.',
      prompt:
        'Archival 1953 Kodachrome expedition photograph of a high-altitude glacial research camp with brass spools and glowing polarity markers.',
    },
    {
      id: 'exp-1968',
      year: '1968',
      title: 'Cornice Shear Watch',
      category: 'cornice',
      sector: 'North Overhang · Elev. 5,040m',
      windLog: '← 48 kt · Shear Gust',
      src: 'assets/gallery/exp-1968-cornice.jpg',
      note: 'Captured moments before the north snow cornice fractured cleanly through the upper rigging corridor during a 48-knot crosswind.',
      prompt:
        'Dramatic 1968 black-and-white archival mountaineering photograph of a massive overhanging snow cornice breaking into slabs above a glacial chasm.',
    },
    {
      id: 'exp-1979',
      year: '1979',
      title: 'Dual-Gorge Traverse',
      category: 'cornice',
      sector: 'Split-Lane Gorge · Elev. 4,890m',
      windLog: '→ 34 kt · Gusting',
      src: 'assets/gallery/exp-1979-traverse.jpg',
      note: 'Twilight exposure documenting the first synchronized two-tier tensioned bridge linking the Upper Ridge and Lower Gorge.',
      prompt:
        'Archival 1979 35mm film expedition photograph at twilight showing a tensioned steel-and-brass ropeway bridge spanning a split-lane glacial ice gorge.',
    },
  ];

  function loadCustomSnapshots() {
    try {
      const raw = localStorage.getItem(CUSTOM_GALLERY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCustomSnapshots(items) {
    try {
      localStorage.setItem(CUSTOM_GALLERY_KEY, JSON.stringify(items.slice(0, 8)));
    } catch {
      // Ignore storage quota errors
    }
  }

  function loadSessionApiKey() {
    try {
      return sessionStorage.getItem(IMAGEN_KEY_SESSION) || '';
    } catch {
      return '';
    }
  }

  function saveSessionApiKey(key) {
    try {
      if (key) {
        sessionStorage.setItem(IMAGEN_KEY_SESSION, key);
      } else {
        sessionStorage.removeItem(IMAGEN_KEY_SESSION);
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }

  async function generateImagenSnapshot(apiKey, prompt, aspectRatio = '16:9') {
    const res = await fetch(IMAGEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          sampleCount: 1,
          aspectRatio,
        },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        (data && data.error && data.error.message) ||
        `Imagen request failed (${res.status})`;
      throw new Error(msg);
    }

    const pred = data && Array.isArray(data.predictions) ? data.predictions[0] : null;
    const b64 = pred && pred.bytesBase64Encoded;
    if (!b64) {
      throw new Error('Imagen returned no image bytes.');
    }
    const mime = (pred && pred.mimeType) || 'image/png';
    return `data:${mime};base64,${b64}`;
  }

  function createGalleryController({ onClose }) {
    const overlay = document.getElementById('gallery-overlay');
    const backBtn = document.getElementById('gallery-back-btn');
    const filterBar = document.getElementById('gallery-filters');
    const gridEl = document.getElementById('gallery-grid');
    const countEl = document.getElementById('gallery-count');

    const toggleGenBtn = document.getElementById('gallery-toggle-gen-btn');
    const genPanel = document.getElementById('imagen-generator-panel');
    const genForm = document.getElementById('imagen-form');
    const apiKeyInput = document.getElementById('imagen-api-key');
    const promptInput = document.getElementById('imagen-prompt');
    const aspectSelect = document.getElementById('imagen-aspect');
    const genSubmitBtn = document.getElementById('imagen-submit-btn');
    const genStatus = document.getElementById('imagen-status');

    const lightbox = document.getElementById('gallery-lightbox');
    const lbCloseBtn = document.getElementById('lightbox-close-btn');
    const lbPrevBtn = document.getElementById('lightbox-prev-btn');
    const lbNextBtn = document.getElementById('lightbox-next-btn');
    const lbImg = document.getElementById('lightbox-img');
    const lbYear = document.getElementById('lightbox-year');
    const lbTitle = document.getElementById('lightbox-title');
    const lbSector = document.getElementById('lightbox-sector');
    const lbWind = document.getElementById('lightbox-wind');
    const lbNote = document.getElementById('lightbox-note');
    const lbPrompt = document.getElementById('lightbox-prompt');

    let customItems = loadCustomSnapshots();
    let activeFilter = 'all';
    let activeLightboxId = null;
    let isOpen = false;
    let isGenerating = false;

    apiKeyInput.value = loadSessionApiKey();

    function allSnapshots() {
      return [...customItems, ...ARCHIVAL_SNAPSHOTS];
    }

    function filteredSnapshots() {
      const all = allSnapshots();
      if (activeFilter === 'all') return all;
      return all.filter((item) => item.category === activeFilter);
    }

    function openLightbox(id) {
      const items = filteredSnapshots();
      const target = items.find((item) => item.id === id) || allSnapshots().find((i) => i.id === id);
      if (!target) return;

      activeLightboxId = target.id;
      lbImg.src = target.src;
      lbImg.alt = `${target.year} ${target.title}`;
      lbYear.textContent = target.year;
      lbTitle.textContent = target.title;
      lbSector.textContent = target.sector;
      lbWind.textContent = target.windLog;
      lbNote.textContent = target.note;
      lbPrompt.textContent = target.prompt;
      lightbox.classList.remove('hidden');
    }

    function closeLightbox() {
      activeLightboxId = null;
      lightbox.classList.add('hidden');
    }

    function stepLightbox(delta) {
      const items = filteredSnapshots();
      if (items.length === 0) return;
      const idx = items.findIndex((item) => item.id === activeLightboxId);
      const nextIdx =
        idx < 0
          ? 0
          : (idx + delta + items.length) % items.length;
      openLightbox(items[nextIdx].id);
    }

    function renderFilters() {
      const filters = [
        { id: 'all', label: 'All Snapshots' },
        { id: 'rigging', label: 'Bridge Rigging' },
        { id: 'cornice', label: 'Cornice & Wind' },
        { id: 'custom', label: `Live Imagen (${customItems.length})` },
      ];
      filterBar.innerHTML = '';
      for (const f of filters) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `gallery-filter-btn ${
          activeFilter === f.id ? 'is-active' : ''
        }`;
        btn.textContent = f.label;
        btn.addEventListener('click', () => {
          activeFilter = f.id;
          render();
        });
        filterBar.appendChild(btn);
      }
    }

    function renderGrid() {
      const items = filteredSnapshots();
      countEl.textContent = `${items.length} archival plate${
        items.length === 1 ? '' : 's'
      }`;
      gridEl.innerHTML = '';

      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'gallery-empty';
        empty.textContent =
          'No snapshots in this filter yet. Use "Generate via Imagen" above to capture a new expedition plate.';
        gridEl.appendChild(empty);
        return;
      }

      for (const item of items) {
        const card = document.createElement('article');
        card.className = 'gallery-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Inspect ${item.year} ${item.title}`);

        const frame = document.createElement('div');
        frame.className = 'gallery-thumb-frame';

        const img = document.createElement('img');
        img.src = item.src;
        img.alt = `${item.year} ${item.title}`;
        img.loading = 'lazy';
        img.className = 'gallery-thumb-img';

        const yearBadge = document.createElement('span');
        yearBadge.className = 'font-mono-tabular gallery-year-badge';
        yearBadge.textContent = item.year;

        frame.appendChild(img);
        frame.appendChild(yearBadge);

        const body = document.createElement('div');
        body.className = 'gallery-card-body';

        const metaRow = document.createElement('div');
        metaRow.className = 'gallery-card-meta';

        const titleEl = document.createElement('h3');
        titleEl.className = 'font-display gallery-card-title';
        titleEl.textContent = item.title;

        const windEl = document.createElement('span');
        windEl.className = 'font-mono-tabular gallery-card-wind';
        windEl.textContent = item.windLog;

        metaRow.appendChild(titleEl);
        metaRow.appendChild(windEl);

        const noteEl = document.createElement('p');
        noteEl.className = 'gallery-card-note';
        noteEl.textContent = item.note;

        body.appendChild(metaRow);
        body.appendChild(noteEl);

        card.appendChild(frame);
        card.appendChild(body);

        card.addEventListener('click', () => openLightbox(item.id));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openLightbox(item.id);
          }
        });

        gridEl.appendChild(card);
      }
    }

    function render() {
      renderFilters();
      renderGrid();
    }

    function open() {
      isOpen = true;
      overlay.classList.remove('hidden');
      render();
    }

    function close() {
      isOpen = false;
      closeLightbox();
      overlay.classList.add('hidden');
    }

    backBtn.addEventListener('click', () => {
      close();
      onClose();
    });

    toggleGenBtn.addEventListener('click', () => {
      genPanel.classList.toggle('hidden');
    });

    apiKeyInput.addEventListener('input', (e) => {
      saveSessionApiKey(e.target.value.trim());
    });

    genForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isGenerating) return;

      const key = apiKeyInput.value.trim();
      const prompt = promptInput.value.trim();
      if (!key) {
        genStatus.textContent = 'Enter a Gemini / Imagen API key to generate.';
        genStatus.className = 'imagen-status is-error';
        return;
      }
      if (!prompt) {
        genStatus.textContent = 'Enter an expedition scene prompt.';
        genStatus.className = 'imagen-status is-error';
        return;
      }

      isGenerating = true;
      genSubmitBtn.disabled = true;
      genSubmitBtn.textContent = 'Developing Plate...';
      genStatus.textContent = 'Requesting Imagen 3 archival snapshot...';
      genStatus.className = 'imagen-status';

      try {
        saveSessionApiKey(key);
        const src = await generateImagenSnapshot(key, prompt, aspectSelect.value);
        const nowYear = String(new Date().getFullYear());
        const item = {
          id: `imagen-${Date.now().toString(36)}`,
          year: `${nowYear} · IMAGEN`,
          title: 'Field Dispatch Plate',
          category: 'custom',
          sector: 'Custom Imagen Archive',
          windLog: 'Imagen 3',
          src,
          note: prompt,
          prompt,
        };
        customItems = [item, ...customItems].slice(0, 8);
        saveCustomSnapshots(customItems);
        activeFilter = 'all';
        render();
        genStatus.textContent = 'Snapshot developed and added to archive.';
        genStatus.className = 'imagen-status is-ok';
        openLightbox(item.id);
      } catch (err) {
        genStatus.textContent =
          err instanceof Error ? err.message : 'Imagen generation failed.';
        genStatus.className = 'imagen-status is-error';
      } finally {
        isGenerating = false;
        genSubmitBtn.disabled = false;
        genSubmitBtn.textContent = 'Generate Snapshot';
      }
    });

    lbCloseBtn.addEventListener('click', closeLightbox);
    lbPrevBtn.addEventListener('click', () => stepLightbox(-1));
    lbNextBtn.addEventListener('click', () => stepLightbox(1));
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) closeLightbox();
    });

    window.addEventListener('keydown', (e) => {
      if (!isOpen) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (activeLightboxId !== null) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeLightbox();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepLightbox(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepLightbox(1);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        onClose();
      }
    });

    return {
      open,
      close,
      isOpen: () => isOpen,
      getSnapshots: allSnapshots,
      getFilteredSnapshots: filteredSnapshots,
    };
  }

  CS.ARCHIVAL_SNAPSHOTS = ARCHIVAL_SNAPSHOTS;
  CS.createGalleryController = createGalleryController;
})();
