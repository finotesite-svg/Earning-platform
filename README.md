# Earning Platform

The project contains a React/Vite frontend in `Frontend` and an Express/MongoDB
API in `backend`.

## Active backend

`backend/server.js` is the active MongoDB API entry point. The root `server`
and `start` scripts, as well as `npm start --prefix backend`, launch it.

## Run locally

1. Install frontend dependencies with `npm install`.
2. Install backend dependencies with `npm install --prefix backend`.
3. Copy `backend/.env.example` to `backend/.env`. Generate three independent
   secrets locally; do not reuse values or commit/share the resulting `.env`:

   ```text
   node -e "const c=require('node:crypto'); for(const n of ['JWT_SECRET','CSRF_SECRET','FINGERPRINT_SECRET']) console.log(n+'='+c.randomBytes(48).toString('base64url'))"
   ```

   Put those generated values into the matching variables in `backend/.env`.
   Rotating `JWT_SECRET` invalidates existing login sessions. `TRUST_PROXY_HOPS`
   defaults to `0`; configure it to the exact trusted proxy-hop count only when
   deploying behind a known reverse proxy.

   **Credential incident note:** `backend/.env` was tracked in Git history, and
   a local history scan found non-placeholder values in sensitive-looking
   variables. Treat historical credentials as exposed: rotate `JWT_SECRET` and
   any database credential present in `MONGO_URI`. Removing the current file
   from tracking does not erase historical commits. Coordinate any history
   rewrite with repository owners and everyone using existing clones.

4. Start the API with `npm run server`.
5. In another terminal, start the frontend with `npm run dev`.

### Demo accounts

After MongoDB is running and `backend/.env` is configured, seed local demo
accounts with:

```bash
npm run seed:demo --prefix backend
```

| Account | Phone | Password |
| --- | --- | --- |
| Admin | `+251900000000` | `AdminDemo123!` |
| User | `+251911111111` | `UserDemo123!` |

These accounts are for local testing only. Do not use the demo passwords in
production.

The Vite development server proxies `/api` requests to `http://localhost:5000`.
For another API host, set `VITE_API_BASE_URL` to the API base URL, including
`/api` (for example, `https://api.example.com/api`).

Financial mutations that update the wallet, ledger, and related records use
MongoDB transactions. Run MongoDB as a replica set in every environment where
those operations are enabled; standalone MongoDB instances return a service
unavailable response for transaction-dependent operations rather than applying
partial financial updates. The local MongoDB instance must also be initialized
as a single-node replica set named `rs0` before using the example URI.
For a local Windows MongoDB service, add `replication.replSetName: rs0` to its
`mongod.cfg`, restart the service, and initialize it once with:

```powershell
mongosh --eval "rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })"
```

Keep `?replicaSet=rs0` in `MONGO_URI` and restart the API after changing the
connection string. Do not initialize the replica set a second time if it is
already configured.

### Agent receipt storage

Configure a private S3-compatible bucket before accepting new customer payment,
agent collection, or agent settlement receipts. Set `AGENT_STORAGE_BUCKET`,
`AGENT_STORAGE_REGION`, `AGENT_STORAGE_ACCESS_KEY_ID`, and
`AGENT_STORAGE_SECRET_ACCESS_KEY` in `backend/.env`; set
`AGENT_STORAGE_ENDPOINT` for providers other than AWS S3. Do not commit storage
credentials. New uploads are stored as private objects and streamed through
authenticated API routes. Existing base64 receipts remain readable during
rollout. Agent and admin list endpoints return evidence links/availability
metadata, not base64 data. New receipt images are SHA-256 deduplicated across
customer, collection, and settlement submissions.

New evidence uploads return `503` until storage is configured. The
`npm run agent-evidence:dry-run --prefix backend` only reports legacy receipt
counts and sizes; it does not upload, change, or delete data.

Admins can import bank or Telebirr CSV statements from Agent Settlements. The
CSV must contain `reference`, `amount`, and `date` columns; amounts are ETB and
dates use ISO format. Imports only mark rows and collections as matched or
unmatched; they never approve or credit a deposit. The configured random
second-review percentage flags some verified agent collections for review by
a different administrator.

### Phone verification and password reset

The frontend verification page uses `/api/auth/send-verification` and
`/api/auth/verify-phone`. Password reset uses `/api/auth/forgot-password` and
`/api/auth/reset-password`. The backend currently has no SMS or email delivery
provider. In non-development environments these endpoints fail closed with
`503` until a delivery provider is implemented and integrated. For local end-to-end
testing only, set `NODE_ENV=development` and `AUTH_EXPOSE_CODES=true` in
`backend/.env`; the API will return the generated verification code or reset
token to the frontend. Keep this option disabled outside local development.
Withdrawals require a verified phone, so users cannot withdraw until a real
verification-delivery provider is deployed. New passwords require at least 12
characters with a letter and a number; bcrypt uses work factor 12.

The project does not implement identity-document KYC/AML checks. Determine
applicable requirements for every operating jurisdiction with qualified
compliance/legal advice before enabling real-money payouts; this README is not
a compliance determination.

### Referral fraud review

New registrations store keyed hashes of the registration IP and user agent.
Either matching signal flags a referral and pauses its future commissions; an
admin can review it under **Review flagged referrals** and record a reason to
activate it or keep it flagged. Existing referral fingerprints created before
the new key/version are not compared, because the old signing key must not be
retained for compatibility. Review historical referrals separately during
rollout.

## Connected features

Authentication, task listing/submissions and review, user profiles, daily
rewards, withdrawals, referral tracking, support tickets, notifications, user
administration, role-based access control, and platform settings use the
MongoDB-backed API. Admins can promote or demote other users from the admin
user-management screen; the API always requires at least one active admin.
The admin user-management screen supports server-side name/phone search,
active/blocked and user/admin filters, overall account counts, and a per-user
detail view with wallet ledger entries, task activity, store orders, investment
cycles, payment-account status, flagged withdrawal reviews, phone-OTP verification
status, and related admin actions. Phone verification is read-only here because
it represents completion of the user's OTP flow; the system does not currently
collect identity documents or provide manual identity verification.
Withdrawal requests reserve funds immediately, show the user the payout amount
and exact fee deduction before submission, and enforce configurable daily and
monthly limits (set either limit to `0` for no cap). Admins can move a request
through pending, processing, completed, or rejected states. Completion requires
a transfer reference and payout evidence; rejection refunds the reserved amount
and fee exactly once. Large, high-balance-share, and rapid withdrawal requests
are flagged for admin review. Financial reports include ledger totals, payout
totals, referral totals, and recent audit activity.
The admin overview also summarizes active accounts, approved tasks, task
rewards paid, verified store sales, pending recharge approvals, store orders
awaiting fulfillment, and open support tickets. Its attention queue links to
recent pending submissions and appeals, payment reviews, orders, payouts, and
support tickets.

Referral bonuses for new task-plan purchases are direct-only. Each plan template
sets its own fixed or percentage bonus; when an eligible direct referral buys
the plan, the bonus is credited immediately in the same MongoDB transaction and
is not counted against task-earning caps. No Team A–D or upline commissions are
generated for task-plan purchases. Historical referral ledger entries remain
available for reporting.

Task-plan purchases are disabled by default. Set
`TASK_PLAN_PURCHASES_ENABLED=true` only after reviewing the plan terms, funding,
and legal requirements. New purchases create an immutable `UserPlan` snapshot;
they do not create an investment-cycle record or schedule automatic credits.
Legacy investment returns remain disabled by default and can be enabled with
`INVESTMENT_RETURNS_ENABLED=true` only to process existing investment records
after validating their funding and terms. Existing investment and ledger records
are preserved.

Admins manage task-plan templates at `/admin/products` and the store catalog at
`/admin/store-products`. For each plan, admins configure the price, duration,
daily task cap, optional total cap (defaults to daily cap × duration), optional
maximum approved tasks per day, reward multiplier, and direct referral bonus.
The editor previews maximum earnings relative to the purchase price and warns
when the maximum exceeds 2× the price. New plans remain inactive until the admin
records the underlying activity, uploads valid evidence and legal-term files
(PDF, PNG, JPEG, or WebP, up to 2 MB each), confirms review, and activates the
template. Changes to financial terms or due-diligence materials clear the prior
review and deactivate the template until reviewed and explicitly activated.
Purchased plans keep their saved terms when the template changes.

Task rewards are credited only after admin approval and are atomically limited
by the plan's remaining daily and total caps. The daily boundary uses the
configurable IANA timezone in `/admin/settings`, defaulting to
`Africa/Addis_Ababa`; counters reset lazily on the next approved task, with no
task-income cron job. The maximum is a ceiling, not an automatic or guaranteed
credit. Legacy investment-return processing and reconciliation remain separate.
Daily bonus claims and totals are available in the admin reports with a
date-range filter.

VIP membership is disabled by default and configured in `/admin/settings`.
Admins set a qualifying spend threshold across verified, non-refunded store
orders and historical investment-cycle purchases, then review applications at
`/admin/vip`. Approval is required before benefits apply. Configurable VIP
percentages add to approved task rewards, credit cashback once when a verified
store order is completed (and reverse it if the order is refunded), and uplift
legacy scheduled investment returns.

Admins can update the home-page hero and marketplace promotional copy and
manage up to 10 active or inactive announcements from the Home Page Content
section in `/admin/settings`. Active announcements are shown on the authenticated
user home page; inactive announcements remain available for later editing.
Essential headings and descriptions cannot be saved blank, and a custom hero
image can be uploaded as a PNG, JPEG, or WebP file up to 1 MB. Existing HTTPS
hero image URLs remain supported for compatibility. Store products accept one
to five uploaded PNG, JPEG, or WebP images, up to 1 MB each; task-plan
templates also accept uploaded images up to 1 MB. Evidence and legal-term files
for plan templates can be uploaded as PDF, PNG, JPEG, or WebP files up to
2 MB each.

## Marketplace and task workflows

The customer marketplace tabs link the physical storefront at `/products` and
task-plan templates at `/investment-products`; legacy investment records keep
their separate history. Both product types use the platform wallet for new
purchases. Store
checkout debits the wallet and commits available inventory in one MongoDB
transaction, then snapshots product, price, delivery, and terms on each order
line. Admins progress paid orders at `/admin/store-orders`; wallet refunds are
credited and recorded in the ledger once, with an explicit stock-restocking
decision. Existing manual-payment orders retain their original evidence and
verification workflow. The admin order list supports date, status, payment
method, customer, order ID, product-name, and SKU filters with server-side
pagination. Users can track orders at `/orders`. Customers can
review a product once per completed, verified order; reviews remain private
until an admin publishes them from the Store Products review queue. Customers
can report an issue from order details, which creates a support ticket linked
to that order. Admins manage ticket status and replies at `/admin/support`;
customers can see ticket updates and replies in Support.

Users buy a plan from `/investment-products`; `/my-plans` shows the saved terms
and daily/total progress. Users start tasks from `/tasks` only while they have
an active plan; starting a task reserves capacity and saves
the current task instructions, checklist, category, deadline, and reward.
Task difficulty and scheduled start times are also saved in that snapshot;
scheduled tasks are visible before opening but cannot be started early.
Progress and submissions are available at `/my-tasks`. Users submit up to five
proof items, can appeal a rejection once, and can cancel an in-progress task to
release its reserved slot. Each task start also snapshots its active plan ID.
Admins create and schedule tasks at `/admin/tasks` and review submissions at
`/admin/submissions`; approval credits the lesser of the task reward and the
plan's daily/total remaining cap, and shows any partial or zero credit with its
reason. The task list reports rewards
actually credited from task ledger entries and estimates remaining reward
exposure for active tasks with a configured cap; active uncapped tasks are
identified separately and excluded from that estimate. This estimate is not a
ledger balance or an exact liability. Task rewards are credited only after
approval.

The user earnings summary separates base task rewards, direct referral
bonuses, daily rewards, VIP benefit credits, legacy investment-cycle credits, and
recharge bonuses. The time-period total is labeled as recorded credits and
includes legacy cycle credits; those credits are not merged into task or
referral totals. Task-plan referral bonuses are direct-only and configured per
plan template.

Admin financial reports also show verified physical-store sales separately
from investment-cycle purchase totals and recorded cycle credits. Cycle credits
are ledger activity based on configured terms, not independently verified
profits.

Order and task image/evidence uploads are stored as data URLs in MongoDB in
this implementation. Keep uploads within the configured size limits and use
managed object storage for larger-scale production deployments.

## Customer support and payment operations

Admins create staff accounts by assigning the `support_agent` or
`finance_operator` role in `/admin/users`. The `/admin/agents` workspace lets
admins assign support agents to customers and review agent collection accounts.
An agent cannot approve their own collection account, credit a wallet, or verify
a payout.

Customers can connect Telegram from Support. Set `TELEGRAM_BOT_USERNAME`,
`TELEGRAM_BOT_TOKEN`, and `TELEGRAM_WEBHOOK_SECRET` in `backend/.env`, then
configure the bot webhook to the deployed
HTTPS `/api/support/telegram/webhook` endpoint using that same secret. Linking codes
are single-use and expire after 10 minutes; Telegram IDs are stored uniquely.
Telegram linking remains unavailable until all three settings are present.

For an agent-collected deposit, the customer creates a normal deposit order and
selects their assigned agent's approved collection account. The agent records
the received amount, transfer reference, and receipt, then submits a settlement
with evidence of transfer to the official company account. A finance admin
independently checks the official account and verifies or rejects the batch.
Verification settles the included collections, approves and credits their
eligible deposits in the same transaction. It does not activate a task plan;
task-plan purchase remains a separate user action. Direct company-account
deposits continue through their existing manual verification flow.

Withdrawal requests reserve the customer's wallet funds when created. An admin
assigns an active finance operator, who records the actual payout reference and
evidence. A different admin must verify the evidence before the withdrawal is
completed. If a submitted payout failed, an admin records that finding and
rejects the request to release the reserved amount and fee. All transitions
that change financial records require MongoDB replica-set transactions, and
agents/operators cannot edit wallet balances directly.
