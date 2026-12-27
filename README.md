# Hardcore Fashion

Online store for Hardcore Fashion, Kigali. Built with Next.js and Supabase (database, login, file storage).

## Run it

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. `npm run dev`, then open http://localhost:3000

`npm run build` makes the production version. `npm run typecheck` checks the code.

## Give someone access to the store admin

They create a normal account on the site first. Then run:

```
npm run make-admin -- person@example.com
```

They can now open `/admin` to manage orders, products, the archives, messages and settings.

## How it fits together

| Where | What |
|---|---|
| `supabase/migrations` | Tables, access rules and the order functions |
| `src/app/(store)` | Everything shoppers see |
| `src/app/admin` | Staff area |
| `src/app/api` | Placing orders, payments, contact form |
| `src/lib` | Supabase, email, Flutterwave and formatting helpers |
| `scripts/seed.mjs` | Loaded the first photos and products (refuses to run on a store with products) |

- Prices are stored in whole RWF. USD and LRD are worked out from the rates in admin settings.
- Only the database function `place_order` creates orders. It checks prices and stock itself.
- A card order is marked paid only after Flutterwave confirms the transaction. Unpaid card orders release their stock after two hours, when the next order comes in.
- `SUPABASE_SECRET_KEY` bypasses all access rules. Keep it on the server and out of git.

## Going live

1. Add every value from `.env.example` to the hosting provider, with `NEXT_PUBLIC_SITE_URL` set to the real address.
2. In Flutterwave, set the webhook to `https://YOUR-SITE/api/flutterwave/webhook` and use the same secret hash as `FLUTTERWAVE_WEBHOOK_SECRET`.
3. Swap the Flutterwave test key for the live one.

The earlier Django version is on the `backup/django-version` branch.
