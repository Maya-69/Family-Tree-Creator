"use client";

import { useState } from "react";
import type { Edge, Node } from "@xyflow/react";
import { Download, FileCode2, FileImage, Printer, X } from "lucide-react";
import { buildGedcom, buildTreeSvg } from "@/lib/graph/export";
import type {
  GenerationFlowData,
  PersonFlowData,
  UnionFlowData,
} from "@/lib/graph/layout";
import type { GraphState } from "@/lib/graph/types";

interface ExportModalProps {
  open: boolean;
  graph: GraphState;
  nodes: Node<PersonFlowData | UnionFlowData | GenerationFlowData>[];
  edges: Edge[];
  theme: "tile" | "organic";
  languageLabel: string;
  onClose: () => void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function safeSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "family-tree"
  );
}

export function ExportModal({
  open,
  graph,
  nodes,
  edges,
  theme,
  languageLabel,
  onClose,
}: ExportModalProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const slug = safeSlug(graph.title);
  const subtitle = `${graph.persons.length} members · ${languageLabel} · ${theme === "organic" ? "Organic Parchment" : "Structured Tile"}`;

  function getSvg() {
    return buildTreeSvg(graph.title, nodes, edges, { theme, subtitle });
  }

  function handleExportSvg() {
    const svg = getSvg();
    downloadBlob(
      new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
      `${slug}.svg`
    );
  }

  async function handleExportPng() {
    setBusy("png");
    setError(null);
    try {
      const svg = getSvg();
      const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new window.Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not render SVG to PNG."));
        img.src = url;
      });
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(8192, img.naturalWidth * scale);
      canvas.height = Math.min(8192, img.naturalHeight * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!pngBlob) throw new Error("PNG export failed.");
      downloadBlob(pngBlob, `${slug}.png`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PNG export failed.");
    } finally {
      setBusy(null);
    }
  }

  function handlePrintPdf() {
    const svg = getSvg();
    const win = window.open("", "_blank", "noopener,noreferrer");
    if (!win) {
      setError("Please allow pop-ups to open the print-ready PDF view.");
      return;
    }
    win.document.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${graph.title.replace(/</g, "&lt;")}</title>
<style>
  @page { size: landscape; margin: 12mm; }
  body { margin: 0; background: ${theme === "organic" ? "#f4ebd6" : "#faf8f3"}; display: flex; justify-content: center; align-items: flex-start; }
  svg { max-width: 100%; height: auto; }
</style>
</head>
<body>${svg}<script>window.onload=function(){window.print();};</script></body>
</html>`);
    win.document.close();
  }

  function handleExportGedcom() {
    const ged = buildGedcom(graph);
    downloadBlob(
      new Blob([ged], { type: "text/plain;charset=utf-8" }),
      `${slug}.ged`
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-teal-700" />
            <h2 className="text-lg font-bold text-slate-900">
              Export &amp; Print Tree
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close export modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-600">
          Downloads respect your current view ({languageLabel} ·{" "}
          {theme === "organic" ? "Organic Parchment" : "Structured Tile"} theme).
        </p>

        {error && (
          <p className="mt-3 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleExportSvg}
            className="flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 hover:bg-teal-50/40"
          >
            <FileCode2 className="h-5 w-5 text-teal-700" />
            <span className="mt-2 text-xs font-bold text-slate-900">
              SVG Vector
            </span>
            <span className="text-[11px] text-slate-500">
              Crisp at any print size
            </span>
          </button>

          <button
            type="button"
            disabled={busy === "png"}
            onClick={() => void handleExportPng()}
            className="flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 hover:bg-teal-50/40 disabled:opacity-50"
          >
            <FileImage className="h-5 w-5 text-teal-700" />
            <span className="mt-2 text-xs font-bold text-slate-900">
              {busy === "png" ? "Rendering..." : "PNG Image (2×)"}
            </span>
            <span className="text-[11px] text-slate-500">
              Easy to share on WhatsApp
            </span>
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 hover:bg-teal-50/40"
          >
            <Printer className="h-5 w-5 text-teal-700" />
            <span className="mt-2 text-xs font-bold text-slate-900">
              Print / Save PDF
            </span>
            <span className="text-[11px] text-slate-500">
              Landscape print layout
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportGedcom}
            className="flex flex-col items-start rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 hover:bg-teal-50/40"
          >
            <Download className="h-5 w-5 text-teal-700" />
            <span className="mt-2 text-xs font-bold text-slate-900">
              GEDCOM (.ged)
            </span>
            <span className="text-[11px] text-slate-500">
              Ancestry, Gramps, etc.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
