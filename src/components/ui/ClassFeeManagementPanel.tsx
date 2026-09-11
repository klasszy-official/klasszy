"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, IndianRupee, Loader2, Send, Wallet } from "lucide-react";
import type { Student } from "@/context/AppContext";

type Props = {
  classLabel: string;
  students: Student[];
  updateStudent: (id: string, data: Partial<Student>) => Promise<void>;
  sendNotification: (data: {
    title: string;
    message: string;
    type: "fee" | "general" | "instruction";
    targetType: "student" | "class";
    targetId: string;
    feeAmount?: number;
    dueDate?: string;
    paymentNote?: string;
    audienceScope?: "all" | "selected";
    targetStudentIds?: string[];
  }) => Promise<void>;
  showAlert: (title: string, message: string, type?: "success" | "error") => void;
  onBack: () => void;
};

type FeeDraft = { totalFee: string; remainingFee: string };

function toDraft(s: Student): FeeDraft {
  return {
    totalFee: s.totalFee != null ? String(s.totalFee) : "",
    remainingFee: s.remainingFee != null ? String(s.remainingFee) : "",
  };
}

export default function ClassFeeManagementPanel({
  classLabel,
  students,
  updateStudent,
  sendNotification,
  showAlert,
  onBack,
}: Props) {
  const sorted = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const [drafts, setDrafts] = useState<Record<string, FeeDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const next: Record<string, FeeDraft> = {};
    for (const s of sorted) next[s.id] = toDraft(s);
    setDrafts(next);
    setSelectedIds(sorted.filter((s) => (s.remainingFee ?? 0) > 0).map((s) => s.id));
  }, [sorted]);

  const setField = (id: string, field: keyof FeeDraft, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { totalFee: "", remainingFee: "" }), [field]: value },
    }));
  };

  const parseAmount = (raw: string): number | undefined => {
    const t = raw.trim();
    if (!t) return undefined;
    const n = Number(t);
    if (Number.isNaN(n) || n < 0) throw new Error("Amount must be a valid non-negative number.");
    return n;
  };

  const saveStudentFees = async (student: Student) => {
    const draft = drafts[student.id] || toDraft(student);
    try {
      const totalFee = parseAmount(draft.totalFee);
      const remainingFee = parseAmount(draft.remainingFee);
      if (totalFee != null && remainingFee != null && remainingFee > totalFee) {
        showAlert("Invalid fees", "Remaining fee cannot be greater than total fee.", "error");
        return;
      }
      setSavingId(student.id);
      await updateStudent(student.id, {
        totalFee: totalFee ?? 0,
        remainingFee: remainingFee ?? 0,
      });
      showAlert("Saved", `Fees updated for ${student.name}.`, "success");
    } catch (e) {
      showAlert("Error", e instanceof Error ? e.message : "Could not save fees.", "error");
    } finally {
      setSavingId(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === sorted.length) setSelectedIds([]);
    else setSelectedIds(sorted.map((s) => s.id));
  };

  const sendReminders = async () => {
    if (selectedIds.length === 0) {
      showAlert("Pick students", "Select at least one student to remind.", "error");
      return;
    }

    const targets = sorted.filter((s) => selectedIds.includes(s.id));
    const missing = targets.filter((s) => {
      const rem = drafts[s.id]?.remainingFee ?? String(s.remainingFee ?? "");
      return !rem.trim() || Number(rem) <= 0;
    });
    if (missing.length > 0) {
      showAlert(
        "Missing remaining fee",
        `Set a remaining fee > 0 for: ${missing.map((s) => s.name).join(", ")}`,
        "error"
      );
      return;
    }

    setSending(true);
    try {
      for (const student of targets) {
        const draft = drafts[student.id] || toDraft(student);
        // Persist latest draft before sending
        const totalFee = parseAmount(draft.totalFee) ?? student.totalFee ?? 0;
        const remainingFee = parseAmount(draft.remainingFee) ?? student.remainingFee ?? 0;
        await updateStudent(student.id, { totalFee, remainingFee });

        const paid = Math.max(0, totalFee - remainingFee);
        const message =
          `Fee reminder for ${student.name}.\n` +
          `Total fee: ₹${totalFee}\n` +
          `Paid: ₹${paid}\n` +
          `Remaining: ₹${remainingFee}\n` +
          `Please clear the pending dues at the earliest.`;

        await sendNotification({
          title: "Fee Reminder",
          message,
          type: "fee",
          targetType: "student",
          targetId: student.id,
          feeAmount: remainingFee,
          audienceScope: "selected",
          targetStudentIds: [student.id],
          paymentNote: totalFee > 0 ? `Total fee ₹${totalFee}` : undefined,
        });
      }
      showAlert("Sent!", `Fee reminders sent to ${targets.length} parent(s).`, "success");
    } catch (e) {
      showAlert("Failed", e instanceof Error ? e.message : "Could not send reminders.", "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pb-36">
      <div className="mb-6 flex items-center gap-4">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-sm active:scale-90"
        >
          <ArrowLeft className="h-5 w-5 text-gray-700" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-black text-gray-900">Fee Management</h2>
          <p className="truncate text-sm text-gray-400">{classLabel}</p>
        </div>
      </div>

      <div className="mb-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={toggleSelectAll}
          className="rounded-2xl border border-gray-100 bg-white px-4 py-2 text-[10px] font-black uppercase tracking-widest text-gray-600"
        >
          {selectedIds.length === sorted.length ? "Clear selection" : "Select all"}
        </button>
        <button
          type="button"
          disabled={sending || selectedIds.length === 0}
          onClick={() => void sendReminders()}
          className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-white shadow-lg shadow-emerald-200 disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Send Reminder
        </button>
      </div>

      <div className="space-y-3">
        {sorted.map((student) => {
          const draft = drafts[student.id] || toDraft(student);
          const selected = selectedIds.includes(student.id);
          return (
            <div
              key={student.id}
              className={`rounded-[28px] border bg-white p-5 shadow-sm ${
                selected ? "border-emerald-200" : "border-gray-100"
              }`}
            >
              <div className="mb-4 flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleSelect(student.id)}
                  className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-gray-300 bg-white"
                  }`}
                  aria-label={`Select ${student.name}`}
                >
                  {selected ? "✓" : ""}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-emerald-50 text-sm font-black uppercase text-emerald-700">
                      {student.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={student.photoUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        student.name[0]
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-gray-900">{student.name}</p>
                      <p className="text-[10px] font-bold text-gray-400">
                        {student.username || student.id.slice(0, 8)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Total fee
                  </p>
                  <div className="relative">
                    <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={draft.totalFee}
                      onChange={(e) => setField(student.id, "totalFee", e.target.value)}
                      placeholder="0"
                      className="w-full rounded-2xl bg-gray-50 py-3 pl-8 pr-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    />
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Remaining
                  </p>
                  <div className="relative">
                    <Wallet className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={draft.remainingFee}
                      onChange={(e) => setField(student.id, "remainingFee", e.target.value)}
                      placeholder="0"
                      className="w-full rounded-2xl bg-gray-50 py-3 pl-8 pr-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={savingId === student.id}
                onClick={() => void saveStudentFees(student)}
                className="mt-3 w-full rounded-2xl bg-gray-900 py-3 text-[10px] font-black uppercase tracking-widest text-white disabled:opacity-50"
              >
                {savingId === student.id ? "Saving…" : "Save fees"}
              </button>
            </div>
          );
        })}

        {sorted.length === 0 && (
          <div className="rounded-[32px] border border-dashed border-gray-200 bg-white p-12 text-center">
            <Wallet className="mx-auto mb-3 h-10 w-10 text-gray-200" />
            <p className="font-black text-gray-900">No students in this class</p>
            <p className="mt-1 text-sm text-gray-400">Enroll students to manage fees.</p>
          </div>
        )}
      </div>
    </div>
  );
}
