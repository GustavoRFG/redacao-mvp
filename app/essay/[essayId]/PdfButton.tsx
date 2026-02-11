"use client";

import { useState } from "react";

export function PdfButton({ essayId }: { essayId: string }) {
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function downloadPdf() {
    setMsg(null);
    setLoading(true);

    try {
      const r = await fetch("/api/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ essayId }),
      });

      if (!r.ok) {
        const j = await r.json().catch(() => null);
        throw new Error(j?.error ?? "Falha ao gerar PDF");
      }

      const blob = await r.blob();
      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = `devolutiva_${essayId.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      URL.revokeObjectURL(url);
    } catch (e: any) {
      setMsg(e?.message ?? "Erro ao gerar PDF");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-4">
      <button
        onClick={downloadPdf}
        disabled={loading}
        className="rounded-xl border px-4 py-2 disabled:opacity-50"
      >
        {loading ? "Gerando PDF..." : "Baixar devolutiva em PDF"}
      </button>
      {msg && <div className="mt-2 text-sm text-red-600">{msg}</div>}
    </div>
  );
}
