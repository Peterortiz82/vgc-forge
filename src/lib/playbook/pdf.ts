import { PDFDocument, PDFPage, PDFFont, rgb, StandardFonts } from "pdf-lib";
import { TeamPlaybook } from "@/types/domain";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const margin = 42;
const colors = {
  ink: rgb(0.08, 0.13, 0.2),
  muted: rgb(0.36, 0.42, 0.49),
  teal: rgb(0.12, 0.48, 0.51),
  paleTeal: rgb(0.91, 0.96, 0.96),
  cream: rgb(0.98, 0.96, 0.91),
  line: rgb(0.84, 0.87, 0.88),
  white: rgb(1, 1, 1),
};

const clean = (value: string) =>
  value
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00d7/g, "x");

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = clean(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !line)
      line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    width: number;
    font: PDFFont;
    size: number;
    color?: ReturnType<typeof rgb>;
    lineHeight?: number;
    maxLines?: number;
  },
) {
  const lineHeight = options.lineHeight ?? options.size * 1.35;
  const lines = wrap(text, options.font, options.size, options.width).slice(
    0,
    options.maxLines,
  );
  lines.forEach((line, index) =>
    page.drawText(line, {
      x: options.x,
      y: options.y - index * lineHeight,
      font: options.font,
      size: options.size,
      color: options.color ?? colors.ink,
    }),
  );
  return options.y - lines.length * lineHeight;
}

function drawCard(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  fill = colors.white,
) {
  page.drawRectangle({
    x,
    y: y - height,
    width,
    height,
    color: fill,
    borderColor: colors.line,
    borderWidth: 0.8,
  });
}

function pageChrome(
  page: PDFPage,
  pageNumber: number,
  playbook: TeamPlaybook,
  fonts: { regular: PDFFont; bold: PDFFont },
) {
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 8,
    width: PAGE_WIDTH,
    height: 8,
    color: colors.teal,
  });
  page.drawText("VGC FORGE", {
    x: margin,
    y: PAGE_HEIGHT - 34,
    font: fonts.bold,
    size: 9,
    color: colors.teal,
  });
  page.drawText(`${pageNumber} / 3`, {
    x: PAGE_WIDTH - margin - 20,
    y: 22,
    font: fonts.bold,
    size: 8,
    color: colors.muted,
  });
  drawWrapped(page, playbook.disclaimer, {
    x: margin,
    y: 25,
    width: PAGE_WIDTH - margin * 2 - 40,
    font: fonts.regular,
    size: 6.7,
    lineHeight: 8,
    color: colors.muted,
    maxLines: 2,
  });
}

function sectionTitle(
  page: PDFPage,
  title: string,
  y: number,
  fonts: { bold: PDFFont },
) {
  page.drawText(clean(title), {
    x: margin,
    y,
    font: fonts.bold,
    size: 16,
    color: colors.ink,
  });
  page.drawRectangle({
    x: margin,
    y: y - 8,
    width: 34,
    height: 3,
    color: colors.teal,
  });
}

export async function renderPlaybookPdf(playbook: TeamPlaybook) {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const fonts = { regular, bold };
  document.setTitle(`${playbook.title} - ${playbook.subtitle}`);
  document.setAuthor("VGC Forge");
  document.setSubject("Pokemon VGC practice and preparation guide");

  const first = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pageChrome(first, 1, playbook, fonts);
  first.drawText(clean(playbook.title), {
    x: margin,
    y: 715,
    font: bold,
    size: 30,
    color: colors.ink,
  });
  first.drawText(clean(playbook.subtitle), {
    x: margin,
    y: 688,
    font: bold,
    size: 12,
    color: colors.teal,
  });
  drawWrapped(first, playbook.formatName, {
    x: margin,
    y: 668,
    width: PAGE_WIDTH - margin * 2,
    font: regular,
    size: 9,
    color: colors.muted,
  });
  drawCard(first, margin, 630, PAGE_WIDTH - margin * 2, 105, colors.cream);
  first.drawText("HOW THIS TEAM WINS", {
    x: margin + 16,
    y: 609,
    font: bold,
    size: 8,
    color: colors.teal,
  });
  let identityY = drawWrapped(first, playbook.identity.summary, {
    x: margin + 16,
    y: 589,
    width: PAGE_WIDTH - margin * 2 - 32,
    font: bold,
    size: 10.5,
    lineHeight: 14,
    maxLines: 3,
  });
  identityY -= 3;
  drawWrapped(
    first,
    `${playbook.identity.speedPlan} ${playbook.identity.riskPlan}`,
    {
      x: margin + 16,
      y: identityY,
      width: PAGE_WIDTH - margin * 2 - 32,
      font: regular,
      size: 8.2,
      lineHeight: 11,
      color: colors.muted,
      maxLines: 3,
    },
  );
  sectionTitle(first, "The six roles", 495, fonts);
  const gap = 12;
  const cardWidth = (PAGE_WIDTH - margin * 2 - gap) / 2;
  playbook.members.forEach((member, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = margin + column * (cardWidth + gap);
    const y = 472 - row * 126;
    drawCard(first, x, y, cardWidth, 112);
    first.drawText(clean(member.name), {
      x: x + 12,
      y: y - 20,
      font: bold,
      size: 11,
      color: colors.ink,
    });
    first.drawText(clean(`${member.item} / ${member.ability}`), {
      x: x + 12,
      y: y - 35,
      font: regular,
      size: 7.5,
      color: colors.teal,
    });
    drawWrapped(first, member.moves.join(" / "), {
      x: x + 12,
      y: y - 51,
      width: cardWidth - 24,
      font: bold,
      size: 7.2,
      lineHeight: 9.5,
      maxLines: 2,
    });
    drawWrapped(first, member.job, {
      x: x + 12,
      y: y - 75,
      width: cardWidth - 24,
      font: regular,
      size: 7.1,
      lineHeight: 9,
      color: colors.muted,
      maxLines: 3,
    });
  });

  const second = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pageChrome(second, 2, playbook, fonts);
  sectionTitle(second, "Suggested leads", 720, fonts);
  drawWrapped(
    second,
    "These are derived starting points for Team Preview, not observed lead-frequency claims.",
    {
      x: margin,
      y: 694,
      width: PAGE_WIDTH - margin * 2,
      font: regular,
      size: 8.5,
      color: colors.muted,
    },
  );
  playbook.suggestedLeads.forEach((lead, index) => {
    const y = 665 - index * 112;
    drawCard(
      second,
      margin,
      y,
      PAGE_WIDTH - margin * 2,
      98,
      index === 0 ? colors.paleTeal : colors.white,
    );
    second.drawText(clean(`${lead.names[0]} + ${lead.names[1]}`), {
      x: margin + 14,
      y: y - 21,
      font: bold,
      size: 12,
      color: colors.ink,
    });
    second.drawText(clean(lead.title.toUpperCase()), {
      x: PAGE_WIDTH - margin - 108,
      y: y - 19,
      font: bold,
      size: 7,
      color: colors.teal,
    });
    drawWrapped(second, `${lead.purpose} ${lead.useWhen}`, {
      x: margin + 14,
      y: y - 39,
      width: PAGE_WIDTH - margin * 2 - 28,
      font: regular,
      size: 8,
      lineHeight: 10.5,
      maxLines: 3,
    });
    drawWrapped(second, lead.caution, {
      x: margin + 14,
      y: y - 75,
      width: PAGE_WIDTH - margin * 2 - 28,
      font: regular,
      size: 6.8,
      lineHeight: 8.5,
      color: colors.muted,
      maxLines: 2,
    });
  });
  sectionTitle(second, "Matchup plans", 318, fonts);
  playbook.matchups.forEach((matchup, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = margin + column * (cardWidth + gap);
    const y = 292 - row * 119;
    drawCard(second, x, y, cardWidth, 105);
    second.drawText(clean(matchup.title), {
      x: x + 12,
      y: y - 20,
      font: bold,
      size: 10,
      color: colors.ink,
    });
    drawWrapped(second, matchup.plan, {
      x: x + 12,
      y: y - 37,
      width: cardWidth - 24,
      font: regular,
      size: 7.4,
      lineHeight: 9.5,
      maxLines: 5,
    });
    if (matchup.tools.length)
      drawWrapped(second, `Tools: ${matchup.tools.join(" / ")}`, {
        x: x + 12,
        y: y - 86,
        width: cardWidth - 24,
        font: bold,
        size: 6.5,
        lineHeight: 8,
        color: colors.teal,
        maxLines: 2,
      });
  });

  const third = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pageChrome(third, 3, playbook, fonts);
  sectionTitle(third, "Defensive pressure map", 720, fonts);
  drawWrapped(
    third,
    "Safe switches are calculated from canonical type effectiveness. They do not guarantee survival from coverage moves, boosts, or prior damage.",
    {
      x: margin,
      y: 694,
      width: PAGE_WIDTH - margin * 2,
      font: regular,
      size: 8.5,
      color: colors.muted,
    },
  );
  playbook.pressureMap.forEach((pressure, index) => {
    const y = 660 - index * 57;
    drawCard(
      third,
      margin,
      y,
      PAGE_WIDTH - margin * 2,
      47,
      pressure.severity === "high" ? colors.cream : colors.white,
    );
    third.drawText(clean(pressure.type), {
      x: margin + 12,
      y: y - 19,
      font: bold,
      size: 10,
      color: colors.teal,
    });
    drawWrapped(third, `Weak: ${pressure.weakNames.join(", ") || "none"}`, {
      x: margin + 74,
      y: y - 16,
      width: 205,
      font: regular,
      size: 7.5,
      lineHeight: 9,
      maxLines: 2,
    });
    drawWrapped(
      third,
      `Safe pivots: ${pressure.safeSwitches.join(", ") || "none detected"}`,
      {
        x: margin + 292,
        y: y - 16,
        width: 206,
        font: regular,
        size: 7.5,
        lineHeight: 9,
        maxLines: 2,
      },
    );
  });
  sectionTitle(third, "Team Preview checklist", 295, fonts);
  playbook.previewChecklist.forEach((item, index) => {
    const y = 268 - index * 31;
    third.drawRectangle({
      x: margin,
      y: y - 2,
      width: 13,
      height: 13,
      borderColor: colors.teal,
      borderWidth: 1,
    });
    drawWrapped(third, item, {
      x: margin + 23,
      y: y,
      width: PAGE_WIDTH - margin * 2 - 23,
      font: regular,
      size: 8.4,
      lineHeight: 10,
      maxLines: 2,
    });
  });
  sectionTitle(third, "Evidence key", 104, fonts);
  const evidenceText = playbook.provenance
    .map(
      (entry) =>
        `${entry.kind.toUpperCase()} - ${entry.label}: ${entry.detail}`,
    )
    .join("   ");
  drawWrapped(third, evidenceText, {
    x: margin,
    y: 80,
    width: PAGE_WIDTH - margin * 2,
    font: regular,
    size: 6.5,
    lineHeight: 8,
    color: colors.muted,
    maxLines: 6,
  });

  return document.save();
}
