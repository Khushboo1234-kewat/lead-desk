import { useState } from 'react';
import { api } from './api.js';
import { Icon } from './ui.jsx';

const empty = { name: '', email: '', phone: '', message: '', team: 'sales' };

export default function EnquiryForm({ onViewLeads, notify }) {
  const [form, setForm] = useState(empty);
  const [submissionId, setSubmissionId] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);

  const update = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await api('/leads', { method: 'POST', body: { ...form, submission_id: submissionId } });
      setSubmitted({ id: res.id, team: form.team, email: form.email, name: form.name });
      notify?.('Enquiry submitted and thank-you email queued');
    } catch (err) {
      setError(err.message);
      notify?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setForm(empty);
    setSubmitted(null);
    setError('');
    setSubmissionId(crypto.randomUUID());
  }

  if (submitted) {
    return (
      <div className="card success-card" style={{ maxWidth: 560, margin: '24px auto' }}>
        <div className="success-circle">
          <Icon name="check" size={28} />
        </div>
        <h2 style={{ margin: '0 0 6px', fontSize: 22, letterSpacing: '-0.02em' }}>Enquiry Received!</h2>
        <p className="muted" style={{ margin: '0 auto', maxWidth: 400 }}>
          Thanks, <strong>{submitted.name}</strong>. Lead <strong>#{submitted.id}</strong> has been routed to the{' '}
          <strong>{submitted.team}</strong> team and a thank-you email was sent to <strong>{submitted.email}</strong>.
        </p>
        <div className="success-actions">
          <button className="btn btn-primary" onClick={onViewLeads}>
            <Icon name="leads" size={15} />
            <span>Open Leads List</span>
          </button>
          <button className="btn" onClick={resetForm}>
            <Icon name="plus" size={15} />
            <span>Submit Another</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="enquiry-layout">
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Contact Us</h2>
            <p className="card-subtitle">Embedded client enquiry form routed directly into Lead Desk</p>
          </div>
          <span className="badge badge-brand">Protected</span>
        </div>

        <form className="form-grid" onSubmit={submit}>
          <div className="form-field">
            <label htmlFor="enq-name">Full Name *</label>
            <input
              id="enq-name"
              placeholder="e.g. Aarav Kapoor"
              value={form.name}
              onChange={update('name')}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="enq-email">Work Email *</label>
            <input
              id="enq-email"
              type="email"
              placeholder="aarav@company.com"
              value={form.email}
              onChange={update('email')}
              required
            />
          </div>

          <div className="form-field full">
            <label htmlFor="enq-phone">Phone (optional)</label>
            <input
              id="enq-phone"
              type="tel"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={update('phone')}
            />
          </div>

          <div className="form-field full">
            <label>How should we route this enquiry?</label>
            <div className="team-choice-grid">
              <button
                type="button"
                className={`team-choice ${form.team === 'sales' ? 'selected' : ''}`}
                onClick={() => setForm((p) => ({ ...p, team: 'sales' }))}
              >
                <strong>New Project</strong>
                <span>Routed to the Sales team</span>
              </button>
              <button
                type="button"
                className={`team-choice ${form.team === 'accounts' ? 'selected' : ''}`}
                onClick={() => setForm((p) => ({ ...p, team: 'accounts' }))}
              >
                <strong>Billing Question</strong>
                <span>Routed to the Accounts team</span>
              </button>
            </div>
          </div>

          <div className="form-field full">
            <label htmlFor="enq-message">Message *</label>
            <textarea
              id="enq-message"
              placeholder="Tell us about your project timeline, goals or billing question..."
              value={form.message}
              onChange={update('message')}
              required
            />
            <span className="muted text-sm">{form.message.length} characters</span>
          </div>

          <div className="form-field full">
            <button className="btn btn-primary btn-lg" type="submit" disabled={submitting}>
              {submitting ? <span className="spinner" /> : <Icon name="send" size={16} />}
              <span>{submitting ? 'Sending enquiry...' : 'Send Enquiry'}</span>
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

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">How Submission Protection Works</h2>
            <p className="card-subtitle">Built for slow mobile networks</p>
          </div>
        </div>

        <div className="info-list">
          <div className="info-step">
            <div className="info-step-icon">
              <Icon name="shield" size={15} />
            </div>
            <div>
              <strong>Duplicate-Proof Idempotency</strong>
              <p>Each form load gets a unique UUID enforced by a partial unique index in SQLite.</p>
            </div>
          </div>

          <div className="info-step">
            <div className="info-step-icon">
              <Icon name="mail" size={15} />
            </div>
            <div>
              <strong>Single Thank-You Email</strong>
              <p>Database insert runs before email dispatch, so concurrent double-taps never send twice.</p>
            </div>
          </div>

          <div className="info-step">
            <div className="info-step-icon">
              <Icon name="clock" size={15} />
            </div>
            <div>
              <strong>IST Daily Summary Ready</strong>
              <p>Timestamps are stored in UTC ISO-8601 and aggregated using explicit +05:30 day windows.</p>
            </div>
          </div>
        </div>

        <div className="idempotency-chip">
          <strong>Active submission_id</strong>
          <code>{submissionId}</code>
        </div>
      </div>
    </div>
  );
}
