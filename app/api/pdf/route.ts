import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// util: quebra texto em linhas (wrap simples)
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
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// util: sanitiza nome do arquivo
function safeFilename(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 60);
}

export async function POST(req: Request) {
  try {
    const { essayId } = await req.json();
    if (!essayId) {
      return NextResponse.json({ error: "essayId ausente" }, { status: 400 });
    }

    // 1) buscar dados principais
    const { data: essay, error: e1 } = await supabaseAdmin
      .from("essays")
      .select("id, student_name, class_name, theme, created_at")
      .eq("id", essayId)
      .single();

    if (e1 || !essay) {
      return NextResponse.json({ error: e1?.message ?? "Redação não encontrada" }, { status: 404 });
    }

    const { data: textRow } = await supabaseAdmin
      .from("essay_text")
      .select("final_text")
      .eq("essay_id", essayId)
      .single();

    const finalText = (textRow?.final_text ?? "").trim();

    const { data: gradeRow } = await supabaseAdmin
      .from("essay_grade_final")
      .select("c1,c2,c3,c4,c5,total,teacher_feedback,updated_at")
      .eq("essay_id", essayId)
      .single();

    if (!gradeRow) {
      return NextResponse.json(
        { error: "Ainda não há correção salva. Clique em 'Corrigir ENEM' antes de gerar PDF." },
        { status: 400 }
      );
    }

    // (opcional) pegar o último grading_runs pra incluir listas extras se existirem
    const { data: lastRun } = await supabaseAdmin
      .from("grading_runs")
      .select("result_json, created_at")
      .eq("essay_id", essayId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const resultJson = (lastRun?.result_json ?? null) as any;

    // 2) gerar PDF
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]); // A4 (pt)

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let y = 800;
    const left = 50;
    const right = 545;
    const width = right - left;

    const drawLine = (yy: number) => {
      page.drawLine({ start: { x: left, y: yy }, end: { x: right, y: yy }, thickness: 1 });
    };

    const drawText = (t: string, x: number, yy: number, size = 11, bold = false) => {
      page.drawText(t, { x, y: yy, size, font: bold ? fontBold : font });
    };

    // Cabeçalho (edite aqui com nome/logo depois)
    drawText("Devolutiva — Redação (ENEM)", left, y, 16, true);
    y -= 22;
    drawText("Colégio do Sol", left, y, 12, true);
    y -= 14;
    drawLine(y);
    y -= 18;

    // Identificação
    const dt = essay.created_at ? new Date(essay.created_at).toLocaleString() : "";
    drawText(`Aluno: ${essay.student_name}`, left, y, 11, true);
    y -= 14;
    drawText(`Turma: ${essay.class_name ?? "—"}`, left, y);
    y -= 14;
    drawText(`Tema: ${essay.theme ?? "—"}`, left, y);
    y -= 14;
    drawText(`Data: ${dt}`, left, y);
    y -= 18;

    drawLine(y);
    y -= 18;

    // Nota
    drawText(`Nota final: ${gradeRow.total}`, left, y, 14, true);
    y -= 18;

    // C1..C5
    const cLine = `C1 ${gradeRow.c1} | C2 ${gradeRow.c2} | C3 ${gradeRow.c3} | C4 ${gradeRow.c4} | C5 ${gradeRow.c5}`;
    drawText(cLine, left, y, 11);
    y -= 18;

    drawLine(y);
    y -= 18;
    
    drawText("Legenda das competências (ENEM):", left, y, 11, true);
    y -= 14;

    const legend = [
      "C1: Domínio da norma-padrão (gramática, ortografia, concordância).",
      "C2: Compreensão do tema e repertório sociocultural produtivo.",
      "C3: Argumentação (seleção e organização de ideias, coerência).",
      "C4: Coesão textual (conectivos, progressão, encadeamento).",
      "C5: Proposta de intervenção (agente, ação, meio, finalidade, detalhamento, direitos humanos).",
    ];

    for (const l of legend) {
      if (y < 120) break;
      const lines = wrapText(l, 95);
      for (const ln of lines) {
        if (y < 120) break;
        drawText(ln, left, y, 9);
        y -= 11;
      }
    }

    y -= 8;
    drawLine(y);
    y -= 18;


    // Feedback
    drawText("Feedback (professor):", left, y, 12, true);
    y -= 16;

    
    const feedbackLines = wrapText(String(gradeRow.teacher_feedback ?? ""), 95);

    // limite de linhas de feedback na 1 página
    let used = 0;
    const maxLines = 40;

    for (const line of feedbackLines) {
      if (y < 80) break;
      if (used >= maxLines) break;
      drawText(line, left, y, 10);
      y -= 12;
      used++;
    }

    if (used < feedbackLines.length) {
      drawText("(...feedback completo disponível no sistema)", left, y, 9);
      y -= 12;
    }


    y -= 10;
    drawLine(y);
    y -= 18;

    // Extras (se existirem no result_json)
    const addBulletSection = (title: string, items: string[]) => {
      if (!items?.length) return;
      drawText(title, left, y, 12, true);
      y -= 14;
      for (const it of items.slice(0, 10)) {
        if (y < 80) break;
        const lines = wrapText(`• ${it}`, 95);
        for (const ln of lines) {
          if (y < 80) break;
          drawText(ln, left, y, 10);
          y -= 12;
        }
      }
      y -= 8;
    };

    if (resultJson) {
      addBulletSection("Pontos fortes:", Array.isArray(resultJson.strengths) ? resultJson.strengths : []);
      addBulletSection("Pontos a melhorar:", Array.isArray(resultJson.improvements) ? resultJson.improvements : []);
      addBulletSection("Sugestões práticas:", Array.isArray(resultJson.suggestions) ? resultJson.suggestions : []);
      if (y > 120) {
        drawLine(y);
        y -= 18;
      }
    }



    const pdfBytes = await pdfDoc.save();

    // 3) responder como PDF (download)
    const fileBase = safeFilename(essay.student_name || "aluno");
    const filename = `${fileBase}_ENEM_${essayId.slice(0, 8)}.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Erro inesperado" }, { status: 500 });
  }
}
