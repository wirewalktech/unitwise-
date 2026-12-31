# Deploy

Three pieces: the site (GitHub Pages), the API (Cloudflare Worker + D1), and Stripe.

## 1. Site on GitHub Pages

1. Repo **Settings > Pages > Source: GitHub Actions**.
2. Push to `main`. The workflow in `.github/workflows/pages.yml` publishes `site/`.
3. The site is now up in preview mode at `https://wirewalktech.github.io/unitwise-/`.

Pages on a private repo needs a paid GitHub plan; on a free plan the repo has to be public.

## 2. API on Cloudflare

```bash
cd worker
npx wrangler d1 create unitwise             # paste the database_id into wrangler.toml
npx wrangler d1 migrations apply unitwise --remote
npx wrangler deploy                         # prints the Worker URL
```

Load the data:

```bash
for s in nyc-pluto fl-dbpr il-cook ct-cama md-sdat pa-phila; do node ingest/$s.js --sql out/$s.sql; done
cd worker && for f in ../out/*.sql; do npx wrangler d1 execute unitwise --remote --file $f; done
```

Then set `API_BASE` in `site/assets/config.js` to the Worker URL and push. Check `ALLOWED_ORIGINS` and `SITE_URL` in `wrangler.toml` match where the site is served.

## 3. Stripe

1. In Stripe, create two recurring prices (Pro and Team) and one one-time price (single lender packet). Start in test mode.
2. Set the secrets. They are typed into the terminal, never committed:
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_PRICE_PRO
   npx wrangler secret put STRIPE_PRICE_TEAM
   npx wrangler secret put STRIPE_PRICE_REPORT
   ```
3. Add a webhook endpoint in Stripe pointing at `<worker-url>/api/stripe/webhook` for
   `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`.
   Then `npx wrangler secret put STRIPE_WEBHOOK_SECRET` with the signing secret Stripe shows.
4. Switch on the customer portal in Stripe settings.
5. Set the display prices in `site/assets/config.js` (`PRICES`) to match. The shipped values are placeholders.

## Optional: smarter document reading

The document reader works out of the box with built-in rules. To have a model read documents instead (better on messy layouts), set `npx wrangler secret put ANTHROPIC_API_KEY`. Document text is then sent to the Anthropic API; say so in your privacy terms.

## Alerts

`wrangler.toml` schedules a daily check of watched buildings. Alerts show in the app under Watchlist. Email delivery is not wired up; it needs a mail provider.

## Notes

- The site and API are on different origins, so the session token is sent as a bearer header and kept in the browser's local storage. Moving both under one custom domain (for example `app.` and `api.`) would allow an HttpOnly cookie instead.
- Workers on the free plan allow 50 outbound requests per call; the live record pull uses under 10.
