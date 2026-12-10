export const environment = {
  production: true,
  // Cloudflare Turnstile site key (public) of the widget for xrpl.services, from the Cloudflare dashboard.
  // The matching secret key belongs to the backend only (TURNSTILE_SECRET_KEY) and never into this repository.
  // Without a key (empty, or a placeholder starting with 'REPLACE_') Turnstile is not loaded and sign requests are sent without a session.
  turnstileSiteKey: '0x4AAAAAAGo5xiU7G7zLL55R'
};
