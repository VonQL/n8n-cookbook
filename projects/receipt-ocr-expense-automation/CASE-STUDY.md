# Case study: from a week of encoding to a 2-minute inbox

> **Tala Logistics Inc. is a fictional company.** The scenario is built from how small Philippine businesses commonly handle receipts. The figures are illustrative assumptions, stated so you can replace them with your own; the workflow itself is real and runs as described in the [README](README.md).

## The company

Tala Logistics is a 45-person delivery and trucking company with a head office in Quezon City and a hub in Cebu. It runs 12 trucks and vans. Drivers, dispatchers and sales staff spend company money every day on diesel, tolls, parking, spare parts, client lunches and the occasional hotel night when a route runs long.

Every one of those purchases produces a receipt, and every receipt has to end up in the books: categorized, with its VAT separated so the company can claim it as input VAT, and checked before anyone gets reimbursed. That comes to roughly **520 receipts a month**.

## How it worked before

Staff took photos of their receipts and sent them to Mae, the accounting assistant, by email, Messenger or as paper in an envelope at month-end. Mae's process for each one:

1. Open the email or photo and zoom in until the faded thermal print is readable.
2. Type the date, vendor, TIN, receipt number, total and VAT breakdown into the expense spreadsheet.
3. Work out the VAT herself when the receipt only printed a total (total × 12/112).
4. Pick the expense account.
5. Check that the receipt isn't a duplicate, isn't too old, and is within the employee's approval limit.
6. Chase the employee when the photo is blurry, cut off, or is a GCash screenshot instead of an invoice.

**What that cost (illustrative):**

| | Before |
|---|---|
| Time per receipt | about 4 minutes |
| Encoding time per month | about 35 hours, plus about 6 hours chasing unreadable receipts |
| Reimbursement turnaround | 3 to 4 weeks, because encoding happens in a month-end batch |
| Visibility | spend by category only after month-end close |
| Errors | typos and wrong accounts found at quarter-end VAT reconciliation |
| Missed input VAT | receipts lost, or VAT never separated, so it was never claimed |

The hidden costs mattered more than the hours. Drivers paid for fuel out of their own pockets and waited a month to get it back. The owner only learned that fuel spend had run 20% over budget after the month was already over. And the same receipt sometimes got reimbursed twice, once from the driver and once from the dispatcher who had paid for the same tank.

## What changed

Staff now email receipts to one address, as an attachment or by forwarding the e-receipt, and can add tags in the subject line such as `#reimburse` or `#PRJ-1042`. Everything after that is automatic:

1. **Collect.** n8n picks the email up within a minute and splits it into receipts: each PDF, each photo, or the e-receipt in the email body. Logos and signature images are ignored.
2. **Read, as cheaply as possible.** A PDF with a text layer is read for free. A photo or scan goes through Google Cloud Vision OCR, where the first 1,000 a month are free. Only when OCR fails does Claude read the image directly.
3. **Understand.** Claude Haiku turns the text into fields: vendor, TIN, VAT status, receipt number, date, total, VATable sales, VAT, payment method and category. A strict schema means it can't return a malformed answer, and it writes `null` rather than guess.
4. **Check and record.** Code, not AI, does the arithmetic in whole centavos: input VAT, net of VAT, peso value of a USD invoice. It then applies the company's rules: duplicates (including the same receipt sent by two people), stale or future dates, totals that don't add up, the ₱10,000 approval limit, and low AI confidence. Each receipt becomes one row in a Google Sheet, marked `auto_approved`, `needs_review` or `duplicate`, with the reason in plain words.
5. **Close the loop.** The sender gets a reply listing what was logged and anything that needs attention. Every Monday at 8am the owner and Mae get a digest: month-to-date spend by category against budget, input VAT, top vendors, the review queue, anomalies, and three AI-written bullet points on what stands out. Every number in the digest is computed by code; the AI only comments on those numbers.

Mae's job moves from typing to reviewing. She opens the **Review Queue** tab, looks at the flagged receipts with their reasons, and changes the status to `approved` or `rejected`.

## Results (illustrative)

| | Before | After |
|---|---|---|
| Time to log a receipt | end of month | about 1 minute after it is emailed |
| Mae's time on receipts | about 41 hours a month | about 3 hours a month reviewing exceptions (assuming 80 to 85% are auto-approved) |
| Reimbursement turnaround | 3 to 4 weeks | weekly, from approved rows |
| Budget visibility | after month-end | every Monday, with a projection to month-end |
| Duplicate claims | found by luck | flagged automatically, with the original row named |
| Running cost | — | under ₱20 a month in AI and OCR fees for 520 receipts |

At a loaded labor cost of ₱250 an hour, the 35 or so hours saved are worth about **₱9,000 a month**. More useful still, those hours go back to work that needs judgment: vendor follow-ups, cash planning and a faster month-end close.

## What still needs a person

Automation handles the routine 80%, and a person still owns the rest. A receipt over the approval limit, a blurry photo, a USD invoice without a configured exchange rate, or a "possible duplicate" goes to review with its reason, never straight into the books. Nothing is deleted or rejected without a human decision.

## Why it's built this way

- **Cheapest reader first.** A free text layer, then free-tier OCR, then AI vision only as a fallback. Google's dedicated receipt parser (Document AI) would cost more than 200 times as much per receipt at this volume.
- **AI for understanding, code for arithmetic.** Language models are good at reading messy receipts, but money math belongs in tested code.
- **Every decision is explainable.** Each flag has a code and a sentence, so Mae can see why a receipt was held, and the owner can tune the rules.
- **Safe by default.** With an allowed-senders list set, only those senders are processed, and only they get replies. Receipt text is treated as untrusted data. Sheet cells are written as plain values, so a vendor name can never turn into a formula, and API keys live only in n8n's credential store.
- **Runs locally.** n8n runs in Docker on any office machine. The only data leaving the building is what Google Vision and Claude need to read the receipts.

## Adapting it to your business

Change the categories, budgets and account codes in one file, set your approval limit and senders in the Settings node, and point it at your own sheet. The same pattern (email in, cheapest reliable reading, structured extraction, rules, a ledger, and a weekly summary) fits supplier invoices, delivery receipts, purchase orders and timesheets.
