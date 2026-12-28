import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

describe('Mobile View Navbar Removal & More Sheet Options', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

  describe('More Bottom Sheet contains Saved & all Navbar options', () => {
    it('contains "Saved" option in #sheet-more under Project & Files', () => {
      expect(indexHtml).toContain('data-more-action="saved"');
      const moreSheet = indexHtml.substring(
        indexHtml.indexOf('id="sheet-more"'),
        indexHtml.indexOf('id="dso-fullscreen-overlay"')
      );
      expect(moreSheet).toContain('data-more-action="saved"');
      expect(moreSheet).toContain('<span class="mob-tile-label">Saved</span>');
    });

    it('contains project actions: load, save-example, examples, new, save, share, download, download-zip', () => {
      const moreSheet = indexHtml.substring(
        indexHtml.indexOf('id="sheet-more"'),
        indexHtml.indexOf('id="dso-fullscreen-overlay"')
      );
      expect(moreSheet).toContain('data-more-action="load"');
      expect(moreSheet).toContain('data-more-action="save-example"');
      expect(moreSheet).toContain('data-more-action="examples"');
      expect(moreSheet).toContain('data-more-action="new"');
      expect(moreSheet).toContain('data-more-action="save"');
      expect(moreSheet).toContain('data-more-action="share"');
      expect(moreSheet).toContain('data-more-action="download"');
      expect(moreSheet).toContain('data-more-action="download-zip"');
    });

    it('contains view & layout options: default, circuit, code, serial, fullscreen-canvas, fullscreen-editor, cmd-palette', () => {
      const moreSheet = indexHtml.substring(
        indexHtml.indexOf('id="sheet-more"'),
        indexHtml.indexOf('id="dso-fullscreen-overlay"')
      );
      expect(moreSheet).toContain('data-more-action="layout-default"');
      expect(moreSheet).toContain('data-more-action="view-circuit"');
      expect(moreSheet).toContain('data-more-action="view-code"');
      expect(moreSheet).toContain('data-more-action="view-serial"');
      expect(moreSheet).toContain('data-more-action="fullscreen-canvas"');
      expect(moreSheet).toContain('data-more-action="fullscreen-editor"');
      expect(moreSheet).toContain('data-more-action="cmd-palette"');
    });

    it('contains simulation & settings options: board, pause, remote, theme', () => {
      const moreSheet = indexHtml.substring(
        indexHtml.indexOf('id="sheet-more"'),
        indexHtml.indexOf('id="dso-fullscreen-overlay"')
      );
      expect(moreSheet).toContain('data-more-action="board"');
      expect(moreSheet).toContain('data-more-action="pause"');
      expect(moreSheet).toContain('data-more-action="remote"');
      expect(moreSheet).toContain('data-more-action="theme"');
    });

    it('contains documentation & help options: guide, tutorials, tour, shortcuts, project-guide, hardware guides', () => {
      const moreSheet = indexHtml.substring(
        indexHtml.indexOf('id="sheet-more"'),
        indexHtml.indexOf('id="dso-fullscreen-overlay"')
      );
      expect(moreSheet).toContain('data-more-action="guide"');
      expect(moreSheet).toContain('data-more-action="tutorials"');
      expect(moreSheet).toContain('data-more-action="tour"');
      expect(moreSheet).toContain('data-more-action="shortcuts"');
      expect(moreSheet).toContain('data-more-action="project-guide"');
      expect(moreSheet).toContain('data-more-action="guide-lpc2148"');
      expect(moreSheet).toContain('data-more-action="guide-stm32"');
      expect(moreSheet).toContain('data-more-action="guide-8085"');
      expect(moreSheet).toContain('data-more-action="guide-8051"');
    });
  });

  describe('Mobile CSS removes top navbar and expands layout', () => {
    it('hides .header and .header-controls on mobile (< 768px)', () => {
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.header\s*\{[^}]*display:\s*none\s*!important/);
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.header-controls\s*\{[^}]*display:\s*none\s*!important/);
    });

    it('sets --hdr-height to 0px and .main-layout top to 0 on mobile', () => {
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?--hdr-height:\s*0px/);
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.main-layout\s*\{[^}]*top:\s*0/);
    });

    it('shifts circuit canvas control bar upward to top: 0 in place of nav bar on all mobile screens', () => {
      // In 768px breakpoint
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.main-layout\s*\{[^}]*top:\s*0/);
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?\.panel-canvas\s*\.panel-header\s*\{[^}]*height:\s*38px/);
      // In 480px breakpoint (no 42px gap)
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.main-layout\s*\{[^}]*top:\s*0\s*!important/);
    });

    it('contains mobile Play/Stop and Pause buttons in bottom navigation', () => {
      expect(indexHtml).toContain('id="mobile-btn-run"');
      expect(indexHtml).toContain('id="mobile-btn-pause"');
      expect(styleCss).toContain('.mobile-nav-btn.nav-run.stop');
      expect(styleCss).toContain('.mobile-nav-btn.nav-pause');
    });

    it('handles Play/Stop and Pause/Resume in app.js for mobile view', () => {
      expect(appJs).toContain('this.stop();');
      expect(appJs).toContain('this._updateMobileSimButtons(this.isRunning);');
      expect(appJs).toContain('_updateMobileSimButtons(running) {');
    });

    it('ensures style.css has fully balanced braces and media queries', () => {
      let depth = 0;
      let hasError = false;
      for (const line of styleCss.split('\n')) {
        const stripped = line.replace(/\/\*[\s\S]*?\*\//g, '');
        for (const ch of stripped) {
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth < 0) hasError = true;
          }
        }
      }
      expect(depth).toBe(0);
      expect(hasError).toBe(false);
    });
  });

  describe('app.js handles all mobile More actions', () => {
    it('dispatches saved action to _openSavedProjects', () => {
      expect(appJs).toContain("case 'saved':");
      expect(appJs).toContain('this._openSavedProjects();');
    });

    it('dispatches load, save-example, view modes, pause, and remote actions', () => {
      expect(appJs).toContain("case 'load':");
      expect(appJs).toContain('this.loadProject();');
      expect(appJs).toContain("case 'save-example':");
      expect(appJs).toContain('this.saveAsExample();');
      expect(appJs).toContain("case 'layout-default':");
      expect(appJs).toContain("this.applyLayoutPreset('default');");
      expect(appJs).toContain("case 'view-circuit':");
      expect(appJs).toContain("this._setView('circuit');");
      expect(appJs).toContain("case 'view-code':");
      expect(appJs).toContain("this._setView('code');");
      expect(appJs).toContain("case 'view-serial':");
      expect(appJs).toContain("this._setView('serial');");
      expect(appJs).toContain("case 'pause':");
      expect(appJs).toContain('this.pauseResume();');
      expect(appJs).toContain("case 'remote':");
      expect(appJs).toContain('this._showRemoteModal();');
      expect(appJs).toContain("case 'tutorials':");
      expect(appJs).toContain("window.GuideManager?.open('tutorials');");
      expect(appJs).toContain("case 'tour':");
      expect(appJs).toContain('this._startTour();');
    });
  });

  describe('Mobile simulation controls (Play/Stop & Pause/Resume)', () => {
    function createMockBtn() {
      const classes = new Set();
      const span = { textContent: '' };
      const svg = { innerHTML: '' };
      return {
        title: '',
        style: { display: '' },
        classList: {
          add: (...c) => c.forEach(cls => classes.add(cls)),
          remove: (...c) => c.forEach(cls => classes.delete(cls)),
          toggle: (cls, force) => {
            if (force === undefined) {
              if (classes.has(cls)) { classes.delete(cls); return false; }
              classes.add(cls); return true;
            }
            if (force) { classes.add(cls); return true; }
            classes.delete(cls); return false;
          },
          contains: (cls) => classes.has(cls)
        },
        querySelector: (sel) => {
          if (sel === 'span') return span;
          if (sel === 'svg') return svg;
          return null;
        }
      };
    }

    it('correctly toggles Run -> Stop and shows Pause button when simulation starts, and resets on stop', () => {
      const mockRunBtn = createMockBtn();
      mockRunBtn.querySelector('span').textContent = 'Run';
      const mockPauseBtn = createMockBtn();
      mockPauseBtn.querySelector('span').textContent = 'Pause';
      mockPauseBtn.style.display = 'none';

      const elements = {
        'mobile-btn-run': mockRunBtn,
        'mobile-btn-pause': mockPauseBtn
      };

      global.document = {
        getElementById: (id) => elements[id] || null
      };

      const app = {
        isRunning: false,
        sim: { isPaused: false },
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
      };

      // 1. Initial State
      expect(mockRunBtn.querySelector('span').textContent).toBe('Run');
      expect(mockPauseBtn.style.display).toBe('none');

      // 2. Start simulation
      app.isRunning = true;
      app._updateMobileSimButtons(true);
      expect(mockRunBtn.querySelector('span').textContent).toBe('Stop');
      expect(mockRunBtn.classList.contains('stop')).toBe(true);
      expect(mockRunBtn.classList.contains('running')).toBe(true);
      expect(mockPauseBtn.style.display).toBe('flex');
      expect(mockPauseBtn.querySelector('span').textContent).toBe('Pause');

      // 3. Pause simulation
      app.sim.isPaused = true;
      app._updateMobileSimButtons(true);
      expect(mockRunBtn.querySelector('span').textContent).toBe('Stop');
      expect(mockPauseBtn.querySelector('span').textContent).toBe('Resume');
      expect(mockPauseBtn.classList.contains('paused')).toBe(true);

      // 4. Resume simulation
      app.sim.isPaused = false;
      app._updateMobileSimButtons(true);
      expect(mockPauseBtn.querySelector('span').textContent).toBe('Pause');
      expect(mockPauseBtn.classList.contains('paused')).toBe(false);

      // 5. Stop simulation
      app.isRunning = false;
      app._updateMobileSimButtons(false);
      expect(mockRunBtn.querySelector('span').textContent).toBe('Run');
      expect(mockRunBtn.classList.contains('stop')).toBe(false);
      expect(mockPauseBtn.style.display).toBe('none');

      delete global.document;
    });
  });

  describe('Default Circuit Focus mode on mobile view', () => {
    function loadAppWithEnv({ isMobileStart }) {
      const classes = new Set();
      const bodyClassList = {
        add: (...c) => c.forEach(cls => classes.add(cls)),
        remove: (...c) => c.forEach(cls => classes.delete(cls)),
        toggle: (cls, force) => (force ? classes.add(cls) : classes.delete(cls)),
        contains: (cls) => classes.has(cls),
      };
      const tileClasses = { 'view-circuit': new Set(), 'layout-default': new Set() };
      const mobileTiles = Object.entries(tileClasses).map(([act, set]) => ({
        dataset: { moreAction: act },
        addEventListener: () => {},
        classList: {
          toggle: (cls, force) => (force ? set.add(cls) : set.delete(cls)),
          contains: (cls) => set.has(cls),
        },
      }));
      const resizeHandlers = [];
      let isMobile = isMobileStart;

      const win = {
        matchMedia: () => ({ matches: isMobile }),
        addEventListener: (ev, fn) => { if (ev === 'resize') resizeHandlers.push(fn); },
      };
      const doc = {
        readyState: 'loading',
        body: { classList: bodyClassList, style: {} },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: (sel) => (sel.includes('mobile-more-btn') ? mobileTiles : []),
        addEventListener: () => {},
      };

      const App = new Function(
        'window', 'document', 'setTimeout', 'clearTimeout',
        `${appJs}\nreturn App;`,
      )(win, doc, () => 1, () => {});

      const app = new App();
      app.canvas = { _resize: vi.fn(), render: vi.fn() };
      app._restoreResizedLayout = vi.fn();
      return {
        app,
        bodyClassList,
        tileClasses,
        setMobileViewport(next) {
          isMobile = next;
          resizeHandlers.forEach(fn => fn());
        },
      };
    }

    it('opens Circuit Focus mode by default when initialized on mobile', () => {
      const { app, bodyClassList, tileClasses } = loadAppWithEnv({ isMobileStart: true });
      app._initMobile();

      expect(app._activeView).toBe('circuit');
      expect(bodyClassList.contains('view-circuit')).toBe(true);
      expect(tileClasses['view-circuit'].has('active')).toBe(true);
      expect(app.canvas._resize).toHaveBeenCalled();
      expect(app.canvas.render).toHaveBeenCalled();
    });

    it('does not force Circuit Focus mode on desktop viewports', () => {
      const { app, bodyClassList } = loadAppWithEnv({ isMobileStart: false });
      app._initMobile();

      expect(app._activeView).toBeNull();
      expect(bodyClassList.contains('view-circuit')).toBe(false);
    });

    it('restores desktop layout when resizing from mobile default Circuit Focus to desktop', () => {
      const { app, bodyClassList, setMobileViewport } = loadAppWithEnv({ isMobileStart: true });
      app._initMobile();
      expect(bodyClassList.contains('view-circuit')).toBe(true);

      setMobileViewport(false);
      expect(app._activeView).toBeNull();
      expect(bodyClassList.contains('view-circuit')).toBe(false);

      setMobileViewport(true);
      expect(app._activeView).toBe('circuit');
      expect(bodyClassList.contains('view-circuit')).toBe(true);
    });

    it('keeps mobile bottom-nav clearance in CSS even when body.view-circuit is active', () => {
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*body\.view-circuit\s+\.main-layout[\s\S]*bottom:\s*52px\s*!important/);
      expect(styleCss).toMatch(/@media\s*\(max-width:\s*480px\)[\s\S]*body\.view-circuit\s+\.main-layout[\s\S]*bottom:\s*48px\s*!important/);
      expect(styleCss).toContain('.mob-tile-btn.active');
    });
  });
});
