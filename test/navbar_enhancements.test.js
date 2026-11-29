import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import vm from 'vm';

const ROOT = path.resolve(__dirname, '..');

describe('Navbar Enhancements & Account Dropdown', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  const authJs = fs.readFileSync(path.join(ROOT, 'js', 'auth.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

  it('contains .header-left enclosing brand, project name, and command palette in index.html', () => {
    expect(indexHtml).toContain('class="header-left"');
    const headerLeftSlice = indexHtml.substring(
      indexHtml.indexOf('<div class="header-left">'),
      indexHtml.indexOf('<div class="header-controls">')
    );
    expect(headerLeftSlice).toContain('class="header-logo"');
    expect(headerLeftSlice).toContain('class="project-name-wrapper"');
    expect(headerLeftSlice).toContain('id="btn-hdr-cmd-palette"');
  });

  it('contains grouped controls (.hdr-group-sim, .hdr-group-nav, .hdr-group-tools, .hdr-auth)', () => {
    expect(indexHtml).toContain('class="hdr-group hdr-group-sim"');
    expect(indexHtml).toContain('class="hdr-group hdr-group-nav"');
    expect(indexHtml).toContain('class="hdr-group hdr-group-tools"');
    expect(indexHtml).toContain('class="hdr-auth"');

    // Simulation group contains Run, Pause, Settings
    const simGroupSlice = indexHtml.substring(
      indexHtml.indexOf('class="hdr-group hdr-group-sim"'),
      indexHtml.indexOf('class="hdr-group hdr-group-nav"')
    );
    expect(simGroupSlice).toContain('id="btn-run"');
    expect(simGroupSlice).toContain('id="btn-pause"');
    expect(simGroupSlice).toContain('id="dd-settings"');

    // Nav group contains Examples, File, View, Help
    const navGroupSlice = indexHtml.substring(
      indexHtml.indexOf('class="hdr-group hdr-group-nav"'),
      indexHtml.indexOf('class="hdr-group hdr-group-tools"')
    );
    expect(navGroupSlice).toContain('id="btn-examples"');
    expect(navGroupSlice).toContain('id="dd-file"');
    expect(navGroupSlice).toContain('id="dd-view"');
    expect(navGroupSlice).toContain('id="dd-help"');

    // Tools group contains Remote & Theme
    const toolsGroupSlice = indexHtml.substring(
      indexHtml.indexOf('class="hdr-group hdr-group-tools"'),
      indexHtml.indexOf('class="hdr-auth"')
    );
    expect(toolsGroupSlice).toContain('id="btn-remote"');
    expect(toolsGroupSlice).toContain('id="btn-theme"');

    // Auth group is at the far right and contains user dropdown & account menu
    const authGroupSlice = indexHtml.substring(indexHtml.indexOf('class="hdr-auth"'));
    expect(authGroupSlice).toContain('id="btn-auth-open"');
    expect(authGroupSlice).toContain('id="dd-user"');
    expect(authGroupSlice).toContain('id="btn-user-profile"');
    expect(authGroupSlice).toContain('id="user-menu"');
  });

  it('has .hdr-dropdown-right and .hdr-dropdown-trigger on the user account dropdown elements', () => {
    expect(indexHtml).toMatch(/<div[^>]*class="[^"]*hdr-dropdown-right[^"]*"[^>]*id="dd-user"|<div[^>]*id="dd-user"[^>]*class="[^"]*hdr-dropdown-right/);
    expect(indexHtml).toMatch(/<button[^>]*class="[^"]*hdr-dropdown-trigger[^"]*"[^>]*id="btn-user-profile"|<button[^>]*id="btn-user-profile"[^>]*class="[^"]*hdr-dropdown-trigger/);
  });

  it('defines layout styling for header-left, hdr-groups, and user account dropdown in style.css', () => {
    expect(styleCss).toContain('.header-left');
    expect(styleCss).toContain('.hdr-group');
    expect(styleCss).toContain('.hdr-group-sim');
    expect(styleCss).toContain('.hdr-group-nav');
    expect(styleCss).toContain('.hdr-group-tools');
    expect(styleCss).toContain('.hdr-user-dropdown');
    expect(styleCss).toContain('#user-menu');
  });

  it('positions user dropdown menu directly below the user button in auth.js', () => {
    // Verify auth.js calculates bottom and right for the user dropdown menu
    expect(authJs).toContain('rect.bottom + 6');
    expect(authJs).toContain('window.innerWidth - rect.right');
    expect(authJs).toContain('menu.style.top');
    expect(authJs).toContain('menu.style.right');
    expect(authJs).toContain('menu.style.left');

    // Emulate DOM interaction in VM context
    const elementStore = {};
    function createElement(id, tagName = 'div', classes = []) {
      const classList = new Set(classes);
      const listeners = {};
      const el = {
        id,
        tagName,
        classList: {
          add: (c) => classList.add(c),
          remove: (c) => classList.delete(c),
          contains: (c) => classList.has(c),
          toggle: (c, force) => {
            if (force !== undefined) {
              if (force) classList.add(c); else classList.delete(c);
              return force;
            }
            if (classList.has(c)) { classList.delete(c); return false; }
            classList.add(c); return true;
          }
        },
        style: {},
        attributes: {},
        setAttribute: (k, v) => { el.attributes[k] = v; },
        getAttribute: (k) => el.attributes[k],
        addEventListener: (event, handler) => {
          listeners[event] = listeners[event] || [];
          listeners[event].push(handler);
        },
        dispatchEvent: (event) => {
          (listeners[event.type] || []).forEach(fn => fn(event));
        },
        getBoundingClientRect: () => ({
          top: 10,
          bottom: 38,
          left: 900,
          right: 990,
          width: 90,
          height: 28
        }),
        querySelector: (sel) => {
          if (sel === '.hdr-dropdown-menu') return elementStore['user-menu'];
          if (sel.includes('hdr-dropdown-trigger')) return elementStore['btn-user-profile'];
          return null;
        },
        contains: (target) => target === el || target === elementStore['user-menu'] || target === elementStore['btn-user-profile']
      };
      elementStore[id] = el;
      return el;
    }

    const docListeners = {};
    const winListeners = {};
    const mockDoc = {
      readyState: 'loading',
      getElementById: (id) => elementStore[id] || null,
      querySelectorAll: (sel) => {
        if (sel.includes('.hdr-dropdown.open')) {
          return elementStore['dd-user']?.classList.contains('open') ? [elementStore['dd-user']] : [];
        }
        return [];
      },
      addEventListener: (event, handler) => {
        docListeners[event] = docListeners[event] || [];
        docListeners[event].push(handler);
      }
    };
    const storageMap = {};
    const mockLocalStorage = {
      getItem: (k) => storageMap[k] ?? null,
      setItem: (k, v) => { storageMap[k] = String(v); },
      removeItem: (k) => { delete storageMap[k]; }
    };
    const mockWin = {
      innerWidth: 1024,
      innerHeight: 768,
      localStorage: mockLocalStorage,
      addEventListener: (event, handler) => {
        winListeners[event] = winListeners[event] || [];
        winListeners[event].push(handler);
      }
    };

    createElement('btn-auth-open', 'button', ['hdr-btn', 'hdr-btn-primary']);
    createElement('dd-user', 'div', ['hdr-dropdown', 'hdr-dropdown-right', 'hdr-user-dropdown']);
    createElement('btn-user-profile', 'button', ['hdr-btn', 'hdr-user-btn', 'hdr-dropdown-trigger']);
    createElement('user-menu', 'div', ['hdr-dropdown-menu', 'hdr-dropdown-menu-right']);

    const sandbox = {
      window: mockWin,
      document: mockDoc,
      localStorage: mockLocalStorage,
      console: { log: () => {}, error: () => {}, warn: () => {} },
      setTimeout,
      clearTimeout
    };
    vm.createContext(sandbox);

    vm.runInContext(authJs, sandbox);
    const AuthManager = sandbox.window.AuthManager;
    AuthManager.init();

    const btnProfile = elementStore['btn-user-profile'];
    const ddUser = elementStore['dd-user'];
    const userMenu = elementStore['user-menu'];

    // Dropdown initially closed
    expect(ddUser.classList.contains('open')).toBe(false);

    // Click profile button to open dropdown
    let stopped = false;
    btnProfile.dispatchEvent({ type: 'click', stopPropagation: () => { stopped = true; } });

    expect(stopped).toBe(true);
    expect(ddUser.classList.contains('open')).toBe(true);
    expect(btnProfile.attributes['aria-expanded']).toBe('true');
    // Positioned below profile button: rect.bottom + 6 = 38 + 6 = 44px
    expect(userMenu.style.top).toBe('44px');
    // Right aligned: 1024 - 990 = 34px
    expect(userMenu.style.right).toBe('34px');
    expect(userMenu.style.left).toBe('auto');

    // Click outside to close
    (docListeners['click'] || []).forEach(fn => fn({ target: { id: 'other-element' } }));
    expect(ddUser.classList.contains('open')).toBe(false);
    expect(btnProfile.attributes['aria-expanded']).toBe('false');
    expect(userMenu.style.top).toBe('');
    expect(userMenu.style.right).toBe('');
  });

  it('excludes #dd-user from app.js generic dropdown trigger binding', () => {
    expect(appJs).toContain('.hdr-dropdown:not(#dd-user)');
  });
});
