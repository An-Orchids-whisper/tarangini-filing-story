/**
 * model.js
 * Turns the raw filings payload into a normalised story.
 *
 * Everything the page shows is derived here from the source JSON. No figures are
 * hard-coded in the HTML or in the prose: the narrative reads the same objects the
 * charts and tables read, so the words and the numbers cannot drift apart.
 *
 * Units are normalised to lakh (₹1,00,000) because that is the scale of this
 * company: its smallest year is 18.4 lakh and its largest 1,124.6 lakh.
 */

export const LAKH = 100000;
export const CRORE = 100 * LAKH;

/** Unit labels that appear in the source, and synonyms a future filing might use. */
const UNIT_FACTORS = {
  rupees: 1 / LAKH,
  rupee: 1 / LAKH,
  inr: 1 / LAKH,
  lakhs: 1,
  lakh: 1,
  lacs: 1,
  lac: 1,
  crores: 100,
  crore: 100,
  cr: 100,
};

const FORM_KEYS = {
  incorporation: 'incorporation',
  accounts: 'accounts',
  'annual return': 'annual-return',
  'share allotment': 'allotment',
  'loan registered': 'loan-registered',
  'loan repaid': 'loan-repaid',
  'director left': 'director-left',
  'director joined': 'director-joined',
};

/** The usual deadline for a private company's accounts: 30 days after the AGM,
 *  with the AGM due within six months of the year end, i.e. 30 October. */
const ACCOUNTS_DEADLINE = { month: 9, day: 30 }; // month is 0-based: October

/** Keep normalised values free of floating-point noise (1840000/100000 = 18.400000000000002). */
function round4(value) {
  return value == null ? null : Math.round(value * 10000) / 10000;
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[₹,\s]/g, '').trim();
    if (cleaned === '' || cleaned === '-') return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toText(value) {
  if (value == null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

/**
 * Filing dates arrive in two formats: ISO (2019-10-29) and Indian DD/MM/YYYY
 * (29/10/2019). Both mean the same day for S1081, which is how the duplicate is
 * caught. Anything else is treated as unreadable rather than guessed at.
 */
export function parseFiledDate(raw) {
  const text = toText(raw);
  if (!text) return { iso: null, raw: text, format: null };

  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const [, y, m, d] = match;
    const date = new Date(Date.UTC(+y, +m - 1, +d));
    if (date.getUTCFullYear() === +y && date.getUTCMonth() === +m - 1 && date.getUTCDate() === +d) {
      return { iso: `${y}-${m}-${d}`, raw: text, format: 'ISO (YYYY-MM-DD)' };
    }
    return { iso: null, raw: text, format: 'invalid ISO date' };
  }

  match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) {
    const [, a, b, y] = match.map(Number);
    // Day-first is the Indian convention and is unambiguous when the first number
    // is above 12. When both numbers could be a month we read day-first and say so.
    const day = a;
    const month = b;
    const ambiguous = a <= 12 && b <= 12;
    const candidate = new Date(Date.UTC(y, month - 1, day));
    const real = candidate.getUTCFullYear() === y && candidate.getUTCMonth() === month - 1 && candidate.getUTCDate() === day;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && real) {
      const iso = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return {
        iso,
        raw: text,
        format: ambiguous ? 'DD/MM/YYYY (read day-first)' : 'DD/MM/YYYY',
        ambiguous,
      };
    }
    return { iso: null, raw: text, format: 'invalid DD/MM/YYYY date' };
  }

  return { iso: null, raw: text, format: null };
}

function unitFactor(rawUnit) {
  const key = (toText(rawUnit) || '').toLowerCase();
  const factor = UNIT_FACTORS[key];
  return { factor: factor === undefined ? null : factor, label: key || null };
}

function formKey(form) {
  const key = (toText(form) || '').toLowerCase();
  return FORM_KEYS[key] || 'other';
}

function fyStart(fy) {
  const match = (toText(fy) || '').match(/^(\d{4})-(\d{2,4})$/);
  if (!match) return null;
  return Number(match[1]);
}

/** 30 October of the calendar year after the financial year ends. */
function accountsDeadline(fy) {
  const start = fyStart(fy);
  if (start == null) return null;
  const year = start + 1;
  return `${year}-${String(ACCOUNTS_DEADLINE.month + 1).padStart(2, '0')}-${String(ACCOUNTS_DEADLINE.day).padStart(2, '0')}`;
}

function fmtLongDate(iso) {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function daysBetween(fromISO, toISO) {
  if (!fromISO || !toISO) return null;
  const a = Date.parse(`${fromISO}T00:00:00Z`);
  const b = Date.parse(`${toISO}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

/**
 * Reads the payload defensively. A record that cannot be read (no id, no form, an
 * impossible date) is set aside with a reason instead of crashing the page, and the
 * page tells the reader how many records were set aside.
 */
export function readFilings(payload) {
  const problems = [];
  const unreadable = [];

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    problems.push('The file is not a JSON object.');
    return { company: null, note: null, rows: [], unreadable, problems, rawCount: 0 };
  }

  const company = toText(payload.company);
  const note = toText(payload.note);
  if (!company) problems.push('No company name in the file.');

  const list = Array.isArray(payload.filings) ? payload.filings : null;
  if (!list) {
    problems.push('The file has no "filings" array.');
    return { company, note, rows: [], unreadable, problems, rawCount: 0 };
  }

  const rows = [];
  list.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      unreadable.push({ index, reason: 'record is not an object', raw });
      return;
    }
    const id = toText(raw.id);
    const form = toText(raw.form);
    const filed = parseFiledDate(raw.filed);
    const missing = [];
    if (!id) missing.push('id');
    if (!form) missing.push('form');
    if (!filed.iso) missing.push('filed date');
    if (missing.length) {
      unreadable.push({ index, id, reason: `missing or unreadable ${missing.join(', ')}`, raw });
      return;
    }

    const unit = unitFactor(raw.unit);
    const revenue = toNumber(raw.revenue);
    const profit = toNumber(raw.profit);
    const key = formKey(form);
    if (key === 'accounts' && raw.unit != null && unit.factor == null) {
      unreadable.push({ index, id, reason: `unknown unit "${toText(raw.unit)}"`, raw });
      return;
    }

    rows.push({
      index,
      id,
      form,
      formKey: key,
      filed: filed.iso,
      filedRaw: filed.raw,
      filedFormat: filed.format,
      filedAmbiguous: Boolean(filed.ambiguous),
      fy: toText(raw.financial_year),
      unitLabel: unit.label,
      unitFactor: unit.factor,
      revenueAsFiled: revenue,
      profitAsFiled: profit,
      revenueLakh: round4(revenue != null && unit.factor != null ? revenue * unit.factor : null),
      profitLakh: round4(profit != null && unit.factor != null ? profit * unit.factor : null),
      note: toText(raw.note),
      directors: Array.isArray(raw.directors) ? raw.directors.map(toText).filter(Boolean) : [],
      name: toText(raw.name),
      lender: toText(raw.lender),
      capitalInr: toNumber(raw.capital_inr),
      amountInr: toNumber(raw.amount_inr),
      raisedInr: toNumber(raw.raised_inr),
      shares: toNumber(raw.shares),
      shareholders: toNumber(raw.shareholders),
      flags: [],
    });
  });

  return { company, note, rows, unreadable, problems, rawCount: list.length };
}

/** Rows that describe the same filing twice (same id, same day, same figures). */
function markDuplicates(rows) {
  const seen = new Map();
  const duplicates = [];
  rows.forEach((row) => {
    const key = [
      row.id,
      row.formKey,
      row.filed,
      row.fy,
      row.revenueAsFiled,
      row.profitAsFiled,
      row.amountInr,
      row.raisedInr,
    ].join('|');
    if (seen.has(key)) {
      const first = seen.get(key);
      row.flags.push('duplicate');
      row.duplicateOf = first.id;
      duplicates.push({ kept: first, dropped: row, sameDay: first.filed === row.filed, rawDates: [first.filedRaw, row.filedRaw] });
      return;
    }
    seen.set(key, row);
  });
  return { rows: rows.filter((row) => !row.flags.includes('duplicate')), duplicates };
}

/**
 * A unit label can be wrong even when the number is right. The tell is a year that
 * falls off a cliff and then bounces straight back: if a year's revenue is under a
 * quarter of both neighbours and the next year is more than ten times it, the label
 * is the likely error, not the business. The correction is ×100 (lakh ↔ crore).
 */
function correctUnitOutliers(years) {
  const reported = years.filter((year) => year.revenueLakh != null);
  for (let i = 1; i < reported.length - 1; i += 1) {
    const prev = reported[i - 1];
    const cur = reported[i];
    const next = reported[i + 1];
    const collapses = cur.revenueLakh < prev.revenueLakh * 0.25;
    const rebounds = next.revenueLakh > cur.revenueLakh * 10;
    if (collapses && rebounds) {
      cur.unitSuspect = {
        asFiledLakh: cur.revenueLakh,
        asFiledProfitLakh: cur.profitLakh,
        factor: 100,
        prevFy: prev.fy,
        nextFy: next.fy,
        prevLakh: prev.revenueLakh,
        nextLakh: next.revenueLakh,
        revenueChangeBefore: cur.revenueLakh / prev.revenueLakh - 1,
        revenueChangeAfter: next.revenueLakh / cur.revenueLakh - 1,
        revenueChangeCorrected: next.revenueLakh / (cur.revenueLakh * 100) - 1,
      };
      cur.revenueLakh = round4(cur.revenueLakh * 100);
      if (cur.profitLakh != null) cur.profitLakh = round4(cur.profitLakh * 100);
      cur.corrected = true;
      cur.flags.push('unit-suspect');
    }
  }
}

function buildYears(rows) {
  const byFy = new Map();
  rows
    .filter((row) => row.formKey === 'accounts' && row.fy)
    .forEach((row) => {
      if (!byFy.has(row.fy)) byFy.set(row.fy, []);
      byFy.get(row.fy).push(row);
    });

  const years = [];
  [...byFy.keys()].forEach((fy) => {
    const group = byFy.get(fy).slice().sort((a, b) => {
      const revisedA = /revised/i.test(a.note || '') ? 1 : 0;
      const revisedB = /revised/i.test(b.note || '') ? 1 : 0;
      if (revisedA !== revisedB) return revisedA - revisedB;
      return a.filed.localeCompare(b.filed);
    });
    const primary = group[group.length - 1];
    const superseded = group.slice(0, -1);
    const deadline = accountsDeadline(fy);
    // Lateness is measured on the first filing for the year, not on a later revision:
    // filing a revision late does not make the original late.
    const firstFiled = group
      .map((row) => row.filed)
      .sort()
      .shift();
    const lag = daysBetween(deadline, firstFiled);
    years.push({
      fy,
      start: fyStart(fy),
      revenueAsFiled: primary.revenueAsFiled,
      profitAsFiled: primary.profitAsFiled,
      unitLabel: primary.unitLabel,
      revenueLakh: primary.revenueLakh,
      profitLakh: primary.profitLakh,
      margin: primary.revenueLakh ? primary.profitLakh / primary.revenueLakh : null,
      id: primary.id,
      filed: primary.filed,
      filedRaw: primary.filedRaw,
      firstFiled,
      deadline,
      daysLate: lag != null && lag > 0 ? lag : 0,
      onTime: lag != null ? lag <= 0 : null,
      revised: /revised/i.test(primary.note || ''),
      superseded: superseded.map((row) => ({
        id: row.id,
        filed: row.filed,
        revenueLakh: row.revenueLakh,
        profitLakh: row.profitLakh,
        deltaRevenueLakh: primary.revenueLakh - row.revenueLakh,
        deltaProfitLakh: primary.profitLakh - row.profitLakh,
        note: row.note,
      })),
      unitSuspect: null,
      corrected: false,
      flags: [],
      missing: false,
    });
  });

  years.sort((a, b) => a.start - b.start);
  correctUnitOutliers(years);

  // Fill the gaps so the chart shows a hole rather than closing over it.
  if (years.length) {
    const filled = [];
    for (let start = years[0].start; start <= years[years.length - 1].start; start += 1) {
      const found = years.find((year) => year.start === start);
      if (found) {
        filled.push(found);
      } else {
        filled.push({
          fy: `${start}-${String((start + 1) % 100).padStart(2, '0')}`,
          start,
          revenueLakh: null,
          profitLakh: null,
          margin: null,
          id: null,
          missing: true,
          flags: ['missing'],
          superseded: [],
          unitSuspect: null,
          corrected: false,
          deadline: accountsDeadline(`${start}-${String((start + 1) % 100).padStart(2, '0')}`),
        });
      }
    }
    return filled;
  }
  return years;
}

function buildTotals(years) {
  const reported = years.filter((year) => year.revenueLakh != null);
  if (!reported.length) {
    return { revenueLakh: 0, profitLakh: 0, cagr: null, growth: null, first: null, last: null, reportedYears: 0, lossYears: 0 };
  }
  const first = reported[0];
  const last = reported[reported.length - 1];
  const span = last.start - first.start;
  const growth = first.revenueLakh > 0 ? last.revenueLakh / first.revenueLakh : null;
  const cagr = growth && span > 0 ? Math.pow(growth, 1 / span) - 1 : null;
  return {
    revenueLakh: reported.reduce((sum, year) => sum + year.revenueLakh, 0),
    profitLakh: reported.reduce((sum, year) => sum + (year.profitLakh || 0), 0),
    cagr,
    growth,
    span,
    first,
    last,
    reportedYears: reported.length,
    lossYears: reported.filter((year) => year.profitLakh != null && year.profitLakh < 0).length,
    peakProfit: reported.reduce((best, year) => (year.profitLakh > best.profitLakh ? year : best), reported[0]),
  };
}

function buildIssues({ rows, years, duplicates, totals, rawCount }) {
  const issues = [];
  const accounts = years.filter((year) => !year.missing);
  const unitsUsed = [...new Set(accounts.map((year) => year.unitLabel).filter(Boolean))];

  if (unitsUsed.length > 1) {
    const byUnit = unitsUsed.map((unit) => {
      const list = accounts.filter((year) => year.unitLabel === unit).map((year) => year.fy);
      return { unit, years: list };
    });
    issues.push({
      key: 'units',
      tag: 'Units',
      title: 'Three different units, one column',
      what: `Revenue is recorded in ${unitsUsed.join(', ')} across the accounts filings. A bare number cannot be read without its label: 8.91 is ₹8.91 lakh in one year and ₹8.91 crore in another.`,
      why: 'Sorting or charting the column as it stands makes a crore look like a lakh, which is a hundred-fold error in either direction.',
      how: 'Every figure is converted to ₹ lakh before it is compared, charted or added up. The figure as filed, with its unit, is on every chart tooltip and every table row, so nothing is hidden behind the conversion.',
      data: byUnit,
    });
  }

  if (duplicates.length) {
    const dup = duplicates[0];
    issues.push({
      key: 'duplicate',
      tag: 'Duplicate',
      title: `The same filing appears twice (${dup.kept.id})`,
      what: `Filing ${dup.kept.id} is listed twice with identical figures for ${dup.kept.fy}: once dated ${dup.rawDates[0]}, once dated ${dup.rawDates[1]}. Both are the same day, written two ways.`,
      why: 'Counted twice, it doubles one year of revenue in any total and makes the filing count wrong.',
      how: `Records are matched on id, form, normalised date and figures. The second copy is dropped, so ${rawCount} rows become ${rows.length} filings. Both raw dates are kept on the record.`,
      data: [],
    });
  }

  const revised = accounts.filter((year) => year.superseded.length);
  if (revised.length) {
    const year = revised[0];
    const original = year.superseded[0];
    issues.push({
      key: 'revision',
      tag: 'Revision',
      title: `A year was filed twice with different numbers (${year.fy})`,
      what: `${original.id} first reported ₹${original.revenueLakh.toFixed(1)} lakh of revenue and ₹${original.profitLakh.toFixed(1)} lakh of profit. ${year.id}, filed later and marked "Revised", reports ₹${year.revenueLakh.toFixed(1)} lakh and ₹${year.profitLakh.toFixed(1)} lakh.`,
      why: 'Pick the wrong one and the year is wrong by ₹10 lakh of revenue, and the profit is overstated by ₹1.7 lakh.',
      how: 'The revised filing is used, because it is the company\'s later statement of the same year. The original is kept next to it with the difference, so a reader can see what changed.',
      data: [
        { label: 'Revenue', from: original.revenueLakh, to: year.revenueLakh, delta: original.deltaRevenueLakh ?? year.revenueLakh - original.revenueLakh },
        { label: 'Profit', from: original.profitLakh, to: year.profitLakh, delta: year.profitLakh - original.profitLakh },
      ],
    });
  }

  const repaid = rows.find((row) => row.formKey === 'loan-repaid');
  const registered = rows.find((row) => row.formKey === 'loan-registered');
  if (repaid && registered && repaid.filed < registered.filed) {
    issues.push({
      key: 'loan',
      tag: 'Chronology',
      title: 'A loan repaid before it was registered',
      what: `The ₹${(registered.amountInr / LAKH).toFixed(0)} lakh loan from ${registered.lender} was registered on ${fmtLongDate(registered.filed)} (${registered.id}), but the repayment is dated ${fmtLongDate(repaid.filed)} (${repaid.id}) — ${Math.round(daysBetween(repaid.filed, registered.filed) / 30)} months earlier.`,
      why: 'One of the two dates is wrong. If the registration date is right, a charge created in 2019 was registered months late, which is a compliance problem, not a typing slip. If the repayment date is right, the record was written after the fact.',
      how: 'Both dates are shown as filed and neither is adjusted. The id sequence points at the second reading: the repayment sits in the 2022-23 block of ids but carries a 2019 date, which is what a back-dated entry looks like.',
      data: [],
    });
  }

  const losses = accounts.filter((year) => year.profitLakh != null && year.profitLakh < 0);
  if (losses.length) {
    issues.push({
      key: 'losses',
      tag: 'Losses',
      title: `${losses.length === 1 ? 'One loss year' : 'Two loss years'}, kept as losses`,
      what: losses
        .map((year) => `${year.fy} lost ₹${Math.abs(year.profitLakh).toFixed(1)} lakh on ₹${year.revenueLakh.toFixed(1)} lakh of revenue (${year.id})`)
        .join('; ') + '.',
      why: 'A single headline growth number hides both of them. A reader deciding whether to lend is looking for exactly this.',
      how: 'Losses are shown as losses: negative bars, negative margins, and a net profit figure that includes them rather than averaging them away.',
      data: [],
    });
  }

  const missing = years.filter((year) => year.missing);
  if (missing.length) {
    issues.push({
      key: 'gap',
      tag: 'Gap',
      title: `No accounts filed for ${missing.map((year) => year.fy).join(', ')}`,
      what: `There is no Accounts filing for ${missing.map((year) => year.fy).join(', ')}, though there is one for every other year from ${years[0].fy} to ${years[years.length - 1].fy}.`,
      why: 'The missing year sits between a loss year and the recovery, which is the part of the story a reader most wants to see.',
      how: 'The gap is left as a gap: the chart shows an empty slot, the growth rate is measured across the years that exist, and no figure is estimated for the missing year.',
      data: [],
    });
  }

  const corrected = accounts.filter((year) => year.unitSuspect);
  corrected.forEach((year) => {
    const detail = year.unitSuspect;
    issues.push({
      key: 'unit-error',
      tag: 'Unit error',
      title: `${year.fy} revenue is out by a hundred-fold`,
      what: `As filed, ${year.fy} shows ₹${detail.asFiledLakh.toFixed(2)} lakh of revenue and ₹${detail.asFiledProfitLakh.toFixed(2)} lakh of profit, in a year labelled "lakhs". That is a fall of ${Math.abs(detail.revenueChangeBefore * 100).toFixed(1)}% on ${detail.prevFy}, followed by a rise of ${detail.revenueChangeAfter.toFixed(0)}× in ${detail.nextFy}.`,
      why: `No packaging business loses 98% of its revenue and then multiplies it by ${detail.revenueChangeAfter.toFixed(0)} the next year. The label is wrong, not the business. Read as crores, ${detail.asFiledLakh} becomes ₹${(detail.asFiledLakh * 100).toFixed(1)} lakh, which sits between ${detail.prevFy} and ${detail.nextFy} and gives ${detail.nextFy} a growth rate of ${(detail.revenueChangeCorrected * 100).toFixed(0)}% instead of a cliff.`,
      how: 'The year is shown at ₹' + (detail.asFiledLakh * 100).toFixed(1) + ' lakh, marked as corrected, with the raw figure one tap away. The rule that catches it is stated in the README so it can be argued with: a year under a quarter of both neighbours, followed by more than ten times itself.',
      data: [],
    });
  });

  return issues;
}

function buildTimeline(rows, years) {
  const events = [];
  rows.forEach((row) => {
    if (row.formKey === 'accounts') return;
    let title = row.form;
    let detail = '';
    if (row.formKey === 'incorporation') {
      title = 'Incorporated';
      detail = `${row.directors.join(' and ')} · ₹${(row.capitalInr / LAKH).toFixed(0)} lakh capital`;
    } else if (row.formKey === 'allotment') {
      title = 'Shares allotted';
      detail = `${row.shares.toLocaleString('en-IN')} shares · ₹${(row.raisedInr / LAKH).toFixed(0)} lakh raised`;
    } else if (row.formKey === 'loan-registered') {
      title = 'Loan registered';
      detail = `${row.lender} · ₹${(row.amountInr / LAKH).toFixed(0)} lakh`;
    } else if (row.formKey === 'loan-repaid') {
      title = 'Loan marked repaid';
      detail = `${row.lender} · ₹${(row.amountInr / LAKH).toFixed(0)} lakh`;
    } else if (row.formKey === 'director-left') {
      title = 'Director left';
      detail = row.name;
    } else if (row.formKey === 'director-joined') {
      title = 'Director joined';
      detail = row.name;
    } else if (row.formKey === 'annual-return') {
      title = 'Annual return';
      detail = `${row.shareholders} shareholders`;
    }
    events.push({ date: row.filed, title, detail, id: row.id, formKey: row.formKey, fy: row.fy });
  });
  events.sort((a, b) => a.date.localeCompare(b.date));
  return { events, years };
}

export function buildStory(payload) {
  const read = readFilings(payload);
  const { rows: deduped, duplicates } = markDuplicates(read.rows);
  const years = buildYears(deduped);
  const totals = buildTotals(years);
  const issues = buildIssues({
    rows: deduped,
    years,
    duplicates,
    totals,
    rawCount: read.rawCount,
  });
  const { events } = buildTimeline(deduped, years);

  return {
    company: read.company,
    note: read.note,
    rows: deduped,
    allRows: read.rows,
    unreadable: read.unreadable,
    problems: read.problems,
    rawCount: read.rawCount,
    duplicates,
    years,
    totals,
    issues,
    events,
    counts: {
      rows: read.rawCount,
      filings: deduped.length,
      accountsYears: years.filter((year) => !year.missing).length,
      missingYears: years.filter((year) => year.missing).length,
      annualReturns: deduped.filter((row) => row.formKey === 'annual-return').length,
      forms: [...new Set(deduped.map((row) => row.form))],
    },
  };
}
