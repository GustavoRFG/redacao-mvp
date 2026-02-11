import { NextResponse } from "next/server";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs"; // garante Node no Vercel (não Edge)

function getOpenAIClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY não configurada no ambiente.");
  return new OpenAI({ apiKey });
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL não configurada.");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  return createClient(url, key);
}

type EnemResult = {
  c1: number; // 0..200
  c2: number;
  c3: number;
  c4: number;
  c5: number;
  total: number;
  feedback: string; // devolutiva completa
  strengths: string[]; // pontos fortes
  improvements: string[]; // pontos a melhorar
  suggestions: string[]; // sugestões práticas
};

export async function POST(req: Request) {
  try {
    const openai = getOpenAIClient();          // ✅ aqui (lazy)
    const supabaseAdmin = getSupabaseAdmin();  // ✅ aqui (lazy)

    const { essayId } = await req.json();
    if (!essayId) {
      return NextResponse.json({ error: "essayId ausente" }, { status: 400 });
    }

    // 1) buscar redação + owner
    const { data: essay, error: e1 } = await supabaseAdmin
      .from("essays")
      .select("id, owner_id")
      .eq("id", essayId)
      .single();

    if (e1 || !essay) {
      return NextResponse.json(
        { error: e1?.message ?? "Redação não encontrada" },
        { status: 404 }
      );
    }

    const ownerId = essay.owner_id as string;

    // 2) buscar texto final (já revisado/ajustado)
    const { data: et, error: e2 } = await supabaseAdmin
      .from("essay_text")
      .select("final_text, reviewed_by_teacher")
      .eq("essay_id", essayId)
      .single();

    if (e2 || !et?.final_text) {
      return NextResponse.json(
        { error: "Texto não encontrado. Faça a transcrição primeiro." },
        { status: 400 }
      );
    }

    const finalText = et.final_text as string;

    // 3) Correção ENEM (JSON estruturado)
    const resp = await openai.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text:
                "Você é um corretor especialista do ENEM. Avalie a redação abaixo nas 5 competências (C1..C5), " +
                "com notas em múltiplos de 40 entre 0 e 200. " +
                "Seja criterioso e profissional. " +
                "Devolva feedback claro e útil para o aluno. " +
                "Responda em JSON seguindo EXATAMENTE o schema.\n\n" +
                "REDAÇÃO:\n" +
                finalText,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "enem_grade",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              c1: { type: "integer", minimum: 0, maximum: 200 },
              c2: { type: "integer", minimum: 0, maximum: 200 },
              c3: { type: "integer", minimum: 0, maximum: 200 },
              c4: { type: "integer", minimum: 0, maximum: 200 },
              c5: { type: "integer", minimum: 0, maximum: 200 },
              total: { type: "integer", minimum: 0, maximum: 1000 },
              feedback: { type: "string" },
              strengths: { type: "array", items: { type: "string" }, maxItems: 8 },
              improvements: { type: "array", items: { type: "string" }, maxItems: 10 },
              suggestions: { type: "array", items: { type: "string" }, maxItems: 10 },
            },
            required: [
              "c1",
              "c2",
              "c3",
              "c4",
              "c5",
              "total",
              "feedback",
              "strengths",
              "improvements",
              "suggestions",
            ],
          },
        },
      },
    });

    const raw = (resp.output_text ?? "").trim();
    const result = JSON.parse(raw) as EnemResult;

    // garantir total coerente
    result.total = result.c1 + result.c2 + result.c3 + result.c4 + result.c5;

    // 4) salvar histórico
    const { error: e3 } = await supabaseAdmin.from("grading_runs").insert({
      owner_id: ownerId,
      essay_id: essayId,
      rubric_version: "enem_v1",
      provider: "openai",
      model: "gpt-4.1-mini",
      result_json: result,
      total_score: result.total,
    });

    if (e3) {
      return NextResponse.json({ error: e3.message }, { status: 500 });
    }

    // 5) salvar "final" (upsert)
    const { error: e4 } = await supabaseAdmin.from("essay_grade_final").upsert({
      owner_id: ownerId,
      essay_id: essayId,
      c1: result.c1,
      c2: result.c2,
      c3: result.c3,
      c4: result.c4,
      c5: result.c5,
      total: result.total,
      teacher_feedback: result.feedback,
    });

    if (e4) {
      return NextResponse.json({ error: e4.message }, { status: 500 });
    }

    await supabaseAdmin.from("essays").update({ status: "graded" }).eq("id", essayId);

    return NextResponse.json({ ok: true, result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? "Erro inesperado" },
      { status: 500 }
    );
  }
}
