"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type Grade = {
  c1: number;
  c2: number;
  c3: number;
  c4: number;
  c5: number;
  total: number;
  teacher_feedback: string;
  updated_at?: string;
};

export function GradePanel({ essayId }: { essayId: string }) {
  const [grade, setGrade] = useState<Grade | null>(null);
  const [loading, setLoading] = useState(true);
  const [grading, setGrading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadGrade() {
    setLoading(true);
    setMsg(null);

    const { data, error } = await supabase
      .from("essay_grade_final")
      .select("c1,c2,c3,c4,c5,total,teacher_feedback,updated_at")
      .eq("essay_id", essayId)
      .single();

    if (error) {
      setGrade(null);
      setLoading(false);
      return;
    }

    setGrade(data as Grade);
    setLoading(false);
  }

  useEffect(() => {
    loadGrade();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [essayId]);

  async function gradeNow() {
    setMsg(null);
    setGrading(true);

    try {
      const r = await fetch("/api/grade_enem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ essayId }),
      });

      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha ao corrigir");

      await loadGrade();
    } catch (e: any) {
      setMsg(e?.message ?? "Erro ao corrigir");
    } finally {
      setGrading(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-medium">Correção ENEM</div>
        <button
          onClick={gradeNow}
          disabled={grading}
          className="rounded-xl bg-black text-white px-4 py-2 disabled:opacity-50"
        >
          {grading ? "Corrigindo..." : "Corrigir ENEM"}
        </button>
      </div>

      {msg && <div className="mt-3 text-sm text-red-600">{msg}</div>}

      {loading ? (
        <div className="mt-3 text-sm opacity-70">Carregando nota…</div>
      ) : !grade ? (
        <div className="mt-3 text-sm opacity-70">
          Ainda não há correção salva. Clique em “Corrigir ENEM”.
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="text-3xl font-semibold">{grade.total}</div>

          <div className="grid grid-cols-5 gap-2 text-center">
            <div className="rounded-xl border p-2">
              <div className="text-xs opacity-70">C1</div>
              <div className="font-semibold">{grade.c1}</div>
            </div>
            <div className="rounded-xl border p-2">
              <div className="text-xs opacity-70">C2</div>
              <div className="font-semibold">{grade.c2}</div>
            </div>
            <div className="rounded-xl border p-2">
              <div className="text-xs opacity-70">C3</div>
              <div className="font-semibold">{grade.c3}</div>
            </div>
            <div className="rounded-xl border p-2">
              <div className="text-xs opacity-70">C4</div>
              <div className="font-semibold">{grade.c4}</div>
            </div>
            <div className="rounded-xl border p-2">
              <div className="text-xs opacity-70">C5</div>
              <div className="font-semibold">{grade.c5}</div>
            </div>
          </div>

          <div className="rounded-xl border p-3 whitespace-pre-wrap text-sm">
            {grade.teacher_feedback}
          </div>
        </div>
      )}
    </div>
  );
}
