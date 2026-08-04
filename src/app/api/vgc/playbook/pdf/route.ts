import { NextResponse } from "next/server";
import { renderPlaybookPdf } from "@/lib/playbook/pdf";
import { requireUserApi } from "@/server/session";
import { TeamPlaybook } from "@/types/domain";

function isPlaybook(value: unknown): value is TeamPlaybook {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<TeamPlaybook>;
  return (
    candidate.title === "Team Playbook" &&
    typeof candidate.subtitle === "string" &&
    typeof candidate.formatName === "string" &&
    Array.isArray(candidate.members) &&
    candidate.members.length === 6 &&
    Array.isArray(candidate.suggestedLeads) &&
    Array.isArray(candidate.matchups) &&
    Array.isArray(candidate.pressureMap)
  );
}

export async function POST(request: Request) {
  const auth = await requireUserApi();
  if ("error" in auth) return auth.error;
  try {
    const body = (await request.json()) as { playbook?: unknown };
    if (!isPlaybook(body.playbook))
      return NextResponse.json(
        { error: "A complete team playbook is required." },
        { status: 400 },
      );
    const bytes = await renderPlaybookPdf(body.playbook);
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition":
          'attachment; filename="vgc-forge-team-playbook.pdf"',
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "The playbook PDF could not be generated." },
      { status: 500 },
    );
  }
}
