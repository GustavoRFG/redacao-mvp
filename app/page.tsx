"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

type EssayRow = {
  id: string;
  student_name: string;
  grade_year: number | null;
  class_section: string | null;
  class_name: string | null;
  theme: string | null;
  status: string;
  created_at: string;
};

function normSection(s: string) {
  return s.trim().toUpperCase().slice(0, 2);
}

export default function HomePage() {
  const router = useRouter();

  // Upload
  const [studentName, setStudentName] = useState("");
  const [theme, setTheme] = useState("");
  const [file, setFile] = useState<File | null>(null);

  // Turma (separado)
  const [gradeYear, setGradeYear] = useState<number>(11);
  const [classSection, setClassSection] = useState<string>("A");
  const [showAll, setShowAll] = useState(false);

  // Lista
  const [items, setItems] = useState<EssayRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busyUpload, setBusyUpload] = useState(false);

  async function requireLogin() {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      router.push("/login");
      return null;
    }
    return data.user;
  }

  async function loadList() {
    setLoading(true);
    setMsg(null);

    const user = await requireLogin();
    if (!user) return;

    let q = supabase
      .from("essays")
      .select(
        "id, student_name, grade_year, class_section, class_name, theme, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50);

    if (!showAll) {
      q = q.eq("grade_year", gradeYear).eq("class_section", normSection(classSection));
    }

    const { data, error } = await q;
    if (error) {
      setMsg(error.message);
      setItems([]);
      setLoading(false);
      return;
    }

    setItems((data ?? []) as EssayRow[]);
    setLoading(false);
  }

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gradeYear, classSection, showAll]);

  async function onUpload() {
    setMsg(null);

    const user = await requireLogin();
    if (!user) return;

    if (!studentName.trim()) {
      setMsg("Digite o nome do aluno.");
      return;
    }
    if (!file) {
      setMsg("Selecione um arquivo (imagem/PDF).");
      return;
    }

    setBusyUpload(true);

    try {
      const essayId = crypto.randomUUID();

      const ext =
        (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "") ||
        (file.type.includes("png") ? "png" : file.type.includes("pdf") ? "pdf" : "jpg");

      const section = normSection(classSection);
      const classLabel = `${gradeYear}º ${section}`; // opcional, pra exibir humano
      const storagePath = `${user.id}/${essayId}.${ext}`;

      // 1) Upload arquivo no bucket essays (private)
      const up = await supabase.storage.from("essays").upload(storagePath, file, {
        upsert: false,
        contentType: file.type || "application/octet-stream",
        cacheControl: "3600",
      });

      if (up.error) throw new Error(up.error.message);

      // 2) Inserir registro no banco
      const { error: insErr } = await supabase.from("essays").insert({
        id: essayId,
        student_name: studentName.trim(),
        grade_year: gradeYear,
        class_section: section,
        class_name: classLabel,
        theme: theme.trim() ? theme.trim() : null,
        status: "uploaded",
        storage_path: storagePath,
      });

      if (insErr) throw new Error(insErr.message);

      // limpar form + atualizar lista
      setStudentName("");
      setTheme("");
      setFile(null);

      await loadList();

      // ir direto pra página da redação
      router.push(`/essay/${essayId}`);
    } catch (e: any) {
      setMsg(e?.message ?? "Falha no upload.");
    } finally {
      setBusyUpload(false);
    }
  }

  async function onSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Redações</h1>
          <div className="text-sm opacity-70 mt-1">
            {showAll ? "Mostrando: todas" : `Turma selecionada: ${gradeYear}º ${normSection(classSection)}`}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => router.push("/export")}
            className="rounded-xl border px-4 py-2"
          >
            Exportar CSV
          </button>
          <button onClick={onSignOut} className="rounded-xl border px-4 py-2">
            Sair
          </button>
        </div>
      </div>

      {/* Filtro turma */}
      <div className="mt-6 rounded-2xl border p-4">
        <div className="text-sm font-medium">Turma</div>

        <div className="mt-3 grid md:grid-cols-3 gap-3">
          <div>
            <div className="text-sm opacity-70 mb-1">Ano (1–12)</div>
            <input
              className="w-full rounded-xl border p-3"
              value={String(gradeYear)}
              onChange={(e) => setGradeYear(Number(e.target.value || "0"))}
              inputMode="numeric"
            />
          </div>

          <div>
            <div className="text-sm opacity-70 mb-1">Turma (A/B/C…)</div>
            <input
              className="w-full rounded-xl border p-3"
              value={classSection}
              onChange={(e) => setClassSection(e.target.value)}
            />
          </div>

          <label className="flex items-end gap-2 select-none">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => setShowAll(e.target.checked)}
              className="h-4 w-4"
            />
            <span className="text-sm">Ver todas</span>
          </label>
        </div>
      </div>

      {/* Upload */}
      <div className="mt-6 rounded-2xl border p-4">
        <div className="text-sm font-medium">Enviar 1 redação</div>

        <div className="mt-3 grid md:grid-cols-3 gap-3">
          <input
            className="rounded-xl border p-3"
            placeholder="Nome do aluno"
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
          />
          <input
            className="rounded-xl border p-3"
            placeholder="Tema (opcional)"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          />
          <input
            type="file"
            accept="image/*,application/pdf"
            className="rounded-xl border p-3"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="mt-3">
          <button
            onClick={onUpload}
            disabled={busyUpload}
            className="rounded-xl bg-black text-white px-5 py-3 disabled:opacity-50"
          >
            {busyUpload ? "Enviando..." : "Upload"}
          </button>
        </div>

        {msg && (
          <div className="mt-3 rounded-xl border p-3 text-sm text-red-600">
            {msg}
          </div>
        )}
      </div>

      {/* Últimas */}
      <div className="mt-6 rounded-2xl border">
        <div className="border-b p-4 font-medium">Últimas</div>

        {loading ? (
          <div className="p-4 text-sm opacity-70">Carregando…</div>
        ) : items.length === 0 ? (
          <div className="p-4 text-sm opacity-70">Nenhuma redação ainda.</div>
        ) : (
          <div className="divide-y">
            {items.map((e) => {
              const turma =
                e.grade_year && e.class_section
                  ? `${e.grade_year}º ${String(e.class_section).toUpperCase()}`
                  : e.class_name ?? "—";

              return (
                <button
                  key={e.id}
                  className="w-full text-left p-4 hover:bg-black/5"
                  onClick={() => router.push(`/essay/${e.id}`)}
                >
                  <div className="font-medium">{e.student_name}</div>
                  <div className="text-sm opacity-70">
                    {turma} •{" "}
                    {e.created_at ? new Date(e.created_at).toLocaleString() : ""}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
