export const OVNFS_VERSION = "v0.12.0";

const PRESERVING_RM = ["rm.sticky_snapshots", "rm.keep_commits"];
const CONDITIONAL_RM = ["rm.if_id", "rm.if_touched"];

export function removalCapabilities(features) {
  const supports = (required) => required.every((feature) => features.includes(feature));
  return { preservesCommitsAndSnapshots: supports(PRESERVING_RM), conditional: supports(CONDITIONAL_RM) };
}

export const validTouched = (t) => typeof t === "string" && /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(t) && Number.isFinite(Date.parse(t));
