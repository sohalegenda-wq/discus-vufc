# VUFC Fighters Shop

Telegram shop for collecting virtual fighters with Telegram Stars. Runtime: Cloudflare Worker. Database: Cloudflare D1.

## Bindings and secrets

- DB: D1 database binding.
- BOT_TOKEN: Telegram bot token, stored as a Worker secret.
- ADMIN_ID: numeric Telegram user ID of the owner.
- WEBHOOK_SECRET: random secret used by Telegram's webhook header.

The Worker source is in src/index.js. The D1 schema is in schema.sql. The catalog starts empty.

## Setup

1. Create a Cloudflare Worker with src/index.js as its entry point.
2. Create a D1 database and bind it to the Worker as DB.
3. Apply schema.sql to the D1 database.
4. Add BOT_TOKEN and WEBHOOK_SECRET as Worker secrets. Set ADMIN_ID as a Worker variable.
5. Deploy the Worker.
6. Start the bot from the owner account once, so it can send purchase notifications.
7. Set the Telegram webhook URL to https://YOUR-WORKER-DOMAIN/webhook/WEBHOOK_SECRET and set Telegram's secret_token to the same WEBHOOK_SECRET value.

Never commit bot tokens or webhook secrets.

## Commands

- /start — welcome message and menu.
- /catalog — fighter catalog.
- /my — personal collection.
- /admin — owner-only management.
- /stats — owner-only sales statistics.
- /terms — purchase terms.
- /paysupport — payment support contact.

## Payments

Digital goods are paid in Telegram Stars (XTR). The Worker sends an invoice, validates pre_checkout_query, and records a purchase only after successful_payment. Unique database constraints prevent duplicate ownership and duplicate charge recording.

The welcome message contains the requested no-refund notice. It does not override Telegram platform rules or mandatory consumer rights. Before launch, provide the required support and terms information and handle disputes through Telegram's supported process.

## Scope

Implemented in source: paginated catalog and collection, owner-only add/edit/soft-delete controls, sales totals, top-five sales, purchase confirmations, and owner notifications.

Live payments are NOT VERIFIED. They require the owner's bot token, Cloudflare D1 binding, webhook configuration, and an end-to-end test in Telegram's payment test environment.