"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export default function ExportPage() {
  const [year, setYear] = useState("11");
  const [section, setSection] = useState("A");
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function download() {
    setMsg(null);
    setLoading(true);

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Você não está logado.");

      const url = `/api/export_csv?year=${encodeURIComponent(year)}&section=${encodeURIComponent(
        section.trim().toUpperCase()
      )}`;

      const r = await fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!r.ok) {
        const j = await r.json().catch(() => null);
        throw new Error(j?.error ?? "Falha ao exportar CSV");
      }

      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `turma_${year}_${section.trim().toUpperCase()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
    } catch (e: any) {
      setMsg(e?.message ?? "Erro");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 max-w-xl mx-auto">
      <h1 className="text-2xl font-semibold">Exportar CSV por turma</h1>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <div>
          <div className="text-sm opacity-70 mb-1">Ano (ex: 11)</div>
          <input
            className="w-full rounded-xl border p-3"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </div>
        <div>
          <div className="text-sm opacity-70 mb-1">Turma (A/B/...)</div>
          <input
            className="w-full rounded-xl border p-3"
            value={section}
            onChange={(e) => setSection(e.target.value)}
          />
        </div>
      </div>

      <button
        onClick={download}
        disabled={loading}
        className="mt-4 rounded-xl bg-black text-white px-4 py-3 disabled:opacity-50"
      >
        {loading ? "Gerando..." : "Baixar CSV"}
      </button>

      {msg && <div className="mt-3 text-sm text-red-600">{msg}</div>}
    </div>
  );
}
