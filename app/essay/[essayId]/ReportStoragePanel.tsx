"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export function ReportStoragePanel({ essayId }: { essayId: string }) {
  const [path, setPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadPath() {
    setLoading(true);
    const { data, error } = await supabase
      .from("essay_reports")
      .select("storage_path, updated_at")
      .eq("essay_id", essayId)
      .single();

    if (error) {
      setPath(null);
      setLoading(false);
      return;
    }

    setPath(data.storage_path);
    setLoading(false);
  }

  useEffect(() => {
    loadPath();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [essayId]);

  async function saveReport() {
    setMsg(null);
    setSaving(true);

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Você não está logado.");

      const r = await fetch("/api/report_pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ essayId }),
      });

      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha ao salvar PDF");

      await loadPath();
      setMsg("PDF salvo no Storage ✅");
    } catch (e: any) {
      setMsg(e?.message ?? "Erro");
    } finally {
      setSaving(false);
    }
  }

  async function downloadLast() {
    setMsg(null);
    try {
      if (!path) throw new Error("Ainda não existe PDF salvo.");
      const { data, error } = await supabase.storage
        .from("reports")
        .createSignedUrl(path, 60 * 15);

      if (error || !data?.signedUrl) throw new Error(error?.message ?? "Falha ao gerar link");

      window.open(data.signedUrl, "_blank");
    } catch (e: any) {
      setMsg(e?.message ?? "Erro");
    }
  }

  return (
    <div className="mt-4 rounded-2xl border p-4">
      <div className="text-sm font-medium">PDF salvo (Storage)</div>

      {loading ? (
        <div className="mt-2 text-sm opacity-70">Carregando…</div>
      ) : (
        <div className="mt-2 text-sm opacity-70">
          {path ? "Existe um PDF salvo para esta redação." : "Ainda não há PDF salvo."}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <button
          onClick={saveReport}
          disabled={saving}
          className="rounded-xl bg-black text-white px-4 py-2 disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Salvar/Atualizar PDF no Storage"}
        </button>

        <button
          onClick={downloadLast}
          disabled={!path}
          className="rounded-xl border px-4 py-2 disabled:opacity-50"
        >
          Baixar último PDF salvo
        </button>
      </div>

      {msg && <div className="mt-2 text-sm">{msg}</div>}
    </div>
  );
}
