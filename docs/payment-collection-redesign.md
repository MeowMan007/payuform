# Payment collection redesign

## Product direction

FinLedger should center the collection workflow around a published payment page. A merchant creates an itemized bill, adds customer questions, previews the result and publishes a link. The payer opens that link without a merchant account, checks the details, submits answers, completes checkout and downloads a receipt. The merchant monitors responses alongside payment states and collected amounts.

The design takes inspiration from three functional patterns and uses FinLedger's own visual identity.

| Reference | Observed behavior | FinLedger decision |
| --- | --- | --- |
| Razorpay Payment Pages | Branded hosted pages with content, payment collection and sharing | Use an independent public payment page with merchant identity, support contact and itemized bill |
| Google Forms | Editing, publishing, responder links and response management | Give merchants a full-page editor, question controls, preview and a response workspace |
| Payment operations dashboards | Financial state, transaction detail and reporting | Connect every submission to a persistent payment and journal, then aggregate totals on the server |

Razorpay documents hosted pages with customizable content and sharing. This supports making the shareable page the central collection object. [Payment Pages](https://razorpay.com/docs/payments/payment-pages)

Google Forms requires publication before responders can access a form and provides responder links. FinLedger consequently uses an explicit publish action and a generated URL. Each published version is immutable, preserving the bill and questions used by each payer. Merchants can publish a new version behind the same link. [Publish and share forms](https://support.google.com/docs/answer/2839588)

## Merchant experience

The Create payment action opens `/payments/new`. The editor groups bill and business details separately from customer questions and displays a customer preview alongside the controls. Supported questions are short text, paragraph, email, number, dropdown and consent. Name and email are always collected. Public forms use one reusable link for many payers. Customer requests preset and lock the recipient name and email. Each custom field can be required, editable or fixed with a default value; identifying fields such as a student ID are required and highlighted beside the response. Every response also has its own system ID. Identifying field values are labels, not a uniqueness or identity verification guarantee. Questions can be removed and reordered with keyboard-accessible buttons.

Publishing validates the title, merchant details, line items, quantities, prices, discount, tax rate and questions. Missing fields produce a visible error summary above the editor, including when an invalid field is on the other tab. The backend generates a 192-bit random URL token. The sharing view provides copy, open and email-composer actions. Opening an email composer leaves sending under the merchant's control.

The Payment pages workspace displays published pages, response counts, completed payment counts and captured amounts. Selecting a page exposes its sharing controls and response table. Response details refresh periodically. Existing Payments, Financial ledger and Overview views remain connected to the same payment records. Edit form keeps the sharing URL and creates an immutable new version. Counts aggregate across versions; previous responses retain their original labels, amounts and receipt bill. A payer submitting an outdated form must refresh and review the current bill.

## Payer experience

The public page presents the merchant, description, itemized quantities and prices, tax, discount, total, notes and support contact. A separate pane collects the payer's answers. Server validation rejects missing required answers, unknown fields and invalid choices. The browser cannot set the payable amount.

A submission creates an independent payer session with a random receipt capability. Its token permits only that session's status, test checkout and receipt. Public forms do not expose other payers' responses. Customer requests use an addressed bearer link and allow one submission/payment session across versions. Anyone holding that link can access the addressed request, so recipient email verification remains future work. A public payer can choose Submit another response after completion. Payment completion posts the journal atomically and replaying completion cannot duplicate it. Refreshing the same browser session restores the result.

Razorpay's receipt documentation associates downloadable PDF receipts with completed payments. FinLedger likewise blocks its PDF endpoint before capture and generates the receipt from the stored bill and payment. [Payment receipts](https://razorpay.com/docs/payments/payment-pages/receipt)

## Financial and security rules

Prices use integer minor units. The current rule applies a fixed discount before tax and rounds tax half-up to the nearest paise. The preview estimates the same calculation, while the backend owns the final amount. Taxes are generic configurable rates. Jurisdiction-specific GST classification and statutory invoices remain separate work.

Published definitions are immutable at the database layer. Tenant policies cover page definitions and submissions. Capability lookup tables expose no public enumeration endpoints. Publishing and submission use idempotency keys. Public payer audit entries have no authenticated staff actor, so they cannot be mistaken for an owner action.

## Connecting Razorpay

The current checkout remains the existing local test provider. An operational Razorpay integration requires merchant credentials, provider order persistence and a publicly reachable webhook endpoint. The production design should create the provider order from the published bill, launch Standard Checkout with the public key, and verify the returned signature using the server-stored order ID. Captured status must be confirmed before issuing the receipt. [Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps)

Incoming events must verify the raw-body signature, persist before acknowledgement, deduplicate by provider event ID, and tolerate delivery out of order. These requirements come directly from Razorpay's event guidance. [Webhook validation and delivery behavior](https://razorpay.com/docs/webhooks/validate-test)

## Next product increments

1. Persist editable drafts and add recipient email verification, pause/expiry settings, server-side search and pagination beyond the current 100-page/100-response display limits.
2. Connect an approved merchant's Razorpay test account, verify provider contracts, then validate live activation separately.
3. Add reusable templates, conditional questions, richer branding, QR sharing and response exports. Google Forms' section branching provides a useful interaction reference for conditional flows. [Answer-based sections](https://support.google.com/docs/answer/141062)
4. Add conversion analytics with actual view/start events, payment recovery, reminders, refunds and settlement monitoring.

The current deployment runs on localhost. Links work on this computer. External customer sharing requires a hosted HTTPS origin. The two requested sandbox panels have been removed, while checkout and receipts explicitly identify simulated payments.

## Transaction completion

Database dependencies use function scope so commits finish before successful HTTP responses are sent. This avoids immediate follow-up requests observing an unsaved session, page or payment and allows failed commits to return errors. [FastAPI dependency scope](https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-with-yield/#early-exit-and-scope)
