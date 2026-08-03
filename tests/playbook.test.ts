import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { activeFormat } from "@/data/formats";
import { profileById, setById } from "@/data/seed";
import { renderPlaybookPdf } from "@/lib/playbook/pdf";
import { buildTeamPlaybook } from "@/lib/playbook/generate-playbook";
import { generateTeam } from "@/lib/recommendations/generate-team";
import { Preferences, TeamSlot } from "@/types/domain";

const preferences: Preferences = {
  playstyle: "Balance",
  speedMode: "Automatic",
  risk: "Consistent",
};

const selectedSlot = (speciesId: string): TeamSlot => ({
  speciesId,
  origin: "selected",
  locked: true,
  set: setById[profileById[speciesId].setTemplateIds[0]],
});

describe("team playbook", () => {
  it("derives guidance without claiming observed leads", async () => {
    const result = generateTeam([selectedSlot("flutter-mane")], preferences);
    const playbook = buildTeamPlaybook({
      slots: result.slots,
      preferences,
      catalog: Object.values(profileById),
      analysis: result.analysis,
      format: activeFormat,
      evidence: {
        month: "2026-07",
        ratingCutoff: 1760,
        sampleSize: 200850,
        label: "High-rated best-of-three usage",
      },
    });

    expect(playbook.members).toHaveLength(6);
    expect(playbook.suggestedLeads).toHaveLength(3);
    expect(playbook.suggestedLeads[0].caution).toContain(
      "not observed lead-frequency data",
    );
    expect(playbook.provenance.map((entry) => entry.kind)).toEqual([
      "verified",
      "observed",
      "derived",
    ]);
    expect(playbook.disclaimer).toContain("may not be used");

    const pdf = await renderPlaybookPdf(playbook);
    expect(pdf.slice(0, 4)).toEqual(Uint8Array.from([37, 80, 68, 70]));
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(3);
  });
});
