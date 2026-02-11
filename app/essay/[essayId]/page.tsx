"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { TranscriptionEditor } from "./TranscriptionEditor";
import { GradePanel } from "./GradePanel";
import { PdfButton } from "./PdfButton";
import { ReportStoragePanel } from "./ReportStoragePanel";




type EssayRow = {
  id: string;
  student_name: string;
  class_name: string | null;
  theme: string | null;
  status: string;
  storage_path: string;
  created_at: string;
};

export default function EssayPage() {
  const router = useRouter();
  const params = useParams();
  const essayId = params.essayId as string;

  const [essay, setEssay] = useState<EssayRow | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [transcribing, setTranscribing] = useState(false);

  async function load() {
    setLoading(true);
    setMsg(null);

    // garantir login
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      router.push("/login");
      return;
    }

    // carregar registro
    const { data, error } = await supabase
      .from("essays")
      .select(
        "id, student_name, class_name, theme, status, storage_path, created_at"
      )
      .eq("id", essayId)
      .single();

    if (error || !data) {
      setMsg(error?.message ?? "Redação não encontrada.");
      setLoading(false);
      return;
    }

    setEssay(data as EssayRow);

    // gerar link assinado do arquivo (bucket private)
    const { data: urlData, error: urlErr } = await supabase.storage
      .from("essays")
      .createSignedUrl((data as any).storage_path, 60 * 15); // 15 min

    if (urlErr || !urlData?.signedUrl) {
      setMsg(
        urlErr?.message ??
          "Não consegui gerar URL assinada. (Possível policy do Storage faltando.)"
      );
      setLoading(false);
      return;
    }

    setSignedUrl(urlData.signedUrl);
    setLoading(false);
  }

  async function handleTranscribe() {
    setMsg(null);
    setTranscribing(true);

    try {
      const r = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ essayId }),
      });

      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha ao transcrever");

      // recarrega a página (atualiza URL e dados)
      await load();
    } catch (e: any) {
      setMsg(e?.message ?? "Erro ao transcrever");
    } finally {
      setTranscribing(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [essayId]);

  if (loading) return <div className="p-6">Carregando redação…</div>;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {essay?.student_name ?? "Redação"}
          </h1>
          <div className="text-sm opacity-70">
            {essay?.class_name ?? "—"} • {essay?.theme ?? "Tema: —"} •{" "}
            {essay?.created_at
              ? new Date(essay.created_at).toLocaleString()
              : ""}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => router.push("/")}
            className="rounded-xl border px-4 py-2"
          >
            Voltar
          </button>
          <button onClick={load} className="rounded-xl border px-4 py-2">
            Recarregar
          </button>
        </div>
      </div>

      {/* Mensagem */}
      {msg && (
        <div className="mt-4 rounded-xl border p-3 text-sm text-red-600">
          {msg}
        </div>
      )}

      {/* Conteúdo */}
      <div className="mt-6 grid md:grid-cols-2 gap-6">
        {/* Coluna esquerda: imagem */}
        <div className="rounded-2xl border p-3">
          <div className="text-sm font-medium mb-2">Imagem</div>

          {signedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={signedUrl}
              alt="Redação"
              className="w-full rounded-xl border"
            />
          ) : (
            <div className="text-sm opacity-70">
              Sem URL assinada para mostrar a imagem.
            </div>
          )}
        </div>

        {/* Coluna direita: transcrição */}
        <div className="rounded-2xl border p-4">
          <div className="text-sm font-medium mb-2">Transcrição</div>

          <button
            onClick={handleTranscribe}
            disabled={transcribing}
            className="rounded-xl bg-black text-white px-4 py-3 disabled:opacity-50"
          >
            {transcribing ? "Transcrevendo..." : "Transcrever agora"}
          </button>

          <TranscriptionEditor essayId={essayId} />
          <GradePanel essayId={essayId} />
          <PdfButton essayId={essayId} />
          <ReportStoragePanel essayId={essayId} />

        </div>
      </div>
    </div>
  );
}
