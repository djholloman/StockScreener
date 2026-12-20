/*
 * Deployment settings.
 *
 * Leave apiBase empty ("") for "bring your own key" mode: each visitor pastes
 * their own Finnhub / Twelve Data keys, stored only in their browser.
 *
 * To share the site publicly WITHOUT exposing keys, deploy the proxy in /server
 * and set apiBase to its URL, e.g. "https://your-proxy.onrender.com".
 * Keys then live on the server only, and responses are cached for everyone.
 */
window.APP_CONFIG = {
    apiBase: ""
};
