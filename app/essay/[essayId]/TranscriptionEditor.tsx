"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export function TranscriptionEditor({ essayId }: { essayId: string }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadText() {
    setLoading(true);
    setMsg(null);

    const { data, error } = await supabase
      .from("essay_text")
      .select("final_text")
      .eq("essay_id", essayId)
      .single();

    if (error) {
      // se ainda não tiver transcrição, não é erro grave
      setText("");
      setLoading(false);
      return;
    }

    setText(data?.final_text ?? "");
    setLoading(false);
  }

  useEffect(() => {
    loadText();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [essayId]);

  async function save() {
    setMsg(null);
    const { error } = await supabase.from("essay_text").upsert({
      essay_id: essayId,
      final_text: text,
      reviewed_by_teacher: true,
    });

    if (error) return setMsg(error.message);
    setMsg("Salvo ✅");
  }

  if (loading) return <div className="mt-3 text-sm opacity-70">Carregando texto…</div>;

  return (
    <div className="mt-4">
      <textarea
        className="w-full min-h-[280px] rounded-xl border p-3 font-mono text-sm"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Clique em Transcrever para preencher automaticamente…"
      />
      <div className="mt-2 flex items-center gap-2">
        <button onClick={save} className="rounded-xl border px-4 py-2">
          Salvar revisão
        </button>
        {msg && <div className="text-sm opacity-70">{msg}</div>}
      </div>
    </div>
  );
}
