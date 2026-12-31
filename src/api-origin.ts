const approvedOrigin = "https://srv2068402.hstgr.cloud";
const configuredOrigin = import.meta.env.VITE_API_ORIGIN;
const productionHosts = new Set([
  "unifiedcard.pages.dev",
  "unifiedcard.zarymofeed.workers.dev",
]);

if (configuredOrigin && configuredOrigin !== approvedOrigin) {
  throw new Error("Unapproved Unifiedcard API origin");
}

export const apiOrigin =
  configuredOrigin ||
  (productionHosts.has(location.hostname) ? approvedOrigin : "");
