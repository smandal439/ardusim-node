/* -------------------------------------------------------
   storage.js — Save / Load / Share / Auto-save
   ------------------------------------------------------- */

'use strict';

const StorageManager = {
  VERSION: '2.0',
  LS_KEY: 'ardusim_project',
  LS_SETTINGS_KEY: 'ardusim_settings',
  LS_SAVED_KEY: 'ardusim_saved_projects',

  _lastSavedAt: null,
  _isDirty: false,

  _getDefaultSketchFilename() {
    try {
      const settings = JSON.parse(localStorage.getItem(this.LS_SETTINGS_KEY) || '{}');
      const board = settings.board || 'arduino_uno';
      if (board === 'intel_8085') return 'sketch.asm';
      if (board === 'intel_8051') {
        try {
          const proj = JSON.parse(localStorage.getItem(this.LS_KEY) || '{}');
          const files = proj.files || {};
          const c = files['sketch.c']?.content || '';
          const a = files['sketch.asm']?.content || '';
          if (window.Intel8051C && window.Intel8051C.sniff(c)) return 'sketch.c';
          if (window.Intel8051C && window.Intel8051C.sniff(a)) return 'sketch.c';
        } catch (e2) { /* ignore */ }
        return 'sketch.asm';
      }
      if (board === 'stm32f746_disco' || board === 'lpc2148') return 'sketch.c';
      try {
        const proj = JSON.parse(localStorage.getItem(this.LS_KEY) || '{}');
        if (proj.files && (proj.files['main.py'] || proj.files['sketch.py'])) return 'main.py';
      } catch (e3) { /* ignore */ }
    } catch (e) { /* ignore */ }
    return 'sketch.ino';
  },

  /* ── Mark project as dirty (unsaved) ── */
  markDirty() {
    this._isDirty = true;
    this._updateDirtyIndicator();
  },

  markClean() {
    this._isDirty = false;
    this._updateDirtyIndicator();
  },

  isDirty() {
    return this._isDirty;
  },

  _updateDirtyIndicator() {
    const dot = document.getElementById('unsaved-dot');
    if (dot) dot.classList.toggle('hidden', !this._isDirty);
  },

  /* ── Version migration ── */
  _migrateProject(project) {
    if (!project || typeof project !== 'object') return null;
    if (!project.circuit || typeof project.circuit !== 'object') project.circuit = { components: [], wires: [] };
    if (!Array.isArray(project.circuit.components)) project.circuit.components = [];
    if (!Array.isArray(project.circuit.wires)) project.circuit.wires = [];
    if (typeof project.name !== 'string' || !project.name.trim()) project.name = 'Untitled Project';

    // v1.0/v1.1 → v2.0: migrate single code string to files dict
    if (!project.files || typeof project.files !== 'object' || Object.keys(project.files).length === 0) {
      const code = typeof project.code === 'string' ? project.code : '';
      project.files = { [this._getDefaultSketchFilename()]: code };
      delete project.code;
    }

    project.version = this.VERSION;
    return project;
  },

  /* ── Save project to the Saved Projects library ── */
  saveToLibrary(files, circuitData, projectName = 'Untitled Project', board2Code = '') {
    const projects = this.getSavedProjects();
    const project = {
      id:       this._genId(),
      version:  this.VERSION,
      savedAt:  new Date().toISOString(),
      name:     projectName,
      files:    files || { [this._getDefaultSketchFilename()]: '' },
      circuit:  circuitData,
      board2Code,
    };
    // Re-saving keeps the original id (upsert by project name)
    const idx = projects.findIndex(p => p.name === projectName);
    if (idx >= 0) { project.id = projects[idx].id; projects.splice(idx, 1); }
    projects.unshift(project);
    try {
      this._setSavedProjects(projects);
      this._lastSavedAt = Date.now();
      this.markClean();
      this.showToast(`"${projectName}" saved to Saved Projects`, 'success');
      this._pushToServer(project);

      // Cloud Sync (Firebase Firestore)
      if (window.AuthManager && window.AuthManager.getCurrentUser() && !window.AuthManager.isDemoMode()) {
        window.AuthManager.saveUserProject(project).then((ok) => {
          if (ok) {
            project.isCloud = true;
            this._setSavedProjects(projects);
            const u = window.AuthManager.getCurrentUser();
            this.showToast(`☁️ Synced to Google/Firebase Cloud (${u.email || 'Account'})`, 'success');
            const autoEl = document.getElementById('autosave-status');
            if (autoEl) autoEl.textContent = '☁️ Synced to Cloud';
            if (window.app?._renderSavedProjects) {
              window.app._renderSavedProjects();
            }
          }
        });
      }

      return project;
    } catch (e) {
      this.showToast('Save failed: ' + e.message, 'error');
      return null;
    }
  },

  _getSavedProjectsKey() {
    const user = window.AuthManager?.getCurrentUser?.();
    if (user && user.uid) {
      return `ardusim_saved_projects_${user.uid}`;
    }
    return this.LS_SAVED_KEY;
  },

  getSavedProjects() {
    const key = this._getSavedProjectsKey();
    try {
      const data = localStorage.getItem(key);
      if (data) return JSON.parse(data);
      // Fallback for legacy storage
      if (key === this.LS_SAVED_KEY) {
        return JSON.parse(localStorage.getItem(this.LS_SAVED_KEY) || '[]');
      }
      return [];
    } catch (e) {
      return [];
    }
  },

  _setSavedProjects(projects) {
    const key = this._getSavedProjectsKey();
    try {
      localStorage.setItem(key, JSON.stringify(projects));
    } catch (e) {
      console.warn('Failed to save to localStorage:', e);
    }
  },

  deleteSavedProject(id) {
    const projects = this.getSavedProjects().filter(p => p.id !== id);
    try {
      this._setSavedProjects(projects);
      this.showToast('Project deleted', 'success');
      this._deleteOnServer(id); // fire-and-forget
      if (window.AuthManager && window.AuthManager.getCurrentUser() && !window.AuthManager.isDemoMode()) {
        window.AuthManager.deleteUserProject(id);
      }
      return true;
    } catch (e) { return false; }
  },

  /* ── Cloud Sync (Firebase Firestore) ── */
  async syncWithCloud() {
    if (!window.AuthManager || !window.AuthManager.getCurrentUser() || window.AuthManager.isDemoMode()) {
      return;
    }
    try {
      const cloudProjs = await window.AuthManager.fetchUserProjects();
      const local = this.getSavedProjects();
      const merged = [];
      const seen = new Set();

      for (const cp of (cloudProjs || [])) {
        seen.add(cp.id);
        merged.push(Object.assign({}, cp, { isCloud: true }));
      }

      for (const lp of local) {
        if (!seen.has(lp.id)) {
          // If project was previously synced to cloud (isCloud: true), but is no longer in Firestore,
          // it was deleted from another device — avoid resurrecting it.
          if (!lp.isCloud) {
            seen.add(lp.id);
            lp.isCloud = true;
            merged.push(lp);
            window.AuthManager.saveUserProject(lp).catch(() => {});
          }
        }
      }

      this._setSavedProjects(merged);
      if (window.app?._renderSavedProjects) {
        window.app._renderSavedProjects();
      }
    } catch (e) {
      /* non-blocking cloud sync */
    }
  },

  _genId() {
    return 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  },

  /* ── Backend sync (Node server) ── */
  async _serverAvailable() {
    try {
      return !!(window.ArduSimApi && await window.ArduSimApi.isAvailable());
    } catch (e) { return false; }
  },

  async _pushToServer(project) {
    // If user is authenticated with Firebase, projects belong to their private Firestore, NOT unauthenticated shared server.js
    if (window.AuthManager && window.AuthManager.getCurrentUser() && !window.AuthManager.isDemoMode()) {
      return;
    }
    try {
      if (await this._serverAvailable()) await window.ArduSimApi.saveProject(project);
    } catch (e) { /* offline / server down — local copy is kept */ }
  },

  async _deleteOnServer(id) {
    // If user is authenticated with Firebase, don't delete from unauthenticated shared server.js
    if (window.AuthManager && window.AuthManager.getCurrentUser() && !window.AuthManager.isDemoMode()) {
      return;
    }
    try {
      if (await this._serverAvailable()) await window.ArduSimApi.deleteProject(id);
    } catch (e) { /* ignore */ }
  },

  /* Pull server projects into localStorage, then push any local-only ones up.
     Returns { merged, pushed } so the caller can show a status toast. */
  async syncFromServer() {
    if (window.AuthManager && window.AuthManager.getCurrentUser() && !window.AuthManager.isDemoMode()) {
      return this.syncWithCloud();
    }
    try {
      if (!(await this._serverAvailable())) return { merged: 0, pushed: 0 };
      const data = await window.ArduSimApi.listProjects();
      const serverProjects = Array.isArray(data) ? data : (data.projects || []);
      const local = this.getSavedProjects();
      const serverIds = new Set();

      for (const sp of serverProjects) {
        const mig = this._migrateProject(sp);
        if (!mig || !mig.id) continue;
        serverIds.add(mig.id);
        const idx = local.findIndex(l => l.id === mig.id);
        if (idx >= 0) {
          // Never let a server copy with empty code/files clobber a local copy that has code.
          // (Older server rows stored only `code`, which could be empty after a files-only save.)
          const hasContent = (p) => !!(p && p.files && Object.values(p.files).some(c => typeof c === 'string' && c.trim()));
          if (!hasContent(mig) && hasContent(local[idx])) {
            mig.files = local[idx].files;
          }
          local[idx] = mig;
        } else {
          local.unshift(mig);
        }
      }

      localStorage.setItem(this.LS_SAVED_KEY, JSON.stringify(local));

      let pushed = 0;
      for (const lp of local) {
        if (!serverIds.has(lp.id)) {
          try { await window.ArduSimApi.saveProject(lp); pushed++; } catch (e) { /* ignore */ }
        }
      }
      return { merged: serverProjects.length, pushed };
    } catch (e) {
      return { merged: 0, pushed: 0 };
    }
  },

  /* ── Download project as JSON file ── */
  downloadProject(files, circuitData, projectName = 'ArduSim Project', board2Code = '') {
    const project = {
      version:  this.VERSION,
      savedAt:  new Date().toISOString(),
      name:     projectName,
      files:    files || { [this._getDefaultSketchFilename()]: '' },
      circuit:  circuitData,
    };
    if (board2Code) project.board2Code = board2Code;
    const json = JSON.stringify(project, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    const safeName = projectName.replace(/[^a-z0-9_\-]/gi, '_').toLowerCase();
    a.download = `${safeName}_${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this._lastSavedAt = Date.now();
    this.markClean();
    this.showToast('Project downloaded!', 'success');
  },

  /* -------------------------------------------------------
     Minimal ZIP file generator (STORE + DEFLATE via pako)
     ------------------------------------------------------- */
  _createZipBlob(files) {
    // files: Array<{ name: string, data: string }>
    // Returns a Blob of a valid ZIP file (STORE method, no compression)
    const encoder = new TextEncoder();
    const parts = [];
    const centralDir = [];
    let offset = 0;

    for (const file of files) {
      const nameBytes = encoder.encode(file.name);
      const dataBytes = encoder.encode(file.data);
      const crc = this._crc32(dataBytes);

      // Local file header (30 + nameLen)
      const local = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(local);
      lv.setUint32(0, 0x04034b50, true);   // signature
      lv.setUint16(4, 20, true);            // version needed
      lv.setUint16(6, 0, true);             // flags
      lv.setUint16(8, 0, true);             // compression: STORE
      lv.setUint16(10, 0, true);            // mod time
      lv.setUint16(12, 0, true);            // mod date
      lv.setUint32(14, crc, true);          // crc32
      lv.setUint32(18, dataBytes.length, true); // compressed size
      lv.setUint32(22, dataBytes.length, true); // uncompressed size
      lv.setUint16(26, nameBytes.length, true); // name length
      lv.setUint16(28, 0, true);            // extra length
      new Uint8Array(local).set(nameBytes, 30);

      parts.push(new Uint8Array(local), dataBytes);

      // Central directory entry (46 + nameLen)
      const cd = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(cd);
      cv.setUint32(0, 0x02014b50, true);    // signature
      cv.setUint16(4, 20, true);             // version made by
      cv.setUint16(6, 20, true);             // version needed
      cv.setUint16(8, 0, true);              // flags
      cv.setUint16(10, 0, true);             // compression: STORE
      cv.setUint16(12, 0, true);             // mod time
      cv.setUint16(14, 0, true);             // mod date
      cv.setUint32(16, crc, true);           // crc32
      cv.setUint32(20, dataBytes.length, true); // compressed size
      cv.setUint32(24, dataBytes.length, true); // uncompressed size
      cv.setUint16(28, nameBytes.length, true); // name length
      cv.setUint16(30, 0, true);             // extra length
      cv.setUint16(32, 0, true);             // comment length
      cv.setUint16(34, 0, true);             // disk number start
      cv.setUint16(36, 0, true);             // internal attrs
      cv.setUint32(38, 0, true);             // external attrs
      cv.setUint32(42, offset, true);        // local header offset
      new Uint8Array(cd).set(nameBytes, 46);

      centralDir.push(new Uint8Array(cd));
      offset += 30 + nameBytes.length + dataBytes.length;
    }

    const cdOffset = offset;
    let cdSize = 0;
    for (const cd of centralDir) { parts.push(cd); cdSize += cd.length; }

    // End of central directory (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);       // signature
    ev.setUint16(4, 0, true);                 // disk number
    ev.setUint16(6, 0, true);                 // disk with CD
    ev.setUint16(8, files.length, true);      // entries on this disk
    ev.setUint16(10, files.length, true);     // total entries
    ev.setUint32(12, cdSize, true);           // CD size
    ev.setUint32(16, cdOffset, true);         // CD offset
    ev.setUint16(20, 0, true);                // comment length
    parts.push(new Uint8Array(eocd));

    return new Blob(parts, { type: 'application/zip' });
  },

  _crc32(bytes) {
    if (!this._crcTable) {
      this._crcTable = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        this._crcTable[i] = c;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = this._crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  },

  /* ── Build rich Arduino IDE & PlatformIO export package ── */
  buildArduinoIdePackage(files, circuitData, projectName = 'ArduSim Project', opts = {}) {
    const folderName = projectName.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_').replace(/^_|_$/g, '') || 'ArduSim_Project';
    const allFiles = files || { [this._getDefaultSketchFilename()]: '' };
    const board2Code = opts.board2Code || '';
    const components = Array.isArray(circuitData?.components) ? circuitData.components : [];
    const wires = Array.isArray(circuitData?.wires) ? circuitData.wires : [];

    // Detect active target board from circuit or settings
    let boardType = opts.boardType || null;
    if (!boardType && components.length > 0 && window.HardwareBridgeClass) {
      const boardPriority = ['arduino_uno', 'arduino_nano', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'pico2w', 'teensy41', 'stm32f746_disco', 'industrial_plc'];
      const found = components.find(c => boardPriority.includes(c.type));
      if (found) boardType = found.type;
    }
    if (!boardType) {
      try { boardType = JSON.parse(localStorage.getItem(this.LS_SETTINGS_KEY) || '{}').board || 'arduino_uno'; } catch (_) { boardType = 'arduino_uno'; }
    }

    const Bridge = window.HardwareBridgeClass;
    const boardSpec = Bridge?.getBoardSpec ? Bridge.getBoardSpec(boardType) : {
      name: 'Arduino Uno (ATmega328P)', fqbn: 'arduino:avr:uno', pioPlatform: 'atmelavr', pioBoard: 'uno', pioEnv: 'uno', framework: 'arduino', voltage: '5V', defaultBaud: 115200,
    };
    const libraries = Bridge?.detectLibraries ? Bridge.detectLibraries(allFiles) : [];
    const baudRate = Bridge?.detectSerialBaud ? Bridge.detectSerialBaud(allFiles, boardSpec.defaultBaud) : (boardSpec.defaultBaud || 115200);

    const inoEntries = Object.entries(allFiles).filter(([n]) => n.endsWith('.ino'));
    const mainInoName = inoEntries.length > 0 ? inoEntries[0][0] : null;
    const zipFiles = [];

    for (const [name, content] of Object.entries(allFiles)) {
      const zipName = (name === mainInoName) ? `${folderName}.ino` : name;
      zipFiles.push({ name: `${folderName}/${zipName}`, data: content || '' });
    }
    if (!mainInoName) {
      zipFiles.push({ name: `${folderName}/${folderName}.ino`, data: 'void setup() {\n}\n\nvoid loop() {\n}\n' });
    }

    if (board2Code && board2Code.trim()) {
      zipFiles.push({ name: `${folderName}/Secondary_Board/Secondary_Board.ino`, data: board2Code });
    }

    // PlatformIO configuration
    if (opts.includePlatformIO !== false) {
      const libLines = libraries.length > 0
        ? `lib_deps =\n${libraries.map(l => `    ${l.pio}`).join('\n')}\n`
        : '';
      const pioIni = `; Generated by ArduSim for VS Code / PlatformIO\n[env:${boardSpec.pioEnv}]\nplatform = ${boardSpec.pioPlatform}\nboard = ${boardSpec.pioBoard}\nframework = ${boardSpec.framework}\nmonitor_speed = ${baudRate}\n${libLines}`;
      zipFiles.push({ name: `${folderName}/platformio.ini`, data: pioIni });
    }

    // Group components into Bill of Materials
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
    const compById = new Map(components.map(c => [c.id, c]));
    const bomGroups = new Map();
    for (const inst of components) {
      const def = defs[inst.type];
      const title = def?.name || inst.type;
      const specParts = [];
      if (inst.props?.value !== undefined && inst.type === 'resistor') specParts.push(`${inst.props.value}${inst.props.unit || 'Ω'}`);
      if (inst.props?.voltage !== undefined) specParts.push(`${inst.props.voltage}V`);
      if (inst.props?.colorName) specParts.push(inst.props.colorName);
      if (inst.props?.label) specParts.push(`"${inst.props.label}"`);
      const spec = specParts.join(', ');
      const k = `${inst.type}::${spec}`;
      if (!bomGroups.has(k)) bomGroups.set(k, { title, spec: spec || '-', count: 0, ids: [] });
      const entry = bomGroups.get(k);
      entry.count++;
      entry.ids.push(inst.id);
    }

    const fmtEndpoint = (ep) => {
      const comp = compById.get(ep?.instId);
      const label = comp?.props?.label || defs[comp?.type]?.name || ep?.instId || '?';
      return `${label} (${ep?.pinId || '?'})`;
    };

    if (opts.includeReadme !== false) {
      const libSection = libraries.length > 0
        ? libraries.map(l => `- **${l.libManager}** (\`#include <${l.header}>\`)`).join('\n')
        : '- Core Arduino standard libraries only';
      const bomRows = bomGroups.size > 0
        ? Array.from(bomGroups.values()).map(b => `| ${b.count} | ${b.title} | ${b.spec} | ${b.ids.join(', ')} |`).join('\n')
        : '| 0 | No components placed | - | - |';
      const wireRows = wires.length > 0
        ? wires.map((w, idx) => `| ${idx + 1} | ${fmtEndpoint(w.from)} | ${fmtEndpoint(w.to)} | ${w.color || 'auto'} |`).join('\n')
        : '| - | No wires connected | - | - |';

      const readme = `# ${projectName}

Generated by **ArduSim** as a ready-to-upload Arduino IDE & PlatformIO project package.

## Target Hardware
- **Board:** ${boardSpec.name} (${boardSpec.voltage})
- **Arduino FQBN:** \`${boardSpec.fqbn}\`
- **Serial Baud Rate:** \`${baudRate}\`

## Required Libraries
Install via **Arduino IDE -> Tools -> Manage Libraries**:
${libSection}

## Bill of Materials (${components.length} component${components.length !== 1 ? 's' : ''})
| Qty | Component | Spec / Value | Reference IDs |
|---:|---|---|---|
${bomRows}

## Pin Wiring Guide (${wires.length} wire${wires.length !== 1 ? 's' : ''})
| # | From | To | Color |
|---:|---|---|---|
${wireRows}

## Quick CLI Upload (\`arduino-cli\`)
\`\`\`bash
arduino-cli compile --fqbn ${boardSpec.fqbn} ./${folderName}
arduino-cli upload -p COM3 --fqbn ${boardSpec.fqbn} ./${folderName}
\`\`\`
`;
      zipFiles.push({ name: `${folderName}/README.md`, data: readme });
    }

    if (opts.includeBomCsv !== false) {
      const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = ['Section,Item,Detail,PinOrQty,ColorOrValue'];
      for (const b of bomGroups.values()) {
        lines.push(['BOM', b.title, b.ids.join(' '), b.count, b.spec].map(csvEsc).join(','));
      }
      for (const w of wires) {
        lines.push(['WIRE', fmtEndpoint(w.from), fmtEndpoint(w.to), 1, w.color || 'auto'].map(csvEsc).join(','));
      }
      zipFiles.push({ name: `${folderName}/WIRING_BOM.csv`, data: lines.join('\n') });
    }

    // ArduSim project metadata (Arduino IDE ignores .json files)
    const project = {
      version: this.VERSION,
      savedAt: new Date().toISOString(),
      name: projectName,
      circuit: circuitData,
    };
    if (board2Code) project.board2Code = board2Code;
    zipFiles.push({ name: `${folderName}/project.json`, data: JSON.stringify(project, null, 2) });

    return { folderName, boardSpec, libraries, baudRate, bomCount: bomGroups.size, wireCount: wires.length, zipFiles };
  },

  async downloadArduinoIdePackage(files, circuitData, projectName = 'ArduSim Project', opts = {}) {
    try {
      const pkg = this.buildArduinoIdePackage(files, circuitData, projectName, opts);
      const blob = this._createZipBlob(pkg.zipFiles);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pkg.folderName}_ArduinoIDE.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this._lastSavedAt = Date.now();
      this.markClean();
      this.showToast(`Arduino IDE package exported (${pkg.zipFiles.length} files)!`, 'success');
      return pkg;
    } catch (err) {
      console.error('[StorageManager] Arduino IDE package export failed:', err);
      this.showToast('Arduino IDE export failed: ' + err.message, 'error');
      return null;
    }
  },

  /* ── Download project as ZIP file (Arduino IDE compatible) ── */
  async downloadProjectZip(files, circuitData, projectName = 'ArduSim Project', board2Code = '') {
    try {
      const pkg = this.buildArduinoIdePackage(files, circuitData, projectName, { board2Code });
      const blob = this._createZipBlob(pkg.zipFiles);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pkg.folderName}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this._lastSavedAt = Date.now();
      this.markClean();
      this.showToast('Arduino IDE + PlatformIO ZIP exported!', 'success');
    } catch (err) {
      console.error('[StorageManager] ZIP export failed:', err);
      this.showToast('ZIP export failed: ' + err.message, 'error');
    }
  },

  downloadExample(files, circuitData, name, description, tags, board2Code = '') {
    const id = name.toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'custom_example';
    const example = {
      id,
      name,
      icon: '🔧',
      desc: description || `A custom ${name} circuit example.`,
      tags: String(tags || '').split(',').map(tag => tag.trim()).filter(Boolean),
      circuit: circuitData,
      files: files || { [this._getDefaultSketchFilename()]: '' },
    };
    if (board2Code) example.board2Code = board2Code;
    const json = JSON.stringify(example, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.showToast(`Example JSON downloaded: ${id}.json`, 'success');
  },

  /* ── Load project from file ── */
  loadFromFile(callback) {
    const input = document.getElementById('file-input');
    if (!input) return;
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const raw = JSON.parse(ev.target.result);
          const project = this._migrateProject(raw);
          if (!project) throw new Error('Invalid project file');
          callback(project);
          this._lastSavedAt = Date.now();
          this.markClean();
          this.showToast(`"${project.name}" loaded!`, 'success');
        } catch (err) {
          this.showToast('Failed to load project: ' + err.message, 'error');
        }
      };
      reader.onerror = () => this.showToast('Could not read file', 'error');
      reader.readAsText(file);
      input.value = '';
    };
    input.click();
  },

  /* ── Save to localStorage (auto-save) ── */
  autoSave(files, circuitData, projectName = 'Untitled Project', board2Code = '') {
    try {
      const project = {
        version:   this.VERSION,
        files:     files || { [this._getDefaultSketchFilename()]: '' },
        circuit:   circuitData,
        name:      projectName,
        savedAt:   Date.now(),
      };
      if (board2Code) project.board2Code = board2Code;
      const json = JSON.stringify(project);
      localStorage.setItem(this.LS_KEY, json);
      this._lastSavedAt = Date.now();
      this.markClean();
      this._updateAutoSaveStatus();
    } catch (e) {
      if (e.name === 'QuotaExceededError' || e.code === 22) {
        this.showToast('Auto-save failed: browser storage is full. Please save your project to a file.', 'error');
      }
      // Silently ignore other errors
    }
  },

  _updateAutoSaveStatus() {
    const el = document.getElementById('autosave-status');
    if (!el || !this._lastSavedAt) return;
    const d = new Date(this._lastSavedAt);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    el.textContent = `Auto-saved ${hh}:${mm}:${ss}`;
    el.title = `Last auto-saved at ${d.toLocaleString()}`;
  },

  /* ── Load from localStorage ── */
  autoLoad() {
    try {
      const raw = localStorage.getItem(this.LS_KEY);
      if (!raw) return null;
      const project = JSON.parse(raw);
      const migrated = this._migrateProject(project);
      if (migrated && project.savedAt) {
        this._lastSavedAt = project.savedAt;
        this._updateAutoSaveStatus();
      }
      return migrated;
    } catch (e) { return null; }
  },

  /* ── Share via URL ── */
  shareUrl(files, circuitData, board2Code = '') {
    try {
      const data = JSON.stringify({ files, circuit: circuitData, board2Code: board2Code || undefined });
      // Use btoa with URI encoding for unicode safety
      const compressed = btoa(unescape(encodeURIComponent(data)));
      const url = `${window.location.origin}${window.location.pathname}?project=${compressed}`;
      if (url.length > 8000) {
        this.showToast('Project too large to share via URL. Please use the Save file option.', 'warn');
        return;
      }
      if (navigator.clipboard) {
        navigator.clipboard.writeText(url)
          .then(() => this.showToast('Share URL copied to clipboard!', 'success'))
          .catch(() => this._fallbackCopy(url));
      } else {
        this._fallbackCopy(url);
      }
    } catch (e) {
      this.showToast('Failed to generate share URL', 'error');
    }
  },

  /* ── Load from URL ── */
  loadFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const encoded = params.get('project');
    if (!encoded) return null;
    try {
      const raw = decodeURIComponent(escape(atob(encoded)));
      const project = JSON.parse(raw);
      return this._migrateProject(project);
    } catch (e) { return null; }
  },

  /* ── Save settings ── */
  saveSettings(settings) {
    try {
      localStorage.setItem(this.LS_SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {}
  },

  /* ── Load settings ── */
  loadSettings() {
    try {
      const raw = localStorage.getItem(this.LS_SETTINGS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  },

  _fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    this.showToast('Share URL copied!', 'success');
  },

  showToast(msg, type = 'info') {
    if (window.App) window.App.showToast(msg, type);
  },
};

window.StorageManager = StorageManager;
