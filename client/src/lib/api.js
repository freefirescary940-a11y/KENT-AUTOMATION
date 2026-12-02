export async function apiCall(method, url, body, token, onUnauth) {
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && onUnauth) onUnauth();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export function fileUrl(name, token) {
  return `/api/files/${encodeURIComponent(name)}?t=${encodeURIComponent(token || '')}`;
}

export const DRAFT_KEY = 'kent_report_draft';
export function saveDraftLocal(data) {
  try {
    if (data && (data.cn || data.cid || data.cp || data.ca || data.notes || data.other || data.disc || Object.keys(data.qty || {}).length)) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ts: Date.now(), data }));
    } else {
      localStorage.removeItem(DRAFT_KEY);
    }
  } catch (e) {}
}
export function loadDraftLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    return raw?.data || null;
  } catch (e) { return null; }
}
export function clearDraftLocal() {
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
}
