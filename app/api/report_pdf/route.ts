import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function wrapText(text: string, maxChars: number) {
  const words = text.replace(/\r/g, "").split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if (!w) continue;
    const test = line ? `${line} ${w}` : w;
    if (test.length > maxChars) {
      if (line) lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

async function getUserIdFromAuth(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return data.user.id;
}

async function buildPdfBytes(args: {
  studentName: string;
  classLabel: string;
  theme: string;
  createdAt: string;
  grade: { c1: number; c2: number; c3: number; c4: number; c5: number; total: number; feedback: string };
}) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const left = 50;
  const right = 545;
  let y = 800;

  const drawLine = (yy: number) => page.drawLine({ start: { x: left, y: yy }, end: { x: right, y: yy }, thickness: 1 });
  const drawText = (t: string, x: number, yy: number, size = 11, bold = false) =>
    page.drawText(t, { x, y: yy, size, font: bold ? fontBold : font });

  // Cabeçalho
  drawText("Devolutiva — Redação (ENEM)", left, y, 16, true);
  y -= 22;
  drawText("Colégio do Sol", left, y, 12, true);
  y -= 14;
  drawLine(y);
  y -= 18;

  // Identificação
  drawText(`Aluno: ${args.studentName}`, left, y, 11, true); y -= 14;
  drawText(`Turma: ${args.classLabel || "—"}`, left, y); y -= 14;
  drawText(`Tema: ${args.theme || "—"}`, left, y); y -= 14;
  drawText(`Data: ${args.createdAt || ""}`, left, y); y -= 18;

  drawLine(y); y -= 18;

  // Nota
  drawText(`Nota final: ${args.grade.total}`, left, y, 14, true);
  y -= 18;

  const cLine = `C1 ${args.grade.c1} | C2 ${args.grade.c2} | C3 ${args.grade.c3} | C4 ${args.grade.c4} | C5 ${args.grade.c5}`;
  drawText(cLine, left, y, 11);
  y -= 18;

  // Legenda
  drawText("Legenda das competências (ENEM):", left, y, 11, true);
  y -= 14;

  const legend = [
    "C1: Norma-padrão (gramática, ortografia, concordância).",
    "C2: Tema + repertório sociocultural produtivo.",
    "C3: Argumentação (coerência, organização de ideias).",
    "C4: Coesão (conectivos, encadeamento, progressão).",
    "C5: Intervenção (agente, ação, meio, finalidade, detalhamento; direitos humanos).",
  ];

  for (const l of legend) {
    const lines = wrapText(l, 95);
    for (const ln of lines) {
      if (y < 360) break;
      drawText(ln, left, y, 9);
      y -= 11;
    }
  }

  y -= 6;
  drawLine(y);
  y -= 18;

  // Feedback (limitado p/ 1 página)
  drawText("Feedback (professor):", left, y, 12, true);
  y -= 16;

  const feedbackLines = wrapText(args.grade.feedback || "", 95);
  let used = 0;
  const maxLines = 42;

  for (const line of feedbackLines) {
    if (y < 80) break;
    if (used >= maxLines) break;
    drawText(line, left, y, 10);
    y -= 12;
    used++;
  }

  if (used < feedbackLines.length && y >= 80) {
    drawText("(...feedback completo disponível no sistema)", left, y, 9);
  }

  return await pdfDoc.save();
}

export async function POST(req: Request) {
  try {
    const userId = await getUserIdFromAuth(req);
    if (!userId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

    const { essayId } = await req.json();
    if (!essayId) return NextResponse.json({ error: "essayId ausente" }, { status: 400 });

    // garantir que a redação é do usuário
    const { data: essay, error: e1 } = await supabaseAdmin
      .from("essays")
      .select("id, owner_id, student_name, grade_year, class_section, class_name, theme, created_at")
      .eq("id", essayId)
      .single();

    if (e1 || !essay) return NextResponse.json({ error: "Redação não encontrada" }, { status: 404 });
    if (essay.owner_id !== userId) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });

    const { data: gradeRow } = await supabaseAdmin
      .from("essay_grade_final")
      .select("c1,c2,c3,c4,c5,total,teacher_feedback")
      .eq("essay_id", essayId)
      .single();

    if (!gradeRow) {
      return NextResponse.json({ error: "Sem correção salva ainda." }, { status: 400 });
    }

    const classLabel =
      (essay.grade_year && essay.class_section)
        ? `${essay.grade_year}º ${String(essay.class_section).toUpperCase()}`
        : (essay.class_name ?? "—");

    const createdAt = essay.created_at ? new Date(essay.created_at).toLocaleString() : "";

    const pdfBytes = await buildPdfBytes({
      studentName: essay.student_name || "Aluno",
      classLabel,
      theme: essay.theme ?? "",
      createdAt,
      grade: {
        c1: gradeRow.c1,
        c2: gradeRow.c2,
        c3: gradeRow.c3,
        c4: gradeRow.c4,
        c5: gradeRow.c5,
        total: gradeRow.total,
        feedback: gradeRow.teacher_feedback ?? "",
      },
    });

    // upload no bucket reports
    const path = `${userId}/${essayId}.pdf`;

    const up = await supabaseAdmin.storage
      .from("reports")
      .upload(path, Buffer.from(pdfBytes), {
        contentType: "application/pdf",
        upsert: true,
        cacheControl: "3600",
      });

    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });

    // registrar path no banco
    const { error: e2 } = await supabaseAdmin.from("essay_reports").upsert({
      owner_id: userId,
      essay_id: essayId,
      storage_path: path,
      updated_at: new Date().toISOString(),
    });

    if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });

    return NextResponse.json({ ok: true, path });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Erro inesperado" }, { status: 500 });
  }
}
