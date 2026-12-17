# Receipt OCR and expense automation

Tala Logistics Inc., a fictional Philippine SME, uses a Gmail inbox to collect staff receipts and a Google Sheets ledger to track expenses. Read [the business story behind this build](CASE-STUDY.md) for the owner's perspective.

## What it does

- Splits each email into receipts and reads PDFs, photos and inline e-receipts.
- Assigns one of 15 categories and a GL account, converts configured currencies to PHP and estimates input VAT.
- Checks dates, totals, confidence, approval limits and duplicate submissions before writing a row.
- Optionally labels the message and replies once with the results.
- Sends finance a Monday report with spending, budget projections and exceptions.

## Architecture

```mermaid
flowchart LR
  subgraph Intake
    Gmail --> Split{Receipt source}
    Split -->|PDF| PDF[Free PDF text layer]
    PDF -->|Readable| AI[Claude Haiku extraction]
    PDF -->|Scan| OCR[Google Cloud Vision OCR]
    Split -->|Photo| OCR
    OCR -->|Readable| AI
    OCR -->|Failed or short| Vision[Claude vision or PDF]
    Vision --> Result{Transient Claude failure?}
    Split -->|Email body| AI
    AI --> Result
    Result -->|No| Check[VAT, policy and duplicates]
    Result -->|Yes| Retry[Retry after 5 seconds, then after 15 seconds if still transient] --> Check
    Split -->|Unsupported or missing| Review[Review row]
    Review --> Check
    Check --> Ledger[(Google Sheets)]
    Ledger --> Close[Label and reply]
  end
  subgraph Weekly
    Monday[Monday 08:00 Manila] --> Read[Read ledger]
    Read --> Metrics[Compute metrics]
    Metrics --> Commentary[Optional Claude commentary]
    Commentary --> Digest[HTML digest via Gmail]
    Metrics --> Digest
  end
  Ledger --> Read
```

## Why this design is cheap

A PDF with readable text skips OCR. For scans and photos, word positions from Google Vision keep labels and amounts on the same line. Rotated pages or missing geometry use Vision’s original text. These are planning estimates for the demo, excluding hosting and workspace fees.

| Step | Assumed cost |
|---|---|
| PDF text layer | Free |
| Google Cloud Vision OCR | First 1,000 units/month free, then $1.50 per 1,000 |
| Claude Haiku 5.5 text | $0.10 input and $0.50 output per million tokens, about $0.0004 per receipt |
| Claude vision fallback | About $0.0006 per receipt |
| Google Document AI Expense Parser, alternative considered | $0.10 per document |

Photos normally go through Google Vision OCR followed by Claude text extraction. When OCR stays in the free tier, 520 × $0.0004 ≈ $0.21 a month, and the cost stays under $0.35 even if every photo needed the Claude vision fallback.

## Quick start

1. From this directory run `cp .env.example .env`. Generate a key with `openssl rand -hex 32` and paste it after `N8N_ENCRYPTION_KEY=` in `.env`. Keep a secure backup.
2. Run `docker compose up -d`, open [local n8n](http://localhost:5678) and create the owner account.
3. Import [Receipt intake](workflows/receipt-intake.json) and [Weekly expense digest](workflows/weekly-expense-digest.json) from files. Leave both inactive during setup.
4. Enable Gmail, Google Sheets and Cloud Vision APIs in your Google Cloud project. Connect the following credentials in n8n.

| Credential | Where to use it |
|---|---|
| Gmail OAuth2 | Inbox trigger, label, reply and digest. Register `http://localhost:5678/rest/oauth2-credential/callback` as the OAuth redirect URI. |
| Google Sheets OAuth2 | Both ledger reads and the append. Give the account edit access. |
| Anthropic API | Claude Extract, Claude Retry, Claude Retry 2, Write Commentary and Write Commentary Retry |
| Query Auth named Google Vision | Google Vision OCR. Use parameter name `key` and an API key restricted to the Cloud Vision API. |

5. Create a spreadsheet with a `Ledger` tab. Paste this tab-separated header into A1.

```text
Row ID	Status	Review Reasons	Notes	Receipt Date	Vendor	Vendor TIN	VAT Status	Doc Type	Receipt No	Category	Category Name	GL Account	Description	Currency	Total	Amount (PHP)	VATable Sales	Input VAT	VAT-Exempt	Zero-Rated	Net of VAT	Payment Method	Reimbursable	Project	Submitted By	Submitter Note	Received At	Source File	Extraction Path	Confidence	AI Cost (USD)	Receipt Key	Message ID	Email Link	Processed At
```

6. Create a `Review Queue` tab, copy the headers and put `=FILTER(Ledger!A:AJ, Ledger!B:B="needs_review")` in A2. Copy the ID between `/d/` and `/edit` in the sheet URL to both settings nodes.
7. Set the digest recipients and allowed senders. To label mail, create `receipts-logged` in Gmail and enter its label ID in Settings. Publish the workflows after testing.

### Settings

| Setting | Initial value | Purpose |
|---|---|---|
| `spreadsheetId` | `REPLACE_ME_SPREADSHEET_ID` | Required Google Sheet ID |
| `ledgerSheet` | `Ledger` | Tab name |
| `companyName` | `Tala Logistics Inc.` | Name in replies |
| `companyTin` | Blank | Buyer TIN for matching, digits only |
| `allowedSenders` | Blank | Comma-separated addresses or domains, including subdomains |
| `ocrEngine` | `gcp_vision` | gcp_vision or claude_vision |
| `model` | `claude-haiku-5-5` | Extraction model |
| `minConfidence` | `0.8` | Minimum score from 0 to 1 |
| `approvalLimitPhp` | `10000` | Maximum automatic approval in PHP |
| `maxReceiptAgeDays` | `90` | Oldest accepted receipt in days |
| `minOcrChars` | `40` | Minimum readable characters |
| `maxTextChars` | `12000` | Text limit per request |
| `minImageBytes` | `15000` | Ignore smaller images |
| `maxOcrBytes` | `7000000` | Maximum attachment bytes |
| `maxVisionBytes` | `3700000` | Maximum Claude file bytes |
| `vatRate` | `0.12` | VAT as a fraction |
| `fxRatesToPhp` | `{"USD": 58.50, "EUR": 63.00}` | Positive PHP rates by currency. Example rates only, empty defaults to {} |
| `buyerInfoThresholdPhp` | `1000` | Check buyer TIN at this amount |
| `processedLabelId` | Blank | Gmail ID of receipts-logged |
| `sendAcknowledgement` | `true` | Enable replies for allowlisted senders |
| `timezone` | `Asia/Manila` | Local dates and times |

Use `#reimburse`, `#reimbursable` or `#personal` for a personal expense and `#company`, `#companycard` or `#corpcard` for company spending. Conflicting tags leave the field blank. Include a project like `#PRJ-1042` in the subject or the first 500 body characters.

### Digest Settings

| Setting | Initial value | Purpose |
|---|---|---|
| `spreadsheetId` | `REPLACE_ME_SPREADSHEET_ID` | Required Sheet ID |
| `ledgerSheet` | `Ledger` | Same tab as intake |
| `recipients` | `REPLACE_ME_EMAIL` | Required comma-separated email addresses |
| `companyName` | `Tala Logistics Inc.` | Digest subject and heading |
| `timezone` | `Asia/Manila` | Reporting date |
| `budgetsPhp` | `{}` | JSON overrides by category code in pesos, e.g. {"FUEL":180000} |
| `aiCommentary` | `true` | Allow model commentary |
| `model` | `claude-haiku-5-5` | Commentary model |
| `minutesPerReceipt` | `4` | Estimated manual entry time |
| `hourlyCostPhp` | `250` | Hourly labor value in PHP |
| `outlierMultiple` | `3` | Flag spend above this multiple of the category median |

Default budgets and category keywords are in [categories.js](lib/categories.js). A zero budget disables percentage and over-budget checks for that category.

### Testing with the samples

Use a test inbox and ledger. Start the trigger and email the [sample PDFs](samples/receipts/) from a second allowed address. Paste `04-toll-ereceipt.txt` into an email with subject `Receipt`. Send 01 before 09 to check duplicate detection. Sample 10 is a quotation, 11 exceeds the limit and 12 demonstrates a stale date in December 2026. Date checks use the day of execution, so older fixtures can enter review. Run the digest manually with a test recipient to inspect the report.

## Ledger columns

| Column | Meaning |
|---|---|
| Row ID | Stable ID from message and attachment index |
| Status | Review or approval decision |
| Review Reasons | Blocking messages |
| Notes | Informational messages |
| Receipt Date | Printed date |
| Vendor | Seller name |
| Vendor TIN | Formatted seller tax number |
| VAT Status | Seller registration class |
| Doc Type | Document type |
| Receipt No | Printed identifier |
| Category | Expense code |
| Category Name | Expense label |
| GL Account | General ledger account |
| Description | Purchase summary |
| Currency | Original currency |
| Total | Original amount |
| Amount (PHP) | Converted gross amount |
| VATable Sales | Sales subject to VAT |
| Input VAT | Printed or estimated tax |
| VAT-Exempt | Printed exempt sales |
| Zero-Rated | Printed zero-rated sales |
| Net of VAT | PHP gross less input VAT |
| Payment Method | How the buyer paid |
| Reimbursable | Yes or no from a subject or body tag |
| Project | Project tag |
| Submitted By | Sender address |
| Submitter Note | Subject without prefixes or tags |
| Received At | Email time |
| Source File | Attachment name or email body |
| Extraction Path | Reading method |
| Confidence | Model confidence from 0 to 1 |
| AI Cost (USD) | Estimated extraction token cost |
| Receipt Key | Vendor, receipt number, date and total in centavos |
| Message ID | Gmail identifier |
| Email Link | Original message in Gmail |
| Processed At | Local processing time |

## Statuses and human review

Rows without blockers are `auto_approved`. Open each `needs_review` item from Review Queue, follow its Email Link and compare the source with the figures. Correct the original Ledger row, including affected totals and VAT, then change Status to `approved` or `rejected`. Check a `duplicate` against the referenced row before changing it. Only approved and auto-approved expenses count toward spending. Retrying the same message skips existing Row IDs. Run one intake writer at a time because reading and appending are separate Sheets operations.

## Flags

| Code | Meaning | Blocks auto-approval? |
|---|---|---|
| `not_receipt` | Document does not establish a purchase | Yes |
| `payment_proof_only` | Payment confirmation only | Yes |
| `multiple_receipts` | Split receipts into separate files | Yes |
| `missing_vendor` | No seller name | Yes |
| `missing_date` | No valid receipt date | Yes |
| `missing_total` | No readable total | Yes |
| `future_date` | More than one day ahead | Yes |
| `stale_receipt` | Older than the configured age limit | Yes |
| `non_positive_total` | Total is zero or negative | Yes |
| `foreign_currency_no_rate` | No PHP conversion rate | Yes |
| `totals_mismatch` | Breakdown differs by over ₱1 even after service charge | Yes |
| `vat_mismatch` | Printed VAT differs by over ₱1 | Yes |
| `low_confidence` | Below the confidence threshold | Yes |
| `uncategorized` | No matching expense category | Yes |
| `over_approval_limit` | PHP gross exceeds the limit | Yes |
| `extraction_failed` | Claude extraction failed. Transient failures get up to two retries after waits of 5 and 15 seconds. Each attempt times out after 30 seconds. | Yes |
| `unsupported_file` | Resend in a supported format | Yes |
| `unreadable_file` | File could not be read | Yes |
| `file_too_large` | File exceeds the reading limit | Yes |
| `no_receipt_found` | No usable attachment or body | Yes |
| `duplicate` | Matching key with a receipt number | Yes |
| `possible_duplicate` | Same vendor, date and total with different or absent numbers | Yes |
| `fx_converted` | Converted to PHP | No |
| `vat_computed` | Estimated VAT from the available figures | No |
| `vat_status_unknown` | Seller registration unclear | No |
| `buyer_info_missing` | Buyer TIN absent or different at the threshold | No |
| `no_receipt_number` | No invoice or receipt number | No |
| `ai_note` | Model reported a concern | No |
| `ai_retried` | Claude read the receipt after two or three attempts | No |
| `ocr_fallback` | Claude read the file after OCR failed or returned little text | No |

## The weekly digest

Every Monday at 08:00 Manila time, finance receives month-to-date gross spend, input VAT, category budgets and projections, the five largest vendors and the full review backlog. The report flags duplicates processed this month, unusually large expenses against at least five other category receipts in the last 90 days, and exceeded budgets. Spending uses the receipt date or received date. Processing counts and estimated labor savings use the processing date. Transient commentary failures get one retry after 10 seconds, with a 30-second timeout per attempt. Commentary uses aggregate metrics and is omitted if disabled, empty or unavailable.

## Measuring accuracy

With Node.js 22 or newer, set `ANTHROPIC_API_KEY` in your shell and run `npm run eval` for a paid text evaluation. Use `npm run eval -- --mode pdf --limit 3` for PDFs. On macOS, run `npm run samples -- --png` before using `--mode vision` or `--mode ocr`. OCR also needs `GOOGLE_VISION_API_KEY`. Inline receipts always use text. The scorer checks receipt classification, vendor, date, total, VAT, VAT status, category and currency against [the sample definitions](samples/receipts.json). It reports field accuracy, correct totals and estimated Claude cost.

## Development

No installation is needed. Run `npm test` for offline tests, `npm run samples` to regenerate the fixtures and `npm run check` to verify sync, workflow structure and tests.

Each plain script in `lib/` declares dependencies with `// @include` and public names with `// @exports`. The bundler resolves dependencies depth-first and emits each file once. Tests call `loadLib` to evaluate the same source with fresh bindings. Edit node glue in `n8n-code/` and run `npm run sync` to update the workflow JSON.

## Security and privacy

A blank sender list accepts all mail and disables replies. Restrict the inbox and set an allowlist before use. Acknowledgements go only to allowed senders with newly appended rows. RAW cell writes keep receipt text from becoming a formula. The prompt treats receipt contents as untrusted and a schema constrains output. Check suspicious totals against the source.

Keep workflow API keys only in n8n credentials. Gmail and Sheets store data at Google. Google Vision receives files for OCR and Anthropic receives text, context, fallback files or digest metrics depending on the path. Limit ledger access and execution retention. The local HTTP setup binds to loopback and disables secure cookies. BIR compliance checks are aids and do not constitute tax advice.

## Troubleshooting

| Symptom | Check |
|---|---|
| Settings error | Replace placeholder IDs and recipients and validate JSON fields. |
| No intake | Check the sender list, trigger query and existing Gmail label. Use a new message for each test. |
| No acknowledgement | Set a nonempty allowlist, enable replies and check whether all rows were skipped. |
| Vision returns 403 | Check API enablement, restrictions and the Query Auth parameter name. |
| HEIC or attached email | Resend a JPG or forward the original email inline. |
| Blank ledger columns | Check tab name, exact headers and Sheets edit access. |
| Review Queue shows #N/A | FILTER has no matching rows when the queue is empty. |
| Missing commentary | Check approved spend this month, the model and the Anthropic credential. |

Tested with n8n 3.5.8
