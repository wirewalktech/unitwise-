// Site configuration. Safe to commit: nothing secret belongs here.
window.UNITWISE = {
  // URL of the deployed API (Cloudflare Worker), no trailing slash.
  // Leave empty until the Worker is deployed: the site then runs in preview mode on sample data.
  API_BASE: '',
  // Display prices only. PLACEHOLDERS - set to match the Stripe prices you create.
  PRICES: { pro: '$49', team: '$199', report: '$29' },
};
