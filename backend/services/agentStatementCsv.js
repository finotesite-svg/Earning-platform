function parseCsvRow(line) {
  const cells = [];
  let value = "";
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        value += character;
      }
    } else if (closedQuote) {
      if (character === ",") {
        cells.push(value.trim());
        value = "";
        closedQuote = false;
      } else if (!/\s/.test(character)) {
        return null;
      }
    } else if (character === "," && !quoted) {
      cells.push(value.trim());
      value = "";
    } else if (character === '"' && value.trim() === "") {
      value = "";
      quoted = true;
    } else if (character === '"') {
      return null;
    } else {
      value += character;
    }
  }
  if (quoted) return null;
  cells.push(value.trim());
  return cells;
}

function csvError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function parseAgentStatementCsv(csvContent) {
  if (typeof csvContent !== "string" || !csvContent.trim() || csvContent.length > 3_000_000) {
    throw csvError("Upload a non-empty CSV file no larger than 3 MB.");
  }
  const lines = csvContent.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2 || lines.length > 5001) {
    throw csvError("The CSV must contain a header and between 1 and 5,000 transaction rows.");
  }
  const headers = parseCsvRow(lines[0]);
  if (!headers) throw csvError("CSV headers contain invalid quoting.");
  const columnIndex = Object.fromEntries(headers.map((header, index) => [
    header.trim().toLowerCase(),
    index,
  ]));
  if (["reference", "amount", "date"].some((key) => columnIndex[key] === undefined)) {
    throw csvError("CSV columns must include reference, amount, and date.");
  }

  const seenReferences = new Set();
  const rows = [];
  for (let index = 1; index < lines.length; index += 1) {
    const cells = parseCsvRow(lines[index]);
    if (!cells || cells.length !== headers.length) {
      throw csvError(`CSV row ${index + 1} has invalid columns or quoting.`);
    }
    const reference = cells[columnIndex.reference].trim();
    const normalizedReference = reference.toUpperCase();
    const amountText = cells[columnIndex.amount].trim();
    const amountParts = amountText.length <= 20
      ? /^(\d+)(?:\.(\d{1,2}))?$/.exec(amountText)
      : null;
    let amountMinor = null;
    if (amountParts) {
      const wholeMinor = BigInt(amountParts[1]) * 100n;
      const fractionMinor = BigInt((amountParts[2] || "").padEnd(2, "0") || "0");
      const amountMinorBigInt = wholeMinor + fractionMinor;
      if (amountMinorBigInt <= BigInt(Number.MAX_SAFE_INTEGER)) {
        amountMinor = Number(amountMinorBigInt);
      }
    }
    const dateText = cells[columnIndex.date].trim();
    const validIsoDate = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(dateText);
    const transactionDate = /^\d{4}-\d{2}-\d{2}$/.test(dateText)
      ? new Date(`${dateText}T00:00:00.000Z`)
      : new Date(dateText);
    if (!reference || reference.length > 120 ||
      !Number.isSafeInteger(amountMinor) || amountMinor <= 0 ||
      !validIsoDate ||
      !Number.isFinite(transactionDate.getTime()) ||
      /^\d{4}-\d{2}-\d{2}$/.test(dateText) &&
        transactionDate.toISOString().slice(0, 10) !== dateText) {
      throw csvError(`CSV row ${index + 1} contains an invalid reference, amount, or ISO date.`);
    }
    if (seenReferences.has(normalizedReference)) {
      throw csvError(`CSV contains duplicate transaction reference ${reference}.`);
    }
    seenReferences.add(normalizedReference);
    rows.push({
      rowNumber: index + 1,
      reference,
      normalizedReference,
      amountMinor,
      transactionDate,
    });
  }
  return rows;
}

module.exports = { parseAgentStatementCsv };
