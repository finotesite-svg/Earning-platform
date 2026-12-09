# Earning Platform

The project contains a React/Vite frontend in `Frontend` and an Express/MongoDB
API in `backend`.

## Active backend

`backend/server.js` is the active MongoDB API entry point. The root `server`
and `start` scripts, as well as `npm start --prefix backend`, launch it.

## Run locally

1. Install frontend dependencies with `npm install`.
2. Install backend dependencies with `npm install --prefix backend`.
3. Copy `backend/.env.example` to `backend/.env` and replace
   `JWT_SECRET` with a random value of at least 32 characters:

   ```text
   MONGO_URI=mongodb://localhost:27017/earning_platform?replicaSet=rs0
   JWT_SECRET=replace-with-a-random-secret-at-least-32-characters-long
   PORT=5000
   FRONTEND_URL=http://localhost:5173
   ```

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

### Phone verification and password reset

The frontend verification page uses `/api/auth/send-verification` and
`/api/auth/verify-phone`. Password reset uses `/api/auth/forgot-password` and
`/api/auth/reset-password`. The backend currently has no SMS or email delivery
provider. For local end-to-end testing only, set `NODE_ENV=development` and
`AUTH_EXPOSE_CODES=true` in `backend/.env`; the API will return the generated
verification code or reset token to the frontend. Keep this option disabled
outside local development. Production use requires configuring a delivery
provider before users can receive these credentials. The example environment
file keeps `AUTH_EXPOSE_CODES` disabled by default.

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

Referral commissions are based on investment-cycle purchase prices, not store
orders or task approvals. Admins configure a percentage for each Team A–D level
and a maximum payable depth in `/admin/settings`; levels beyond that depth earn
nothing. Rates default to zero, and the combined rates including an enabled VIP
referral uplift cannot exceed 100% of the purchase. Each purchase and its
upline commissions are recorded in the same MongoDB transaction with unique
ledger keys. Historical task-qualified referral credits remain in the ledger.
Investment purchases do not currently have an in-app refund action; do not
process a refund outside the platform without reconciling its referral
commissions.

Investment-cycle purchases and scheduled return credits are disabled by default.
Set `INVESTMENT_RETURNS_ENABLED=true` only after independently validating the
underlying activity, funding source, and product terms. New purchases additionally
require `INVESTMENT_PURCHASES_ENABLED=true`, so purchases cannot be enabled while
scheduled return processing is paused. The return job runs daily at midnight in
`Africa/Addis_Ababa`; manual runs use the same daily idempotency key and
transaction safeguards. The backend waits for the investment, ledger
idempotency, and scheduled-run indexes before accepting requests. Admins can
inspect run status and investment reconciliation in the Finance page. Existing
investment and ledger records are preserved while either feature is paused.

Admins manage both product types from the shared Products area: investment
cycles at `/admin/products` and the store catalog at `/admin/store-products`.
The shared navigation and tabs simplify discovery while the underlying product
records stay distinct to preserve investment and order history. New investment
cycles remain inactive unless the admin records the underlying economic
activity, uploads valid evidence
and legal-term files (PDF, PNG, JPEG, or WebP, up to 2 MB each), explicitly
confirms review, and activates the cycle. Existing HTTPS evidence and terms remain
supported for compatibility. Changes to purchase price, configured credits, cycle
duration, minimum verified deposits, or due-diligence materials clear the prior
review and deactivate the cycle until it is reviewed and explicitly activated
again. The admin product list can be filtered by active, inactive, and unreviewed
cycles.
User-facing cycle amounts are labeled as configured terms rather than verified
or guaranteed returns. The displayed total configured cycle credits are
calculated as configured daily credit multiplied by cycle duration; this is not
a profit calculation or a guarantee. Existing investment cycles and the
scheduled return job remain enabled; wallet reconciliation also reports
product-level purchase/return differences and outstanding scheduled credits. Daily reward
claims and totals are available in the admin reports with a date-range filter.

VIP membership is disabled by default and configured in `/admin/settings`.
Admins set a qualifying spend threshold across verified, non-refunded store
orders and recorded investment-cycle purchases, then review applications at
`/admin/vip`. Approval is required before benefits apply. Configurable VIP
percentages add to eligible task and investment referral rewards, credit
cashback once when a verified store order is completed (and reverse it if the
order is refunded), and uplift scheduled cycle credits. Cycle uplifts are recorded in
the investment-return ledger entry and reconciled separately from base cycle
terms; configure them only for products with validated funding, evidence, and
reviewed terms.

Admins can update the home-page hero and marketplace promotional copy and
manage up to 10 active or inactive announcements from the Home Page Content
section in `/admin/settings`. Active announcements are shown on the authenticated
user home page; inactive announcements remain available for later editing.
Essential headings and descriptions cannot be saved blank, and a custom hero
image can be uploaded as a PNG, JPEG, or WebP file up to 1 MB. Existing HTTPS
hero image URLs remain supported for compatibility. Store products accept one
to five uploaded PNG, JPEG, or WebP images, up to 1 MB each; investment cycle
products also accept uploaded images up to 1 MB. Evidence and legal-term files
for investment products can be uploaded as PDF, PNG, JPEG, or WebP files up to
2 MB each.

## Marketplace and task workflows

The customer marketplace tabs link the physical storefront at `/products` and
investment cycles at `/investment-products`; the types retain distinct terms
and lifecycle. Both types use the platform wallet for new purchases. Store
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

Users start tasks from `/tasks`; starting a task reserves capacity and saves
the current task instructions, checklist, category, deadline, and reward.
Task difficulty and scheduled start times are also saved in that snapshot;
scheduled tasks are visible before opening but cannot be started early.
Progress and submissions are available at `/my-tasks`. Users submit up to five
proof items, can appeal a rejection once, and can cancel an in-progress task to
release its reserved slot. Admins create and schedule tasks at `/admin/tasks`
and review submissions at `/admin/submissions`. The task list reports rewards
actually credited from task ledger entries and estimates remaining reward
exposure for active tasks with a configured cap; active uncapped tasks are
identified separately and excluded from that estimate. This estimate is not a
ledger balance or an exact liability. Task rewards are credited only after
approval.

The user earnings summary separates base task rewards, base referral
commissions, daily rewards, VIP benefit credits, investment-cycle credits, and
recharge bonuses. The time-period total is labeled as recorded credits and
includes cycle credits; investment-cycle credits are not merged into task or
referral totals. Referral commissions remain tied to eligible investment-cycle
purchases and the configured Team A–D rates.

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
Verification does not credit wallets: an admin must separately approve each
eligible deposit after checking its payment evidence. Direct company-account
deposits continue through their existing manual verification flow.

Withdrawal requests reserve the customer's wallet funds when created. An admin
assigns an active finance operator, who records the actual payout reference and
evidence. A different admin must verify the evidence before the withdrawal is
completed. If a submitted payout failed, an admin records that finding and
rejects the request to release the reserved amount and fee. All transitions
that change financial records require MongoDB replica-set transactions, and
agents/operators cannot edit wallet balances directly.
