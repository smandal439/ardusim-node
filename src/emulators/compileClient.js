/**
 * Browser client for the Node.js firmware compilation service (/api/compile).
 */

export async function getCompileStatus() {
  try {
    const res = await fetch('/api/compile/status');
    if (!res.ok) return { available: false, error: `HTTP ${res.status}` };
    return await res.json();
  } catch (err) {
    return { available: false, error: err?.message || 'Compile service unreachable' };
  }
}

export async function warmupCompile({ board, fqbn } = {}) {
  try {
    const res = await fetch('/api/compile/warmup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board, fqbn }),
    });
    if (!res.ok) return { ok: false, httpStatus: res.status };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

export async function compileViaServer({ board, fqbn, code, files }) {
  const res = await fetch('/api/compile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ board, fqbn, code, files }),
  });

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Invalid compile response (HTTP ${res.status})`);
  }

  return {
    httpStatus: res.status,
    ...data,
  };
}

async function requestJson(url, options) {
  const res = await fetch(url, options);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Invalid server response (HTTP ${res.status})`);
  }
  return { httpStatus: res.status, ...data };
}

export async function getInstalledLibraries() {
  return requestJson('/api/compile/libs');
}

export async function searchLibraries(query) {
  const q = encodeURIComponent(String(query || '').trim());
  return requestJson(`/api/compile/libs/search?q=${q}`);
}

export async function installLibrary(name, version) {
  return requestJson('/api/compile/libs/install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, version }),
  });
}

export async function uninstallLibrary(name) {
  return requestJson('/api/compile/libs/uninstall', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
}
