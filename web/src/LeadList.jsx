import { useEffect, useMemo, useState } from 'react';
import { api, formatIST } from './api.js';
import { Avatar, Icon, exportLeadsCsv, formatRelativeTime } from './ui.jsx';

const PAGE_SIZE = 15;

export default function LeadList({ initialTeam = 'all', initialAssignment = 'all', onOpen, onCountChange, notify }) {
  const [leads, setLeads] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [team, setTeam] = useState(initialTeam);
  const [assignment, setAssignment] = useState(initialAssignment);
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    api('/leads')
      .then((data) => {
        setLeads(data);
        onCountChange?.(data.length);
      })
      .catch((e) => setError(e.message));
  }, []);

  const counts = useMemo(() => {
    const list = leads || [];
    return {
      all: list.length,
      sales: list.filter((l) => l.team === 'sales').length,
      accounts: list.filter((l) => l.team === 'accounts').length,
      unassigned: list.filter((l) => !l.owner_id).length,
      withNotes: list.filter((l) => l.notes_count > 0).length,
    };
  }, [leads]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (leads || []).filter((l) => {
      if (team !== 'all' && l.team !== team) return false;
      if (assignment === 'assigned' && !l.owner_id) return false;
      if (assignment === 'unassigned' && l.owner_id) return false;
      if (assignment === 'notes' && l.notes_count === 0) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        (l.phone || '').toLowerCase().includes(q) ||
        (l.owner_name || '').toLowerCase().includes(q) ||
        l.message.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'oldest') sorted.sort((a, b) => a.created_at.localeCompare(b.created_at));
    else if (sortBy === 'notes') sorted.sort((a, b) => b.notes_count - a.notes_count || b.created_at.localeCompare(a.created_at));
    else if (sortBy === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return sorted;
  }, [leads, query, team, assignment, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [query, team, assignment, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  function clearFilters() {
    setQuery('');
    setTeam('all');
    setAssignment('all');
    setSortBy('newest');
  }

  function handleExport() {
    if (!filtered.length) return;
    exportLeadsCsv(filtered);
    notify?.(`Exported ${filtered.length} leads to CSV`);
  }

  if (error) {
    return (
      <div className="alert-error">
        <Icon name="alert" size={16} />
        <span>{error}</span>
      </div>
    );
  }

  return (
    <div>
      {/* Search + controls */}
      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={16} className="search-icon" />
          <input
            type="text"
            placeholder="Search name, email, phone, owner or message..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search leads"
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>

        <div className="toolbar-right">
          <select
            className="filter-select"
            value={assignment}
            onChange={(e) => setAssignment(e.target.value)}
            aria-label="Filter by assignment"
          >
            <option value="all">All owners</option>
            <option value="assigned">Assigned only</option>
            <option value="unassigned">Unassigned ({counts.unassigned})</option>
            <option value="notes">With notes ({counts.withNotes})</option>
          </select>

          <select
            className="filter-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort leads"
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="notes">Sort: Most notes</option>
            <option value="name">Sort: Name A–Z</option>
          </select>

          <button className="btn" onClick={handleExport} disabled={!filtered.length}>
            <Icon name="download" size={14} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Team pill tabs */}
      <div className="pill-tabs" role="tablist" aria-label="Filter by team">
        {[
          { key: 'all', label: 'All Teams', count: counts.all },
          { key: 'sales', label: 'Sales', count: counts.sales },
          { key: 'accounts', label: 'Accounts', count: counts.accounts },
        ].map((tab) => (
          <button
            key={tab.key}
            role="tab"
            aria-selected={team === tab.key}
            className={`pill-tab ${team === tab.key ? 'active' : ''}`}
            onClick={() => setTeam(tab.key)}
          >
            <span>{tab.label}</span>
            <span className="pill-count">{tab.count}</span>
          </button>
        ))}

        {(query || team !== 'all' || assignment !== 'all') && (
          <button className="btn btn-ghost btn-sm" onClick={clearFilters}>
            <Icon name="x" size={13} />
            <span>Reset filters</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="table-card">
        {!leads ? (
          <div style={{ padding: 20, display: 'grid', gap: 12 }}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div className="skeleton" key={i} style={{ height: 42 }} />
            ))}
          </div>
        ) : pageRows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Icon name="search" size={20} />
            </div>
            <h3>No matching leads</h3>
            <p>Try adjusting your search term or clearing the active filters.</p>
            <button className="btn" onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Lead</th>
                    <th>Team</th>
                    <th>Owner</th>
                    <th>Notes</th>
                    <th>Received (IST)</th>
                    <th style={{ width: 34 }} />
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((lead) => (
                    <tr key={lead.id} onClick={() => onOpen(lead.id)}>
                      <td>
                        <div className="lead-cell">
                          <Avatar name={lead.name} size="md" />
                          <div>
                            <div className="lead-cell-name">{lead.name}</div>
                            <div className="lead-cell-email">{lead.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge badge-${lead.team}`}>{lead.team}</span>
                      </td>
                      <td>
                        {lead.owner_name ? (
                          <span>{lead.owner_name}</span>
                        ) : (
                          <span className="badge badge-amber">Unassigned</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${lead.notes_count > 0 ? 'badge-neutral' : ''}`} style={lead.notes_count === 0 ? { color: 'var(--text-muted)' } : undefined}>
                          <Icon name="note" size={12} />
                          {lead.notes_count}
                        </span>
                      </td>
                      <td>
                        <div title={formatIST(lead.created_at)}>
                          <div style={{ fontSize: 13 }}>{formatIST(lead.created_at)}</div>
                          <div className="muted text-sm">{formatRelativeTime(lead.created_at)}</div>
                        </div>
                      </td>
                      <td>
                        <Icon name="arrow-right" size={15} className="row-arrow" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <span>
                Showing <strong>{startIdx + 1}</strong>–<strong>{Math.min(startIdx + PAGE_SIZE, filtered.length)}</strong> of{' '}
                <strong>{filtered.length}</strong> leads
              </span>
              <div className="pagination-controls">
                <button
                  className="btn btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <Icon name="chevron-left" size={14} />
                  <span>Prev</span>
                </button>
                <span style={{ padding: '0 8px', fontWeight: 600 }}>
                  {safePage} / {totalPages}
                </span>
                <button
                  className="btn btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <span>Next</span>
                  <Icon name="chevron-right" size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
