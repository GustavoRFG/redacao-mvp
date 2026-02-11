import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function csvEscape(v: any) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function getUserIdFromAuth(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return data.user.id;
}

export async function GET(req: Request) {
  try {
    const userId = await getUserIdFromAuth(req);
    if (!userId) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const url = new URL(req.url);
    const yearStr = url.searchParams.get("year");
    const sectionStr = url.searchParams.get("section");
    const className = url.searchParams.get("class_name"); // fallback opcional

    const year = yearStr ? Number(yearStr) : null;
    const section = sectionStr ? sectionStr.trim().toUpperCase() : null;

    if (!((year && section) || className)) {
      return NextResponse.json(
        { error: "Informe year e section (ex: year=11&section=A) ou class_name." },
        { status: 400 }
      );
    }

    // 1) buscar redações do usuário (filtrando por turma)
    let q = supabaseAdmin
      .from("essays")
      .select("id, student_name, grade_year, class_section, class_name, theme, created_at, status")
      .eq("owner_id", userId);

    if (year && section) {
      q = q.eq("grade_year", year).eq("class_section", section);
    } else if (className) {
      q = q.eq("class_name", className);
    }

    const { data: essays, error: e1 } = await q.order("student_name", { ascending: true });

    if (e1) {
      return NextResponse.json({ error: e1.message }, { status: 500 });
    }

    const ids = (essays ?? []).map((r) => r.id);
    if (!ids.length) {
      const header =
        "essay_id,student_name,grade_year,class_section,class_name,theme,created_at,status,c1,c2,c3,c4,c5,total\r\n";
      return new NextResponse(header, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="turma_vazia.csv"`,
        },
      });
    }

    // 2) buscar notas
    const { data: grades, error: e2 } = await supabaseAdmin
      .from("essay_grade_final")
      .select("essay_id,c1,c2,c3,c4,c5,total")
      .in("essay_id", ids);

    if (e2) {
      return NextResponse.json({ error: e2.message }, { status: 500 });
    }

    const gradeByEssay = new Map<string, any>();
    for (const g of grades ?? []) gradeByEssay.set(g.essay_id, g);

    // 3) montar CSV
    const lines: string[] = [];
    lines.push(
      "essay_id,student_name,grade_year,class_section,class_name,theme,created_at,status,c1,c2,c3,c4,c5,total"
    );

    for (const e of essays ?? []) {
      const g = gradeByEssay.get(e.id);
      const row = [
        e.id,
        e.student_name,
        e.grade_year ?? "",
        e.class_section ?? "",
        e.class_name ?? "",
        e.theme ?? "",
        e.created_at ?? "",
        e.status ?? "",
        g?.c1 ?? "",
        g?.c2 ?? "",
        g?.c3 ?? "",
        g?.c4 ?? "",
        g?.c5 ?? "",
        g?.total ?? "",
      ].map(csvEscape);

      lines.push(row.join(","));
    }

    const csv = lines.join("\r\n") + "\r\n";
    const filename =
      year && section
        ? `turma_${year}_${section}.csv`
        : `turma_${(className ?? "filtro").replace(/\s+/g, "_")}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Erro inesperado" }, { status: 500 });
  }
}
