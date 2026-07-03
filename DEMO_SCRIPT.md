# DataQA Studio — 20-Minute Business Demo Script

**Audience:** Business stakeholders, non-technical
**Tone:** Conversational, story-driven, avoid all technical jargon
**Goal:** Make them feel the pain of bad data, then show the solution

---

## BEFORE YOU START — Setup Checklist

- [ ] App is running at http://localhost:5173
- [ ] You are on the **Business Impact** page (`/impact`), **Customers tab**
- [ ] Backend Python server is running (for AI demo section)
- [ ] Browser is full-screen, zoom at 100%
- [ ] Clear TargetDB if it has leftover data (Compare & Save → Clear Target)
- [ ] Load demo steps for Orders (Transformation → Demo Steps button)

---

## THE OPENING (2 minutes)

*[Do not touch the app yet. Just talk. Make eye contact.]*

> "Before I show you anything, let me ask you a question.
>
> When your sales team looks at the regional revenue report every Monday morning — how confident are you that those numbers are right?
>
> Not roughly right. Actually right.
>
> Most teams say 'pretty confident.' But when we dig into the data that feeds those reports, we almost always find the same thing: the data has been quietly wrong for months, sometimes years. And the decisions being made on it — hiring, budgets, inventory — have been based on numbers nobody can fully trust.
>
> That's not a technology failure. It's a data quality failure. And today I want to show you what that looks like — and what it looks like when it's fixed."

*[Now open the app. Navigate to Business Impact — Customers tab if not already there.]*

---

## SECTION 1 — "Look What Your Dashboards Are Lying About" (4 minutes)

*[You are on Business Impact → Customers tab]*

> "This is your customer database. The left side is what your dashboards show right now, from raw data. The right side is what they would show if the data was clean."

*[Point to the Data Quality Score gauge]*

> "Zero percent quality score on the left. Ninety-four percent on the right. Let's look at what's causing that gap."

*[Point to the Country Segments KPI tile]*

> "Your 'Customers by Country' report shows eighteen different country segments. But look at the clean side — there are only ten real markets. The other eight are phantom entries. 'US', 'USA', 'United States', and 'us' — four labels, one country. Your marketing team is splitting budget and campaigns across the same audience thinking it's four different groups."

*[Point to the Active Customers tile]*

> "Active customer count. On the left — lower. On the right — higher. The difference isn't new customers. It's the same customers, just stored as 'active', 'ACTIVE', and 'Active'. Your outreach system does an exact match. It's been missing people on every campaign."

*[Point to the Average Age tile]*

> "Average customer age. The dirty number is off. Why? Because someone entered minus-five, nine-nine-nine, and one-forty-five as ages. Real people. Those three impossible numbers are pulling your demographic averages in the wrong direction every time someone runs a segmentation report."

*[Click the ORDERS tab]*

> "Now let's look at orders — because this is where it really hurts."

*[Point to the Revenue KPI tiles and the Revenue Impact Breakdown card]*

> "Revenue. This is the number your finance team reported last quarter. And this is what the revenue actually was once the data was cleaned.
>
> The difference isn't fraud. It isn't missing orders. It's the fact that prices in the database were stored as dollar-sign-one-two-nine-nine — a text label, not a number. So every time your system tried to add them up, it got zero. The revenue was always there. The data just couldn't see it."

*[Point to the Region donut charts]*

> "And your regional sales breakdown. On the dirty side — seven region labels. On the clean side — three. 'North America', 'NORTH AMERICA', and 'north america' were being counted as three separate territories. Your regional P&L was telling three different stories about the same market."

*[Pause. Let it sink in. Look at the audience.]*

> "This is not a hypothetical. This is what we found in this dataset. And in my experience, every dataset has these problems. The question is: how long has yours been running with them?"

---

## SECTION 2 — "Here's Where It Comes From" (2 minutes)

*[Navigate to Data Explorer → click on Orders in the left panel]*

*[The DQ Report opens automatically]*

> "Let me show you where those problems come from. This is the raw data as it lives in your system right now."

*[Point to the overall quality score — should be around 60%]*

> "Sixty percent data quality score. That means four out of every ten fields in this table has some kind of problem. Not missing data — data that looks fine on the surface but is quietly wrong."

*[Click on the Critical Findings items on the right]*

> "These are the specific issues the system found automatically — in seconds. No manual checking, no spreadsheet formulas, no analyst spending a week going through rows. Every problem, categorised, counted, and linked back to exactly which rows are affected."

*[Click the Profiling tab in the DQ Report]*

> "Column by column, it tells you the fill rate, the unique values, the patterns. This is what a data quality assessment normally takes a consultant two weeks to produce. It's ready before anyone has written a single line of cleaning code."

*[Point to the Download PDF button]*

> "And this goes straight to a PDF. Something you can put in front of a data owner or a vendor and say: here's the evidence, here's what needs to be fixed, sign off on it."

---

## SECTION 3 — "The AI Writes the Fix" (2 minutes)

*[Navigate to Query Builder]*

> "Traditionally, fixing data quality issues meant getting a data engineer involved, writing complex SQL, testing it, waiting. That's the bottleneck that kills most data quality projects — the backlog.
>
> Watch this."

*[Type in the chat box — slowly so the audience can see]*

> *Type:* `"Our orders table has inconsistent region names — North America is stored in multiple different cases. Write SQL to standardise all region values to Title Case."`

*[Click Send or hit Enter. Wait for the response.]*

> "Plain English. No technical knowledge required. The AI reads the table schema, understands what you're asking for, and writes the SQL."

*[Point to the generated SQL]*

> "Your analyst doesn't need to know SQL. Your business user can describe the problem in their own words and get a working fix in under ten seconds. And if they want to change something, they just ask again in plain English."

---

## SECTION 4 — "Watch the Data Get Cleaned" (4 minutes)

*[Navigate to Transformation Workbench. Select "orders" from the table dropdown.]*

> "Now this is the cleaning pipeline. Think of it like a recipe — a list of steps that runs against your data in sequence. Every step is documented, named, and can be turned on or off individually."

*[Click "Demo Steps" button to load the pre-built pipeline]*

> "We've pre-loaded the cleaning recipe for this dataset. Let me walk you through what each step does."

*[Point to each step in the steps list on the left]*

> "First step — profiling. Just reads the data so we have a baseline count to compare against at the end.
>
> Step two — remove orders with zero or negative quantity. Those aren't real orders. They were data entry errors that have been sitting in the system.
>
> Step three — remove orders with no product name. Blank. Whatever system created them didn't capture the product. They're phantom records.
>
> Step four — the price field. All those dollar-sign entries. One step, every price becomes a clean number.
>
> Step five — duplicate orders. Orders that got entered twice. We keep the first one, remove the copy.
>
> Step six — the region names. Every variation of North America, Europe, Asia Pacific gets standardised to a consistent format.
>
> Step seven — orphaned orders. Orders linked to customer IDs that don't exist in your customer list. Those are referential integrity failures — orders pointing to ghosts.
>
> Eight steps. Each one named, each one auditable, each one reversible."

*[Click "Run Pipeline" button. Watch the session log on the right.]*

> "And now we run it."

*[Point to the session log as it fills in]*

> "Every step logs exactly what it did. How many rows it touched. How many it removed. No black box. Full audit trail. If anyone ever asks 'what happened to that order', you have the answer right here."

*[Point to the pipeline diagram at the top showing row counts]*

> "Started with forty-six rows. After cleaning — we'll see the final count. Every row that was removed had a documented reason."

---

## SECTION 5 — "The Before and After" (3 minutes)

*[Click "Save to TargetDB", then "View Comparison"]*

*[You are now on Compare & Save, Row-by-row Diff tab]*

> "This is the validation step. Source data on the left — exactly as it came out of your system. Cleaned data on the right. Side by side, row by row."

*[Point to the summary cards at the top]*

> "The numbers at the top tell the story: how many rows were removed, how many values were changed, and how many rows came through clean without needing a single edit — already valid in the source."

*[Point to a changed row with orange highlighting]*

> "Orange means a value was changed. Green means a new, corrected value. Red strikethrough means a row that was removed. Every change is visible, every change is traceable."

*[Click the Stats tab]*

> "Stats tab gives you the comparison summary. Quality score before. Quality score after. This is what you put in front of a data governance team to show the improvement."

*[Click the Source tab, then the Target (Cleaned) tab]*

> "And here you can see the raw source and the clean target independently. If you want to go back and question any decision, it's all here."

*[Pause]*

> "The key thing I want you to notice is that nothing was deleted or overwritten. The original data hasn't been touched. What we've built is a clean, validated copy — the TargetDB — which is what gets fed to your dashboards and reports. The source stays intact for audit purposes."

---

## SECTION 6 — "Compare Any Two Files" (1 minute)

*[Navigate to File Comparison]*

> "One more thing that comes up constantly in data quality work — you get a file from a vendor, or a system migration produces an output file, and you need to know: is this the same as what we started with? What changed?

> This page lets you drop any two CSV or Excel files — source on the left, target on the right — and get an instant row-by-row comparison. No SQL, no scripting. Upload, compare, download the findings."

*[You don't need to demo this extensively — just show the drag-and-drop zones]*

> "It's designed for the analysts who are working with files, not databases. Same rigour, no technical barrier."

---

## THE CLOSE (2 minutes)

*[Navigate back to Business Impact → Orders tab. Show it one more time.]*

> "Let me bring it back to where we started.
>
> That revenue number — the one that was wrong because prices were stored as text — that's fixed.
> Those regional fragments — six labels for one territory — consolidated.
> Those duplicate orders — gone, with a record of why.
>
> What you just watched took about four minutes from raw data to clean, validated output. In a real environment, this same pipeline runs automatically every time new data comes in. It doesn't need an analyst to babysit it. It doesn't need a ticket to IT. It runs, it logs, it flags anything that breaks the rules, and your dashboards get clean numbers.
>
> The cost of bad data isn't just wrong reports. It's the decisions made on wrong reports. The inventory bought based on a fragmented view of demand. The customer segments that are ten percent smaller than they should be. The revenue that looked lower than it was because a field type was wrong.
>
> Most organisations don't know their data has these problems until something breaks badly enough that someone notices. This tool makes the problems visible before they become decisions."

*[Look at the room]*

> "I'm happy to go deeper on any of the specific issues we saw in the data, or talk about how this fits into your existing data infrastructure. What questions do you have?"

---

## HANDLING COMMON QUESTIONS

**"How does it connect to our actual systems?"**
> "The version you've seen today runs on demo data to make the problems visible. In production, the same engine connects directly to your data warehouse, your ERP exports, or any system that produces CSV or database output. The cleaning pipelines you build here run against your real data."

**"Who builds the cleaning rules?"**
> "That's the point — it doesn't require a data engineer. A business analyst who knows what 'North America' should look like can build that rule in plain English. A data steward who knows that age can't be negative writes that rule themselves. The AI handles the SQL. Your business knowledge is the input."

**"How long does implementation take?"**
> "For a first table with known issues, a working pipeline is typically done in a day. For a full data domain — say, customer and order data — a week is realistic. The time saving comes over months and years, because the pipeline runs automatically and the issues don't come back."

**"What happens when the source data changes — new columns, new systems?"**
> "Each pipeline step is independent. Adding a new column means adding one new rule, not rewriting everything. The File Comparison tool is specifically designed for the 'we got a new file from the vendor and something looks different' problem."

**"Is this replacing our current data team?"**
> "No — it's replacing the manual, repetitive part of their work. The part that takes weeks and produces a spreadsheet. Your data team's expertise is still needed to know what 'correct' looks like for your business. This tool lets them enforce that knowledge automatically instead of manually."

---

## TIMING GUIDE

| Section | Time | Cumulative |
|---|---|---|
| Opening — the business problem | 2 min | 2 min |
| Business Impact — customers | 2 min | 4 min |
| Business Impact — orders | 2 min | 6 min |
| Data Explorer — DQ profiling | 2 min | 8 min |
| Query Builder — AI generates SQL | 2 min | 10 min |
| Transformation — demo steps + run | 4 min | 14 min |
| Compare & Save — before/after | 3 min | 17 min |
| File Comparison — quick show | 1 min | 18 min |
| Close + call to action | 2 min | 20 min |

---

## KEY PHRASES TO USE

- "Quietly wrong" — not broken, not missing, just wrong enough to mislead
- "Decisions made on wrong reports" — the real cost
- "Before anyone writes a single line of cleaning code" — speed of profiling
- "Full audit trail" — governance, accountability
- "Your business knowledge is the input" — empowerment message
- "The problems visible before they become decisions" — closing line

## PHRASES TO AVOID

- SQL, AlaSQL, API, backend, localStorage, React — any technical term
- "The algorithm" / "the model" — vague and suspicious to business audiences
- "It's just a demo" — never say this, it undermines the whole presentation
- "Theoretically" / "in future" — stay present tense, what it does NOW
