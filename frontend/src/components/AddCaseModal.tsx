import React, { useState } from "react";
import { X, PlusCircle } from "lucide-react";
import { apiFetch } from "../lib/api";

export function AddCaseModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    loan_account_number: `LN-NBFC-${Math.floor(3000 + Math.random() * 6999)}`,
    borrower_name: "",
    phone: "+919820001122",
    email: "",
    address: "",
    city: "Mumbai",
    state: "Maharashtra",
    pin_code: "400050",
    preferred_language: "hi-IN",
    emi_amount: "10000",
    principal_outstanding: "140000",
    overdue_amount: "30000",
    dpd_days: "45",
    missed_emis: "3",
  });
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      await apiFetch("/api/cases", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          emi_amount: Number(form.emi_amount),
          principal_outstanding: Number(form.principal_outstanding),
          overdue_amount: Number(form.overdue_amount),
          dpd_days: Number(form.dpd_days),
          missed_emis: Number(form.missed_emis),
        }),
      });
      onCreated();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create case");
    } finally {
      setSaving(false);
    }
  };

  const set = (k: string, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-[#f6f4ee] border-2 border-slate-950 shadow-[8px_8px_0px_#0f172a] rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 bg-[#fffdf7] border-b-2 border-slate-950 flex justify-between items-center">
          <h3 className="text-sm font-black uppercase tracking-wide flex items-center gap-1.5">
            <PlusCircle className="w-4 h-4 text-emerald-700" /> Add Overdue Loan Account
          </h3>
          <button onClick={onClose} className="p-1 nb-btn bg-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-3 text-xs">
          {err && (
            <div className="p-2.5 rounded-lg bg-rose-300 border-2 border-slate-950 font-bold">{err}</div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Loan Account #" value={form.loan_account_number} onChange={(v) => set("loan_account_number", v)} required />
            <Field label="Borrower Name" value={form.borrower_name} onChange={(v) => set("borrower_name", v)} required placeholder="e.g. Rohan Kulkarni" />
            <Field label="Phone" value={form.phone} onChange={(v) => set("phone", v)} required />
            <Field label="Email" value={form.email} onChange={(v) => set("email", v)} placeholder="rohan@example.in" />
            <Field label="City" value={form.city} onChange={(v) => set("city", v)} required />
            <Field label="State" value={form.state} onChange={(v) => set("state", v)} required />
            <Field label="Pin Code" value={form.pin_code} onChange={(v) => set("pin_code", v)} required />
            <div>
              <label className="block font-bold text-slate-700 mb-1">Language</label>
              <select
                value={form.preferred_language}
                onChange={(e) => set("preferred_language", e.target.value)}
                className="w-full nb-input px-2.5 py-2 font-bold"
              >
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi</option>
                <option value="mr-IN">Marathi</option>
                <option value="ta-IN">Tamil</option>
                <option value="te-IN">Telugu</option>
                <option value="kn-IN">Kannada</option>
                <option value="bn-IN">Bengali</option>
                <option value="gu-IN">Gujarati</option>
              </select>
            </div>
            <Field label="EMI Amount (₹)" type="number" value={form.emi_amount} onChange={(v) => set("emi_amount", v)} required />
            <Field label="Overdue Amount (₹)" type="number" value={form.overdue_amount} onChange={(v) => set("overdue_amount", v)} required />
            <Field label="Principal (₹)" type="number" value={form.principal_outstanding} onChange={(v) => set("principal_outstanding", v)} required />
            <Field label="Days Past Due (DPD)" type="number" value={form.dpd_days} onChange={(v) => set("dpd_days", v)} required />
            <Field label="Missed EMIs" type="number" value={form.missed_emis} onChange={(v) => set("missed_emis", v)} required />
            <Field label="Address" value={form.address} onChange={(v) => set("address", v)} placeholder="Street / Area" />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 nb-btn bg-lime-300 text-slate-950 text-xs cursor-pointer"
          >
            {saving ? "Scoring & Creating..." : "Create Case (Auto-Scored & Duplicate-Checked)"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  placeholder = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block font-bold text-slate-700 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        placeholder={placeholder}
        className="w-full nb-input px-2.5 py-2 font-bold"
      />
    </div>
  );
}
