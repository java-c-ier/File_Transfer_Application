function API_BASE() {
  return window.APP_CONFIG?.appBaseUrl ||
    import.meta.env.VITE_APP_BASE_URL ||
    '';
}

// Auth is cookie-based (httpOnly). No token is stored in JS or localStorage.

// ---------------------------------------------------------------------------
// Live updates (Server-Sent Events)
// ---------------------------------------------------------------------------
export function subscribeToChanges(onChange) {
  const es = new EventSource(`${API_BASE()}/api/events`, { withCredentials: true });
  es.addEventListener('change', onChange);
  return es;
}

// ---------------------------------------------------------------------------
// Auth — two-step OTP flow
// ---------------------------------------------------------------------------

export async function requestOtp(identifier) {
  const res = await fetch(`${API_BASE()}/api/auth/login/request-otp`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier }),
  });
  return res.json();
}

export async function verifyOtp(identifier, otp) {
  const res = await fetch(`${API_BASE()}/api/auth/login/verify-otp`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, otp }),
  });
  return toLoginResult(await res.json(), 'Invalid OTP');
}

function toLoginResult(data, fallbackError) {
  if (data.success) return {
    success:   true,
    username:  data.username,
    role:      data.role,
    firstName: data.firstName || '',
    lastName:  data.lastName  || '',
    email:     data.email     || '',
  };
  return { success: false, error: data.error || fallbackError };
}

export async function fetchMe() {
  const res = await fetch(`${API_BASE()}/api/auth/me`, { credentials: 'include' });
  if (res.status === 401) throw new Error('Unauthorized');
  return res.json();
}

export async function logout() {
  await fetch(`${API_BASE()}/api/auth/logout`, { method: 'POST', credentials: 'include' });
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function updateProfile(newUsername, newEmail, firstName, lastName) {
  const res = await fetch(`${API_BASE()}/api/user/profile`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newUsername, newEmail, firstName, lastName }),
  });
  return res.json();
}

// ---------------------------------------------------------------------------
// Admin users
// ---------------------------------------------------------------------------

export async function fetchAdminUsers() {
  const res = await fetch(`${API_BASE()}/api/admin/users`, { credentials: 'include' });
  return res.json();
}

export async function createAdminUser(username, email, role, firstName, lastName) {
  const res = await fetch(`${API_BASE()}/api/admin/users`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, role, firstName, lastName }),
  });
  return res.json();
}

export async function updateAdminUser(oldUsername, newEmail, role, firstName, lastName, status) {
  const res = await fetch(`${API_BASE()}/api/admin/users`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldUsername, newUsername: oldUsername, newEmail, role, firstName, lastName, status }),
  });
  return res.json();
}

export async function fetchAdminSettings() {
  const res = await fetch(`${API_BASE()}/api/admin/settings`, { credentials: 'include' });
  return res.json();
}

export async function updateAdminSettings(maxFileSizeMb) {
  const res = await fetch(`${API_BASE()}/api/admin/settings`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ maxFileSizeMb }),
  });
  return res.json();
}

export async function deleteAdminUser(username) {
  const res = await fetch(
    `${API_BASE()}/api/admin/users?username=${encodeURIComponent(username)}`,
    { method: 'DELETE', credentials: 'include' }
  );
  return res.json();
}
// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export async function fetchFiles(path = '', limit = 100, offset = 0) {
  const params = new URLSearchParams({ path, limit, offset });
  const res = await fetch(`${API_BASE()}/api/files?${params}`, { credentials: 'include' });
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  return res.json();
}

// Admin only: keep a file or folder past the retention period (or stop keeping it).
export async function setKeep(path, keep) {
  const res = await fetch(`${API_BASE()}/api/admin/retention/keep`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, keep }),
  });
  return res.json();
}

export async function previewFile(path) {
  const res = await fetch(`${API_BASE()}/api/preview?path=${encodeURIComponent(path)}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const contentType = res.headers.get('Content-Type') || 'application/octet-stream';
  const blob = await res.blob();
  return { blob, contentType };
}

export async function fetchStats() {
  const res = await fetch(`${API_BASE()}/api/stats`, { credentials: 'include' });
  return res.json();
}

export async function createFolder(name, parentPath) {
  const res = await fetch(`${API_BASE()}/api/folder`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentPath }),
  });
  return res.json();
}

export async function deleteItem(filePath) {
  const res = await fetch(
    `${API_BASE()}/api/files?path=${encodeURIComponent(filePath)}`,
    { method: 'DELETE', credentials: 'include' }
  );
  return res.json();
}

export async function renameItem(oldPath, newName) {
  const res = await fetch(`${API_BASE()}/api/files`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPath, newName }),
  });
  return res.json();
}

// ---------------------------------------------------------------------------
// File sharing (public — no auth required for info/download)
// ---------------------------------------------------------------------------

export async function createShare(filePath) {
  const res = await fetch(`${API_BASE()}/api/share`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath }),
  });
  return res.json();
}

export async function fetchShareInfo(id) {
  const res = await fetch(`${API_BASE()}/api/share/${encodeURIComponent(id)}`);
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

// Tells the page whether the token would work, without using it up.
export async function checkShare(id, token) {
  const res = await fetch(
    `${API_BASE()}/api/share/${encodeURIComponent(id)}/check?token=${encodeURIComponent(token)}`
  );
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// Hands the download to the browser, which starts saving at once instead of after the whole
// file has been read into memory. Uses the token, so call checkShare first.
export function startShareDownload(id, token) {
  const a = document.createElement('a');
  a.href = `${API_BASE()}/api/share/${encodeURIComponent(id)}/download?token=${encodeURIComponent(token)}`;
  a.rel  = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------------------------------------------------------------------------
// Text note
// ---------------------------------------------------------------------------

export async function fetchText() {
  const res = await fetch(`${API_BASE()}/api/text`, { credentials: 'include' });
  return res.json();
}

export async function saveText(text) {
  const res = await fetch(`${API_BASE()}/api/text`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return res.json();
}
