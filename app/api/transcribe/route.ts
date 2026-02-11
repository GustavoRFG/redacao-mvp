import { NextResponse } from "next/server";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { essayId } = await req.json();
    if (!essayId) {
      return NextResponse.json({ error: "essayId ausente" }, { status: 400 });
    }

    // 1) buscar a redação (AGORA trazendo owner_id)
    const { data: essay, error: e1 } = await supabaseAdmin
      .from("essays")
      .select("id, owner_id, storage_path")
      .eq("id", essayId)
      .single();

    if (e1 || !essay) {
      return NextResponse.json(
        { error: e1?.message ?? "Redação não encontrada" },
        { status: 404 }
      );
    }

    const ownerId = essay.owner_id as string;

    // 2) gerar URL assinada (pra OpenAI conseguir baixar)
    const { data: urlData, error: e2 } = await supabaseAdmin.storage
      .from("essays")
      .createSignedUrl(essay.storage_path, 60 * 10); // 10min

    if (e2 || !urlData?.signedUrl) {
      return NextResponse.json(
        { error: e2?.message ?? "Falha ao gerar URL" },
        { status: 500 }
      );
    }

    const imageUrl = urlData.signedUrl;

    // 3) chamar OpenAI (visão → texto)
    const resp = await openai.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text:
                "Transcreva literalmente o texto manuscrito em português. " +
                "Não invente palavras. Preserve parágrafos. " +
                "Se uma palavra estiver ilegível, use [ilegível]. " +
                "Retorne apenas a transcrição, sem comentários.",
            },
            { type: "input_image", image_url: imageUrl, detail: "high" },
          ],
        },
      ],
    });

    const text = (resp.output_text ?? "").trim();

    // 4) salvar em transcription_runs (PASSANDO owner_id)
    const { error: e3 } = await supabaseAdmin.from("transcription_runs").insert({
      owner_id: ownerId,
      essay_id: essayId,
      provider: "openai",
      model: "gpt-4.1-mini",
      raw_text: text,
      quality_flags: {},
    });

    if (e3) {
      return NextResponse.json({ error: e3.message }, { status: 500 });
    }

    // 5) upsert do texto final (PASSANDO owner_id)
    const { error: e4 } = await supabaseAdmin.from("essay_text").upsert({
      owner_id: ownerId,
      essay_id: essayId,
      final_text: text,
      reviewed_by_teacher: false,
    });

    if (e4) {
      return NextResponse.json({ error: e4.message }, { status: 500 });
    }

    // opcional: marcar status
    await supabaseAdmin.from("essays").update({ status: "transcribed" }).eq("id", essayId);

    return NextResponse.json({ ok: true, text });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? "Erro inesperado" },
      { status: 500 }
    );
  }
}
