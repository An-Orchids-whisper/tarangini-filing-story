# Tarangini Packaging — a company's story in its filings

A one-page story built from a company's MCA filings: what happened year by year, what the numbers did, and the
errors in the paperwork that have to be handled before any of it can be trusted.

**Live:** https://an-orchids-whisper.github.io/tarangini-filing-story/

Built for the FileSure take-home, from the sample file at
`https://careers.filesure.in/public/data/filings.json`: one fictional company, 19 filing records, 2016 to 2025.

---

## What it does

The page reads the filings and tells one story in four parts:

1. **The story** — six chapters, in date order, each carrying the filing IDs it came from.
2. **The numbers** — revenue and profit by year, normalised to ₹ lakh, with the missing year left as a gap.
3. **Data notes** — the seven things in the file that cannot be taken at face value, and what this page did about each.
4. **Every filing** — the year-by-year accounts as a table (normalised figure, plus the raw figure and its unit),
   then the rest of the paperwork in date order.

Every figure on the page is computed from the JSON at load time. Nothing is typed into the prose: the chapters,
the stats, the chart and the table all read the same objects, so a number cannot drift between them.

---

## The judgement calls, and why

These are the decisions a reader would want to argue with, so each one is stated on the page itself.

### 1. Units: rupees, lakhs and crores → ₹ lakh

`revenue` and `profit` arrive in three units (`rupees` in 2016-17, `lakhs` in most years, `crores` in 2022-23).
Everything is converted to ₹ lakh before it is compared, charted or added up (`UNIT_FACTORS` in
`assets/model.js`). The raw figure and its unit stay visible in every chart tooltip and every table row.

### 2. The duplicate filing

`S1081` appears twice for 2018-19, once dated `29/10/2019` and once `2019-10-29`. Both are the same day in two
formats. Dates are parsed into one canonical ISO date first, then records are matched on id, form, normalised
date and figures; the second copy is dropped. 19 rows become 18 filings.

`DD/MM/YYYY` is read day-first, which is the Indian convention and the only reading that fits `29/10/2019`.
Impossible dates (`31/02/2019`) are rejected rather than rolled over into March.

### 3. The revised filing

`S1166` (27 Oct 2022) and `S1171` (15 Dec 2022, marked `Revised`) both report 2021-22 with different numbers.
The revised filing wins, because it is the company's later statement of the same year: revenue ₹412.9 lakh
against ₹402.9 lakh, profit ₹29.8 lakh against ₹31.5 lakh. The original stays on the record with the difference,
and lateness is measured on the **first** filing for the year — filing a revision late does not make the year
late.

### 4. The 2023-24 unit error

As filed, 2023-24 shows ₹8.91 lakh of revenue in a year labelled `lakhs`, between ₹6.38 crore and ₹11.25 crore.
That is a 98.6% collapse followed by a 126× rebound. The label is wrong, not the business.

The rule that catches it is deliberately blunt, so it can be argued with: **a year whose revenue is under a
quarter of both neighbours, and is followed by a year more than ten times larger, is treated as a wrong unit
label and multiplied by 100.** 8.91 lakh → ₹891 lakh. The year is marked `†` on the chart and `unit corrected`
in the table, and the raw figure stays visible.

Note that the profit margin cannot settle this one: profit and revenue scale together, so the margin reads 8.6%
either way. Continuity of the series is the test.

### 5. The loan that was repaid before it was registered

`S1102` registers a ₹1.2 crore loan on 20 Jan 2020. `S1190` records the repayment on 30 Jun 2019, seven months
earlier. Both dates are shown as filed; neither is adjusted. The page says what it means: either the repayment
date is wrong, or the charge was registered late (a compliance problem). The ID sequence supports the second
reading — `S1190` sits in the 2022-23 block of IDs but carries a 2019 date.

### 6. Loss years

2016-17 and 2019-20 are losses and are shown as losses: negative bars, negative margins, and a total that
includes them. No smoothing.

### 7. The missing year

There is no Accounts filing for 2020-21. The chart shows an empty slot rather than closing the gap, growth is
measured across the years that exist, and no figure is estimated.

---

## Bad input

The page is built to be read by a person when the data is wrong, not to fall over.

| Input | What happens |
| --- | --- |
| `filings: []` | An empty state that explains what the file needs, instead of an empty page. |
| A record with no `id`, no `form`, an unreadable date or an unknown unit | Set aside, counted, and listed in a banner at the top of the page. The rest still renders. |
| Numbers as strings (`"96.4"`) | Accepted. |
| A file that is not JSON, or a failed fetch | A "data unavailable" state with the reason and a retry button. |
| Very long names, long text, 31 years of filings | Layout holds: the company name wraps, long values break, the table becomes cards on a phone. |

Three fixtures let you see this without editing anything:

- `?fixture=empty` — a file with no filings
- `?fixture=wrong` — damaged records: bad dates, an unknown unit, a missing id, a string where an object should be
- `?fixture=long` — a 30-year series and an extremely long company name

`?still=1` turns off the reveal animation, for screenshots and printing.

---

## Design notes

- **Editorial, not dashboard.** The reader is a CA, a lawyer or an owner, not an analyst. Chapters first, chart
  second, workings third. Every claim carries its filing ID.
- **One accent per idea.** Green is revenue and the company, amber is profit, red is loss or a correction. The
  chart never asks the reader to decode a colour.
- **The gap is drawn.** The missing year is a dashed slot with the words "no accounts", not a smoothed line.
- **The chart is SVG drawn from the data**, no chart library, and it is rebuilt for a narrow screen rather than
  scaled down: on a phone the labels, bars and tick steps change.
- **The table becomes cards on a phone**, with the same fields, so nothing needs horizontal scrolling.
- **No framework, no build step, no tracking.** Two JS modules, one stylesheet, one JSON file. It loads on a slow
  connection and it will still work in five years.
- **Print styles** are included, because a filing story gets printed.

### The data file is a snapshot

`data/filings.json` is a copy of the source file, read on 25 December 2026. It is served with the page rather than
fetched from `careers.filesure.in` at runtime: the source is served with `default-src 'none'` and no
`Access-Control-Allow-Origin`, so a browser cannot read it cross-origin. Shipping the snapshot also means the page
works offline and cannot break when the sample file moves.

---

## Run it

```bash
npm start          # python3 -m http.server 8000, then open http://localhost:8000
npm test           # node tests/model.test.mjs
```

The tests pin the four judgement calls above (units, duplicate, revision, unit correction) plus the empty, damaged
and string-number cases. They are plain `node:assert`, no test framework.

---

## Files

```
index.html            markup and the static copy
assets/model.js       data → normalised story (units, dates, duplicates, revisions, the unit-error rule)
assets/app.js         rendering: hero, chapters, chart, notes, table, states
assets/styles.css     the design system
data/filings.json     the source file, as read on 25 Dec 2026
tests/model.test.mjs  checks on the rules
```

---

## What I would do next

- **Compare companies.** The model already returns a neutral story object, so a second company is a matter of a
  selector and a side-by-side chart.
- **Server-rendered first paint.** Right now the story appears after the JSON loads. For a page that will be
  indexed, prerender it at build time and let the JS take over for the tooltips.
- **A proper revision history view** for any year with more than one filing, rather than a single delta line.
- **Export the workings** as a PDF or a spreadsheet, since the reader's next step is usually to put these numbers
  into their own model.
- **Unit detection with more evidence** than two neighbours: a per-filing check against the previous year's
  balance-sheet scale would catch the same error earlier and with less guesswork.

## Limits

- Single company, single file. There is no upload, no login and no storage.
- The source figures are fictional; the page says so under the headline and in the footer.
- The 2023-24 correction is a judgement, not a fact recovered from the file. It is marked as such everywhere it
  appears.
