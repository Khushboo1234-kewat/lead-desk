import { useEffect, useState } from 'react';
import { api, formatIST } from './api.js';
import { Avatar, Icon, formatRelativeTime } from './ui.jsx';

export default function LeadDetail({ id, onBack, notify }) {
  const [lead, setLead] = useState(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const load = () =>
    api(`/leads/${id}`)
      .then((data) => {
        setLead(data);
        setError('');
      })
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
  }, [id]);

  async function addNote(e) {
    e?.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      await api(`/leads/${id}/notes`, { method: 'POST', body: { text: text.trim() } });
      setText('');
      await load();
      notify?.('Follow-up note added');
    } catch (err) {
      setError(err.message);
      notify?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(lead.email);
      setCopied(true);
      notify?.('Email copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify?.('Could not copy email', 'error');
    }
  }

  function handleKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      addNote();
    }
  }

  if (error && !lead) {
    return (
      <div>
        <div className="detail-back">
          <button className="btn btn-sm" onClick={onBack}>
            <Icon name="arrow-left" size={14} />
            <span>Back to Leads</span>
          </button>
        </div>
        <div className="alert-error">
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="card" style={{ display: 'grid', gap: 14 }}>
        <div className="skeleton" style={{ width: '35%', height: 24 }} />
        <div className="skeleton" style={{ height: 80 }} />
        <div className="skeleton" style={{ height: 120 }} />
      </div>
    );
  }

  return (
    <div>
      <div className="detail-back">
        <button className="btn btn-sm" onClick={onBack}>
          <Icon name="arrow-left" size={14} />
          <span>Back to Leads</span>
        </button>
      </div>

      <div className="detail-grid">
        {/* Left: Enquiry overview */}
        <div className="card">
          <div className="detail-hero">
            <Avatar name={lead.name} size="lg" />
            <div>
              <h2>{lead.name}</h2>
              <div className="detail-chips">
                <span className={`badge badge-${lead.team}`}>{lead.team} team</span>
                <span className="badge badge-neutral">
                  <Icon name="clock" size={11} />
                  {formatRelativeTime(lead.created_at)}
                </span>
                <span className="badge badge-neutral">ID #{lead.id}</span>
              </div>
            </div>
          </div>

          <div className="contact-actions">
            <a className="btn btn-primary btn-sm" href={`mailto:${lead.email}`} style={{ textDecoration: 'none' }}>
              <Icon name="mail" size={14} />
              <span>Email</span>
            </a>
            {lead.phone && (
              <a className="btn btn-sm" href={`tel:${lead.phone}`} style={{ textDecoration: 'none' }}>
                <Icon name="phone" size={14} />
                <span>Call {lead.phone}</span>
              </a>
            )}
            <button className="btn btn-sm" onClick={copyEmail}>
              <Icon name={copied ? 'check' : 'copy'} size={14} />
              <span>{copied ? 'Copied' : 'Copy email'}</span>
            </button>
          </div>

          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Enquiry Message
          </div>
          <blockquote className="message-box">{lead.message}</blockquote>

          <div className="meta-grid">
            <div className="meta-item">
              <label>Email</label>
              <span>{lead.email}</span>
            </div>
            <div className="meta-item">
              <label>Phone</label>
              <span>{lead.phone || 'Not provided'}</span>
            </div>
            <div className="meta-item">
              <label>Source</label>
              <span style={{ textTransform: 'capitalize' }}>{lead.source}</span>
            </div>
            <div className="meta-item">
              <label>Received (IST)</label>
              <span>{formatIST(lead.created_at)}</span>
            </div>
            {lead.submission_id && (
              <div className="meta-item" style={{ gridColumn: '1 / -1' }}>
                <label>Idempotency Key (submission_id)</label>
                <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{lead.submission_id}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Notes timeline */}
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Follow-up Notes</h2>
              <p className="card-subtitle">Activity timeline visible to authorized team members</p>
            </div>
            <span className="badge badge-neutral">{lead.notes.length}</span>
          </div>

          {lead.notes.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 12px' }}>
              <div className="empty-state-icon">
                <Icon name="note" size={18} />
              </div>
              <h3>No notes yet</h3>
              <p>Log your first call or follow-up update below.</p>
            </div>
          ) : (
            <ul className="notes-timeline">
              {lead.notes.map((n) => (
                <li className="note-item" key={n.id}>
                  <Avatar name={n.author} size="sm" />
                  <div className="note-body">
                    <div className="note-head">
                      <strong>{n.author}</strong>
                      <small title={formatIST(n.created_at)}>{formatIST(n.created_at)}</small>
                    </div>
                    <p>{n.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form className="note-composer" onSubmit={addNote}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Write a follow-up note... (Ctrl+Enter to save)"
            />
            <div className="composer-footer">
              <span className="muted text-sm">{text.length} chars · Ctrl+Enter to submit</span>
              <button className="btn btn-primary" type="submit" disabled={!text.trim() || saving}>
                {saving ? <span className="spinner" /> : <Icon name="send" size={14} />}
                <span>{saving ? 'Saving...' : 'Add Note'}</span>
              </button>
            </div>
          </form>

          {error && (
            <div className="alert-error">
              <Icon name="alert" size={16} />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
