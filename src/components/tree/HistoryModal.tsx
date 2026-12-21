"use client";

import { useEffect, useState } from "react";
import { History, RotateCcw, X } from "lucide-react";
import type { AuditLogEntry } from "@/lib/db/repository";

interface HistoryModalProps {
  open: boolean;
  token: string;
  onRestore: (auditLogId: string) => Promise<void>;
  onClose: () => void;
}

export function HistoryModal(props: HistoryModalProps) {
  if (!props.open) return null;
  return (
    <HistoryModalContent
      key={props.token}
      token={props.token}
      onRestore={props.onRestore}
      onClose={props.onClose}
    />
  );
}

function HistoryModalContent({
  token,
  onRestore,
  onClose,
}: Omit<HistoryModalProps, "open">) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/trees/${token}/history`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) throw new Error(data.error ?? "Could not load history.");
        setLogs(Array.isArray(data.logs) ? data.logs : []);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load history.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[82vh] w-full max-w-lg flex-col rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-teal-700" />
            <h2 className="text-lg font-bold text-slate-900">
              Activity &amp; Undo History
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close history modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {loading && (
            <p className="py-8 text-center text-xs text-slate-500">
              Loading recent changes...
            </p>
          )}
          {error && (
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}
          {!loading && !error && logs.length === 0 && (
            <p className="py-8 text-center text-xs text-slate-500">
              No recorded activity yet.
            </p>
          )}
          {!loading &&
            logs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {entry.summary}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {entry.actorRole} · {new Date(entry.createdAt).toLocaleString()}
                  </p>
                </div>
                {entry.canRestore && (
                  <button
                    type="button"
                    disabled={restoringId !== null}
                    onClick={async () => {
                      setRestoringId(entry.id);
                      setError(null);
                      try {
                        await onRestore(entry.id);
                        onClose();
                      } catch (err) {
                        setError(
                          err instanceof Error ? err.message : "Restore failed."
                        );
                      } finally {
                        setRestoringId(null);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {restoringId === entry.id ? "Restoring..." : "Restore"}
                  </button>
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
