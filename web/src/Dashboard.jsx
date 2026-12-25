import { useEffect, useMemo, useState } from 'react';
import { api, formatIST } from './api.js';
import { Avatar, Icon, formatRelativeTime, formatShortDate, istDateKey } from './ui.jsx';

export default function Dashboard({ onOpenLead, onOpenLeads, onCountChange, notify }) {
  const [stats, setStats] = useState(null);
  const [leads, setLeads] = useState(null);
  const [digest, setDigest] = useState(null);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);
  const [error, setError] = useState('');

  async function loadAll() {
    try {
      const [statsData, leadsData] = await Promise.all([api('/stats'), api('/leads')]);
      setStats(statsData);
      setLeads(leadsData);
      onCountChange?.(leadsData.length);
      setLastSynced(new Date());
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    loadAll();
    const timer = setInterval(() => {
      api('/stats')
        .then((s) => {
          setStats(s);
          setLastSynced(new Date());
        })
        .catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  async function sendDigest() {
    setError('');
    setSendingDigest(true);
    try {
      const result = await api('/internal/digest', { method: 'POST' });
      setDigest(result);
      notify?.(`Summary sent for ${result.date} (${result.count} leads)`);
    } catch (e) {
      setError(e.message);
      notify?.(e.message, 'error');
    } finally {
      setSendingDigest(false);
    }
  }

  const metrics = useMemo(() => {
    const list = leads || [];
    const sales = list.filter((l) => l.team === 'sales').length;
    const accounts = list.filter((l) => l.team === 'accounts').length;
    const unassigned = list.filter((l) => !l.owner_id).length;
    const withNotes = list.filter((l) => l.notes_count > 0).length;
    const totalNotes = list.reduce((sum, l) => sum + Number(l.notes_count || 0), 0);

    // 7-day IST trend ending at the most recent lead date (or today if newer)
    const todayKey = istDateKey(new Date().toISOString());
    const newestKey = list.length ? istDateKey(list[0].created_at) : todayKey;
    const anchorKey = newestKey > todayKey ? newestKey : todayKey;
    const anchorMs = new Date(`${anchorKey}T12:00:00.000+05:30`).getTime();

    const buckets = [];
    for (let i = 6; i >= 0; i -= 1) {
      const ymd = istDateKey(new Date(anchorMs - i * 86400000).toISOString());
      buckets.push({ ymd, label: formatShortDate(ymd), count: 0 });
    }
    const indexByYmd = new Map(buckets.map((b, i) => [b.ymd, i]));
    for (const lead of list) {
      const idx = indexByYmd.get(istDateKey(lead.created_at));
      if (idx !== undefined) buckets[idx].count += 1;
    }
    const maxBucket = Math.max(1, ...buckets.map((b) => b.count));

    return {
      total: list.length,
      sales,
      accounts,
      unassigned,
      withNotes,
      totalNotes,
      buckets,
      maxBucket,
      recent: list.slice(0, 5),
    };
  }, [leads]);

  const salesPct = metrics.total ? Math.round((metrics.sales / metrics.total) * 100) : 0;
  const accountsPct = metrics.total ? 100 - salesPct : 0;
  const notesPct = metrics.total ? Math.round((metrics.withNotes / metrics.total) * 100) : 0;

  return (
    <div>
      {/* KPI row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Leads Today (IST)</span>
            <span className="kpi-icon green">
              <Icon name="sparkles" size={16} />
            </span>
          </div>
          <div className="kpi-value">{stats ? stats.leadsToday : '—'}</div>
          <div className="kpi-meta">
            <span className="live-dot" />
            <span>
              {lastSynced
                ? `Synced ${lastSynced.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                : 'Connecting...'}
            </span>
          </div>
        </div>

        <div className="kpi-card clickable" onClick={() => onOpenLeads({ team: 'all', assignment: 'all' })}>
          <div className="kpi-top">
            <span>Visible Leads</span>
            <span className="kpi-icon">
              <Icon name="leads" size={16} />
            </span>
          </div>
          <div className="kpi-value">{leads ? metrics.total : '—'}</div>
          <div className="kpi-meta">
            <span>{metrics.totalNotes} total follow-up notes</span>
          </div>
        </div>

        <div className="kpi-card clickable" onClick={() => onOpenLeads({ team: 'all', assignment: 'unassigned' })}>
          <div className="kpi-top">
            <span>Unassigned Queue</span>
            <span className="kpi-icon amber">
              <Icon name="user" size={16} />
            </span>
          </div>
          <div className="kpi-value">{leads ? metrics.unassigned : '—'}</div>
          <div className="kpi-meta">
            <span>Click to review unassigned →</span>
          </div>
        </div>

        <div className="kpi-card clickable" onClick={() => onOpenLeads({ team: 'sales', assignment: 'all' })}>
          <div className="kpi-top">
            <span>Sales / Accounts</span>
            <span className="kpi-icon indigo">
              <Icon name="inbox" size={16} />
            </span>
          </div>
          <div className="kpi-value">{leads ? `${metrics.sales} / ${metrics.accounts}` : '—'}</div>
          <div className="kpi-meta">
            <span>
              {salesPct}% sales · {accountsPct}% accounts
            </span>
          </div>
        </div>
      </div>

      {/* Analytics grid */}
      <div className="dash-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">7-Day Enquiry Trend</h2>
              <p className="card-subtitle">Daily volume grouped by IST calendar date</p>
            </div>
            <button className="btn btn-sm" onClick={loadAll}>
              <Icon name="refresh" size={13} />
              <span>Refresh</span>
            </button>
          </div>
          <div className="bar-chart" role="img" aria-label="7-day enquiry volume bar chart">
            {metrics.buckets.map((b) => (
              <div className="bar-col" key={b.ymd} title={`${b.ymd}: ${b.count} leads`}>
                <span className="bar-value">{b.count}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ height: `${Math.max(b.count ? 10 : 3, (b.count / metrics.maxBucket) * 100)}%` }}
                  />
                </div>
                <span className="bar-label">{b.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Pipeline Breakdown</h2>
              <p className="card-subtitle">Distribution across visible leads</p>
            </div>
          </div>

          <div className="meter-group">
            <div>
              <div className="meter-row-top">
                <span>Team Split</span>
                <span className="muted">
                  {salesPct}% / {accountsPct}%
                </span>
              </div>
              <div className="meter-track">
                <div className="meter-seg sales" style={{ width: `${salesPct}%` }} />
                <div className="meter-seg accounts" style={{ width: `${accountsPct}%` }} />
              </div>
              <div className="meter-legend">
                <span>
                  <i className="legend-dot" style={{ background: 'var(--sales-bar)' }} />
                  Sales ({metrics.sales})
                </span>
                <span>
                  <i className="legend-dot" style={{ background: 'var(--accounts-bar)' }} />
                  Accounts ({metrics.accounts})
                </span>
              </div>
            </div>

            <div>
              <div className="meter-row-top">
                <span>Follow-up Coverage</span>
                <span className="muted">{notesPct}% with notes</span>
              </div>
              <div className="meter-track">
                <div className="meter-seg notes" style={{ width: `${notesPct}%` }} />
              </div>
              <div className="meter-legend">
                <span>
                  <i className="legend-dot" style={{ background: '#0ea5e9' }} />
                  {metrics.withNotes} of {metrics.total} leads have follow-up notes
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Digest control */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="digest-panel">
          <div>
            <h2 className="card-title">Daily Morning Summary (IST)</h2>
            <p className="card-subtitle">
              Scheduled daily at 9:00 AM IST covering 00:00:00–23:59:59.999 IST of the previous day.
            </p>
          </div>
          <button className="btn btn-primary" onClick={sendDigest} disabled={sendingDigest}>
            {sendingDigest ? <span className="spinner" /> : <Icon name="send" size={14} />}
            <span>{sendingDigest ? 'Sending summary...' : "Send Yesterday's Summary"}</span>
          </button>
        </div>

        {digest && (
          <div className="digest-result">
            <div className="digest-result-head">
              <span>Summary dispatched for {digest.date}</span>
              <span className="badge badge-brand">{digest.count} leads</span>
            </div>
            {digest.leads?.length > 0 ? (
              <ul className="digest-lead-list">
                {digest.leads.map((l) => (
                  <li key={l.id}>
                    <span>
                      <strong>{l.name}</strong> · <span className="muted">{l.email}</span>
                    </span>
                    <span className={`badge badge-${l.team}`}>{l.team}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted text-sm" style={{ margin: 0 }}>
                No leads arrived on {digest.date} (IST). Email recorded in outbox.
              </p>
            )}
          </div>
        )}

        {error && (
          <div className="alert-error">
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Recent leads */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Recent Enquiries</h2>
            <p className="card-subtitle">Latest 5 leads visible to your role</p>
          </div>
          <button className="btn btn-sm" onClick={() => onOpenLeads({ team: 'all', assignment: 'all' })}>
            <span>View all leads</span>
            <Icon name="arrow-right" size={14} />
          </button>
        </div>

        {!leads ? (
          <div style={{ display: 'grid', gap: 10 }}>
            {[1, 2, 3].map((i) => (
              <div className="skeleton" key={i} style={{ height: 42 }} />
            ))}
          </div>
        ) : metrics.recent.length === 0 ? (
          <div className="empty-state">
            <p>No leads available yet.</p>
          </div>
        ) : (
          <div className="recent-list">
            {metrics.recent.map((lead) => (
              <div className="recent-row" key={lead.id} onClick={() => onOpenLead(lead.id)}>
                <Avatar name={lead.name} size="md" />
                <div className="recent-info">
                  <strong>{lead.name}</strong>
                  <span>{lead.message}</span>
                </div>
                <div className="recent-right">
                  <span className={`badge badge-${lead.team}`}>{lead.team}</span>
                  <span className="muted text-sm" title={formatIST(lead.created_at)}>
                    {formatRelativeTime(lead.created_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
