/**
 * The UC naming convention before 2026-12-11, kept to read older projects and Canons and to check projects created
 * before the change: a UC Descriptor (`BNA:57-58/lay:L5/cell:pt/side:left`) next to a short Circuit ID
 * (`A4ul(L5.pt.left)`). Since 2026-12-11 the descriptor itself is the Circuit ID in the BIF character set
 * (`BNA_57_58.layer~L5.celltype~pt.side~left`, see ucNaming.ts) and the short form is only a display label.
 * `legacyToCircuitId` converts an older descriptor to the current Circuit ID.
 */
import {
  BNA_DHBA_COUNTERPARTS,
  BNA_MIXED_L2,
  BNA_NON_NEOCORTICAL_L2,
  CIRCUIT_LABEL_RE,
  UC_SIDES,
  bnaArea,
  bnaLabelIsNeocortex,
  expectedCircuitHead,
  formatUcDescriptor,
  bnaL2Of,
  isBnaL2,
  modernCircuitLabel,
  normalizeUcDescriptor,
  parseCircuitLabel,
  type NamedUc,
  type SabraLookup,
  type UcAnchor,
  type UcDescriptor,
  type UcNamingOptions,
  type UcSide,
} from "./ucNaming.js";

/** Facet axes of the older descriptors, in their fixed order. */
export const LEGACY_FACET_AXES = ["part", "lay", "cell", "nt", "mol", "in", "out", "resp", "side"] as const;
export type LegacyFacetAxis = (typeof LEGACY_FACET_AXES)[number];

/** A parsed older descriptor: values as written (`HOMBA:10339`, `DRD1+`). */
export interface LegacyUcDescriptor {
  anchors: UcAnchor[];
  facets: { axis: LegacyFacetAxis; values: string[] }[];
  side: UcSide | null;
}

const ANCHOR_SRC = String.raw`(?:HOMBA:[0-9A-Z]+|BNA:\d{1,3}(?:-\d{1,3})?|BNAG:[A-Za-z]+)`;
/** Syntax of an older descriptor in its last form (no `@L` / `@R`). */
export const LEGACY_UC_DESCRIPTOR_RE = new RegExp(String.raw`^${ANCHOR_SRC}(?:&${ANCHOR_SRC})*(?:/(?:${LEGACY_FACET_AXES.join("|")}):[A-Za-z0-9:+~,\-&]+)*$`);

/** Whether a descriptor is written in the older syntax (`HOMBA:…`, `BNA:…`, `/axis:value`). */
export const isLegacyUcDescriptor = (text: string) => /^\s*(?:HOMBA|BNAG?):/i.test(text);

const BNA_GROUP_DHBA_LEGACY: Record<string, string> = {
  Amyg: "HOMBA:10361 AMY",
  Hipp: "HOMBA:12170 HiF",
  BG: "HOMBA:10334 Ca, HOMBA:10338 Pu, HOMBA:10339 NAC or HOMBA:10342 GP",
  Tha: "HOMBA:10391 DTH",
};

/** Problems of a parsed descriptor under the neocortex boundary: BNA anchors or region values that are not neocortex. */
export function legacyNeocortexBoundaryProblems(d: LegacyUcDescriptor): string[] {
  const out: string[] = [];
  const bad = (id: string, what: string, inside: string) =>
    out.push(
      `\`${id}\` (${what}) is not neocortex, so it is not a SABRA unit (since 2026-10-04 SABRA uses BNA for the neocortex only); name the region with search_homba_candidates and use its DHBA term (it lies in ${inside})`,
    );
  const check = (a: UcAnchor, id: string) => {
    if (a.kind === "bnag" && BNA_NON_NEOCORTICAL_L2.includes(a.l2)) bad(id, `BNA group ${a.l2}`, BNA_GROUP_DHBA_LEGACY[a.l2]);
    const mixed = a.kind === "bnag" ? BNA_MIXED_L2.get(a.l2) : undefined;
    if (mixed) {
      const areas = mixed.map((l) => `BNA:${l}-${l + 1} (${bnaArea(l)?.abbr})`).join(", ");
      out.push(
        `\`${id}\` (BNA group ${(a as { l2: string }).l2}) mixes neocortical areas with non-neocortical ones that SABRA names with DHBA since 2026-10-04, so the whole gyrus is not a SABRA unit; use its subregions (${areas}) or the DHBA terms HOMBA:10317 EC and HOMBA:10330 TI`,
      );
    }
    if (a.kind === "bna" && !bnaLabelIsNeocortex(a.left)) {
      const [hid, acr] = BNA_DHBA_COUNTERPARTS.get(a.left)!;
      bad(id, bnaArea(a.left)?.abbr ?? "BNA area", `${hid} ${acr}`);
    }
  };
  for (const a of d.anchors) check(a, a.kind === "bna" ? `BNA:${a.left}-${a.left + 1}` : a.kind === "bnag" ? `BNAG:${a.l2}` : a.id);
  for (const f of d.facets) {
    for (const v of f.values) {
      if (!/^BNAG?:/.test(v)) continue;
      const a = legacyParseAnchor(v);
      if (typeof a !== "string") check(a, `${f.axis}:${v}`);
    }
  }
  return out;
}


export function legacyParseAnchor(s: string): UcAnchor | string {
  if (s.startsWith("HOMBA:")) return { kind: "homba", id: s };
  if (s.startsWith("BNAG:")) {
    const l2 = s.slice(5);
    return isBnaL2(l2) ? { kind: "bnag", l2 } : `\`${s}\`: ${l2} is not a BNA L2 abbreviation`;
  }
  const [a, b] = s.slice(4).split("-").map(Number);
  if (!(a >= 1 && a <= 246)) return `\`${s}\`: BNA label IDs are 1-246`;
  if (b === undefined || Number.isNaN(b)) return { kind: "bna", left: a, right: null };
  if (a % 2 !== 1 || b !== a + 1) return `\`${s}\`: a BNA pair is (odd, odd+1), e.g. BNA:57-58`;
  return { kind: "bna", left: a, right: b };
}

const sideOfLabel = (n: number): UcSide => (n % 2 === 1 ? "left" : "right");

/**
 * The descriptor in its current form: single BNA labels become their pair, the side (from the label or from an
 * older `@L` / `@R`) becomes the facet `side:left` / `side:right`, and several anchors are put in their fixed order
 * (`sortAnchors`). Works on any case (also on normalized keys).
 */
export function legacyCanonicalUcDescriptor(text: string): { text: string } | { error: string } {
  const s = text.trim();
  const [rawHead, ...facets] = s.split("/");
  const lat = /@([LR])$/i.exec(rawHead);
  const sides = new Set<UcSide>();
  if (lat) sides.add(lat[1].toUpperCase() === "L" ? "left" : "right");
  const anchors = (lat ? rawHead.slice(0, -2) : rawHead).split("&").map((a) => {
    const m = /^(bna):(\d{1,3})$/i.exec(a);
    if (!m) return a;
    const n = Number(m[2]);
    sides.add(sideOfLabel(n));
    const left = n % 2 === 1 ? n : n - 1;
    return `${m[1]}:${left}-${left + 1}`;
  });
  const sideFacet = facets.find((f) => /^side:/i.test(f));
  if (sideFacet && sides.size) sides.add(sideFacet.slice(5).toLowerCase() as UcSide);
  if (sides.size > 1) return { error: `\`${s}\` mixes left and right (single BNA labels are one side: odd = left, even = right); a UC has at most one side:left / side:right` };
  const head = sortAnchors([...new Set(anchors)]).join("&");
  if (!sides.size) return { text: [head, ...facets].join("/") };
  const side = [...sides][0];
  return { text: [head, ...facets.filter((f) => f !== sideFacet), `side:${side}`].join("/") };
}

const ANCHOR_KIND_ORDER = ["bna:", "bnag:", "homba:"];

/**
 * Anchors joined with `&` are a set, so they are written in one order: BNA areas by label, then BNA groups, then
 * HOMBA terms (each by ID). `BNA:65-66&BNA:63-64` and `BNA:63-64&BNA:65-66` are the same UC.
 */
function sortAnchors(anchors: string[]): string[] {
  const rank = (a: string) => {
    const i = ANCHOR_KIND_ORDER.findIndex((p) => a.toLowerCase().startsWith(p));
    return i < 0 ? ANCHOR_KIND_ORDER.length : i;
  };
  const id = (a: string) => a.slice(a.indexOf(":") + 1);
  return anchors.length < 2 ? anchors : [...anchors].sort((a, b) => rank(a) - rank(b) || id(a).localeCompare(id(b), "en", { numeric: true, sensitivity: "base" }));
}

/** Parse and semantically check a UC Descriptor (older forms are normalized first); returns the problems when invalid. */
export function legacyParseUcDescriptor(text: string): { descriptor: LegacyUcDescriptor } | { errors: string[] } {
  const c = legacyCanonicalUcDescriptor(text);
  if ("error" in c) return { errors: [c.error] };
  const s = c.text;
  if (!LEGACY_UC_DESCRIPTOR_RE.test(s)) {
    return {
      errors: [
        `\`${s}\` is not a valid UC Descriptor (<anchor>{/axis:value}, e.g. BNA:57-58/lay:L5/side:left; facet values use only A-Z a-z 0-9 and - + ~ : , &, so join words with "-", e.g. part:oculomotor-region, never "_", spaces or parentheses)`,
      ],
    };
  }
  const errors: string[] = [];
  const [head, ...facetParts] = s.split("/");
  const anchors: UcAnchor[] = [];
  for (const a of head.split("&")) {
    const r = legacyParseAnchor(a);
    if (typeof r === "string") errors.push(r);
    else anchors.push(r);
  }
  const facets: LegacyUcDescriptor["facets"] = [];
  let side: UcSide | null = null;
  let lastIdx = -1;
  for (const f of facetParts) {
    const i = f.indexOf(":");
    const axis = f.slice(0, i) as LegacyFacetAxis;
    const values = f.slice(i + 1).split(",").filter(Boolean);
    const idx = LEGACY_FACET_AXES.indexOf(axis);
    if (idx <= lastIdx) errors.push(`\`${s}\`: facets must appear once each in the order ${LEGACY_FACET_AXES.join(", ")} (\`${axis}\` is out of order or repeated)`);
    lastIdx = Math.max(lastIdx, idx);
    if (axis === "side") {
      if (values.length === 1 && (UC_SIDES as readonly string[]).includes(values[0])) side = values[0] as UcSide;
      else errors.push(`\`${s}\`: side is one value, left or right (omit it for both sides)`);
      continue;
    }
    if (axis === "mol") {
      for (const v of values) if (!/(?:[+-]|~hi|~lo)$/.test(v)) errors.push(`\`${s}\`: mol value \`${v}\` needs a polarity (+, -, ~hi, ~lo)`);
    }
    for (const v of values) {
      if (/^BNA:/.test(v)) {
        const r = legacyParseAnchor(v);
        if (typeof r === "string") errors.push(r);
      }
    }
    facets.push({ axis, values });
  }
  if (errors.length) return { errors };
  return { descriptor: { anchors, facets, side } };
}

const FACET_VALUE_BAD = /[^A-Za-z0-9:+~,\-&]+/g;

/**
 * A descriptor whose only problem is characters outside the facet value set (`part:oculomotor_region`,
 * `part:rostral intermediate`, `part:SC(rostral)`), with each run of them replaced by `-` (QC-03-11 automatic fix).
 * Null when the descriptor is already valid or when the replacement does not make it valid.
 */
export function legacyRepairFacetValues(text: string): string | null {
  const t = text.trim();
  if (!t || !("errors" in legacyParseUcDescriptor(t))) return null;
  const [head, ...facets] = t.split("/");
  const fixed = facets.map((f) => {
    const i = f.indexOf(":");
    if (i < 0) return f;
    const value = f
      .slice(i + 1)
      .trim()
      .replace(FACET_VALUE_BAD, "-")
      .replace(/-{2,}/g, "-")
      .replace(/(^|,)-+|-+(?=,|$)/g, "$1");
    return `${f.slice(0, i).trim()}:${value}`;
  });
  const next = [head.trim(), ...fixed].join("/");
  if (next === t) return null;
  return "errors" in legacyParseUcDescriptor(next) ? null : next;
}


/** Axis names of the current Circuit ID for the older ones; `resp` has no counterpart and is dropped. */
const AXIS_RENAME: Record<LegacyFacetAxis, string | null> = { part: "part", lay: "layer", cell: "celltype", nt: "transmitter", mol: "marker", in: "in", out: "out", resp: null, side: "side" };
const MARKER_POLARITY: [RegExp, string][] = [[/~hi$/i, "_hi"], [/~lo$/i, "_lo"], [/\+$/, "_pos"], [/-$/, "_neg"]];

/** One older facet value in the current form: `HOMBA:10339` → `HOMBA_10339`, `BNA:223-224` → `BNA_223_224`, other runs of `-` `:` `&` `~` → `_`. */
export function legacyFacetValue(axis: string, value: string): string {
  let v = value.trim();
  let polarity = "";
  if (axis === "mol") {
    for (const [re, p] of MARKER_POLARITY) {
      if (re.test(v)) {
        v = v.replace(re, "");
        polarity = p;
        break;
      }
    }
  }
  const bna = /^BNA:(\d{1,3})-(\d{1,3})$/i.exec(v);
  if (bna) v = `BNA_${bna[1]}_${bna[2]}`;
  v = v.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return v + polarity;
}

/** An older anchor in any case (normalized keys are lower-cased): `homba:aa30565`, `bnag:mfg`, `bna:57-58`. */
function anchorAnyCase(s: string): UcAnchor | string {
  const homba = /^homba:([0-9a-z]+)$/i.exec(s);
  if (homba) return { kind: "homba", id: `HOMBA:${homba[1].toUpperCase()}` };
  const bnag = /^bnag:([a-z]+)$/i.exec(s);
  if (bnag) {
    const l2 = bnaL2Of(bnag[1]);
    return l2 ? { kind: "bnag", l2 } : `\`${s}\`: ${bnag[1]} is not a BNA L2 abbreviation`;
  }
  return legacyParseAnchor(s.replace(/^bna:/i, "BNA:"));
}

/**
 * The current Circuit ID of an older descriptor (`HOMBA:12261/nt:DA/out:HOMBA:10339/resp:rpe` →
 * `HOMBA_12261.transmitter~DA.out~HOMBA_10339`). `dropped` holds the `resp` values, which have no axis any more
 * (write them in Comments or Output Semantics).
 */
export function legacyToCircuitId(text: string): { id: string; dropped: string[] } | { error: string } {
  const c = legacyCanonicalUcDescriptor(text);
  if ("error" in c) return c;
  const [head, ...facetParts] = c.text.split("/");
  const anchors: UcAnchor[] = [];
  for (const a of head.split("&")) {
    const r = anchorAnyCase(a);
    if (typeof r === "string") return { error: r };
    anchors.push(r);
  }
  const d: UcDescriptor = { anchors, facets: [], side: null };
  const dropped: string[] = [];
  for (const f of facetParts) {
    const i = f.indexOf(":");
    if (i < 0) return { error: `\`${text}\`: facet \`${f}\` has no value` };
    const axis = f.slice(0, i).toLowerCase() as LegacyFacetAxis;
    const values = f.slice(i + 1).split(",").filter(Boolean);
    if (axis === "side") {
      d.side = values[0]?.toLowerCase() === "right" ? "right" : "left";
      continue;
    }
    const to = AXIS_RENAME[axis];
    if (to === undefined) return { error: `\`${text}\`: unknown facet axis \`${axis}\`` };
    if (to === null) {
      dropped.push(...values);
      continue;
    }
    d.facets.push({ axis: to as UcDescriptor["facets"][number]["axis"], values: values.map((v) => legacyFacetValue(axis, v)) });
  }
  return { id: formatUcDescriptor(d), dropped };
}

/** The normalized key of an older descriptor in the current form (null when it cannot be read). */
export function legacyDescriptorKey(text: string): string | null {
  const r = legacyToCircuitId(text);
  return "error" in r ? null : normalizeUcDescriptor(r.id);
}

/** Circuit ID / UC Descriptor checks for one uc.json (syntax, head = anchor abbreviation, items, uniqueness, boundary). */
export function checkLegacyUcNaming(ucs: NamedUc[], sabra?: SabraLookup, opts: UcNamingOptions = {}): string[] {
  const errors: string[] = [];
  const byNorm = new Map<string, string>();
  for (const u of ucs) {
    const got = parseCircuitLabel(u.id);
    if (got.old) {
      errors.push(
        `uc.json: Circuit ID \`${u.id}\` uses the old syntax; write \`${modernCircuitLabel(u.id)}\` (also in connections, Sub-Circuits, Output Semantics and [U.…] references). Items are separated by \`.\`, \`in-\` / \`out-\` name the partner, the side is the last item \`left\` / \`right\`, and a Circuit ID uses only A-Z a-z 0-9 . _ ~ - / + and the parentheses.`,
      );
    } else if (!CIRCUIT_LABEL_RE.test(u.id)) {
      errors.push(`uc.json: Circuit ID \`${u.id}\` does not match <SABRA abbreviation>[(item.item)] with only A-Z a-z 0-9 . _ ~ - / + and the parentheses (e.g. \`NACs(DRD1+)\`, \`A4ul(left)\`).`);
    }
    if (!u.descriptor) {
      errors.push(`uc.json: \`${u.id}\` has no UC Descriptor.`);
      continue;
    }
    const canon = legacyCanonicalUcDescriptor(u.descriptor);
    if ("text" in canon && canon.text !== u.descriptor.trim()) {
      errors.push(`uc.json: write the UC Descriptor of \`${u.id}\` as \`${canon.text}\` (anchors are left-right pairs; the side is the last facet side:left / side:right, omitted for both sides).`);
    }
    const parsed = legacyParseUcDescriptor(u.descriptor);
    if ("errors" in parsed) {
      for (const e of parsed.errors) errors.push(`uc.json: UC Descriptor of \`${u.id}\`: ${e}.`);
      continue;
    }
    const norm = normalizeUcDescriptor(u.descriptor);
    const dup = byNorm.get(norm);
    if (dup) errors.push(`uc.json: \`${dup}\` and \`${u.id}\` have the same UC Descriptor \`${u.descriptor}\` (one UC per descriptor; merge them or add a facet).`);
    else byNorm.set(norm, u.id);
    const d = parsed.descriptor;
    if (opts.boundary === "neocortex" && !opts.boundaryExempt?.has(norm)) {
      for (const e of legacyNeocortexBoundaryProblems(d)) errors.push(`uc.json: UC Descriptor of \`${u.id}\`: ${e}.`);
    }
    if (got.old) continue;

    const values = d.facets.reduce((n, f) => n + f.values.length, 0) + (d.side ? 1 : 0);
    if (values === 0 && got.items.length) {
      errors.push(`uc.json: \`${u.id}\` has no facets in its UC Descriptor, so its Circuit ID is the anchor abbreviation alone (drop the parenthesized items, or add the facets if the UC really is finer than the SABRA unit).`);
    } else if (values !== got.items.length) {
      errors.push(`uc.json: Circuit ID \`${u.id}\` has ${got.items.length} parenthesized item(s) but its UC Descriptor has ${values} facet value(s); write one item per facet value, in facet order, the side last.`);
    } else if (d.side && got.items[got.items.length - 1] !== d.side) {
      errors.push(`uc.json: Circuit ID \`${u.id}\` must end with the item \`${d.side}\` (its UC Descriptor has side:${d.side}).`);
    } else if (!d.side && got.items.some((x) => (UC_SIDES as readonly string[]).includes(x))) {
      errors.push(`uc.json: Circuit ID \`${u.id}\` names a side but its UC Descriptor has no side facet; add side:left / side:right or drop the item.`);
    }

    const exp = expectedCircuitHead(d, sabra);
    if ("error" in exp) {
      errors.push(`uc.json: UC Descriptor of \`${u.id}\`: ${exp.error}.`);
      continue;
    }
    if ("unknown" in exp) continue;
    if (got.head !== exp.head) {
      errors.push(`uc.json: Circuit ID \`${u.id}\` must start with \`${exp.head}\` (the SABRA abbreviation of its anchor \`${u.descriptor.split("/")[0]}\`, exact case).`);
    }
  }
  return errors;
}
