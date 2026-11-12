import { useCallback, useEffect, useState } from "react";
import { FiEye, FiSearch, FiX } from "react-icons/fi";
import DashboardShell from "../Dashboards/DashboardShell";
import { PriorityBadge, StatusBadge } from "../../components/support/Badges";
import { useToast } from "../../context/ToastContext";
import { apiMessage } from "../../lib/api";
import { supportApi } from "../../services/supportService";

const statuses = ["New", "Assigned", "In Progress", "Waiting for Customer", "Waiting for Seller", "Resolved", "Closed"];
const priorities = ["Low", "Medium", "High", "Critical"];

export default function AdminSupportTickets() {
  const { toast } = useToast();
  const [rows, setRows] = useState([]);
  const [agents, setAgents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supportApi.tickets({ page, limit: 20, search: search || undefined, userType: type || undefined, status: status || undefined });
      setRows(data.data);
      setPagination(data.pagination);
    } catch (error) { toast(apiMessage(error), "error"); }
    finally { setLoading(false); }
  }, [page, search, status, toast, type]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { supportApi.agents().then(({ data }) => setAgents(data.data)).catch(error => toast(apiMessage(error), "error")); }, [toast]);

  const open = async id => {
    try { const { data } = await supportApi.ticket(id); setSelected(data); }
    catch (error) { toast(apiMessage(error), "error"); }
  };
  const act = async action => {
    setBusy(true);
    try { await action(); await load(); if (selected) await open(selected.ticket.id); toast("Support ticket updated."); }
    catch (error) { toast(apiMessage(error), "error"); }
    finally { setBusy(false); }
  };

  return <DashboardShell><div className="mx-auto max-w-[1700px]">
    <div className="mb-5"><p className="text-xs font-black uppercase tracking-widest text-teal-700">Super Admin · Support</p><h1 className="mt-1 text-3xl font-black">Support Tickets</h1><p className="mt-1 text-sm text-slate-500">Review requests from Customers, Sellers, and Manufacturers, reply, assign, and resolve.</p></div>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="grid gap-3 border-b p-4 md:grid-cols-[minmax(220px,1fr)_180px_200px]"><label className="flex items-center gap-2 rounded-xl border px-3"><FiSearch className="text-slate-400"/><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search ticket, company, or subject" className="w-full py-3 text-sm outline-none"/></label><select value={type} onChange={event => { setType(event.target.value); setPage(1); }} className="rounded-xl border bg-white px-3 text-sm"><option value="">All account types</option><option>Customer</option><option>Seller</option><option>Manufacturer</option></select><select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="rounded-xl border bg-white px-3 text-sm"><option value="">All statuses</option>{statuses.map(item => <option key={item}>{item}</option>)}</select></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-400"><tr>{["Ticket", "Account", "Type", "Subject", "Priority", "Status", "Assigned Agent", "Created", ""].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{loading ? Array.from({ length: 5 }, (_, i) => <tr key={i}><td colSpan="9" className="px-4 py-4"><div className="h-5 animate-pulse rounded bg-slate-100"/></td></tr>) : rows.map(row => <tr key={row.id} className="hover:bg-slate-50"><td className="px-4 py-4 font-mono text-xs">{row.ticket_number}</td><td className="px-4 py-4 font-bold">{row.manufacturerCompany || row.manufacturerName || row.sellerCompany || row.sellerName || row.customerName || "Platform user"}</td><td className="px-4">{row.created_by_type}</td><td className="max-w-64 truncate px-4">{row.subject}</td><td className="px-4"><PriorityBadge value={row.priority}/></td><td className="px-4"><StatusBadge value={row.status}/></td><td className="px-4">{row.supportName || "Unassigned"}</td><td className="px-4 text-slate-500">{new Date(row.created_at).toLocaleDateString("en-IN")}</td><td className="px-4"><button title="View and manage ticket" onClick={() => open(row.id)} className="rounded-lg border p-2"><FiEye/></button></td></tr>)}</tbody></table>{!loading && !rows.length && <p className="p-12 text-center text-slate-400">No support tickets match these filters.</p>}</div>
      <div className="flex items-center justify-between border-t p-4 text-sm"><span>{pagination.total || 0} tickets · Page {page} of {pagination.totalPages || 1}</span><div className="flex gap-2"><button disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><button disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage(value => value + 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div></div>
    </section>
    {selected && <TicketDetail data={selected} agents={agents} busy={busy} close={() => setSelected(null)} act={act}/>}
  </div></DashboardShell>;
}

function TicketDetail({ data, agents, busy, close, act }) {
  const { ticket, messages, internalNotes } = data;
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState(ticket.status);
  const [priority, setPriority] = useState(ticket.priority);
  const [agentId, setAgentId] = useState(ticket.support_id || "");
  return <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/60 p-4"><section role="dialog" aria-modal="true" aria-label={`Ticket ${ticket.ticket_number}`} className="max-h-[92vh] w-full max-w-6xl overflow-auto rounded-3xl bg-white p-6 shadow-2xl">
    <header className="mb-5 flex items-center justify-between"><div><p className="font-mono text-xs text-teal-700">{ticket.ticket_number} · {ticket.created_by_type}</p><h2 className="text-2xl font-black">{ticket.subject}</h2></div><button onClick={close} aria-label="Close ticket" className="rounded-lg p-2"><FiX/></button></header>
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]"><div><div className="rounded-xl bg-slate-50 p-4"><p className="whitespace-pre-wrap text-sm text-slate-700">{ticket.description}</p></div><h3 className="mt-5 font-black">Conversation</h3><div className="mt-2 max-h-72 space-y-2 overflow-auto">{messages.map(message => <article key={message.id} className="rounded-xl border p-3"><b className="text-sm">{message.senderName} · {message.sender_type || message.senderType}</b><p className="mt-1 whitespace-pre-wrap text-sm">{message.message}</p></article>)}{!messages.length && <p className="rounded-xl border border-dashed p-5 text-center text-sm text-slate-400">No replies yet.</p>}</div><form onSubmit={event => { event.preventDefault(); const value = reply.trim(); if (value) act(() => supportApi.message(ticket.id, { message: value, audience: "All" })); setReply(""); }} className="mt-3 flex gap-2"><input required value={reply} onChange={event => setReply(event.target.value)} className="input mt-0" placeholder="Reply to the requester..."/><button disabled={busy} className="rounded-xl bg-teal-700 px-5 font-bold text-white disabled:opacity-50">Reply</button></form></div>
    <aside className="space-y-3"><div className="rounded-xl border p-4"><div className="flex flex-wrap gap-2"><PriorityBadge value={ticket.priority}/><StatusBadge value={ticket.status}/></div><p className="mt-4 text-sm">Customer: <b>{ticket.customerName || "—"}</b></p><p className="mt-2 text-sm">Seller: <b>{ticket.sellerCompany || ticket.sellerName || "—"}</b></p><p className="mt-2 text-sm">Manufacturer: <b>{ticket.manufacturerCompany || ticket.manufacturerName || "—"}</b></p><p className="mt-2 text-sm">Assigned agent: <b>{ticket.supportName || "Unassigned"}</b></p></div>
      <div className="grid grid-cols-2 gap-2"><select value={status} onChange={event => setStatus(event.target.value)} className="input mt-0">{statuses.map(item => <option key={item}>{item}</option>)}</select><select value={priority} onChange={event => setPriority(event.target.value)} className="input mt-0">{priorities.map(item => <option key={item}>{item}</option>)}</select></div><button disabled={busy} onClick={() => act(() => supportApi.updateTicket(ticket.id, { status, priority }))} className="w-full rounded-xl border p-2 font-bold disabled:opacity-50">Save status and priority</button>
      <div className="flex gap-2"><select aria-label="Support agent" value={agentId} onChange={event => setAgentId(event.target.value)} className="input mt-0 min-w-0 flex-1"><option value="">Select active agent</option>{agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select><button disabled={busy || !agentId} onClick={() => act(() => supportApi.assign(ticket.id, agentId))} className="rounded-xl bg-teal-700 px-3 font-bold text-white disabled:opacity-50">Assign</button></div>
      <h3 className="font-black">Internal notes</h3>{internalNotes.map(item => <p key={item.id} className="rounded-xl bg-amber-50 p-3 text-sm">{item.note}</p>)}<form onSubmit={event => { event.preventDefault(); const value = note.trim(); if (value) act(() => supportApi.note(ticket.id, value)); setNote(""); }}><textarea required rows="3" value={note} onChange={event => setNote(event.target.value)} className="input" placeholder="Private note..."/><button disabled={busy} className="mt-2 w-full rounded-xl border py-2 font-bold disabled:opacity-50">Add note</button></form>
    </aside></div>
  </section></div>;
}
