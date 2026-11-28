function sanitizeCsvField(raw: string): string {
  let value = raw;
  // Prevent spreadsheet formula injection on text fields starting with =, +, @, -, or tab/CR. Only a plain negative amount
  // (-12345, -1.234,50) or formatted negative currency (-Rp 15.000) stays unquoted, so "-2+HYPERLINK(...)" is neutralised.
  if (/^[=+@\t\r]/.test(value) || (value.startsWith("-") && !/^-(?:[A-Za-z]{1,4}\.?\s?)?\d[\d.,]*$/.test(value))) {
    value = `'${value}`;
  }
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function toCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[],
): string {
  const headerLine = headers.map((h) => sanitizeCsvField(String(h))).join(",");
  const bodyLines = rows.map((row) =>
    row
      .map((cell) => {
        if (cell === null || cell === undefined) return "";
        return sanitizeCsvField(String(cell));
      })
      .join(","),
  );
  return "\uFEFF" + [headerLine, ...bodyLines].join("\r\n") + "\r\n";
}
