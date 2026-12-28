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
