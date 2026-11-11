import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Check, Search, UserPlus } from 'lucide-react';
import { api } from '../../utils/api';
import { Alert, PageHeader } from '../ui';
import { formatShortDate } from '../../utils/format';
import AccessEditor, { accessSummary } from './AccessEditor';

export interface AdminMember {
  id: string; name: string; email: string; isAdmin: boolean; isVerified: boolean;
  externalAccessAllowed: boolean; disabledAt: string | null; disabledReason: string | null; createdAt: string;
  blockedFeatures: string[];
  _count: { reportsAgainst: number; ridesAsDriver: number; housingListings: number; marketItems: number; lostFoundPosts: number };
}

export default function MembersSection() {
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<AdminMember | null>(null);
  const [reason, setReason] = useState('');
  // Members checked for bulk changes; kept across pages and searches
  const [checked, setChecked] = useState<Map<string, AdminMember>>(new Map());
  const [editingAccess, setEditingAccess] = useState<AdminMember[] | null>(null);
  const toggleChecked = (member: AdminMember) => setChecked((prev) => {
    const next = new Map(prev);
    if (next.has(member.id)) next.delete(member.id); else next.set(member.id, member);
    return next;
  });
  const selectable = members.filter((m) => !m.isAdmin);
  const pageAllChecked = selectable.length > 0 && selectable.every((m) => checked.has(m.id));
  const togglePage = () => setChecked((prev) => {
    const next = new Map(prev);
    selectable.forEach((m) => (pageAllChecked ? next.delete(m.id) : next.set(m.id, m)));
    return next;
  });
  const openAccess = (list: AdminMember[]) => { setSelected(null); setEditingAccess(list); setNotice(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    api.getAdminMembers(query, page).then((data) => {
      if (!cancelled) { setMembers(data.users); setTotal(data.total); }
    }).catch((e: Error) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [query, page, revision]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await api.addMember({ name, email });
      setNotice(data.invitationSent ? `Member added. An account setup invitation was sent to ${data.user.email}.` : `Member added, but the invitation could not be sent. Use “Resend invitation” to retry, or ask the member to use “Forgot password” to set up their account.`);
      setName(''); setEmail(''); setAdding(false); setPage(1); setQuery(''); setSearch(''); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not add member'); }
    finally { setBusy(false); }
  };
  const update = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await api.updateMember(selected.id, { disabled: !selected.disabledAt, reason });
      setNotice(data.message); setSelected(null); setReason(''); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update member'); }
    finally { setBusy(false); }
  };
  const resend = async (id: string) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { const data = await api.resendMemberInvite(id); setNotice(data.message); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send invitation'); }
    finally { setBusy(false); }
  };
  const external = email.trim().includes('@') && !email.trim().toLowerCase().endsWith('@whitman.edu');

  return <div className="space-y-6">
    <PageHeader title="Members" description="Find members, choose which sections each can use, manage accounts, and invite people to Quack." actions={<button type="button" className="btn-primary" disabled={busy} aria-expanded={adding} onClick={() => setAdding(!adding)}><UserPlus size={18} aria-hidden="true" />Add member</button>} />
    {error && <Alert>{error}</Alert>}
    {notice && <p role="status" className="rounded-panel border border-line bg-surface p-4 text-ink">{notice}</p>}
    {adding && <form onSubmit={add} className="card space-y-4 p-5 sm:p-6">
      <h2 className="text-subhead">Add member</h2>
      <p className="text-sm text-ink-soft">Public signup is limited to Whitman emails. As an admin, you can invite someone with any email address. They must verify that email and choose their own password.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="member-name">Full name</label><input id="member-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={100} disabled={busy} /></div>
        <div><label className="label" htmlFor="member-email">Email</label><input id="member-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} disabled={busy} /></div>
      </div>
      {external && <p className="text-sm font-medium text-whitman-blue">This invitation grants this person access as an outside member.</p>}
      <div className="flex gap-3"><button type="submit" disabled={busy} className="btn-primary">{busy ? 'Adding…' : 'Add and invite'}</button><button type="button" className="btn-secondary" disabled={busy} onClick={() => setAdding(false)}>Cancel</button></div>
    </form>}
    {editingAccess && <AccessEditor
      key={editingAccess.map((m) => m.id).join(',')}
      members={editingAccess}
      onCancel={() => setEditingAccess(null)}
      onSaved={(message) => { setNotice(message); setEditingAccess(null); if (editingAccess.length > 1) setChecked(new Map()); refresh(); }}
    />}
    {selected && <form onSubmit={update} className="card space-y-4 border border-line p-5" aria-label="Change member access">
      <h2 className="text-subhead">{selected.disabledAt ? 'Enable' : 'Disable'} {selected.name}?</h2>
      <p className="break-words text-sm text-ink-soft">{selected.email}. {selected.disabledAt ? 'They will be able to sign in again.' : 'They will lose access, including existing sessions. Their content will be kept.'}</p>
      {!selected.disabledAt && <div><label htmlFor="disable-reason" className="label">Reason for disabling</label><textarea id="disable-reason" className="input" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} placeholder="Describe the policy violation" /></div>}
      <div className="flex gap-3"><button type="submit" disabled={busy} className="btn-primary">{busy ? 'Saving…' : selected.disabledAt ? 'Enable account' : 'Disable account'}</button><button type="button" className="btn-secondary" disabled={busy} onClick={() => setSelected(null)}>Cancel</button></div>
    </form>}
    <section className="card overflow-hidden">
      <form className="flex flex-wrap items-end gap-3 border-b border-line p-5" onSubmit={(e) => { e.preventDefault(); setQuery(search.trim()); setPage(1); }}>
        <div className="min-w-0 flex-1"><label htmlFor="member-search" className="label">Search members</label><input id="member-search" className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" maxLength={100} /></div>
        <button type="submit" className="btn-secondary"><Search size={17} aria-hidden="true" />Search</button>
      </form>
      {!loading && selectable.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-muted/40 px-5 py-3 text-sm">
        <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-ink">
          <input type="checkbox" className="h-4 w-4" checked={pageAllChecked} onChange={togglePage} />
          Select all on this page
        </label>
        {checked.size > 0 && <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="font-semibold text-ink">{checked.size} selected</span>
          <button type="button" className="btn-primary min-h-[36px] px-3 text-sm" disabled={busy} onClick={() => openAccess([...checked.values()])}>Manage access</button>
          <button type="button" className="btn-secondary min-h-[36px] px-3 text-sm" onClick={() => setChecked(new Map())}>Clear selection</button>
        </div>}
      </div>}
      {loading ? <p role="status" className="p-6 text-ink-soft">Loading members…</p> : error && members.length === 0 ? <button className="btn-secondary m-5" onClick={refresh}>Retry loading members</button> : members.length === 0 ? <p className="p-6 text-ink-soft">No members match your search.</p> : <ul className="divide-y divide-line">
        {members.map((member) => <li key={member.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
          {member.isAdmin ? <span className="w-4 shrink-0" aria-hidden="true" /> : <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={checked.has(member.id)} onChange={() => toggleChecked(member)} aria-label={`Select ${member.name}`} />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-ink">{member.name}</h3>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${member.disabledAt ? 'bg-red-100 text-red-800' : 'bg-muted text-ink-soft'}`}>{member.disabledAt ? 'Disabled' : member.isVerified ? 'Active' : 'Pending verification'}</span>
              {member.isAdmin && <span className="text-xs font-semibold text-whitman-blue">Admin</span>}
              {member.externalAccessAllowed && <span className="text-xs text-ink-soft">Outside member</span>}
            </div>
            <p className="break-words text-sm text-ink-soft">{member.email}</p>
            <p className="mt-1 text-xs text-ink-soft">Joined {formatShortDate(member.createdAt)} · {member._count.reportsAgainst} reports · {member._count.ridesAsDriver + member._count.housingListings + member._count.marketItems + member._count.lostFoundPosts} posts</p>
            {member.disabledReason && <p className="mt-2 break-words text-sm text-red-700">Reason: {member.disabledReason}</p>}
            {!member.isAdmin && accessSummary(member.blockedFeatures) && <p className="mt-1 text-sm font-medium text-whitman-blue">Access: {accessSummary(member.blockedFeatures)}</p>}
          </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {!member.disabledAt && !member.isVerified && <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => resend(member.id)}>Resend invitation</button>}
            {!member.isAdmin && <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => openAccess([member])}>Manage access</button>}
            {member.isAdmin ? <span className="flex items-center gap-1 text-xs text-ink-soft"><Check size={14} aria-hidden="true" />Protected admin</span> : <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => { setEditingAccess(null); setSelected(member); setReason(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{member.disabledAt ? 'Enable account' : 'Disable account'}</button>}
          </div>
        </li>)}
      </ul>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-5 text-sm text-ink-soft">
        <span>{total} members · Page {page} of {Math.max(1, Math.ceil(total / 25))}</span>
        <div className="flex gap-2"><button type="button" className="btn-secondary" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button type="button" className="btn-secondary" disabled={loading || page * 25 >= total} onClick={() => setPage(page + 1)}>Next</button></div>
      </div>
    </section>
  </div>;
}
