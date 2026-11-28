export type StatementPdfInput = {
  title: string;
  subtitle: string;
  generatedAt?: string;
  summaryItems?: { label: string; value: string }[];
  headers: readonly string[];
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[];
  rightAlignCols?: readonly number[];
};

function escapePdfText(raw: string): string {
  // Normalize Unicode minus/bullet/arrows to WinAnsi-safe equivalents for built-in PDF Helvetica font
  const normalized = raw
    .replace(/\u2212/g, "-")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2022/g, "*")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
  return normalized.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function fitPdfCellText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 3) return clean.slice(0, maxChars);
  return clean.slice(0, maxChars - 2) + "..";
}

export function toStatementPdfBuffer(input: StatementPdfInput): Buffer {
  const pageWidth = 841.89; // A4 Landscape width in pt
  const pageHeight = 595.28; // A4 Landscape height in pt
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  const rightAlignSet = new Set(input.rightAlignCols ?? []);
  const generatedLabel =
    input.generatedAt ??
    new Date().toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB";

  // Compute proportional column widths based on content length
  const colWeights = input.headers.map((h, idx) => {
    let maxLen = Math.max(String(h).length, 6);
    for (let r = 0; r < Math.min(input.rows.length, 60); r++) {
      const val = input.rows[r]?.[idx];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = Math.min(len, 38);
    }
    return maxLen + 3;
  });
  const totalWeight = colWeights.reduce((acc, w) => acc + w, 0) || 1;
  const colWidths = colWeights.map((w) => (w / totalWeight) * contentWidth);

  const firstPageRowsCap = input.summaryItems && input.summaryItems.length > 0 ? 18 : 21;
  const nextPageRowsCap = 24;

  const rowChunks: (readonly (string | number | boolean | null | undefined)[])[][] = [];
  if (input.rows.length === 0) {
    rowChunks.push([]);
  } else {
    let cursor = 0;
    rowChunks.push(input.rows.slice(cursor, cursor + firstPageRowsCap));
    cursor += firstPageRowsCap;
    while (cursor < input.rows.length) {
      rowChunks.push(input.rows.slice(cursor, cursor + nextPageRowsCap));
      cursor += nextPageRowsCap;
    }
  }

  const totalPages = rowChunks.length;
  const pageStreams: string[] = [];

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const ops: string[] = [];
    const chunk = rowChunks[pageIdx];

    // Top bank-statement header banner
    ops.push("0.11 0.16 0.23 rg");
    ops.push(`${marginX} ${pageHeight - 82} ${contentWidth} 52 re f`);

    ops.push("0.75 0.85 0.96 rg");
    ops.push(`BT /F2 8 Tf ${marginX + 14} ${pageHeight - 46} Td (MONEYTOR  |  E-STATEMENT & LAPORAN KEUANGAN PRIBADI) Tj ET`);

    ops.push("1 1 1 rg");
    ops.push(`BT /F2 15 Tf ${marginX + 14} ${pageHeight - 66} Td (${escapePdfText(input.title)}) Tj ET`);

    const rightMeta = `Dicetak: ${generatedLabel}`;
    const rightMetaX = pageWidth - marginX - Math.min(rightMeta.length * 4.5 + 16, 260);
    ops.push("0.88 0.92 0.97 rg");
    ops.push(`BT /F1 8.5 Tf ${rightMetaX} ${pageHeight - 48} Td (${escapePdfText(rightMeta)}) Tj ET`);
    ops.push(`BT /F1 8.5 Tf ${rightMetaX} ${pageHeight - 64} Td (${escapePdfText(input.subtitle.slice(0, 56))}) Tj ET`);

    let currentY = pageHeight - 96;

    // Summary boxes on Page 1
    if (pageIdx === 0 && input.summaryItems && input.summaryItems.length > 0) {
      const items = input.summaryItems.slice(0, 4);
      const gap = 10;
      const boxW = (contentWidth - gap * (items.length - 1)) / items.length;
      const boxH = 42;
      const boxBottomY = currentY - boxH;

      items.forEach((item, idx) => {
        const bx = marginX + idx * (boxW + gap);
        ops.push("0.96 0.97 0.99 rg");
        ops.push("0.84 0.88 0.92 RG 0.7 w");
        ops.push(`${bx.toFixed(2)} ${boxBottomY.toFixed(2)} ${boxW.toFixed(2)} ${boxH} re B`);

        ops.push("0.38 0.45 0.53 rg");
        ops.push(`BT /F1 8 Tf ${(bx + 10).toFixed(2)} ${(boxBottomY + 26).toFixed(2)} Td (${escapePdfText(fitPdfCellText(item.label, 34))}) Tj ET`);

        ops.push("0.11 0.15 0.20 rg");
        ops.push(`BT /F2 11 Tf ${(bx + 10).toFixed(2)} ${(boxBottomY + 10).toFixed(2)} Td (${escapePdfText(fitPdfCellText(item.value, 32))}) Tj ET`);
      });

      currentY = boxBottomY - 14;
    }

    // Table Header Bar
    const tableHeaderH = 22;
    const headerBottomY = currentY - tableHeaderH;
    ops.push("0.18 0.23 0.30 rg");
    ops.push(`${marginX} ${headerBottomY.toFixed(2)} ${contentWidth} ${tableHeaderH} re f`);

    let colX = marginX;
    input.headers.forEach((h, cIdx) => {
      const colW = colWidths[cIdx];
      const maxChars = Math.max(Math.floor((colW - 10) / 4.6), 4);
      const label = fitPdfCellText(String(h), maxChars);
      const isRight = rightAlignSet.has(cIdx);
      const textX = isRight
        ? colX + colW - 6 - label.length * 4.5
        : colX + 6;
      ops.push("1 1 1 rg");
      ops.push(`BT /F2 8.2 Tf ${Math.max(colX + 4, textX).toFixed(2)} ${(headerBottomY + 7).toFixed(2)} Td (${escapePdfText(label)}) Tj ET`);
      colX += colW;
    });

    currentY = headerBottomY;
    const rowH = 18;

    if (chunk.length === 0) {
      const emptyBottomY = currentY - 28;
      ops.push("0.98 0.98 0.99 rg");
      ops.push(`${marginX} ${emptyBottomY.toFixed(2)} ${contentWidth} 28 re f`);
      ops.push("0.42 0.47 0.52 rg");
      ops.push(`BT /F1 9 Tf ${marginX + 12} ${(emptyBottomY + 10).toFixed(2)} Td (Belum ada data tercatat pada bagian ini.) Tj ET`);
      currentY = emptyBottomY;
    } else {
      chunk.forEach((row, rIdx) => {
        const rowBottomY = currentY - rowH;
        if (rIdx % 2 === 1) {
          ops.push("0.965 0.975 0.988 rg");
          ops.push(`${marginX} ${rowBottomY.toFixed(2)} ${contentWidth} ${rowH} re f`);
        }
        ops.push("0.89 0.91 0.94 RG 0.4 w");
        ops.push(`${marginX} ${rowBottomY.toFixed(2)} m ${marginX + contentWidth} ${rowBottomY.toFixed(2)} l S`);

        let cellX = marginX;
        input.headers.forEach((_, cIdx) => {
          const colW = colWidths[cIdx];
          const rawVal = row[cIdx];
          const strVal = rawVal === null || rawVal === undefined ? "" : String(rawVal);
          const maxChars = Math.max(Math.floor((colW - 10) / 4.4), 4);
          const fitted = fitPdfCellText(strVal, maxChars);
          const isRight = rightAlignSet.has(cIdx);
          const textX = isRight
            ? cellX + colW - 6 - fitted.length * 4.3
            : cellX + 6;

          ops.push("0.13 0.16 0.19 rg");
          ops.push(`BT /F1 8 Tf ${Math.max(cellX + 4, textX).toFixed(2)} ${(rowBottomY + 5.5).toFixed(2)} Td (${escapePdfText(fitted)}) Tj ET`);
          cellX += colW;
        });

        currentY = rowBottomY;
      });
    }

    // Footer
    ops.push("0.82 0.85 0.89 RG 0.6 w");
    ops.push(`${marginX} 36 m ${pageWidth - marginX} 36 l S`);
    ops.push("0.45 0.50 0.56 rg");
    ops.push(`BT /F1 7.8 Tf ${marginX} 23 Td (Dokumen e-Statement ini dihasilkan secara otomatis oleh sistem Moneytor.) Tj ET`);
    const pageLabel = `Halaman ${pageIdx + 1} dari ${totalPages}`;
    ops.push(`BT /F2 8 Tf ${(pageWidth - marginX - pageLabel.length * 4.5).toFixed(2)} 23 Td (${escapePdfText(pageLabel)}) Tj ET`);

    pageStreams.push(ops.join("\n"));
  }

  // Assemble PDF 1.4 object graph:
  // 1: Catalog, 2: Pages, 3: Font F1 (Helvetica), 4: Font F2 (Helvetica-Bold)
  // For each page i: Page object = 5 + i*2, Content stream object = 6 + i*2
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    pageObjNums.push(5 + i * 2);
  }

  objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${totalPages} >>`;
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;

  for (let i = 0; i < totalPages; i++) {
    const pageObjId = 5 + i * 2;
    const streamObjId = 6 + i * 2;
    const streamData = pageStreams[i];
    const byteLen = Buffer.byteLength(streamData, "utf8");
    objects[pageObjId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamObjId} 0 R >>`;
    objects[streamObjId] = `<< /Length ${byteLen} >>\nstream\n${streamData}\nendstream`;
  }

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "binary")];
  const offsets: number[] = [0];
  let byteOffset = chunks[0].length;

  for (let id = 1; id < objects.length; id++) {
    offsets[id] = byteOffset;
    const objBuf = Buffer.from(`${id} 0 obj\n${objects[id]}\nendobj\n`, "utf8");
    chunks.push(objBuf);
    byteOffset += objBuf.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines = [`xref`, `0 ${objects.length}`, `0000000000 65535 f `];
  for (let id = 1; id < objects.length; id++) {
    xrefLines.push(`${String(offsets[id]).padStart(10, "0")} 00000 n `);
  }
  const trailer =
    xrefLines.join("\n") +
    `\ntrailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(trailer, "utf8"));

  return Buffer.concat(chunks);
}
