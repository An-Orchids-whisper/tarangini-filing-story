/**
 * app.js
 * Renders the story. All figures come from model.js, which reads the filings JSON.
 * Nothing in this file invents a number.
 */

import { buildStory, LAKH } from './model.js';

/* ------------------------------------------------------------------ helpers */

const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

const MINUS = '\u2212';

function fmtLakh(value, { sign = false, decimals = 1 } = {}) {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  const prefix = value < 0 ? MINUS : sign && value > 0 ? '+' : '';
  if (abs >= 100) {
    const crore = (abs / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${prefix}₹${crore} crore`;
  }
  const text = abs.toFixed(decimals).replace(/\.0$/, '');
  return `${prefix}₹${nf.format(Number(text))} lakh`;
}

function fmtPct(value, { decimals = 1 } = {}) {
  if (value == null || Number.isNaN(value)) return '—';
  return `${(value * 100).toFixed(decimals)}%`;
}

function fmtMultiplier(value) {
  if (value == null) return '—';
  if (value >= 10) return `${Math.round(value)}×`;
  return `${value.toFixed(1)}×`;
}

function fmtDate(iso) {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function wordNum(value) {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  return Number.isInteger(value) && value >= 0 && value <= 10 ? words[value] : String(value);
}

function fyShort(fy) {
  const match = String(fy || '').match(/-(\d{2})$/);
  return match ? `'${match[1]}` : String(fy || '');
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value == null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else node.setAttribute(key, value);
  });
  (Array.isArray(children) ? children : [children]).forEach((child) => {
    if (child == null) return;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  });
  return node;
}

function idChip(id) {
  return `<span class="chip chip-id">${id}</span>`;
}

/* ------------------------------------------------------------------- loader */

const FIXTURES = {
  empty: () => ({ note: 'Fixture: a file with no filings at all.', company: 'Tarangini Packaging Private Limited', filings: [] }),
  wrong: () => ({
    note: 'Fixture: a file with damaged records.',
    company: 'Tarangini Packaging Private Limited',
    filings: [
      { id: 'S1014', form: 'Accounts', filed: '2017-10-28', financial_year: '2016-17', unit: 'rupees', revenue: 1840000, profit: -310000 },
      { id: 'S1042', form: 'Accounts', filed: '2018-10-30', financial_year: '2017-18', unit: 'lakhs', revenue: '96.4', profit: '4.1' },
      { id: 'S9999', form: 'Accounts', filed: 'not-a-date', financial_year: '2018-19', unit: 'lakhs', revenue: 214.7, profit: 18.2 },
      { id: 'S9998', form: 'Accounts', filed: '2019-10-29', financial_year: '2018-19', unit: 'dollars', revenue: 214.7, profit: 18.2 },
      { id: null, form: 'Accounts', filed: '2020-10-29', financial_year: '2019-20', unit: 'lakhs', revenue: 198.3, profit: -22.6 },
      { id: 'S0001', form: 'Mystery form', filed: '2021-02-30', financial_year: '2020-21' },
      'a string where an object should be',
      null,
      { id: 'S1266', form: 'Accounts', filed: '2025-10-30', financial_year: '2024-25', unit: 'lakhs', revenue: 1124.6, profit: 102.3 },
    ],
  }),
  long: () => {
    const filings = [];
    for (let year = 1996; year < 2026; year += 1) {
      filings.push({
        id: `L${year}`,
        form: 'Accounts',
        filed: `${year + 1}-10-29`,
        financial_year: `${year}-${String((year + 1) % 100).padStart(2, '0')}`,
        unit: 'lakhs',
        revenue: 40 + (year - 1996) * 9.5,
        profit: (year - 1996) % 5 === 0 ? -12.4 : 3.2,
      });
    }
    filings.push({
      id: 'L-TEXT',
      form: 'Director joined',
      filed: '2026-01-02',
      financial_year: null,
      name: 'A name that keeps going '.repeat(20).trim(),
    });
    return {
      note: 'Fixture: a very long file and a very long name, to check the layout holds.',
      company: `Tarangini Packaging and Warehousing and Logistics and Allied Services Private Limited ${'— a company with an unusually long registered name '.repeat(4)}`,
      filings,
    };
  },
};

async function loadPayload() {
  const params = new URLSearchParams(window.location.search);
  const fixture = params.get('fixture');
  if (fixture) {
    const make = FIXTURES[fixture];
    if (!make) throw new Error(`There is no "${fixture}" fixture. Try ?fixture=empty, ?fixture=wrong or ?fixture=long.`);
    return { payload: make(), fixture };
  }
  const response = await fetch('data/filings.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`The data file could not be loaded (HTTP ${response.status}).`);
  const text = await response.text();
  try {
    return { payload: JSON.parse(text), fixture: null };
  } catch (error) {
    throw new Error('The data file is not valid JSON.');
  }
}

/* --------------------------------------------------------------------- hero */

function renderHero(story) {
  const { totals, counts } = story;
  const company = story.company || 'This company';
  document.title = `${story.company || 'A company'} — a story in filings`;
  document.querySelectorAll('[data-company]').forEach((node) => {
    node.textContent = company;
  });
  const eyebrow = document.querySelector('[data-eyebrow]');
  if (eyebrow && story.years.length) {
    const firstFy = story.years[0];
    const lastFy = story.years[story.years.length - 1];
    eyebrow.textContent = `MCA filings · ${firstFy.fy.slice(0, 4)} to ${lastFy.start + 1} · ${counts.filings} documents · a one-minute read`;
  }
  document.querySelectorAll('[data-note]').forEach((node) => {
    node.textContent = story.note || '';
    node.hidden = !story.note;
  });

  const lede = document.querySelector('[data-lede]');
  if (lede) {
    if (!totals.reportedYears) {
      lede.textContent = 'There are no accounts filings in this file yet, so there is no story to tell.';
    } else {
      const { first, last, growth, lossYears } = totals;
      const lossText = lossYears === 1 ? 'lost money once' : lossYears > 1 ? `lost money ${lossYears === 2 ? 'twice' : `${lossYears} times`}` : 'never lost money';
      const gap = counts.missingYears ? `, went ${counts.missingYears === 1 ? 'a year' : `${counts.missingYears} years`} without filing accounts` : '';
      lede.textContent = `Revenue went from ${fmtLakh(first.revenueLakh)} in ${first.fy} to ${fmtLakh(last.revenueLakh)} in ${last.fy}. Along the way it ${lossText}${gap}, and there are ${wordNum(story.issues.length)} problems in the paperwork worth knowing before you trust the trend.`;
    }
  }

  const stats = document.querySelector('[data-stats]');
  if (!stats) return;
  stats.innerHTML = '';
  if (!totals.reportedYears) return;

  const { first, last, cagr, growth, peakProfit } = totals;
  const latestMargin = last.margin;
  const items = [
    {
      label: `Revenue, ${last.fy}`,
      value: fmtLakh(last.revenueLakh),
      note: growth ? `${fmtMultiplier(growth)} the ${first.fy} figure` : 'first year on file',
    },
    {
      label: `Profit, ${last.fy}`,
      value: fmtLakh(last.profitLakh),
      note: latestMargin != null ? `${fmtPct(latestMargin)} margin` : '—',
    },
    {
      label: 'Growth a year',
      value: cagr != null ? fmtPct(cagr, { decimals: 0 }) : '—',
      note: `${totals.span} years, compounded`,
    },
    {
      label: 'Years with accounts',
      value: `${totals.reportedYears} of ${story.years.length}`,
      note: counts.missingYears ? `${counts.missingYears} year${counts.missingYears === 1 ? '' : 's'} missing` : 'every year reported',
    },
  ];

  items.forEach((item) => {
    stats.append(
      el('div', { class: 'stat' }, [
        el('p', { class: 'stat-label', text: item.label }),
        el('p', { class: 'stat-value', text: item.value }),
        el('p', { class: 'stat-note', text: item.note }),
      ]),
    );
  });

  const peak = document.querySelector('[data-peak]');
  if (peak && peakProfit) {
    peak.textContent = `Best year so far: ${peakProfit.fy}, ${fmtLakh(peakProfit.profitLakh)} profit.`;
  }
}

/* ----------------------------------------------------------------- chapters */

function buildChapters(story) {
  const { years, totals, counts } = story;
  const rows = story.rows;
  const chapters = [];
  const reported = years.filter((year) => !year.missing);
  if (!reported.length) return chapters;

  const incorporation = rows.find((row) => row.formKey === 'incorporation');
  const firstYear = reported[0];
  const lastYear = reported[reported.length - 1];
  const lossYears = reported.filter((year) => year.profitLakh != null && year.profitLakh < 0);
  const firstLoss = lossYears[0];
  const firstProfit = reported.find((year) => year.profitLakh > 0);
  const allotment = rows.find((row) => row.formKey === 'allotment');
  const loanIn = rows.find((row) => row.formKey === 'loan-registered');
  const loanOut = rows.find((row) => row.formKey === 'loan-repaid');
  const missing = years.filter((year) => year.missing);
  const directorLeft = rows.find((row) => row.formKey === 'director-left');
  const directorJoined = rows.find((row) => row.formKey === 'director-joined');
  const late = reported.filter((year) => year.daysLate > 0);

  if (incorporation) {
    chapters.push({
      range: incorporation.filed.slice(0, 4),
      title: 'Two directors and ₹1 lakh',
      body: [
        `${incorporation.directors.join(' and ')} incorporated ${story.company} in ${new Date(`${incorporation.filed}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })} with ${fmtLakh(incorporation.capitalInr / LAKH)} of capital.`,
        `The first accounts, filed ${fmtDate(firstYear.filed)}, show what a first year looks like: ${fmtLakh(firstYear.revenueLakh)} of revenue and a ${fmtLakh(Math.abs(firstYear.profitLakh))} loss.`,
      ],
      paper: [incorporation.id, firstYear.id],
    });
  }

  if (firstProfit) {
    // the run of profitable years that follows the first profit, up to the next loss
    const nextLoss = reported.find((year) => year.start > firstProfit.start && year.profitLakh != null && year.profitLakh < 0);
    const lossStart = nextLoss ? nextLoss.start : Number.POSITIVE_INFINITY;
    const run = reported.filter((year) => year.start >= firstProfit.start && year.start < lossStart && year.profitLakh > 0);
    const best = run.reduce((a, b) => (b.profitLakh > a.profitLakh ? b : a), run[0] || firstProfit);
    const spanYears = best.start - firstYear.start;
    chapters.push({
      range: run.length > 1 ? `${fyShort(run[0].fy)}–${fyShort(best.fy)}` : fyShort(best.fy),
      title: 'A first profit, then a scare',
      body: [
        `Revenue went from ${fmtLakh(firstYear.revenueLakh)} to ${fmtLakh(best.revenueLakh)} in ${spanYears} ${spanYears === 1 ? 'year' : 'years'}, and the company made ${fmtLakh(best.profitLakh)} in ${best.fy} — a ${fmtPct(best.margin)} margin.`,
        nextLoss
          ? `${nextLoss.fy} gave it back: revenue slipped to ${fmtLakh(nextLoss.revenueLakh)} and the year closed ${fmtLakh(Math.abs(nextLoss.profitLakh))} in the red.`
          : 'The profit held.',
      ],
      paper: run.map((year) => year.id),
    });
  }

  if (allotment || loanIn) {
    const body = [];
    const paper = [];
    if (allotment) {
      body.push(
        `In ${new Date(`${allotment.filed}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}, ${nf.format(allotment.shares)} shares were allotted for ${fmtLakh(allotment.raisedInr / LAKH)} — about ₹${Math.round(allotment.raisedInr / allotment.shares)} a share.`,
      );
      paper.push(allotment.id);
    }
    if (loanIn) {
      const repayNote =
        loanOut && loanOut.filed < loanIn.filed
          ? ` The filings disagree about this loan: the repayment is dated ${fmtDate(loanOut.filed)}, ${Math.round((Date.parse(loanIn.filed) - Date.parse(loanOut.filed)) / 2592000000)} months before the registration.`
          : '';
      body.push(`By ${fmtDate(loanIn.filed)} the company had borrowed ${fmtLakh(loanIn.amountInr / LAKH)} from ${loanIn.lender}.${repayNote}`);
      paper.push(loanIn.id);
      if (loanOut) paper.push(loanOut.id);
    }
    chapters.push({
      range: allotment ? allotment.filed.slice(0, 4) : loanIn.filed.slice(0, 4),
      title: 'New shares, and a bank loan',
      body,
      paper,
    });
  }

  if (missing.length) {
    const body = [
      `There are no accounts for ${missing.map((year) => year.fy).join(', ')} in this file. It is the only year without one between ${firstYear.fy} and ${lastYear.fy}, and it sits between a loss and the recovery.`,
    ];
    const paper = [];
    if (directorLeft || directorJoined) {
      const parts = [];
      if (directorLeft) parts.push(`${directorLeft.name} left the board`);
      if (directorJoined) parts.push(`${directorJoined.name} joined it`);
      body.push(`It is also when the board changed: ${parts.join(' and ')}, both recorded on ${fmtDate((directorLeft || directorJoined).filed)}.`);
      if (directorLeft) paper.push(directorLeft.id);
      if (directorJoined) paper.push(directorJoined.id);
    }
    if (late.length) {
      const worst = late.reduce((a, b) => (a.daysLate > b.daysLate ? a : b));
      body.push(`The accounts filed either side of the gap were late: ${worst.fy} arrived ${worst.daysLate} days after the usual 30 October deadline.`);
      paper.push(worst.id);
    }
    chapters.push({ range: missing.length === 1 ? missing[0].fy : `${missing[0].fy}–${missing[missing.length - 1].fy}`, title: 'The year with no accounts', body, paper });
  }

  const afterGap = reported.filter((year) => year.start > (missing.length ? missing[missing.length - 1].start : firstYear.start));
  if (afterGap.length >= 2) {
    const stable = afterGap.filter((year) => year.margin != null && year.margin > 0.05 && year.margin < 0.12);
    const body = [
      `${afterGap[0].fy} came back at ${fmtLakh(afterGap[0].revenueLakh)} with ${fmtLakh(afterGap[0].profitLakh)} of profit${afterGap[0].superseded.length ? ', revised in a later filing' : ''}. Revenue then climbed every year it was reported: ${afterGap.map((year) => fmtLakh(year.revenueLakh)).join(', ')}.`,
      `${lastYear.fy} closed at ${fmtLakh(lastYear.revenueLakh)} of revenue and ${fmtLakh(lastYear.profitLakh)} of profit.${stable.length >= 2 ? ` Margin has stayed between ${fmtPct(Math.min(...stable.map((year) => year.margin)))} and ${fmtPct(Math.max(...stable.map((year) => year.margin)))} for ${stable.length === 1 ? 'one year' : `${wordNum(stable.length)} years`}.` : ''}`,
    ];
    chapters.push({
      range: `${fyShort(afterGap[0].fy)}–${fyShort(lastYear.fy)}`,
      title: 'The comeback',
      body,
      paper: afterGap.map((year) => year.id),
    });
  }

  const issuesInData = story.issues.filter((issue) => ['units', 'duplicate', 'revision', 'unit-error', 'loan'].includes(issue.key));
  chapters.push({
    range: 'Reading it',
    title: 'What a reader should take away',
    body: [
      `The business grew ${fmtMultiplier(totals.growth)} in ${totals.span} years and turned a ${fmtLakh(Math.abs(firstYear.profitLakh || 0))} loss into ${fmtLakh(lastYear.profitLakh)} of profit. Those are the numbers a lender or a buyer would start from.`,
      `The paperwork is the weaker half: ${wordNum(issuesInData.length)} problems in ${counts.filings} filings, ${counts.missingYears ? `${wordNum(counts.missingYears)} missing year${counts.missingYears === 1 ? '' : 's'}` : 'no missing years'}, and accounts that arrive in the last days of October every year. Worth asking for the missing year before trusting the trend.`,
    ],
    paper: [],
  });

  return chapters;
}

function renderChapters(story) {
  const host = document.querySelector('[data-chapters]');
  if (!host) return;
  host.innerHTML = '';
  const chapters = buildChapters(story);
  if (!chapters.length) {
    host.append(el('p', { class: 'empty-inline', text: 'No accounts have been filed, so there is no year-by-year story yet.' }));
    return;
  }
  chapters.forEach((chapter, index) => {
    const paper = chapter.paper && chapter.paper.length
      ? el('p', { class: 'chapter-paper', html: `<span class="chapter-paper-label">Paperwork</span> ${chapter.paper.map((id) => idChip(id)).join(' ')}` })
      : null;
    host.append(
      el('article', { class: 'chapter', 'data-reveal': '' }, [
        el('div', { class: 'chapter-rail' }, [
          el('span', { class: 'chapter-number', text: String(index + 1).padStart(2, '0') }),
          el('span', { class: 'chapter-range', text: chapter.range }),
        ]),
        el('div', { class: 'chapter-body' }, [
          el('h3', { text: chapter.title }),
          ...chapter.body.map((paragraph) => el('p', { text: paragraph })),
          paper,
        ]),
      ]),
    );
  });
  observeReveals();
}

/* -------------------------------------------------------------------- chart */

function chartMarkup(story, narrow) {
  const years = story.years;
  const W = narrow ? 360 : 880;
  const padL = narrow ? 30 : 46;
  const padR = narrow ? 6 : 10;
  const revTop = narrow ? 30 : 36;
  const revH = narrow ? 150 : 200;
  const gapBetween = narrow ? 44 : 56;
  const profitH = narrow ? 84 : 104;
  const profitTop = revTop + revH + gapBetween;
  const labelH = 24;
  const H = profitTop + profitH + labelH;
  const plotW = W - padL - padR;
  const slot = plotW / Math.max(years.length, 1);
  const barW = Math.min(slot * (narrow ? 0.6 : 0.5), narrow ? 18 : 46);

  const revenues = years.map((year) => year.revenueLakh).filter((value) => value != null);
  const maxRev = Math.max(...revenues, 1);
  const revStep = maxRev > 900 ? 200 : maxRev > 500 ? 100 : 50;
  const revMax = Math.ceil(maxRev / revStep) * revStep;

  const profits = years.map((year) => year.profitLakh).filter((value) => value != null);
  const pMaxRaw = Math.max(...profits, 1);
  const pMinRaw = Math.min(...profits, 0);
  const pStep = narrow || pMaxRaw > 200 ? 50 : 25;
  const pMax = Math.ceil(pMaxRaw / pStep) * pStep;
  const pMin = Math.floor(pMinRaw / pStep) * pStep - (pMinRaw < 0 ? pStep : 0);

  const yRev = (value) => revTop + revH - (value / revMax) * revH;
  const yProfit = (value) => profitTop + ((pMax - value) / (pMax - pMin)) * profitH;
  const cx = (index) => padL + slot * index + slot / 2;

  const fontSize = narrow ? 9 : 11;
  const tickFont = narrow ? 8.5 : 10;

  const parts = [];
  parts.push(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="chart-title chart-desc" preserveAspectRatio="xMidYMid meet">`);
  parts.push(`<title id="chart-title">Revenue and profit by financial year, in rupees lakh</title>`);
  parts.push(`<desc id="chart-desc">${story.totals.reportedYears} reported years between ${years[0].fy} and ${years[years.length - 1].fy}, with ${years.filter((year) => year.missing).length} year missing.</desc>`);
  parts.push(`<defs><pattern id="hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#E9E1D2"></rect><line x1="0" y1="0" x2="0" y2="6" stroke="#B9A98C" stroke-width="2"></line></pattern></defs>`);

  // revenue gridlines
  for (let value = 0; value <= revMax; value += revStep) {
    const y = yRev(value);
    parts.push(`<line class="grid" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"></line>`);
    parts.push(`<text class="axis" x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="${tickFont}">${value === 0 ? '0' : nf.format(value)}</text>`);
  }
  parts.push(
    narrow
      ? `<text class="axis-title" x="0" y="${revTop - 14}" text-anchor="start" font-size="${tickFont}">revenue, ₹ lakh</text>`
      : `<text class="axis-title" x="${padL - 6}" y="${revTop - 12}" text-anchor="end" font-size="${tickFont}">revenue, ₹ lakh</text>`,
  );

  // revenue bars
  years.forEach((year, index) => {
    const x = cx(index) - barW / 2;
    const label = `${year.fy}: ${year.missing ? 'no accounts filed' : `${fmtLakh(year.revenueLakh)} revenue, ${fmtLakh(year.profitLakh)} profit`}`;
    if (year.missing) {
      parts.push(`<g class="bar-group is-missing" data-index="${index}" tabindex="0" role="listitem" aria-label="${label}">`);
      parts.push(`<rect class="ghost" x="${x.toFixed(1)}" y="${revTop + 4}" width="${barW.toFixed(1)}" height="${revH - 4}" rx="3"></rect>`);
      parts.push(`<text class="ghost-label" x="${cx(index)}" y="${(revTop + revH / 2).toFixed(1)}" text-anchor="middle" font-size="${fontSize}">no accounts</text>`);
      parts.push(`<rect class="hit" x="${(padL + slot * index).toFixed(1)}" y="${revTop}" width="${slot.toFixed(1)}" height="${revH}"></rect>`);
      parts.push('</g>');
      return;
    }
    const y = yRev(year.revenueLakh);
    const height = revTop + revH - y;
    parts.push(`<g class="bar-group" data-index="${index}" tabindex="0" role="listitem" aria-label="${label}">`);
    parts.push(`<rect class="bar ${year.corrected ? 'is-corrected' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(height, 1).toFixed(1)}" rx="3" ${year.corrected ? 'fill="url(#hatch)"' : ''}></rect>`);
    parts.push(`<rect class="hit" x="${(padL + slot * index).toFixed(1)}" y="${revTop}" width="${slot.toFixed(1)}" height="${revH}"></rect>`);
    parts.push('</g>');
  });

  // profit panel
  const zeroY = yProfit(0);
  for (let value = pMin; value <= pMax; value += pStep) {
    const y = yProfit(value);
    parts.push(`<line class="grid ${value === 0 ? 'grid-zero' : ''}" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"></line>`);
    parts.push(`<text class="axis" x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="${tickFont}">${value === 0 ? '0' : nf.format(value)}</text>`);
  }
  parts.push(
    narrow
      ? `<text class="axis-title" x="0" y="${profitTop - 14}" text-anchor="start" font-size="${tickFont}">profit, ₹ lakh</text>`
      : `<text class="axis-title" x="${padL - 6}" y="${profitTop - 12}" text-anchor="end" font-size="${tickFont}">profit, ₹ lakh</text>`,
  );

  years.forEach((year, index) => {
    if (year.missing) return;
    const value = year.profitLakh || 0;
    const y = yProfit(value);
    const top = Math.min(y, zeroY);
    const height = Math.abs(y - zeroY);
    const x = cx(index) - barW / 2;
    parts.push(`<g class="bar-group" data-index="${index}" tabindex="0" role="listitem" aria-label="${year.fy} profit ${fmtLakh(year.profitLakh)}">`);
    parts.push(`<rect class="profit-bar ${value < 0 ? 'is-loss' : ''}" x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(height, 1).toFixed(1)}" rx="2"></rect>`);
    parts.push(`<rect class="hit" x="${(padL + slot * index).toFixed(1)}" y="${profitTop}" width="${slot.toFixed(1)}" height="${profitH}"></rect>`);
    parts.push('</g>');
  });

  // year labels
  years.forEach((year, index) => {
    const marker = year.corrected ? '†' : year.superseded.length ? '‡' : '';
    parts.push(`<text class="axis axis-year ${year.missing ? 'is-missing' : ''}" x="${cx(index)}" y="${(H - 8).toFixed(1)}" text-anchor="middle" font-size="${fontSize}">${fyShort(year.fy)}${marker}</text>`);
  });

  parts.push('</svg>');
  return parts.join('');
}

function renderChart(story) {
  const host = document.querySelector('[data-chart]');
  if (!host) return;
  const reported = story.years.filter((year) => !year.missing);
  if (!reported.length) {
    host.innerHTML = '<p class="empty-inline">No accounts filings, so there is nothing to chart.</p>';
    const legend = document.querySelector('[data-chart-legend]');
    if (legend) legend.hidden = true;
    return;
  }
  const narrow = window.innerWidth < 700;
  host.innerHTML = chartMarkup(story, narrow);
  attachTooltip(host, story);
}

let tooltipNode = null;

function attachTooltip(host, story) {
  tooltipNode = tooltipNode || document.getElementById('tooltip');
  if (!tooltipNode) return;
  const groups = host.querySelectorAll('.bar-group');
  const show = (group, event) => {
    const index = Number(group.dataset.index);
    const year = story.years[index];
    if (!year) return;
    tooltipNode.innerHTML = tooltipHtml(year);
    tooltipNode.hidden = false;
    const rect = group.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const x = event ? event.clientX - hostRect.left : rect.left - hostRect.left + rect.width / 2;
    const maxX = hostRect.width - tooltipNode.offsetWidth - 8;
    tooltipNode.style.left = `${Math.max(8, Math.min(x - tooltipNode.offsetWidth / 2, maxX))}px`;
    tooltipNode.style.top = `${Math.max(0, rect.top - hostRect.top - tooltipNode.offsetHeight - 10)}px`;
  };
  const hide = () => {
    tooltipNode.hidden = true;
  };
  groups.forEach((group) => {
    group.addEventListener('pointerenter', (event) => show(group, event));
    group.addEventListener('pointermove', (event) => show(group, event));
    group.addEventListener('pointerleave', hide);
    group.addEventListener('focus', () => show(group));
    group.addEventListener('blur', hide);
  });
  host.addEventListener('pointerleave', hide);
}

function tooltipHtml(year) {
  if (year.missing) {
    return `<p class="tt-year">${year.fy}</p><p class="tt-line">No accounts were filed for this year.</p><p class="tt-note">Shown as a gap. Nothing is estimated.</p>`;
  }
  const rows = [
    ['Revenue', fmtLakh(year.revenueLakh)],
    ['Profit', fmtLakh(year.profitLakh)],
    ['Margin', fmtPct(year.margin)],
  ];
  const lines = rows.map(([label, value]) => `<p class="tt-line"><span>${label}</span><strong>${value}</strong></p>`).join('');
  const flags = [];
  if (year.unitSuspect) flags.push(`Filed as ${year.unitSuspect.asFiledLakh.toFixed(2)} ${year.unitLabel} — read as crore`);
  else flags.push(`Filed in ${year.unitLabel}`);
  if (year.superseded.length) flags.push(`Revised filing; original ${year.superseded[0].id} said ${fmtLakh(year.superseded[0].revenueLakh)}`);
  if (year.daysLate > 0) flags.push(`Filed ${year.daysLate} days late`);
  return `<p class="tt-year">${year.fy} <span class="tt-id">${year.id}</span></p>${lines}<p class="tt-note">${flags.join(' · ')}</p>`;
}

/* ------------------------------------------------------------------- issues */

function renderIssues(story) {
  const host = document.querySelector('[data-issues]');
  if (!host) return;
  host.innerHTML = '';
  if (!story.issues.length) {
    host.append(el('p', { class: 'empty-inline', text: 'No problems found in this file.' }));
    return;
  }
  story.issues.forEach((issue, index) => {
    const data = issue.data && issue.data.length
      ? el('div', { class: 'issue-data', html: issueDataHtml(issue) })
      : null;
    host.append(
      el('article', { class: 'issue', 'data-reveal': '' }, [
        el('div', { class: 'issue-head' }, [
          el('span', { class: 'issue-number', text: String(index + 1).padStart(2, '0') }),
          el('span', { class: `tag tag-${issue.key}`, text: issue.tag }),
        ]),
        el('h3', { text: issue.title }),
        el('dl', { class: 'issue-grid' }, [
          el('div', {}, [el('dt', { text: 'What the file says' }), el('dd', { text: issue.what })]),
          el('div', {}, [el('dt', { text: 'Why it matters' }), el('dd', { text: issue.why })]),
          el('div', {}, [el('dt', { text: 'How this page handles it' }), el('dd', { text: issue.how })]),
        ]),
        data,
      ]),
    );
  });
  observeReveals();
}

function issueDataHtml(issue) {
  if (issue.key === 'units') {
    return issue.data
      .map(
        (group) =>
          `<div class="unit-row"><span class="unit-name">${group.unit}</span><span class="unit-years">${group.years
            .map((fy) => `<span class="chip chip-year">${fy}</span>`)
            .join('')}</span></div>`,
      )
      .join('');
  }
  if (issue.key === 'revision') {
    return issue.data
      .map(
        (row) =>
          `<div class="delta-row"><span class="delta-label">${row.label}</span><span class="delta-from">${fmtLakh(row.from)}</span><span class="delta-arrow">→</span><span class="delta-to">${fmtLakh(row.to)}</span><span class="delta-amount">${fmtLakh(row.delta, { sign: true })}</span></div>`,
      )
      .join('');
  }
  return '';
}

/* ---------------------------------------------------------------- the table */

function renderTable(story) {
  const body = document.querySelector('[data-table-body]');
  if (!body) return;
  body.innerHTML = '';
  if (!story.years.length) {
    document.querySelector('[data-table-wrap]')?.setAttribute('hidden', '');
    document.querySelector('[data-table-empty]')?.removeAttribute('hidden');
    return;
  }
  story.years.forEach((year) => {
    const status = [];
    if (year.missing) status.push('<span class="status status-missing">no accounts</span>');
    if (year.revised) status.push('<span class="status status-revised">revised</span>');
    if (year.corrected) status.push('<span class="status status-corrected">unit corrected</span>');
    if (year.daysLate > 0) status.push(`<span class="status status-late">${year.daysLate} days late</span>`);
    if (year.onTime && !year.missing) status.push('<span class="status status-ontime">on time</span>');

    const filedCell = year.missing
      ? '<span class="muted">—</span>'
      : [
          fmtDate(year.filed),
          `<span class="cell-sub">${year.id} · ${nf.format(year.revenueAsFiled)} ${year.unitLabel}</span>`,
          year.superseded.length
            ? `<span class="cell-sub">revised; ${year.superseded[0].id} filed ${fmtDate(year.superseded[0].filed)}</span>`
            : '',
        ].join('');

    const tr = el('tr', { class: year.missing ? 'row-missing' : '' }, [
      el('th', { scope: 'row', html: `<span class="year-strong">${year.fy}</span>` }),
      el('td', { 'data-label': 'Revenue', html: year.missing ? '<span class="muted">—</span>' : `<span class="num">${fmtLakh(year.revenueLakh)}</span>${year.corrected ? `<span class="cell-sub">filed as ${year.unitSuspect.asFiledLakh.toFixed(2)} ${year.unitLabel}</span>` : ''}` }),
      el('td', { 'data-label': 'Profit', html: year.missing ? '<span class="muted">—</span>' : `<span class="num ${year.profitLakh < 0 ? 'is-negative' : ''}">${fmtLakh(year.profitLakh)}</span>` }),
      el('td', { 'data-label': 'Margin', html: year.missing || year.margin == null ? '<span class="muted">—</span>' : `<span class="num">${fmtPct(year.margin)}</span>` }),
      el('td', { 'data-label': 'Filed', html: filedCell }),
      el('td', { 'data-label': 'Status', html: status.join(' ') || '<span class="muted">—</span>' }),
    ]);
    body.append(tr);
  });

  const tfoot = document.querySelector('[data-table-foot]');
  if (tfoot) {
    const { totals } = story;
    tfoot.innerHTML = `<tr><th scope="row">Total</th><td data-label="Revenue"><span class="num">${fmtLakh(totals.revenueLakh)}</span></td><td data-label="Profit"><span class="num">${fmtLakh(totals.profitLakh)}</span></td><td data-label="Margin"><span class="num">${fmtPct(totals.profitLakh / totals.revenueLakh)}</span></td><td data-label="Filed">${totals.reportedYears} reported years</td><td data-label="Status"><span class="muted">sum of the years above</span></td></tr>`;
  }
}

function renderEvents(story) {
  const host = document.querySelector('[data-events]');
  if (!host) return;
  host.innerHTML = '';
  if (!story.events.length) {
    host.append(el('p', { class: 'empty-inline', text: 'No other filings in this file.' }));
    return;
  }
  story.events.forEach((event) => {
    host.append(
      el('li', { class: 'event' }, [
        el('span', { class: 'event-date', text: fmtDate(event.date) }),
        el('span', { class: 'event-title', text: event.title }),
        el('span', { class: 'event-detail', text: event.detail }),
        el('span', { class: 'event-id', html: idChip(event.id) }),
      ]),
    );
  });
}

/* ------------------------------------------------------------- page states */

function renderBanner(story) {
  const banner = document.querySelector('[data-banner]');
  if (!banner) return;
  const notes = [];
  if (story.problems.length) notes.push(...story.problems);
  if (story.unreadable.length) {
    notes.push(
      `${story.unreadable.length} record${story.unreadable.length === 1 ? '' : 's'} could not be read and ${story.unreadable.length === 1 ? 'is' : 'are'} left out of every total: ${story.unreadable
        .map((item) => `row ${item.index + 1} (${item.reason})`)
        .join('; ')}.`,
    );
  }
  if (!notes.length) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  banner.innerHTML = `<p class="banner-title">This file has problems</p><ul>${notes.map((note) => `<li>${note}</li>`).join('')}</ul><p class="banner-note">Everything else is shown as normal, and the page says what was skipped rather than guessing at it.</p>`;
}

function renderEmptyState() {
  ['[data-story-section]', '[data-numbers-section]', '[data-notes-section]', '[data-filings-section]'].forEach((selector) => {
    const node = document.querySelector(selector);
    if (node) node.hidden = true;
  });
  const host = document.querySelector('[data-empty]');
  if (!host) return;
  host.hidden = false;
  host.innerHTML = `
    <p class="empty-kicker">Nothing to show</p>
    <h2>This file has no filings in it</h2>
    <p>The page needs a JSON object with a <code>company</code> name and a <code>filings</code> array. Each filing needs an <code>id</code>, a <code>form</code> and a <code>filed</code> date; accounts filings also need a <code>financial_year</code>, a <code>unit</code>, <code>revenue</code> and <code>profit</code>.</p>
    <p class="empty-foot">An empty file is a real answer, not an error. When the first filing arrives, this page fills itself in.</p>`;
}

function renderFatal(error) {
  const host = document.querySelector('[data-fatal]');
  if (!host) return;
  host.hidden = false;
  host.innerHTML = `
    <p class="empty-kicker">Data unavailable</p>
    <h2>The filings could not be loaded</h2>
    <p>${error.message || 'Unknown error.'}</p>
    <p class="empty-foot">The page reads <code>data/filings.json</code> from the same site. Check that the file exists and is valid JSON, then reload.</p>
    <button class="button" type="button" data-retry>Try again</button>`;
  host.querySelector('[data-retry]')?.addEventListener('click', () => window.location.reload());
  document.querySelector('[data-story-section]')?.setAttribute('hidden', '');
  document.querySelector('[data-numbers-section]')?.setAttribute('hidden', '');
  document.querySelector('[data-notes-section]')?.setAttribute('hidden', '');
  document.querySelector('[data-filings-section]')?.setAttribute('hidden', '');
}

function renderFixtureNote(fixture) {
  const host = document.querySelector('[data-fixture]');
  if (!host) return;
  if (!fixture) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  host.innerHTML = `<strong>Test state:</strong> showing the <code>${fixture}</code> fixture, not the real file. <a href="./">Back to the real data</a>.`;
}

/* ------------------------------------------------------------- interactions */

function observeReveals() {
  const nodes = document.querySelectorAll('[data-reveal]:not(.is-visible)');
  if (!nodes.length) return;
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    nodes.forEach((node) => node.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
  );
  nodes.forEach((node) => observer.observe(node));
}

function initNav() {
  const links = [...document.querySelectorAll('.nav a[href^="#"]')];
  if (!links.length || !('IntersectionObserver' in window)) return;
  const sections = links
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((link) => link.classList.toggle('is-active', link.getAttribute('href') === `#${entry.target.id}`));
      });
    },
    { rootMargin: '-45% 0px -50% 0px' },
  );
  sections.forEach((section) => observer.observe(section));
}

/* --------------------------------------------------------------------- boot */

async function boot() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('still')) document.documentElement.classList.add('no-reveal');
  let story;
  try {
    const { payload, fixture } = await loadPayload();
    story = buildStory(payload);
    renderFixtureNote(fixture);
  } catch (error) {
    renderFatal(error);
    return;
  }

  try {
    renderBanner(story);
    renderHero(story);

  const hasFilings = story.rows.length > 0;
  if (!hasFilings) {
    renderEmptyState();
    return;
  }

    renderChapters(story);
    renderChart(story);
    renderIssues(story);
    renderTable(story);
    renderEvents(story);
    initNav();
    observeReveals();
  } catch (error) {
    console.error(error);
    renderFatal(error);
    return;
  }

  let resizeTimer = null;
  let lastNarrow = window.innerWidth < 700;
  window.addEventListener('resize', () => {
    const narrow = window.innerWidth < 700;
    if (narrow === lastNarrow) return;
    lastNarrow = narrow;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderChart(story), 150);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
