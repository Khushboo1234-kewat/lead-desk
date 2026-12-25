import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getUser, setUser } from './api.js';
import { Avatar, Icon, scopeDescription } from './ui.jsx';
import Dashboard from './Dashboard.jsx';
import LeadList from './LeadList.jsx';
import LeadDetail from './LeadDetail.jsx';
import EnquiryForm from './EnquiryForm.jsx';

export default function App() {
  const [users, setUsers] = useState([]);
  const [userId, setUserId] = useState(getUser());
  const [page, setPage] = useState({ name: 'dashboard' });
  const [leadsPreset, setLeadsPreset] = useState({ team: 'all', assignment: 'all' });
  const [leadCount, setLeadCount] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    api('/users').then(setUsers).catch(() => setUsers([]));
    return () => clearTimeout(toastTimer.current);
  }, []);

  const currentUser = users.find((u) => u.id === userId) || null;

  function navigate(nextPage, preset) {
    if (preset) setLeadsPreset(preset);
    else if (nextPage.name === 'leads') setLeadsPreset({ team: 'all', assignment: 'all' });
    setPage(nextPage);
    setMobileOpen(false);
  }

  function switchUser(id) {
    setUser(id);
    setUserId(id);
    setLeadsPreset({ team: 'all', assignment: 'all' });
    const next = users.find((u) => u.id === id);
    if (next) notify(`Switched to ${next.name} (${next.role}, ${next.team})`);
    setPage((prev) => (prev.name === 'lead' ? { name: 'leads' } : prev));
  }

  const pageMeta = {
    dashboard: { title: 'Dashboard', subtitle: scopeDescription(currentUser) || 'Overview of incoming enquiries' },
    leads: { title: 'Leads', subtitle: scopeDescription(currentUser) || 'Search, filter and review enquiries' },
    lead: { title: 'Lead Details', subtitle: 'Full enquiry context and follow-up timeline' },
    form: { title: 'Enquiry Form', subtitle: 'Public contact form embedded on client websites' },
  }[page.name];

  return (
    <div className="app-layout">
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Icon name="inbox" size={18} />
          </div>
          <div className="brand-text">
            <strong>Lead Desk</strong>
            <span>Enquiry Workspace</span>
          </div>
        </div>

        <div className="nav-section-label">Workspace</div>
        <nav className="sidebar-nav" aria-label="Primary">
          <button
            className={`nav-item ${page.name === 'dashboard' ? 'active' : ''}`}
            onClick={() => navigate({ name: 'dashboard' })}
          >
            <Icon name="dashboard" size={17} />
            <span>Dashboard</span>
          </button>
          <button
            className={`nav-item ${page.name === 'leads' || page.name === 'lead' ? 'active' : ''}`}
            onClick={() => navigate({ name: 'leads' })}
          >
            <Icon name="leads" size={17} />
            <span>Leads</span>
            {leadCount !== null && <span className="nav-badge">{leadCount}</span>}
          </button>
          <button
            className={`nav-item ${page.name === 'form' ? 'active' : ''}`}
            onClick={() => navigate({ name: 'form' })}
          >
            <Icon name="form" size={17} />
            <span>Enquiry Form</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="tz-pill">
            <span className="live-dot" />
            <span>IST · Asia/Kolkata</span>
          </div>

          <div className="user-switcher">
            <div className="user-switcher-header">
              <Avatar name={currentUser?.name || 'User'} size="md" />
              <div className="user-switcher-meta">
                <strong>{currentUser?.name || 'Loading...'}</strong>
                <span>{currentUser ? `${currentUser.role} · ${currentUser.team}` : 'Select account'}</span>
              </div>
            </div>
            <select
              aria-label="Signed in as"
              value={userId}
              onChange={(e) => switchUser(Number(e.target.value))}
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role}, {u.team})
                </option>
              ))}
            </select>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              <Icon name={mobileOpen ? 'x' : 'menu'} size={18} />
            </button>
            <div className="topbar-title">
              <h1>{pageMeta.title}</h1>
              <div className="topbar-subtitle">
                <Icon name="shield" size={12} />
                <span>{pageMeta.subtitle}</span>
              </div>
            </div>
          </div>

          <div className="topbar-actions">
            {page.name !== 'form' && (
              <button className="btn btn-primary" onClick={() => navigate({ name: 'form' })}>
                <Icon name="plus" size={15} />
                <span>New Enquiry</span>
              </button>
            )}
          </div>
        </header>

        <main className="content">
          {page.name === 'dashboard' && (
            <Dashboard
              key={userId}
              onOpenLead={(id) => navigate({ name: 'lead', id })}
              onOpenLeads={(preset) => navigate({ name: 'leads' }, preset)}
              onCountChange={setLeadCount}
              notify={notify}
            />
          )}
          {page.name === 'leads' && (
            <LeadList
              key={`${userId}-${leadsPreset.team}-${leadsPreset.assignment}`}
              initialTeam={leadsPreset.team}
              initialAssignment={leadsPreset.assignment}
              onOpen={(id) => navigate({ name: 'lead', id })}
              onCountChange={setLeadCount}
              notify={notify}
            />
          )}
          {page.name === 'lead' && (
            <LeadDetail
              key={`${userId}-${page.id}`}
              id={page.id}
              onBack={() => navigate({ name: 'leads' })}
              notify={notify}
            />
          )}
          {page.name === 'form' && (
            <EnquiryForm
              onViewLeads={() => navigate({ name: 'leads' })}
              notify={notify}
            />
          )}
        </main>
      </div>

      {toast && (
        <div className={`toast ${toast.type === 'error' ? 'error' : ''}`} role="status">
          <Icon name={toast.type === 'error' ? 'alert' : 'check'} size={16} />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
