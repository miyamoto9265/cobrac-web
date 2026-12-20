/**
 * UC naming convention (2026-12-11): the Circuit ID is the descriptor of the population, written in the BIF character
 * set (A-Z a-z 0-9 . _ ~; `-` separates Connection IDs). It is the cross-project key, so the same population has the
 * same ID in every BRA. A short label (`VTA(DA.out-NAC)`) is kept for people: CoBRAC draws graphs with it and writes
 * it in the Names column.
 *
 *   Circuit ID = <anchor>{~<anchor>}{~<axis>.<value>}     e.g. BNA_57_58~layer.L5~celltype.pt~side.left
 *   label      = <anchor abbreviation>[(<item>{.<item>})] e.g. A4ul(L5.pt.left)
 *
 * Each symbol has one role: `~` separates the parts (anchors, facets), `.` joins an axis and its value, `_` joins the
 * words inside one name (`HOMBA_12261`, `BNA_57_58`, `DRD1_pos`, `HLA_A`). A part with `.` is a facet, one without is
 * an anchor; anchors come first.
 *
 * The anchor is always one SABRA unit (a BNA left-right pair or L2 group, or a HOMBA term that has a DHBA name).
 * Several anchors stand for their union. Everything finer than SABRA goes into the facets; a UC that is a whole
 * SABRA unit has none and is the common case (`HOMBA_12261` / `VTA`). The facet axes are, in order: part, layer,
 * celltype, transmitter, marker (with the polarity `_pos` `_neg` `_hi` `_lo`), in, out, side. Several values repeat
 * the axis. Laterality is the last facet `side` (`left` / `right`; none = both sides, not distinguished).
 *
 * Older descriptors (`BNA:57-58/lay:L5/side:left`, see ucNamingLegacy.ts) are read and converted to this form, so
 * keys of older projects and Canons compare with the current ones (`normalizeUcDescriptor`). Pure functions; HOMBA
 * facts come from RCS via `SabraLookup` (keyed by `HOMBA:<id>`, the RCS form).
 *
 * SABRA boundary of 2026-10-04: BNA is used for the neocortex only. BNA's subcortical areas (labels 211–246) and the
 * cortical areas A28/34 and TI are not SABRA units; their regions are DHBA terms. Projects created before keep the
 * BNA anchors they have, so the check runs only with `boundary: "neocortex"` (`checkUcNaming`).
 */
import { BNA_AREAS } from "./bnaLabels.js";
import { isLegacyUcDescriptor, legacyToCircuitId } from "./ucNamingLegacy.js";

export const UC_FACET_AXES = ["part", "layer", "celltype", "transmitter", "marker", "in", "out", "side"] as const;
export type UcFacetAxis = (typeof UC_FACET_AXES)[number];
export const UC_SIDES = ["left", "right"] as const;
export type UcSide = (typeof UC_SIDES)[number];
/** Polarity suffixes of a marker value: expressed, not expressed, high, low. */
export const MARKER_POLARITIES = ["pos", "neg", "hi", "lo"] as const;

const ANCHOR_SRC = String.raw`(?:HOMBA_[0-9A-Z]+|BNA_\d{1,3}_\d{1,3}|BNAG_[A-Za-z]+)`;
/** A Circuit ID that describes a population (anchors and facets), in its current form. */
export const UC_DESCRIPTOR_RE = new RegExp(String.raw`^${ANCHOR_SRC}(?:~${ANCHOR_SRC})*(?:~(?:${UC_FACET_AXES.join("|")})\.[A-Za-z0-9_]+)*$`);
/** Any BIF Circuit ID: the characters A-Z a-z 0-9 . _ ~ (a Collection that only groups units is named freely within them). */
export const BIF_CIRCUIT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._~]*$/;
const LABEL_ITEM_SRC = String.raw`[A-Za-z0-9][A-Za-z0-9_~/+-]*`;
/** A label (the short name for people): `A-Za-z0-9._~-/+`, items in parentheses separated by `.`. */
export const CIRCUIT_LABEL_RE = new RegExp(String.raw`^[A-Za-z0-9][A-Za-z0-9._~/+-]*(?:\(${LABEL_ITEM_SRC}(?:\.${LABEL_ITEM_SRC})*\))?$`);

export type UcAnchor =
  | { kind: "homba"; id: string }
  | { kind: "bna"; left: number; right: number | null }
  | { kind: "bnag"; l2: string };

export interface UcDescriptor {
  /** HOMBA anchors keep the RCS form `HOMBA:<id>` in `id` */
  anchors: UcAnchor[];
  /** Facets other than `side`, one entry per axis (values in the current form: `HOMBA_10339`, `DRD1_pos`) */
  facets: { axis: UcFacetAxis; values: string[] }[];
  /** The `side` facet; null = both sides (not distinguished) */
  side: UcSide | null;
}

/** SABRA facts about one HOMBA term, as returned by RCS `get_homba_term` (`sabra` annotation + own DHBA acronym). */
export interface HombaSabraInfo {
  atlas: "DHBA" | "BNA";
  /** The term's own DHBA acronym (empty when it has none) */
  dhbaAcronym: string;
  /** False when the term itself has no DHBA name (RCS returned the nearest DHBA ancestor) */
  dhbaExact: boolean;
  /** Nearest term with a DHBA name (the term itself when `dhbaExact`) */
  dhbaHombaId: string;
  dhbaAncestorAcronym: string;
  /** The term's DHBA name when `dhbaExact` (empty when RCS did not return it) */
  dhbaName?: string;
  /** True when the term lies in the white matter (fibre tracts) of the brain or spinal cord: never a UC anchor */
  whiteMatter?: boolean;
}

/** HOMBA roots of the white matter: of the brain (`wm`) and of the spinal cord (`spwm`). Terms under them are fibre tracts. */
export const WHITE_MATTER_HOMBA_IDS: readonly string[] = ["HOMBA:AA30482", "HOMBA:146035088"];

/**
 * HOMBA facts keyed by `HOMBA:<id>`. A missing key means "could not be looked up" (the head check is skipped);
 * `null` means RCS does not know the ID.
 */
export type SabraLookup = ReadonlyMap<string, HombaSabraInfo | null>;

const BNA_BY_LEFT = new Map(BNA_AREAS.map((a) => [a[0], a]));
const BNA_L2 = new Set(BNA_AREAS.map((a) => a[2]));

/**
 * Official abbreviation as used in a Circuit ID: as written (`A9/46d`, `V5/MT+`), except that spaces and any other
 * character outside the ID character set become `_` (`TE1.0 and TE1.2` → `TE1.0_and_TE1.2`).
 */
export const sabraAbbr = (s: string) => s.trim().replace(/[^A-Za-z0-9._~/+-]+/g, "_");

/** One item inside the parentheses: like `sabraAbbr`, and `.` (the item separator) becomes `_` too. */
export const circuitItem = (s: string) => sabraAbbr(s).replace(/\./g, "_");

/** BNA area for a label ID 1–246 (either side). */
export function bnaArea(label: number): { left: number; abbr: string; l2: string; name: string } | null {
  const a = BNA_BY_LEFT.get(label % 2 === 1 ? label : label - 1);
  return a ? { left: a[0], abbr: a[1], l2: a[2], name: a[3] } : null;
}

export const isBnaL2 = (s: string) => BNA_L2.has(s);
/** The BNA L2 abbreviation in its official case, for any case (`mfg` → `MFG`); null when there is none. */
export const bnaL2Of = (s: string) => [...BNA_L2].find((x) => x.toLowerCase() === s.toLowerCase()) ?? null;

/** Which BNA/DHBA boundary the naming check enforces: `neocortex` (2026-10-04) or, when absent, the earlier one. */
export type SabraBoundary = "neocortex";

/** Circuit ID rules of a project: `descriptor` (from 2026-12-11) = the Circuit ID is the descriptor; absent = the older short ID + UC Descriptor. */
export type CircuitIdRules = "descriptor";

/** BNA L2 groups of the subcortical labels 211–246 (not SABRA units under the neocortex boundary). */
export const BNA_NON_NEOCORTICAL_L2: readonly string[] = ["Amyg", "Hipp", "BG", "Tha"];

/**
 * Neocortical BNA L2 groups that also hold non-neocortical areas, with their neocortical subregions (left labels):
 * not a SABRA unit as a whole under the neocortex boundary. PhG has A28/34 (EC) and TI, which are DHBA.
 */
export const BNA_MIXED_L2: ReadonlyMap<string, readonly number[]> = new Map([["PhG", [109, 111, 113, 119]]]);

/**
 * DHBA term (HOMBA ID, DHBA acronym) that contains each non-neocortical BNA area, by left label; the same table as
 * `BNA_DHBA_COUNTERPARTS` in rosetta-candidate-search `rcs/sabra.py`. A container, not an equivalent.
 */
export const BNA_DHBA_COUNTERPARTS: ReadonlyMap<number, readonly [string, string]> = new Map<number, readonly [string, string]>([
  [115, ["HOMBA:10317", "EC"]],
  [117, ["HOMBA:10330", "TI"]],
  [211, ["HOMBA:10361", "AMY"]],
  [213, ["HOMBA:10361", "AMY"]],
  [215, ["HOMBA:12170", "HiF"]],
  [217, ["HOMBA:12170", "HiF"]],
  [219, ["HOMBA:10334", "Ca"]],
  [221, ["HOMBA:10342", "GP"]],
  [223, ["HOMBA:10339", "NAC"]],
  [225, ["HOMBA:10338", "Pu"]],
  [227, ["HOMBA:10334", "Ca"]],
  [229, ["HOMBA:10338", "Pu"]],
  ...[231, 233, 235, 237, 239, 241, 243, 245].map((l) => [l, ["HOMBA:10391", "DTH"]] as [number, readonly [string, string]]),
]);

/** Whether a BNA label (either side) is neocortex, i.e. a SABRA unit under the neocortex boundary. */
export function bnaLabelIsNeocortex(label: number): boolean {
  const left = label % 2 === 1 ? label : label - 1;
  return left >= 1 && left <= 209 && !BNA_DHBA_COUNTERPARTS.has(left);
}

/** Problems of a parsed descriptor under the neocortex boundary: BNA anchors or region values that are not neocortex. */
export function neocortexBoundaryProblems(d: UcDescriptor): string[] {
  const out: string[] = [];
  const bad = (id: string, what: string, inside: string) =>
    out.push(
      `\`${id}\` (${what}) is not neocortex, so it is not a SABRA unit (since 2026-10-04 SABRA uses BNA for the neocortex only); name the region with search_homba_candidates and use its DHBA term (it lies in ${inside})`,
    );
  const check = (a: UcAnchor, id: string) => {
    if (a.kind === "bnag" && BNA_NON_NEOCORTICAL_L2.includes(a.l2)) bad(id, `BNA group ${a.l2}`, BNA_GROUP_DHBA[a.l2]);
    const mixed = a.kind === "bnag" ? BNA_MIXED_L2.get(a.l2) : undefined;
    if (mixed) {
      const areas = mixed.map((l) => `BNA_${l}_${l + 1} (${bnaArea(l)?.abbr})`).join(", ");
      out.push(
        `\`${id}\` (BNA group ${(a as { l2: string }).l2}) mixes neocortical areas with non-neocortical ones that SABRA names with DHBA since 2026-10-04, so the whole gyrus is not a SABRA unit; use its subregions (${areas}) or the DHBA terms HOMBA_10317 EC and HOMBA_10330 TI`,
      );
    }
    if (a.kind === "bna" && !bnaLabelIsNeocortex(a.left)) {
      const [hid, acr] = BNA_DHBA_COUNTERPARTS.get(a.left)!;
      bad(id, bnaArea(a.left)?.abbr ?? "BNA area", `${formatHombaId(hid)} ${acr}`);
    }
  };
  for (const a of d.anchors) check(a, formatAnchor(a));
  for (const f of d.facets) {
    for (const v of f.values) {
      if (!/^BNAG?_/.test(v)) continue;
      const a = parseAnchorToken(v);
      if (typeof a !== "string") check(a, `${f.axis}.${v}`);
    }
  }
  return out;
}

const BNA_GROUP_DHBA: Record<string, string> = {
  Amyg: "HOMBA_10361 AMY",
  Hipp: "HOMBA_12170 HiF",
  BG: "HOMBA_10334 Ca, HOMBA_10338 Pu, HOMBA_10339 NAC or HOMBA_10342 GP",
  Tha: "HOMBA_10391 DTH",
};

/** Split on separators that are outside `()` and `[]`. */
export function splitTopLevel(s: string, separators: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if (depth === 0 && separators.includes(ch)) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** `HOMBA:10339` (RCS form) → `HOMBA_10339` (Circuit ID form). */
export const formatHombaId = (id: string) => id.replace(/^HOMBA:/i, "HOMBA_");
/** `HOMBA_10339` (Circuit ID form) → `HOMBA:10339` (RCS form); other strings unchanged. */
export const rcsHombaId = (id: string) => id.replace(/^HOMBA_/i, "HOMBA:");

/** One anchor as written in a Circuit ID: `HOMBA_12261`, `BNA_57_58`, `BNAG_MFG`. */
export function formatAnchor(a: UcAnchor): string {
  if (a.kind === "homba") return formatHombaId(a.id);
  if (a.kind === "bnag") return `BNAG_${a.l2}`;
  return `BNA_${a.left}_${a.right ?? a.left + 1}`;
}

/** Parse one anchor part (`HOMBA_12261`, `BNA_57_58`, `BNAG_MFG`); a string is the problem. */
export function parseAnchorToken(s: string): UcAnchor | string {
  const homba = /^HOMBA_([0-9A-Za-z]+)$/i.exec(s);
  if (homba) return { kind: "homba", id: `HOMBA:${homba[1].toUpperCase()}` };
  const bnag = /^BNAG_([A-Za-z]+)$/i.exec(s);
  if (bnag) {
    const l2 = bnaL2Of(bnag[1]);
    return l2 ? { kind: "bnag", l2 } : `\`${s}\`: ${bnag[1]} is not a BNA L2 abbreviation`;
  }
  const bna = /^BNA_(\d{1,3})(?:_(\d{1,3}))?$/i.exec(s);
  if (!bna) return `\`${s}\` is not an anchor (HOMBA_<id>, BNA_<left>_<right> or BNAG_<L2>)`;
  const a = Number(bna[1]);
  if (!(a >= 1 && a <= 246)) return `\`${s}\`: BNA label IDs are 1-246`;
  if (bna[2] === undefined) {
    const left = a % 2 === 1 ? a : a - 1;
    return `\`${s}\`: a BNA anchor is always the left-right pair; write BNA_${left}_${left + 1} and give the side as the last facet side.${a % 2 === 1 ? "left" : "right"}`;
  }
  const b = Number(bna[2]);
  if (a % 2 !== 1 || b !== a + 1) return `\`${s}\`: a BNA pair is (odd, odd+1), e.g. BNA_57_58`;
  return { kind: "bna", left: a, right: b };
}

const ANCHOR_KIND_ORDER: UcAnchor["kind"][] = ["bna", "bnag", "homba"];
const anchorSortId = (a: UcAnchor) => (a.kind === "homba" ? a.id.slice(6) : a.kind === "bnag" ? a.l2 : String(a.left));

/**
 * Several anchors are a set (their union), so they are written in one order: BNA areas by label, then BNA groups, then
 * HOMBA terms (each by ID). `BNA_65_66~BNA_63_64` and `BNA_63_64~BNA_65_66` are the same circuit.
 */
export function sortAnchors(anchors: UcAnchor[]): UcAnchor[] {
  const seen = new Set<string>();
  const unique = anchors.filter((a) => {
    const k = formatAnchor(a).toLowerCase();
    return seen.has(k) ? false : (seen.add(k), true);
  });
  return unique.sort(
    (a, b) => ANCHOR_KIND_ORDER.indexOf(a.kind) - ANCHOR_KIND_ORDER.indexOf(b.kind) || anchorSortId(a).localeCompare(anchorSortId(b), "en", { numeric: true, sensitivity: "base" }),
  );
}

/** The Circuit ID of a parsed descriptor: anchors in their fixed order, facets in axis order, the side last. */
export function formatUcDescriptor(d: UcDescriptor): string {
  const facets = [...d.facets].sort((a, b) => UC_FACET_AXES.indexOf(a.axis) - UC_FACET_AXES.indexOf(b.axis));
  return [
    ...sortAnchors(d.anchors).map(formatAnchor),
    ...facets.flatMap((f) => f.values.map((v) => `${f.axis}.${v}`)),
    ...(d.side ? [`side.${d.side}`] : []),
  ].join("~");
}

/** Read the parts of a Circuit ID in the current syntax without judging them (anchors, then `axis.value` facets). */
function splitParts(s: string): { anchors: string[]; facets: [string, string][]; misplaced: string[] } {
  const anchors: string[] = [];
  const facets: [string, string][] = [];
  const misplaced: string[] = [];
  for (const p of s.split("~")) {
    const i = p.indexOf(".");
    if (i < 0) (facets.length ? misplaced : anchors).push(p);
    else facets.push([p.slice(0, i), p.slice(i + 1)]);
  }
  return { anchors, facets, misplaced };
}

/**
 * The Circuit ID in its current form. Older descriptors (`HOMBA:…/nt:DA`) are converted (`resp` is dropped); current
 * ones get their anchors in the fixed order. Works on any case (also on normalized keys).
 */
export function canonicalUcDescriptor(text: string): { text: string } | { error: string } {
  const s = text.trim();
  if (isLegacyUcDescriptor(s)) {
    const r = legacyToCircuitId(s);
    return "error" in r ? r : { text: r.id };
  }
  const { anchors, facets, misplaced } = splitParts(s);
  if (misplaced.length || !anchors.length) return { text: s };
  const parsed = anchors.map(parseAnchorToken);
  if (parsed.some((a) => typeof a === "string")) return { text: s };
  const head = sortAnchors(parsed as UcAnchor[]).map(formatAnchor);
  const sideIdx = facets.findIndex(([axis]) => axis.toLowerCase() === "side");
  const ordered = sideIdx >= 0 && sideIdx < facets.length - 1 ? [...facets.filter((_, i) => i !== sideIdx), facets[sideIdx]] : facets;
  return { text: [...head, ...ordered.map(([a, v]) => `${a}.${v}`)].join("~") };
}

const VALUE_RE = /^[A-Za-z0-9_]+$/;
const MARKER_RE = new RegExp(String.raw`^[A-Za-z0-9](?:[A-Za-z0-9_]*[A-Za-z0-9])?_(?:${MARKER_POLARITIES.join("|")})$`);

/** Parse and check a Circuit ID that describes a population (older descriptors are converted first); returns the problems when invalid. */
export function parseUcDescriptor(text: string): { descriptor: UcDescriptor } | { errors: string[] } {
  const c = canonicalUcDescriptor(text);
  if ("error" in c) return { errors: [c.error] };
  const s = c.text;
  const errors: string[] = [];
  const { anchors: anchorParts, facets: facetParts, misplaced } = splitParts(s);
  if (!s || !anchorParts.length) {
    return { errors: [`\`${s}\` does not start with an anchor (HOMBA_<id>, BNA_<left>_<right> or BNAG_<L2>), e.g. HOMBA_12261~transmitter.DA`] };
  }
  if (misplaced.length) errors.push(`\`${s}\`: anchors come before the facets, and every facet is <axis>.<value> (\`${misplaced.join("`, `")}\` is out of place; a value never contains \`~\` or \`.\`, join its words with \`_\`)`);
  const anchors: UcAnchor[] = [];
  for (const a of anchorParts) {
    const r = parseAnchorToken(a);
    if (typeof r === "string") errors.push(r);
    else anchors.push(r);
  }
  const facets: UcDescriptor["facets"] = [];
  let side: UcSide | null = null;
  let lastIdx = -1;
  for (const [axisRaw, v] of facetParts) {
    const axis = axisRaw as UcFacetAxis;
    const idx = UC_FACET_AXES.indexOf(axis);
    if (idx < 0) {
      errors.push(`\`${s}\`: unknown facet axis \`${axisRaw}\` (axes: ${UC_FACET_AXES.join(", ")})`);
      continue;
    }
    if (side) errors.push(`\`${s}\`: side is the last facet and appears once`);
    if (idx < lastIdx) errors.push(`\`${s}\`: facets go in the order ${UC_FACET_AXES.join(", ")} (\`${axis}\` is out of order)`);
    lastIdx = Math.max(lastIdx, idx);
    if (!VALUE_RE.test(v)) {
      errors.push(`\`${s}\`: the value \`${v}\` of ${axis} uses only A-Z a-z 0-9 and \`_\` (join words with \`_\`, e.g. part.oculomotor_region; never \`-\`, \`+\`, \`:\`, spaces or parentheses)`);
      continue;
    }
    if (axis === "side") {
      if ((UC_SIDES as readonly string[]).includes(v)) side = v as UcSide;
      else errors.push(`\`${s}\`: side is left or right (omit it for both sides)`);
      continue;
    }
    if (axis === "marker" && !MARKER_RE.test(v)) errors.push(`\`${s}\`: marker value \`${v}\` ends with its polarity _pos, _neg, _hi or _lo (e.g. marker.DRD1_pos)`);
    if (/^BNAG?_/.test(v)) {
      const r = parseAnchorToken(v);
      if (typeof r === "string") errors.push(r);
    }
    const prev = facets.find((f) => f.axis === axis);
    if (prev) {
      if (prev.values.some((x) => x.toLowerCase() === v.toLowerCase())) errors.push(`\`${s}\`: ${axis}.${v} is written twice`);
      prev.values.push(v);
    } else facets.push({ axis, values: [v] });
  }
  if (errors.length) return { errors };
  return { descriptor: { anchors, facets, side } };
}

/** Whether a Circuit ID describes a population (current or older descriptor syntax), as opposed to a free name of a grouping. */
export const isDescriptorId = (text: string) => /^\s*(?:HOMBA|BNAG?)[_:]/i.test(text);

const FACET_VALUE_BAD = /[^A-Za-z0-9_]+/g;

/**
 * A Circuit ID whose only problem is characters outside the facet value set (`part.oculomotor-region`,
 * `part.SC(rostral)`), with each run of them replaced by `_` (QC-03-11 automatic fix). Null when the ID is already
 * valid or when the replacement does not make it valid.
 */
export function repairFacetValues(text: string): string | null {
  const t = text.trim();
  if (!t || isLegacyUcDescriptor(t) || !("errors" in parseUcDescriptor(t))) return null;
  const next = t
    .split("~")
    .map((p) => {
      const i = p.indexOf(".");
      if (i < 0) return p;
      const value = p.slice(i + 1).trim().replace(FACET_VALUE_BAD, "_").replace(/_{2,}/g, "_").replace(/^_+|_+$/g, "");
      return `${p.slice(0, i).trim()}.${value}`;
    })
    .join("~");
  if (next === t) return null;
  return "errors" in parseUcDescriptor(next) ? null : next;
}

/** Case-insensitive comparison key: the current form, marker values sorted, whole string lower-cased. Idempotent; older descriptors give the key of their current form. */
export function normalizeUcDescriptor(text: string): string {
  const r = parseUcDescriptor(text);
  if ("errors" in r) {
    const c = canonicalUcDescriptor(text);
    return ("text" in c ? c.text : text.trim()).toLowerCase();
  }
  const d = r.descriptor;
  const facets = d.facets.map((f) => (f.axis === "marker" ? { ...f, values: [...f.values].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())) } : f));
  return formatUcDescriptor({ ...d, facets }).toLowerCase();
}

/** The anchors of a Circuit ID as a normalized key (`bna_57_58`, `homba_10339~homba_12261`); null when it does not parse. */
export function ucAnchorKey(text: string): string | null {
  const r = parseUcDescriptor(text);
  return "errors" in r ? null : sortAnchors(r.descriptor.anchors).map(formatAnchor).join("~").toLowerCase();
}

/** The normalized key without its side, and the side, for a one-sided Circuit ID; null for both sides or an unparsable ID. */
export function ucSideOf(text: string): { base: string; side: UcSide } | null {
  const r = parseUcDescriptor(text);
  if ("errors" in r || !r.descriptor.side) return null;
  return { base: normalizeUcDescriptor(formatUcDescriptor({ ...r.descriptor, side: null })), side: r.descriptor.side };
}

/** Facet values as `axis.value` (lower case), the side included: the population's finer-than-anchor properties. */
export function ucFacetValues(d: UcDescriptor): Set<string> {
  const values = d.facets.flatMap((f) => f.values.map((v) => `${f.axis}.${v}`.toLowerCase()));
  if (d.side) values.push(`side.${d.side}`);
  return new Set(values);
}

const OLD_LABEL_RE = /[@,:]/;

/**
 * Head and items of a label (`A4ul(L5.pt.left)`; before 2026-12-11 this was the Circuit ID). An older one (with
 * `@L` / `@R`, `,` between items or `in:` / `out:`) is read in its own syntax and flagged `old`; `side` is its `@L` / `@R`.
 */
export function parseCircuitLabel(id: string): { head: string; items: string[]; old: boolean; side: UcSide | null } {
  const m = /^([^@(]*)(?:@([LR]))?(?:\((.*)\))?$/.exec(id);
  if (!m) return { head: id.split(/[@(]/)[0], items: [], old: OLD_LABEL_RE.test(id), side: null };
  const old = OLD_LABEL_RE.test(id);
  const items = m[3] ? m[3].split(old ? "," : ".") : [];
  return { head: m[1], items, old, side: m[2] ? (m[2] === "L" ? "left" : "right") : null };
}

/**
 * A label in its current form; current labels are returned unchanged. Older ones are converted:
 * `A4ul@L(L5,pt,out:Sp)` → `A4ul(L5.pt.out-Sp.left)`, `NAC(shell,DRD1+)` → `NAC(shell.DRD1+)`, `A9/46d@L(L3)` → `A9/46d(L3.left)`.
 */
export function modernCircuitLabel(id: string): string {
  const p = parseCircuitLabel(id);
  if (!p.old) return id;
  const items = p.items.map((x) => {
    const io = /^(in|out):(.*)$/.exec(x);
    return io ? `${io[1]}-${circuitItem(io[2])}` : circuitItem(x);
  });
  if (p.side) items.push(p.side);
  return sabraAbbr(p.head) + (items.length ? `(${items.join(".")})` : "");
}

/** HOMBA IDs (RCS form `HOMBA:<id>`) used as anchors in the given Circuit IDs or descriptors (for RCS lookups). */
export function hombaAnchorIds(descriptors: string[]): string[] {
  const ids = new Set<string>();
  for (const d of descriptors) {
    const r = parseUcDescriptor(d);
    if ("descriptor" in r) for (const a of r.descriptor.anchors) if (a.kind === "homba") ids.add(a.id);
  }
  return [...ids];
}

type Expected = { head: string } | { unknown: true } | { error: string };

function anchorHead(a: UcAnchor, sabra: SabraLookup | undefined): { head: string; l2: string | null } | { unknown: true } | { error: string } {
  if (a.kind === "bnag") return { head: a.l2, l2: a.l2 };
  if (a.kind === "bna") {
    const area = bnaArea(a.left)!;
    return { head: sabraAbbr(area.abbr), l2: area.l2 };
  }
  if (!sabra?.has(a.id)) return { unknown: true };
  const info = sabra.get(a.id);
  const id = formatHombaId(a.id);
  if (!info) return { error: `${id} is not a HOMBA term known to RCS` };
  if (info.whiteMatter) {
    return { error: `${id} is white matter (a fibre tract), not a population of neurons: anchor the UC on the gray-matter region whose neurons send or receive these fibres, and name the tract in the connection's comment if the source gives it` };
  }
  if (info.atlas === "BNA") {
    return { error: `${id} lies in BNA territory of SABRA: anchor on the BNA area (BNA_<left>_<right> or BNAG_<L2> from search_bna_candidates); add part.${id} only if the UC is finer than that area` };
  }
  if (!info.dhbaExact || !info.dhbaAcronym) {
    const alt = info.dhbaHombaId ? ` ${formatHombaId(info.dhbaHombaId)} (${info.dhbaAncestorAcronym})` : " the nearest ancestor with a DHBA name";
    return { error: `${id} has no DHBA name, so it is not a SABRA unit: anchor on${alt}; add part.${id} only if the UC needs that finer region` };
  }
  return { head: sabraAbbr(info.dhbaAcronym), l2: null };
}

/** Expected label head for the anchors of a parsed descriptor. */
export function expectedCircuitHead(d: { anchors: UcAnchor[] }, sabra?: SabraLookup): Expected {
  const heads = d.anchors.map((a) => anchorHead(a, sabra));
  const err = heads.find((h): h is { error: string } => "error" in h);
  if (err) return err;
  const l2s = heads.map((h) => ("l2" in h ? h.l2 : null));
  const common = heads.length > 1 && l2s[0] && l2s.every((x) => x === l2s[0]) ? l2s[0] : null;
  const first = heads[0];
  if (!common && !("head" in first)) return { unknown: true };
  return { head: common ?? (first as { head: string }).head };
}

/**
 * SABRA official name of an anchor-only UC: the BNA area name, or the DHBA name from RCS. Null for faceted UCs (the side does not count),
 * several anchors, BNA groups and HOMBA terms that could not be looked up.
 */
export function sabraOfficialName(descriptor: string, sabra?: SabraLookup): string | null {
  const r = descriptor ? parseUcDescriptor(descriptor) : null;
  if (!r || "errors" in r || r.descriptor.facets.length || r.descriptor.anchors.length !== 1) return null;
  const a = r.descriptor.anchors[0];
  if (a.kind === "bna") return bnaArea(a.left)?.name ?? null;
  if (a.kind !== "homba") return null;
  const info = sabra?.get(a.id);
  return info?.dhbaExact && info.dhbaName ? info.dhbaName : null;
}

/** Whether `names` starts with the official name (case-insensitive; a leading "left" / "right" is allowed). */
export function namesStartWithOfficial(names: string, official: string): boolean {
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();
  const first = norm(names.split(";")[0]).replace(/^(left|right)\s+/, "");
  return first.startsWith(norm(official));
}

export interface NamedUc {
  /** Circuit ID (current rules: the descriptor itself; older projects: the short ID) */
  id: string;
  /** Older projects: the UC Descriptor next to the short ID; current rules: the Circuit ID again */
  descriptor: string;
  /** Current rules: the short label for people (`A4ul(L5.pt.left)`) */
  label?: string;
}

export interface UcNamingOptions {
  /** Enforce this BNA/DHBA boundary (absent: the boundary before 2026-10-04, for older projects) */
  boundary?: SabraBoundary;
  /** Normalized descriptors exempt from the boundary check (e.g. circuits of the pinned Canon) */
  boundaryExempt?: ReadonlySet<string>;
}

/** Problems of a label against its parsed descriptor: items in step with the facet values, the side last, the head = anchor abbreviation. */
function labelProblems(id: string, label: string, d: UcDescriptor, sabra: SabraLookup | undefined): string[] {
  const errors: string[] = [];
  const where = `uc.json: label \`${label}\` of \`${id}\``;
  const got = parseCircuitLabel(label);
  if (got.old || !CIRCUIT_LABEL_RE.test(label)) {
    errors.push(`${where} does not match <SABRA abbreviation>[(item.item)] with only A-Z a-z 0-9 . _ ~ - / + and the parentheses (e.g. \`NACs(DRD1+)\`, \`A4ul(left)\`)${got.old ? `; write \`${modernCircuitLabel(label)}\`` : ""}.`);
    return errors;
  }
  const values = d.facets.reduce((n, f) => n + f.values.length, 0) + (d.side ? 1 : 0);
  if (values === 0 && got.items.length) {
    errors.push(`${where}: the Circuit ID has no facets, so the label is the anchor abbreviation alone (drop the parenthesized items).`);
  } else if (values !== got.items.length) {
    errors.push(`${where} has ${got.items.length} parenthesized item(s) but the Circuit ID has ${values} facet value(s); write one item per facet value, in facet order, the side last.`);
  } else if (d.side && got.items[got.items.length - 1] !== d.side) {
    errors.push(`${where} must end with the item \`${d.side}\` (the Circuit ID has side.${d.side}).`);
  } else if (!d.side && got.items.some((x) => (UC_SIDES as readonly string[]).includes(x))) {
    errors.push(`${where} names a side but the Circuit ID has no side facet; add side.left / side.right or drop the item.`);
  }
  const exp = expectedCircuitHead(d, sabra);
  if ("error" in exp) errors.push(`uc.json: Circuit ID \`${id}\`: ${exp.error}.`);
  else if (!("unknown" in exp) && got.head !== exp.head) {
    errors.push(`${where} must start with \`${exp.head}\` (the SABRA abbreviation of its anchor, exact case).`);
  }
  return errors;
}

/**
 * Circuit ID checks for one uc.json under the current rules (syntax and form, uniqueness, boundary) and the checks of
 * each label (items, head, uniqueness). Older projects use `checkLegacyUcNaming`.
 */
export function checkUcNaming(ucs: NamedUc[], sabra?: SabraLookup, opts: UcNamingOptions = {}): string[] {
  const errors: string[] = [];
  const byNorm = new Map<string, string>();
  const labels = new Map<string, string>();
  for (const u of ucs) {
    if (isLegacyUcDescriptor(u.id)) {
      const r = legacyToCircuitId(u.id);
      errors.push(
        `uc.json: \`${u.id}\` is in the old descriptor syntax; the Circuit ID is now the descriptor in A-Z a-z 0-9 . _ ~${"id" in r ? `: write \`${r.id}\`` : ""} (also in connections, Sub-Circuits, Output Semantics and [U.…] references).${"id" in r && r.dropped.length ? ` The axis resp is gone: write ${r.dropped.join(", ")} in comments or Output Semantics instead.` : ""}`,
      );
      continue;
    }
    const parsed = parseUcDescriptor(u.id);
    if ("errors" in parsed) {
      for (const e of parsed.errors) errors.push(`uc.json: Circuit ID ${e}.`);
      continue;
    }
    const canon = canonicalUcDescriptor(u.id);
    if ("text" in canon && canon.text !== u.id.trim()) {
      errors.push(`uc.json: write the Circuit ID \`${u.id}\` as \`${canon.text}\` (several anchors are a set in a fixed order: BNA areas by label, BNA groups, HOMBA terms by ID; the side is the last facet).`);
    }
    const norm = normalizeUcDescriptor(u.id);
    const dup = byNorm.get(norm);
    if (dup) errors.push(`uc.json: \`${dup}\` and \`${u.id}\` are the same Circuit ID (case and marker order do not count; one circuit per ID: merge them or add a facet).`);
    else byNorm.set(norm, u.id);
    const d = parsed.descriptor;
    if (opts.boundary === "neocortex" && !opts.boundaryExempt?.has(norm)) {
      for (const e of neocortexBoundaryProblems(d)) errors.push(`uc.json: Circuit ID \`${u.id}\`: ${e}.`);
    }
    const label = u.label?.trim() ?? "";
    if (!label) {
      errors.push(`uc.json: \`${u.id}\` has no label (the short name for people, e.g. \`A4ul(L5.pt.left)\`).`);
      continue;
    }
    const twin = labels.get(label);
    if (twin) errors.push(`uc.json: \`${twin}\` and \`${u.id}\` have the same label \`${label}\`; labels name one circuit each.`);
    else labels.set(label, u.id);
    errors.push(...labelProblems(u.id, label, d, sabra));
  }
  return errors;
}
