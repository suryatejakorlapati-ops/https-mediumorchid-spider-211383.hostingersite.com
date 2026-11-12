import { useCallback, useEffect, useState } from "react";
import { FiCheckCircle, FiFileText, FiPlus, FiShield, FiX } from "react-icons/fi";
import { useToast } from "../../context/ToastContext";
import { apiMessage } from "../../lib/api";
import api from "../../lib/api";

const blank = { requestType: "Manufacturer", manufacturerUserId: "", manufacturerName: "", licenseNumber: "", licenseFile: null };
const tones = { Pending: "bg-amber-50 text-amber-700", Approved: "bg-emerald-50 text-emerald-700", Rejected: "bg-red-50 text-red-700" };

export default function ManufacturerAuthorizations() {
  const { toast } = useToast();
  const [manufacturers, setManufacturers] = useState([]), [requests, setRequests] = useState([]), [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [fileName, setFileName] = useState("");
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [manufacturerResult, requestResult] = await Promise.all([api.get("/brand-authorizations/seller/manufacturers"), api.get("/brand-authorizations/seller/requests")]);
      setManufacturers(manufacturerResult.data.data); setRequests(requestResult.data.data);
    } catch (error) { if (!silent) toast(apiMessage(error), "error"); }
    finally { if (!silent) setLoading(false); }
  }, [toast]);
  useEffect(() => { load(); const timer = window.setInterval(() => load(true), 10000); return () => window.clearInterval(timer); }, [load]);
  const close = () => { setOpen(false); setForm(blank); setFileName(""); };
  const chooseFile = async file => {
    setFileName(file?.name || "");
    if (!file) return setForm(value => ({ ...value, licenseFile: null }));
    if (!new Set(["application/pdf", "image/png", "image/jpeg"]).has(file.type) || file.size > 4 * 1024 * 1024) { toast("Choose a PDF, PNG, or JPEG license file up to 4 MB.", "error"); setFileName(""); return; }
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
    setForm(value => ({ ...value, licenseFile: { name: file.name, data } }));
  };
  const submit = async event => {
    event.preventDefault(); setBusy(true);
    try { await api.post("/brand-authorizations/seller/requests", { ...form, licenseFile: form.licenseFile || undefined }); toast("Authorization request submitted."); close(); await load(); }
    catch (error) { toast(apiMessage(error), "error"); }
    finally { setBusy(false); }
  };
  const manufacturerRequest = form.requestType === "Manufacturer";
  return <div className="mx-auto max-w-6xl"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-widest text-violet-700">Seller workspace</p><h1 className="mt-1 text-3xl font-black">Manufacturer Approvals</h1><p className="mt-1 text-sm text-slate-500">Get brand authorization before listing products from onboarded manufacturers.</p></div><button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 font-bold text-white"><FiPlus/>New Authorization Request</button></div>
    <div className="mt-6 grid gap-4 sm:grid-cols-3">{[["Total requests", requests.length, FiFileText], ["Pending review", requests.filter(row => row.status === "Pending").length, FiShield], ["Approved brands", requests.filter(row => row.status === "Approved").length, FiCheckCircle]].map(([label, value, Icon]) => <div key={label} className="rounded-2xl border bg-white p-5 shadow-sm"><Icon className="text-teal-700"/><strong className="mt-3 block text-3xl">{value}</strong><span className="text-sm text-slate-500">{label}</span></div>)}</div>
    <section className="mt-6 overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="border-b p-5"><h2 className="font-black">My Requests</h2><p className="mt-1 text-sm text-slate-500">Status changes appear here as the manufacturer or Super Admin reviews each request.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-400"><tr>{["Manufacturer / Brand", "Request Type", "License", "Status", "Submitted", "Decision"].map(label => <th key={label} className="px-5 py-3">{label}</th>)}</tr></thead><tbody className="divide-y">{loading ? <tr><td colSpan="6" className="p-10 text-center text-slate-400">Loading requests…</td></tr> : requests.map(row => <tr key={row.id}><td className="px-5 py-4 font-bold">{row.onboardedManufacturerName || row.manufacturerName}</td><td className="px-5">{row.requestType === "External" ? "External license review" : "Manufacturer approval"}</td><td className="px-5">{row.licenseNumber || "—"}{row.licenseFileName && <small className="block text-slate-400">{row.licenseFileName}</small>}</td><td className="px-5"><span className={`rounded-full px-3 py-1 text-xs font-bold ${tones[row.status]}`}>{row.status}</span></td><td className="px-5 text-slate-500">{new Date(row.createdAt).toLocaleDateString("en-IN")}</td><td className="max-w-72 px-5 text-slate-600">{row.decisionNote || (row.status === "Pending" ? "Awaiting review" : "—")}</td></tr>)}{!loading && !requests.length && <tr><td colSpan="6" className="p-12 text-center text-slate-400">No requests yet. Select a manufacturer to get started.</td></tr>}</tbody></table></div></section>
    {open && <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/50 p-4"><section role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-3xl bg-white p-6 shadow-2xl"><header className="flex items-center justify-between"><div><h2 className="text-2xl font-black">Request Brand Authorization</h2><p className="mt-1 text-sm text-slate-500">Choose the approval path for this manufacturer.</p></div><button onClick={close} aria-label="Close"><FiX/></button></header><form onSubmit={submit} className="mt-5 space-y-4"><label className="block text-sm font-bold">Authorization type<select value={form.requestType} onChange={event => setForm({ ...blank, requestType: event.target.value })} className="input"><option value="Manufacturer">Onboarded manufacturer approval</option><option value="External">Other manufacturer · license review</option></select></label>{manufacturerRequest ? <label className="block text-sm font-bold">Manufacturer<select required value={form.manufacturerUserId} onChange={event => setForm({ ...form, manufacturerUserId: event.target.value })} className="input"><option value="">Select manufacturer</option>{manufacturers.map(item => <option key={item.userId} value={item.userId}>{item.companyName} · {item.manufacturerId}</option>)}</select><small className="font-normal text-slate-500">The manufacturer will receive this request in their Seller Requests tab.</small></label> : <><label className="block text-sm font-bold">Manufacturer / Brand Name<input required minLength="2" maxLength="160" value={form.manufacturerName} onChange={event => setForm({ ...form, manufacturerName: event.target.value })} className="input" placeholder="Enter the manufacturer name"/></label><label className="block text-sm font-bold">Manufacturer License Number<input required maxLength="120" value={form.licenseNumber} onChange={event => setForm({ ...form, licenseNumber: event.target.value })} className="input" placeholder="Enter license or authorization number"/></label><label className="block text-sm font-bold">License document <span className="font-normal text-slate-400">(optional)</span><input type="file" accept="application/pdf,image/png,image/jpeg" onChange={event => chooseFile(event.target.files?.[0])} className="mt-2 block w-full rounded-xl border p-3 text-sm"/>{fileName && <small className="mt-1 block text-slate-500">{fileName}</small>}<small className="mt-1 block font-normal text-slate-500">External brands require Super Admin review before products can be listed. PDF, PNG, or JPEG up to 4 MB.</small></label></>}<div className="flex justify-end gap-3 pt-2"><button type="button" onClick={close} className="rounded-xl border px-5 py-3 font-bold">Cancel</button><button disabled={busy} className="rounded-xl bg-teal-700 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? "Submitting…" : "Submit Request"}</button></div></form></section></div>}
  </div>;
}
