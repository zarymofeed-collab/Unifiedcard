const approvedOrigin = "https://srv2068402.hstgr.cloud";
const configuredOrigin = import.meta.env.VITE_API_ORIGIN;

if (configuredOrigin && configuredOrigin !== approvedOrigin) {
  throw new Error("Unapproved Unifiedcard API origin");
}

export const apiOrigin =
  configuredOrigin ||
  (location.hostname === "unifiedcard.pages.dev" ? approvedOrigin : "");
