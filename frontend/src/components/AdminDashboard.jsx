import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchAdminUsers, createAdminUser, updateAdminUser, deleteAdminUser, fetchAdminSettings, updateAdminSettings, logout } from '../api';
import { formatSize } from '../utils';
import ThemeToggle from './ThemeToggle';
import './AdminDashboard.css';

const LIMIT_STEP_MB = 1024;   // the +/- buttons move by 1 GB
const HOLD_DELAY_MS = 400;    // how long a press lasts before it starts repeating
const HOLD_REPEAT_MS = 90;    // then one step per tick until release

function CustomSelect({ value, onChange, options }) {
  const [open, setOpen]       = useState(false);
  const [closing, setClosing] = useState(false);
  const ref = useRef(null);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => { setOpen(false); setClosing(false); }, 140);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, close]);

  const selected = options.find(o => o.value === value);

  return (
    <div className={`csel${open ? ' csel--open' : ''}`} ref={ref}>
      <button
        type="button"
        className="csel__trigger"
        onClick={() => open ? close() : setOpen(true)}
      >
        {selected?.dot && <span className="csel__dot" style={{ background: selected.dot }} />}
        <span className="csel__label">{selected?.label || value}</span>
        <span className="material-icons-round csel__chevron">expand_more</span>
      </button>
      {open && (
        <div className={`csel__menu${closing ? ' csel__menu--closing' : ''}`}>
          {options.map(opt => (
            <button
              key={opt.value}
              type="button"
              className={`csel__option${opt.value === value ? ' csel__option--selected' : ''}`}
              onClick={() => { onChange(opt.value); close(); }}
            >
              {opt.dot && <span className="csel__dot" style={{ background: opt.dot }} />}
              <span>{opt.label}</span>
              {opt.value === value && <span className="material-icons-round csel__check">check</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


// A +/- button: one step on press, then repeats after a short delay until released.
// onStep(direction) returns false once the value can go no further, which ends the hold.
function StepButton({ direction, label, icon, onStep, disabled }) {
  const timers = useRef(null);
  const onStepRef = useRef(onStep);
  useEffect(() => { onStepRef.current = onStep; }, [onStep]);

  const stop = useCallback(() => {
    if (!timers.current) return;
    clearTimeout(timers.current.delay);
    clearInterval(timers.current.repeat);
    timers.current = null;
  }, []);
  useEffect(() => stop, [stop]); // never leave a timer running after leaving the page

  const start = (e) => {
    if (e.button !== 0) return;
    stop();
    if (!onStepRef.current(direction)) return;
    const t = { delay: null, repeat: null };
    timers.current = t;
    t.delay = setTimeout(() => {
      t.repeat = setInterval(() => { if (!onStepRef.current(direction)) stop(); }, HOLD_REPEAT_MS);
    }, HOLD_DELAY_MS);
  };

  return (
    <button
      type="button" className="limit-step" aria-label={label} title={label} disabled={disabled}
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      // The click that follows a press has detail > 0 and the press already stepped; keyboard
      // activation has detail 0 and still works, and holding Enter repeats natively.
      onClick={(e) => { if (e.detail === 0) onStep(direction); }}
      onContextMenu={(e) => e.preventDefault()} // a long press on a phone would otherwise open a menu
    >
      <span className="material-icons-round">{icon}</span>
    </button>
  );
}

export default function AdminDashboard({ onNavigate, sessionInfo, setSessionInfo, onLogout, showToast }) {
  const [profileOpen, setProfileOpen]   = useState(false);
  const [profileClosing, setProfileClosing] = useState(false);
  const profileRef                      = useRef(null);

  const closeProfile = useCallback(() => {
    setProfileClosing(true);
    setTimeout(() => { setProfileOpen(false); setProfileClosing(false); }, 140);
  }, []);
  const [users, setUsers]               = useState([]);
  const [loading, setLoading]           = useState(true);
  const [showModal, setShowModal]       = useState(false);
  const [isClosingModal, setIsClosingModal] = useState(false);
  const [deleteData, setDeleteData]     = useState(null);
  const [isClosingDelete, setIsClosingDelete] = useState(false);
  const [editMode, setEditMode]         = useState(null); // null = create, string = username being edited

  const emptyForm = { firstName: '', lastName: '', username: '', email: '', role: 'USER', status: 'ACTIVE' };
  const [form, setForm] = useState(emptyForm);

  const [filter, setFilter] = useState({ query: '', role: '', status: '' });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminUsers();
      setUsers(data.users || []);
    } catch {
      showToast('Failed to load users', 'error');
    } finally { setLoading(false); }
  }, [showToast]);

  // First load. `loading` already starts true, so nothing needs setting before the request.
  useEffect(() => {
    let cancelled = false;
    fetchAdminUsers()
      .then(data => { if (!cancelled) setUsers(data.users || []); })
      .catch(() => { if (!cancelled) showToast('Failed to load users', 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [showToast]);

  // Upload limit: `saved` is what the server enforces, the input holds the unsaved edit.
  const [limit, setLimit]           = useState(null); // { saved, min, max } in MB
  const [limitInput, setLimitInput] = useState('');
  const [savingLimit, setSavingLimit] = useState(false);
  const [available, setAvailable]   = useState(-1);   // free MB on the server's upload disk, -1 = unknown
  const [limitError, setLimitError]   = useState('');  // the server's reason for refusing a save

  useEffect(() => {
    fetchAdminSettings()
      .then(s => {
        setLimit({ saved: s.maxFileSizeMb, min: s.minAllowedFileSizeMb, max: s.maxAllowedFileSizeMb });
        setLimitInput(String(s.maxFileSizeMb));
        setAvailable(s.availableMb ?? -1);
      })
      .catch(() => showToast('Failed to load the upload limit', 'error'));
  }, [showToast]);

  const draft      = limitInput.trim() === '' ? NaN : Number(limitInput);
  const draftValid = limit && Number.isInteger(draft) && draft >= limit.min && draft <= limit.max;
  const draftDirty = draftValid && draft !== limit.saved;
  const overSpace  = draftValid && available >= 0 && draft > available;

  // Mirrors the field so a held button, ticking between renders, always steps from the latest value.
  const limitInputRef = useRef('');
  useEffect(() => { limitInputRef.current = limitInput; }, [limitInput]);

  // Returns false when the value could not move (already at a bound), which ends a press-and-hold.
  const stepLimit = (direction) => {
    const current = limitInputRef.current.trim() === '' ? NaN : Number(limitInputRef.current);
    const base = Number.isInteger(current) && current >= limit.min && current <= limit.max ? current : limit.saved;
    const next = String(Math.min(limit.max, Math.max(limit.min, base + direction * LIMIT_STEP_MB)));
    const moved = next !== limitInputRef.current;
    limitInputRef.current = next;
    setLimitInput(next);
    setLimitError('');
    return moved;
  };

  const saveLimit = async (e) => {
    e.preventDefault();
    if (!draftDirty) return;
    setSavingLimit(true);
    try {
      const res = await updateAdminSettings(draft);
      if (typeof res.availableMb === 'number') setAvailable(res.availableMb); // a refusal reports the current free space too
      if (res.error) { setLimitError(res.error); showToast(res.error, 'error'); return; }
      setLimitError('');
      setLimit(l => ({ ...l, saved: res.maxFileSizeMb }));
      setLimitInput(String(res.maxFileSizeMb));
      showToast(`Upload limit set to ${formatSize(res.maxFileSizeMb * 1024 * 1024)}`, 'success');
    } catch { showToast('Failed to save the upload limit', 'error'); }
    finally { setSavingLimit(false); }
  };

  useEffect(() => {
    if (!profileOpen) return;
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) closeProfile();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [profileOpen, closeProfile]);

  const openCreate = () => {
    setEditMode(null);
    setForm(emptyForm);
    setShowModal(true);
  };

  const openEdit = (u) => {
    setEditMode(u.username);
    setForm({
      firstName: u.firstName || '',
      lastName:  u.lastName  || '',
      username:  u.username,
      email:     u.email     || '',
      role:      u.role      || 'USER',
      status:    u.status    || 'ACTIVE',
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setIsClosingModal(true);
    setTimeout(() => { setShowModal(false); setIsClosingModal(false); }, 200);
  };

  const closeDeleteModal = () => {
    setIsClosingDelete(true);
    setTimeout(() => { setDeleteData(null); setIsClosingDelete(false); }, 200);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editMode) {
        const res = await updateAdminUser(editMode, form.email, form.role, form.firstName, form.lastName, form.status);
        if (res.error) { showToast(res.error, 'error'); return; }
        if (editMode === sessionInfo.username) setSessionInfo({ ...sessionInfo, role: form.role });
        showToast(`User ${editMode} updated`, 'success');
      } else {
        const res = await createAdminUser(form.username, form.email, form.role, form.firstName, form.lastName);
        if (res.error) { showToast(res.error, 'error'); return; }
        showToast(`User ${form.username} created`, 'success');
      }
      closeModal(); loadUsers();
    } catch { showToast('Failed to save user', 'error'); }
  };

  const handleDeleteSubmit = async (e) => {
    e.preventDefault();
    if (!deleteData) return;
    try {
      const res = await deleteAdminUser(deleteData.name);
      if (res.error) { showToast(res.error, 'error'); return; }
      showToast('User deleted', 'success');
      closeDeleteModal(); loadUsers();
    } catch { showToast('Failed to delete user', 'error'); }
  };

  const statusBadge = (s) => {
    const active = s !== 'INACTIVE';
    return (
      <span style={{
        background: active ? 'var(--success-bg)' : 'var(--danger-bg)',
        color:      active ? 'var(--success-text)' : 'var(--danger-text)',
        padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-sm)',
        fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.03em',
      }}>{active ? 'ACTIVE' : 'INACTIVE'}</span>
    );
  };

  const roleBadge = (role) => (
    <span style={{
      background: role === 'ADMIN' ? 'var(--accent)' : 'var(--hover)',
      color:      role === 'ADMIN' ? 'var(--on-accent)' : 'var(--text-secondary)',
      padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-sm)',
      fontSize: '0.75rem', fontWeight: 700,
    }}>{role}</span>
  );

  return (
    <div className="app-screen">
      <header className="app-header">
        <div className="header-left">
          <button className="btn btn-ghost" onClick={() => onNavigate('files')}>
            <span className="material-icons-round">arrow_back</span>
          </button>
          <img src={`${import.meta.env.BASE_URL}logo-mark.svg`} alt="" className="logo-icon-sm" />
          <h1>User Management</h1>
        </div>
        <div className="header-right">
          <ThemeToggle />
          <div className="profile-wrapper" ref={profileRef}>
            <button
              className={`profile-avatar-btn${profileOpen ? ' active' : ''}`}
              onClick={() => profileOpen ? closeProfile() : setProfileOpen(true)}
              title="Account"
            >
              <span className="profile-initials">
                {[sessionInfo?.firstName, sessionInfo?.lastName]
                  .filter(Boolean).map(n => n[0].toUpperCase()).join('') ||
                  (sessionInfo?.username?.[0]?.toUpperCase() || '?')}
              </span>
            </button>
            {profileOpen && (
              <div className={`profile-dropdown${profileClosing ? ' closing' : ''}`}>
                <div className="profile-dropdown-info">
                  <div className="profile-dropdown-name">
                    {[sessionInfo?.firstName, sessionInfo?.lastName].filter(Boolean).join(' ') || sessionInfo?.username}
                  </div>
                  <div className="profile-dropdown-email">{sessionInfo?.email || ''}</div>
                  <span className={`profile-dropdown-role${sessionInfo?.role === 'ADMIN' ? ' admin' : ''}`}>
                    {sessionInfo?.role}
                  </span>
                </div>
                <div className="profile-dropdown-divider" />
                <button className="profile-dropdown-action profile-dropdown-logout" onClick={() => { closeProfile(); setTimeout(async () => { await logout(); onLogout(); }, 140); }}>
                  <span className="material-icons-round">logout</span>
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div style={{ maxWidth: '960px', margin: '2rem auto', padding: '0 1rem' }}>
        {limit && (
          <form className="limit-card" onSubmit={saveLimit}>
            <div className="limit-text">
              <h2>Maximum upload size</h2>
              <p>The largest single file anyone can upload. It applies from the next upload, no restart needed.</p>
              {available >= 0 && (
                <p className={`limit-free${overSpace ? ' limit-free--warn' : ''}`}>
                  Free disk space on the server: <strong>{formatSize(available * 1024 * 1024)}</strong>
                  {overSpace && ' — less than this limit, so saving will be refused'}
                </p>
              )}
            </div>
            <div className="limit-controls">
              <div className={`limit-stepper${limitInput !== '' && !draftValid ? ' limit-stepper--invalid' : ''}`}>
                <StepButton
                  direction={-1} label="Decrease by 1 GB" icon="remove" onStep={stepLimit}
                  disabled={savingLimit || (draftValid ? draft : limit.saved) <= limit.min}
                />
                <input
                  type="number" className="limit-input" inputMode="numeric"
                  aria-label="Maximum upload size in megabytes" aria-invalid={limitInput !== '' && !draftValid}
                  min={limit.min} max={limit.max} step="1"
                  value={limitInput} onChange={e => { setLimitInput(e.target.value); setLimitError(''); }} disabled={savingLimit}
                />
                <span className="limit-unit">MB</span>
                <StepButton
                  direction={1} label="Increase by 1 GB" icon="add" onStep={stepLimit}
                  disabled={savingLimit || (draftValid ? draft : limit.saved) >= limit.max}
                />
              </div>
              <span className="limit-hint">{draftValid ? `= ${formatSize(draft * 1024 * 1024)}` : ''}</span>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!draftDirty || savingLimit}>
                {savingLimit ? 'Saving…' : 'Save'}
              </button>
            </div>
            {limitInput !== '' && !draftValid ? (
              <p className="limit-error">Enter a whole number of MB between {limit.min} and {limit.max.toLocaleString()}.</p>
            ) : limitError && (
              <p className="limit-error" role="alert">{limitError}</p>
            )}
          </form>
        )}

        <div className="admin-bar">
          <h2>System Users</h2>
          <button className="btn btn-primary" onClick={openCreate}>
            <span className="material-icons-round">person_add</span> Add User
          </button>
        </div>

        {/* Filter bar */}
        <div className="admin-filter-bar">
          <div className="admin-filter-search">
            <span className="material-icons-round admin-filter-icon">search</span>
            <input
              type="text"
              className="admin-filter-input"
              placeholder="Search by username or email…"
              value={filter.query}
              onChange={e => setFilter(f => ({ ...f, query: e.target.value }))}
            />
            {filter.query && (
              <button className="admin-filter-clear" onClick={() => setFilter(f => ({ ...f, query: '' }))}>
                <span className="material-icons-round">close</span>
              </button>
            )}
          </div>
          <CustomSelect
            value={filter.role}
            onChange={v => setFilter(f => ({ ...f, role: v }))}
            options={[
              { value: '', label: 'All Roles' },
              { value: 'ADMIN', label: 'Admin', dot: 'var(--accent)' },
              { value: 'USER',  label: 'User',  dot: 'var(--text-muted)' },
            ]}
          />
          <CustomSelect
            value={filter.status}
            onChange={v => setFilter(f => ({ ...f, status: v }))}
            options={[
              { value: '',         label: 'All Statuses' },
              { value: 'ACTIVE',   label: 'Active',   dot: 'var(--success)' },
              { value: 'INACTIVE', label: 'Inactive', dot: 'var(--danger)' },
            ]}
          />
          {(() => {
            const active = !!(filter.query || filter.role || filter.status);
            return (
              <button
                className={`btn btn-ghost btn-sm admin-filter-clear-btn${active ? '' : ' admin-filter-clear-btn--disabled'}`}
                onClick={() => active && setFilter({ query: '', role: '', status: '' })}
                aria-label="Clear filters" title="Clear filters"
              >
                <span className="material-icons-round">filter_alt_off</span>
                <span className="admin-filter-clear-text">Clear</span>
              </button>
            );
          })()}
        </div>

        {loading ? <p style={{ color: 'var(--text-secondary)', padding: '2rem 0' }}>Loading...</p> : (() => {
          const q = filter.query.toLowerCase();
          const filtered = users.filter(u =>
            (!q || u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)) &&
            (!filter.role   || u.role   === filter.role) &&
            (!filter.status || u.status === filter.status)
          );
          return (
          <>
          <div className="user-table-wrap" style={{ background: 'var(--card-bg, var(--bg-card))', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse', textAlign: 'left', color: 'var(--text)' }}>
              <thead style={{ borderBottom: '1px solid var(--border)' }}>
                <tr>
                  <th style={{ padding: '0.875rem 1rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Name</th>
                  <th style={{ padding: '0.875rem 1rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Username</th>
                  <th style={{ padding: '0.875rem 1rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Email</th>
                  <th style={{ padding: '0.875rem 1rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Role</th>
                  <th style={{ padding: '0.875rem 1rem', fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.875rem 1rem', textAlign: 'right' }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No users match the filter.</td></tr>
                )}
                {filtered.map(u => (
                  <tr key={u.username} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.875rem 1rem', fontWeight: 500 }}>
                      {[u.firstName, u.lastName].filter(Boolean).join(' ') || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: 'var(--text-secondary)', fontSize: '0.9rem', fontFamily: 'monospace' }}>{u.username}</td>
                    <td style={{ padding: '0.875rem 1rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{u.email}</td>
                    <td style={{ padding: '0.875rem 1rem' }}>{roleBadge(u.role)}</td>
                    <td style={{ padding: '0.875rem 1rem' }}>{statusBadge(u.status)}</td>
                    <td style={{ padding: '0.875rem 1rem', whiteSpace: 'nowrap', width: '80px' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '4px' }}>
                        <button className="btn btn-ghost btn-xs" onClick={() => openEdit(u)} title="Edit">
                          <span className="material-icons-round">edit</span>
                        </button>
                        <div style={{ width: 28 }}>
                          {u.username !== sessionInfo.username && (
                            <button className="btn btn-ghost btn-xs" onClick={() => setDeleteData({ name: u.username })} title="Delete">
                              <span className="material-icons-round" style={{ color: 'var(--danger)' }}>delete_outline</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phones: one card per user, so role, status and the buttons are not off screen. */}
          <div className="user-cards">
            {filtered.length === 0 && <p className="user-cards__empty">No users match the filter.</p>}
            {filtered.map(u => (
              <div className="user-card" key={u.username}>
                <div className="user-card__top">
                  <span className="user-card__name">
                    {[u.firstName, u.lastName].filter(Boolean).join(' ') || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </span>
                  {statusBadge(u.status)}
                </div>
                <p className="user-card__username">{u.username}</p>
                <p className="user-card__email">{u.email}</p>
                <div className="user-card__bottom">
                  {roleBadge(u.role)}
                  <div className="user-card__actions">
                    <button className="user-card__btn" onClick={() => openEdit(u)} aria-label={`Edit ${u.username}`} title="Edit">
                      <span className="material-icons-round">edit</span>
                    </button>
                    {u.username !== sessionInfo.username && (
                      <button className="user-card__btn user-card__btn--danger" onClick={() => setDeleteData({ name: u.username })} aria-label={`Delete ${u.username}`} title="Delete">
                        <span className="material-icons-round">delete_outline</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          </>
          );
        })()}
      </div>

      {/* Create / Edit modal */}
      {showModal && (
        <div className={`modal-overlay ${isClosingModal ? 'closing' : ''}`}>
          <div className="modal-content" style={{ maxWidth: '460px', width: '100%' }}>
            <h3 style={{ marginBottom: '1.25rem' }}>{editMode ? `Edit — ${editMode}` : 'New User'}</h3>
            <form onSubmit={handleSave} autoComplete="off">

              {/* Name row */}
              <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>First Name</label>
                  <input type="text" value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} autoComplete="off" className="admin-input" autoFocus />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Last Name</label>
                  <input type="text" value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} autoComplete="off" className="admin-input" />
                </div>
              </div>

              {/* Username — editable only on create */}
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Username {editMode && <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>(cannot be changed)</span>}
                </label>
                {editMode ? (
                  <input type="text" value={form.username} readOnly className="admin-input admin-input--readonly" tabIndex={-1} />
                ) : (
                  <input type="text" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} required autoComplete="off" className="admin-input" />
                )}
              </div>

              {/* Email */}
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Email</label>
                <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required autoComplete="off" className="admin-input" />
              </div>

              {/* Role + Status side by side */}
              <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Role</label>
                  <CustomSelect
                    value={form.role}
                    onChange={v => setForm({ ...form, role: v })}
                    options={[
                      { value: 'ADMIN', label: 'Admin', dot: 'var(--accent)' },
                      { value: 'USER',  label: 'User',  dot: 'var(--text-muted)' },
                    ]}
                  />
                </div>
                {editMode && (
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Status</label>
                    <CustomSelect
                      value={form.status}
                      onChange={v => setForm({ ...form, status: v })}
                      options={[
                        { value: 'ACTIVE',   label: 'Active',   dot: 'var(--success)' },
                        { value: 'INACTIVE', label: 'Inactive', dot: 'var(--danger)' },
                      ]}
                    />
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button type="button" className="btn-cancel" style={{ flex: 1, justifyContent: 'center' }} onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                  {editMode ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete modal */}
      {deleteData && (
        <div className={`modal-overlay ${isClosingDelete ? 'closing' : ''}`}>
          <div className="modal-content" style={{ maxWidth: '380px', width: '100%' }}>
            <h3 style={{ marginBottom: '1rem' }}>Delete User</h3>
            <p style={{ marginBottom: '1.5rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Permanently delete <strong style={{ color: 'var(--text)' }}>{deleteData.name}</strong>? This cannot be undone.
            </p>
            <form onSubmit={handleDeleteSubmit}>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button type="button" className="btn-cancel" style={{ flex: 1, justifyContent: 'center' }} onClick={closeDeleteModal}>Cancel</button>
                <button type="submit" className="btn btn-danger" style={{ flex: 1, justifyContent: 'center' }}>Delete</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
