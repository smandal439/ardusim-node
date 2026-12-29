'use strict';

class App {
  constructor() {
    this.sim = window.ArduinoSim;
    this.plcEditor = null;
    this._selectedBoard = 'arduino_uno';
    this.sim2 = null; // second simulator instance for dual-board
    this.editor = window.EditorManager;
    this.canvas = null;
    this.serial = null;
    this.output = null;
    this.osc = null;
    this.la = null;
    this.plotter = null;
    this.webBrowser = null;
    this.isRunning = false;
    this._runEpoch = 0;
    this._pendingRunEpoch = 0;
    this._bottomHeight = 200;
    this._propsComp = null;
    this._projectName = 'Untitled Project';
    this._freshStart = true;
    this._autoSaveDebounced = null;
    this._activeView = null;
    this._examplesQuery = '';
    this._examplesFilter = 'all';
    this._examplesPageSize = 12;
    this._examplesPageIndex = 0;
    this._examplesFiltered = [];
    this._examplesObserver = null;
    this._examplesDataLoadPromise = null;
    this._savedQuery = '';
    this.remote = null;
    this._activeBottomTab = 'serial';
    this._regViewerBuilt = false;
    this._memViewerBuilt = false;
    this._dbgWatches = [];
    this._dbgPrevLocals = {};
    // Dual-board support
    this._activeBoard = 0; // 0 = Board 1 (primary), 1 = Board 2 (secondary)
    this._board2Code = ''; // stores Board 2 code (Board 1 uses editor)
    this._board2HasCode = false;
  }

  init() {
    try {
      this._initErrorHandlers();
      this._bindUi();
      this._initResizers();
      this._loadTheme();
      this._initCanvas();
      this._initSerial();
      this._initOutput();
      this._initOscilloscope();
      this._initLogicAnalyzer();
      this._initPlotter();
      this._initWebBrowser();
      this._initPacketMonitor();
      this._attachSimulatorEvents();
      this._renderComponentLibrary();
      this._initPLCEditor();
      this._initBoardSelector();
      this.remote = new RemoteControl();
      window.GuideManager?.bind?.();
      this._restoreProject();
      this._setupBeforeUnloadGuard();
      this._syncProjectsFromServer();
      this._initDefaultLayout();

      if (this.editor) {
        this.editor.init();
      }

      // Initialize second simulator for dual-board
      this._initSim2();
      this._bindBoard2TabUI();
      this._initWireQuickPalette();
      this._initCommandPalette();

      this._initMobile();

      // Header scroll shadow
      const header = document.querySelector('.header');
      const mainEl = document.querySelector('.main-layout');
      if (mainEl && header) {
        mainEl.addEventListener('scroll', () => {
          header.classList.toggle('scrolled', mainEl.scrollTop > 4);
        }, { passive: true });
      }

      this._updateStatus('Ready \u2014 press Run to start simulation');
      this._updateCompileStatus('Ready');
      this._hideLoadingOverlay();
      this._initTour();
    } catch (err) {
      console.error('[ArduSim] Init error:', err);
      this._showInitError(err.message || String(err));
    }
  }

  _showInitError(msg) {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) {
      overlay.innerHTML = `
        <div class="loading-error">
          <svg width="48" height="48" viewBox="0 0 16 16" fill="#da3633"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m0 3a.905.905 0 0 1 .9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 4.995A.905.905 0 0 1 8 4m.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2"/></svg>
          <h3>Failed to initialize ArduSim</h3>
          <p>${this._escHtml(msg)}</p>
          <button onclick="location.reload()">Reload</button>
        </div>`;
    }
  }

  /* ---------------------- GLOBAL ERROR HANDLING ---------------------- */
  _initErrorHandlers() {
    window.addEventListener('error', (e) => {
      const msg = (e.error && e.error.message) || e.message || '';
      if (typeof msg === 'string' && (
        msg.includes('ResizeObserver') ||
        msg.includes('ResizeObserver loop')
      )) {
        // Benign browser notification per W3C specification; ignore.
        e.stopImmediatePropagation?.();
        return;
      }
      if (msg === 'Script error.' && !e.filename && !e.lineno && !e.error) {
        // Opaque cross-origin or browser-extension error (no details exposed by browser).
        console.warn('[ArduSim] Ignored opaque cross-origin Script error.');
        return;
      }
      console.error('[ArduSim] Uncaught error:', e.error || e.message);
      this._reportGlobalError(msg || 'unknown error');
    });

    window.addEventListener('unhandledrejection', (e) => {
      const reason = e && e.reason;
      const msg = reason && reason.message ? reason.message : String(reason || 'unknown error');
      if (typeof msg === 'string' && (
        msg.includes('ResizeObserver') ||
        msg.includes('ResizeObserver loop')
      )) {
        return;
      }
      console.error('[ArduSim] Unhandled promise rejection:', reason);
      this._reportGlobalError(msg);
    });
  }

  _reportGlobalError(msg) {
    if (typeof msg === 'string' && (
      msg.includes('ResizeObserver') ||
      msg.includes('ResizeObserver loop')
    )) {
      return;
    }
    // Throttle so a flood of errors can't spam the toast stack
    if (this._errorCooldown) return;
    this._errorCooldown = true;
    setTimeout(() => { this._errorCooldown = false; }, 4000);
    this.showToast(`Unexpected error: ${msg}`, 'error');
  }

  onEditorReady() {
    this._restoreProject();
    this.editor?.syncHexModeTab?.();
    this._updateStatus('Editor ready');
    this._updateCompileStatus('Ready');
    this._hideLoadingOverlay();
  }

  /* ---------------------- UI BINDING ---------------------- */
  _bindUi() {
    const get = id => document.getElementById(id);

    const runBtn    = get('btn-run');
    const pauseBtn  = get('btn-pause');
    const saveBtn   = get('btn-save');
    const downloadBtn = get('btn-download');
    const downloadZipBtn = get('btn-download-zip');
    const saveExampleBtn = get('btn-save-example');
    const loadBtn   = get('btn-load');
    const savedProjectsBtn = get('btn-saved-projects');
    const shareBtn  = get('btn-share');
    const clearBtn  = get('btn-clear-canvas');
    const exportBtn = get('btn-export-img');
    const formatBtn = get('btn-format-code');
    const verifyBtn = get('btn-verify');
    const examplesBtn    = get('btn-examples');
    const shortcutsBtn   = get('btn-shortcuts');
    const toggleEditorBtn    = get('btn-toggle-editor');
    const toggleComponentsBtn = get('btn-toggle-components');
    const toggleBottomBtn     = get('btn-toggle-bottom');
    const showEditorBtn       = get('btn-show-editor');
    const showComponentsBtn   = get('btn-show-components');
    const newProjectBtn  = get('btn-new-project');
    const zoomInBtn  = get('btn-zoom-in');
    const zoomOutBtn = get('btn-zoom-out');
    const fitViewBtn = get('btn-fit-view');
    const canvasFullscreenBtn = get('btn-canvas-fullscreen');
    const canvasTextBtn = get('btn-add-canvas-text');
    const undoBtn    = get('btn-undo-canvas');
    const redoBtn    = get('btn-redo-canvas');
    const oscClearBtn = get('btn-osc-clear');
    const oscPauseBtn = get('btn-osc-pause');
    const themeBtn   = get('btn-theme');
    const themeIconDark  = get('theme-icon-dark');
    const themeIconLight = get('theme-icon-light');
    const searchBox  = get('component-search');
    const speedSel   = get('sim-speed');
    const propsApply = get('btn-props-apply');
    const oscCh1     = get('osc-ch1');
    const oscCh2     = get('osc-ch2');
    const oscTimebase = get('osc-timebase');
    const modalOverlay = get('modal-overlay');
    const bottomTabButtons = document.querySelectorAll('.btm-tab');
    const projectNameEl = get('project-name');

    runBtn?.addEventListener('click', () => this.isRunning ? this.stop() : this.run());
    pauseBtn?.addEventListener('click', () => this.pauseResume());
    this._initDebuggerUI();
    saveBtn?.addEventListener('click', () => this.saveProject());
    downloadBtn?.addEventListener('click', () => this.downloadProject());
    downloadZipBtn?.addEventListener('click', () => this.downloadProjectZip());
    get('btn-export-arduino-ide')?.addEventListener('click', () => {
      this._closeHeaderDropdowns?.();
      this.openHardwareBridgeModal();
    });
    get('btn-hw-connect')?.addEventListener('click', () => this.toggleWebSerialConnect());
    get('btn-hw-bridge-modal')?.addEventListener('click', () => this.openHardwareBridgeModal());
    get('btn-modal-hw-connect')?.addEventListener('click', () => this.toggleWebSerialConnect());
    get('btn-modal-hw-reset')?.addEventListener('click', () => this.resetWebSerialBoard());
    get('btn-modal-hw-sketch')?.addEventListener('click', () => this.loadCompanionBridgeSketch());
    get('btn-modal-hw-flash-hex')?.addEventListener('click', () => {
      document.getElementById('hw-hex-file-input')?.click();
    });
    get('hw-hex-file-input')?.addEventListener('change', async (e) => {
      const file = e.target?.files?.[0];
      e.target.value = '';
      if (!file || !window.HardwareBridge) return;
      const progEl = document.getElementById('hw-flash-progress');
      try {
        const hexText = await file.text();
        if (progEl) { progEl.classList.remove('hidden'); progEl.textContent = 'Starting STK500v1 flash...'; }
        const res = await window.HardwareBridge.flashHex(hexText, (info) => {
          if (progEl) progEl.textContent = `${info.pct}% — ${info.message}`;
        });
        this.showToast?.(`Flashed ${res.totalBytes} bytes to board`, 'success');
      } catch (err) {
        if (progEl) { progEl.classList.remove('hidden'); progEl.textContent = `Flash failed: ${err.message}`; }
        this.showToast?.(`Flash error: ${err.message}`, 'error');
      }
    });
    get('hw-bridge-mode')?.addEventListener('change', (e) => window.HardwareBridge?.setMode(e.target.value));
    get('btn-modal-export-ide')?.addEventListener('click', () => this.downloadArduinoIdePackage());
    window.HardwareBridge?.onChange(() => this._refreshHardwareBridgeUI());
    this._refreshHardwareBridgeUI();
    get('btn-create-subcircuit')?.addEventListener('click', () => this.openCreateSubcircuitModal());
    get('btn-subckt-create')?.addEventListener('click', () => this._confirmCreateSubcircuit());
    window.SubcircuitManager?.onChange(() => this._renderComponentLibrary());
    saveExampleBtn?.addEventListener('click', () => this.saveAsExample());
    loadBtn?.addEventListener('click', () => this.loadProject());
    savedProjectsBtn?.addEventListener('click', () => this._openSavedProjects());
    shareBtn?.addEventListener('click', () => this.shareProject());
    newProjectBtn?.addEventListener('click', () => this._newProject());
    clearBtn?.addEventListener('click', () => this.clearCanvas());
    exportBtn?.addEventListener('click', () => this.exportImage());
    canvasTextBtn?.addEventListener('click', () => this.canvas?.startTextPlacement());
    get('btn-cancel-wiring')?.addEventListener('click', () => this.canvas?._endWiring());
    get('btn-cancel-placing')?.addEventListener('click', () => this.canvas?.cancelPlacing());
    formatBtn?.addEventListener('click', () => this.formatCode());
    verifyBtn?.addEventListener('click', () => this.verify());
    // Logo click ← go to home page
    document.querySelector('.header-logo')?.addEventListener('click', () => {
      window.location.href = '/';
    });
    examplesBtn?.addEventListener('click', () => {
      this._renderExamples();
      this._showModal('modal-examples');
    });
    get('btn-manage-libs')?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      this.openLibraryManagerModal();
    });
    get('btn-lib-mgr-search')?.addEventListener('click', () => {
      const q = get('lib-mgr-search')?.value || '';
      this._searchFirmwareLibraries(q);
    });
    get('btn-lib-mgr-installed')?.addEventListener('click', () => this._loadInstalledLibraries());
    get('lib-mgr-search')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._searchFirmwareLibraries(e.target.value || '');
      }
    });
    get('lib-mgr-quick')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lib-query]');
      if (!btn) return;
      const q = btn.dataset.libQuery || '';
      const input = get('lib-mgr-search');
      if (input) input.value = q;
      this._searchFirmwareLibraries(q);
    });
    shortcutsBtn?.addEventListener('click', () => this._showModal('modal-shortcuts'));
    const homeBtn = get('btn-home');
    homeBtn?.addEventListener('click', () => {
      window.open('docs/ArduSim_Guide.html', '_blank');
      window.GuideManager?.open('home');
    });
    const remoteBtn = get('btn-remote');
    remoteBtn?.addEventListener('click', () => this._showRemoteModal());
    const logoIcon = get('logo-icon');
    logoIcon?.addEventListener('click', () => {
      window.GuideManager?.open('home');
    });
    const helpComponentsBtn = get('btn-help-components');
    helpComponentsBtn?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.GuideManager?.open('components');
    });
    const helpTutorialsBtn = get('btn-help-tutorials');
    helpTutorialsBtn?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.GuideManager?.open('tutorials');
    });
    const helpTourBtn = get('btn-help-tour');
    helpTourBtn?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      this._startTour();
    });
    const helpShortcutsBtn = get('btn-help-shortcuts');
    helpShortcutsBtn?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      this._showModal('modal-shortcuts');
    });
    const helpProjectGuide = get('btn-help-project-guide');
    helpProjectGuide?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.open('docs/ArduSim_Guide.html', '_blank');
    });
    const helpLPC2148_Guide = get('btn-help-lpc2148-guide');
    helpLPC2148_Guide?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.open('docs/LPC2148_Guide.html', '_blank');
    });
    const helpSTM32Guide = get('btn-help-stm32-guide');
    helpSTM32Guide?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.open('docs/STM32F746_Guide.html', '_blank');
    });
    const help8085Guide = get('btn-help-8085-guide');
    help8085Guide?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.open('docs/Intel8085_Guide.html', '_blank');
    });
    const help8051Guide = get('btn-help-8051-guide');
    help8051Guide?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      window.open('docs/Intel8051_Guide.html', '_blank');
    });
    const guideLaunch = get('guide-launch');
    guideLaunch?.addEventListener('click', () => window.GuideManager?.close());
    const guideClose = get('guide-close');
    guideClose?.addEventListener('click', () => window.GuideManager?.close());
    toggleEditorBtn?.addEventListener('click', () => this._togglePanel('panel-editor', toggleEditorBtn, 'Collapse Editor', 'Expand Editor'));
    toggleComponentsBtn?.addEventListener('click', () => this._togglePanel('panel-components', toggleComponentsBtn, 'Collapse Panel', 'Expand Panel'));
    showEditorBtn?.addEventListener('click', () => this._togglePanel('panel-editor', toggleEditorBtn, 'Collapse Editor', 'Expand Editor'));
    showComponentsBtn?.addEventListener('click', () => this._togglePanel('panel-components', toggleComponentsBtn, 'Collapse Panel', 'Expand Panel'));
    toggleBottomBtn?.addEventListener('click', () => this._toggleBottomPanel(toggleBottomBtn));
    get('btn-layout-default')?.addEventListener('click', () => { this._closeHeaderDropdowns(); this.applyLayoutPreset('default'); });
    get('btn-layout-code')?.addEventListener('click', () => { this._closeHeaderDropdowns(); this.applyLayoutPreset('code'); });
    get('btn-layout-circuit')?.addEventListener('click', () => { this._closeHeaderDropdowns(); this.applyLayoutPreset('circuit'); });
    get('btn-layout-debug')?.addEventListener('click', () => { this._closeHeaderDropdowns(); this.applyLayoutPreset('debug'); });
    const viewCodeBtn = get('btn-view-code');
    const viewCircuitBtn = get('btn-view-circuit');
    const viewSerialBtn = get('btn-view-serial');
    viewCodeBtn?.addEventListener('click', () => { this._closeHeaderDropdowns(); this._setView('code'); });
    viewCircuitBtn?.addEventListener('click', () => { this._closeHeaderDropdowns(); this._setView('circuit'); });
    viewSerialBtn?.addEventListener('click', () => { this._closeHeaderDropdowns(); this._setView('serial'); });
    get('btn-view-fullscreen-canvas')?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      this._toggleCanvasFullscreen();
    });
    get('btn-view-fullscreen-editor')?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      this._toggleEditorFullscreen();
    });
    zoomInBtn?.addEventListener('click', () => this.canvas?.zoomIn());
    zoomOutBtn?.addEventListener('click', () => this.canvas?.zoomOut());
    fitViewBtn?.addEventListener('click', () => this.canvas?.fitView());
    canvasFullscreenBtn?.addEventListener('click', () => this._toggleCanvasFullscreen());
    const toggleMinimapBtn = get('btn-toggle-minimap');
    if (toggleMinimapBtn && !toggleMinimapBtn._minimapBound) {
      toggleMinimapBtn._minimapBound = true;
      toggleMinimapBtn.addEventListener('click', () => this.canvas?.toggleMinimap());
    }
    const toggleCurrentFlowBtn = get('btn-toggle-current-flow');
    toggleCurrentFlowBtn?.addEventListener('click', () => this.canvas?.toggleCurrentAnimation());
    const toggleHeatmapBtn = get('btn-toggle-heatmap');
    toggleHeatmapBtn?.addEventListener('click', () => this.canvas?.toggleHeatmap());
    const ercCheckBtn = get('btn-erc-check');
    ercCheckBtn?.addEventListener('click', () => this.openERCCheck());
    get('btn-erc-recheck')?.addEventListener('click', () => this.openERCCheck(this._ercPendingRun));
    get('btn-erc-clear-markers')?.addEventListener('click', () => {
      this.canvas?.clearERCMarkers?.();
      this._closeModal();
    });
    get('btn-erc-run-anyway')?.addEventListener('click', () => {
      this._closeModal();
      this.run({ bypassErc: true });
    });
    const toggleTopologyBtn = get('btn-toggle-mesh-topology');
    toggleTopologyBtn?.addEventListener('click', () => this.canvas?.toggleNetworkTopology());
    const toggleAudioBtn = get('btn-toggle-audio');
    if (toggleAudioBtn) {
      toggleAudioBtn.addEventListener('click', () => {
        if (this.sim) {
          const muted = this.sim.toggleAudioMute();
          this._updateAudioUI(muted, this.sim.audioVolume);
        }
      });
    }
    const audioVolSlider = get('sim-audio-volume');
    const audioVolText = get('sim-audio-vol-text');
    if (audioVolSlider) {
      if (this.sim) {
        audioVolSlider.value = Math.round((this.sim.audioVolume ?? 0.3) * 100);
        if (audioVolText) audioVolText.textContent = `${audioVolSlider.value}%`;
      }
      this._updateAudioUI(this.sim?.audioMuted, this.sim?.audioVolume ?? 0.3);
      audioVolSlider.addEventListener('input', (e) => {
        const val = Number(e.target.value) / 100;
        if (this.sim) {
          if (this.sim.audioMuted) this.sim.setAudioMuted(false);
          this.sim.setAudioVolume(val);
          this._updateAudioUI(false, val);
        }
        if (audioVolText) audioVolText.textContent = `${Math.round(val * 100)}%`;
      });
    }
    const editorFullscreenBtn = get('btn-editor-fullscreen');
    editorFullscreenBtn?.addEventListener('click', () => this._toggleEditorFullscreen());
    undoBtn?.addEventListener('click', () => this.canvas?.undo());
    redoBtn?.addEventListener('click', () => this.canvas?.redo());
    oscClearBtn?.addEventListener('click', () => this.osc?.clear());
    oscPauseBtn?.addEventListener('click', () => this._toggleOscPause(oscPauseBtn));
    const oscExportBtn = get('btn-osc-export-csv');
    oscExportBtn?.addEventListener('click', () => this.osc?.exportCSV());
    themeBtn?.addEventListener('click', () => this._toggleTheme(themeIconDark, themeIconLight));
    searchBox?.addEventListener('input', (e) => {
      this._filterComponents(e.target.value);
      const clearBtn = document.getElementById('search-clear');
      if (clearBtn) clearBtn.classList.toggle('visible', e.target.value.length > 0);
    });
    document.getElementById('search-clear')?.addEventListener('click', () => {
      if (searchBox) { searchBox.value = ''; this._filterComponents(''); }
      document.getElementById('search-clear')?.classList.remove('visible');
    });
    document.getElementById('groups-collapse-all')?.addEventListener('click', () => this._collapseAllComponentGroups());
    speedSel?.addEventListener('change', (e) => this.sim.setSpeed(e.target.value));
    const boardSel = get('board-select');
    boardSel?.addEventListener('change', (e) => this._setBoard(e.target.value));
    const engineSel = get('sim-engine-select');
    engineSel?.addEventListener('change', (e) => this._setExecutionEngine(e.target.value));
    oscCh1?.addEventListener('change', (e) => this.osc?.setChannel(1, e.target.value));
    oscCh2?.addEventListener('change', (e) => this.osc?.setChannel(2, e.target.value));
    oscTimebase?.addEventListener('change', (e) => this.osc?.setTimebase(e.target.value));
    propsApply?.addEventListener('click', () => this._applyPropsModal());

    // Logic Analyzer controls
    document.getElementById('btn-la-clear')?.addEventListener('click', () => {
      this.la?.clear();
      const statusEl = document.getElementById('la-status');
      if (statusEl) statusEl.textContent = 'Cleared';
      setTimeout(() => { if (statusEl) statusEl.textContent = 'Running'; }, 1000);
    });
    document.getElementById('btn-la-pause')?.addEventListener('click', () => {
      const btn = document.getElementById('btn-la-pause');
      const statusEl = document.getElementById('la-status');
      const paused = this.la?.togglePause();
      if (btn) btn.textContent = paused ? 'Resume' : 'Pause';
      if (statusEl) statusEl.textContent = paused ? 'Paused' : 'Running';
    });
    document.getElementById('btn-la-export-vcd')?.addEventListener('click', () => {
      this.la?.exportVCD();
    });
    document.getElementById('btn-la-export-csv')?.addEventListener('click', () => {
      this.la?.exportCSV();
    });
    document.getElementById('la-timebase')?.addEventListener('change', (e) => this.la?.setTimebase(e.target.value));
    document.querySelectorAll('.la-ch-select').forEach(sel => {
      sel.addEventListener('change', (e) => {
        const idx = parseInt(e.target.dataset.ch);
        this.la?.setChannel(idx, e.target.value);
      });
    });
    document.getElementById('btn-la-i2c')?.addEventListener('click', () => {
      this.la?.setPreset('i2c');
      const statusEl = document.getElementById('la-status');
      if (statusEl) statusEl.textContent = 'I2C preset: SCL + SDA';
      setTimeout(() => { if (statusEl) statusEl.textContent = 'Running'; }, 1500);
    });
    document.getElementById('btn-la-uart')?.addEventListener('click', () => {
      this.la?.setPreset('uart');
      const statusEl = document.getElementById('la-status');
      if (statusEl) statusEl.textContent = 'UART preset: TX + RX';
      setTimeout(() => { if (statusEl) statusEl.textContent = 'Running'; }, 1500);
    });
    document.getElementById('btn-la-spi')?.addEventListener('click', () => {
      this.la?.setPreset('spi');
      this.la?.setDecoder('spi_mode0');
      const statusEl = document.getElementById('la-status');
      if (statusEl) statusEl.textContent = 'SPI preset: SCK + MOSI + MISO + CS';
      setTimeout(() => { if (statusEl) statusEl.textContent = 'Running'; }, 1500);
    });
    document.getElementById('btn-la-onewire')?.addEventListener('click', () => {
      this.la?.setPreset('onewire');
      this.la?.setDecoder('onewire');
      const statusEl = document.getElementById('la-status');
      if (statusEl) statusEl.textContent = '1-Wire preset: DQ (D2)';
      setTimeout(() => { if (statusEl) statusEl.textContent = 'Running'; }, 1500);
    });
    document.getElementById('la-decoder')?.addEventListener('change', (e) => {
      this.la?.setDecoder(e.target.value);
    });

    // Detachable Floating Instrument controls (Phase 3)
    document.getElementById('btn-popout-bottom')?.addEventListener('click', () => this.popoutInstrument());
    document.getElementById('btn-popout-dock')?.addEventListener('click', () => this.dockInstrument());
    document.getElementById('btn-popout-close')?.addEventListener('click', () => this.dockInstrument());
    this._initInstrumentPopoutDrag();

    // Modal close
    document.querySelectorAll('.modal-close').forEach(btn => btn.addEventListener('click', () => {
      if (btn.dataset.modal === 'modal-remote-overlay') {
        document.getElementById('modal-remote-overlay')?.classList.add('hidden');
        document.getElementById('modal-remote')?.classList.remove('active');
      } else {
        this._closeModal();
      }
    }));
    // Close remote modal on overlay click
    document.getElementById('modal-remote-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-remote-overlay') {
        e.target.classList.add('hidden');
        document.getElementById('modal-remote')?.classList.remove('active');
      }
    });
    document.querySelectorAll('[data-modal]').forEach(btn => btn.addEventListener('click', () => this._closeModal()));
    modalOverlay?.addEventListener('click', (e) => { if (e.target === modalOverlay) this._closeModal(); });

    // Header dropdown menus (dd-user is handled by AuthManager)
    document.querySelectorAll('.hdr-dropdown:not(#dd-user)').forEach(dd => {
      const trigger = dd.querySelector('.hdr-dropdown-trigger');
      trigger?.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = dd.classList.contains('open');
        this._closeHeaderDropdowns();
        if (!wasOpen) {
          const menu = dd.querySelector('.hdr-dropdown-menu');
          const rect = trigger.getBoundingClientRect();
          if (menu) {
            menu.style.top = `${rect.bottom + 6}px`;
            if (dd.classList.contains('hdr-dropdown-right')) {
              menu.style.left = 'auto';
              menu.style.right = `${Math.max(6, window.innerWidth - rect.right)}px`;
            } else {
              menu.style.right = 'auto';
              menu.style.left = `${Math.max(6, rect.left)}px`;
            }
          }
          dd.classList.add('open');
          trigger.setAttribute('aria-expanded', 'true');
        }
      });
      dd.querySelectorAll('.hdr-dropdown-item').forEach(item => {
        item.addEventListener('click', () => this._closeHeaderDropdowns());
      });
    });
    document.addEventListener('click', () => this._closeHeaderDropdowns());
    // Prevent clicks inside dropdown menus from closing them
    document.querySelectorAll('.hdr-dropdown-menu').forEach(menu => {
      menu.addEventListener('click', (e) => e.stopPropagation());
    });

    // Bottom tabs
    bottomTabButtons.forEach(btn => btn.addEventListener('click', (e) => this._switchBottomTab(e.currentTarget)));

    // Saved projects list (event delegation)
    const savedList = get('saved-projects-list');
    savedList?.addEventListener('click', (e) => {
      const btn = e.target.closest('button.saved-load, button.saved-download, button.saved-delete');
      if (!btn || !btn.dataset.id) return;
      if (btn.classList.contains('saved-load')) this._loadSavedProject(btn.dataset.id);
      else if (btn.classList.contains('saved-download')) this._downloadSavedProject(btn.dataset.id);
      else if (btn.classList.contains('saved-delete')) this._deleteSavedProject(btn.dataset.id);
    });

    // Examples library search + filters
    const examplesSearch = get('examples-search');
    examplesSearch?.addEventListener('input', (e) => {
      this._examplesQuery = e.target.value.toLowerCase().trim();
      this._renderExamples();
    });
    const examplesFilters = get('examples-filters');
    examplesFilters?.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;
      this._examplesFilter = chip.dataset.filter || 'all';
      examplesFilters.querySelectorAll('.filter-chip').forEach(c => c.classList.toggle('active', c === chip));
      this._renderExamples();
    });

    // Saved projects search
    const savedSearch = get('saved-search');
    savedSearch?.addEventListener('input', (e) => {
      this._savedQuery = e.target.value.toLowerCase().trim();
      this._renderSavedProjects();
    });

    // Editable project name
    if (projectNameEl) {
      projectNameEl.addEventListener('input', (e) => {
        this._projectName = (e.target.value || 'Untitled Project').trim() || 'Untitled Project';
        document.title = `${this._projectName} — ArduSim`;
        window.StorageManager?.markDirty();
      });
      projectNameEl.addEventListener('blur', () => {
        this._triggerAutoSave();
      });
    }

    // Global keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Don't intercept when user is typing in an input or code editor
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA'
        || document.activeElement?.isContentEditable
        || document.activeElement?.closest?.('.monaco-editor')
        || document.activeElement?.closest?.('#editor-container');

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.downloadProject();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveProject();
        return;
      }
      if (e.key === 'Escape') {
        if (document.body.classList.contains('canvas-fullscreen')) {
          this._toggleCanvasFullscreen();
          return;
        }
        if (document.body.classList.contains('editor-fullscreen')) {
          this._toggleEditorFullscreen();
          return;
        }
        if (window.GuideManager?.isOpen?.()) {
          window.GuideManager.close();
          return;
        }
        this._closeModal();
        this._closeContextMenu();
        this._closeHeaderDropdowns();
        return;
      }
      if (inInput) return; // don't intercept remaining shortcuts while typing

      if (e.key === 'F5') { e.preventDefault(); this.run(); return; }
      if (e.key === 'F6') { e.preventDefault(); this.stop(); return; }
      if (e.key === 'F7') { e.preventDefault(); this.pauseResume(); return; }
      if (e.key === 'F8') { e.preventDefault(); this.debugContinue(); return; }
      if (e.key === 'F9') { e.preventDefault(); this.debugToggleBreakpoint(); return; }
      if (e.key === 'F10') { e.preventDefault(); this.debugStepOver(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (!e.shiftKey) this.canvas?.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        this.canvas?.redo();
        return;
      }
      if (e.altKey && (e.key.toLowerCase() === 'a' || e.key.toLowerCase() === 'm')) {
        e.preventDefault();
        if (this.sim) {
          const muted = this.sim.toggleAudioMute();
          this._updateAudioUI(muted, this.sim.audioVolume);
        }
        return;
      }
    });

    // Context menu
    document.addEventListener('click', (e) => {
      const ctxMenu = document.getElementById('canvas-context-menu');
      if (ctxMenu && !ctxMenu.contains(e.target)) {
        this._closeContextMenu();
      }
    });
  }

  /* ---------------------- CANVAS INIT ---------------------- */
  _initCanvas() {
    const canvasEl = document.getElementById('circuit-canvas');
    const wrapperEl = document.getElementById('canvas-wrapper');
    if (canvasEl && wrapperEl && window.CircuitCanvasClass) {
      this.canvas = new window.CircuitCanvasClass(canvasEl, wrapperEl);
      window.CircuitCanvas = this.canvas;
      this.canvas.onCompChanged = () => {
        this._refreshCanvasSummary();
        this._triggerAutoSave();
        window.StorageManager?.markDirty();
        this.editor?.syncHexModeTab?.();
        // Refresh instrument probe dropdown options
        if (this.osc) {
          this.osc.refreshProbeOptions(document.getElementById('osc-ch1'), document.getElementById('osc-ch2'));
        }
        if (this.la) this.la.refreshProbeOptions();
      };
      this.canvas.onPlacingChanged = (placing, type) => {
        document.querySelectorAll('.comp-item').forEach(item => {
          item.classList.toggle('placing', placing && item.dataset.type === type);
        });
      };
      // Initial sync — if already in placing mode from a previous session
      this.canvas.onPlacingChanged(this.canvas.placingType != null);
      this.canvas.onContextMenu = (inst, x, y) => this._showContextMenu(inst, x, y);
      this.canvas.onSelectionChange = (state) => {
        this._updateMobileCanvasActions(state);
        this._updateWireQuickPalette(state);
      };
      this._refreshCanvasSummary();
    }
  }

  /* ---------------------- BOARD SELECTOR ---------------------- */
  _initPLCEditor() {
    if (!window.PLCLadder?.PLCLadderEditor) return;
    this.plcEditor = new window.PLCLadder.PLCLadderEditor();
    this.plcEditor.init();
    window.PLCHmi?.init?.();
    document.getElementById('plc-toggle-hmi')?.addEventListener('click', () => window.PLCHmi?.toggleFloating?.());
    document.getElementById('plc-st-toggle-hmi')?.addEventListener('click', () => window.PLCHmi?.toggleFloating?.());
  }

  _initBoardSelector() {
    const settings = window.StorageManager?.loadSettings?.() || {};
    const board = ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'].includes(settings.board) ? settings.board : 'arduino_uno';
    this._selectedBoard = board;
    this.sim.setBoard(board === 'industrial_plc' ? 'arduino_uno' : board);
    const sel = document.getElementById('board-select');
    if (sel) sel.value = board;
    const mobileSel = document.getElementById('mobile-board-select');
    if (mobileSel && [...mobileSel.options].some(option => option.value === board)) mobileSel.value = board;
    if (board === 'industrial_plc') this.plcEditor?.setMode('ladder', { markDirty: false });
    this.editor?.syncHexModeTab?.();

    const isFwEngine = settings.executionEngine === 'firmware' || settings.executionEngine === 'avr_firmware';
    const engine = isFwEngine ? 'firmware' : 'js';
    this.sim?.setExecutionEngine?.(engine);
    this.sim2?.setExecutionEngine?.(engine);
    const engineSel = document.getElementById('sim-engine-select');
    if (engineSel) engineSel.value = engine;
    if (engine === 'firmware') this._refreshCompileToolchainStatus();
  }

  _setExecutionEngine(engine) {
    const mode = (engine === 'firmware' || engine === 'avr_firmware') ? 'firmware' : 'js';
    this.sim?.setExecutionEngine?.(mode);
    this.sim2?.setExecutionEngine?.(mode);
    window.StorageManager?.saveSettings?.({ ...(window.StorageManager.loadSettings() || {}), executionEngine: mode });
    const statusEl = document.getElementById('sim-engine-status');
    if (mode === 'firmware') {
      this._refreshCompileToolchainStatus();
    } else if (statusEl) {
      statusEl.textContent = '';
    }
  }

  openLibraryManagerModal() {
    this._showModal('modal-libraries');
    this._loadInstalledLibraries();
  }

  async _loadInstalledLibraries() {
    const fw = window.ArduSimFirmware;
    const statusEl = document.getElementById('lib-mgr-status');
    const listEl = document.getElementById('lib-mgr-list');
    const emptyEl = document.getElementById('lib-mgr-empty');
    if (!fw?.getInstalledLibraries || !listEl) return;
    if (statusEl) statusEl.textContent = 'Loading installed libraries…';
    listEl.replaceChildren();
    emptyEl?.classList.add('hidden');
    try {
      const res = await fw.getInstalledLibraries();
      if (!res?.ok) {
        if (statusEl) statusEl.textContent = res?.error || 'Unable to list installed libraries';
        return;
      }
      const libs = Array.isArray(res.libraries) ? res.libraries : [];
      if (statusEl) statusEl.textContent = `${libs.length} installed librar${libs.length === 1 ? 'y' : 'ies'}`;
      this._renderFirmwareLibraries(libs, 'No libraries installed yet. Search above or click a quick-find tag to install one.');
    } catch (err) {
      if (statusEl) statusEl.textContent = err?.message || 'Unable to reach library service';
    }
  }

  async _searchFirmwareLibraries(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) {
      this._loadInstalledLibraries();
      return;
    }
    const fw = window.ArduSimFirmware;
    const statusEl = document.getElementById('lib-mgr-status');
    const listEl = document.getElementById('lib-mgr-list');
    const emptyEl = document.getElementById('lib-mgr-empty');
    if (!fw?.searchLibraries || !listEl) return;
    if (statusEl) statusEl.textContent = `Searching "${q}"…`;
    listEl.replaceChildren();
    emptyEl?.classList.add('hidden');
    try {
      const res = await fw.searchLibraries(q);
      if (!res?.ok) {
        if (statusEl) statusEl.textContent = res?.error || 'Search failed';
        return;
      }
      const libs = Array.isArray(res.libraries) ? res.libraries : [];
      if (statusEl) statusEl.textContent = `Found ${libs.length} match(es) for "${q}"`;
      this._renderFirmwareLibraries(libs, `No Arduino libraries matched "${q}".`);
    } catch (err) {
      if (statusEl) statusEl.textContent = err?.message || 'Search failed';
    }
  }

  _renderFirmwareLibraries(libs, emptyText) {
    const fw = window.ArduSimFirmware;
    const listEl = document.getElementById('lib-mgr-list');
    const emptyEl = document.getElementById('lib-mgr-empty');
    const statusEl = document.getElementById('lib-mgr-status');
    if (!listEl) return;
    listEl.replaceChildren();
    if (!libs || libs.length === 0) {
      if (emptyEl) {
        emptyEl.textContent = emptyText || 'No libraries found.';
        emptyEl.classList.remove('hidden');
      }
      return;
    }
    emptyEl?.classList.add('hidden');

    for (const lib of libs) {
      const card = document.createElement('div');
      card.className = 'lib-mgr-card';

      const meta = document.createElement('div');
      meta.className = 'lib-mgr-meta';

      const titleRow = document.createElement('div');
      titleRow.className = 'lib-mgr-title-row';

      const title = document.createElement('span');
      title.className = 'lib-mgr-title';
      title.textContent = lib.name;
      titleRow.appendChild(title);

      if (lib.version) {
        const ver = document.createElement('span');
        ver.className = 'lib-mgr-badge';
        ver.textContent = `v${lib.version}`;
        titleRow.appendChild(ver);
      }
      if (lib.category) {
        const cat = document.createElement('span');
        cat.className = 'lib-mgr-badge';
        cat.textContent = lib.category;
        titleRow.appendChild(cat);
      }
      meta.appendChild(titleRow);

      if (lib.sentence) {
        const desc = document.createElement('div');
        desc.className = 'lib-mgr-desc';
        desc.textContent = lib.sentence;
        meta.appendChild(desc);
      }
      if (lib.author) {
        const sub = document.createElement('div');
        sub.className = 'lib-mgr-sub';
        sub.textContent = `By ${lib.author}`;
        meta.appendChild(sub);
      }

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = lib.installed ? 'hdr-btn hdr-btn-ghost' : 'hdr-btn hdr-btn-run';
      actionBtn.textContent = lib.installed ? 'Uninstall' : 'Install';
      actionBtn.addEventListener('click', async () => {
        if (!fw) return;
        const installing = !lib.installed;
        actionBtn.disabled = true;
        actionBtn.textContent = installing ? 'Installing…' : 'Removing…';
        if (statusEl) {
          statusEl.textContent = `${installing ? 'Installing' : 'Removing'} ${lib.name}…`;
        }
        try {
          const res = installing
            ? await fw.installLibrary(lib.name)
            : await fw.uninstallLibrary(lib.name);
          if (!res?.ok) {
            if (statusEl) statusEl.textContent = res?.error || 'Operation failed';
            this.showToast?.(res?.error || 'Library update failed', 'error');
            actionBtn.disabled = false;
            actionBtn.textContent = lib.installed ? 'Uninstall' : 'Install';
            return;
          }
          lib.installed = installing;
          this.sim?.invalidateFirmwareCache?.();
          this.sim2?.invalidateFirmwareCache?.();
          this.showToast?.(`${lib.name} ${installing ? 'installed' : 'uninstalled'}`, 'success');
          const searchInput = document.getElementById('lib-mgr-search');
          if (!installing && (!searchInput || !searchInput.value.trim())) {
            this._loadInstalledLibraries();
          } else {
            if (statusEl) statusEl.textContent = `${lib.name} ${installing ? 'installed' : 'removed'}.`;
            actionBtn.className = lib.installed ? 'hdr-btn hdr-btn-ghost' : 'hdr-btn hdr-btn-run';
            actionBtn.textContent = lib.installed ? 'Uninstall' : 'Install';
            actionBtn.disabled = false;
          }
        } catch (err) {
          if (statusEl) statusEl.textContent = err?.message || 'Library update failed';
          actionBtn.disabled = false;
          actionBtn.textContent = lib.installed ? 'Uninstall' : 'Install';
        }
      });

      card.appendChild(meta);
      card.appendChild(actionBtn);
      listEl.appendChild(card);
    }
  }

  async _refreshCompileToolchainStatus() {
    const statusEl = document.getElementById('sim-engine-status');
    const fw = window.ArduSimFirmware;
    if (!statusEl || !fw?.getCompileStatus) return;
    statusEl.textContent = 'Checking arduino-cli & QEMU...';
    const info = await fw.getCompileStatus();
    if (info && info.available) {
      const qemuParts = [];
      if (info.qemu?.xtensa) qemuParts.push('ESP32/S3');
      if (info.qemu?.riscv32) qemuParts.push('C3');
      const qemuStr = qemuParts.length ? ` | QEMU: ${qemuParts.join(', ')}` : ' | QEMU: not found';
      statusEl.textContent = `arduino-cli ${info.version || 'OK'}${qemuStr}`;
      this._warmupActiveFirmwareBoard();
    } else {
      statusEl.textContent = 'arduino-cli missing on PATH (raw Intel HEX still works)';
    }
  }

  _warmupActiveFirmwareBoard() {
    const fw = window.ArduSimFirmware;
    if (!fw?.warmupCompile || this.sim?.executionEngine !== 'firmware') return;
    const board = this._getActiveBoardType();
    if (!fw.isFirmwareSupportedBoard?.(board)) return;
    fw.warmupCompile({ board }).catch(() => {});
  }

  // Returns the board type driving the simulation: the board actually placed
  // on the canvas wins; otherwise fall back to the selected board.
  _getActiveBoardType() {
    const boardInst = this.canvas?.getBoardInst?.();
    if (boardInst) return boardInst.type;
    if (this.sim?._asmBoard) return this.sim._asmBoard;
    return this._selectedBoard || this.sim.board || 'arduino_uno';
  }

  _getDefaultSketchName() {
    const board = this._getActiveBoardType();
    if (board === 'intel_8085') return 'sketch.asm';
    if (board === 'intel_8051') {
      const files = window.EditorManager?.files || {};
      const c = files['sketch.c']?.content || '';
      const a = files['sketch.asm']?.content || '';
      if (window.Intel8051C && (window.Intel8051C.sniff(c) || window.Intel8051C.sniff(a))) return 'sketch.c';
      return 'sketch.asm';
    }
    if (board === 'stm32f746_disco' || board === 'lpc2148') return 'sketch.c';
    const files = window.EditorManager?.files || {};
    if (files['main.py']) return 'main.py';
    return 'sketch.ino';
  }

  // Sync sim.board (and the board selector UI) with the board actually placed
  // on the canvas, so LED_BUILTIN / A0—A5 map to the right pins.
  _syncBoardFromCanvas() {
    const active = this._getActiveBoardType();
    const simulatorBoard = active === 'industrial_plc' ? 'arduino_uno' : active;
    if (this.sim.board !== simulatorBoard) {
      this.sim.setBoard(simulatorBoard);
      window.StorageManager?.saveSettings?.({ ...(window.StorageManager.loadSettings() || {}), board: active });
      this._pinMonitorBoard = null;
    }
    this._selectedBoard = active;
    const sel = document.getElementById('board-select');
    if (sel && sel.value !== active) sel.value = active;
    const mobileSel = document.getElementById('mobile-board-select');
    if (mobileSel && [...mobileSel.options].some(option => option.value === active) && mobileSel.value !== active) mobileSel.value = active;
    this.editor?.syncHexModeTab?.();
  }

  _setBoard(board) {
    const b = ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'].includes(board) ? board : 'arduino_uno';
    const boardName = b === 'esp32_devkit_v1' ? 'ESP32 DevKit V1' : b === 'esp32_s3' ? 'ESP32-S3 DevKitC' : b === 'esp32_c3' ? 'ESP32-C3 SuperMini' : b === 'esp32_cam' ? 'ESP32-CAM' : b === 'arduino_nano' ? 'Arduino Nano' : b === 'stm32f746_disco' ? 'STM32F746G-DISCO' : b === 'lpc2148' ? 'LPC2148 SmartX' : b === 'pico2w' ? 'Pico 2 W' : b === 'teensy41' ? 'Teensy 4.1' : b === 'intel_8085' ? 'Intel 8085' : b === 'intel_8051' ? 'Intel 8051' : b === 'industrial_plc' ? 'Ardu-PLC 328' : 'Arduino Uno';
    this._selectedBoard = b;
    this.sim.setBoard(b === 'industrial_plc' ? 'arduino_uno' : b);
    window.StorageManager?.saveSettings?.({ ...(window.StorageManager.loadSettings() || {}), board: b });
    this.plcEditor?.setMode(b === 'industrial_plc' ? 'ladder' : 'code');

    // Rename the sketch file to match the new board's extension
    const newSketchName = this._getDefaultSketchName();
    this.editor?.renameSketchFile?.(newSketchName);
    this.editor?.syncHexModeTab?.();

    // Rebuild the pin monitor for the new pin set
    this._pinMonitorBoard = null;

    // If the canvas only holds the default starter circuit, reload it for the new board
    const comps = this.canvas?.components || [];
    const hasOnlyStarterBoard = comps.length === 1 && (comps[0].type === 'arduino_uno' || comps[0].type === 'esp32_devkit_v1' || comps[0].type === 'esp32_s3' || comps[0].type === 'esp32_c3' || comps[0].type === 'esp32_cam' || comps[0].type === 'arduino_nano' || comps[0].type === 'stm32f746_disco' || comps[0].type === 'lpc2148' || comps[0].type === 'pico2w' || comps[0].type === 'teensy41' || comps[0].type === 'intel_8085' || comps[0].type === 'intel_8051' || comps[0].type === 'industrial_plc');
    if (hasOnlyStarterBoard || comps.length === 0) {
      this._loadExampleCircuit('blink');
      if (b === 'esp32_s3' && this.editor && typeof this.editor.getCode === 'function' && typeof this.editor.setCode === 'function') {
        const curCode = (this.editor.getCode() || '').trim();
        const isStarter = !curCode || curCode === (this.editor.BLINK_STARTER_CODE || '').trim() || /pinMode\s*\(\s*(?:13|2|8|25|LED_BUILTIN)\s*,\s*OUTPUT\s*\)/.test(curCode);
        if (isStarter) {
          this.editor.setCode(`#define LED_BUILTIN 48\n\nvoid setup() {\n  pinMode(LED_BUILTIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, HIGH);\n  delay(500);\n  digitalWrite(LED_BUILTIN, LOW);\n  delay(500);\n}`);
        }
      }
      this.showToast(`${boardName} starter circuit loaded`, 'success');
    } else {
      this.showToast(`Board set to ${boardName} — existing wiring assumes the previous board`, 'info');
    }
    this._warmupActiveFirmwareBoard();
  }

  /* ---------------------- SERIAL INIT ---------------------- */
  _initSerial() {
    if (window.SerialMonitorClass) {
      this.serial = new window.SerialMonitorClass();
      window.SerialMonitor = this.serial;
      this.serial.log('ArduSim ready. Add components, wire them up, and press Run.', 'system');
    }
  }

  /* ---------------------- OUTPUT / DEBUG INIT ---------------------- */
  _initOutput() {
    if (window.OutputPanelClass) {
      this.output = new window.OutputPanelClass();
      window.OutputPanel = this.output;
      this.output.log('ArduSim ready. Code errors and debug messages will appear here.', 'system');
    }
  }

  /* ---------------------- DUAL-BOARD SUPPORT ---------------------- */
  _initSim2() {
    if (window.ArduinoSimulator) {
      this.sim2 = new window.ArduinoSimulator();
      this.sim2.boardIndex = 1;
      this.sim2.board = 'esp32_devkit_v1';
    }
  }

  _attachSim2Events() {
    if (!this.sim2) return;

    this.sim2.onSerial = (text, type) => {
      const suppressed = type === 'data' && this.serial?.isBaudMismatched(this.sim2);
      this._serialBuf2 += text;
      const lines = this._serialBuf2.split('\n');
      this._serialBuf2 = lines.pop();
      for (const line of lines) {
        const tagged = '[Board2] ' + line + '\n';
        this.serial?.receive(tagged, type, this.sim2);
        if (!suppressed) this.plotter?.addSerial(tagged);
        if (this.remote && type === 'data') this.remote.publishSerial(tagged);
        if (type === 'data') {
          window.BluetoothPhoneModal?.dispatchSerialData?.(line, this.sim2);
        }
      }
    };

    this.sim2.onStart = () => {
      this.output?.log('[Board2] Compile OK — running', 'success');
    };

    this.sim2.onPinChange = (pinKey, value) => {
      if (this.canvas) {
        if (typeof this.canvas._hasEdgeTriggeredICs !== 'function' || this.canvas._hasEdgeTriggeredICs()) {
          this.canvas.updateSimState(this.sim2.pinStates);
        } else {
          this.canvas._simStateDirty = true;
        }
      }
      this._updatePinMonitor();
    };

    this.sim2.onTick = () => {};

    this.sim2.onError = (err) => {
      this.showToast('[Board2] ' + err, 'error');
      this.output?.log('[Board2] Error: ' + err, 'error');
    };

    this.sim2.onStop = () => {
      this.output?.log('[Board2] Stopped', 'system');
    };

    this.sim2.onEvent = (type, data) => {
      if (!this.canvas) return;
      const insts = this.canvas.components || [];

      // LCD display events (16Ã—2 parallel and I2C/PCF8574 versions)
      for (const inst of insts) {
        if (inst.type !== 'lcd1602' && inst.type !== 'lcd1602_i2c' && inst.type !== 'lcd2004_i2c') continue;

        if (inst.type === 'lcd1602_i2c' || inst.type === 'lcd2004_i2c') {
          const sdaPin = this.canvas._getConnectedPinNum(inst.id, 'sda');
          const sclPin = this.canvas._getConnectedPinNum(inst.id, 'scl');
          if (sdaPin === null || sclPin === null) continue;

          if (data && data.addr != null) {
            const raw = String(inst.props && inst.props.address || '0x27').trim();
            const instAddr = raw.startsWith('0x') || raw.startsWith('0X')
              ? parseInt(raw, 16) || 0x27
              : Number(raw) || 0x27;
            const evtAddr = Number(data.addr) || 0;
            if (instAddr !== evtAddr) continue;
          }
        }

        if (type === 'lcd_power') {
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.powered = data && data.on !== undefined ? Boolean(data.on) : true;
        } else if (type === 'lcd_clear') {
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.line1 = '';
          inst.runtimeState.line2 = '';
          inst.runtimeState.line3 = '';
          inst.runtimeState.line4 = '';
        } else if (type === 'lcd_print') {
          if (!inst.runtimeState) inst.runtimeState = {};
          const cursor = (data && data.cursor) || { col: 0, row: 0 };
          const is20x4 = inst.type === 'lcd2004_i2c';
          const cols = is20x4 ? 20 : 16;
          const maxRow = is20x4 ? 3 : 1;
          const row = Math.max(0, Math.min(maxRow, cursor.row || 0));
          const lineKey = 'line' + (row + 1);
          const text = String(data && data.text !== undefined ? data.text : '');
          const line = String(inst.runtimeState[lineKey] || '').padEnd(cols, ' ').slice(0, cols).split('');
          const col = Math.max(0, Math.min(cols - 1, cursor.col || 0));
          for (let i = 0; i < text.length && col + i < cols; i++) {
            line[col + i] = text[i];
          }
          inst.runtimeState[lineKey] = line.join('');
        } else if (type === 'lcd_backlight') {
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.backlight = data && data.backlight;
        }
        if (type === 'lcd_power' || type === 'lcd_clear' || type === 'lcd_print' || type === 'lcd_backlight') {
          this.canvas._simStateDirty = true;
        }
      }

      // OLED (SSD1306 I2C) display events
      this._handleOledEvents(insts, type, data);

      // Servo events
      if (type === 'servo' && data && Number.isFinite(Number(data.angle))) {
        const angle = Math.max(0, Math.min(180, Number(data.angle)));
        for (const inst of insts) {
          if (inst.type === 'servo') {
            inst.runtimeState.angle = angle;
            inst.runtimeState._servoDriven = true;
            break;
          }
        }
      }

      // NeoPixel / FastLED strip events
      if (type === 'fastled_show' && data && Array.isArray(data.leds)) {
        const npInsts = insts.filter(i => i.type === 'neopixel' || i.type === 'neopixel_strip' || i.type === 'neopixel_ring' || i.type === 'neopixel_8x8_matrix');
        const brightness = Math.max(0, Math.min(255, Number(data.brightness != null ? data.brightness : 255) || 0));
        let ledOffset = 0;
        npInsts.forEach((inst) => {
          const numPx = inst.type === 'neopixel' ? 1
            : inst.type === 'neopixel_strip' ? (inst.props.numPixels || 8)
            : inst.type === 'neopixel_8x8_matrix' ? 64
            : (inst.props.numPixels || 12);
          if (inst.type === 'neopixel') {
            const led = data.leds[ledOffset];
            inst.runtimeState.r = led ? (Number(led.r) || 0) & 255 : 0;
            inst.runtimeState.g = led ? (Number(led.g) || 0) & 255 : 0;
            inst.runtimeState.b = led ? (Number(led.b) || 0) & 255 : 0;
            inst.runtimeState.brightness = brightness;
            ledOffset += 1;
          } else {
            const pixels = [];
            for (let p = 0; p < numPx; p++) {
              const led = data.leds[ledOffset + p];
              pixels.push({
                r: led ? (Number(led.r) || 0) & 255 : 0,
                g: led ? (Number(led.g) || 0) & 255 : 0,
                b: led ? (Number(led.b) || 0) & 255 : 0,
              });
            }
            inst.runtimeState.pixels = pixels;
            inst.runtimeState.brightness = brightness;
            ledOffset += numPx;
          }
        });
      }
    };
  }

  _handleOledEvents(insts, type, data) {
    if (!this.canvas) return;
    const isSsd = type === 'oled_power' || type === 'oled_draw';
    const isU8g2 = type === 'u8g2_power' || type === 'u8g2_draw';
    if (!isSsd && !isU8g2) return;

    const rasterize = window.ArduinoComponents && window.ArduinoComponents.rasterizeOledText;

    for (const inst of insts) {
      if (isSsd && inst.type !== 'oled_ssd1306') continue;
      if (isU8g2 && inst.type !== 'u8g2_oled') continue;

      // SDA/SCL wiring check — skip if not wired to a board
      if (this.canvas._getConnectedPinNum) {
        const sdaPin = this.canvas._getConnectedPinNum(inst.id, isU8g2 ? 'SDA' : 'sda');
        const sclPin = this.canvas._getConnectedPinNum(inst.id, isU8g2 ? 'SCL' : 'scl');
        if (sdaPin === null || sclPin === null) continue;
      }

      // Address-based routing for SSD1306 — skip if event addr doesn't match this OLED
      if (isSsd && data && data.addr != null) {
        const raw = String(inst.props && inst.props.address || '0x3C').trim();
        const instAddr = raw.startsWith('0x') || raw.startsWith('0X')
          ? parseInt(raw, 16) || 0x3C
          : Number(raw) || 0x3C;
        const evtAddr = Number(data.addr) || 0;
        if (instAddr !== evtAddr) continue;
      }

      if (!inst.runtimeState) inst.runtimeState = {};
      const stateKey = isU8g2 ? 'u8g2' : 'oled';
      const o = inst.runtimeState[stateKey] || (inst.runtimeState[stateKey] = {
        power: false,
        invert: false,
        dimmed: false,
        contrast: 255,
        _version: 0,
        pixels: new Uint8Array(128 * 64),
        texts: [],
      });

      const setPx = (px, py, v) => {
        const rx = Math.round(px);
        const ry = Math.round(py);
        if (rx >= 0 && rx < 128 && ry >= 0 && ry < 64) {
          o.pixels[ry * 128 + rx] = v === 2 ? (o.pixels[ry * 128 + rx] ? 0 : 1) : (v ? 1 : 0);
        }
      };
      const drawLinePx = (x0, y0, x1, y1, color = 1) => {
        let ix0 = Math.round(x0), iy0 = Math.round(y0);
        const ix1 = Math.round(x1), iy1 = Math.round(y1);
        const dx = Math.abs(ix1 - ix0), dy = -Math.abs(iy1 - iy0);
        const sx = ix0 < ix1 ? 1 : -1, sy = iy0 < iy1 ? 1 : -1;
        let err = dx + dy;
        for (;;) {
          setPx(ix0, iy0, color);
          if (ix0 === ix1 && iy0 === iy1) break;
          const e2 = 2 * err;
          if (e2 >= dy) { err += dy; ix0 += sx; }
          if (e2 <= dx) { err += dx; iy0 += sy; }
        }
      };
      const drawRectPx = (x, y, w, h, color) => {
        if (w <= 0 || h <= 0) return;
        const x2 = x + w - 1, y2 = y + h - 1;
        drawLinePx(x, y, x2, y, color);
        drawLinePx(x, y2, x2, y2, color);
        drawLinePx(x, y, x, y2, color);
        drawLinePx(x2, y, x2, y2, color);
      };
      const fillRectPx = (x, y, w, h, color) => {
        const x0 = Math.max(0, Math.round(x));
        const y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(128, Math.round(x + w));
        const y1 = Math.min(64, Math.round(y + h));
        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) setPx(px, py, color);
        }
      };
      const drawCirclePx = (cx, cy, r, color) => {
        if (r < 0) return;
        let xx = Math.round(r), yy = 0, err = 1 - xx;
        const icx = Math.round(cx), icy = Math.round(cy);
        while (xx >= yy) {
          setPx(icx + xx, icy + yy, color); setPx(icx - xx, icy + yy, color);
          setPx(icx + xx, icy - yy, color); setPx(icx - xx, icy - yy, color);
          setPx(icx + yy, icy + xx, color); setPx(icx - yy, icy + xx, color);
          setPx(icx + yy, icy - xx, color); setPx(icx - yy, icy - xx, color);
          yy++;
          if (err < 0) err += 2 * yy + 1;
          else { xx--; err += 2 * (yy - xx) + 1; }
        }
      };
      const fillCirclePx = (cx, cy, r, color) => {
        const ir = Math.round(r);
        const icx = Math.round(cx), icy = Math.round(cy);
        for (let yy = -ir; yy <= ir; yy++) {
          for (let xx = -ir; xx <= ir; xx++) {
            if (xx * xx + yy * yy <= ir * ir) setPx(icx + xx, icy + yy, color);
          }
        }
      };
      const fillTrianglePx = (ax, ay, bx, by, cx2, cy2, color) => {
        const pts = [[ax, ay], [bx, by], [cx2, cy2]];
        pts.sort((a, b) => a[1] - b[1]);
        const [x0, y0] = pts[0], [x1, y1] = pts[1], [x2, y2] = pts[2];
        const fillHalf = (ya, yb, xa, xb, xc) => {
          if (ya === yb) return;
          for (let yy = Math.round(ya); yy < Math.round(yb); yy++) {
            const t = (yy - ya) / (yb - ya);
            const m02 = xa + (xc - xa) * ((yy - y0) / (y2 - y0 || 1));
            const m01 = xa + (xb - xa) * t;
            const minX = Math.floor(Math.min(m02, m01));
            const maxX = Math.ceil(Math.max(m02, m01));
            for (let xx = minX; xx <= maxX; xx++) setPx(xx, yy, color);
          }
        };
        fillHalf(y0, y1, x0, x1, x2);
        fillHalf(y1, y2, x1, x2, x0);
      };

      if (type === 'oled_power' || type === 'u8g2_power') {
        o.power = data && data.on !== undefined ? !!data.on : true;
        o._version = (o._version || 0) + 1;
      } else if ((type === 'oled_draw' || type === 'u8g2_draw') && data) {
        const op = data.op;
        const color = data.color === 0 ? 0 : (data.color === 2 ? 2 : 1);
        if (op === 'clear') {
          o.pixels.fill(0);
          o.texts = [];
        } else if (op === 'send') {
          // Buffer flush trigger
        } else if (op === 'invert') {
          o.invert = !!data.invert;
        } else if (op === 'dim') {
          o.dimmed = !!data.dimmed;
        } else if (op === 'contrast') {
          o.contrast = Math.max(0, Math.min(255, Number(data.contrast) || 0));
        } else if (op === 'print') {
          const tx = data.cursor ? (Number(data.cursor.col) || 0) : 0;
          const ty = data.cursor ? (Number(data.cursor.row) || 0) : 0;
          const text = String(data.text !== undefined ? data.text : '');
          const sz = Math.max(1, Math.round(Number(data.size) || 1));
          const fg = data.color === 0 ? 0 : 1;
          const bg = data.bg;
          if (rasterize) {
            rasterize(o.pixels, 128, 64, tx, ty, text, sz, fg, bg);
          }
          o.texts.push({ x: tx, y: ty, text, size: sz, color: fg, bg, _rasterized: !!rasterize });
        } else if (op === 'drawStr') {
          const fontStr = String(data.font || '');
          const sz = /14|20/.test(fontStr) ? 2 : 1;
          const tx = Number(data.x) || 0;
          // U8g2 default y is baseline; shift up by glyph height so text aligns cleanly
          const ty = (Number(data.y) || 0) - 7 * sz;
          const text = String(data.text !== undefined ? data.text : '');
          if (rasterize) {
            rasterize(o.pixels, 128, 64, tx, ty, text, sz, color, undefined);
          }
          o.texts.push({ x: tx, y: ty, text, size: sz, color, _rasterized: !!rasterize });
        } else if (op === 'pixel') {
          setPx(data.x, data.y, data.color !== undefined ? color : 1);
        } else if (op === 'line') {
          drawLinePx(data.x0, data.y0, data.x1, data.y1, color);
        } else if (op === 'hline') {
          drawLinePx(data.x, data.y, data.x + data.w - 1, data.y, color);
        } else if (op === 'vline') {
          drawLinePx(data.x, data.y, data.x, data.y + data.h - 1, color);
        } else if (op === 'rect' || op === 'frame' || op === 'rframe') {
          drawRectPx(data.x, data.y, data.w, data.h, color);
        } else if (op === 'roundRect') {
          const x = Math.round(data.x), y = Math.round(data.y), w = Math.round(data.w), h = Math.round(data.h);
          const rr = Math.max(0, Math.min(Math.round(data.r || 0), Math.floor(w / 2), Math.floor(h / 2)));
          drawLinePx(x + rr, y, x + w - 1 - rr, y, color);
          drawLinePx(x + rr, y + h - 1, x + w - 1 - rr, y + h - 1, color);
          drawLinePx(x, y + rr, x, y + h - 1 - rr, color);
          drawLinePx(x + w - 1, y + rr, x + w - 1, y + h - 1 - rr, color);
        } else if (op === 'fillRect' || op === 'box' || op === 'rbox') {
          fillRectPx(data.x, data.y, data.w, data.h, color);
        } else if (op === 'fillRoundRect') {
          fillRectPx(data.x, data.y, data.w, data.h, color);
        } else if (op === 'circle') {
          drawCirclePx(data.x, data.y, data.r, color);
        } else if (op === 'fillCircle' || op === 'disc') {
          fillCirclePx(data.x, data.y, data.r, color);
        } else if (op === 'fillScreen') {
          o.pixels.fill(data.color ? 1 : 0);
        } else if (op === 'triangle') {
          drawLinePx(data.x0, data.y0, data.x1, data.y1, color);
          drawLinePx(data.x1, data.y1, data.x2, data.y2, color);
          drawLinePx(data.x2, data.y2, data.x0, data.y0, color);
        } else if (op === 'fillTriangle') {
          fillTrianglePx(data.x0, data.y0, data.x1, data.y1, data.x2, data.y2, color);
        } else if (op === 'framebuffer' && data.pixels) {
          const src = data.pixels;
          const len = Math.min(o.pixels.length, src.length || 0);
          for (let i = 0; i < len; i++) {
            o.pixels[i] = src[i] ? 1 : 0;
          }
          o.texts = [];
          o.power = true;
        }
        o._version = (o._version || 0) + 1;
      }
    }
  }

  _bindBoard2TabUI() {
    const board1Btn = document.getElementById('board-tab-1');
    const board2Btn = document.getElementById('board-tab-2');

    if (board1Btn) {
      board1Btn.addEventListener('click', () => this._switchToBoard(0));
    }
    if (board2Btn) {
      board2Btn.addEventListener('click', () => this._switchToBoard(1));
    }

    if (typeof window !== 'undefined' && window.monaco) {
      this._initBoard2Monaco();
    }

    const textarea = document.getElementById('board2-code-textarea');
    const highlight = document.getElementById('board2-highlight');
    const highlightCode = document.getElementById('board2-highlight-code');
    if (textarea && highlight && highlightCode) {
      const update = () => { this._highlightBoard2(textarea, highlightCode); };
      textarea.addEventListener('input', update);
      textarea.addEventListener('scroll', () => {
        highlight.scrollTop = textarea.scrollTop;
        highlight.scrollLeft = textarea.scrollLeft;
      });
      update();
    }
  }

  _initBoard2Monaco() {
    const container = document.getElementById('board2-monaco-container');
    if (!container || !window.monaco) return;
    if (this.board2Editor) return;

    const isLight = document.body.classList.contains('light-theme');
    const themeName = isLight ? 'arduino-light' : 'arduino-dark';

    this.board2Editor = window.monaco.editor.create(container, {
      value: this._board2Code || this._getDefaultBoard2Code(),
      language: 'arduino',
      theme: themeName,
      fontSize: 14,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
      fontLigatures: true,
      lineNumbers: 'on',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      automaticLayout: true,
      folding: true,
      tabSize: 2,
      insertSpaces: true,
      mouseWheelZoom: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      smoothScrolling: true
    });

    this.board2Editor.onDidChangeModelContent(() => {
      const val = this.board2Editor.getValue();
      this._board2Code = val;
      const textarea = document.getElementById('board2-code-textarea');
      if (textarea) textarea.value = val;
      if (window.StorageManager) window.StorageManager.markDirty();
    });

    this.board2Editor.onDidChangeCursorPosition(e => {
      if (this._activeBoard === 1) {
        const pos = document.getElementById('editor-cursor');
        if (pos) pos.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
      }
    });
  }

  _highlightBoard2(textarea, codeEl) {
    const code = textarea.value;
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const tokens = [];
    let pos = 0;
    const len = code.length;
    const KW = new Set(['void','int','long','float','double','byte','boolean','bool','char','String','unsigned','const','return','if','else','for','while','do','switch','case','break','continue','struct','class','true','false','static','volatile','typedef','enum','sizeof','new','delete','public','private','protected','virtual','override']);
    const TY = new Set(['uint8_t','uint16_t','uint32_t','int8_t','int16_t','int32_t','size_t']);
    const FN = new Set(['setup','loop','pinMode','digitalWrite','digitalRead','analogWrite','analogRead','delay','delayMicroseconds','millis','micros','tone','noTone','pulseIn','begin','macAddress','esp_now_init','esp_now_register_send_cb','esp_now_register_recv_cb','esp_now_add_peer','esp_now_send','memcpy','parseInt','printf','attachInterrupt','detachInterrupt','Serial','WiFi','Wire','print','println','available','read','write','flush','peek','end','setPin','analogSetWidth','ledcSetup','ledcAttachPin','ledcWrite','ledcDetachPin','touchRead','deepSleep','restart','getEfuseMac','chipRevision','getCpuFreqMHz','flashFrequency']);
    while (pos < len) {
      const ch = code[pos];
      if (ch === '/' && pos + 1 < len && code[pos + 1] === '*') {
        const end = code.indexOf('*/', pos + 2);
        const close = end === -1 ? len : end + 2;
        tokens.push('<span class="board2-cmt">' + esc(code.slice(pos, close)) + '</span>');
        pos = close;
      } else if (ch === '/' && pos + 1 < len && code[pos + 1] === '/') {
        const nl = code.indexOf('\n', pos);
        const end = nl === -1 ? len : nl;
        tokens.push('<span class="board2-cmt">' + esc(code.slice(pos, end)) + '</span>');
        pos = end;
      } else if (ch === '#') {
        const m = code.slice(pos).match(/^#[a-zA-Z_]\w*/);
        if (m) { tokens.push('<span class="board2-dir">' + esc(m[0]) + '</span>'); pos += m[0].length; }
        else { tokens.push(esc(ch)); pos++; }
      } else if (ch === '"') {
        let end = pos + 1;
        while (end < len && code[end] !== '"') { if (code[end] === '\\') end++; end++; }
        if (end < len) end++;
        tokens.push('<span class="board2-str">' + esc(code.slice(pos, end)) + '</span>');
        pos = end;
      } else if (ch === "'") {
        let end = pos + 1;
        while (end < len && code[end] !== "'") { if (code[end] === '\\') end++; end++; }
        if (end < len) end++;
        tokens.push('<span class="board2-str">' + esc(code.slice(pos, end)) + '</span>');
        pos = end;
      } else if (/\d/.test(ch)) {
        const m = code.slice(pos).match(/^\d+\.?\d*[fFlLuUxXbBoO]*/);
        if (m) { tokens.push('<span class="board2-num">' + esc(m[0]) + '</span>'); pos += m[0].length; }
        else { tokens.push(esc(ch)); pos++; }
      } else if (/[a-zA-Z_]/.test(ch)) {
        const m = code.slice(pos).match(/^[a-zA-Z_]\w*/);
        if (m) {
          const w = m[0];
          if (KW.has(w)) tokens.push('<span class="board2-kw">' + esc(w) + '</span>');
          else if (TY.has(w)) tokens.push('<span class="board2-type">' + esc(w) + '</span>');
          else if (FN.has(w)) tokens.push('<span class="board2-fn">' + esc(w) + '</span>');
          else tokens.push(esc(w));
          pos += m[0].length;
        } else { tokens.push(esc(ch)); pos++; }
      } else {
        tokens.push(esc(ch));
        pos++;
      }
    }
    codeEl.innerHTML = tokens.join('');
  }

  _setBoard2Code(code) {
    this._board2Code = code || '';
    if (this.board2Editor) {
      this.board2Editor.setValue(this._board2Code);
    }
    const b2ta = document.getElementById('board2-code-textarea');
    if (b2ta) b2ta.value = this._board2Code;
    this._refreshBoard2Highlight();
  }

  _refreshBoard2Highlight() {
    const textarea = document.getElementById('board2-code-textarea');
    const codeEl = document.getElementById('board2-highlight-code');
    if (textarea && codeEl) this._highlightBoard2(textarea, codeEl);
  }

  _switchToBoard(idx) {
    const board1Btn = document.getElementById('board-tab-1');
    const board2Btn = document.getElementById('board-tab-2');
    const board2Area = document.getElementById('board2-editor-area');

    if (this._activeBoard === idx) return;

    // Save current editor content to the current board slot
    if (this._activeBoard === 0) {
      this._board1FilesCache = this.editor?.getAllFiles?.() || {};
      this._board1ActiveFile = this.editor?.getActiveFileName?.() || null;
    } else if (this._activeBoard === 1) {
      if (this.board2Editor) {
        this._board2Code = this.board2Editor.getValue();
      } else {
        const textarea = document.getElementById('board2-code-textarea');
        if (textarea) this._board2Code = textarea.value;
      }
    }

    this._activeBoard = idx;

    // Update tab UI
    if (board1Btn) board1Btn.classList.toggle('active', idx === 0);
    if (board2Btn) board2Btn.classList.toggle('active', idx === 1);

    const fileExplorer = document.getElementById('file-explorer');
    const editorTabs = document.getElementById('editor-tabs');
    const editorBody = document.getElementById('editor-body');

    if (idx === 0) {
      // Switch to Board 1: restore editor content
      if (board2Area) board2Area.style.display = 'none';
      if (editorBody) editorBody.style.display = '';
      const editorEl = document.getElementById('editor-container');
      if (editorEl) editorEl.style.display = '';
      if (fileExplorer) fileExplorer.style.display = '';
      if (editorTabs) editorTabs.style.display = '';
      if (this.editor?.loadFiles && this._board1FilesCache && Object.keys(this._board1FilesCache).length > 0) {
        this.editor.loadFiles(this._board1FilesCache, this._board1ActiveFile);
      }
      this.editor?.syncHexModeTab?.();
      setTimeout(() => this.editor?.editor?.layout?.(), 20);
    } else {
      // Switch to Board 2: show Monaco editor (or fallback)
      this.editor?.setHexMode?.(false, { skipPlcReset: true });
      this.editor?.syncHexModeTab?.();
      if (board2Area) board2Area.style.display = 'flex';
      if (editorBody) editorBody.style.display = 'none';
      if (!this.board2Editor && typeof window !== 'undefined' && window.monaco) {
        this._initBoard2Monaco();
      }
      if (this.board2Editor) {
        const code = this._board2Code || this._getDefaultBoard2Code();
        if (this.board2Editor.getValue() !== code) {
          this.board2Editor.setValue(code);
        }
        setTimeout(() => this.board2Editor?.layout?.(), 20);
        this.board2Editor.focus();
      } else {
        const textarea = document.getElementById('board2-code-textarea');
        if (textarea) {
          textarea.value = this._board2Code || this._getDefaultBoard2Code();
        }
        this._refreshBoard2Highlight();
      }
    }
  }

  _getBoard2Code() {
    if (this.board2Editor) {
      const val = this.board2Editor.getValue();
      if (val && val.trim().length > 0) return val;
    }
    const textarea = document.getElementById('board2-code-textarea');
    const fromTextarea = textarea ? textarea.value : '';
    if (fromTextarea && fromTextarea.trim().length > 0) return fromTextarea;
    return this._board2Code || '';
  }

  _getDefaultBoard2Code() {
    return `/*
 * ArduSim — Board 2 (Receiver)
 * This board runs on the secondary ESP32.
 * Both boards run simultaneously when you click "Run".
 */

#include <esp_now.h>
#include <WiFi.h>

typedef struct {
  int value;
} DataPacket;

DataPacket incomingData;

void OnDataRecv(const uint8_t *mac, const uint8_t *data, int len) {
  memcpy(&incomingData, data, sizeof(incomingData));
  Serial.print("Received: ");
  Serial.println(incomingData.value);
}

void setup() {
  Serial.begin(9600);
  WiFi.mode(WIFI_STA);
  esp_now_init();
  esp_now_register_recv_cb(OnDataRecv);
  Serial.println("Board 2 ready - waiting for data...");
}

void loop() {
  delay(100);
}`;
  }

  /* ---------------------- SIMULATOR EVENTS ---------------------- */
  _attachSimulatorEvents() {
    // Buffer serial output per-simulator so [Board] tag appears once per line
    this._serialBuf1 = '';
    this._serialBuf2 = '';

    this.sim.onSerial = (text, type) => {
      const suppressed = type === 'data' && this.serial?.isBaudMismatched(this.sim);
      const needsTag = this.sim2 && this.sim2.isRunning;
      if (needsTag) {
        this._serialBuf1 += text;
        // Emit complete lines with tag
        const lines = this._serialBuf1.split('\n');
        this._serialBuf1 = lines.pop(); // keep incomplete last line in buffer
        for (const line of lines) {
          const tagged = '[Board1] ' + line + '\n';
          this.serial?.receive(tagged, type, this.sim);
          if (!suppressed) this.plotter?.addSerial(tagged);
          if (this.remote && type === 'data') this.remote.publishSerial(tagged);
          if (type === 'data') {
            if (window.BluetoothPhoneModal?.dispatchSerialData) {
              window.BluetoothPhoneModal.dispatchSerialData(line, this.sim);
            } else {
              window.BluetoothPhoneModal?.onSerialData?.(line);
            }
            window.PLCHmi?.onSerialData?.(line + '\n');
          }
        }
      } else {
        this.serial?.receive(text, type, this.sim);
        if (!suppressed) this.plotter?.addSerial(text);
        if (this.remote && type === 'data') this.remote.publishSerial(text);
        if (type === 'data') {
          if (window.BluetoothPhoneModal?.dispatchSerialData) {
            window.BluetoothPhoneModal.dispatchSerialData(text, this.sim);
          } else {
            window.BluetoothPhoneModal?.onSerialData?.(text);
          }
          window.PLCHmi?.onSerialData?.(text);
        }
      }
    };

    this.sim.onStart = () => {
      if (this._pendingRunEpoch !== this._runEpoch) return; // stop requested while starting
      // Fresh acquisition per run: simTime restarts at 0, so old samples must
      // not remain on a different time axis.
      if (this.osc) this.osc.clear();
      if (this.la) this.la.clear();
      this._setRunningState(true);
      this._updateCompileStatus(this.sim2 && this.sim2.isRunning ? 'Running (2 boards)' : 'Running');
      this._updateStatus('Simulation running');
      this.output?.log('Compile OK — running simulation', 'success');
      // Build register and memory viewers for 8085/8051
      const board = this._getActiveBoardType();
      if (board === 'intel_8085' || board === 'intel_8051') {
        this._buildRegisterViewer();
        this._buildMemoryViewer();
        if (board === 'intel_8051') {
          this._applyXramData();
          if (this._memoryView === 'xram') {
            this._memoryPrev = {};
            this._rebuildMemGrid();
          }
        }
      }
      // Start remote control bridge
      if (this.remote && this.sim.sessionId) {
        this.remote.start(this.sim.sessionId);
      }
    };

    this.sim._getLcdConnections = () => {
      if (!this.canvas || typeof this.canvas._getConnectedPinNum !== 'function') return [];
      const conns = [];
      for (const inst of this.canvas.components || []) {
        if (inst.type !== 'lcd1602') continue;
        const rs = this.canvas._getConnectedPinNum(inst.id, 'rs');
        const en = this.canvas._getConnectedPinNum(inst.id, 'en');
        const d4 = this.canvas._getConnectedPinNum(inst.id, 'd4');
        const d5 = this.canvas._getConnectedPinNum(inst.id, 'd5');
        const d6 = this.canvas._getConnectedPinNum(inst.id, 'd6');
        const d7 = this.canvas._getConnectedPinNum(inst.id, 'd7');
        if ([rs, en, d4, d5, d6, d7].every((p) => Number.isInteger(p))) {
          conns.push({ instId: inst.id, rs, en, d4, d5, d6, d7 });
        }
      }
      return conns;
    };

    this.sim._getI2cLcdConnections = () => {
      if (!this.canvas || typeof this.canvas._getConnectedPinNum !== 'function') return [];
      const conns = [];
      for (const inst of this.canvas.components || []) {
        if (inst.type !== 'lcd1602_i2c' && inst.type !== 'lcd2004_i2c') continue;
        const sda = this.canvas._getConnectedPinNum(inst.id, 'sda');
        const scl = this.canvas._getConnectedPinNum(inst.id, 'scl');
        if (!Number.isInteger(sda) || !Number.isInteger(scl)) continue;
        const raw = String(inst.props && inst.props.address || '0x27').trim();
        const addr = raw.startsWith('0x') || raw.startsWith('0X')
          ? parseInt(raw, 16) || 0x27
          : Number(raw) || 0x27;
        const is20x4 = inst.type === 'lcd2004_i2c';
        conns.push({
          instId: inst.id,
          addr,
          cols: is20x4 ? 20 : 16,
          rows: is20x4 ? 4 : 2,
          sda,
          scl,
        });
      }
      return conns;
    };

    this.sim.onPinChange = (pinKey, value) => {
      if (this.canvas) {
        if (typeof this.canvas._hasEdgeTriggeredICs !== 'function' || this.canvas._hasEdgeTriggeredICs()) {
          this.canvas.updateSimState(this.sim.pinStates);
        } else {
          this.canvas._simStateDirty = true;
        }
      }
      if (this.osc)    this.osc.sample(this.sim.simTime, this.sim.pinStates);
      if (this.la)     this.la.sample(this.sim.simTime, this.sim.pinStates);
      this._updatePinMonitor();
      // Broadcast pin change to remote clients
      if (this.remote) this.remote.publishPinChange(pinKey, value);
    };

    this.sim.onWebPage = (resp) => {
      if (this.webBrowser) {
        this.webBrowser.render(resp);
        if (!this._webTabAutoOpened) {
          this._webTabAutoOpened = true;
          const webTabBtn = document.getElementById('tab-webbrowser');
          if (webTabBtn) this._switchBottomTab(webTabBtn);
          const bottomPanel = document.getElementById('bottom-panel');
          if (bottomPanel && bottomPanel.classList.contains('collapsed')) {
            bottomPanel.classList.remove('collapsed');
          }
        }
      }
    };

    this.sim.onWebNavigate = (path) => {
      if (this.sim._web && this.sim._web._triggerRoute) {
        this.sim._web._triggerRoute(path);
      }
      if (this.sim._ethernet && typeof this.sim._ethernet._handleWebNavigate === 'function') {
        this.sim._ethernet._handleWebNavigate(path);
      }
      if (this.sim._wifiNet && typeof this.sim._wifiNet._handleWebNavigate === 'function') {
        this.sim._wifiNet._handleWebNavigate(path);
      }
    };

    this.sim.onTick = (simTime, fps) => {
      // Continuously sample oscilloscope and logic analyzer (probes read from components, not just pins)
      if (this.osc && !this.osc.paused) {
        this.osc.sample(simTime, this.sim.pinStates);
      }
      if (this.la && !this.la.paused) {
        this.la.sample(simTime, this.sim.pinStates);
      }
      // Update register and memory viewers for 8085/8051 assembly mode
      if (this.sim._assemblyMode) {
        this._updateRegisters();
        this._updateMemory();
      }
      // Keep the Pin Monitor live even when an input component changes without
      // causing an Arduino output pin event.
      this._updatePinMonitor();
      const simTimeEl = document.getElementById('sim-time');
      const fpsEl     = document.getElementById('sim-fps');
      if (simTimeEl) simTimeEl.textContent = `⏱ ${(simTime / 1000).toFixed(2)}s`;
      if (fpsEl)     fpsEl.textContent     = `${fps} FPS`;
      const laStatus = document.getElementById('la-status');
      if (laStatus && this.la && !this.la.paused) {
        const samples = this.la.channels.reduce((n, ch) => n + (this.la.data[ch.pin]?.length || 0), 0);
        const tb = this.la.timebase;
        const tbStr = tb < 1 ? (tb * 1000).toFixed(0) + 'µs' : tb < 1000 ? tb.toFixed(0) + 'ms' : (tb / 1000).toFixed(1) + 's';
        laStatus.textContent = `Running · ${samples} samples · ${tbStr}/div`;
      }
    };

    this.sim.onDebugPause = (info) => this._onDebuggerPause(info);
    this.sim.onDebugResume = () => this._onDebuggerResume();

    this.sim.onError = (err) => {
      this._updateCompileStatus(`Error: ${err}`);
      this.showToast(err, 'error');
      this.output?.log(`Error: ${err}`, 'error');
      this._setRunningState(false);
      // Try to extract line number from error and show squiggle
      const lineMatch = err.match(/line[:\s]+(\d+)/i);
      if (this.editor && lineMatch) {
        this.editor.showError(parseInt(lineMatch[1]), err);
      }
    };

    this.sim.onStop = () => {
      this._setRunningState(false);
      this._updateStatus('Stopped');
      const simDot = document.getElementById('sim-dot');
      if (simDot) simDot.classList.remove('running');
      // Stop remote control bridge
      if (this.remote) this.remote.stop();
    };

    this.sim.onEvent = (type, data) => {
      if (!this.canvas) return;
      const insts = this.canvas.components || [];

      // LCD display events (16×2 parallel and I2C/PCF8574 versions)
      for (const inst of insts) {
        if (inst.type !== 'lcd1602' && inst.type !== 'lcd1602_i2c' && inst.type !== 'lcd2004_i2c') continue;
        if (data && data.instId && inst.id !== data.instId) continue;

        // I2C LCD: skip if SDA or SCL not wired to a board
        if (inst.type === 'lcd1602_i2c' || inst.type === 'lcd2004_i2c') {
          const sdaPin = this.canvas._getConnectedPinNum(inst.id, 'sda');
          const sclPin = this.canvas._getConnectedPinNum(inst.id, 'scl');
          if (sdaPin === null || sclPin === null) continue;

          // Route by I2C address — only handle events for this LCD's address
          if (data && data.addr != null) {
            const raw = String(inst.props && inst.props.address || '0x27').trim();
            const instAddr = raw.startsWith('0x') || raw.startsWith('0X')
              ? parseInt(raw, 16) || 0x27
              : Number(raw) || 0x27;
            const evtAddr = Number(data.addr) || 0;
            if (instAddr !== evtAddr) continue;
          }
        }

        if (type === 'lcd_power') {
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.powered = data && data.on !== undefined ? Boolean(data.on) : true;
        } else if (type === 'lcd_clear') {
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.line1 = '';
          inst.runtimeState.line2 = '';
          inst.runtimeState.line3 = '';
          inst.runtimeState.line4 = '';
        } else if (type === 'lcd_print') {
          if (!inst.runtimeState) inst.runtimeState = {};
          const cursor = (data && data.cursor) || { col: 0, row: 0 };
          const is20x4 = inst.type === 'lcd2004_i2c';
          const cols = is20x4 ? 20 : 16;
          const maxRow = is20x4 ? 3 : 1;
          const row = Math.max(0, Math.min(maxRow, cursor.row || 0));
          const lineKey = 'line' + (row + 1);
          const text = String(data && data.text !== undefined ? data.text : '');
          const line = String(inst.runtimeState[lineKey] || '').padEnd(cols, ' ').slice(0, cols).split('');
          const col = Math.max(0, Math.min(cols - 1, cursor.col || 0));
          for (let i = 0; i < text.length && col + i < cols; i++) {
            line[col + i] = text[i];
          }
          inst.runtimeState[lineKey] = line.join('');
        } else if (type === 'lcd_backlight') {
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.backlight = data && data.backlight;
        }
        if (type === 'lcd_power' || type === 'lcd_clear' || type === 'lcd_print' || type === 'lcd_backlight') {
          this.canvas._simStateDirty = true;
        }
      }

      // OLED (SSD1306 I2C) display events — maintains a 128Ã—64 framebuffer
      this._handleOledEvents(insts, type, data);

      // TFT (ILI9341 240Ã—320 SPI) display events — maintains a 320Ã—240 RGB framebuffer
      // Also supports STM32F746G-DISCO onboard LCD (480Ã—272 framebuffer)
      if (type === 'tft_power' || type === 'tft_draw') {
      for (const inst of insts) {
        if (inst.type !== 'ili9341' && inst.type !== 'stm32f746_disco') continue;
        const FB_W = inst.type === 'stm32f746_disco' ? 480 : 320;
        const FB_H = inst.type === 'stm32f746_disco' ? 272 : 240;
        const tft = inst.runtimeState.tft || (inst.runtimeState.tft = {
          power: false,
          pixels: new Uint8Array(FB_W * FB_H * 3),
          cursor: { x: 0, y: 0 },
          textSize: 1,
          fgColor: 0xFFFF,
          bgColor: 0x0000,
          _version: 0,
        });

        const rgb565toRGB = (c) => {
          c = Number(c) || 0;
          const r = ((c >> 11) & 0x1F) << 3;
          const g = ((c >> 5) & 0x3F) << 2;
          const b = (c & 0x1F) << 3;
          return [r, g, b];
        };
        const setPx = (px, py, r, g, b) => {
          if (px >= 0 && px < FB_W && py >= 0 && py < FB_H) {
            const i = (py * FB_W + px) * 3;
            tft.pixels[i] = r; tft.pixels[i + 1] = g; tft.pixels[i + 2] = b;
          }
        };
        const setPx565 = (px, py, c) => {
          const [r, g, b] = rgb565toRGB(c);
          setPx(px, py, r, g, b);
        };
        const drawLinePx = (x0, y0, x1, y1, c) => {
          const [cr, cg, cb] = rgb565toRGB(c);
          let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
          const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
          let err = dx + dy;
          for (;;) {
            setPx(x0, y0, cr, cg, cb);
            if (x0 === x1 && y0 === y1) break;
            const e2 = 2 * err;
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
          }
        };
        const drawCharPx = (cx, cy, ch, fg, bg, sz) => {
          const [fr, fg2, fb] = rgb565toRGB(fg);
          const [br, bg2, bb] = rgb565toRGB(bg);
          const font5x7 = [
            0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x5F,0x00,0x00,
            0x00,0x07,0x00,0x07,0x00,0x14,0x7F,0x14,0x7F,0x14,
            0x24,0x2A,0x7F,0x2A,0x12,0x23,0x13,0x08,0x64,0x62,
            0x36,0x49,0x56,0x20,0x50,0x00,0x08,0x07,0x03,0x00,
            0x00,0x1C,0x22,0x41,0x00,0x00,0x41,0x22,0x1C,0x00,
            0x2A,0x1C,0x7F,0x1C,0x2A,0x08,0x08,0x3E,0x08,0x08,
            0x00,0x80,0x70,0x30,0x00,0x08,0x08,0x08,0x08,0x08,
            0x00,0x00,0x60,0x60,0x00,0x20,0x10,0x08,0x04,0x02,
            0x3E,0x51,0x49,0x45,0x3E,0x00,0x42,0x7F,0x40,0x00,
            0x72,0x49,0x49,0x49,0x46,0x21,0x41,0x49,0x4D,0x33,
            0x18,0x14,0x12,0x7F,0x10,0x27,0x45,0x45,0x45,0x39,
            0x3C,0x4A,0x49,0x49,0x31,0x41,0x21,0x11,0x09,0x07,
            0x36,0x49,0x49,0x49,0x36,0x46,0x49,0x49,0x29,0x1E,
            0x00,0x00,0x14,0x00,0x00,0x00,0x40,0x34,0x00,0x00,
            0x00,0x08,0x14,0x22,0x41,0x14,0x14,0x14,0x14,0x14,
            0x00,0x41,0x22,0x14,0x08,0x02,0x01,0x59,0x09,0x06,
            0x3E,0x41,0x5D,0x59,0x4E,0x7C,0x12,0x11,0x12,0x7C,
            0x7F,0x49,0x49,0x49,0x36,0x3E,0x41,0x41,0x41,0x22,
            0x7F,0x41,0x41,0x41,0x3E,0x7F,0x49,0x49,0x49,0x41,
            0x7F,0x09,0x09,0x09,0x01,0x3E,0x41,0x41,0x51,0x73,
            0x7F,0x08,0x08,0x08,0x7F,0x00,0x41,0x7F,0x41,0x00,
            0x20,0x40,0x41,0x3F,0x01,0x7F,0x08,0x14,0x22,0x41,
            0x7F,0x40,0x40,0x40,0x40,0x7F,0x02,0x1C,0x02,0x7F,
            0x7F,0x04,0x08,0x10,0x7F,0x3E,0x41,0x41,0x41,0x3E,
            0x7F,0x09,0x09,0x09,0x06,0x3E,0x41,0x51,0x21,0x5E,
            0x7F,0x09,0x19,0x29,0x46,0x26,0x49,0x49,0x49,0x32,
            0x03,0x01,0x7F,0x01,0x03,0x3F,0x40,0x40,0x40,0x3F,
            0x1F,0x20,0x40,0x20,0x1F,0x3F,0x40,0x38,0x40,0x3F,
            0x63,0x14,0x08,0x14,0x63,0x03,0x04,0x78,0x04,0x03,
            0x61,0x59,0x49,0x4D,0x43,0x00,0x7F,0x41,0x41,0x41,
            0x02,0x04,0x08,0x10,0x20,0x00,0x41,0x41,0x41,0x7F,
            0x04,0x02,0x01,0x02,0x04,0x40,0x40,0x40,0x40,0x40,
            0x00,0x03,0x07,0x08,0x00,0x20,0x54,0x54,0x78,0x40,
            0x7F,0x28,0x44,0x44,0x38,0x38,0x44,0x44,0x44,0x28,
            0x38,0x44,0x44,0x28,0x7F,0x38,0x54,0x54,0x54,0x18,
            0x00,0x08,0x7E,0x09,0x02,0x18,0xA4,0xA4,0x9C,0x78,
            0x7F,0x08,0x04,0x04,0x78,0x00,0x44,0x7D,0x40,0x00,
            0x20,0x40,0x40,0x3D,0x00,0x7F,0x10,0x28,0x44,0x00,
            0x00,0x41,0x7F,0x40,0x00,0x7C,0x04,0x78,0x04,0x78,
            0x7C,0x08,0x04,0x04,0x78,0x38,0x44,0x44,0x44,0x38,
            0xFC,0x18,0x24,0x24,0x18,0x18,0x24,0x24,0x18,0xFC,
            0x7C,0x08,0x04,0x04,0x08,0x48,0x54,0x54,0x54,0x24,
            0x04,0x04,0x3F,0x44,0x24,0x3C,0x40,0x40,0x20,0x7C,
            0x1C,0x20,0x40,0x20,0x1C,0x3C,0x40,0x30,0x40,0x3C,
            0x44,0x28,0x10,0x28,0x44,0x4C,0x90,0x90,0x90,0x7C,
            0x44,0x64,0x54,0x4C,0x44,0x00,0x08,0x36,0x41,0x00,
            0x00,0x00,0x77,0x00,0x00,0x00,0x41,0x36,0x08,0x00,
            0x02,0x01,0x02,0x04,0x02
          ];
          const code = ch.charCodeAt(0);
          if (code < 32 || code > 126) return;
          const idx = (code - 32) * 5;
          for (let col = 0; col < 5; col++) {
            const bits = font5x7[idx + col] || 0;
            for (let row = 0; row < 7; row++) {
              if (bits & (1 << row)) {
                for (let dy = 0; dy < sz; dy++) {
                  for (let dx = 0; dx < sz; dx++) {
                    setPx(cx + col * sz + dx, cy + row * sz + dy, fr, fg2, fb);
                  }
                }
              }
            }
          }
        };

        if (type === 'tft_power') {
          tft.power = true;
        } else if (type === 'tft_draw' && data) {
          const op = data.op;
          if (op === 'fillScreen') {
            const [r, g, b] = rgb565toRGB(data.color);
            for (let i = 0; i < tft.pixels.length; i += 3) {
              tft.pixels[i] = r; tft.pixels[i + 1] = g; tft.pixels[i + 2] = b;
            }
          } else if (op === 'pixel') {
            setPx565(data.x, data.y, data.color);
          } else if (op === 'line') {
            drawLinePx(data.x0, data.y0, data.x1, data.y1, data.color);
          } else if (op === 'rect') {
            const c = data.color;
            drawLinePx(data.x, data.y, data.x + data.w, data.y, c);
            drawLinePx(data.x, data.y + data.h, data.x + data.w, data.y + data.h, c);
            drawLinePx(data.x, data.y, data.x, data.y + data.h, c);
            drawLinePx(data.x + data.w, data.y, data.x + data.w, data.y + data.h, c);
          } else if (op === 'fillRect') {
            const [r, g, b] = rgb565toRGB(data.color);
            for (let py = data.y; py < data.y + data.h; py++) {
              for (let px = data.x; px < data.x + data.w; px++) setPx(px, py, r, g, b);
            }
          } else if (op === 'circle') {
            const cx = data.x, cy = data.y, rad = data.r, c = data.color;
            let xx = rad, yy = 0, err = 1 - rad;
            while (xx >= yy) {
              setPx565(cx + xx, cy + yy, c); setPx565(cx - xx, cy + yy, c);
              setPx565(cx + xx, cy - yy, c); setPx565(cx - xx, cy - yy, c);
              setPx565(cx + yy, cy + xx, c); setPx565(cx - yy, cy + xx, c);
              setPx565(cx + yy, cy - xx, c); setPx565(cx - yy, cy - xx, c);
              yy++;
              if (err < 0) err += 2 * yy + 1;
              else { xx--; err += 2 * (yy - xx) + 1; }
            }
          } else if (op === 'fillCircle') {
            const cx = data.x, cy = data.y, rad = data.r;
            const [r, g, b] = rgb565toRGB(data.color);
            for (let yy = -rad; yy <= rad; yy++) {
              for (let xx = -rad; xx <= rad; xx++) {
                if (xx * xx + yy * yy <= rad * rad) setPx(cx + xx, cy + yy, r, g, b);
              }
            }
          } else if (op === 'print') {
            const sz = data.size || 1;
            const fg = data.fg != null ? data.fg : 0xFFFF;
            const bg = data.bg != null ? data.bg : 0x0000;
            let cx = data.x || 0, cy = data.y || 0;
            for (let i = 0; i < data.text.length; i++) {
              drawCharPx(cx, cy, data.text[i], fg, bg, sz);
              cx += 6 * sz;
            }
          } else if (op === 'roundRect') {
            const c = data.color;
            const rx = data.r || 0;
            drawLinePx(data.x + rx, data.y, data.x + data.w - rx, data.y, c);
            drawLinePx(data.x + rx, data.y + data.h, data.x + data.w - rx, data.y + data.h, c);
            drawLinePx(data.x, data.y + rx, data.x, data.y + data.h - rx, c);
            drawLinePx(data.x + data.w, data.y + rx, data.x + data.w, data.y + data.h - rx, c);
          } else if (op === 'fillRoundRect') {
            const [r, g, b] = rgb565toRGB(data.color);
            const rr = Math.min(data.r || 0, data.w / 2, data.h / 2);
            for (let py = data.y; py < data.y + data.h; py++) {
              for (let px = data.x; px < data.x + data.w; px++) {
                let skip = false;
                if (rr > 0) {
                  const corners = [
                    [data.x + rr, data.y + rr],
                    [data.x + data.w - 1 - rr, data.y + rr],
                    [data.x + rr, data.y + data.h - 1 - rr],
                    [data.x + data.w - 1 - rr, data.y + data.h - 1 - rr]
                  ];
                  for (const [cx, cy] of corners) {
                    const dx = px - cx, dy = py - cy;
                    if (dx * dx + dy * dy > rr * rr) { skip = true; break; }
                  }
                }
                if (!skip) setPx(px, py, r, g, b);
              }
            }
          } else if (op === 'triangle') {
            const c = data.color;
            drawLinePx(data.x0, data.y0, data.x1, data.y1, c);
            drawLinePx(data.x1, data.y1, data.x2, data.y2, c);
            drawLinePx(data.x2, data.y2, data.x0, data.y0, c);
          } else if (op === 'fillTriangle') {
            const [fr, fg2, fb] = rgb565toRGB(data.color);
            const minX = Math.min(data.x0, data.x1, data.x2);
            const maxX = Math.max(data.x0, data.x1, data.x2);
            const minY = Math.min(data.y0, data.y1, data.y2);
            const maxY = Math.max(data.y0, data.y1, data.y2);
            for (let py = minY; py <= maxY; py++) {
              for (let px = minX; px <= maxX; px++) {
                const a = (data.x1 - data.x0) * (py - data.y0) - (data.y1 - data.y0) * (px - data.x0);
                const b2 = (data.x2 - data.x1) * (py - data.y1) - (data.y2 - data.y1) * (px - data.x1);
                const c2 = (data.x0 - data.x2) * (py - data.y2) - (data.y0 - data.y2) * (px - data.x2);
                if ((a >= 0 && b2 >= 0 && c2 >= 0) || (a <= 0 && b2 <= 0 && c2 <= 0)) {
                  setPx(px, py, fr, fg2, fb);
                }
              }
            }
          } else if (op === 'char') {
            drawCharPx(data.x, data.y, data.char, data.color, data.bg, data.size || 1);
          }
          tft._version = (tft._version || 0) + 1;
        }
      }
      }

      // Servo events
      if (type === 'servo' && data && Number.isFinite(Number(data.angle))) {
        const angle = Math.max(0, Math.min(180, Number(data.angle)));
        for (const inst of insts) {
          if (inst.type === 'servo') {
            inst.runtimeState.angle = angle;
            inst.runtimeState._servoDriven = true;
            break;
          }
        }
      }

      // DFPlayer Mini events
      if (type === 'dfplayer' && data && data.cmd !== undefined) {
        const cmd = Number(data.cmd) || 0;
        const param = Number(data.param) || 0;
        const dfDef = window.ArduinoComponents?.COMPONENT_DEFS?.dfplayer_mini;
        for (const inst of insts) {
          if (inst.type === 'dfplayer_mini') {
            if ((!window._dfplayerBus || !window._dfplayerBus[inst.id]) && dfDef && typeof dfDef.step === 'function') {
              dfDef.step(inst, this.sim);
            }
            if (window._dfplayerBus && window._dfplayerBus[inst.id]) {
              window._dfplayerBus[inst.id].processCommand(cmd, param);
            }
            break;
          }
        }
      }

      // NeoPixel / FastLED strip events — map strip LEDs onto placed WS2812B
      // components in placement order (led[0] ← first neopixel, etc.)
      if (type === 'fastled_show' && data && Array.isArray(data.leds)) {
        const npInsts = insts.filter(i => i.type === 'neopixel' || i.type === 'neopixel_strip' || i.type === 'neopixel_ring' || i.type === 'neopixel_8x8_matrix');
        const brightness = Math.max(0, Math.min(255, Number(data.brightness != null ? data.brightness : 255) || 0));
        let ledOffset = 0;
        npInsts.forEach((inst) => {
          const numPx = inst.type === 'neopixel' ? 1
            : inst.type === 'neopixel_strip' ? (inst.props.numPixels || 8)
            : inst.type === 'neopixel_8x8_matrix' ? 64
            : (inst.props.numPixels || 12);
          if (inst.type === 'neopixel') {
            const led = data.leds[ledOffset];
            inst.runtimeState.r = led ? (Number(led.r) || 0) & 255 : 0;
            inst.runtimeState.g = led ? (Number(led.g) || 0) & 255 : 0;
            inst.runtimeState.b = led ? (Number(led.b) || 0) & 255 : 0;
            inst.runtimeState.brightness = brightness;
            ledOffset += 1;
          } else {
            const pixels = [];
            for (let p = 0; p < numPx; p++) {
              const led = data.leds[ledOffset + p];
              pixels.push({
                r: led ? (Number(led.r) || 0) & 255 : 0,
                g: led ? (Number(led.g) || 0) & 255 : 0,
                b: led ? (Number(led.b) || 0) & 255 : 0,
              });
            }
            inst.runtimeState.pixels = pixels;
            inst.runtimeState.brightness = brightness;
            ledOffset += numPx;
          }
        });
      }
    };
  }

  /* ---------------------- RUN / STOP / PAUSE ---------------------- */
  _getExecutionCode() {
    if (this.plcEditor && this.plcEditor.program.mode !== 'code') return this.plcEditor.getGeneratedCode();
    return this.editor.getCombinedCode();
  }

  async run(opts = {}) {
    this._webTabAutoOpened = false;
    if (!this.editor) return;
    // Unlock Web Audio synchronously inside the Run button user gesture
    this.sim?._resumeAudio?.();
    let code;
    try {
      code = this._getExecutionCode();
    } catch (err) {
      this._updateCompileStatus('Ladder generation failed');
      this._updateStatus('PLC program is invalid');
      this.output?.log(`PLC program generation failed: ${err.message}`, 'error');
      this.showToast(`PLC program generation failed: ${err.message}`, 'error');
      return;
    }

    // Pre-Run Electrical Rule Check (ERC)
    if (!opts?.bypassErc && this.canvas && typeof this.canvas.runERC === 'function') {
      const ercReport = this.runPreRunERC(code);
      if (ercReport && ercReport.errorCount > 0) {
        this.output?.log(`[ERC] Blocked run: ${ercReport.errorCount} electrical error(s) found. Check ERC report.`, 'error');
        for (const iss of ercReport.issues.filter(i => i.severity === 'error')) {
          this.output?.log(`[ERC ERROR] ${iss.title}: ${iss.message}`, 'error');
        }
        if (document.getElementById('modal-erc')) {
          this._renderERCModal(ercReport, true);
          this._showModal('modal-erc');
          return;
        }
      } else if (ercReport && ercReport.warningCount > 0) {
        for (const iss of ercReport.issues.filter(i => i.severity === 'warning')) {
          this.output?.log(`[ERC WARN] ${iss.title}: ${iss.message}`, 'warn');
        }
        this.showToast?.(`ERC: ${ercReport.warningCount} wiring warning(s) — check ERC icon`, 'warning');
      }
    }
    this._syncBoardFromCanvas();
    this._updateCompileStatus('Compiling…');
    this._updateStatus('Compiling sketch');
    this.serial?.log('Compiling sketch…', 'system');
    this.output?.log('Compiling sketch…', 'system');
    if (this.editor) this.editor.clearErrors();

    this.sim.stop();
    if (this.sim2) this.sim2.stop();
    this.plcEditor?.onSimStop?.();
    this._pendingRunEpoch = this._runEpoch;

    // Sync active debugger breakpoints before compiling Board 1
    if (this.sim?.setBreakpoints) {
      this.sim.setBreakpoints(this.editor?.getBreakpoints?.() || []);
    }

    // Compile Board 1 first (compile only, don't block)
    this._setRunningState(true);
    this._startCompileTimer('Compiling…');
    let result1;
    try {
      const files = this.editor?.getAllFiles?.();
      result1 = await this.sim.compile(code, { files });
    } catch (err) {
      const elapsed = this._stopCompileTimer();
      console.error('[ArduSim] Board 1 compile error:', err);
      this._updateCompileStatus(`Board 1 compile failed (${elapsed})`);
      this.output?.log(`Board 1 failed (${elapsed}): ${err && err.message ? err.message : err}`, 'error');
      this.showToast('Board 1 compilation failed', 'error');
      this._setRunningState(false);
      return;
    }
    if (this._pendingRunEpoch !== this._runEpoch) {
      this._stopCompileTimer({ hide: true });
      this._updateCompileStatus('Stopped');
      return;
    }
    if (!result1 || !result1.ok) {
      const elapsed = this._stopCompileTimer();
      this._setRunningState(false);
      this._updateCompileStatus(`Board 1 compile failed (${elapsed})`);
      const errMsg = result1 && result1.error ? result1.error : 'Unknown compile error';
      const rawMsg = result1 && result1.rawError ? result1.rawError : '';
      if (result1?.diagnostics?.length && this.editor?.showDiagnostics) {
        this.editor.showDiagnostics(result1.diagnostics);
      }
      this.output?.log(`Board 1 compile failed (${elapsed}):`, 'error');
      this.output?.log(errMsg, 'error');
      if (rawMsg && rawMsg !== errMsg) this.output?.log('Raw: ' + rawMsg, 'error');
      return;
    }

    // Compile Board 2
    const board2Code = this._getBoard2Code();
    let hasBoard2 = false;
    const b2Len = board2Code ? board2Code.trim().length : 0;
    this.output?.log(`[Board2] Code length: ${b2Len} chars`, 'system');
    if (board2Code && b2Len > 20) {
      this._attachSim2Events();
      try {
        const result2 = await this.sim2.compile(board2Code);
        if (result2 && result2.ok) {
          hasBoard2 = true;
          this.output?.log('[Board2] Compile OK', 'success');
        } else {
          this.output?.log('[Board2] Compile failed — only Board 1 running', 'warn');
        }
      } catch (err) {
        console.error('[ArduSim] Board 2 compile error:', err);
        this.output?.log('[Board2] Compile error: ' + (err.message || err), 'error');
      }
    }

    // Both compiled — run them in parallel (don't await)
    const compileElapsed = this._stopCompileTimer({ cached: Boolean(result1.cached) });
    this._updateCompileStatus(hasBoard2 ? 'Running (2 boards)' : 'Running');
    this._updateStatus('Simulation running');
    this.output?.log(`Compile OK in ${compileElapsed}${result1.cached ? ' (cached)' : ''} — running simulation${hasBoard2 ? ' (2 boards)' : ''}`, 'success');

    // Reset state for Board 1
    window.NetworkPacketBus?.reset();
    this.serial?.resetBaudWarning?.();
    this.sim.simTime = 0;
    this.sim.serialBaud = null;
    this.sim.pinStates = {};
    this.sim.pinModes = {};
    this.sim._iterSinceDelay = 0;
    this.sim._startExecution();
    this.canvas?.updateSimState?.(this.sim.pinStates);
    this.plcEditor?.onSimStart?.();
    window.AuthManager?.recordActivity('simulation_run');
    if (hasBoard2) {
      this.sim2.simTime = 0;
      this.sim2.serialBaud = null;
      this.sim2.pinStates = {};
      this.sim2.pinModes = {};
      this.sim2._iterSinceDelay = 0;
      this.sim2._startExecution();
    }
  }

  stop() {
    this._webTabAutoOpened = false;
    if (this._compileTimerId) {
      this._stopCompileTimer({ hide: true });
    }
    if (this.webBrowser && typeof this.webBrowser.stopTimers === 'function') {
      this.webBrowser.stopTimers();
    }
    const wasRunning = this.isRunning;
    this._runEpoch++;
    this.sim.stop();
    if (this.sim2) this.sim2.stop();
    this.plcEditor?.onSimStop?.();
    // Flush serial buffers
    if (this._serialBuf1) {
      this.serial?.receive('[Board1] ' + this._serialBuf1, 'data', this.sim);
      this._serialBuf1 = '';
    }
    if (this._serialBuf2) {
      this.serial?.receive('[Board2] ' + this._serialBuf2, 'data', this.sim2);
      this._serialBuf2 = '';
    }
    this._setRunningState(false);
    this._updateStatus('Stopped');
    if (wasRunning) this.output?.log('Simulation stopped', 'system');
    const fpsEl = document.getElementById('sim-fps');
    if (fpsEl) fpsEl.textContent = '0 FPS';
  }

  pauseResume() {
    if (!this.isRunning) return;
    const pauseBtn = document.getElementById('btn-pause');
    if (this.sim.isPaused) {
      if (typeof this.sim.continueDebug === 'function') this.sim.continueDebug();
      else this.sim.resume();
      if (this.sim2) this.sim2.resume();
      this._updateStatus('Simulation resumed');
      this.output?.log('Simulation resumed', 'success');
      if (pauseBtn) {
        pauseBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M6 3.5a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-1 0V4a.5.5 0 0 1 .5-.5m4 0a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-1 0V4a.5.5 0 0 1 .5-.5"/></svg> Pause`;
      }
      this._refreshDebuggerUI();
    } else {
      this.sim.pause();
      if (this.sim2) this.sim2.pause();
      this._updateStatus('Simulation paused');
      this.output?.log('Simulation paused', 'warn');
      if (pauseBtn) {
        pauseBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M10.804 8 5 4.633v6.734zm.792-.696a.802.802 0 0 1 0 1.392l-6.363 3.692C4.713 12.69 4 12.345 4 11.692V4.308c0-.653.713-.998 1.233-.696z"/></svg> Resume`;
      }
      this._refreshDebuggerUI();
    }
    this._updateMobileSimButtons(this.isRunning);
  }

  /* ---------------------- INTERACTIVE DEBUGGER UI ---------------------- */
  _initDebuggerUI() {
    document.getElementById('btn-dbg-continue')?.addEventListener('click', () => this.debugContinue());
    document.getElementById('btn-dbg-step')?.addEventListener('click', () => this.debugStepOver());
    document.getElementById('btn-dbg-toggle-cur')?.addEventListener('click', () => this.debugToggleBreakpoint());
    document.getElementById('btn-dbg-clear-bp')?.addEventListener('click', () => {
      this.editor?.clearBreakpoints?.();
      this._refreshDebuggerUI();
    });
    const watchInput = document.getElementById('dbg-watch-input');
    const addWatchBtn = document.getElementById('btn-dbg-add-watch');
    addWatchBtn?.addEventListener('click', () => {
      if (watchInput?.value) {
        this.addWatchExpression(watchInput.value);
        watchInput.value = '';
      }
    });
    watchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && watchInput.value.trim()) {
        e.preventDefault();
        this.addWatchExpression(watchInput.value);
        watchInput.value = '';
      }
    });
    this._refreshDebuggerUI();
  }

  debugToggleBreakpoint(line = null) {
    const ln = line ?? this.editor?.editor?.getPosition?.()?.lineNumber ?? 1;
    const added = this.editor?.toggleBreakpoint?.(ln);
    this._refreshDebuggerUI();
    this.showToast?.(added ? `Breakpoint set at line ${ln}` : `Breakpoint removed at line ${ln}`, 'info');
  }

  debugStepOver() {
    if (!this.isRunning) return;
    if (this.sim?.stepOver) {
      this.sim.stepOver();
    }
  }

  debugContinue() {
    if (!this.isRunning) return;
    if (this.sim?.continueDebug) {
      this.sim.continueDebug();
    }
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn && !this.sim?.isPaused) {
      pauseBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M6 3.5a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-1 0V4a.5.5 0 0 1 .5-.5m4 0a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-1 0V4a.5.5 0 0 1 .5-.5"/></svg> Pause`;
    }
    this._updateMobileSimButtons?.(this.isRunning);
    this._refreshDebuggerUI();
  }

  addWatchExpression(expr) {
    const clean = String(expr || '').trim();
    if (!clean) return;
    if (!Array.isArray(this._dbgWatches)) this._dbgWatches = [];
    if (!this._dbgWatches.includes(clean)) {
      this._dbgWatches.push(clean);
    }
    this._refreshDebuggerUI();
  }

  removeWatchExpression(idx) {
    if (!Array.isArray(this._dbgWatches)) return;
    this._dbgWatches.splice(idx, 1);
    this._refreshDebuggerUI();
  }

  _onDebuggerPause(info) {
    const line = info?.line;
    if (line && this.editor?.setPausedLine) {
      this.editor.setPausedLine(line);
    }
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) {
      pauseBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M10.804 8 5 4.633v6.734zm.792-.696a.802.802 0 0 1 0 1.392l-6.363 3.692C4.713 12.69 4 12.345 4 11.692V4.308c0-.653.713-.998 1.233-.696z"/></svg> Resume`;
    }
    this._updateMobileSimButtons?.(true);
    this._updateStatus?.(`🐞 Paused at line ${line}`);

    const dbgTab = document.getElementById('tab-debugger');
    if (dbgTab && this._activeBottomTab !== 'debugger') {
      this._switchBottomTab(dbgTab);
    }
    const btmPanel = document.getElementById('bottom-panel');
    if (btmPanel?.classList.contains('collapsed')) {
      btmPanel.classList.remove('collapsed');
      document.body.classList.remove('bottom-collapsed');
    }

    this._refreshDebuggerUI(info);
  }

  _onDebuggerResume() {
    this.editor?.setPausedLine?.(null);
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn && this.isRunning && !this.sim?.isPaused) {
      pauseBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M6 3.5a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-1 0V4a.5.5 0 0 1 .5-.5m4 0a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-1 0V4a.5.5 0 0 1 .5-.5"/></svg> Pause`;
      this._updateStatus?.('Simulation running');
    }
    this._updateMobileSimButtons?.(this.isRunning);
    this._refreshDebuggerUI();
  }

  _formatDebugValue(val) {
    if (val === undefined) return 'undefined';
    if (val === null) return 'null';
    if (typeof val === 'string') return JSON.stringify(val);
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    if (Array.isArray(val)) return `[${val.slice(0, 8).map(v => this._formatDebugValue(v)).join(', ')}${val.length > 8 ? ', …' : ''}]`;
    if (typeof val === 'object') {
      try { return JSON.stringify(val).slice(0, 80); } catch (_) { return '[Object]'; }
    }
    return String(val);
  }

  _refreshDebuggerUI(pauseInfo = null) {
    const statusEl = document.getElementById('dbg-status-badge');
    const metaEl = document.getElementById('dbg-meta');
    const contBtn = document.getElementById('btn-dbg-continue');
    const stepBtn = document.getElementById('btn-dbg-step');
    const varsEl = document.getElementById('dbg-vars-container');
    const bpListEl = document.getElementById('dbg-bp-list');
    const bpCountEl = document.getElementById('dbg-bp-count');

    const pausedLine = pauseInfo?.line ?? this.sim?._dbgPausedLine ?? null;
    const isPausedAtDbg = Boolean(this.isRunning && (pausedLine || this.sim?.isPaused));
    const bps = this.editor?.getBreakpoints?.() || this.sim?.getBreakpoints?.() || [];

    if (contBtn) contBtn.disabled = !isPausedAtDbg;
    if (stepBtn) stepBtn.disabled = !isPausedAtDbg;
    if (bpCountEl) bpCountEl.textContent = String(bps.length);

    if (statusEl) {
      statusEl.className = 'dbg-status-badge';
      if (pausedLine) {
        statusEl.textContent = `Paused @ Ln ${pausedLine}`;
        statusEl.classList.add('paused');
      } else if (this.isRunning && this.sim?.isPaused) {
        statusEl.textContent = 'Paused';
        statusEl.classList.add('paused');
      } else if (this.isRunning) {
        statusEl.textContent = 'Running';
        statusEl.classList.add('running');
      } else {
        statusEl.textContent = 'Ready';
      }
    }

    if (metaEl) {
      const simMs = Math.round(pauseInfo?.simTime ?? this.sim?.simTime ?? 0);
      const loops = pauseInfo?.loopCount ?? this.sim?._loopCount ?? 0;
      metaEl.textContent = `t = ${simMs} ms  |  loop #${loops}${pausedLine ? `  |  Line ${pausedLine}` : ''}`;
    }

    if (bpListEl) {
      if (bps.length === 0) {
        bpListEl.innerHTML = '<div class="dbg-empty">No breakpoints set. Click left margin in code editor or press F9.</div>';
      } else {
        const activeFile = this.editor?.getActiveFileName?.() || 'sketch.ino';
        bpListEl.innerHTML = bps.map(ln => `
          <div class="dbg-bp-item${ln === pausedLine ? ' current' : ''}" data-bp-line="${ln}">
            <span class="dbg-bp-dot">●</span>
            <button type="button" class="dbg-bp-jump" title="Jump to line ${ln}">${this._escHtml(activeFile)} : Line ${ln}</button>
            <button type="button" class="dbg-row-remove" title="Remove breakpoint">&times;</button>
          </div>
        `).join('');
        bpListEl.querySelectorAll('.dbg-bp-jump').forEach(btn => {
          btn.addEventListener('click', () => {
            const ln = Number(btn.closest('.dbg-bp-item')?.dataset.bpLine);
            if (ln) this.editor?.revealLine?.(ln);
          });
        });
        bpListEl.querySelectorAll('.dbg-row-remove').forEach(btn => {
          btn.addEventListener('click', () => {
            const ln = Number(btn.closest('.dbg-bp-item')?.dataset.bpLine);
            if (ln) this.editor?.toggleBreakpoint?.(ln);
          });
        });
      }
    }

    if (varsEl) {
      const locals = pauseInfo?.locals ?? this.sim?._dbgLastLocals ?? {};
      const watchRows = (this._dbgWatches || []).map((expr, idx) => {
        const evalRes = this.sim?.evaluateWatch?.(expr, locals) || { ok: false, error: 'Not running' };
        const valText = evalRes.ok ? this._formatDebugValue(evalRes.value) : `⚠ ${evalRes.error}`;
        return `
          <div class="dbg-var-row dbg-watch-row">
            <span class="dbg-var-tag">WATCH</span>
            <span class="dbg-var-name">${this._escHtml(expr)}</span>
            <span class="dbg-var-val${evalRes.ok ? '' : ' err'}">${this._escHtml(valText)}</span>
            <button type="button" class="dbg-row-remove" data-watch-idx="${idx}" title="Remove watch">&times;</button>
          </div>
        `;
      });

      const localEntries = Object.entries(locals);
      const localRows = localEntries.map(([name, val]) => {
        const formatted = this._formatDebugValue(val);
        const changed = (name in this._dbgPrevLocals) && this._dbgPrevLocals[name] !== formatted;
        return `
          <div class="dbg-var-row${changed ? ' changed' : ''}">
            <span class="dbg-var-tag var">${this._escHtml(typeof val)}</span>
            <span class="dbg-var-name">${this._escHtml(name)}</span>
            <span class="dbg-var-val">${this._escHtml(formatted)}</span>
          </div>
        `;
      });

      this._dbgPrevLocals = Object.fromEntries(localEntries.map(([k, v]) => [k, this._formatDebugValue(v)]));

      if (watchRows.length === 0 && localRows.length === 0) {
        varsEl.innerHTML = '<div class="dbg-empty">Pause or hit a breakpoint to inspect live variables and watch expressions.</div>';
      } else {
        varsEl.innerHTML = watchRows.join('') + localRows.join('');
        varsEl.querySelectorAll('.dbg-watch-row .dbg-row-remove').forEach(btn => {
          btn.addEventListener('click', () => {
            this.removeWatchExpression(Number(btn.dataset.watchIdx));
          });
        });
      }
    }
  }

  resetBoard(inst) {
    if (!inst) return;
    const sim = this.canvas ? this.canvas._getSimForInst(inst) : this.sim;
    const boardNames = {
      arduino_uno: 'Arduino Uno',
      arduino_nano: 'Arduino Nano',
      esp32_devkit_v1: 'ESP32',
      esp32_s3: 'ESP32-S3',
      esp32_c3: 'ESP32-C3',
      esp32_cam: 'ESP32-CAM',
      stm32f746_disco: 'STM32',
      pico2w: 'Pico 2 W',
      teensy41: 'Teensy 4.1',
      lpc2148: 'LPC2148',
      intel_8085: 'Intel 8085',
      intel_8051: 'Intel 8051',
      industrial_plc: 'Ardu-PLC 328'
    };
    const boardName = boardNames[inst.type] || inst.props?.label || 'Board';

    if (this.isRunning) {
      if (sim && typeof sim.reset === 'function') {
        sim.reset();
      }
      this.showToast(`${boardName} reset`, 'info');
      this.output?.log(`[System] ${boardName} reset button pressed`, 'system');
    } else {
      this.showToast(`Starting ${boardName} simulation…`, 'info');
      this.output?.log(`[System] ${boardName} reset pressed — starting simulation`, 'system');
      this.run();
    }
  }

  clearCanvas() {
    if (!this.canvas) return;
    const hasComponents = this.canvas.components.length > 0 || this.canvas.wires.length > 0;
    if (!hasComponents) return;
    window.Utils?.ConfirmDialog.show('Clear the canvas? This will remove all components and wires.', 'Clear Canvas')
      .then(ok => {
        if (!ok) return;
        this.canvas.clearCanvas();
        this._refreshCanvasSummary();
        this.showToast('Circuit cleared', 'info');
        this._triggerAutoSave();
      });
  }

  exportImage() {
    this.canvas?.exportPNG();
  }

  formatCode() {
    this.editor?.formatCode();
  }

  /* ---------------------- PROJECT NAME ---------------------- */
  getProjectName() {
    return this._projectName || 'Untitled Project';
  }

  _setProjectName(name) {
    this._projectName = name || 'Untitled Project';
    document.title = `${this._projectName} — ArduSim`;
    const el = document.getElementById('project-name');
    if (el) el.value = this._projectName;
  }

  _getProjectCircuit() {
    const circuit = this.canvas?.serialize() || { components: [], wires: [] };
    if (this.plcEditor) circuit.plcProgram = this.plcEditor.serialize();
    return circuit;
  }

  _restorePLCProgram(circuit) {
    try {
      this.plcEditor?.load(circuit?.plcProgram || null);
    } catch (error) {
      console.error('[ArduSim] Failed to restore PLC program:', error);
      this.showToast(`PLC program could not be loaded: ${error.message}`, 'error');
      this.plcEditor?.load(window.PLCLadder?.defaultProgram?.());
    }
  }

  /* ---------------------- SAVE / DOWNLOAD / LOAD / SHARE ---------------------- */
  saveProject() {
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
    const board2Code = this._getBoard2Code();
    const circuitData = this._getProjectCircuit();
    window.StorageManager?.saveToLibrary(files, circuitData, this._projectName, board2Code);
    window.AuthManager?.recordActivity('project_save');
  }

  downloadProject() {
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
    const board2Code = this._getBoard2Code();
    const circuitData = this._getProjectCircuit();
    window.StorageManager?.downloadProject(files, circuitData, this._projectName, board2Code);
  }

  downloadProjectZip() {
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
    const board2Code = this._getBoard2Code();
    const circuitData = this._getProjectCircuit();
    window.StorageManager?.downloadProjectZip(files, circuitData, this._projectName, board2Code);
  }

  saveAsExample() {
    const name = window.prompt('Example name:', this.getProjectName());
    if (!name || !name.trim()) return;
    const description = window.prompt('Short description:', `A custom ${name.trim()} circuit example.`);
    if (description === null) return;
    const tags = window.prompt('Tags, separated by commas:', 'custom, circuit');
    if (tags === null) return;
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
    const board2Code = this._getBoard2Code();
    const circuitData = this._getProjectCircuit();
    window.StorageManager?.downloadExample(files, circuitData, name.trim(), description.trim(), tags, board2Code);
  }

  loadProject() {
    window.StorageManager?.loadFromFile((project) => {
      if (this.editor && project.files) {
        this.editor.loadFiles(project.files);
      } else if (this.editor && project.code) {
        this.editor.loadFiles({ [this._getDefaultSketchName()]: project.code });
      }
      this._setBoard2Code(project.board2Code || '');
      if (this.canvas) this.canvas.deserialize(project.circuit || { components: [], wires: [] });
      this._restorePLCProgram(project.circuit);
      this._syncBoardFromCanvas();
      this._setProjectName(project.name || 'Untitled Project');
      this._refreshCanvasSummary();
    });
  }

  shareProject() {
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
    const board2Code = this._getBoard2Code();
    const circuitData = this._getProjectCircuit();
    window.StorageManager?.shareUrl(files, circuitData, board2Code);
  }

  /* ---------------------- SAVED PROJECTS ---------------------- */
  async _syncProjectsFromServer() {
    try {
      const result = await window.StorageManager?.syncFromServer?.();
      if (!result) return;
      const total = (result.merged || 0) + (result.pushed || 0);
      if (total > 0) {
        this.showToast(`Synced ${result.merged} project(s) from server`, 'info');
      }
    } catch (e) {
      // Backend offline — the app simply continues with local storage
    }
  }

  _openSavedProjects() {
    if (window.StorageManager?.syncWithCloud) {
      window.StorageManager.syncWithCloud().then(() => this._renderSavedProjects());
    }
    this._renderSavedProjects();
    this._showModal('modal-saved');
  }

  _renderSavedProjects() {
    const list = document.getElementById('saved-projects-list');
    if (!list) return;
    const projects = window.StorageManager?.getSavedProjects() || [];
    const esc = (s) => String(s).replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));

    if (!projects.length) {
      list.innerHTML = `<div class="saved-empty">No saved projects yet.<br>Click <b>Save</b> in the toolbar to save the current project here.</div>`;
      return;
    }

    const q = (this._savedQuery || '').toLowerCase();
    const filtered = q
      ? projects.filter(p => (p.name || '').toLowerCase().includes(q))
      : projects;

    if (!filtered.length) {
      list.innerHTML = `<div class="saved-empty">No saved projects match ”${esc(this._savedQuery)}”.</div>`;
      return;
    }

    list.innerHTML = filtered.map(p => {
      const date = new Date(p.savedAt).toLocaleString();
      const compCount = Array.isArray(p.circuit?.components) ? p.circuit.components.length : 0;
      const wireCount = Array.isArray(p.circuit?.wires) ? p.circuit.wires.length : 0;
      const name = esc(p.name || 'Untitled Project');
      const isCloud = p.isCloud || (window.AuthManager && window.AuthManager.getCurrentUser() && !window.AuthManager.isDemoMode());
      const cloudBadge = isCloud ? `<span class="cloud-badge" title="Saved to your Google/Firebase Cloud Account">☁️ Cloud</span>` : '';
      return `
        <div class="saved-project-item">
          <div class="saved-project-thumb"><img alt="" loading="lazy"></div>
          <div class="saved-project-info">
            <strong class="saved-project-name">${name} ${cloudBadge}</strong>
            <span class="saved-project-meta">${compCount} components · ${wireCount} wires · ${esc(date)}</span>
            <span class="saved-project-actions">
              <button class="hdr-btn hdr-btn-ghost saved-load" data-id="${esc(p.id)}">Open</button>
              <button class="hdr-btn hdr-btn-ghost saved-download" data-id="${esc(p.id)}" title="Download as JSON file">Download</button>
              <button class="hdr-btn hdr-btn-ghost saved-delete" data-id="${esc(p.id)}" title="Delete from Saved Projects">Delete</button>
            </span>
          </div>
        </div>`;
    }).join('');

    // Render thumbnails (after DOM insertion so images exist)
    list.querySelectorAll('.saved-project-item').forEach((el, i) => {
      const p = filtered[i];
      const img = el.querySelector('.saved-project-thumb img');
      if (img) window.CircuitThumbnail?.applyTo(img, p.circuit, 200, 120);
    });
  }

  _loadSavedProject(id) {
    const p = (window.StorageManager?.getSavedProjects() || []).find(x => x.id === id);
    if (!p) { this.showToast('Saved project not found', 'error'); return; }
    if (this.editor && p.files) {
      this.editor.loadFiles(p.files);
    } else if (this.editor && p.code) {
      this.editor.loadFiles({ [this._getDefaultSketchName()]: p.code });
    }
    if (this.canvas) this.canvas.deserialize(p.circuit || { components: [], wires: [] });
    this._restorePLCProgram(p.circuit);
    this._board2Code = p.board2Code || '';
    const textarea = document.getElementById('board2-code-textarea');
    if (textarea) textarea.value = this._board2Code;
    this._syncBoardFromCanvas();
    this._setProjectName(p.name || 'Untitled Project');
    this._refreshCanvasSummary();
    this._closeModal();
    this.showToast(`"${p.name}" opened`, 'success');
  }

  _downloadSavedProject(id) {
    const p = (window.StorageManager?.getSavedProjects() || []).find(x => x.id === id);
    if (!p) return;
    const files = p.files || (p.code ? { [this._getDefaultSketchName()]: p.code } : { [this._getDefaultSketchName()]: '' });
    window.StorageManager?.downloadProject(files, p.circuit || { components: [], wires: [] }, p.name || 'Untitled Project', p.board2Code || '');
  }

  _deleteSavedProject(id) {
    window.StorageManager?.deleteSavedProject(id);
    this._renderSavedProjects();
  }

_newProject() {
    // Reset the canvas and editor to a fresh state
    this.canvas?.clearCanvas();
    if (this.editor?.loadFiles) {
      const sketchName = this._getDefaultSketchName();
      const defaultCode = this.editor?.getDefaultCode?.() || EditorManager.DEFAULT_CODE;
      this.editor.loadFiles({ [sketchName]: defaultCode }, sketchName);
    } else {
      this.editor?.setCode(EditorManager.DEFAULT_CODE);
    }
    this._board1FilesCache = null;
    this._board1ActiveFile = null;
    this._setBoard2Code('');
    this.plcEditor?.reset();
    this._setProjectName('Untitled Project');
    this.editor?.syncHexModeTab?.();
    this.output?.log('New project created', 'system');
  }

  /* ---------------------- AUTO-SAVE ---------------------- */
  _triggerAutoSave() {
    if (!this._autoSaveDebounced) {
      this._autoSaveDebounced = window.Utils?.debounce((files, circuit, b2) => {
        window.StorageManager?.autoSave(files, circuit, this._projectName || 'Untitled Project', b2);
      }, 2000) ?? ((files, circuit, b2) => {
        clearTimeout(this._autoSaveTimer);
        this._autoSaveTimer = setTimeout(() => window.StorageManager?.autoSave(files, circuit, this._projectName || 'Untitled Project', b2), 2000);
      });
    }
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: this.editor?.getCode?.() || '' };
    const board2Code = this._getBoard2Code();
    const circuit = this._getProjectCircuit();
    this._autoSaveDebounced(files, circuit, board2Code);
  }

  /* ---------------------- COMPONENT LIBRARY ---------------------- */
  _renderComponentLibrary() {
    const container = document.getElementById('components-container');
    if (!container || !window.ArduinoComponents?.COMPONENT_CATALOG) return;

    container.innerHTML = '';
    const defs = window.ArduinoComponents.COMPONENT_DEFS || {};
    const collapsedState = JSON.parse(localStorage.getItem('ardusim_comp_collapsed') || '{}');

    for (const group of window.ArduinoComponents.COMPONENT_CATALOG) {
      const section = document.createElement('div');
      section.className = 'comp-group';
      section.dataset.category = group.category;
      const title = document.createElement('div');
      title.className = 'comp-group-title';
      title.textContent = group.category;
      const arrow = document.createElement('span');
      arrow.className = 'collapse-arrow';
      arrow.textContent = '▾';
      title.appendChild(arrow);
      if (collapsedState[group.category]) section.classList.add('collapsed');
      title.addEventListener('click', () => {
        section.classList.toggle('collapsed');
        const cs = JSON.parse(localStorage.getItem('ardusim_comp_collapsed') || '{}');
        cs[group.category] = section.classList.contains('collapsed');
        localStorage.setItem('ardusim_comp_collapsed', JSON.stringify(cs));
      });
      section.appendChild(title);

      // Render dropdown group (e.g., LED variants)
      if (group.dropdown) {
        const dd = group.dropdown;
        const item = document.createElement('button');
        item.className = 'comp-item comp-dropdown';
        item.dataset.type = dd.id;
        item.title = dd.desc || dd.label;
        const svgPreview = window.ComponentSvg ? (window.ComponentSvg.getPreviewHtml ? window.ComponentSvg.getPreviewHtml(dd.id, dd) : window.ComponentSvg.getSvg(dd.id, dd)) : `<span class="comp-icon-fallback">${this._escHtml(dd.icon || '⚙️')}</span>`;
        const badge = window.ComponentSvg ? window.ComponentSvg.getBadge(dd.id, dd) : null;
        const badgeHtml = badge ? `<span class="comp-badge">${this._escHtml(badge)}</span>` : '';
        item.innerHTML = `<span class="comp-icon">${svgPreview}</span><span class="comp-info"><span class="comp-name-row"><span class="comp-name">${this._escHtml(dd.label)}</span>${badgeHtml}</span><span class="comp-desc">${this._escHtml(dd.desc || '')}</span></span><span class="comp-dropdown-arrow">▾</span>`;

        const menu = document.createElement('div');
        menu.className = 'comp-dropdown-menu';
        menu.style.display = 'none';

        for (const v of dd.variants) {
          const vdef = defs[v.id] || v;
          const btn = document.createElement('button');
          btn.className = 'comp-dropdown-item';
          btn.dataset.type = v.id;
          const vSearchText = ((v.name || '') + ' ' + (vdef.desc || '') + ' ' + (vdef.search || '')).toLowerCase().replace(/[\s\-_]+/g, ' ');
          btn.dataset.search = vSearchText;
          const vSvg = window.ComponentSvg ? (window.ComponentSvg.getPreviewHtml ? window.ComponentSvg.getPreviewHtml(v.id, vdef) : window.ComponentSvg.getSvg(v.id, vdef)) : `<span class="comp-icon-fallback">${this._escHtml(v.icon)}</span>`;
          const vBadge = window.ComponentSvg ? window.ComponentSvg.getBadge(v.id, vdef) : null;
          const vBadgeHtml = vBadge ? `<span class="comp-badge">${this._escHtml(vBadge)}</span>` : '';
          btn.innerHTML = `<span class="comp-icon">${vSvg}</span><span class="comp-info"><span class="comp-name-row"><span class="comp-name">${this._escHtml(v.name)}</span>${vBadgeHtml}</span>${vdef.desc ? `<span class="comp-desc">${this._escHtml(vdef.desc || '')}</span>` : ''}</span>`;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            menu.style.display = 'none';
            item.classList.remove('open');
            if (this.canvas) {
              this.canvas.startPlacing(v.id);
              this.showToast(`${v.name} selected — click on canvas to place`, 'info');
              if (this._isMobile) this._closeAllMobileSheets();
            }
          });
          menu.appendChild(btn);
        }

        item.addEventListener('click', () => {
          const isOpen = menu.style.display !== 'none';
          // Close all other dropdowns first
          document.querySelectorAll('.comp-dropdown-menu').forEach(m => m.style.display = 'none');
          document.querySelectorAll('.comp-dropdown.open').forEach(i => i.classList.remove('open'));
          if (!isOpen) {
            menu.style.display = 'block';
            item.classList.add('open');
          }
        });

        section.appendChild(item);
        section.appendChild(menu);
      }

      for (const id of group.ids) {
        const def = defs[id];
        if (!def) continue;
        const item = document.createElement('button');
        item.className = 'comp-item';
        item.dataset.type = id;
        item.title = def.desc || def.name;
        const shortDesc = (def.desc || '').length > 42 ? def.desc.slice(0, 42) + '…' : (def.desc || '');
        const searchText = ((def.name || '') + ' ' + (def.desc || '') + ' ' + (def.search || '')).toLowerCase().replace(/[\s\-_]+/g, ' ');
        item.dataset.search = searchText;

        const svgPreview = window.ComponentSvg ? (window.ComponentSvg.getPreviewHtml ? window.ComponentSvg.getPreviewHtml(id, def) : window.ComponentSvg.getSvg(id, def)) : `<span class="comp-icon-fallback">${this._escHtml(def.icon || '⚙️')}</span>`;
        const badge = window.ComponentSvg ? window.ComponentSvg.getBadge(id, def) : null;
        const badgeHtml = badge ? `<span class="comp-badge">${this._escHtml(badge)}</span>` : '';

        const isCustomSubckt = !!window.SubcircuitManager?.isSubcircuitType?.(id);
        item.innerHTML = `<span class="comp-icon">${svgPreview}</span><span class="comp-info"><span class="comp-name-row"><span class="comp-name">${this._escHtml(def.name)}</span>${badgeHtml}</span>${shortDesc ? `<span class="comp-desc">${this._escHtml(shortDesc)}</span>` : ''}</span>${isCustomSubckt ? `<span class="comp-subckt-del" data-del-subckt="${id}" title="Delete Custom Module">×</span>` : ''}<span class="comp-add-btn" title="Place ${this._escHtml(def.name)}">+</span>`;
        if (isCustomSubckt) {
          item.querySelector('[data-del-subckt]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            window.SubcircuitManager?.remove(id);
            this.showToast(`Deleted module "${def.name}"`, 'info');
          });
        }
        item.addEventListener('click', () => {
          if (this.canvas) {
            this.canvas.startPlacing(id);
            this.showToast(`${def.name} selected — click on canvas to place`, 'info');
            if (this._isMobile) this._closeAllMobileSheets();
          }
        });
        // Hover tooltip showing full description
        item.addEventListener('mouseenter', () => {
          const existing = item.querySelector('.comp-tooltip');
          if (existing) return;
          const tip = document.createElement('span');
          tip.className = 'comp-tooltip';
          tip.textContent = def.desc || '';
          tip.style.cssText = 'position:absolute;bottom:100%;left:50%;transform:translateX(-50%) translateY(4px);background:var(--bg-panel);padding:6px 10px;border-radius:var(--radius-sm);font-size:11px;color:var(--text-muted);white-space:normal;max-width:200px;box-shadow:var(--shadow-sm);z-index:10;';
          item.appendChild(tip);
        });
        item.addEventListener('mouseleave', () => {
          const tip = item.querySelector('.comp-tooltip');
          if (tip) tip.remove();
        });
        section.appendChild(item);
      }
      container.appendChild(section);
    }

    // Close dropdowns when clicking outside
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.comp-dropdown') && !e.target.closest('.comp-dropdown-menu')) {
        document.querySelectorAll('.comp-dropdown-menu').forEach(m => m.style.display = 'none');
        document.querySelectorAll('.comp-dropdown.open').forEach(i => i.classList.remove('open'));
      }
    });
  }

  _filterComponents(term) {
    const query = (term || '').toLowerCase().replace(/[\s\-_]+/g, ' ');
    const isSearching = query.length > 0;

    // Filter regular comp-items
    document.querySelectorAll('.comp-item:not(.comp-dropdown)').forEach(item => {
      const text = item.dataset.search || item.textContent.toLowerCase();
      item.style.display = text.includes(query) ? '' : 'none';
    });
    // Filter dropdown variant items
    document.querySelectorAll('.comp-dropdown-item').forEach(item => {
      const text = item.dataset.search || item.textContent.toLowerCase();
      item.style.display = text.includes(query) ? '' : 'none';
    });
    // Show/hide groups based on visible items
    document.querySelectorAll('.comp-group').forEach(group => {
      const hasVisibleItems = Array.from(group.querySelectorAll('.comp-item:not(.comp-dropdown)')).some(item => item.style.display !== 'none');
      const hasVisibleDropdowns = Array.from(group.querySelectorAll('.comp-dropdown-item')).some(item => item.style.display !== 'none');
      const hasVisibleDropdown = group.querySelector('.comp-dropdown') && hasVisibleDropdowns;
      group.style.display = (hasVisibleItems || hasVisibleDropdown) ? '' : 'none';
      // Auto-expand collapsed groups when searching, restore on clear
      if (isSearching) {
        group.classList.remove('collapsed');
      } else {
        const cat = group.dataset.category;
        if (cat) {
          const cs = JSON.parse(localStorage.getItem('ardusim_comp_collapsed') || '{}');
          if (cs[cat]) group.classList.add('collapsed');
        }
      }
    });
  }

  _collapseAllComponentGroups() {
    const cs = {};
    document.querySelectorAll('#components-container .comp-group').forEach(group => {
      group.classList.add('collapsed');
      const cat = group.dataset.category;
      if (cat) cs[cat] = true;
    });
    localStorage.setItem('ardusim_comp_collapsed', JSON.stringify(cs));
    // Collapse is only visible when not actively filtering — clear the search too
    const sb = document.getElementById('component-search');
    if (sb && sb.value) {
      sb.value = '';
      this._filterComponents('');
      document.getElementById('search-clear')?.classList.remove('visible');
    }
  }

  /* ---------------------- CANVAS SUMMARY ---------------------- */
  _refreshCanvasSummary() {
    const compEl = document.getElementById('canvas-comp-count');
    const wireEl = document.getElementById('canvas-wire-count');
    if (!this.canvas) return;
    const nc = this.canvas.components.length;
    const nw = this.canvas.wires.length;
    if (compEl) compEl.textContent = `${nc} component${nc !== 1 ? 's' : ''}`;
    if (wireEl) wireEl.textContent = `${nw} wire${nw !== 1 ? 's' : ''}`;
  }

  /* ---------------------- RESTORE PROJECT ---------------------- */
  _restoreProject() {
    const project = window.StorageManager?.autoLoad?.();
    if (project) {
      this._freshStart = false;
      if (this.editor && project.files) {
        this.editor.loadFiles(project.files);
      } else if (this.editor && project.code) {
        this.editor.loadFiles({ [this._getDefaultSketchName()]: project.code });
      }
      this._setBoard2Code(project.board2Code || '');
      if (this.canvas) this.canvas.deserialize(project.circuit || { components: [], wires: [] });
      this._restorePLCProgram(project.circuit);
      this._syncBoardFromCanvas();
      this._setProjectName(project.name || 'Untitled Project');
      this._refreshCanvasSummary();
      this.showToast('Previous project restored', 'success');
      window.StorageManager?.markClean();
      return;
    }

    const shared = window.StorageManager?.loadFromUrl?.();
    if (shared) {
      this._freshStart = false;
      if (this.editor && shared.files) {
        this.editor.loadFiles(shared.files);
      } else if (this.editor && shared.code) {
        this.editor.loadFiles({ [this._getDefaultSketchName()]: shared.code });
      }
      this._board2Code = shared.board2Code || '';
      const b2ta = document.getElementById('board2-code-textarea');
      if (b2ta) b2ta.value = this._board2Code;
      if (this.canvas) this.canvas.deserialize(shared.circuit || { components: [], wires: [] });
      this._restorePLCProgram(shared.circuit);
      this._syncBoardFromCanvas();
      this._setProjectName(shared.name || 'Shared Project');
      this._refreshCanvasSummary();
      this.showToast('Shared project loaded', 'success');
      return;
    }

    // Start with a blank canvas and default empty sketch on a new browser
    this._freshStart = false;
    this._refreshCanvasSummary();
  }

  /* ---------------------- RUNNING STATE ---------------------- */
  _setRunningState(running) {
    this.isRunning = running;
    const runBtn   = document.getElementById('btn-run');
    const runLabel = document.getElementById('btn-run-label');
    const runIcon  = document.getElementById('btn-run-icon');
    const pauseBtn = document.getElementById('btn-pause');
    const simDot   = document.getElementById('sim-dot');
    if (runBtn) {
      runBtn.classList.toggle('running', running);
      runBtn.title = running ? 'Stop Simulation (F6)' : 'Compile & Run (F5)';
    }
    if (runLabel) runLabel.textContent = running ? 'Stop' : 'Run';
    if (runIcon) {
      runIcon.innerHTML = running
        ? '<path d="M5 3.5h6A1.5 1.5 0 0 1 12.5 5v6a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 11V5A1.5 1.5 0 0 1 5 3.5" />'
        : '<path d="M10.804 8 5 4.633v6.734zm.792-.696a.802.802 0 0 1 0 1.392l-6.363 3.692C4.713 12.69 4 12.345 4 11.692V4.308c0-.653.713-.998 1.233-.696z" />';
    }
    if (pauseBtn) pauseBtn.disabled = !running;
    if (simDot) simDot.classList.toggle('running', running);
    if (!running) {
      const fpsEl = document.getElementById('sim-fps');
      if (fpsEl) fpsEl.textContent = '0 FPS';
    }
    // Update mobile simulation buttons (Play/Stop & Pause/Resume)
    this._updateMobileSimButtons(running);
  }

  _updateMobileSimButtons(running) {
    const mobileRunBtn = document.getElementById('mobile-btn-run');
    const mobilePauseBtn = document.getElementById('mobile-btn-pause');

    if (mobileRunBtn) {
      mobileRunBtn.classList.toggle('running', !!running);
      mobileRunBtn.classList.toggle('stop', !!running);
      const label = mobileRunBtn.querySelector('span');
      const svg = mobileRunBtn.querySelector('svg');
      if (!running) {
        if (label) label.textContent = 'Run';
        if (svg) svg.innerHTML = '<polygon points="5 3 19 12 5 21 5 3" />';
        mobileRunBtn.title = 'Run Simulation';
      } else {
        if (label) label.textContent = 'Stop';
        if (svg) svg.innerHTML = '<rect x="5" y="5" width="14" height="14" rx="2" />';
        mobileRunBtn.title = 'Stop Simulation';
      }
    }

    if (mobilePauseBtn) {
      if (running) {
        mobilePauseBtn.style.display = 'flex';
        const isPaused = !!this.sim?.isPaused;
        mobilePauseBtn.classList.toggle('paused', isPaused);
        const pLabel = mobilePauseBtn.querySelector('span');
        const pSvg = mobilePauseBtn.querySelector('svg');
        if (isPaused) {
          if (pLabel) pLabel.textContent = 'Resume';
          if (pSvg) pSvg.innerHTML = '<polygon points="6 4 19 12 6 20 6 4" />';
          mobilePauseBtn.title = 'Resume Simulation';
        } else {
          if (pLabel) pLabel.textContent = 'Pause';
          if (pSvg) pSvg.innerHTML = '<rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" />';
          mobilePauseBtn.title = 'Pause Simulation';
        }
      } else {
        mobilePauseBtn.style.display = 'none';
        mobilePauseBtn.classList.remove('paused');
      }
    }
  }

  /* ---------------------- PIN MONITOR ---------------------- */
  _updatePinMonitor(force = false) {
    if (!force && this._pinMonitorPendingRaf) return;
    if (!force && this._pinMonitorDirty) {
      const now = performance.now();
      if (this._pinMonitorHiddenCheckAt && (now - this._pinMonitorHiddenCheckAt) < 50) return;
      this._pinMonitorHiddenCheckAt = now;
    }
    const grid = document.getElementById('pin-monitor-grid');
    if (!grid || !this.sim) return;

    // Visibility guard: don't touch the DOM if pin monitor is hidden
    const pane = document.getElementById('pane-pins');
    const isVisible = pane && (pane.classList.contains('active') || Boolean(pane.closest('.popout-body')));
    if (!isVisible && !force) {
      this._pinMonitorDirty = true;
      return;
    }
    this._pinMonitorDirty = false;

    // Throttle DOM update if not forced
    if (!force && this._pinMonitorPendingRaf) return;
    if (!force) {
      this._pinMonitorPendingRaf = requestAnimationFrame(() => {
        this._pinMonitorPendingRaf = null;
        this._updatePinMonitor(true);
      });
      return;
    }

    // Rebuild when the active board (or pin set) changes
    const boardType = this._getActiveBoardType();
    if (this._pinMonitorBoard !== boardType) {
      this._pinMonitorBoard = boardType;
      this._buildPinMonitor(grid, boardType);
    }

    // Update values
    grid.querySelectorAll('.pin-row').forEach(row => {
      const pinKey = row.dataset.pin;
      const valEl  = row._valEl  || (row._valEl  = row.querySelector('.pin-val'));
      const barEl  = row._barEl  || (row._barEl  = row.querySelector('.pin-bar-fill'));
      const modeEl = row._modeEl || (row._modeEl = row.querySelector('.pin-mode'));
      const val = this.sim.pinStates[pinKey];
      const mode = this.sim.pinModes[pinKey];
      const dacV = this.sim._dacVoltages ? this.sim._dacVoltages[pinKey] : undefined;
      if (valEl) {
        if (dacV !== undefined) {
          valEl.textContent = `${dacV.toFixed(2)}V`;
          row.classList.add('pin-pwm');
          row.classList.remove('pin-high');
        } else if (val === undefined || val === null) {
          valEl.textContent = '—';
          row.classList.remove('pin-high', 'pin-pwm');
        } else if (val <= 1) {
          valEl.textContent = val ? 'HIGH' : 'LOW';
          row.classList.toggle('pin-high', val === 1);
          row.classList.remove('pin-pwm');
        } else {
          valEl.textContent = val;
          row.classList.add('pin-pwm');
          row.classList.remove('pin-high');
        }
      }
      if (barEl) {
        const pct = dacV !== undefined
          ? Math.max(0, Math.min(100, Math.round((dacV / 3.3) * 100)))
          : (val !== undefined ? Math.max(0, Math.min(100, Math.round((val / 255) * 100))) : 0);
        barEl.style.width = `${pct}%`;
      }
      if (modeEl) {
        modeEl.textContent = mode || '—';
      }
    });
  }

  _buildPinMonitor(grid, boardType) {
    grid.innerHTML = '';
    const teensy = boardType === 'teensy41';
    const esp32 = boardType === 'esp32_devkit_v1';
    const esp32s3 = boardType === 'esp32_s3';
    const esp32c3 = boardType === 'esp32_c3';
    const esp32cam = boardType === 'esp32_cam';
    const nano  = boardType === 'arduino_nano';
    const stm32 = boardType === 'stm32f746_disco';
    const lpc2148 = boardType === 'lpc2148';
    const i8085 = boardType === 'intel_8085';
    const i8051 = boardType === 'intel_8051';
    const unoPins = [
      { key: 'pin_0',  label: 'D0' },  { key: 'pin_1',  label: 'D1' },
      { key: 'pin_2',  label: 'D2' },  { key: 'pin_3',  label: 'D3~' },
      { key: 'pin_4',  label: 'D4' },  { key: 'pin_5',  label: 'D5~' },
      { key: 'pin_6',  label: 'D6~' }, { key: 'pin_7',  label: 'D7' },
      { key: 'pin_8',  label: 'D8' },  { key: 'pin_9',  label: 'D9~' },
      { key: 'pin_10', label: 'D10~'},  { key: 'pin_11', label: 'D11~'},
      { key: 'pin_12', label: 'D12' }, { key: 'pin_13', label: 'D13 · L' },
      { key: 'pin_14', label: 'A0' },  { key: 'pin_15', label: 'A1' },
      { key: 'pin_16', label: 'A2' },  { key: 'pin_17', label: 'A3' },
      { key: 'pin_18', label: 'A4' },  { key: 'pin_19', label: 'A5' },
    ];
    const teensyPins = [
      { key: 'pin_0',  label: '0 · RX1' },  { key: 'pin_1',  label: '1 · TX1' },
      { key: 'pin_2',  label: '2~' },      { key: 'pin_3',  label: '3~' },
      { key: 'pin_4',  label: '4~' },      { key: 'pin_5',  label: '5~' },
      { key: 'pin_6',  label: '6~' },      { key: 'pin_7',  label: '7 · RX2' },
      { key: 'pin_8',  label: '8 · TX2' },  { key: 'pin_9',  label: '9~' },
      { key: 'pin_10', label: '10~ · CS' },{ key: 'pin_11', label: '11~ · MOSI' },
      { key: 'pin_12', label: '12~ · MISO'},{ key: 'pin_13', label: '13 · L' },
      { key: 'pin_14', label: '14 · A0' }, { key: 'pin_15', label: '15 · A1' },
      { key: 'pin_16', label: '16 · A2' }, { key: 'pin_17', label: '17 · A3' },
      { key: 'pin_18', label: '18 · SDA' },{ key: 'pin_19', label: '19 · SCL' },
      { key: 'pin_20', label: '20 · A6' }, { key: 'pin_21', label: '21 · A7' },
      { key: 'pin_22', label: '22 · A8' }, { key: 'pin_23', label: '23 · A9' },
      { key: 'pin_24', label: '24 · A10' },{ key: 'pin_25', label: '25 · A11' },
      { key: 'pin_26', label: '26 · A12' },{ key: 'pin_27', label: '27 · A13' },
      { key: 'pin_28', label: '28~' },     { key: 'pin_29', label: '29~' },
      { key: 'pin_30', label: '30' },      { key: 'pin_31', label: '31' },
      { key: 'pin_32', label: '32' },      { key: 'pin_33', label: '33~' },
      { key: 'pin_34', label: '34~' },     { key: 'pin_35', label: '35~' },
      { key: 'pin_36', label: '36~' },     { key: 'pin_37', label: '37~' },
      { key: 'pin_38', label: '38 · A14' },{ key: 'pin_39', label: '39 · A15' },
      { key: 'pin_40', label: '40 · A16' },{ key: 'pin_41', label: '41 · A17' }
    ];
    const pins = teensy ? teensyPins : i8085 ? [
      { key: 'pin_PA.0', label: 'PA0' }, { key: 'pin_PA.1', label: 'PA1' },
      { key: 'pin_PA.2', label: 'PA2' }, { key: 'pin_PA.3', label: 'PA3' },
      { key: 'pin_PA.4', label: 'PA4' }, { key: 'pin_PA.5', label: 'PA5' },
      { key: 'pin_PA.6', label: 'PA6' }, { key: 'pin_PA.7', label: 'PA7' },
      { key: 'pin_PB.0', label: 'PB0' }, { key: 'pin_PB.1', label: 'PB1' },
      { key: 'pin_PB.2', label: 'PB2' }, { key: 'pin_PB.3', label: 'PB3' },
      { key: 'pin_PB.4', label: 'PB4' }, { key: 'pin_PB.5', label: 'PB5' },
      { key: 'pin_PB.6', label: 'PB6' }, { key: 'pin_PB.7', label: 'PB7' },
      { key: 'pin_PC.0', label: 'PC0' }, { key: 'pin_PC.1', label: 'PC1' },
      { key: 'pin_PC.2', label: 'PC2' }, { key: 'pin_PC.3', label: 'PC3' },
      { key: 'pin_PC.4', label: 'PC4' }, { key: 'pin_PC.5', label: 'PC5' },
      { key: 'pin_PC.6', label: 'PC6' }, { key: 'pin_PC.7', label: 'PC7' },
    ] : i8051 ? [
      { key: 'pin_P0.0', label: 'P0.0' }, { key: 'pin_P0.1', label: 'P0.1' },
      { key: 'pin_P0.2', label: 'P0.2' }, { key: 'pin_P0.3', label: 'P0.3' },
      { key: 'pin_P0.4', label: 'P0.4' }, { key: 'pin_P0.5', label: 'P0.5' },
      { key: 'pin_P0.6', label: 'P0.6' }, { key: 'pin_P0.7', label: 'P0.7' },
      { key: 'pin_P1.0', label: 'P1.0' }, { key: 'pin_P1.1', label: 'P1.1' },
      { key: 'pin_P1.2', label: 'P1.2' }, { key: 'pin_P1.3', label: 'P1.3' },
      { key: 'pin_P1.4', label: 'P1.4' }, { key: 'pin_P1.5', label: 'P1.5' },
      { key: 'pin_P1.6', label: 'P1.6' }, { key: 'pin_P1.7', label: 'P1.7' },
      { key: 'pin_P2.0', label: 'P2.0' }, { key: 'pin_P2.1', label: 'P2.1' },
      { key: 'pin_P2.2', label: 'P2.2' }, { key: 'pin_P2.3', label: 'P2.3' },
      { key: 'pin_P2.4', label: 'P2.4' }, { key: 'pin_P2.5', label: 'P2.5' },
      { key: 'pin_P2.6', label: 'P2.6' }, { key: 'pin_P2.7', label: 'P2.7' },
      { key: 'pin_P3.0', label: 'P3.0' }, { key: 'pin_P3.1', label: 'P3.1' },
      { key: 'pin_P3.2', label: 'P3.2' }, { key: 'pin_P3.3', label: 'P3.3' },
      { key: 'pin_P3.4', label: 'P3.4' }, { key: 'pin_P3.5', label: 'P3.5' },
      { key: 'pin_P3.6', label: 'P3.6' }, { key: 'pin_P3.7', label: 'P3.7' },
    ] : esp32s3 ? [
      { key: 'pin_0',  label: 'D0 · BOOT' }, { key: 'pin_1',  label: 'D1' },
      { key: 'pin_2',  label: 'D2' },        { key: 'pin_4',  label: 'D4' },
      { key: 'pin_5',  label: 'D5' },        { key: 'pin_6',  label: 'D6' },
      { key: 'pin_7',  label: 'D7' },        { key: 'pin_8',  label: 'D8 · SDA' },
      { key: 'pin_9',  label: 'D9 · SCL' },  { key: 'pin_10', label: 'D10' },
      { key: 'pin_11', label: 'D11' },       { key: 'pin_15', label: 'D15' },
      { key: 'pin_16', label: 'D16' },       { key: 'pin_17', label: 'D17' },
      { key: 'pin_18', label: 'D18' },       { key: 'pin_35', label: 'D35' },
      { key: 'pin_36', label: 'D36' },       { key: 'pin_37', label: 'D37' },
      { key: 'pin_38', label: 'D38' },       { key: 'pin_39', label: 'D39' },
      { key: 'pin_40', label: 'D40' },       { key: 'pin_41', label: 'D41' },
      { key: 'pin_42', label: 'D42' },       { key: 'pin_43', label: 'TX0' },
      { key: 'pin_44', label: 'RX0' },       { key: 'pin_48', label: 'D48 · RGB' },
    ] : esp32cam ? [
      { key: 'pin_0',  label: 'IO0 · XCLK' }, { key: 'pin_1',  label: 'IO1 · U0T' },
      { key: 'pin_2',  label: 'IO2 · SD0' },  { key: 'pin_3',  label: 'IO3 · U0R' },
      { key: 'pin_4',  label: 'IO4 · FLASH' },{ key: 'pin_12', label: 'IO12 · SD2' },
      { key: 'pin_13', label: 'IO13 · SD3' }, { key: 'pin_14', label: 'IO14 · CLK' },
      { key: 'pin_15', label: 'IO15 · CMD' }, { key: 'pin_16', label: 'IO16 · U2R' },
      { key: 'pin_33', label: 'IO33 · LED' },
    ] : esp32c3 ? [
      { key: 'pin_0',  label: 'D0 · A0' },   { key: 'pin_1',  label: 'D1 · A1' },
      { key: 'pin_2',  label: 'D2 · A2' },   { key: 'pin_3',  label: 'D3 · A3' },
      { key: 'pin_4',  label: 'D4 · A4' },   { key: 'pin_5',  label: 'D5' },
      { key: 'pin_6',  label: 'D6' },        { key: 'pin_7',  label: 'D7' },
      { key: 'pin_8',  label: 'D8 · LED' },  { key: 'pin_9',  label: 'D9 · BOOT' },
      { key: 'pin_10', label: 'D10' },       { key: 'pin_20', label: 'RX · 20' },
      { key: 'pin_21', label: 'TX · 21' },
    ] : esp32 ? [
      { key: 'pin_2',  label: 'D2 · L' },  { key: 'pin_4',  label: 'D4' },
      { key: 'pin_5',  label: 'D5' },      { key: 'pin_12', label: 'D12' },
      { key: 'pin_13', label: 'D13' },     { key: 'pin_14', label: 'D14' },
      { key: 'pin_15', label: 'D15' },     { key: 'pin_16', label: 'D16' },
      { key: 'pin_17', label: 'D17' },     { key: 'pin_18', label: 'D18' },
      { key: 'pin_19', label: 'D19' },     { key: 'pin_21', label: 'D21' },
      { key: 'pin_22', label: 'D22' },     { key: 'pin_23', label: 'D23' },
      { key: 'pin_25', label: 'D25' },     { key: 'pin_26', label: 'D26' },
      { key: 'pin_27', label: 'D27' },     { key: 'pin_32', label: 'D32' },
      { key: 'pin_33', label: 'D33' },     { key: 'pin_34', label: 'D34' },
      { key: 'pin_35', label: 'D35' },     { key: 'pin_36', label: 'VP · 36' },
      { key: 'pin_39', label: 'VN · 39' }, { key: 'pin_1',  label: 'TX0' },
      { key: 'pin_3',  label: 'RX0' },
    ] : nano ? [
      ...unoPins,
      { key: 'pin_20', label: 'A6 · 20' }, { key: 'pin_21', label: 'A7 · 21' },
    ] : lpc2148 ? [
      { key: 'pin_0',  label: 'P0.0' },          { key: 'pin_1',  label: 'P0.1' },
      { key: 'pin_2',  label: 'P0.2 · TXD0' },   { key: 'pin_3',  label: 'P0.3 · RXD0' },
      { key: 'pin_4',  label: 'P0.4 · TXD1' },   { key: 'pin_5',  label: 'P0.5 · RXD1' },
      { key: 'pin_6',  label: 'P0.6' },          { key: 'pin_7',  label: 'P0.7 · SCK0' },
      { key: 'pin_8',  label: 'P0.8 · MISO0' },  { key: 'pin_9',  label: 'P0.9 · MOSI0' },
      { key: 'pin_10', label: 'P0.10 · SSEL0' }, { key: 'pin_11', label: 'P0.11' },
      { key: 'pin_12', label: 'P0.12 · LED1' },  { key: 'pin_13', label: 'P0.13 · LED2' },
      { key: 'pin_14', label: 'P0.14 · LED3' },  { key: 'pin_15', label: 'P0.15 · LED4' },
      { key: 'pin_16', label: 'P0.16' },         { key: 'pin_17', label: 'P0.17' },
      { key: 'pin_18', label: 'P0.18' },         { key: 'pin_19', label: 'P0.19' },
      { key: 'pin_20', label: 'P0.20' },         { key: 'pin_21', label: 'P0.21' },
      { key: 'pin_22', label: 'P0.22' },         { key: 'pin_23', label: 'P0.23' },
      { key: 'pin_25', label: 'P0.25 · AOUT' },  { key: 'pin_26', label: 'P0.26 · AIN0' },
      { key: 'pin_27', label: 'P0.27 · AIN1' },  { key: 'pin_28', label: 'P0.28 · AIN2' },
    ] : stm32 ? [
      { key: 'pin_0',    label: 'D0 · RX' },  { key: 'pin_1',  label: 'D1 · TX' },
      { key: 'pin_2',    label: 'D2' },       { key: 'pin_3',  label: 'D3~' },
      { key: 'pin_4',    label: 'D4' },       { key: 'pin_5',  label: 'D5~' },
      { key: 'pin_6',    label: 'D6~' },      { key: 'pin_7',  label: 'D7' },
      { key: 'pin_8',    label: 'D8' },       { key: 'pin_9',  label: 'D9~' },
      { key: 'pin_10',   label: 'D10~'},      { key: 'pin_11', label: 'D11~'},
      { key: 'pin_12',   label: 'D12' },      { key: 'pin_13', label: 'D13 · LD1' },
      { key: 'pin_14',   label: 'A0' },       { key: 'pin_15', label: 'A1 · DAC1' },
      { key: 'pin_16',   label: 'A2 · DAC2' },{ key: 'pin_17', label: 'A3' },
      { key: 'pin_18',   label: 'A4' },       { key: 'pin_19', label: 'A5' },
      { key: 'pin_PI11', label: 'PI11 · B1' },
    ] : unoPins;
    pins.forEach(pin => {
      const row = document.createElement('div');
      row.className = 'pin-row';
      row.dataset.pin = pin.key;
      row.innerHTML = `
        <span class="pin-label">${pin.label}</span>
        <span class="pin-mode">—</span>
        <span class="pin-val">—</span>
        <div class="pin-bar"><div class="pin-bar-fill"></div></div>`;
      grid.appendChild(row);
    });
  }

  /* ---------------------- REGISTER VIEWER ---------------------- */
  _buildRegisterViewer() {
    const cpuSec = document.getElementById('reg-section-cpu');
    const flagSec = document.getElementById('reg-section-flags');
    const portSec = document.getElementById('reg-section-ports');
    const extraSec = document.getElementById('reg-section-extra');
    if (!cpuSec || !flagSec || !portSec || !extraSec) return;
    cpuSec.innerHTML = '<div class="reg-section-title">CPU Registers</div>';
    flagSec.innerHTML = '<div class="reg-section-title">Flags</div>';
    portSec.innerHTML = '<div class="reg-section-title">Ports</div>';
    extraSec.innerHTML = '<div class="reg-section-title">Special</div>';
    cpuSec.innerHTML = '<div class="reg-section-title">CPU Registers</div>';
    flagSec.innerHTML = '<div class="reg-section-title">Flags</div>';
    portSec.innerHTML = '<div class="reg-section-title">Ports</div>';
    extraSec.innerHTML = '<div class="reg-section-title">Special</div>';
    const board = this._getActiveBoardType();
    const is8085 = board === 'intel_8085';
    const is8051 = board === 'intel_8051';
    const isLpc = board === 'lpc2148';
    const isStm32 = board === 'stm32f746_disco';
    if (!is8085 && !is8051 && !isLpc && !isStm32) {
      cpuSec.innerHTML += '<div class="reg-cell"><span class="reg-name" style="color:var(--text-muted)">No registers for this board</span></div>';
      return;
    }
    if (isStm32) {
      ['RCC_AHB1ENR','RCC_APB1ENR','RCC_APB2ENR','TIM2_CNT','TIM4_CCR1','ADC1_DR','DAC_DHR12R1'].forEach(r => {
        cpuSec.innerHTML += `<div class="reg-cell" data-reg="${r}"><span class="reg-name">${r}</span><span class="reg-hex">--</span><span class="reg-dec">-</span></div>`;
      });
      ['TXE','RXNE','EOC','TIM2_UIF','EXTI_PR'].forEach(f => {
        flagSec.innerHTML += `<div class="reg-cell" data-reg="F_${f}"><span class="reg-name">${f}</span><span class="reg-hex">-</span></div>`;
      });
      ['GPIOA_ODR','GPIOD_ODR','GPIOG_IDR','GPIOI_ODR','GPIOI_IDR','GPIOI_MODER'].forEach(p => {
        portSec.innerHTML += `<div class="reg-cell" data-reg="${p}"><span class="reg-name">${p}</span><span class="reg-hex">--</span></div>`;
      });
      ['USART1_SR','USART1_DR','SPI1_SR','I2C1_SR1','EXTI_IMR','RTC_TR','RNG_DR','SysTick_VAL'].forEach(s => {
        extraSec.innerHTML += `<div class="reg-cell" data-reg="${s}"><span class="reg-name">${s}</span><span class="reg-hex">--</span></div>`;
      });
      return;
    }
    if (isLpc) {
      ['PINSEL0','PINSEL1','T0TC','T0MR0','T0IR','AD0GDR','DACR'].forEach(r => {
        cpuSec.innerHTML += `<div class="reg-cell" data-reg="${r}"><span class="reg-name">${r}</span><span class="reg-hex">--</span><span class="reg-dec">-</span></div>`;
      });
      ['THRE','RXDA','T0IF','PLOCK'].forEach(f => {
        flagSec.innerHTML += `<div class="reg-cell" data-reg="F_${f}"><span class="reg-name">${f}</span><span class="reg-hex">-</span></div>`;
      });
      ['IO0PIN','IO0DIR','IO0SET','IO0CLR','IO1PIN','IO1DIR'].forEach(p => {
        portSec.innerHTML += `<div class="reg-cell" data-reg="${p}"><span class="reg-name">${p}</span><span class="reg-hex">--</span></div>`;
      });
      ['U0LSR','S0SPSR','I2C0STAT','PLLSTAT','VPBDIV','VICIRQStatus','RTC','WDTV'].forEach(s => {
        extraSec.innerHTML += `<div class="reg-cell" data-reg="${s}"><span class="reg-name">${s}</span><span class="reg-hex">--</span></div>`;
      });
      return;
    }
    if (is8085) {
      ['A','B','C','D','E','H','L','SP','PC'].forEach(r => {
        cpuSec.innerHTML += `<div class="reg-cell" data-reg="${r}"><span class="reg-name">${r}</span><span class="reg-hex">--</span><span class="reg-dec">-</span><span class="reg-bin">--------</span></div>`;
      });
      ['S','Z','AC','P','CY'].forEach(f => {
        flagSec.innerHTML += `<div class="reg-cell" data-reg="F_${f}"><span class="reg-name">${f}</span><span class="reg-hex">-</span></div>`;
      });
      [['PA_val','PA'],['PB_val','PB'],['PC_val','PC (Port)']].forEach(([id,label]) => {
        portSec.innerHTML += `<div class="reg-cell" data-reg="${id}"><span class="reg-name">${label}</span><span class="reg-hex">--</span><span class="reg-dec">-</span><span class="reg-bin">--------</span></div>`;
      });
    } else {
      ['ACC','B','SP','PC','DPTR'].forEach(r => {
        cpuSec.innerHTML += `<div class="reg-cell" data-reg="${r}"><span class="reg-name">${r}</span><span class="reg-hex">--</span><span class="reg-dec">-</span><span class="reg-bin">--------</span></div>`;
      });
      ['CY','AC','F0','RS1','RS0','OV','P'].forEach(f => {
        flagSec.innerHTML += `<div class="reg-cell" data-reg="F_${f}"><span class="reg-name">${f}</span><span class="reg-hex">-</span></div>`;
      });
      ['P0','P1','P2','P3'].forEach(p => {
        portSec.innerHTML += `<div class="reg-cell" data-reg="${p}"><span class="reg-name">${p}</span><span class="reg-hex">--</span><span class="reg-dec">-</span><span class="reg-bin">--------</span></div>`;
      });
      ['IE','IP','TCON','TMOD','TH0','TL0','TH1','TL1','SCON'].forEach(s => {
        extraSec.innerHTML += `<div class="reg-cell" data-reg="${s}"><span class="reg-name">${s}</span><span class="reg-hex">--</span><span class="reg-dec">-</span></div>`;
      });
    }
  }

  _updateRegisters() {
    if (!this.sim || !this.sim.isRunning) return;
    const pane = document.getElementById('pane-registers');
    if (pane && !pane.classList.contains('active') && !pane.closest('.popout-body')) return;
    const board = this._getActiveBoardType();
    const is8085 = board === 'intel_8085';
    const is8051 = board === 'intel_8051';
    const isLpc = board === 'lpc2148';
    const isStm32 = board === 'stm32f746_disco';
    if (!is8085 && !is8051 && !isLpc && !isStm32) return;
    // Auto-build if DOM not ready
    if (!document.querySelector('.reg-cell[data-reg="ACC"]') && !document.querySelector('.reg-cell[data-reg="A"]') && !document.querySelector('.reg-cell[data-reg="IO0PIN"]') && !document.querySelector('.reg-cell[data-reg="GPIOI_ODR"]')) {
      this._buildRegisterViewer();
    }
    let regs = null;
    if (is8085) {
      regs = this.sim._asmRuntime?._8085_getRegisters?.() || this.sim._8085Registers;
    } else if (isLpc) {
      regs = this.sim._lpc2148_getRegisters?.();
    } else if (isStm32) {
      regs = this.sim._stm32_getRegisters?.();
    } else {
      regs = this.sim._asmRuntime?._8051_getRegisters?.() || this.sim._8051Registers;
    }
    if (!regs) return;
    const toHex = (v, w) => (v >>> 0).toString(16).toUpperCase().padStart(w || 2, '0');
    const toBin = (v) => (v >>> 0).toString(2).padStart(8, '0').slice(-8);
    const updateCell = (name, val, isFlag) => {
      const el = document.querySelector(`.reg-cell[data-reg="${name}"]`);
      if (!el) return;
      const hexEl = el.querySelector('.reg-hex');
      const decEl = el.querySelector('.reg-dec');
      const binEl = el.querySelector('.reg-bin');
      if (isFlag) {
        const prev = hexEl.textContent;
        hexEl.textContent = val ? '1' : '0';
        hexEl.className = val ? 'reg-hex flag-on' : 'reg-hex flag-off';
        if (prev !== hexEl.textContent && prev !== '--') { el.classList.add('changed'); setTimeout(() => el.classList.remove('changed'), 300); }
      } else {
        const prev = hexEl.textContent;
        hexEl.textContent = '0x' + toHex(val, (isLpc || isStm32) ? 8 : 2);
        if (decEl) decEl.textContent = val;
        if (binEl) binEl.textContent = toBin(val);
        if (prev !== hexEl.textContent && prev !== '--') { el.classList.add('changed'); setTimeout(() => el.classList.remove('changed'), 300); }
      }
    };
    if (isStm32) {
      ['RCC_AHB1ENR','RCC_APB1ENR','RCC_APB2ENR','TIM2_CNT','TIM4_CCR1','ADC1_DR','DAC_DHR12R1','GPIOA_ODR','GPIOD_ODR','GPIOG_IDR','GPIOI_ODR','GPIOI_IDR','GPIOI_MODER','USART1_SR','USART1_DR','SPI1_SR','I2C1_SR1','EXTI_IMR','RTC_TR','RNG_DR','SysTick_VAL'].forEach(k => {
        if (regs[k] !== undefined) updateCell(k, regs[k]);
      });
      updateCell('F_TXE', (regs.USART1_SR & 0x80) ? 1 : 0, true);
      updateCell('F_RXNE', (regs.USART1_SR & 0x20) ? 1 : 0, true);
      updateCell('F_EOC', (regs.ADC1_SR & 0x02) ? 1 : 0, true);
      updateCell('F_TIM2_UIF', (regs.TIM2_SR & 0x01) ? 1 : 0, true);
      updateCell('F_EXTI_PR', (regs.EXTI_PR || 0) !== 0 ? 1 : 0, true);
      return;
    }
    if (is8085) {
      updateCell('A', regs.A); updateCell('B', regs.B); updateCell('C', regs.C);
      updateCell('D', regs.D); updateCell('E', regs.E); updateCell('H', regs.H);
      updateCell('L', regs.L); updateCell('SP', regs.SP); updateCell('PC', regs.PC);
      updateCell('F_S', (regs.S)); updateCell('F_Z', (regs.Z));
      updateCell('F_AC', (regs.AC)); updateCell('F_P', (regs.P)); updateCell('F_CY', (regs.CY));
      updateCell('PA_val', regs.PA); updateCell('PB_val', regs.PB); updateCell('PC_val', regs.PC_port !== undefined ? regs.PC_port : 0);
    } else {
      updateCell('ACC', regs.ACC); updateCell('B', regs.B);
      updateCell('SP', regs.SP); updateCell('PC', regs.PC);
      updateCell('DPTR', regs.DPTR);
      updateCell('F_CY', regs.CY); updateCell('F_AC', regs.AC);
      updateCell('F_F0', regs.F0); updateCell('F_RS1', regs.RS1);
      updateCell('F_RS0', regs.RS0); updateCell('F_OV', regs.OV);
      updateCell('F_P', regs.P);
      updateCell('P0', regs.P0); updateCell('P1', regs.P1);
      updateCell('P2', regs.P2); updateCell('P3', regs.P3);
      ['IE','IP','TCON','TMOD','TH0','TL0','TH1','TL1','SCON'].forEach(s => {
        if (regs[s] !== undefined) updateCell(s, regs[s]);
      });
    }
    if (isLpc) {
      ['PINSEL0','PINSEL1','T0TC','T0MR0','T0IR','AD0GDR','DACR','IO0PIN','IO0DIR','IO0SET','IO0CLR','IO1PIN','IO1DIR','U0LSR','S0SPSR','I2C0STAT','PLLSTAT','VPBDIV','VICIRQStatus','RTC','WDTV'].forEach(k => {
        if (regs[k] !== undefined) updateCell(k, regs[k]);
      });
      updateCell('F_THRE', (regs.U0LSR & 0x20) ? 1 : 0, true);
      updateCell('F_RXDA', (regs.U0LSR & 0x01) ? 1 : 0, true);
      updateCell('F_T0IF', (regs.T0IR & 0x01) ? 1 : 0, true);
      updateCell('F_PLOCK', (regs.PLLSTAT & 0x0400) ? 1 : 0, true);
    }
  }

  /* ---------------------- MEMORY / SFR VIEWER ---------------------- */
  _buildMemoryViewer() {
    const viewer = document.getElementById('memory-viewer');
    if (!viewer) return;
    const board = this._getActiveBoardType();
    const is8085 = board === 'intel_8085';
    const is8051 = board === 'intel_8051';
    if (!is8085 && !is8051) {
      viewer.innerHTML = '<div style="padding:10px;color:var(--text-muted)">No memory viewer for this board</div>';
      return;
    }
    let html = '<div class="mem-header"><span></span>';
    for (let i = 0; i < 16; i++) html += `<span>${i.toString(16).toUpperCase()}</span>`;
    html += '</div>';
    const base = this._xramPageAddr || 0;
    for (let row = 0; row < 16; row++) {
      const addr = base + row * 16;
      html += `<div class="mem-row" data-row="${row}"><span class="mem-addr">${addr.toString(16).toUpperCase().padStart(4, '0')}</span>`;
      for (let col = 0; col < 16; col++) {
        html += `<span class="mem-byte" data-addr="${addr + col}">--</span>`;
      }
      html += '</div>';
    }
    viewer.innerHTML = html;
    this._memoryPrev = {};
    if (!this._xramUserdata) this._xramUserdata = {};
    if (this._memoryView === undefined) this._memoryView = 'ram';
    if (this._xramPageAddr === undefined) this._xramPageAddr = 0;
    const sel = document.getElementById('memory-view-select');
    if (sel && !sel._xramBound) {
      sel._xramBound = true;
      sel.value = this._memoryView;
      sel.addEventListener('change', (e) => {
        this._memoryView = e.target.value;
        this._memoryPrev = {};
        this._rebuildMemGrid();
      });
    }
    this._setupMemControls();
    this._updateMemControls();
  }

  _setupMemControls() {
    const goBtn = document.getElementById('btn-memory-xram-go');
    const prevBtn = document.getElementById('btn-memory-xram-prev');
    const nextBtn = document.getElementById('btn-memory-xram-next');
    const addrInput = document.getElementById('memory-xram-addr');
    if (goBtn && !goBtn._xramBound) {
      goBtn._xramBound = true;
      goBtn.addEventListener('click', () => {
        const val = parseInt(addrInput.value, 16);
        if (!isNaN(val)) {
          this._xramPageAddr = val & 0xFFF00;
          this._memoryPrev = {};
          this._rebuildMemGrid();
        }
      });
      addrInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') goBtn.click();
      });
    }
    if (prevBtn && !prevBtn._xramBound) {
      prevBtn._xramBound = true;
      prevBtn.addEventListener('click', () => {
        this._xramPageAddr = (this._xramPageAddr - 256) & 0xFFFF;
        this._xramPageAddr &= 0xFFF00;
        this._memoryPrev = {};
        this._rebuildMemGrid();
      });
    }
    if (nextBtn && !nextBtn._xramBound) {
      nextBtn._xramBound = true;
      nextBtn.addEventListener('click', () => {
        this._xramPageAddr = (this._xramPageAddr + 256) & 0xFFFF;
        this._xramPageAddr &= 0xFFF00;
        this._memoryPrev = {};
        this._rebuildMemGrid();
      });
    }
  }

  _updateMemControls() {
    const board = this._getActiveBoardType();
    const show = board === 'intel_8085' || board === 'intel_8051';
    ['memory-xram-addr-label', 'memory-xram-addr', 'btn-memory-xram-go', 'btn-memory-xram-prev', 'btn-memory-xram-next'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = show ? '' : 'none';
    });
  }

  _rebuildMemGrid() {
    const viewer = document.getElementById('memory-viewer');
    if (!viewer) return;
    const base = this._xramPageAddr;
    let html = '<div class="mem-header"><span></span>';
    for (let i = 0; i < 16; i++) html += `<span>${i.toString(16).toUpperCase()}</span>`;
    html += '</div>';
    for (let row = 0; row < 16; row++) {
      const addr = base + row * 16;
      html += `<div class="mem-row" data-row="${row}"><span class="mem-addr">${addr.toString(16).toUpperCase().padStart(4, '0')}</span>`;
      for (let col = 0; col < 16; col++) {
        const absAddr = addr + col;
        html += `<span class="mem-byte xram-editable" data-addr="${absAddr}">--</span>`;
      }
      html += '</div>';
    }
    viewer.innerHTML = html;
    this._memoryPrev = {};
    this._attachXramEditHandlers();
  }

  _attachXramEditHandlers() {
    const viewer = document.getElementById('memory-viewer');
    if (!viewer || viewer._xramEditBound) return;
    viewer._xramEditBound = true;
    viewer.addEventListener('dblclick', (e) => {
      const cell = e.target.closest('.mem-byte.xram-editable');
      if (!cell) return;
      if (cell.querySelector('input')) return;
      const addr = parseInt(cell.dataset.addr, 10);
      const curVal = cell.textContent.trim();
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 2;
      input.className = 'mem-edit-input';
      input.value = curVal === '--' ? '' : curVal;
      cell.textContent = '';
      cell.appendChild(input);
      input.focus();
      input.select();
      let committed = false;
      const commit = () => {
        if (committed) return;
        committed = true;
        let hex = input.value.trim();
        if (hex !== '') {
          let num = parseInt(hex, 16);
          if (isNaN(num)) num = 0;
          num = num & 0xFF;
          cell.textContent = num.toString(16).toUpperCase().padStart(2, '0');
          this._xramUserdata[addr] = num;
          if (this.sim && this.sim._asmRuntime && this.sim._asmRuntime._8051_setXramByte) {
            this.sim._asmRuntime._8051_setXramByte(addr, num);
          }
          this._memoryPrev[addr] = num;
        } else {
          cell.textContent = curVal;
        }
        input.remove();
      };
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') commit(); if (ev.key === 'Escape') { committed = true; cell.textContent = curVal; input.remove(); } });
      input.addEventListener('blur', commit);
    });
  }

  _applyXramData() {
    if (!this._xramUserdata || !this.sim || !this.sim._asmRuntime) return;
    const setXram = this.sim._asmRuntime._8051_setXramByte;
    if (!setXram) return;
    for (const addr in this._xramUserdata) {
      setXram(parseInt(addr, 10), this._xramUserdata[addr]);
    }
  }

  _updateMemory() {
    const pane = document.getElementById('pane-memory');
    if (pane && !pane.classList.contains('active') && !pane.closest('.popout-body')) return;
    const board = this._getActiveBoardType();
    const is8085 = board === 'intel_8085';
    const is8051 = board === 'intel_8051';
    if (!is8085 && !is8051) return;
    const viewer = document.getElementById('memory-viewer');
    if (!viewer) return;
    if (!viewer.querySelector('.mem-byte')) {
      this._buildMemoryViewer();
    }
    if (this._memoryView === 'xram' && is8051) {
      if (this.sim && this.sim.isRunning) this._applyXramData();
      const base = this._xramPageAddr || 0;
      let bytes = null;
      if (this.sim && this.sim.isRunning && this.sim._asmRuntime?._8051_getXramPage) {
        bytes = this.sim._asmRuntime._8051_getXramPage(base, 256);
      } else {
        bytes = [];
        for (let i = 0; i < 256; i++) {
          bytes.push(this._xramUserdata[base + i] !== undefined ? this._xramUserdata[base + i] : 0);
        }
      }
      if (!bytes) return;
      for (let i = 0; i < bytes.length; i++) {
        const absAddr = base + i;
        const el = viewer.querySelector(`.mem-byte[data-addr="${absAddr}"]`);
        if (!el) continue;
        if (el.querySelector('input')) continue;
        const hex = bytes[i].toString(16).toUpperCase().padStart(2, '0');
        const prev = this._memoryPrev[absAddr];
        el.textContent = hex;
        el.className = 'mem-byte xram-editable';
        if (bytes[i] === 0) el.classList.add('zero');
        if (prev !== undefined && prev !== bytes[i]) el.classList.add('changed');
        this._memoryPrev[absAddr] = bytes[i];
      }
      let dpVal = 0;
      if (this.sim && this.sim.isRunning) {
        const regs = this.sim._asmRuntime?._8051_getRegisters?.() || this.sim._8051Registers;
        dpVal = regs?.DPTR || 0;
      }
      const status = document.getElementById('memory-status');
      if (status) status.textContent = `DPTR: 0x${dpVal.toString(16).toUpperCase().padStart(4, '0')} | Page: 0x${base.toString(16).toUpperCase().padStart(4, '0')}`;
      return;
    }
    if (!this.sim || !this.sim.isRunning) return;
    let regs = null;
    if (is8085) {
      regs = this.sim._asmRuntime?._8085_getRegisters?.() || this.sim._8085Registers;
    } else {
      regs = this.sim._asmRuntime?._8051_getRegisters?.() || this.sim._8051Registers;
    }
    if (!regs) return;
    const base = this._xramPageAddr || 0;
    let bytes = null;
    if (is8085 && this.sim._asmRuntime?._8085_getMemoryPage) {
      bytes = this.sim._asmRuntime._8085_getMemoryPage(base, 256);
    } else if (is8051 && this.sim._asmRuntime?._8051_getMemoryPage) {
      bytes = this.sim._asmRuntime._8051_getMemoryPage(base, 128);
    }
    if (!bytes) return;
    const pc = regs.PC !== undefined ? regs.PC : 0;
    for (let i = 0; i < bytes.length && i < 256; i++) {
      const absAddr = base + i;
      const el = document.querySelector(`.mem-byte[data-addr="${absAddr}"]`);
      if (!el) continue;
      const hex = bytes[i].toString(16).toUpperCase().padStart(2, '0');
      const prev = this._memoryPrev[absAddr];
      el.textContent = hex;
      el.className = 'mem-byte';
      if (bytes[i] === 0) el.classList.add('zero');
      if (absAddr >= (pc & 0xFFF0) && absAddr < ((pc & 0xFFF0) + 16)) el.classList.add('pc-hl');
      if (prev !== undefined && prev !== bytes[i]) el.classList.add('changed');
      this._memoryPrev[absAddr] = bytes[i];
    }
    const status = document.getElementById('memory-status');
    if (status) status.textContent = `PC: 0x${pc.toString(16).toUpperCase().padStart(4, '0')} | Page: 0x${base.toString(16).toUpperCase().padStart(4, '0')}`;
  }

  /* ---------------------- BEFORE UNLOAD GUARD ---------------------- */
  _setupBeforeUnloadGuard() {
    window.addEventListener('beforeunload', (e) => {
      if (window.StorageManager?.isDirty()) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    });
  }

  /* ---------------------- LOADING OVERLAY ---------------------- */
  _hideLoadingOverlay() {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    overlay.classList.add('fade-out');
    setTimeout(() => {
      overlay.style.display = 'none';
    }, 400);
  }

  /* ---------------------- FIRST-VISIT TOUR ---------------------- */
  _initTour() {
    this._tourSteps = [
      {
        title: 'Welcome to ArduSim',
        description: 'Build circuits, write Arduino code, and see your ideas run in the browser. Here is a quick tour of the workspace.'
      },
      {
        title: 'Start with an example',
        description: 'Explore ready-made sketches and circuits here. Examples are a quick way to learn or start a new project.',
        target: '#btn-examples'
      },
      {
        title: 'Find components',
        description: 'Search the component library, then select a part and place it on the circuit canvas.',
        target: '#component-search'
      },
      {
        title: 'Build your circuit',
        description: 'Arrange parts on the canvas and connect their pins to create your circuit.',
        target: '#canvas-wrapper'
      },
      {
        title: 'Write your code',
        description: 'Edit your Arduino sketch here. The editor includes code completion and compile checks.',
        target: '#editor-container'
      },
      {
        title: 'Run the simulation',
        description: 'Press Run to compile your sketch and simulate the circuit.',
        target: '#btn-run'
      },
      {
        title: 'See what your circuit does',
        description: 'Use the Serial Monitor and other instrument tabs to inspect output from your simulation.',
        target: '#tab-serial'
      }
    ];
    this._tourOverlay = document.getElementById('tour-overlay');
    if (!this._tourOverlay) return;

    document.getElementById('tour-next')?.addEventListener('click', () => {
      if (this._tourIndex >= this._tourActiveSteps.length - 1) {
        this._endTour();
        return;
      }
      this._tourIndex++;
      this._renderTourStep();
    });
    document.getElementById('tour-back')?.addEventListener('click', () => {
      if (this._tourIndex > 0) {
        this._tourIndex--;
        this._renderTourStep();
      }
    });
    document.getElementById('tour-close')?.addEventListener('click', () => this._endTour());
    document.getElementById('tour-skip')?.addEventListener('click', () => this._endTour());
    document.addEventListener('keydown', (event) => {
      if (this._tourOverlay.classList.contains('hidden')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        this._endTour();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        document.getElementById('tour-next')?.click();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        document.getElementById('tour-back')?.click();
      } else if (event.key === 'Tab') {
        const focusable = [...this._tourOverlay.querySelectorAll('button:not(:disabled)')];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    });

    let tourCompleted = false;
    try {
      tourCompleted = localStorage.getItem('ardusim-tour-completed') === 'true';
    } catch (error) {
      console.warn('[ArduSim] Could not read tour preference:', error);
    }
    if (!tourCompleted) {
      setTimeout(() => this._startTour(), 450);
    }
  }

  _startTour() {
    if (!this._tourOverlay) return;
    this._tourPreviousFocus = document.activeElement;
    this._tourIndex = 0;
    this._tourActiveSteps = this._tourSteps.filter((step) => {
      if (!step.target) return true;
      const target = document.querySelector(step.target);
      return target && target.getClientRects().length > 0;
    });
    this._tourOverlay.classList.remove('hidden');
    this._tourOverlay.setAttribute('aria-hidden', 'false');
    this._renderTourStep();
    document.getElementById('tour-close')?.focus();
  }

  _renderTourStep() {
    const previousTarget = document.querySelector('.tour-highlight');
    previousTarget?.classList.remove('tour-highlight');

    while (this._tourIndex < this._tourActiveSteps.length) {
      const step = this._tourActiveSteps[this._tourIndex];
      const target = step.target ? document.querySelector(step.target) : null;
      if (!step.target || (target && target.getClientRects().length > 0)) break;
      this._tourIndex++;
    }
    if (this._tourIndex >= this._tourActiveSteps.length) {
      this._endTour();
      return;
    }

    const currentStep = this._tourActiveSteps[this._tourIndex];
    const target = currentStep.target ? document.querySelector(currentStep.target) : null;
    if (target && target.getClientRects().length > 0) {
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      target.classList.add('tour-highlight');
    }

    const stepCount = document.getElementById('tour-step-count');
    const title = document.getElementById('tour-title');
    const description = document.getElementById('tour-description');
    const progress = document.getElementById('tour-progress-bar');
    const backButton = document.getElementById('tour-back');
    const nextButton = document.getElementById('tour-next');
    if (stepCount) stepCount.textContent = `STEP ${this._tourIndex + 1} OF ${this._tourActiveSteps.length}`;
    if (title) title.textContent = currentStep.title;
    if (description) description.textContent = currentStep.description;
    if (progress) progress.style.width = `${((this._tourIndex + 1) / this._tourActiveSteps.length) * 100}%`;
    if (backButton) backButton.disabled = this._tourIndex === 0;
    if (nextButton) nextButton.textContent = this._tourIndex === this._tourActiveSteps.length - 1 ? 'Finish' : 'Next';
  }

  _endTour() {
    if (!this._tourOverlay || this._tourOverlay.classList.contains('hidden')) return;
    document.querySelector('.tour-highlight')?.classList.remove('tour-highlight');
    this._tourOverlay.classList.add('hidden');
    this._tourOverlay.setAttribute('aria-hidden', 'true');
    try {
      localStorage.setItem('ardusim-tour-completed', 'true');
    } catch (error) {
      console.warn('[ArduSim] Could not save tour preference:', error);
    }
    const previousFocus = this._tourPreviousFocus;
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus.getClientRects().length > 0) {
      previousFocus.focus();
    }
  }

  /* ---------------------- THEME ---------------------- */
  _toggleTheme(iconDark, iconLight) {
    const body = document.body;
    const isDark = body.classList.contains('dark-theme');
    const darkMode = !isDark;
    body.classList.toggle('dark-theme', darkMode);
    body.classList.toggle('light-theme', !darkMode);
    if (this.editor?.setTheme) this.editor.setTheme(darkMode);
    if (typeof window !== 'undefined' && window.monaco) {
      window.monaco.editor?.setTheme(darkMode ? 'arduino-dark' : 'arduino-light');
    }
    if (iconDark)  iconDark.classList.toggle('hidden', !darkMode);
    if (iconLight) iconLight.classList.toggle('hidden', darkMode);
    try { localStorage.setItem('ardusim-theme', darkMode ? 'arduino-dark' : 'arduino-light'); } catch (e) {}
  }

  _loadTheme() {
    let theme;
    try { theme = localStorage.getItem('ardusim-theme'); } catch (e) { theme = null; }
    const darkMode = theme !== 'light' && theme !== 'arduino-light';
    const iconDark  = document.getElementById('theme-icon-dark');
    const iconLight = document.getElementById('theme-icon-light');
    document.body.classList.toggle('dark-theme', darkMode);
    document.body.classList.toggle('light-theme', !darkMode);
    if (this.editor?.setTheme) this.editor.setTheme(darkMode);
    if (typeof window !== 'undefined' && window.monaco) {
      window.monaco.editor?.setTheme(darkMode ? 'arduino-dark' : 'arduino-light');
    }
    if (iconDark)  iconDark.classList.toggle('hidden', !darkMode);
    if (iconLight) iconLight.classList.toggle('hidden', darkMode);
  }

  /* ---------------------- STATUS BAR ---------------------- */
  _updateStatus(msg) {
    const el = document.getElementById('sim-status-text');
    if (el) el.textContent = msg;
  }

  _updateCompileStatus(msg) {
    const el = document.getElementById('compile-status');
    if (el) el.textContent = `● ${msg}`;
  }

  _startCompileTimer(label = 'Compiling…') {
    if (this._compileTimerId) {
      clearInterval(this._compileTimerId);
      this._compileTimerId = null;
    }
    this._compileStartedAt = performance.now();
    const timeEl = document.getElementById('compile-time');
    const renderTick = () => {
      const elapsedSec = ((performance.now() - this._compileStartedAt) / 1000).toFixed(1);
      this._updateCompileStatus(`${label} ${elapsedSec}s`);
      if (timeEl) {
        timeEl.textContent = `⏱ ${elapsedSec}s`;
        timeEl.classList.remove('hidden');
      }
    };
    renderTick();
    this._compileTimerId = setInterval(renderTick, 100);
  }

  _stopCompileTimer({ cached = false, hide = false } = {}) {
    if (this._compileTimerId) {
      clearInterval(this._compileTimerId);
      this._compileTimerId = null;
    }
    const elapsedMs = this._compileStartedAt ? Math.max(0, performance.now() - this._compileStartedAt) : 0;
    this._compileStartedAt = null;
    const formatted = `${(elapsedMs / 1000).toFixed(2)}s`;
    const timeEl = document.getElementById('compile-time');
    if (timeEl) {
      if (hide) {
        timeEl.classList.add('hidden');
      } else {
        timeEl.textContent = `⏱ ${formatted}${cached ? ' (cached)' : ''}`;
        timeEl.classList.remove('hidden');
      }
    }
    return formatted;
  }

  /* ---------------------- MODALS ---------------------- */
  _showModal(modalId) {
    const overlay = document.getElementById('modal-overlay');
    const modal   = document.getElementById(modalId);
    if (!overlay || !modal) return;
    overlay.classList.remove('hidden');
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('active'));
    modal.classList.add('active');
  }

  _showRemoteModal() {
    const overlay = document.getElementById('modal-remote-overlay');
    const modal = document.getElementById('modal-remote');
    const idle = document.getElementById('remote-idle');
    const active = document.getElementById('remote-active');
    if (!overlay || !modal) return;

    const sim = this.sim;
    if (sim && sim.isRunning && sim.sessionId) {
      // Simulation is running — show session code
      idle?.classList.add('hidden');
      active?.classList.remove('hidden');
      const sessionInput = document.getElementById('remote-session-id');
      const urlInput = document.getElementById('remote-url');
      if (sessionInput) sessionInput.value = sim.sessionId;

      // Determine host and port
      const currentHost = window.location.hostname || '127.0.0.1';
      const isSecure = window.location.protocol === 'https:';
      const scheme = isSecure ? 'https' : 'http';
      const isGitHubPages = currentHost.endsWith('.github.io');
      const isLocal = currentHost === 'localhost' || currentHost === '127.0.0.1' || currentHost === '0.0.0.0';
      const pagePath = isGitHubPages ? '/remote.html' : '/remote';
      let basePath = '';
      if (isGitHubPages) {
        const segs = window.location.pathname.split('/').filter(Boolean);
        if (segs.length > 0) basePath = '/' + segs[0];
      }

      const renderRemoteUrl = (remoteUrl) => {
        if (urlInput) urlInput.value = remoteUrl;
        const qrContainer = document.getElementById('remote-qr');
        if (qrContainer && typeof QRCode !== 'undefined') {
          qrContainer.innerHTML = '';
          new QRCode(qrContainer, {
            text: remoteUrl,
            width: 160,
            height: 160,
            colorDark: '#000000',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M,
          });
        }
      };

      if (!isLocal) {
        // Hosted online (e.g. Firebase Hosting, GitHub Pages, custom domain)
        const port = window.location.port;
        const portStr = (!port || port === '80' || port === '443') ? '' : `:${port}`;
        const remoteUrl = `${scheme}://${currentHost}${portStr}${basePath}${pagePath}?session=${sim.sessionId}`;
        renderRemoteUrl(remoteUrl);
      } else {
        // Local server — fetch LAN IP from /api/host so phones on the same Wi-Fi can connect
        const fallbackPort = window.location.port || '3000';
        fetch('/api/host').then(r => r.json()).then(info => {
          const host = info.ip || currentHost;
          const port = info.port || fallbackPort;
          const portStr = (!port || port === '80' || port === '443') ? '' : `:${port}`;
          const remoteUrl = `${scheme}://${host}${portStr}${basePath}${pagePath}?session=${sim.sessionId}`;
          renderRemoteUrl(remoteUrl);
        }).catch(() => {
          const portStr = (!fallbackPort || fallbackPort === '80' || fallbackPort === '443') ? '' : `:${fallbackPort}`;
          const remoteUrl = `${scheme}://${currentHost}${portStr}${basePath}${pagePath}?session=${sim.sessionId}`;
          renderRemoteUrl(remoteUrl);
        });
      }
    } else {
      // Not running — show idle message
      idle?.classList.remove('hidden');
      active?.classList.add('hidden');
    }

    overlay.classList.remove('hidden');
    modal.classList.add('active');

    // Copy session button
    const copySessionBtn = document.getElementById('btn-copy-session');
    copySessionBtn?.addEventListener('click', () => {
      const input = document.getElementById('remote-session-id');
      if (input) { navigator.clipboard?.writeText(input.value); this.showToast('Session code copied', 'success'); }
    }, { once: true });

    // Copy URL button
    const copyUrlBtn = document.getElementById('btn-copy-url');
    copyUrlBtn?.addEventListener('click', () => {
      const input = document.getElementById('remote-url');
      if (input) { navigator.clipboard?.writeText(input.value); this.showToast('URL copied', 'success'); }
    }, { once: true });
  }

  _closeModal() {
    const overlay = document.getElementById('modal-overlay');
    if (overlay) overlay.classList.add('hidden');
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('active'));
    this._closePropsModal();
  }

  /* ---------------------- CONTEXT MENU ---------------------- */
  _showContextMenu(inst, x, y) {
    this._closeContextMenu();
    const menu = document.getElementById('canvas-context-menu');
    if (!menu) return;
    menu.style.left = `${x}px`;
    menu.style.top  = `${y}px`;
    menu.classList.remove('hidden');
    menu.classList.add('active');

    const compGroup   = document.getElementById('ctx-comp-group');
    const wireGroup   = document.getElementById('ctx-wire-group');
    const annGroup    = document.getElementById('ctx-annotation-group');
    const itemDelete  = document.getElementById('ctx-delete');
    const itemProps   = document.getElementById('ctx-props');
    const itemDuplicate = document.getElementById('ctx-duplicate');
    const itemRotate  = document.getElementById('ctx-rotate');
    const itemEditLabel = document.getElementById('ctx-edit-label');
    const labelPalette = document.getElementById('label-palette');
    const labelColorPicker = document.getElementById('ctx-label-color-picker');
    const resetLabelPosBtn = document.getElementById('ctx-reset-label-pos');
    const itemEditAnn = document.getElementById('ctx-edit-annotation');
    const annPalette  = document.getElementById('annotation-palette');
    const annColorPicker = document.getElementById('ctx-ann-color-picker');
    const itemWireAuto = document.getElementById('ctx-wire-auto');
    const itemWireAutoAll = document.getElementById('ctx-wire-auto-all');
    const wirePalette = document.getElementById('wire-palette');
    const itemWireOrthogonal = document.getElementById('ctx-wire-orthogonal');
    const itemWireBezier = document.getElementById('ctx-wire-bezier');
    const itemWireResetRoute = document.getElementById('ctx-wire-reset-route');

    const cleanup = () => this._closeContextMenu();

    const isWire = inst && (inst.type === 'wire' || !!inst.wire);
    const wireObj = isWire ? (inst.wire || inst) : null;
    const isAnn = inst && (inst.type === 'annotation' || !!inst.annotation);
    const annObj = isAnn ? (inst.annotation || inst) : null;

    if (isAnn) {
      if (compGroup) compGroup.classList.add('hidden');
      if (wireGroup) wireGroup.classList.add('hidden');
      if (annGroup) annGroup.classList.remove('hidden');

      if (itemEditAnn) {
        itemEditAnn.onclick = () => {
          const newText = window.prompt('Edit annotation text:', annObj.text);
          if (newText !== null && newText.trim() && newText !== annObj.text) {
            this.canvas?.setAnnotationText(annObj.id, newText.trim());
          }
          cleanup();
        };
      }

      const curAnnColor = (annObj.color || '#ffffff').toLowerCase();
      if (annPalette) {
        annPalette.querySelectorAll('.ann-color-btn').forEach(btn => {
          const isSelected = btn.dataset.color.toLowerCase() === curAnnColor;
          btn.classList.toggle('active', isSelected);
          btn.onclick = (e) => {
            e.stopPropagation();
            this.canvas?.setAnnotationColor(annObj.id, btn.dataset.color);
            cleanup();
          };
        });
      }

      if (annColorPicker) {
        annColorPicker.value = annObj.color || '#ffffff';
        annColorPicker.oninput = (e) => {
          this.canvas?.setAnnotationColor(annObj.id, e.target.value);
        };
        annColorPicker.onchange = () => cleanup();
      }
    } else if (isWire) {
      if (compGroup) compGroup.classList.add('hidden');
      if (wireGroup) wireGroup.classList.remove('hidden');
      if (annGroup) annGroup.classList.add('hidden');

      // Highlight current wire color in palette
      if (wirePalette) {
        wirePalette.querySelectorAll('.wire-color-btn').forEach(btn => {
          const isSelected = wireObj && wireObj.color && wireObj.color.toLowerCase() === btn.dataset.color.toLowerCase();
          btn.classList.toggle('active', !!isSelected);

          btn.onclick = (e) => {
            e.stopPropagation();
            if (wireObj) {
              this.canvas?.setWireColor(wireObj.id, btn.dataset.color);
            }
            cleanup();
          };
        });
      }

      if (itemWireAuto) {
        itemWireAuto.onclick = () => {
          if (wireObj) {
            this.canvas?.setWireColor(wireObj.id, null);
          }
          cleanup();
        };
      }
      if (itemWireAutoAll) {
        itemWireAutoAll.onclick = () => {
          this.canvas?.autoColorWires();
          cleanup();
        };
      }

      // Wire style toggle
      const currentStyle = wireObj ? (wireObj.routeStyle || 'orthogonal') : 'orthogonal';
      if (itemWireOrthogonal) {
        itemWireOrthogonal.classList.toggle('active', currentStyle === 'orthogonal');
        itemWireOrthogonal.onclick = () => {
          if (wireObj) this.canvas?.setWireStyle(wireObj.id, 'orthogonal');
          cleanup();
        };
      }
      if (itemWireBezier) {
        itemWireBezier.classList.toggle('active', currentStyle === 'bezier');
        itemWireBezier.onclick = () => {
          if (wireObj) this.canvas?.setWireStyle(wireObj.id, 'bezier');
          cleanup();
        };
      }
      if (itemWireResetRoute) {
        itemWireResetRoute.onclick = () => {
          if (wireObj) this.canvas?.resetWireRoute(wireObj.id);
          cleanup();
        };
      }
    } else {
      if (compGroup) compGroup.classList.remove('hidden');
      if (wireGroup) wireGroup.classList.add('hidden');
      if (annGroup) annGroup.classList.add('hidden');

      itemProps?.removeEventListener('click', itemProps._handler);
      itemProps._handler = () => { if (inst) this.openPropsModal(inst); cleanup(); };
      itemProps?.addEventListener('click', itemProps._handler, { once: true });

      itemDuplicate?.removeEventListener('click', itemDuplicate._handler);
      itemDuplicate._handler = () => { this.canvas?.duplicateSelected?.(); cleanup(); };
      itemDuplicate?.addEventListener('click', itemDuplicate._handler, { once: true });

      const itemPackSubckt = document.getElementById('ctx-pack-subcircuit');
      if (itemPackSubckt) {
        itemPackSubckt.onclick = () => {
          cleanup();
          if (inst && !inst.selected) inst.selected = true;
          this.openCreateSubcircuitModal();
        };
      }
      const itemExplodeSubckt = document.getElementById('ctx-explode-subcircuit');
      if (itemExplodeSubckt) {
        const isSubckt = !!(inst && (window.SubcircuitManager?.isSubcircuitType?.(inst.type) || inst.props?.subcircuitDef));
        itemExplodeSubckt.classList.toggle('hidden', !isSubckt);
        itemExplodeSubckt.onclick = () => {
          if (inst) this.canvas?.explodeSubcircuit?.(inst.id);
          cleanup();
        };
      }

      itemRotate?.removeEventListener('click', itemRotate._handler);
      itemRotate._handler = () => { this.canvas?.rotateSelected?.(); cleanup(); };
      itemRotate?.addEventListener('click', itemRotate._handler, { once: true });

      if (itemEditLabel) {
        itemEditLabel.onclick = () => {
          const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst?.type];
          const curLabel = inst?.props?.label || (def?.hideLabel ? '' : ((def && def.name) || inst?.type));
          const newLabel = window.prompt('Edit component label:', curLabel);
          if (newLabel !== null && inst) {
            this.canvas?.setComponentLabel(inst.id, newLabel.trim());
          }
          cleanup();
        };
      }

      const curLabelColor = (inst?.props?.labelColor || '#ffffff').toLowerCase();
      if (labelPalette) {
        labelPalette.querySelectorAll('.label-color-btn').forEach(btn => {
          const isSelected = btn.dataset.color.toLowerCase() === curLabelColor;
          btn.classList.toggle('active', isSelected);
          btn.onclick = (e) => {
            e.stopPropagation();
            if (inst) this.canvas?.setComponentLabelColor(inst.id, btn.dataset.color);
            cleanup();
          };
        });
      }

      if (labelColorPicker) {
        labelColorPicker.value = inst?.props?.labelColor || '#ffffff';
        labelColorPicker.oninput = (e) => {
          if (inst) this.canvas?.setComponentLabelColor(inst.id, e.target.value);
        };
        labelColorPicker.onchange = () => cleanup();
      }

      const hasOffset = !!(inst?.props?.labelOffsetX || inst?.props?.labelOffsetY);
      if (resetLabelPosBtn) {
        resetLabelPosBtn.classList.toggle('hidden', !hasOffset);
        resetLabelPosBtn.onclick = () => {
          if (inst) this.canvas?.resetComponentLabelOffset(inst.id);
          cleanup();
        };
      }
    }

    itemDelete?.removeEventListener('click', itemDelete._handler);
    itemDelete._handler = () => { this.canvas?.deleteSelected(); cleanup(); };
    itemDelete?.addEventListener('click', itemDelete._handler, { once: true });

    // Dynamic component-specific context menu items
    const existingCustom = menu.querySelectorAll('.ctx-custom-item');
    existingCustom.forEach(el => el.remove());

    if (inst && inst.type && !isWire) {
      const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst.type];
      if (def && def.contextMenu && def.contextMenu.length > 0) {
        const divider = document.createElement('div');
        divider.className = 'ctx-divider ctx-custom-item';
        divider.style.cssText = 'height:1px;background:rgba(255,255,255,0.15);margin:4px 8px;';
        menu.appendChild(divider);

        def.contextMenu.forEach(item => {
          const btn = document.createElement('button');
          btn.className = 'ctx-item ctx-custom-item';
          btn.setAttribute('role', 'menuitem');
          btn.innerHTML = (item.icon ? '<span style="margin-right:6px;">' + item.icon + '</span>' : '') + item.label;
          btn.onclick = () => {
            if (typeof item.action === 'function') {
              item.action(inst);
            }
            cleanup();
          };
          menu.appendChild(btn);
        });
      }
    }
  }

  _closeContextMenu() {
    const menu = document.getElementById('canvas-context-menu');
    if (menu) { menu.classList.add('hidden'); menu.classList.remove('active'); }
  }

  /* ---------------------- HEADER DROPDOWNS ---------------------- */
  _closeHeaderDropdowns() {
    document.querySelectorAll('.hdr-dropdown.open').forEach(dd => {
      dd.classList.remove('open');
      const t = dd.querySelector('.hdr-dropdown-trigger');
      if (t) t.setAttribute('aria-expanded', 'false');
      const menu = dd.querySelector('.hdr-dropdown-menu');
      if (menu) {
        menu.style.top = '';
        menu.style.left = '';
        menu.style.right = '';
      }
    });
  }

  /* ---------------------- PANEL TOGGLES ---------------------- */
  _togglePanel(panelId, button, collapseTitle, expandTitle) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const hidden = !panel.classList.contains('hidden');
    panel.classList.toggle('hidden', hidden);
    if (button) button.title = hidden ? expandTitle : collapseTitle;

    // Adjacent resizer follows the panel visibility
    const resizerId = panelId === 'panel-editor' ? 'resizer-left'
                    : panelId === 'panel-components' ? 'resizer-right' : null;
    if (resizerId) {
      const resizer = document.getElementById(resizerId);
      if (resizer) resizer.classList.toggle('hidden', hidden);
    }

    // Always-visible toggle in the canvas header (collapse + expand)
    const canvasToggleId = panelId === 'panel-editor' ? 'btn-show-editor'
                         : panelId === 'panel-components' ? 'btn-show-components' : null;
    if (canvasToggleId) {
      const canvasToggle = document.getElementById(canvasToggleId);
      if (canvasToggle) {
        canvasToggle.title = hidden ? expandTitle : collapseTitle;
        const icon = canvasToggle.querySelector('svg');
        if (icon) icon.style.transform = hidden ? 'rotate(180deg)' : '';
      }
    }
  }

  _toggleBottomPanel(button) {
    const bottom = document.getElementById('bottom-panel');
    if (!bottom) return;
    const mainLayout = document.querySelector('.main-layout');
    const collapsed = bottom.classList.toggle('collapsed');
    document.body.classList.toggle('bottom-collapsed', collapsed);
    if (collapsed) {
      // Clear inline sizes so the CSS collapsed rules can take effect
      bottom.style.height = '';
      if (mainLayout) mainLayout.style.bottom = '';
    } else {
      const h = this._bottomHeight || 200;
      bottom.style.height = `${h}px`;
      if (mainLayout) mainLayout.style.bottom = `${h}px`;
    }
    if (button) {
      const icon = document.getElementById('bottom-toggle-icon');
      if (icon) icon.style.transform = collapsed ? 'rotate(180deg)' : 'rotate(0deg)';
      button.title = collapsed ? 'Show Bottom Panel' : 'Hide Bottom Panel';
    }
  }

  _switchBottomTab(button) {
    if (!button) return;
    const target = button.dataset.tab;
    if (!target) return;
    document.querySelectorAll('.btm-tab').forEach(tab => tab.classList.toggle('active', tab === button));
    document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.toggle('active', pane.id === `pane-${target}`));
    this._activeBottomTab = target;
    if (target === 'pins') this._updatePinMonitor(true);
    if (target === 'debugger') this._refreshDebuggerUI();
    if (target === 'registers') { this._buildRegisterViewer(); this._updateRegisters(); }
    if (target === 'memory') { this._buildMemoryViewer(); this._updateMemory(); }
    if (target === 'oscilloscope' && this.osc) {
      this.osc.refreshProbeOptions?.(document.getElementById('osc-ch1'), document.getElementById('osc-ch2'));
    }
    if (target === 'logic-analyzer' && this.la) {
      this.la.refreshProbeOptions?.();
    }
    if (target === 'plc-hmi' && window.PLCHmi) {
      window.PLCHmi.init?.();
      window.PLCHmi.renderLive?.();
      window.PLCHmi.syncFloatButton?.();
    }
  }

  /* ---------------------- DETACHABLE FLOATING INSTRUMENT (Phase 3) ---------------------- */
  popoutInstrument(tabName = null) {
    const popout = document.getElementById('instrument-popout');
    const popoutBody = document.getElementById('popout-body');
    const popoutLabel = document.getElementById('popout-label');
    const popoutIcon = document.getElementById('popout-icon');
    const dockContainer = document.getElementById('btm-panel-body');
    if (!popout || !popoutBody || !dockContainer) return;

    if (this._poppedInstrument) {
      this.dockInstrument();
    }

    let targetTab = tabName;
    if (!targetTab) {
      const activeBtn = document.querySelector('.btm-tab.active');
      targetTab = activeBtn ? activeBtn.dataset.tab : 'serial';
    }

    const pane = document.getElementById(`pane-${targetTab}`);
    if (!pane) return;

    const tabTitles = {
      serial: { label: 'Serial Monitor', icon: '⚡' },
      output: { label: 'Output Log', icon: '📝' },
      oscilloscope: { label: 'Oscilloscope', icon: '📈' },
      'logic-analyzer': { label: 'Logic Analyzer', icon: '📊' },
      plotter: { label: 'Serial Plotter', icon: '📉' },
      pins: { label: 'Pin Monitor', icon: '🔌' },
      registers: { label: 'Registers Viewer', icon: '🔢' },
      memory: { label: 'Memory Dump', icon: '💾' },
      webbrowser: { label: 'Web Browser', icon: '🌐' },
      packets: { label: 'Network & Packets', icon: '📡' },
      debugger: { label: 'Interactive Debugger', icon: '🐞' },
      'plc-hmi': { label: 'PLC Operator HMI', icon: '🏭' },
    };

    const meta = tabTitles[targetTab] || { label: targetTab, icon: '📊' };
    if (popoutLabel) popoutLabel.textContent = meta.label;
    if (popoutIcon) popoutIcon.textContent = meta.icon;

    this._poppedInstrument = {
      tab: targetTab,
      pane,
      dockContainer,
    };

    popoutBody.appendChild(pane);
    pane.classList.add('active');
    popout.classList.remove('hidden');
    if (targetTab === 'plc-hmi') {
      window.PLCHmi?.init?.();
      window.PLCHmi?.renderLive?.();
    }
    window.PLCHmi?.syncFloatButton?.();

    setTimeout(() => {
      if (targetTab === 'oscilloscope') this.osc?._resize?.();
      if (targetTab === 'logic-analyzer') this.la?._resize?.();
      if (targetTab === 'plotter') this.plotter?._resize?.();
    }, 50);
  }

  dockInstrument() {
    if (!this._poppedInstrument) return;
    const { pane, dockContainer, tab } = this._poppedInstrument;
    const popout = document.getElementById('instrument-popout');
    if (pane && dockContainer) {
      dockContainer.appendChild(pane);
    }
    if (popout) popout.classList.add('hidden');
    this._poppedInstrument = null;

    const tabBtn = document.getElementById(`tab-${tab}`);
    if (tabBtn) this._switchBottomTab(tabBtn);
    window.PLCHmi?.syncFloatButton?.();

    setTimeout(() => {
      if (tab === 'oscilloscope') this.osc?._resize?.();
      if (tab === 'logic-analyzer') this.la?._resize?.();
      if (tab === 'plotter') this.plotter?._resize?.();
    }, 50);
  }

  _initInstrumentPopoutDrag() {
    const popout = document.getElementById('instrument-popout');
    const header = document.getElementById('popout-header');
    if (!popout || !header) return;

    let isDragging = false;
    let startX = 0, startY = 0;
    let initialLeft = 0, initialTop = 0;

    header.addEventListener('pointerdown', (e) => {
      if (e.target && typeof e.target.closest === 'function' && e.target.closest('button')) return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = popout.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;
      try { header.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });

    header.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const newLeft = Math.max(0, Math.min(window.innerWidth - 100, initialLeft + dx));
      const newTop = Math.max(0, Math.min(window.innerHeight - 60, initialTop + dy));
      popout.style.left = `${newLeft}px`;
      popout.style.top = `${newTop}px`;
      popout.style.right = 'auto';
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      try { header.releasePointerCapture(e.pointerId); } catch (_) {}
    };

    header.addEventListener('pointerup', endDrag);
    header.addEventListener('pointercancel', endDrag);
  }

  _isTabActive(name) {
    if (this._activeBottomTab === name) return true;
    const pane = document.getElementById('pane-' + name);
    return pane && pane.classList.contains('active');
  }

  /* ---------------------- VIEW FOCUS MODES ---------------------- */
  _setView(view) {
    // Exit fullscreen modes if active
    document.body.classList.remove('canvas-fullscreen', 'editor-fullscreen');
    const canvasFsBtn = document.getElementById('btn-canvas-fullscreen');
    if (canvasFsBtn) {
      canvasFsBtn.title = 'Fullscreen Canvas (Esc to exit)';
      canvasFsBtn.classList.remove('active');
    }
    const editorFsBtn = document.getElementById('btn-editor-fullscreen');
    if (editorFsBtn) {
      editorFsBtn.title = 'Fullscreen Editor (Esc to exit)';
      editorFsBtn.classList.remove('active');
    }

    if (this._activeView === view) {
      // Clicking the active view restores the default layout
      this._activeView = null;
      this._mobileDefaultCircuitFocus = false;
      document.body.classList.remove('view-code', 'view-circuit', 'view-serial');
      this._restoreResizedLayout();
    } else {
      this._activeView = view;
      this._mobileDefaultCircuitFocus = false;
      document.body.classList.remove('view-code', 'view-circuit', 'view-serial');
      document.body.classList.add(`view-${view}`);
      // Clear inline sizes so the view-specific CSS rules take over
      const bottom = document.getElementById('bottom-panel');
      const mainLayout = document.querySelector('.main-layout');
      const editorPanel = document.getElementById('panel-editor');
      const compPanel = document.getElementById('panel-components');
      if (bottom) bottom.style.height = '';
      if (mainLayout) mainLayout.style.bottom = '';
      if (editorPanel) { editorPanel.style.width = ''; editorPanel.style.flex = ''; }
      if (compPanel)   { compPanel.style.width = ''; compPanel.style.flex = ''; }
      if (view === 'serial') {
        const tab = document.getElementById('tab-serial');
        if (tab) this._switchBottomTab(tab);
      }
    }
    this._updateViewButtons();
    setTimeout(() => {
      if (this.canvas?._resize) this.canvas._resize();
      if (this.canvas?.render) this.canvas.render();
      if (window.EditorManager?.editor?.layout) window.EditorManager.editor.layout();
    }, 50);
  }

  _restoreResizedLayout() {
    const bottom = document.getElementById('bottom-panel');
    const mainLayout = document.querySelector('.main-layout');
    const editorPanel = document.getElementById('panel-editor');
    const compPanel = document.getElementById('panel-components');
    if (!bottom || document.body.classList.contains('bottom-collapsed')) return;
    if (editorPanel && this._panelWidths && this._panelWidths.editor) {
      editorPanel.style.width = `${this._panelWidths.editor}px`;
      editorPanel.style.flex = '0 0 auto';
    }
    if (compPanel && this._panelWidths && this._panelWidths.components) {
      compPanel.style.width = `${this._panelWidths.components}px`;
      compPanel.style.flex = '0 0 auto';
    }
    const h = this._bottomHeight || 200;
    bottom.style.height = `${h}px`;
    if (mainLayout) mainLayout.style.bottom = `${h}px`;
    setTimeout(() => {
      if (this.canvas?._resize) this.canvas._resize();
      if (this.canvas?.render) this.canvas.render();
      if (window.EditorManager?.editor?.layout) window.EditorManager.editor.layout();
    }, 50);
  }

  _updateViewButtons() {
    ['code', 'circuit', 'serial'].forEach(v => {
      const btn = document.getElementById(`btn-view-${v}`);
      if (btn) btn.classList.toggle('active', this._activeView === v);
    });
    const isCanvasFs = document.body.classList.contains('canvas-fullscreen');
    const isEditorFs = document.body.classList.contains('editor-fullscreen');
    const canvasFsBtn = document.getElementById('btn-view-fullscreen-canvas');
    if (canvasFsBtn) canvasFsBtn.classList.toggle('active', isCanvasFs);
    const editorFsBtn = document.getElementById('btn-view-fullscreen-editor');
    if (editorFsBtn) editorFsBtn.classList.toggle('active', isEditorFs);
    document.querySelectorAll('.mobile-more-btn[data-more-action]').forEach(btn => {
      const act = btn.dataset.moreAction;
      const isActive =
        (act === 'view-circuit' && this._activeView === 'circuit') ||
        (act === 'view-code' && this._activeView === 'code') ||
        (act === 'view-serial' && this._activeView === 'serial') ||
        (act === 'layout-default' && !this._activeView && !isCanvasFs && !isEditorFs) ||
        (act === 'fullscreen-canvas' && isCanvasFs) ||
        (act === 'fullscreen-editor' && isEditorFs);
      btn.classList.toggle('active', isActive);
    });
  }

  /* ---------------------- LAYOUT PRESETS ---------------------- */
  applyLayoutPreset(preset) {
    document.body.classList.remove('view-code', 'view-circuit', 'view-serial');
    document.body.classList.remove('layout-default', 'layout-code-focus', 'layout-circuit-focus', 'layout-debug-bench');
    document.body.classList.remove('canvas-fullscreen', 'editor-fullscreen');

    this._activeView = null;
    this._mobileDefaultCircuitFocus = false;
    this._activeLayoutPreset = preset;

    const editorPanel = document.getElementById('panel-editor');
    const compPanel   = document.getElementById('panel-components');
    const bottomPanel = document.getElementById('bottom-panel');
    const mainLayout  = document.querySelector('.main-layout');
    const resizerLeft = document.getElementById('resizer-left');
    const resizerRight = document.getElementById('resizer-right');

    if (editorPanel) {
      editorPanel.style.width = '';
      editorPanel.style.flex = '';
      editorPanel.classList.remove('collapsed');
    }
    if (compPanel) {
      compPanel.style.width = '';
      compPanel.style.flex = '';
      compPanel.classList.remove('collapsed');
    }
    if (bottomPanel) {
      bottomPanel.style.height = '';
      bottomPanel.classList.remove('collapsed');
    }
    if (mainLayout) {
      mainLayout.style.bottom = '';
    }
    if (resizerLeft) resizerLeft.classList.remove('hidden');
    if (resizerRight) resizerRight.classList.remove('hidden');
    document.body.classList.remove('bottom-collapsed');

    switch (preset) {
      case 'code':
      case 'code-focus':
        document.body.classList.add('layout-code-focus');
        if (compPanel) compPanel.classList.add('collapsed');
        if (resizerRight) resizerRight.classList.add('hidden');
        if (bottomPanel) bottomPanel.classList.add('collapsed');
        document.body.classList.add('bottom-collapsed');
        break;

      case 'circuit':
      case 'circuit-focus':
        document.body.classList.add('layout-circuit-focus');
        if (editorPanel) editorPanel.classList.add('collapsed');
        if (resizerLeft) resizerLeft.classList.add('hidden');
        if (bottomPanel) bottomPanel.classList.add('collapsed');
        document.body.classList.add('bottom-collapsed');
        break;

      case 'debug':
      case 'debug-bench':
        document.body.classList.add('layout-debug-bench');
        if (compPanel) compPanel.classList.add('collapsed');
        if (resizerRight) resizerRight.classList.add('hidden');
        if (bottomPanel) {
          bottomPanel.classList.remove('collapsed');
          const h = Math.round(window.innerHeight * 0.42);
          bottomPanel.style.height = `${h}px`;
          if (mainLayout) mainLayout.style.bottom = `${h}px`;
        }
        break;

      case 'default':
      default:
        document.body.classList.add('layout-default');
        this._restoreResizedLayout();
        break;
    }

    this._updateLayoutPresetUI(preset);
    this._updateViewButtons();

    setTimeout(() => {
      window.EditorManager?.editor?.layout?.();
      this.board2Editor?.layout?.();
      this.canvas?.resize?.();
    }, 40);
  }

  _updateLayoutPresetUI(activePreset) {
    const map = {
      'default': 'btn-layout-default',
      'code': 'btn-layout-code',
      'circuit': 'btn-layout-circuit',
      'debug': 'btn-layout-debug'
    };
    Object.entries(map).forEach(([key, btnId]) => {
      const btn = document.getElementById(btnId);
      if (btn) btn.classList.toggle('active', key === activePreset);
    });
  }

  _toggleCanvasFullscreen() {
    const isFullscreen = document.body.classList.toggle('canvas-fullscreen');
    const btn = document.getElementById('btn-canvas-fullscreen');
    if (btn) {
      btn.title = isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Canvas (Esc to exit)';
      btn.classList.toggle('active', isFullscreen);
    }
    const mainLayout = document.querySelector('.main-layout');
    if (isFullscreen) {
      document.body.classList.remove('editor-fullscreen');
      const edBtn = document.getElementById('btn-editor-fullscreen');
      if (edBtn) {
        edBtn.title = 'Fullscreen Editor (Esc to exit)';
        edBtn.classList.remove('active');
      }
      if (this._activeView) {
        document.body.classList.remove('view-code', 'view-circuit', 'view-serial');
        this._activeView = null;
      }
      if (mainLayout) mainLayout.style.bottom = '';
    } else {
      this._restoreResizedLayout();
    }
    this._updateViewButtons();
    setTimeout(() => {
      if (this.canvas?._resize) this.canvas._resize();
      if (this.canvas?.render) this.canvas.render();
      if (window.EditorManager?.editor?.layout) window.EditorManager.editor.layout();
    }, 50);
  }

  _toggleEditorFullscreen() {
    const isFullscreen = document.body.classList.toggle('editor-fullscreen');
    const btn = document.getElementById('btn-editor-fullscreen');
    if (btn) {
      btn.title = isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Editor (Esc to exit)';
      btn.classList.toggle('active', isFullscreen);
    }
    const mainLayout = document.querySelector('.main-layout');
    if (isFullscreen) {
      document.body.classList.remove('canvas-fullscreen');
      const cvBtn = document.getElementById('btn-canvas-fullscreen');
      if (cvBtn) {
        cvBtn.title = 'Fullscreen Canvas (Esc to exit)';
        cvBtn.classList.remove('active');
      }
      if (this._activeView) {
        document.body.classList.remove('view-code', 'view-circuit', 'view-serial');
        this._activeView = null;
      }
      if (mainLayout) mainLayout.style.bottom = '';
    } else {
      this._restoreResizedLayout();
    }
    this._updateViewButtons();
    setTimeout(() => {
      if (window.EditorManager?.editor?.layout) window.EditorManager.editor.layout();
      if (this.canvas?._resize) this.canvas._resize();
      if (this.canvas?.render) this.canvas.render();
    }, 50);
  }

  _updateAudioUI(muted, volume) {
    const btn = document.getElementById('btn-toggle-audio');
    const icon = document.getElementById('icon-audio-state');
    const slider = document.getElementById('sim-audio-volume');
    const volText = document.getElementById('sim-audio-vol-text');
    const vol = typeof volume === 'number' ? volume : 0.3;

    if (btn) {
      btn.setAttribute('aria-pressed', String(!muted));
      btn.classList.toggle('muted', Boolean(muted));
      btn.title = muted ? 'Unmute Audio Sound (Alt+A)' : `Mute Audio Sound (Alt+A) [${Math.round(vol * 100)}%]`;
    }

    if (slider) {
      slider.value = Math.round(vol * 100);
    }
    if (volText) {
      volText.textContent = muted ? 'Muted' : `${Math.round(vol * 100)}%`;
    }

    if (icon) {
      if (muted) {
        icon.innerHTML = '<path d="M6.717 3.55A.5.5 0 0 1 7 4v8a.5.5 0 0 1-.812.39L3.825 10.5H1.5A.5.5 0 0 1 1 10V6a.5.5 0 0 1 .5-.5h2.325l2.363-1.89a.5.5 0 0 1 .529-.06m7.137 2.096a.5.5 0 0 1 0 .708L12.207 8l1.647 1.646a.5.5 0 0 1-.708.708L11.5 8.707l-1.646 1.647a.5.5 0 0 1-.708-.708L10.793 8 9.146 6.354a.5.5 0 1 1 .708-.708L11.5 7.293l1.646-1.647a.5.5 0 0 1 .708 0"/>';
      } else if (vol < 0.4) {
        icon.innerHTML = '<path d="M8.707 11.182A4.486 4.486 0 0 0 10.025 8a4.486 4.486 0 0 0-1.318-3.182L8 5.525A3.489 3.489 0 0 1 9.025 8 3.49 3.49 0 0 1 8 10.475zM6.717 3.55A.5.5 0 0 1 7 4v8a.5.5 0 0 1-.812.39L3.825 10.5H1.5A.5.5 0 0 1 1 10V6a.5.5 0 0 1 .5-.5h2.325l2.363-1.89a.5.5 0 0 1 .529-.06"/>';
      } else {
        icon.innerHTML = '<path d="M11.536 14.01A8.473 8.473 0 0 0 14.026 8a8.47 8.47 0 0 0-2.49-6.01l-.708.707A7.476 7.476 0 0 1 13.025 8c0 2.071-.84 3.946-2.197 5.303z"/><path d="M10.121 12.596A6.48 6.48 0 0 0 12.025 8a6.48 6.48 0 0 0-1.904-4.596l-.707.707A5.482 5.482 0 0 1 11.025 8a5.482 5.482 0 0 1-1.61 3.89z"/><path d="M8.707 11.182A4.486 4.486 0 0 0 10.025 8a4.486 4.486 0 0 0-1.318-3.182L8 5.525A3.489 3.489 0 0 1 9.025 8 3.49 3.49 0 0 1 8 10.475zM6.717 3.55A.5.5 0 0 1 7 4v8a.5.5 0 0 1-.812.39L3.825 10.5H1.5A.5.5 0 0 1 1 10V6a.5.5 0 0 1 .5-.5h2.325l2.363-1.89a.5.5 0 0 1 .529-.06"/>';
      }
    }
  }

  /* ---------------------- DEFAULT LAYOUT ---------------------- */
  _initDefaultLayout() {
    const LS_KEY = 'ardusim-layout';
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (e) { /* noop */ }
    // If user has never resized anything, start with panels collapsed for maximum canvas space
    if (!saved.editorW && !saved.compW && !saved.bottomH) {
      const toggleEditor = document.getElementById('btn-toggle-editor');
      const toggleComponents = document.getElementById('btn-toggle-components');
      const toggleBottom = document.getElementById('btn-toggle-bottom');
      this._togglePanel('panel-editor', toggleEditor, 'Collapse Editor', 'Expand Editor');
      this._togglePanel('panel-components', toggleComponents, 'Collapse Panel', 'Expand Panel');
      this._toggleBottomPanel(toggleBottom);
    }
  }

  /* ---------------------- PANEL RESIZERS ---------------------- */
  _initResizers() {
    const LS_KEY = 'ardusim-layout';
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (e) { saved = {}; }
    const save = () => {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify({
          editorW: this._panelWidths ? this._panelWidths.editor : undefined,
          compW: this._panelWidths ? this._panelWidths.components : undefined,
          bottomH: this._bottomHeight,
        }));
      } catch (e) { /* noop */ }
    };
    this._panelWidths = { editor: saved.editorW || 320, components: saved.compW || 260 };
    if (saved.bottomH) this._bottomHeight = saved.bottomH;

    // Restore saved sizes
    const editorPanel = document.getElementById('panel-editor');
    const compPanel = document.getElementById('panel-components');
    if (editorPanel) { editorPanel.style.width = `${this._panelWidths.editor}px`; editorPanel.style.flex = '0 0 auto'; }
    if (compPanel)   { compPanel.style.width = `${this._panelWidths.components}px`; compPanel.style.flex = '0 0 auto'; }

    const bindResizer = (resizerId, panelId, dir) => {
      const resizer = document.getElementById(resizerId);
      const panel = document.getElementById(panelId);
      if (!resizer || !panel) return;
      resizer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (document.body.classList.contains('view-code') ||
            document.body.classList.contains('view-circuit') ||
            document.body.classList.contains('view-serial') ||
            document.body.classList.contains('canvas-fullscreen') ||
            document.body.classList.contains('editor-fullscreen')) return;
        const startX = e.clientX;
        const startW = panel.getBoundingClientRect().width;
        const minW = 120;
        const maxW = Math.max(minW + 100, window.innerWidth - 360);
        const onMove = (ev) => {
          let w = dir === 'left' ? startW + (ev.clientX - startX) : startW - (ev.clientX - startX);
          w = Math.max(minW, Math.min(maxW, w));
          panel.style.width = `${w}px`;
          panel.style.flex = '0 0 auto';
          if (dir === 'left') this._panelWidths.editor = w;
          else this._panelWidths.components = w;
        };
        const onUp = () => {
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          resizer.classList.remove('dragging');
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          save();
        };
        resizer.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    };
    bindResizer('resizer-left', 'panel-editor', 'left');
    bindResizer('resizer-right', 'panel-components', 'right');

    // Bottom panel resizer (drag up/down to change height)
    const bottomResizer = document.getElementById('resizer-bottom');
    const bottomPanel = document.getElementById('bottom-panel');
    if (bottomResizer && bottomPanel) {
      const mainLayout = document.querySelector('.main-layout');
      bottomResizer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (document.body.classList.contains('view-code') ||
            document.body.classList.contains('view-circuit') ||
            document.body.classList.contains('view-serial') ||
            document.body.classList.contains('canvas-fullscreen') ||
            document.body.classList.contains('editor-fullscreen')) return;
        if (bottomPanel.classList.contains('collapsed')) {
          bottomPanel.classList.remove('collapsed');
          document.body.classList.remove('bottom-collapsed');
        }
        const startY = e.clientY;
        const startH = bottomPanel.getBoundingClientRect().height;
        const minH = 80;
        const maxH = Math.max(minH + 50, window.innerHeight - 240);
        bottomPanel.style.transition = 'none';
        const onMove = (ev) => {
          let h = startH + (startY - ev.clientY);
          h = Math.max(minH, Math.min(maxH, h));
          this._bottomHeight = h;
          bottomPanel.style.height = `${h}px`;
          if (mainLayout) mainLayout.style.bottom = `${h}px`;
        };
        const onUp = () => {
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          bottomResizer.classList.remove('dragging');
          bottomPanel.style.transition = '';
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          save();
        };
        bottomResizer.classList.add('dragging');
        document.body.style.cursor = 'row-resize';
        document.body.style.userSelect = 'none';
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    }

    // Apply restored bottom height (unless collapsed)
    const restoredBottom = document.getElementById('bottom-panel');
    if (restoredBottom && !document.body.classList.contains('bottom-collapsed')) {
      restoredBottom.style.height = `${this._bottomHeight}px`;
      const mainLayout = document.querySelector('.main-layout');
      if (mainLayout) mainLayout.style.bottom = `${this._bottomHeight}px`;
    }
  }

  _toggleOscPause(button) {
    if (!this.osc) return;
    const paused = this.osc.togglePause();
    if (button) button.textContent = paused ? 'Resume' : 'Pause';
  }

  /* ---------------------- VERIFY ---------------------- */
  async verify() {
    if (!this.editor) return;
    let code;
    try {
      code = this._getExecutionCode();
    } catch (err) {
      this._updateCompileStatus('Ladder generation failed');
      this._updateStatus('PLC program is invalid');
      this.output?.log(`PLC program generation failed: ${err.message}`, 'error');
      this.showToast(`PLC program generation failed: ${err.message}`, 'error');
      return false;
    }
    this._syncBoardFromCanvas();
    this._startCompileTimer('Verifying…');
    this._updateStatus('Verifying sketch');
    this.serial?.log('Verifying sketch…', 'system');
    this.output?.log('Verifying sketch…', 'system');
    if (this.editor) this.editor.clearErrors();

    let result;
    try {
      const files = this.editor?.getAllFiles?.();
      result = await this.sim.compile(code, { files });
    } catch (err) {
      const elapsed = this._stopCompileTimer();
      console.error('[ArduSim] Verify error:', err);
      this._updateCompileStatus(`Verification failed (${elapsed})`);
      this._updateStatus('Verification failed');
      this.output?.log(`Verification failed unexpectedly (${elapsed}): ${err && err.message ? err.message : err}`, 'error');
      this.showToast('Verification failed unexpectedly', 'error');
      return false;
    }
    if (result.ok) {
      const elapsed = this._stopCompileTimer({ cached: Boolean(result.cached) });
      this._updateCompileStatus(`Verified ✓ (${elapsed})`);
      this._updateStatus('Verification succeeded');
      this.output?.log(`✓ Sketch verified in ${elapsed}${result.cached ? ' (cached)' : ''} — no errors found`, 'success');
      this.showToast(`✓ Sketch verified in ${elapsed} — no errors found!`, 'success');
      return true;
    }

    const elapsed = this._stopCompileTimer();
    this._updateCompileStatus(`Error (${elapsed}): ${result.error}`);
    this._updateStatus('Verification failed');
    this.output?.log(`Error (${elapsed}): ${result.error}`, 'error');
    this.showToast(result.error || 'Verification failed', 'error');
    if (this.editor) {
      if (result.diagnostics?.length && this.editor.showDiagnostics) {
        this.editor.showDiagnostics(result.diagnostics);
      } else {
        this.editor.showError(1, result.error);
      }
    }
    return false;
  }

  /* ---------------------- OSCILLOSCOPE ---------------------- */
  _initOscilloscope() {
    const oscCanvas = document.getElementById('oscilloscope-canvas');
    if (!oscCanvas || !window.OscilloscopeClass) return;
    this.osc = new window.OscilloscopeClass(oscCanvas);
  }

  /* ---------------------- DSO FULLSCREEN ---------------------- */
  openDSOFullscreen(comp) {
    if (!window.DSOFullscreen) return;
    if (!this._dsoFS) {
      this._dsoFS = new window.DSOFullscreen();
    }
    this._dsoFS.open(comp);
  }

  closeDSOFullscreen() {
    if (this._dsoFS) this._dsoFS.close();
  }

  /* ---------------------- BLUETOOTH PHONE CONTROLLER ---------------------- */
  openBluetoothPhoneModal(comp) {
    if (window.BluetoothPhoneModal) {
      window.BluetoothPhoneModal.open(comp);
    }
  }

  closeBluetoothPhoneModal() {
    if (window.BluetoothPhoneModal) {
      if (typeof window.BluetoothPhoneModal.closeAll === 'function') {
        window.BluetoothPhoneModal.closeAll();
      } else {
        window.BluetoothPhoneModal.close();
      }
    }
  }

  /* ---------------------- CELLULAR GSM CONTROLLER ---------------------- */
  openGSMPhoneModal(comp) {
    if (window.GSMPhoneModal) {
      window.GSMPhoneModal.open(comp);
    }
  }

  closeGSMPhoneModal() {
    if (window.GSMPhoneModal) {
      if (typeof window.GSMPhoneModal.closeAll === 'function') {
        window.GSMPhoneModal.closeAll();
      } else {
        window.GSMPhoneModal.close();
      }
    }
  }

  /* ---------------------- LOGIC ANALYZER ---------------------- */
  _initLogicAnalyzer() {
    const laCanvas = document.getElementById('logic-analyzer-canvas');
    if (!laCanvas || !window.LogicAnalyzerClass) return;
    this.la = new window.LogicAnalyzerClass(laCanvas);
    const statusEl = document.getElementById('la-status');
    if (statusEl) statusEl.textContent = 'Ready';
  }

  /* ---------------------- SERIAL PLOTTER ---------------------- */
  _initPlotter() {
    const plotterCanvas = document.getElementById('plotter-canvas');
    if (!plotterCanvas || !window.SerialPlotterClass) return;
    this.plotter = new window.SerialPlotterClass(plotterCanvas);

    const clearBtn = document.getElementById('btn-plotter-clear');
    const pauseBtn = document.getElementById('btn-plotter-pause');
    clearBtn?.addEventListener('click', () => this.plotter?.clear());
    pauseBtn?.addEventListener('click', () => {
      const paused = this.plotter?.togglePause();
      if (pauseBtn) pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    });
  }

  /* ---------------------- WEB BROWSER ---------------------- */
  _initWebBrowser() {
    if (!window.WebBrowserClass) return;
    this.webBrowser = new window.WebBrowserClass();
  }

  /* ---------------------- PACKET MONITOR ---------------------- */
  _initPacketMonitor() {
    if (window.NetworkPacketBus && typeof window.NetworkPacketBus.initUI === 'function') {
      window.NetworkPacketBus.initUI();
    }
  }

  /* ---------------------- EXAMPLES ---------------------- */
  _isExampleHydrated(ex) {
    return Boolean(ex && (ex.circuit !== undefined || ex.code !== undefined || ex.files !== undefined));
  }

  async _loadExamplesIndex() {
    if (Array.isArray(window.EXAMPLE_SKETCHES) && window.EXAMPLE_SKETCHES.length > 0) {
      return;
    }
    if (this._examplesIndexLoadPromise) return this._examplesIndexLoadPromise;

    this._examplesIndexLoadPromise = (async () => {
      try {
        const res = await fetch(new URL('js/examples-index.json?v=20261225-1', document.baseURI).href);
        if (res.ok) {
          const list = await res.json();
          if (Array.isArray(list) && list.length > 0) {
            window.EXAMPLE_SKETCHES = list;
            return;
          }
        }
      } catch (_) {
        // Fallback to full bundle below (e.g. file:// protocol or missing index)
      }
      await this._loadExamplesDataBundle();
    })().catch((err) => {
      this._examplesIndexLoadPromise = null;
      throw err;
    });

    return this._examplesIndexLoadPromise;
  }

  async _hydrateExample(ex) {
    if (!ex || this._isExampleHydrated(ex)) return ex;
    if (!this._exampleDetailPromises) this._exampleDetailPromises = new Map();
    const key = ex._file || ex.id;
    if (this._exampleDetailPromises.has(key)) {
      return this._exampleDetailPromises.get(key);
    }

    const promise = (async () => {
      if (ex._file) {
        try {
          const url = new URL('Examples/' + encodeURIComponent(ex._file), document.baseURI).href;
          const res = await fetch(url);
          if (res.ok) {
            const full = await res.json();
            Object.assign(ex, full);
            return ex;
          }
        } catch (_) {
          // Fall through to full bundle fallback
        }
      }
      await this._loadExamplesDataBundle();
      const fromBundle = (window.EXAMPLE_SKETCHES || []).find(item => item.id === ex.id && this._isExampleHydrated(item));
      if (fromBundle) Object.assign(ex, fromBundle);
      return ex;
    })();

    this._exampleDetailPromises.set(key, promise);
    try {
      return await promise;
    } finally {
      this._exampleDetailPromises.delete(key);
    }
  }

  _loadExamplesDataBundle() {
    const existing = window.EXAMPLE_SKETCHES;
    if (Array.isArray(existing) && existing.length > 0 && existing.some(ex => this._isExampleHydrated(ex))) {
      return Promise.resolve();
    }
    if (this._examplesDataLoadPromise) return this._examplesDataLoadPromise;

    this._examplesDataLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('js/examples-data.js?v=20261225-1', document.baseURI).href;
      script.onload = () => {
        if (Array.isArray(window.EXAMPLE_SKETCHES) && window.EXAMPLE_SKETCHES.length > 0) {
          resolve();
        } else {
          reject(new Error('Examples bundle loaded without any example data'));
        }
      };
      script.onerror = () => reject(new Error('Failed to load examples bundle'));
      document.head.appendChild(script);
    }).catch((error) => {
      this._examplesDataLoadPromise = null;
      throw error;
    });

    return this._examplesDataLoadPromise;
  }

  async _renderExamples() {
    const container = document.getElementById('examples-grid');
    if (!container) return;

    // Show spinner while loading
    container.innerHTML = '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;grid-column:1/-1;min-height:300px;padding:40px 20px;color:var(--text-muted)"><div class="loading-spinner" style="width:32px;height:32px;border:3px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin 0.8s linear infinite;margin-bottom:12px"></div><span style="font-size:13px">Loading examples...</span></div>';

    try {
      await this._loadExamplesIndex();
    } catch (e) {
      console.error('[ArduSim] Failed to load examples index:', e);
    }

    try {
      if (window.loadExamplesFromFiles && (!window.EXAMPLE_SKETCHES || window.EXAMPLE_SKETCHES.length === 0)) {
        await window.loadExamplesFromFiles();
      }
    } catch (e) {
      console.error('[ArduSim] Failed to load examples:', e);
    }

    if (window.EXAMPLE_SKETCHES.length === 0) {
      container.innerHTML = '<div class="library-empty" style="padding:24px;text-align:center;color:var(--text-muted)">No examples loaded. Check your connection and reload.</div>';
      const empty = document.getElementById('examples-empty');
      if (empty) empty.classList.add('hidden');
      return;
    }

    const q = (this._examplesQuery || '').toLowerCase();
    const filter = this._examplesFilter || 'all';
    this._examplesFiltered = window.EXAMPLE_SKETCHES.filter(ex => {
      if (q && !(`${ex.name} ${ex.desc} ${(ex.tags || []).join(' ')}`).toLowerCase().includes(q)) return false;
      if (filter === 'all') return true;
      if (filter === 'display') return (ex.tags || []).some(t => t.includes('lcd') || t.includes('oled') || t === 'display');
      if (filter === 'sensor') return (ex.tags || []).some(t => ['sensor', 'dht11', 'ultrasonic', 'analog'].includes(t));
      return (ex.tags || []).includes(filter);
    });

    const empty = document.getElementById('examples-empty');
    if (empty) empty.classList.toggle('hidden', this._examplesFiltered.length > 0);

    container.innerHTML = '';
    this._examplesPageIndex = 0;
    this._renderExamplesNextBatch(container);

    if (this._examplesObserver) this._examplesObserver.disconnect();
    const sentinel = container.querySelector('.examples-sentinel');
    if (sentinel && this._examplesFiltered.length > this._examplesPageSize) {
      this._examplesObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this._renderExamplesNextBatch(container);
          }
        }
      }, { root: container.closest('.modal-body') || null, rootMargin: '200px' });
      this._examplesObserver.observe(sentinel);
    }
  }

  _renderExamplesNextBatch(container) {
    if (!container) return;
    const start = this._examplesPageIndex * this._examplesPageSize;
    const end = Math.min(start + this._examplesPageSize, this._examplesFiltered.length);
    if (start >= end) return;

    const sentinel = container.querySelector('.examples-sentinel');

    for (let i = start; i < end; i++) {
      const example = this._examplesFiltered[i];
      const item = document.createElement('button');
      item.className = 'example-item';
      item.type = 'button';
      const thumb = example.circuit ? window.CircuitThumbnail?.render(example.circuit, 260, 150) : null;
      item.innerHTML = `
        <div class="example-thumb">${thumb ? `<img src="${thumb}" alt="" loading="lazy">` : `<span class="example-thumb-icon">${example.icon || '📄'}</span>`}</div>
        <div class="example-info">
          <strong>${this._escHtml(example.name)}</strong>
          <span class="example-desc">${this._escHtml(example.desc)}</span>
          <div class="example-tags">${(example.tags || []).map(t => `<span class="tag">${this._escHtml(t)}</span>`).join('')}</div>
        </div>`;
      if (!example.circuit && !this._isExampleHydrated(example)) {
        this._hydrateExample(example).then((hydrated) => {
          if (!item.isConnected || !hydrated?.circuit) return;
          const lazyThumb = window.CircuitThumbnail?.render(hydrated.circuit, 260, 150);
          const thumbEl = item.querySelector('.example-thumb');
          if (thumbEl && lazyThumb) {
            thumbEl.innerHTML = `<img src="${lazyThumb}" alt="" loading="lazy">`;
          }
        }).catch(() => {});
      }
      item.addEventListener('click', async () => {
        await this._hydrateExample(example);
        this._setProjectName(example.name);
        if (this.editor && example.files) {
          this.editor.loadFiles(example.files);
        } else if (this.editor) {
          this.editor.loadFiles({ [this._getDefaultSketchName()]: example.code || '' });
        }
        this._setBoard2Code(example.board2Code || '');
        this._board1FilesCache = null;
        this._board1ActiveFile = null;
        if (example.circuit && this.canvas) this._loadExampleCircuit(example.circuit);
        this._closeModal();
        this.showToast(`${example.name} loaded`, 'success');
      });
      container.insertBefore(item, sentinel);
    }

    this._examplesPageIndex++;

    if (!sentinel) {
      const s = document.createElement('div');
      s.className = 'examples-sentinel';
      s.style.height = '1px';
      container.appendChild(s);
    }

    const allLoaded = this._examplesPageIndex * this._examplesPageSize >= this._examplesFiltered.length;
    const sentinelEl = container.querySelector('.examples-sentinel');
    if (sentinelEl) sentinelEl.style.display = allLoaded ? 'none' : '';
    if (allLoaded && this._examplesObserver) {
      this._examplesObserver.disconnect();
      this._examplesObserver = null;
    }
  }

  _escHtml(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
  }

  /* Load a built-in example by its id (used by the guide tutorials). */
  async loadExampleById(id) {
    if (!Array.isArray(window.EXAMPLE_SKETCHES) || window.EXAMPLE_SKETCHES.length === 0) {
      try { await this._loadExamplesIndex(); } catch (_) {}
    }
    const ex = (window.EXAMPLE_SKETCHES || []).find(x => x.id === id);
    if (!ex) { this.showToast(`Example "${id}" not found`, 'error'); return; }
    await this._hydrateExample(ex);
    this._setProjectName(ex.name);
    if (this.editor && ex.files) {
      this.editor.loadFiles(ex.files);
    } else if (this.editor) {
      this.editor.loadFiles({ [this._getDefaultSketchName()]: ex.code || '' });
    }
    this._setBoard2Code(ex.board2Code || '');
    this._board1FilesCache = null;
    this._board1ActiveFile = null;
    if (ex.circuit && this.canvas) this._loadExampleCircuit(ex.circuit);
    this._restorePLCProgram(ex.circuit);
    this.showToast(`${ex.name} loaded`, 'success');
  }

  _loadExampleCircuit(key) {
    if (!this.canvas) return;

    // Data-driven circuit (serialized project data) — most examples use this
    if (key && typeof key === 'object' && Array.isArray(key.components)) {
      this.canvas.deserialize(key);
      this._restorePLCProgram(key);
      this._syncBoardFromCanvas();
      this._refreshCanvasSummary();
      return;
    }

    // Legacy named circuits (hardcoded builders)
    const lower = String(key || '').toLowerCase();
    if (lower === 'led_on_13' || lower === 'blink') {
      this.canvas.clearCanvas();
      const boardType = this._selectedBoard === 'industrial_plc' ? 'industrial_plc'
        : this.sim.board === 'esp32_devkit_v1' ? 'esp32_devkit_v1'
        : this.sim.board === 'esp32_s3' ? 'esp32_s3'
        : this.sim.board === 'esp32_c3' ? 'esp32_c3'
        : this.sim.board === 'esp32_cam' ? 'esp32_cam'
        : this.sim.board === 'arduino_nano' ? 'arduino_nano'
        : this.sim.board === 'stm32f746_disco' ? 'stm32f746_disco'
        : this.sim.board === 'pico2w' ? 'pico2w'
        : this.sim.board === 'teensy41' ? 'teensy41'
        : this.sim.board === 'intel_8085' ? 'intel_8085'
        : this.sim.board === 'intel_8051' ? 'intel_8051'
        : this.sim.board === 'lpc2148' ? 'lpc2148' : 'arduino_uno';
      const board = this.canvas.addComponent(boardType, 200, 100);
      if (boardType === 'industrial_plc') {
        this._syncBoardFromCanvas();
        this._refreshCanvasSummary();
        setTimeout(() => this.canvas.fitView(), 80);
        return;
      }
      const led   = this.canvas.addComponent('led', 120, 280);
      const res   = this.canvas.addComponent('resistor', 120, 360);
      if (board && led && res) {
        if (boardType === 'intel_8085') {
          this.canvas.addWire(board.id, 'PB.5', led.id, 'anode');
          this.canvas.addWire(led.id, 'cathode', res.id, 'p1');
          this.canvas.addWire(res.id, 'p2', board.id, 'GND');
        } else if (boardType === 'intel_8051') {
          this.canvas.addWire(board.id, 'VCC', res.id, 'p1');
          this.canvas.addWire(res.id, 'p2', led.id, 'anode');
          this.canvas.addWire(led.id, 'cathode', board.id, 'P1.7');
        } else {
          const pin13 = boardType === 'teensy41' ? '13' : (boardType === 'pico2w' ? 'GP15' : (boardType === 'esp32_s3' ? 'D48' : (boardType === 'esp32_c3' ? 'D8' : (boardType === 'esp32_cam' ? 'D4' : 'D13'))));
          this.canvas.addWire(board.id, pin13, led.id, 'anode');
          this.canvas.addWire(led.id, 'cathode', res.id, 'p1');
          this.canvas.addWire(res.id, 'p2', board.id, 'GND1');
        }
      }
      this._syncBoardFromCanvas();
      this._refreshCanvasSummary();
      // Update editor sketch filename and default code for the new board
      const sketchName = this._getDefaultSketchName();
      this.editor?.renameSketchFile?.(sketchName);
      setTimeout(() => this.canvas.fitView(), 80);
    }
  }

  /* ---------------------- PROPERTIES MODAL ---------------------- */
  openPropsModal(comp) {
    this._propsComp = comp;
    const title   = document.getElementById('modal-props-title');
    const body    = document.getElementById('modal-props-body');
    const modal   = document.getElementById('modal-props');
    const overlay = document.getElementById('modal-overlay');

    if (!comp || !body || !modal || !overlay) return;

    const def = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS[comp.type]);
    const g = (window.GuideManagerData && window.GuideManagerData.GUIDE_COMPONENTS[comp.type]) || {};
    if (title) title.textContent = `${def ? def.name : comp.type} Properties`;

    const esc = this._escHtml;
    const pinDescs = g.pins || {};

    // Description header block
    const infoBlock = document.createElement('div');
    infoBlock.className = 'props-info';
    const pinsPreview = (def && def.pins && def.pins.length)
      ? def.pins.map(p => {
          const pinInfo = pinDescs[p.id] || {};
          const label = pinInfo.label || p.label || p.id;
          const tip = pinInfo.desc || '';
          const typeMap = { digital: 'Digital', analog: 'Analog', power: 'Power', gnd: 'GND', pwm: 'PWM', signal: 'Signal' };
          return `<span class="props-pin" title="${esc(tip)}"><code>${esc(label)}</code><i>${esc(typeMap[p.type] || p.type)}</i></span>`;
        }).join('')
      : '';
    infoBlock.innerHTML = `
      <div class="props-desc">
        <span class="props-comp-icon">${this._escHtml(def ? def.icon : '🔧')}</span>
        <div>
          <p class="props-desc-text">${esc(g.longDesc || def?.desc || '')}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px;">
            <button type="button" class="gh-btn gh-btn-ghost gh-btn-sm props-ref-btn">Open full reference ←</button>
            ${(comp.type === 'npn_transistor' || comp.type === 'pnp_transistor' || comp.type === 'n_mosfet' || comp.type === 'p_mosfet' || comp.type === 'n_channel_mosfet' || comp.type === 'p_channel_mosfet' || comp.type === 'n_jfet' || comp.type === 'p_jfet' || comp.type === 'n_channel_jfet' || comp.type === 'p_channel_jfet') ? `<button type="button" class="gh-btn gh-btn-sm props-curves-btn" style="background:rgba(56,189,248,0.15);color:#38bdf8;border:1px solid rgba(56,189,248,0.3);font-weight:600;">📈 View Characteristics (IV Curves)</button>` : ''}
          </div>
        </div>
      </div>
      ${pinsPreview ? `<div class="props-pins"><span class="props-pins-label">Pins</span><div class="props-pins-list">${pinsPreview}</div></div>` : ''}
      <div class="props-hr"></div>
      <p class="props-editable-label">Editable properties</p>`;
    body.innerHTML = '';
    body.appendChild(infoBlock);

    const rows = [];
    const isLED = comp.type && comp.type.startsWith('led');
    const LED_COLORS = [
      { name: 'Red',    hex: '#ff3333' },
      { name: 'Green',  hex: '#33ff66' },
      { name: 'Blue',   hex: '#3399ff' },
      { name: 'Yellow', hex: '#ffee33' },
      { name: 'Orange', hex: '#ff8833' },
      { name: 'White',  hex: '#ffffff' },
    ];
    // Build lookup of interactive control definitions for select rendering
    const interactiveDefs = {};
    if (def && def.interactive) {
      for (const ctrl of def.interactive) {
        if (ctrl.field) interactiveDefs[ctrl.field] = ctrl;
      }
    }

    const labelRow = document.createElement('div');
    labelRow.className = 'prop-row';
    const labelLabel = document.createElement('label');
    labelLabel.textContent = 'Component label';
    labelLabel.className = 'prop-label';
    labelLabel.htmlFor = 'prop-label';
    const labelInput = document.createElement('input');
    labelInput.className = 'prop-input';
    labelInput.name = 'label';
    labelInput.id = 'prop-label';
    labelInput.type = 'text';
    labelInput.value = comp.props?.label || (def?.hideLabel ? '' : ((def && def.name) || comp.type));
    labelRow.appendChild(labelLabel);
    labelRow.appendChild(labelInput);
    rows.push(labelRow);

    const labelColorRow = document.createElement('div');
    labelColorRow.className = 'prop-row';
    const labelColorLabel = document.createElement('label');
    labelColorLabel.textContent = 'Label Color';
    labelColorLabel.className = 'prop-label';
    labelColorLabel.htmlFor = 'prop-label-color';
    const labelColorWrapper = document.createElement('div');
    labelColorWrapper.style.cssText = 'display:flex;align-items:center;gap:8px;';
    const labelColorInput = document.createElement('input');
    labelColorInput.className = 'prop-input';
    labelColorInput.name = 'labelColor';
    labelColorInput.id = 'prop-label-color';
    labelColorInput.type = 'color';
    labelColorInput.value = comp.props?.labelColor || '#ffffff';
    labelColorInput.style.cssText = 'width:42px;height:28px;padding:1px;border-radius:4px;border:1px solid var(--border);cursor:pointer;background:transparent;';

    const presetLabelColors = ['#ffffff', '#4caf50', '#2196f3', '#f44336', '#ffc107', '#ff9800', '#00bcd4'];
    const swatchGroup = document.createElement('div');
    swatchGroup.style.cssText = 'display:flex;gap:4px;align-items:center;';
    presetLabelColors.forEach(c => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.style.cssText = `width:18px;height:18px;border-radius:50%;background:${c};border:1px solid rgba(255,255,255,0.3);cursor:pointer;padding:0;`;
      sw.title = c;
      sw.onclick = () => { labelColorInput.value = c; };
      swatchGroup.appendChild(sw);
    });
    labelColorWrapper.appendChild(labelColorInput);
    labelColorWrapper.appendChild(swatchGroup);
    labelColorRow.appendChild(labelColorLabel);
    labelColorRow.appendChild(labelColorWrapper);
    rows.push(labelColorRow);

    if (comp.props?.labelOffsetX || comp.props?.labelOffsetY) {
      const resetPosRow = document.createElement('div');
      resetPosRow.className = 'prop-row';
      const resetPosLabel = document.createElement('label');
      resetPosLabel.textContent = 'Label Position';
      resetPosLabel.className = 'prop-label';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'gh-btn gh-btn-sm';
      resetBtn.textContent = 'Reset to Default';
      resetBtn.onclick = () => {
        this.canvas?.resetComponentLabelOffset(comp.id);
        resetPosRow.remove();
        if (this.showToast) this.showToast('Label position reset', 'info');
      };
      resetPosRow.appendChild(resetPosLabel);
      resetPosRow.appendChild(resetBtn);
      rows.push(resetPosRow);
    }

    Object.entries(comp.props || {}).forEach(([key, value]) => {
      if (key === 'label') return;
      if (key === 'labelColor') return;
      if (key === 'labelOffsetX') return;
      if (key === 'labelOffsetY') return;
      if (key === 'colorName') return; // derived from the colour select — never editable
      if (key === 'forcedInputs') return; // canvas input-tag force state, not an editable field
      if (key === 'attach') return; // canvas tag anchor { instId, pinId }, not an editable field

      // Handle interactive select controls
      const iDef = interactiveDefs[key];
      if (iDef && iDef.type === 'select' && Array.isArray(iDef.options)) {
        const row   = document.createElement('div');
        row.className = 'prop-row';
        const label = document.createElement('label');
        label.textContent = iDef.label || key.replace(/_/g, ' ');
        label.className = 'prop-label';
        const propDoc = (g.props && g.props[key]) || '';
        if (propDoc) label.title = propDoc;
        const select = document.createElement('select');
        select.className = 'prop-input';
        select.name = key;
        iDef.options.forEach(opt => {
          const o = document.createElement('option');
          const val = typeof opt === 'object' && opt !== null ? opt.value : opt;
          const lbl = typeof opt === 'object' && opt !== null ? (opt.label ?? opt.value) : opt;
          o.value = val;
          o.textContent = lbl;
          if (String(val) === String(value)) o.selected = true;
          select.appendChild(o);
        });
        if (key === 'model') {
          select.addEventListener('change', (e) => {
            const m = e.target.value;
            const models = window.BJT_MODELS || {};
            const p = models[m];
            if (p) {
              const betaIn = body.querySelector('input[name="beta"]');
              const vbeIn = body.querySelector('input[name="vbe_on"]');
              const vceIn = body.querySelector('input[name="vce_sat"]');
              const vaIn = body.querySelector('input[name="early_voltage"]');
              if (betaIn) betaIn.value = p.beta;
              if (vbeIn) vbeIn.value = p.vbe_on;
              if (vceIn) vceIn.value = p.vce_sat;
              if (vaIn) vaIn.value = p.early_voltage;
            }
          });
        }
        row.appendChild(label);
        row.appendChild(select);
        rows.push(row);
        return;
      }

      if (isLED && key === 'color') {
        const row = document.createElement('div');
        row.className = 'prop-row';
        const label = document.createElement('label');
        label.textContent = 'LED Color';
        label.className = 'prop-label';
        const select = document.createElement('select');
        select.className = 'prop-input';
        select.name = 'color';
        const currentColor = value;
        LED_COLORS.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.hex;
          opt.textContent = c.name;
          if (c.hex === currentColor) opt.selected = true;
          opt.style.background = c.hex;
          opt.style.color = (c.hex === '#ffffff') ? '#000' : '#fff';
          select.appendChild(opt);
        });
        if (key === 'model') {
          select.addEventListener('change', (e) => {
            const m = e.target.value;
            const models = window.BJT_MODELS || {};
            const p = models[m];
            if (p) {
              const betaIn = body.querySelector('input[name="beta"]');
              const vbeIn = body.querySelector('input[name="vbe_on"]');
              const vceIn = body.querySelector('input[name="vce_sat"]');
              const vaIn = body.querySelector('input[name="early_voltage"]');
              if (betaIn) betaIn.value = p.beta;
              if (vbeIn) vbeIn.value = p.vbe_on;
              if (vceIn) vceIn.value = p.vce_sat;
              if (vaIn) vaIn.value = p.early_voltage;
            }
          });
        }
        row.appendChild(label);
        row.appendChild(select);
        rows.push(row);
        return;
      }
      const row   = document.createElement('div');
      row.className = 'prop-row';
      const label = document.createElement('label');
      const propDoc = (g.props && g.props[key]) || '';
      label.textContent = (iDef && iDef.label) || key.replace(/_/g, ' ');
      label.className = 'prop-label';
      label.htmlFor = `prop-${key}`;
      if (propDoc) label.title = propDoc;
      const input = document.createElement('input');
      input.className = 'prop-input';
      input.name = key;
      input.id   = `prop-${key}`;
      input.value = value;
      if (typeof value === 'number') {
        input.type = 'number';
        // Mirror the control's declared limits onto the field so the browser
        // can hint (and _applyPropsModal can clamp) typed values. Without this
        // a hand-typed Time/Div or V/Div of 0 blanks the oscilloscope display.
        if (iDef && typeof iDef.min === 'number') input.min = iDef.min;
        if (iDef && typeof iDef.max === 'number') input.max = iDef.max;
        if (iDef && typeof iDef.step === 'number') input.step = iDef.step;
        if (iDef && (typeof iDef.min === 'number' || typeof iDef.max === 'number')) {
          const lo = typeof iDef.min === 'number' ? iDef.min : '-∞';
          const hi = typeof iDef.max === 'number' ? iDef.max : '+∞';
          input.title = `Allowed range: ${lo} … ${hi}`;
        }
      } else if (typeof value === 'boolean') { input.type = 'checkbox'; input.checked = value; }
      else { input.type = 'text'; }
      row.appendChild(label);
      row.appendChild(input);
      rows.push(row);
    });

    rows.forEach(row => body.appendChild(row));

    const refBtn = body.querySelector('.props-ref-btn');
    if (refBtn) refBtn.addEventListener('click', () => {
      this._closeModal();
      window.GuideManager._selectedComp = comp.type;
      window.GuideManager?.open('components');
    });

    const curvesBtn = body.querySelector('.props-curves-btn');
    if (curvesBtn) curvesBtn.addEventListener('click', () => {
      this._closeModal();
      if (window.TransistorCurvesModal) {
        window.TransistorCurvesModal.open(comp);
      }
    });

    document.querySelectorAll('.modal').forEach(m => m.classList.remove('active'));
    overlay.classList.remove('hidden');
    modal.classList.add('active');
  }

  _applyPropsModal() {
    if (!this._propsComp) return;
    const body = document.getElementById('modal-props-body');
    if (!body) return;
    const defs = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS) || {};
    const def = defs[this._propsComp.type];
    const labelInput = body.querySelector('.prop-input[name="label"]');
    const labelColorInput = body.querySelector('.prop-input[name="labelColor"]');
    const currentLabel = this._propsComp.props?.label || (def?.hideLabel ? '' : ((def && def.name) || this._propsComp.type));
    const labelChanged = !!labelInput && labelInput.value !== currentLabel;
    const curColor = this._propsComp.props?.labelColor || '#ffffff';
    const colorChanged = !!labelColorInput && labelColorInput.value !== curColor;
    if (labelChanged || colorChanged) this.canvas?._pushHistory?.();
    this._propsComp.props = this._propsComp.props || {};
    const clampPropValue = window.ArduinoComponents && window.ArduinoComponents.clampPropValue;
    const LED_COLORS = [
      { name: 'Red',    hex: '#ff3333' },
      { name: 'Green',  hex: '#33ff66' },
      { name: 'Blue',   hex: '#3399ff' },
      { name: 'Yellow', hex: '#ffee33' },
      { name: 'Orange', hex: '#ff8833' },
      { name: 'White',  hex: '#ffffff' },
    ];
    body.querySelectorAll('.prop-input').forEach(input => {
      const key = input.name;
      let val = input.value;
      if (input.type === 'number') {
        // A blank or half-typed field arrives as '' (the DOM sanitises it out
        // of type=number), and Number('') is 0 — applying that would silently
        // zero whatever the user was in the middle of editing. Leave it alone.
        if (input.value.trim() === '') return;
        val = Number(input.value);
      }
      if (input.type === 'checkbox') val = input.checked;

      if (typeof val === 'number') {
        // Hold typed numbers to the control's declared min/max/step (the same
        // limits the sliders and the fullscreen controls already enforce) and
        // never store a NaN — keep the current value instead.
        const bounded = typeof clampPropValue === 'function' ? clampPropValue(def, key, val) : val;
        const prev = this._propsComp.props[key];
        val = Number.isFinite(bounded) ? bounded : (Number.isFinite(prev) ? prev : 0);
      }

      this._propsComp.props[key] = val;
      // Sync runtimeState so draw() picks up the change immediately
      if (this._propsComp.runtimeState) this._propsComp.runtimeState[key] = val;
      if (this._propsComp.type === 'battery' && key === 'voltage' && typeof window.batterySeedSoc === 'function') {
        window.batterySeedSoc(this._propsComp);
      }
      if (key === 'color' && input.tagName === 'SELECT') {
        const match = LED_COLORS.find(c => c.hex === val);
        if (match) this._propsComp.props.colorName = match.name;
      }
    });
    this.canvas?._onChanged?.();
    if (labelChanged || colorChanged) this.canvas?._pushHistory?.();
    this._closeModal();
    this.showToast('Properties updated', 'success');
  }

  _closePropsModal() {
    const modal = document.getElementById('modal-props');
    if (modal) modal.classList.remove('active');
    this._propsComp = null;
  }

  /* ---------------------- TOAST STACK ---------------------- */
  showToast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = { success: '✓', error: '✕', warn: '⚠', info: 'ℹ' };
    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.textContent = icons[type] || 'ℹ';
    const text = document.createElement('span');
    text.className = 'toast-msg';
    text.textContent = String(msg);
    toast.appendChild(icon);
    toast.appendChild(text);

    container.appendChild(toast);

    // Auto-dismiss
    const DURATION = type === 'error' ? 5000 : 3000;
    setTimeout(() => {
      toast.classList.add('toast-hide');
      setTimeout(() => toast.remove(), 350);
    }, DURATION);

    // Limit stack to 5 toasts
    while (container.childElementCount > 5) {
      container.firstChild?.remove();
    }
  }

  /* ---------------------- MOBILE SUPPORT ---------------------- */
  _initMobile() {
    this._isMobile = window.matchMedia('(max-width: 768px)').matches;
    this._openSheet = null;
    this._mobileDefaultCircuitFocus = false;

    if (
      this._isMobile &&
      !this._activeView &&
      !document.body.classList.contains('view-code') &&
      !document.body.classList.contains('view-serial') &&
      !document.body.classList.contains('canvas-fullscreen') &&
      !document.body.classList.contains('editor-fullscreen')
    ) {
      this._setView('circuit');
      this._mobileDefaultCircuitFocus = true;
      if (this.canvas?._resize) this.canvas._resize();
      if (this.canvas?.render) this.canvas.render();
    }

    // Bottom nav buttons
    const nav = document.getElementById('mobile-nav');
    if (nav) {
      nav.querySelectorAll('.mobile-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => this._handleMobileNav(btn));
      });
      this._updateMobileSimButtons(this.isRunning);
    }

    // Bottom sheet overlay close
    const overlay = document.getElementById('bottom-sheet-overlay');
    if (overlay) {
      overlay.addEventListener('click', () => this._closeAllMobileSheets());
    }

    // Bottom sheet close buttons
    document.querySelectorAll('.bottom-sheet-close').forEach(btn => {
      btn.addEventListener('click', () => this._closeAllMobileSheets());
    });

    // More menu actions
    document.querySelectorAll('.mobile-more-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.moreAction;
        this._closeAllMobileSheets();
        this._handleMoreAction(action);
      });
    });

    // Mobile project name sync
    const mobProjInput = document.getElementById('mob-project-name');
    const mainProjInput = document.getElementById('project-name');
    if (mobProjInput && mainProjInput) {
      mobProjInput.value = mainProjInput.value || 'Untitled Project';
      mobProjInput.addEventListener('input', () => {
        mainProjInput.value = mobProjInput.value;
        this._projectName = mobProjInput.value;
      });
      mainProjInput.addEventListener('input', () => {
        mobProjInput.value = mainProjInput.value;
      });
    }

    // Editor sheet header action buttons
    document.getElementById('btn-mobile-verify')?.addEventListener('click', () => this.verify());
    document.getElementById('btn-mobile-format')?.addEventListener('click', () => this.formatCode());

    // Serial sheet tabs
    const serialTabs = document.getElementById('sheet-serial-tabs');
    if (serialTabs) {
      serialTabs.querySelectorAll('.sheet-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this._switchMobileSerialTab(btn.dataset.tab);
        });
      });
    }

    // Mobile Account card actions
    const mobBtnAuth = document.getElementById('mob-btn-auth');
    mobBtnAuth?.addEventListener('click', () => {
      this._closeAllMobileSheets();
      const currentUser = window.AuthManager?.currentUser || window.AuthManager?.getCurrentUser?.();
      const isSignOut = !!currentUser || mobBtnAuth.textContent.trim().toLowerCase() === 'sign out';
      if (isSignOut && window.AuthManager?.signOut) {
        window.AuthManager.signOut();
      } else if (window.AuthManager?.openAuthModal) {
        window.AuthManager.openAuthModal('signin');
      } else {
        this._showModal('modal-auth');
      }
    });
    document.getElementById('mob-btn-admin')?.addEventListener('click', () => {
      this._closeAllMobileSheets();
      if (window.AuthManager?.openAdminModal) {
        window.AuthManager.openAdminModal();
      } else {
        this._showModal('modal-admin');
      }
    });

    // Resize listener for orientation changes
    window.addEventListener('resize', () => {
      const wasMobile = this._isMobile;
      this._isMobile = window.matchMedia('(max-width: 768px)').matches;
      if (wasMobile !== this._isMobile) {
        this._closeAllMobileSheets();
        if (this._isMobile) {
          if (
            !this._activeView &&
            !document.body.classList.contains('canvas-fullscreen') &&
            !document.body.classList.contains('editor-fullscreen')
          ) {
            this._setView('circuit');
            this._mobileDefaultCircuitFocus = true;
          }
        } else if (this._mobileDefaultCircuitFocus && this._activeView === 'circuit') {
          this._setView('circuit');
          this._mobileDefaultCircuitFocus = false;
        }
      }
    });

    // Swipe-to-close on bottom sheet handles
    document.querySelectorAll('.bottom-sheet-handle').forEach(handle => {
      let startY = 0;
      let currentY = 0;
      const sheet = handle.closest('.bottom-sheet');
      if (!sheet) return;

      handle.addEventListener('touchstart', (e) => {
        startY = e.touches[0].clientY;
      }, { passive: true });
      handle.addEventListener('touchmove', (e) => {
        currentY = e.touches[0].clientY;
        const diff = currentY - startY;
        if (diff > 0) {
          sheet.style.transform = `translateY(${diff}px)`;
        }
      }, { passive: true });
      handle.addEventListener('touchend', () => {
        const diff = currentY - startY;
        sheet.style.transform = '';
        if (diff > 80) {
          this._closeAllMobileSheets();
        }
        startY = 0;
        currentY = 0;
      }, { passive: true });
    });
  }

  _handleMobileNav(btn) {
    const action = btn.dataset.action;

    // Update active state
    document.querySelectorAll('.mobile-nav-btn').forEach(b => b.classList.remove('active'));

    if (action === 'run') {
      if (this.isRunning) {
        this.stop();
      } else {
        this.run();
      }
      this._updateMobileSimButtons(this.isRunning);
      return;
    }

    if (action === 'pause') {
      if (this.isRunning) {
        this.pauseResume();
        this._updateMobileSimButtons(this.isRunning);
      }
      return;
    }

    // Toggle bottom sheet
    const sheetId = `sheet-${action}`;
    const sheet = document.getElementById(sheetId);

    if (this._openSheet === sheetId) {
      this._closeAllMobileSheets();
      return;
    }

    this._closeAllMobileSheets();
    if (sheet) {
      this._openMobileSheet(sheetId);
      btn.classList.add('active');
    }
  }

  _switchMobileSerialTab(targetTab = 'serial') {
    if (!targetTab) return;
    this._activeMobileSerialTab = targetTab;

    // Update sheet tab buttons
    const tabsBar = document.getElementById('sheet-serial-tabs');
    if (tabsBar) {
      tabsBar.querySelectorAll('.sheet-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === targetTab);
      });
    }

    // Update sheet title
    const titleEl = document.getElementById('sheet-serial-title');
    if (titleEl) {
      const titles = {
        'serial': 'Serial Monitor',
        'output': 'Compiler Output',
        'oscilloscope': 'Oscilloscope',
        'logic-analyzer': 'Logic Analyzer',
        'plotter': 'Plotter',
        'pins': 'Pin Monitor',
        'registers': 'Registers',
        'memory': 'Memory',
        'webbrowser': 'Web Browser',
        'packets': 'Network & Packets',
        'debugger': 'Interactive Debugger'
      };
      titleEl.textContent = titles[targetTab] || 'Console & Tools';
    }

    // Move the requested tab pane into sheet-serial-body if not already there
    const body = document.getElementById('sheet-serial-body');
    const targetPane = document.getElementById(`pane-${targetTab}`);
    if (body && targetPane && !body.contains(targetPane)) {
      body.appendChild(targetPane);
    }

    // Switch active state across all panes (both in bottom panel and sheet)
    const desktopTabBtn = document.querySelector(`.btm-tab[data-tab="${targetTab}"]`);
    if (desktopTabBtn) {
      this._switchBottomTab(desktopTabBtn);
    } else {
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === `pane-${targetTab}`));
    }

    if (targetTab === 'debugger') {
      this._refreshDebuggerUI();
    } else if (targetTab === 'serial' && window.SerialMonitor) {
      setTimeout(() => window.SerialMonitor.rebind(), 50);
    } else if (targetTab === 'oscilloscope') {
      requestAnimationFrame(() => this.osc?._resize?.());
    } else if (targetTab === 'logic-analyzer') {
      requestAnimationFrame(() => this.la?._resize?.());
    } else if (targetTab === 'plotter') {
      requestAnimationFrame(() => this.plotter?._resize?.());
    }
  }

  _openMobileSheet(sheetId, initialTab = 'serial') {
    if (!this._isMobile) return;

    const sheet = document.getElementById(sheetId);
    const overlay = document.getElementById('bottom-sheet-overlay');
    if (!sheet || !overlay) return;

    // Move actual DOM elements into sheets (preserves event listeners)
    if (sheetId === 'sheet-components') {
      const body = document.getElementById('sheet-components-body');
      const searchBox = document.querySelector('.component-search-box');
      const container = document.getElementById('components-container');
      if (body && container) {
        if (searchBox) body.appendChild(searchBox);
        body.appendChild(container);
      }
    } else if (sheetId === 'sheet-editor') {
      const body = document.getElementById('sheet-editor-body');
      const editorMain = document.querySelector('.editor-main');
      if (body && editorMain) {
        body.appendChild(editorMain);
        if (this.editor?.editor) {
          setTimeout(() => this.editor.editor.layout?.(), 100);
        }
      }
    } else if (sheetId === 'sheet-serial') {
      const body = document.getElementById('sheet-serial-body');
      const serialPane = document.getElementById('pane-serial');
      if (body && serialPane) {
        body.appendChild(serialPane);
        if (window.SerialMonitor) {
          setTimeout(() => window.SerialMonitor.rebind(), 50);
        }
      }
      this._switchMobileSerialTab(initialTab || 'serial');
    }

    const actionsBar = document.getElementById('mobile-canvas-actions');
    if (actionsBar) actionsBar.classList.add('hidden');

    overlay.classList.add('active');
    sheet.classList.add('open');
    this._openSheet = sheetId;
    document.body.style.overflow = 'hidden';
  }

  _closeAllMobileSheets() {
    document.querySelectorAll('.bottom-sheet').forEach(s => {
      s.classList.remove('open');
      s.style.transform = '';
    });
    const overlay = document.getElementById('bottom-sheet-overlay');
    if (overlay) overlay.classList.remove('active');
    document.querySelectorAll('.mobile-nav-btn').forEach(b => b.classList.remove('active'));
    this._openSheet = null;
    document.body.style.overflow = '';

    // Return moved DOM elements to their original positions
    if (this._isMobile) {
      // Return editor main container (preserving tabs and editor container hierarchy)
      const editorBody = document.getElementById('sheet-editor-body');
      const editorMain = document.querySelector('.editor-main');
      if (editorBody && editorMain && editorBody.contains(editorMain)) {
        const editorBodyContainer = document.querySelector('#panel-editor .panel-body') || document.getElementById('panel-editor');
        if (editorBodyContainer) {
          const resizer = document.getElementById('file-explorer-resizer');
          if (resizer && resizer.parentNode === editorBodyContainer) {
            resizer.after(editorMain);
          } else {
            editorBodyContainer.appendChild(editorMain);
          }
          if (this.editor?.editor) {
            setTimeout(() => this.editor.editor.layout?.(), 100);
          }
        }
      }

      // Return components search box and container
      const compBody = document.getElementById('sheet-components-body');
      if (compBody) {
        const searchBox = compBody.querySelector('.component-search-box');
        const container = document.getElementById('components-container');
        const panelComponents = document.getElementById('panel-components');
        if (panelComponents) {
          if (searchBox) panelComponents.appendChild(searchBox);
          if (container) panelComponents.appendChild(container);
        }
      }

      // Return serial pane to bottom panel body
      const serialBody = document.getElementById('sheet-serial-body');
      const serialPane = document.getElementById('pane-serial');
      if (serialBody && serialPane && serialBody.contains(serialPane)) {
        const btmBody = document.getElementById('btm-panel-body') || document.getElementById('bottom-panel');
        if (btmBody) btmBody.appendChild(serialPane);
        if (window.SerialMonitor) {
          setTimeout(() => window.SerialMonitor.rebind(), 50);
        }
      }

      // Return other instrument panes to bottom panel body
      if (serialBody) {
        const btmBody = document.getElementById('btm-panel-body') || document.getElementById('bottom-panel');
        if (btmBody) {
          ['pane-output', 'pane-oscilloscope', 'pane-logic-analyzer', 'pane-plotter', 'pane-pins', 'pane-registers', 'pane-memory', 'pane-webbrowser', 'pane-packets', 'pane-debugger'].forEach(paneId => {
            const p = document.getElementById(paneId);
            if (p && serialBody.contains(p)) {
              btmBody.appendChild(p);
            }
          });
        }
      }

      if (this.canvas) {
        this._updateMobileCanvasActions({
          selected: this.canvas.selected,
          selectedWire: this.canvas.selectedWire,
          selectedAnnotation: this.canvas.selectedAnnotation
        });
      }
    }
  }

  _handleMoreAction(action) {
    switch (action) {
      case 'signout':
      case 'auth-signout':
        window.AuthManager?.signOut?.();
        break;
      case 'examples':
        this._renderExamples();
        this._showModal('modal-examples');
        break;
      case 'saved':
      case 'saved-projects':
        this._openSavedProjects();
        break;
      case 'save':
        this.saveProject();
        break;
      case 'load':
        this.loadProject();
        break;
      case 'save-example':
        this.saveAsExample();
        break;
      case 'share':
        this.shareProject();
        break;
      case 'download':
        this.downloadProject();
        break;
      case 'download-zip':
        this.downloadProjectZip();
        break;
      case 'new':
        this._newProject();
        break;
      case 'layout-default':
        this.applyLayoutPreset('default');
        break;
      case 'view-code':
        this._setView('code');
        break;
      case 'view-circuit':
        this._setView('circuit');
        break;
      case 'view-serial':
        this._setView('serial');
        break;
      case 'fullscreen-canvas':
        this._toggleCanvasFullscreen();
        break;
      case 'fullscreen-editor':
        this._toggleEditorFullscreen();
        break;
      case 'cmd-palette':
        document.getElementById('btn-hdr-cmd-palette')?.click();
        break;
      case 'pause':
        this.pauseResume();
        break;
      case 'board':
      case 'speed':
        this._showBoardSettings();
        break;
      case 'remote':
        this._showRemoteModal();
        break;
      case 'shortcuts':
        this._showModal('modal-shortcuts');
        break;
      case 'guide':
        window.GuideManager?.open('home');
        break;
      case 'tutorials':
        window.GuideManager?.open('tutorials');
        break;
      case 'tour':
        this._startTour();
        break;
      case 'project-guide':
        window.open('docs/ArduSim_Guide.html', '_blank');
        break;
      case 'guide-lpc2148':
      case 'LPC2148_Guide':
        window.open('docs/LPC2148_Guide.html', '_blank');
        break;
      case 'guide-stm32':
        window.open('docs/STM32F746_Guide.html', '_blank');
        break;
      case 'guide-8085':
        window.open('docs/Intel8085_Guide.html', '_blank');
        break;
      case 'guide-8051':
        window.open('docs/Intel8051_Guide.html', '_blank');
        break;
      case 'theme':
        document.getElementById('btn-theme')?.click();
        break;
      case 'ai':
        window.AIManager?.open();
        break;
      case 'tab-oscilloscope':
      case 'tab-logic-analyzer':
      case 'tab-plotter':
      case 'tab-webbrowser':
      case 'tab-pins':
      case 'tab-packets': {
        const tab = action.replace('tab-', '');
        this._openMobileSheet('sheet-serial', tab);
        document.querySelectorAll('.mobile-nav-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.action === 'serial');
        });
        break;
      }
    }
  }

  _showBoardSettings() {
    const desktopSel = document.getElementById('board-select');
    const mobileSel = document.getElementById('mobile-board-select');
    const desktopSpeed = document.getElementById('sim-speed');
    const mobileSpeed = document.getElementById('mobile-speed-select');
    if (mobileSel && desktopSel) {
      mobileSel.value = desktopSel.value;
    }
    if (mobileSpeed && desktopSpeed) {
      mobileSpeed.value = desktopSpeed.value;
    }
    const applyBtn = document.getElementById('btn-mobile-board-apply');
    if (applyBtn) {
      const handler = () => {
        if (mobileSel) {
          this._setBoard(mobileSel.value);
          if (desktopSel) desktopSel.value = mobileSel.value;
        }
        if (mobileSpeed) {
          this.sim?.setSpeed(mobileSpeed.value);
          if (desktopSpeed) desktopSpeed.value = mobileSpeed.value;
        }
        this._hideModal('modal-board-settings');
        applyBtn.removeEventListener('click', handler);
      };
      applyBtn.removeEventListener('click', applyBtn._handler);
      applyBtn.addEventListener('click', handler);
      applyBtn._handler = handler;
    }
    this._showModal('modal-board-settings');
  }

  _updateMobileCanvasActions(state) {
    const bar = document.getElementById('mobile-canvas-actions');
    if (!bar) return;

    const isMobile = this._isMobile ?? (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 768px)').matches);
    if (!isMobile || !state) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    const { selected, selectedWire, selectedAnnotation } = state;

    if (selected) {
      bar.classList.remove('hidden');
      const def = window.ArduinoComponents?.COMPONENT_DEFS?.[selected.type];
      const title = selected.props?.label || def?.name || selected.type || 'Part';
      bar.innerHTML = `
        <div class="mob-actions-wrap">
          <span class="mob-action-title">${this._escHtml(title)}</span>
          <div class="mob-action-buttons">
            <button type="button" class="mob-action-btn" id="mob-action-rotate" title="Rotate 90°">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M11.534 7h3.932a.25.25 0 0 1 .192.41l-1.966 2.36a.25.25 0 0 1-.384 0l-1.966-2.36a.25.25 0 0 1 .192-.41zm-11 2h3.932a.25.25 0 0 0 .192-.41L2.692 6.23a.25.25 0 0 0-.384 0L.342 8.59A.25.25 0 0 0 .534 9z"/>
                <path fill-rule="evenodd" d="M8 3c-1.552 0-2.94.707-3.857 1.818a.5.5 0 1 1-.771-.636A6.002 6.002 0 0 1 13.917 7H12.9A5.002 5.002 0 0 0 8 3zM3.1 9a5.002 5.002 0 0 0 8.757 2.182.5.5 0 1 1 .771.636A6.002 6.002 0 0 1 2.083 9H3.1z"/>
              </svg>
              <span>Rotate</span>
            </button>
            <button type="button" class="mob-action-btn" id="mob-action-props" title="Edit Properties">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M9.405 1.05c-.413-1.4-2.397-1.4-2.81 0l-.1.34a1.464 1.464 0 0 1-2.105.872l-.31-.17c-1.283-.698-2.686.705-1.987 1.987l.169.311c.446.82.023 1.841-.872 2.105l-.34.1c-1.4.413-1.4 2.397 0 2.81l.34.1a1.464 1.464 0 0 1 .872 2.105l-.17.31c-.698 1.283.705 2.686 1.987 1.987l.311-.169a1.464 1.464 0 0 1 2.105.872l.1.34c.413 1.4 2.397 1.4 2.81 0l.1-.34a1.464 1.464 0 0 1 2.105-.872l.31.17c1.283.698 2.686-.705 1.987-1.987l-.169-.311a1.464 1.464 0 0 1 .872-2.105l.34-.1c1.4-.413 1.4-2.397 0-2.81l-.34-.1a1.464 1.464 0 0 1-.872-2.105l.17-.31c.698-1.283-.705-2.686-1.987-1.987l-.311.169a1.464 1.464 0 0 1-2.105-.872l-.1-.34zM8 10.93a2.929 2.929 0 1 1 0-5.86 2.929 2.929 0 0 1 0 5.858z"/>
              </svg>
              <span>Props</span>
            </button>
            <button type="button" class="mob-action-btn" id="mob-action-duplicate" title="Duplicate">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M4 2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1zM2 5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1h1v1a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1v1z"/>
              </svg>
              <span>Clone</span>
            </button>
            <button type="button" class="mob-action-btn mob-btn-danger" id="mob-action-delete" title="Delete">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/>
                <path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/>
              </svg>
              <span>Delete</span>
            </button>
            <button type="button" class="mob-action-btn" id="mob-action-done" title="Deselect" aria-label="Deselect">
              <span>✕</span>
            </button>
          </div>
        </div>
      `;

      bar.querySelector('#mob-action-rotate')?.addEventListener('click', () => {
        this.canvas?.rotateSelected();
      });
      bar.querySelector('#mob-action-props')?.addEventListener('click', () => {
        this.openPropsModal(selected);
      });
      bar.querySelector('#mob-action-duplicate')?.addEventListener('click', () => {
        this.canvas?.duplicateSelected();
      });
      bar.querySelector('#mob-action-delete')?.addEventListener('click', () => {
        this.canvas?.deleteSelected();
      });
      bar.querySelector('#mob-action-done')?.addEventListener('click', () => {
        this.canvas?.deselectAll();
      });
      return;
    }

    if (selectedWire) {
      bar.classList.remove('hidden');
      const colors = [
        { code: '#e53935', title: 'Red' },
        { code: '#212121', title: 'Black' },
        { code: '#1e88e5', title: 'Blue' },
        { code: '#43a047', title: 'Green' },
        { code: '#fdd835', title: 'Yellow' },
        { code: '#fb8c00', title: 'Orange' }
      ];
      const curStyle = selectedWire.routeStyle || 'orthogonal';
      const nextStyle = curStyle === 'bezier' ? 'orthogonal' : 'bezier';
      const styleLabel = curStyle === 'bezier' ? 'Curved' : 'Orthogonal';

      bar.innerHTML = `
        <div class="mob-actions-wrap">
          <div class="mob-wire-colors">
            ${colors.map(c => `
              <button type="button" class="mob-color-btn ${selectedWire.color === c.code ? 'active' : ''}" data-color="${c.code}" style="background-color: ${c.code}" title="${c.title}" aria-label="${c.title}"></button>
            `).join('')}
          </div>
          <div class="mob-action-buttons">
            <button type="button" class="mob-action-btn" id="mob-wire-style" title="Toggle wire curve">
              <span>${styleLabel}</span>
            </button>
            <button type="button" class="mob-action-btn mob-btn-danger" id="mob-wire-delete" title="Delete wire">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/>
                <path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/>
              </svg>
              <span>Delete</span>
            </button>
            <button type="button" class="mob-action-btn" id="mob-wire-done" title="Deselect wire" aria-label="Deselect wire">
              <span>✕</span>
            </button>
          </div>
        </div>
      `;

      bar.querySelectorAll('.mob-color-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.canvas?.setWireColor(selectedWire.id, btn.dataset.color);
          this._updateMobileCanvasActions(this.canvas ? {
            selected: this.canvas.selected,
            selectedWire: this.canvas.selectedWire,
            selectedAnnotation: this.canvas.selectedAnnotation
          } : null);
        });
      });
      bar.querySelector('#mob-wire-style')?.addEventListener('click', () => {
        this.canvas?.setWireStyle(selectedWire.id, nextStyle);
        this._updateMobileCanvasActions(this.canvas ? {
          selected: this.canvas.selected,
          selectedWire: this.canvas.selectedWire,
          selectedAnnotation: this.canvas.selectedAnnotation
        } : null);
      });
      bar.querySelector('#mob-wire-delete')?.addEventListener('click', () => {
        this.canvas?.deleteSelected();
      });
      bar.querySelector('#mob-wire-done')?.addEventListener('click', () => {
        this.canvas?.deselectAll();
      });
      return;
    }

    if (selectedAnnotation) {
      bar.classList.remove('hidden');
      const colors = [
        { code: '#fdd835', title: 'Yellow' },
        { code: '#42a5f5', title: 'Blue' },
        { code: '#66bb6a', title: 'Green' },
        { code: '#ef5350', title: 'Red' },
        { code: '#ffffff', title: 'White' }
      ];
      const previewText = selectedAnnotation.text ? (selectedAnnotation.text.slice(0, 15) + (selectedAnnotation.text.length > 15 ? '…' : '')) : 'Note';

      bar.innerHTML = `
        <div class="mob-actions-wrap">
          <span class="mob-action-title">${this._escHtml(previewText)}</span>
          <div class="mob-wire-colors">
            ${colors.map(c => `
              <button type="button" class="mob-color-btn ${selectedAnnotation.color === c.code ? 'active' : ''}" data-color="${c.code}" style="background-color: ${c.code}" title="${c.title}" aria-label="${c.title}"></button>
            `).join('')}
          </div>
          <div class="mob-action-buttons">
            <button type="button" class="mob-action-btn" id="mob-ann-edit" title="Edit Note">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M12.146.146a.5.5 0 0 1 .708 0l3 3a.5.5 0 0 1 0 .708l-10 10a.5.5 0 0 1-.168.11l-5 2a.5.5 0 0 1-.65-.65l2-5a.5.5 0 0 1 .11-.168zM11.207 2.5 13.5 4.793 14.793 3.5 12.5 1.207zm1.586 3L10.5 3.207 4 9.707V10h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.293zm-9.761 5.175-.106.106-1.528 3.821 3.821-1.528.106-.106A.5.5 0 0 1 5 12.5V12h-.5a.5.5 0 0 1-.5-.5V11h-.5a.5.5 0 0 1-.468-.325"/>
              </svg>
              <span>Edit</span>
            </button>
            <button type="button" class="mob-action-btn mob-btn-danger" id="mob-ann-delete" title="Delete">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/>
                <path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/>
              </svg>
              <span>Delete</span>
            </button>
            <button type="button" class="mob-action-btn" id="mob-ann-done" title="Deselect" aria-label="Deselect">
              <span>✕</span>
            </button>
          </div>
        </div>
      `;

      bar.querySelectorAll('.mob-color-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.canvas?.setAnnotationColor(selectedAnnotation.id, btn.dataset.color);
          this._updateMobileCanvasActions(this.canvas ? {
            selected: this.canvas.selected,
            selectedWire: this.canvas.selectedWire,
            selectedAnnotation: this.canvas.selectedAnnotation
          } : null);
        });
      });

      bar.querySelector('#mob-ann-edit')?.addEventListener('click', () => {
        const text = window.prompt('Edit annotation text:', selectedAnnotation.text || '');
        if (text !== null && text !== selectedAnnotation.text) {
          this.canvas?.setAnnotationText(selectedAnnotation.id, text);
          this._updateMobileCanvasActions(this.canvas ? {
            selected: this.canvas.selected,
            selectedWire: this.canvas.selectedWire,
            selectedAnnotation: this.canvas.selectedAnnotation
          } : null);
        }
      });

      bar.querySelector('#mob-ann-delete')?.addEventListener('click', () => {
        this.canvas?.deleteSelected();
      });
      bar.querySelector('#mob-ann-done')?.addEventListener('click', () => {
        this.canvas?.deselectAll();
      });
      return;
    }

    bar.classList.add('hidden');
    bar.innerHTML = '';
  }

  /* ---------------------- WIRE QUICK PALETTE ---------------------- */
  _initWireQuickPalette() {
    const palette = document.getElementById('wire-quick-palette');
    if (!palette) return;

    // Swatches
    palette.querySelectorAll('.wire-color-swatch').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const color = btn.dataset.color;
        const wire = this.canvas?.selectedWire;
        if (wire) {
          this.canvas.setWireColor(wire.id, color);
          this._updateWireQuickPalette({ selectedWire: this.canvas.selectedWire });
        }
      });
    });

    // Style toggle
    const styleBtn = document.getElementById('btn-wire-toggle-style');
    styleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const wire = this.canvas?.selectedWire;
      if (!wire) return;
      const curStyle = wire.routeStyle || 'orthogonal';
      const nextStyle = curStyle === 'bezier' ? 'orthogonal' : 'bezier';
      this.canvas.setWireStyle(wire.id, nextStyle);
      this._updateWireQuickPalette({ selectedWire: this.canvas.selectedWire });
    });

    // Delete
    const delBtn = document.getElementById('btn-wire-quick-delete');
    delBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const wire = this.canvas?.selectedWire;
      if (wire) {
        this.canvas.removeWire(wire.id);
        this.canvas.deselectAll();
      }
    });

    // Close
    const closeBtn = document.getElementById('btn-wire-quick-close');
    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.canvas?.deselectAll();
    });
  }

  _updateWireQuickPalette(state) {
    const palette = document.getElementById('wire-quick-palette');
    if (!palette) return;

    const wire = state?.selectedWire || this.canvas?.selectedWire;
    if (!wire) {
      palette.classList.add('hidden');
      return;
    }

    palette.classList.remove('hidden');

    // Update active color swatch
    const curColor = wire.color || '';
    palette.querySelectorAll('.wire-color-swatch').forEach(btn => {
      const match = curColor && btn.dataset.color.toLowerCase() === curColor.toLowerCase();
      btn.classList.toggle('active', !!match);
    });

    // Update style text
    const styleText = document.getElementById('wire-quick-style-text');
    if (styleText) {
      styleText.textContent = (wire.routeStyle === 'bezier') ? 'Curved' : 'Orthogonal';
    }
  }

  /* ---------------------- COMMAND PALETTE (Ctrl+K) ---------------------- */
  _initCommandPalette() {
    const overlay = document.getElementById('cmd-palette-overlay');
    const input = document.getElementById('cmd-palette-input');
    const results = document.getElementById('cmd-palette-results');
    const hdrBtn = document.getElementById('btn-hdr-cmd-palette');
    const menuBtn = document.getElementById('btn-menu-cmd-palette');

    if (!overlay || !input || !results) return;

    this._cmdPaletteSelectedIdx = 0;
    this._cmdPaletteFiltered = [];

    hdrBtn?.addEventListener('click', () => this._openCommandPalette());
    menuBtn?.addEventListener('click', () => {
      this._closeHeaderDropdowns();
      this._openCommandPalette();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this._closeCommandPalette();
    });

    input.addEventListener('input', () => {
      this._cmdPaletteSelectedIdx = 0;
      this._renderCommandPaletteResults(input.value);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this._cmdPaletteFiltered.length > 0) {
          this._cmdPaletteSelectedIdx = (this._cmdPaletteSelectedIdx + 1) % this._cmdPaletteFiltered.length;
          this._updateCommandPaletteSelection();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this._cmdPaletteFiltered.length > 0) {
          this._cmdPaletteSelectedIdx = (this._cmdPaletteSelectedIdx - 1 + this._cmdPaletteFiltered.length) % this._cmdPaletteFiltered.length;
          this._updateCommandPaletteSelection();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = this._cmdPaletteFiltered[this._cmdPaletteSelectedIdx];
        if (selected) {
          this._executeCommand(selected);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._closeCommandPalette();
      }
    });

    // Global shortcut Ctrl+K / Cmd+K
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        e.stopPropagation();
        if (overlay.classList.contains('hidden')) {
          this._openCommandPalette();
        } else {
          this._closeCommandPalette();
        }
      }
    }, true);
  }

  _getCommandPaletteCommands() {
    const list = [
      // Actions
      { id: 'run', title: 'Run Simulation', subtitle: 'Compile and start running', category: 'action', shortcut: 'F5', run: () => this.run() },
      { id: 'pause', title: 'Pause / Resume Simulation', subtitle: 'Pause or resume execution', category: 'action', shortcut: 'F7', run: () => this.pauseResume() },
      { id: 'dbg-continue', title: 'Debugger: Continue Execution', subtitle: 'Resume from paused breakpoint', category: 'action', shortcut: 'F8', run: () => this.debugContinue() },
      { id: 'dbg-step', title: 'Debugger: Step Over Line', subtitle: 'Execute next line and pause', category: 'action', shortcut: 'F10', run: () => this.debugStepOver() },
      { id: 'dbg-bp', title: 'Debugger: Toggle Breakpoint on Line', subtitle: 'Toggle breakpoint at current cursor line', category: 'action', shortcut: 'F9', run: () => this.debugToggleBreakpoint() },
      { id: 'stop', title: 'Stop Simulation', subtitle: 'Halt running microcontroller and reset state', category: 'action', run: () => this.stop() },
      { id: 'compile', title: 'Compile / Verify Sketch', subtitle: 'Verify syntax and check compile errors', category: 'action', shortcut: 'Ctrl+R', run: () => this.compile() },
      { id: 'format', title: 'Format Code', subtitle: 'Reformat sketch with standard indentation', category: 'action', shortcut: 'Alt+Shift+F', run: () => window.EditorManager?.formatCode?.() },
      { id: 'toggle-file-explorer', title: 'Toggle File Explorer', subtitle: 'Show or hide editor file tree', category: 'action', run: () => window.EditorManager?.toggleFileExplorer?.() },
      { id: 'fit-view', title: 'Fit Circuit to View', subtitle: 'Reset zoom and center circuit', category: 'action', shortcut: 'F', run: () => this.canvas?.fitView?.() },
      { id: 'toggle-minimap', title: 'Toggle Canvas Mini-Map Navigator', subtitle: 'Show or hide circuit overview thumbnail', category: 'action', shortcut: 'M', run: () => this.canvas?.toggleMinimap?.() },
      { id: 'toggle-current-flow', title: 'Toggle Animated Current / Signal Flow', subtitle: 'Show or hide live flowing signal animation on wires', category: 'action', shortcut: 'Alt+C', run: () => this.canvas?.toggleCurrentAnimation?.() },
      { id: 'toggle-heatmap', title: 'Toggle Live Current & Power Heatmap', subtitle: 'Visualize live wire current (mA) and component power (mW)', category: 'action', shortcut: 'Alt+H', run: () => this.canvas?.toggleHeatmap?.() },
      { id: 'erc-check', title: 'Run Electrical Rule Check (ERC)', subtitle: 'Audit circuit for shorts, missing resistors, polarity & ground issues', category: 'action', shortcut: 'Alt+E', run: () => this.openERCCheck() },
      { id: 'toggle-mesh-topology', title: 'Toggle Wireless & Mesh Network Topology Overlay', subtitle: 'Show or hide RF signal coverage and mesh links on canvas', category: 'action', shortcut: 'Alt+N', run: () => this.canvas?.toggleNetworkTopology?.() },
      { id: 'clear-canvas', title: 'Clear Circuit Canvas', subtitle: 'Remove all components and wires', category: 'action', run: () => this.clearCanvas() },
      { id: 'export-png', title: 'Export Circuit as PNG', subtitle: 'Download high-res schematic image', category: 'action', run: () => this.exportImage() },
      { id: 'save-project', title: 'Save Project', subtitle: 'Save sketch and circuit to local library', category: 'action', shortcut: 'Ctrl+S', run: () => this.saveProject() },
      { id: 'download-json', title: 'Download Project (JSON)', subtitle: 'Export project file to computer', category: 'action', shortcut: 'Ctrl+Shift+S', run: () => this.downloadProject() },
      { id: 'download-zip', title: 'Download Project as ZIP', subtitle: 'Package source, circuit, and libraries', category: 'action', run: () => this.downloadProjectZip() },
      { id: 'export-arduino-ide', title: 'Export: Arduino IDE & PlatformIO Package (.zip)', subtitle: 'Export .ino sketch folder, platformio.ini, BOM & pin wiring guide', category: 'action', run: () => this.openHardwareBridgeModal() },
      { id: 'hw-webserial-connect', title: 'Hardware: Connect / Disconnect Board via WebSerial', subtitle: 'Bridge live USB serial and pin sync to a physical Arduino/ESP32', category: 'action', run: () => this.toggleWebSerialConnect() },
      { id: 'subckt-create', title: 'Subcircuit: Create Black-Box Module from Selection', subtitle: 'Package selected components into a reusable custom IC module', category: 'action', run: () => this.openCreateSubcircuitModal() },
      { id: 'subckt-explode', title: 'Subcircuit: Unpack / Explode Selected Module', subtitle: 'Expand a placed Black-Box module back into discrete components', category: 'action', run: () => { if (this.canvas?.selected) this.canvas.explodeSubcircuit(this.canvas.selected.id); } },
      { id: 'examples', title: 'Browse Example Projects', subtitle: 'Open library of built-in sample sketches', category: 'action', run: () => this._showModal('modal-examples') },
      { id: 'firmware-libs', title: 'Firmware Libraries: Search & Install (arduino-cli)', subtitle: 'Install or remove Arduino/ESP32 libraries for Real Firmware mode', category: 'action', run: () => this.openLibraryManagerModal() },
      { id: 'shortcuts', title: 'Show Keyboard Shortcuts', subtitle: 'Quick reference guide', category: 'action', run: () => this._showModal('modal-shortcuts') },
      { id: 'ai-assistant', title: 'Open AI Assistant', subtitle: 'Free AI Copilot for Arduino code & circuit help', category: 'action', shortcut: 'Ctrl+I', run: () => window.AIManager?.open() },
      { id: 'ai-explain', title: 'AI: Explain Active Sketch', subtitle: 'Get step-by-step code explanation', category: 'action', run: () => window.AIManager?.handleChipPrompt('explain-code') },
      { id: 'ai-fix', title: 'AI: Check & Fix Sketch Errors', subtitle: 'Diagnose syntax or logic bugs with AI', category: 'action', run: () => window.AIManager?.handleChipPrompt('fix-error') },
      { id: 'auth-signin', title: 'Account: Sign In / Register', subtitle: 'Log in or create an ArduSim account', category: 'action', run: () => window.AuthManager?.openAuthModal?.('signin') },
      { id: 'auth-admin', title: 'Account: User Activity Directory (Admin)', subtitle: 'View who is using your project and activity stats', category: 'action', run: () => window.AuthManager?.openAdminModal?.() },
      { id: 'auth-signout', title: 'Account: Sign Out', subtitle: 'Sign out of current account', category: 'action', run: () => window.AuthManager?.signOut?.() },
      { id: 'toggle-theme', title: 'Toggle Theme (Dark / Light)', subtitle: 'Switch between dark and light modes', category: 'action', run: () => {
        const iconDark = document.getElementById('theme-icon-dark');
        const iconLight = document.getElementById('theme-icon-light');
        this._toggleTheme(iconDark, iconLight);
      }},

      // Layout Presets
      { id: 'layout-default', title: 'Layout: Default', subtitle: 'Balanced 3-panel split view', category: 'layout', run: () => this.applyLayoutPreset('default') },
      { id: 'layout-code', title: 'Layout: Code Focus', subtitle: 'Wide Monaco editor with compact canvas', category: 'layout', run: () => this.applyLayoutPreset('code') },
      { id: 'layout-circuit', title: 'Layout: Circuit Focus', subtitle: 'Maximized circuit canvas and component drawer', category: 'layout', run: () => this.applyLayoutPreset('circuit') },
      { id: 'layout-debug', title: 'Layout: Debug Bench', subtitle: 'Code & canvas + expanded diagnostic bench', category: 'layout', run: () => this.applyLayoutPreset('debug') },

      // View Focus & Fullscreen
      { id: 'view-circuit', title: 'View: Circuit Canvas Only', subtitle: 'Focus circuit canvas and hide other panels', category: 'layout', run: () => this._setView('circuit') },
      { id: 'view-code', title: 'View: Code Editor Only', subtitle: 'Focus Monaco code editor and hide other panels', category: 'layout', run: () => this._setView('code') },
      { id: 'view-serial', title: 'View: Serial Monitor Only', subtitle: 'Focus full-width serial monitor', category: 'layout', run: () => this._setView('serial') },
      { id: 'view-fs-canvas', title: 'Fullscreen: Circuit Canvas', subtitle: 'Maximize canvas to full screen (Esc to exit)', category: 'layout', shortcut: 'Esc to exit', run: () => this._toggleCanvasFullscreen() },
      { id: 'view-fs-editor', title: 'Fullscreen: Code Editor', subtitle: 'Maximize code editor to full screen (Esc to exit)', category: 'layout', shortcut: 'Esc to exit', run: () => this._toggleEditorFullscreen() },

      // Target Boards
      { id: 'board-uno', title: 'Target: Arduino Uno', subtitle: 'ATmega328P @ 16MHz', category: 'board', run: () => this._setBoard('arduino_uno') },
      { id: 'board-esp32', title: 'Target: ESP32 DevKit V1', subtitle: 'Dual-core Xtensa LX6 with WiFi & Bluetooth', category: 'board', run: () => this._setBoard('esp32_devkit_v1') },
      { id: 'board-esp32-s3', title: 'Target: ESP32-S3 DevKitC', subtitle: 'Dual-core Xtensa LX7, 8MB PSRAM, USB-OTG, WiFi & BLE 5', category: 'board', run: () => this._setBoard('esp32_s3') },
      { id: 'board-esp32-c3', title: 'Target: ESP32-C3 SuperMini', subtitle: 'Single-core RISC-V 160MHz with WiFi & BLE 5', category: 'board', run: () => this._setBoard('esp32_c3') },
      { id: 'board-esp32-cam', title: 'Target: ESP32-CAM (AI-Thinker)', subtitle: 'OV2640 camera, 4MB PSRAM, MicroSD, Flash LED & WiFi', category: 'board', run: () => this._setBoard('esp32_cam') },
      { id: 'board-nano', title: 'Target: Arduino Nano', subtitle: 'ATmega328P compact board', category: 'board', run: () => this._setBoard('arduino_nano') },
      { id: 'board-teensy', title: 'Target: Teensy 4.1', subtitle: 'ARM Cortex-M7 at 600MHz (NXP i.MX RT1062)', category: 'board', run: () => this._setBoard('teensy41') },
      { id: 'board-pico', title: 'Target: Raspberry Pi Pico 2 W', subtitle: 'RP2350 dual Arm Cortex-M33 with Wi-Fi', category: 'board', run: () => this._setBoard('pico2w') },
      { id: 'board-stm32', title: 'Target: STM32F746G Discovery', subtitle: 'ARM Cortex-M7 with TFT display', category: 'board', run: () => this._setBoard('stm32f746_disco') },
      { id: 'board-lpc', title: 'Target: LPC2148 SmartX Board', subtitle: 'ARM7TDMI-S microcontroller', category: 'board', run: () => this._setBoard('lpc2148') },
      { id: 'board-8085', title: 'Target: Intel 8085', subtitle: 'Classic 8-bit microprocessor', category: 'board', run: () => this._setBoard('intel_8085') },
      { id: 'board-8051', title: 'Target: Intel 8051', subtitle: 'Standard MCS-51 microcontroller', category: 'board', run: () => this._setBoard('intel_8051') },
      { id: 'board-plc', title: 'Target: Industrial PLC (Ardu-PLC)', subtitle: 'Ladder logic PLC runtime', category: 'board', run: () => this._setBoard('industrial_plc') },

      // Instruments
      { id: 'inst-serial', title: 'Open Serial Monitor', subtitle: 'UART terminal communication', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-serial');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-output', title: 'Open Output Log', subtitle: 'Compile and system messages', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-output');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-osc', title: 'Open Oscilloscope', subtitle: 'Dual-channel signal waveform view', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-oscilloscope');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-la', title: 'Open Logic Analyzer', subtitle: 'Multi-channel digital waveform capture', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-logic-analyzer');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-plotter', title: 'Open Serial Plotter', subtitle: 'Real-time telemetry graph', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-plotter');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-pins', title: 'Open Pin Monitor', subtitle: 'Microcontroller pin state matrix', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-pins');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-registers', title: 'Open Registers View', subtitle: 'MCU internal registers inspector', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-registers');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-memory', title: 'Open Memory View', subtitle: 'RAM and Flash memory hex dump', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-memory');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-packets', title: 'Open Network & Packet Monitor', subtitle: 'UART, ESP-NOW, LoRa, Zigbee live packet sniffer', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-packets');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'inst-debugger', title: 'Open Interactive Debugger', subtitle: 'Breakpoints, step-over, live variables & watch expressions', category: 'instrument', run: () => {
        const tab = document.getElementById('tab-debugger');
        if (tab) this._switchBottomTab(tab);
      }},
      { id: 'export-la-vcd', title: 'Export Logic Analyzer (VCD)', subtitle: 'Value Change Dump for PulseView / GTKWave', category: 'instrument', run: () => this.la?.exportVCD() },
      { id: 'export-la-csv', title: 'Export Logic Analyzer (CSV)', subtitle: 'Export multi-channel digital waveform capture', category: 'instrument', run: () => this.la?.exportCSV() },
      { id: 'export-osc-csv', title: 'Export Oscilloscope (CSV)', subtitle: 'Export dual-channel analog waveform traces', category: 'instrument', run: () => this.osc?.exportCSV() },
      { id: 'popout-instrument', title: 'Pop Out Active Instrument (Floating Window)', subtitle: 'Detach current instrument into movable floating window', category: 'instrument', shortcut: '⧉', run: () => this.popoutInstrument() },
      { id: 'dock-instrument', title: 'Dock Floating Instrument', subtitle: 'Restore floating instrument back to bottom panel', category: 'instrument', run: () => this.dockInstrument() },
      { id: 'decoder-uart-9600', title: 'Logic Analyzer: Enable UART Decoder (9600 8N1)', subtitle: 'Decode async serial frames into ASCII and hex', category: 'instrument', run: () => this.la?.setDecoder('uart_9600') },
      { id: 'decoder-uart-115200', title: 'Logic Analyzer: Enable UART Decoder (115200 8N1)', subtitle: 'Decode high-speed async serial frames', category: 'instrument', run: () => this.la?.setDecoder('uart_115200') },
      { id: 'decoder-i2c', title: 'Logic Analyzer: Enable I2C Decoder', subtitle: 'Decode 7-bit address and data bytes with ACK/NACK', category: 'instrument', run: () => this.la?.setDecoder('i2c') },
      { id: 'decoder-none', title: 'Logic Analyzer: Disable Decoder', subtitle: 'Turn off protocol decoder overlay', category: 'instrument', run: () => this.la?.setDecoder('none') }
    ];

    // Add components from COMPONENT_DEFS
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
    Object.entries(defs).forEach(([type, def]) => {
      const name = def.name || type;
      list.push({
        id: `comp-${type}`,
        title: `Add ${name}`,
        subtitle: `Place ${name} on circuit canvas`,
        category: 'component',
        type: type,
        run: () => {
          this.canvas?.startPlacing?.(type);
        }
      });
    });

    return list;
  }

  _openCommandPalette() {
    const overlay = document.getElementById('cmd-palette-overlay');
    const input = document.getElementById('cmd-palette-input');
    if (!overlay || !input) return;

    overlay.classList.remove('hidden');
    input.value = '';
    this._cmdPaletteSelectedIdx = 0;
    this._renderCommandPaletteResults('');
    setTimeout(() => input.focus(), 20);
  }

  _closeCommandPalette() {
    const overlay = document.getElementById('cmd-palette-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  _renderCommandPaletteResults(query) {
    const results = document.getElementById('cmd-palette-results');
    if (!results) return;

    const all = this._getCommandPaletteCommands();
    const q = (query || '').trim().toLowerCase();

    const filtered = q ? all.filter(c => {
      return c.title.toLowerCase().includes(q) ||
             (c.subtitle && c.subtitle.toLowerCase().includes(q)) ||
             (c.category && c.category.toLowerCase().includes(q));
    }) : all.slice(0, 30);

    this._cmdPaletteFiltered = filtered;
    if (this._cmdPaletteSelectedIdx >= filtered.length) {
      this._cmdPaletteSelectedIdx = Math.max(0, filtered.length - 1);
    }

    if (filtered.length === 0) {
      results.innerHTML = `<div class="cmd-palette-empty">No commands or components matching "${this._escHtml(query)}"</div>`;
      return;
    }

    const badgeClasses = {
      'action': 'badge-action',
      'component': 'badge-comp',
      'layout': 'badge-layout',
      'board': 'badge-board',
      'instrument': 'badge-inst'
    };

    results.innerHTML = filtered.map((item, idx) => {
      const isActive = idx === this._cmdPaletteSelectedIdx;
      const bClass = badgeClasses[item.category] || 'badge-action';
      const bLabel = item.category.slice(0, 4);
      const iconSvg = item.type && window.ComponentSvg ? `<span class="cmd-palette-item-icon">${window.ComponentSvg.getSvg(item.type)}</span>` : '';
      return `
        <div class="cmd-palette-item ${isActive ? 'active' : ''}" data-idx="${idx}" role="option" aria-selected="${isActive}">
          <div class="cmd-palette-item-left">
            ${iconSvg}
            <span class="cmd-palette-badge ${bClass}">${bLabel}</span>
            <span class="cmd-palette-item-title">${this._escHtml(item.title)}</span>
            ${item.subtitle ? `<span class="cmd-palette-item-subtitle">${this._escHtml(item.subtitle)}</span>` : ''}
          </div>
          ${item.shortcut ? `<span class="cmd-palette-shortcut"><kbd>${item.shortcut}</kbd></span>` : ''}
        </div>
      `;
    }).join('');

    results.querySelectorAll('.cmd-palette-item').forEach(el => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.dataset.idx, 10);
        const item = this._cmdPaletteFiltered[idx];
        if (item) this._executeCommand(item);
      });
      el.addEventListener('mouseenter', () => {
        this._cmdPaletteSelectedIdx = parseInt(el.dataset.idx, 10);
        this._updateCommandPaletteSelection();
      });
    });

    this._scrollCommandPaletteSelectionIntoView();
  }

  _updateCommandPaletteSelection() {
    const results = document.getElementById('cmd-palette-results');
    if (!results) return;
    results.querySelectorAll('.cmd-palette-item').forEach((el, idx) => {
      const isActive = idx === this._cmdPaletteSelectedIdx;
      el.classList.toggle('active', isActive);
      el.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    this._scrollCommandPaletteSelectionIntoView();
  }

  _scrollCommandPaletteSelectionIntoView() {
    const results = document.getElementById('cmd-palette-results');
    const active = results?.querySelector('.cmd-palette-item.active');
    if (active && results) {
      active.scrollIntoView({ block: 'nearest' });
    }
  }

  _executeCommand(item) {
    this._closeCommandPalette();
    try {
      if (typeof item.run === 'function') {
        item.run();
      }
    } catch (err) {
      console.error('[ArduSim] Command palette execute error:', err);
      this.showToast?.(`Error running command: ${err.message || err}`, 'error');
    }
  }

  /* ---------------------- ELECTRICAL RULE CHECK (ERC) ---------------------- */
  runPreRunERC(code = '') {
    if (!this.canvas || typeof this.canvas.runERC !== 'function') return null;
    const sketchCode = code || this.editor?.getValue?.() || '';
    const report = this.canvas.runERC(sketchCode);
    this._updateERCBadge(report);
    return report;
  }

  openERCCheck(isPreRun = false) {
    let code = '';
    try { code = this._getExecutionCode?.() || this.editor?.getValue?.() || ''; } catch { code = this.editor?.getValue?.() || ''; }
    const report = this.runPreRunERC(code);
    if (!report) return null;
    this._renderERCModal(report, isPreRun);
    if (document.getElementById('modal-erc')) {
      this._showModal('modal-erc');
    } else if (report.issues.length === 0) {
      this.showToast?.('ERC passed with 0 errors and 0 warnings', 'success');
    }
    return report;
  }

  _updateERCBadge(report) {
    const badge = document.getElementById('erc-badge');
    if (!badge || !report) return;
    badge.classList.remove('hidden', 'err', 'warn', 'ok');
    if (report.errorCount > 0) {
      badge.textContent = String(report.errorCount);
      badge.classList.add('err');
    } else if (report.warningCount > 0) {
      badge.textContent = String(report.warningCount);
      badge.classList.add('warn');
    } else {
      badge.textContent = '✓';
      badge.classList.add('ok');
    }
  }

  _renderERCModal(report, isPreRun = false) {
    this._ercPendingRun = !!isPreRun;
    const summaryEl = document.getElementById('erc-summary');
    const listEl = document.getElementById('erc-list');
    const runAnywayBtn = document.getElementById('btn-erc-run-anyway');
    const esc = (s) => String(s || '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

    if (runAnywayBtn) {
      runAnywayBtn.classList.toggle('hidden', !(isPreRun && report.errorCount > 0));
    }

    if (summaryEl) {
      if (report.issues.length === 0) {
        summaryEl.innerHTML = `<span class="erc-sev-badge info" style="background:rgba(34,197,94,0.2);color:#86efac;">PASS</span> <strong>All electrical rule checks passed!</strong> <span>0 errors · 0 warnings</span>`;
      } else {
        summaryEl.innerHTML = `${isPreRun ? '<strong>Pre-Run Check:</strong> ' : ''}<span class="erc-sev-badge error">${report.errorCount} Error(s)</span> <span class="erc-sev-badge warning">${report.warningCount} Warning(s)</span>`;
      }
    }

    if (listEl) {
      if (report.issues.length === 0) {
        listEl.innerHTML = `<div class="erc-item"><div class="erc-item-msg" style="margin:0;">No short circuits, voltage contentions, polarity faults, floating grounds, or unprotected LEDs were detected.</div></div>`;
      } else {
        listEl.innerHTML = report.issues.map((issue, idx) => `
          <div class="erc-item ${esc(issue.severity)}" data-erc-idx="${idx}">
            <div class="erc-item-head">
              <span class="erc-sev-badge ${esc(issue.severity)}">${esc(issue.severity)}</span>
              <span class="erc-item-title">${esc(issue.title)}</span>
            </div>
            <div class="erc-item-msg">${esc(issue.message)}</div>
            ${issue.fix ? `<div class="erc-fix-tip">Fix: ${esc(issue.fix)}</div>` : ''}
            <div class="erc-actions-row">
              <button type="button" class="erc-mini-btn" data-erc-locate="${idx}">Locate on Canvas</button>
              <button type="button" class="erc-mini-btn" data-erc-ai="${idx}">Ask AI</button>
            </div>
          </div>
        `).join('');

        listEl.querySelectorAll('[data-erc-locate]').forEach(btn => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-erc-locate'));
            const iss = report.issues[idx];
            if (iss) {
              this.canvas?.focusERCItem?.(iss);
              this._closeModal();
            }
          });
        });

        listEl.querySelectorAll('[data-erc-ai]').forEach(btn => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-erc-ai'));
            const iss = report.issues[idx];
            if (iss && window.AIManager) {
              this._closeModal();
              window.AIManager.open();
              const input = document.getElementById('ai-input');
              if (input) {
                input.value = `Fix this ERC ${iss.severity}: ${iss.title} — ${iss.message}`;
                input.focus();
              }
            }
          });
        });
      }
    }
  }

  /* ---------------------- HARDWARE BRIDGE & IDE EXPORT ---------------------- */
  openHardwareBridgeModal() {
    this._refreshHardwareBridgeUI();
    if (document.getElementById('modal-hardware-bridge')) {
      this._showModal('modal-hardware-bridge');
    }
  }

  async toggleWebSerialConnect() {
    const bridge = window.HardwareBridge;
    if (!bridge) return;
    if (bridge.isConnected) {
      await bridge.disconnect();
      this.serial?.log('[USB WebSerial] Disconnected from hardware board.', 'system');
      this.showToast?.('USB hardware disconnected', 'info');
      this._refreshHardwareBridgeUI();
      return;
    }
    if (!window.HardwareBridgeClass?.isSupported()) {
      this.showToast?.('WebSerial requires Chrome, Edge, or Opera on HTTPS / localhost.', 'warning');
      this.openHardwareBridgeModal();
      return;
    }
    try {
      const baudEl = document.getElementById('serial-baud');
      const baudRate = Number(baudEl?.value) || 115200;
      await bridge.connect({ baudRate });
      this.serial?.log(`[USB WebSerial] Connected at ${baudRate} baud (${bridge.mode} mode).`, 'success');
      this.showToast?.(`Connected to USB hardware (${baudRate} baud)`, 'success');
    } catch (err) {
      if (err?.name !== 'NotFoundError') {
        this.showToast?.(`WebSerial error: ${err?.message || err}`, 'error');
      }
    }
    this._refreshHardwareBridgeUI();
  }

  async resetWebSerialBoard() {
    const bridge = window.HardwareBridge;
    if (!bridge || !bridge.isConnected) return;
    const ok = await bridge.resetBoard();
    if (ok) {
      this.serial?.log('[USB WebSerial] Sent hardware reset pulse (DTR).', 'system');
      this.showToast?.('Sent board reset pulse', 'info');
    }
  }

  loadCompanionBridgeSketch() {
    const sketch = window.HardwareBridgeClass?.getCompanionSketch?.();
    if (!sketch) return;
    const files = this.editor?.getAllFiles?.() || {};
    const targetName = Object.keys(files).find(n => n.endsWith('.ino')) || 'sketch.ino';
    if (this.editor?.loadFiles) {
      this.editor.loadFiles({ ...files, [targetName]: sketch });
    }
    this._closeModal?.();
    this.showToast?.('Companion WebSerial Bridge sketch loaded into editor', 'success');
  }

  downloadArduinoIdePackage() {
    const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
    const board2Code = this._getBoard2Code();
    const circuitData = this._getProjectCircuit();
    const opts = {
      board2Code,
      boardType: this._getActiveBoardType?.(),
      includePlatformIO: document.getElementById('hw-pkg-pio')?.checked ?? true,
      includeReadme: document.getElementById('hw-pkg-readme')?.checked ?? true,
      includeBomCsv: document.getElementById('hw-pkg-csv')?.checked ?? true,
    };
    return window.StorageManager?.downloadArduinoIdePackage?.(files, circuitData, this._projectName, opts);
  }

  _refreshHardwareBridgeUI() {
    const bridge = window.HardwareBridge;
    const status = bridge?.getStatus?.() || { supported: false, isConnected: false, rxBytes: 0, txBytes: 0, mode: 'serial', baudRate: 115200 };

    const toolbarBtn = document.getElementById('btn-hw-connect');
    if (toolbarBtn) {
      toolbarBtn.classList.toggle('connected', !!status.isConnected);
      toolbarBtn.textContent = status.isConnected ? 'USB Connected' : 'Connect USB';
    }
    const modalConnBtn = document.getElementById('btn-modal-hw-connect');
    if (modalConnBtn) {
      modalConnBtn.textContent = status.isConnected ? 'Disconnect USB Board' : 'Connect USB Board';
      modalConnBtn.disabled = !status.supported && !status.isConnected;
    }
    const resetBtn = document.getElementById('btn-modal-hw-reset');
    if (resetBtn) resetBtn.disabled = !status.isConnected;
    const flashBtn = document.getElementById('btn-modal-hw-flash-hex');
    if (flashBtn) flashBtn.disabled = !status.isConnected;

    const statusEl = document.getElementById('hw-status-text');
    if (statusEl) {
      statusEl.textContent = status.isConnected ? `Connected (${status.baudRate} baud)` : (status.supported ? 'Disconnected' : 'Unsupported Browser');
    }
    const bytesEl = document.getElementById('hw-bytes-text');
    if (bytesEl) bytesEl.textContent = `${status.rxBytes} B / ${status.txBytes} B`;

    const modeEl = document.getElementById('hw-bridge-mode');
    if (modeEl && modeEl.value !== status.mode) modeEl.value = status.mode;

    const pkgPreview = document.getElementById('hw-pkg-preview');
    if (pkgPreview && window.StorageManager?.buildArduinoIdePackage) {
      const files = this.editor?.getAllFiles?.() || { [this._getDefaultSketchName()]: '' };
      const circuitData = this._getProjectCircuit();
      const pkg = window.StorageManager.buildArduinoIdePackage(files, circuitData, this._projectName, {
        board2Code: this._getBoard2Code(),
        boardType: this._getActiveBoardType?.(),
      });
      const libsText = pkg.libraries.length ? pkg.libraries.map(l => l.libManager).join(', ') : 'Core Arduino only';
      pkgPreview.innerHTML = `<div><strong>Folder:</strong> <code>${pkg.folderName}/</code> &nbsp; <strong>Board:</strong> ${pkg.boardSpec.name} (<code>${pkg.boardSpec.fqbn}</code>)</div><div><strong>Libraries:</strong> ${libsText}</div><div><strong>Hardware:</strong> ${pkg.bomCount} unique BOM line(s) · ${pkg.wireCount} wire connection(s) · Serial ${pkg.baudRate} baud</div>`;
    }
  }

  /* ---------------------- CUSTOM SUBCIRCUITS / BLACK-BOX MODULES ---------------------- */
  openCreateSubcircuitModal() {
    const mgr = window.SubcircuitManager;
    if (!mgr || !this.canvas) return;

    const selected = this.canvas.components.filter(c => c.selected);
    if (selected.length === 0 && this.canvas.selected) {
      this.canvas.selected.selected = true;
    }

    const analysis = mgr.analyzeSelection(this.canvas.components, this.canvas.wires);
    if (!analysis || analysis.components.length === 0) {
      this.showToast?.('Select components first (Shift+Click or Shift+Drag on canvas) to pack into a subcircuit', 'info');
      return;
    }

    this._pendingSubcircuitAnalysis = analysis;
    const nameInput = document.getElementById('subckt-name');
    const colorInput = document.getElementById('subckt-color');
    const summaryEl = document.getElementById('subckt-summary');
    const portsList = document.getElementById('subckt-ports-list');

    if (nameInput) nameInput.value = `Custom Module ${mgr.list().length + 1}`;
    if (colorInput) colorInput.value = '#0f766e';
    if (summaryEl) {
      summaryEl.innerHTML = `<strong>Selected:</strong> ${analysis.components.length} component(s), ${analysis.wires.length} internal wire(s), ${analysis.boundaryWires.length} boundary connection(s)`;
    }

    if (portsList) {
      const esc = (s) => String(s || '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
      if (analysis.candidatePorts.length === 0) {
        portsList.innerHTML = `<div class="hw-muted" style="margin:0;">No unconnected or boundary pins detected inside selection.</div>`;
      } else {
        portsList.innerHTML = analysis.candidatePorts.map((p, idx) => `
          <div class="subckt-port-row" data-port-idx="${idx}">
            <input type="checkbox" class="subckt-port-check" ${p.selected ? 'checked' : ''} />
            <input type="text" class="subckt-port-label" value="${esc(p.label)}" title="Exposed black-box pin label" />
            <select class="serial-select subckt-port-side">
              <option value="auto">Auto Side</option>
              <option value="left">Left Pin</option>
              <option value="right">Right Pin</option>
            </select>
            <span class="subckt-port-origin">${esc(p.compLabel)} : ${esc(p.pinLabel)}${p.isBoundary ? ' (wired)' : ''}</span>
          </div>
        `).join('');
      }
    }

    if (document.getElementById('modal-subcircuit')) {
      this._showModal('modal-subcircuit');
    }
  }

  _confirmCreateSubcircuit() {
    const analysis = this._pendingSubcircuitAnalysis;
    if (!analysis || !this.canvas) return;
    const name = document.getElementById('subckt-name')?.value?.trim() || 'Custom Module';
    const color = document.getElementById('subckt-color')?.value || '#0f766e';
    const portsList = document.getElementById('subckt-ports-list');
    const selectedPorts = [];

    if (portsList) {
      portsList.querySelectorAll('.subckt-port-row').forEach(row => {
        const checked = row.querySelector('.subckt-port-check')?.checked;
        if (!checked) return;
        const idx = Number(row.getAttribute('data-port-idx'));
        const orig = analysis.candidatePorts[idx];
        if (!orig) return;
        const customLabel = row.querySelector('.subckt-port-label')?.value?.trim() || orig.label;
        const side = row.querySelector('.subckt-port-side')?.value || 'auto';
        selectedPorts.push({
          ...orig,
          label: customLabel,
          id: customLabel,
          side: side === 'auto' ? undefined : side,
        });
      });
    }

    const res = this.canvas.packSelectionAsSubcircuit({ name, color, selectedPorts });
    this._pendingSubcircuitAnalysis = null;
    this._closeModal();
    if (res?.modDef) {
      this.showToast?.(`Created reusable subcircuit "${res.modDef.name}" — saved in Custom Modules!`, 'success');
    }
  }
}

window.App = new App();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => window.App.init());
} else {
  window.App.init();
}
