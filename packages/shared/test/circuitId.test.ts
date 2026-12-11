import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BIF_CIRCUIT_ID_RE,
  UC_DESCRIPTOR_RE,
  buildCsvs,
  buildGraphs,
  canonAgentFiles,
  canonFromProject,
  canonSpecNote,
  canonicalUcDescriptor,
  checkFrg,
  checkHcd,
  checkUcNaming,
  emptyCanonSnapshot,
  formatUcDescriptor,
  isDescriptorId,
  legacyToCircuitId,
  mergeCanon,
  diffCanon,
  normalizeUcDescriptor,
  parseCsvObjects,
  parseUcDescriptor,
  repairFacetValues,
  ucAnchorKey,
  ucSideOf,
  type HombaSabraInfo,
  type SabraLookup,
} from "../src/index.js";

const dhba = (acr: string, id: string, name = ""): HombaSabraInfo => ({ atlas: "DHBA", dhbaAcronym: acr, dhbaExact: true, dhbaHombaId: id, dhbaAncestorAcronym: acr, dhbaName: name });
const SABRA: SabraLookup = new Map<string, HombaSabraInfo | null>([
  ["HOMBA:12261", dhba("VTA", "HOMBA:12261", "ventral tegmental area")],
  ["HOMBA:12499", dhba("NC", "HOMBA:12499")],
  ["HOMBA:10492", dhba("Arc", "HOMBA:10492", "arcuate nucleus")],
  ["HOMBA:10341", dhba("NACs", "HOMBA:10341", "shell of nucleus accumbens")],
  ["HOMBA:12852", dhba("FNCb", "HOMBA:12852")],
  ["HOMBA:AA30423", { atlas: "DHBA", dhbaAcronym: "", dhbaExact: false, dhbaHombaId: "HOMBA:12852", dhbaAncestorAcronym: "FNCb" }],
  ["HOMBA:10339", { atlas: "BNA", dhbaAcronym: "", dhbaExact: false, dhbaHombaId: "", dhbaAncestorAcronym: "" }],
]);

/** The examples of the rules: [Circuit ID, label, older UC Descriptor]. */
const EXAMPLES: [string, string, string][] = [
  ["HOMBA_12261", "VTA", "HOMBA:12261"],
  ["BNA_57_58.side~left", "A4ul(left)", "BNA:57-58/side:left"],
  ["HOMBA_12499.transmitter~NE", "NC(NE)", "HOMBA:12499/nt:NE"],
  ["HOMBA_10341.marker~DRD1_pos", "NACs(DRD1+)", "HOMBA:10341/mol:DRD1+"],
  ["HOMBA_10492.marker~AGRP_pos", "Arc(AGRP+)", "HOMBA:10492/mol:AGRP+"],
  ["HOMBA_12852.part~HOMBA_AA30423.celltype~purkinje", "FNCb(floc.purkinje)", "HOMBA:12852/part:HOMBA:AA30423/cell:purkinje"],
  ["BNA_57_58.layer~L5.celltype~pt.out~HOMBA_AA30565.side~left", "A4ul(L5.pt.out-Sp.left)", "BNA:57-58/lay:L5/cell:pt/out:HOMBA:AA30565/side:left"],
  ["BNA_15_16.layer~L3.side~left", "A9/46d(L3.left)", "BNA:15-16/lay:L3/side:left"],
];

const errorsFor = (id: string, label: string, sabra: SabraLookup = SABRA) => checkUcNaming([{ id, descriptor: id, label }], sabra).join("\n");

describe("Circuit ID = descriptor (2026-12-11)", () => {
  it("accepts the examples, in the BIF character set", () => {
    for (const [id] of EXAMPLES) {
      expect(UC_DESCRIPTOR_RE.test(id), id).toBe(true);
      expect(BIF_CIRCUIT_ID_RE.test(id), id).toBe(true);
      expect(isDescriptorId(id)).toBe(true);
    }
    expect(checkUcNaming(EXAMPLES.map(([id, label]) => ({ id, descriptor: id, label })), SABRA)).toEqual([]);
  });

  it("converts older descriptors mechanically (resp is dropped)", () => {
    for (const [id, , old] of EXAMPLES) expect(legacyToCircuitId(old)).toEqual({ id, dropped: [] });
    expect(legacyToCircuitId("HOMBA:12261/nt:DA/out:HOMBA:10339/resp:rpe")).toEqual({ id: "HOMBA_12261.transmitter~DA.out~HOMBA_10339", dropped: ["rpe"] });
    expect(legacyToCircuitId("BNA:57")).toEqual({ id: "BNA_57_58.side~left", dropped: [] });
    expect(legacyToCircuitId("HOMBA:10341/mol:DRD1+,DRD2-,PVALB~hi,SST~lo")).toEqual({ id: "HOMBA_10341.marker~DRD1_pos.marker~DRD2_neg.marker~PVALB_hi.marker~SST_lo", dropped: [] });
    expect(legacyToCircuitId("HOMBA:10341/mol:HLA-A+/part:oculomotor-region")).toMatchObject({ id: "HOMBA_10341.part~oculomotor_region.marker~HLA_A_pos" });
    expect(legacyToCircuitId("BNA:65-66&HOMBA:12261&BNAG:MFG")).toEqual({ id: "BNA_65_66.BNAG_MFG.HOMBA_12261", dropped: [] });
    // keys of older Canons (lower case) become keys of the current form
    expect(normalizeUcDescriptor("homba:12261/nt:da")).toBe("homba_12261.transmitter~da");
    expect(normalizeUcDescriptor("bnag:mfg/lay:l3")).toBe("bnag_mfg.layer~l3");
    expect(normalizeUcDescriptor("homba:aa30423")).toBe("homba_aa30423");
  });

  it("gives each symbol one role and reads the parts", () => {
    expect(parseUcDescriptor("BNA_57_58.layer~L5.celltype~pt.out~HOMBA_AA30565.side~left")).toEqual({
      descriptor: {
        anchors: [{ kind: "bna", left: 57, right: 58 }],
        facets: [
          { axis: "layer", values: ["L5"] },
          { axis: "celltype", values: ["pt"] },
          { axis: "out", values: ["HOMBA_AA30565"] },
        ],
        side: "left",
      },
    });
    expect(parseUcDescriptor("HOMBA_10341.marker~DRD1_pos.marker~DRD2_neg")).toMatchObject({ descriptor: { facets: [{ axis: "marker", values: ["DRD1_pos", "DRD2_neg"] }] } });
    expect(formatUcDescriptor({ anchors: [{ kind: "homba", id: "HOMBA:12261" }, { kind: "bna", left: 63, right: 64 }], facets: [{ axis: "transmitter", values: ["DA"] }], side: "right" })).toBe(
      "BNA_63_64.HOMBA_12261.transmitter~DA.side~right",
    );
    expect(ucAnchorKey("HOMBA_12261.BNA_63_64.transmitter~DA")).toBe("bna_63_64.homba_12261");
    expect(ucSideOf("BNA_57_58.layer~L5.side~left")).toEqual({ base: "bna_57_58.layer~l5", side: "left" });
    expect(ucSideOf("BNA_57_58")).toBeNull();
  });

  it("normalizes case, anchor order and marker order", () => {
    expect(normalizeUcDescriptor("HOMBA_10341.marker~Drd2_neg.marker~DRD1_pos")).toBe(normalizeUcDescriptor("homba_10341.marker~drd1_pos.marker~drd2_neg"));
    expect(normalizeUcDescriptor("HOMBA_12261.BNA_65_66")).toBe("bna_65_66.homba_12261");
    expect(canonicalUcDescriptor("HOMBA_12261.BNA_65_66.side~left")).toEqual({ text: "BNA_65_66.HOMBA_12261.side~left" });
    expect(errorsFor("HOMBA_12261.BNA_65_66", "A1/2/3ll")).toMatch(/write the Circuit ID `HOMBA_12261\.BNA_65_66` as `BNA_65_66\.HOMBA_12261`/);
    const dup = checkUcNaming([
      { id: "HOMBA_10341.marker~DRD1_pos", descriptor: "HOMBA_10341.marker~DRD1_pos", label: "NACs(DRD1+)" },
      { id: "HOMBA_10341.marker~drd1_pos", descriptor: "HOMBA_10341.marker~drd1_pos", label: "NACs(drd1+)" },
    ], SABRA);
    expect(dup.join("\n")).toMatch(/are the same Circuit ID/);
  });

  it("reports syntax problems with the fix", () => {
    expect(errorsFor("HOMBA_10341.marker~DRD1", "NACs(DRD1)")).toMatch(/ends with its polarity _pos, _neg, _hi or _lo/);
    expect(errorsFor("HOMBA_10341.marker~DRD1+", "NACs(DRD1+)")).toMatch(/uses only A-Z a-z 0-9 and `_`/);
    expect(errorsFor("BNA_57", "A4ul")).toMatch(/write BNA_57_58 and give the side as the last facet side~left/);
    expect(errorsFor("BNA_58_59", "A4ul")).toMatch(/a BNA pair is \(odd, odd\+1\)/);
    expect(errorsFor("HOMBA_12261.resp~rpe", "VTA(rpe)")).toMatch(/unknown facet axis `resp`/);
    expect(errorsFor("HOMBA_12261.out~HOMBA_10339.transmitter~DA", "VTA(out-NAC.DA)")).toMatch(/facets go in the order/);
    expect(errorsFor("HOMBA_12261.side~left.transmitter~DA", "VTA(DA.left)")).toMatch(/side is the last facet/);
    expect(errorsFor("HOMBA_12261.transmitter~DA.HOMBA_10339", "VTA(DA)")).toMatch(/anchors come before the facets/);
    expect(errorsFor("HOMBA:12261/nt:DA/resp:rpe", "VTA(DA)")).toMatch(/old descriptor syntax.*write `HOMBA_12261\.transmitter~DA`.*resp is gone: write rpe/);
    expect(repairFacetValues("HOMBA_10341.part~oculomotor-region")).toBe("HOMBA_10341.part~oculomotor_region");
    expect(repairFacetValues("HOMBA_10341.part~rostral")).toBeNull();
  });

  it("checks the label against the Circuit ID", () => {
    expect(errorsFor("HOMBA_12261.transmitter~DA", "")).toMatch(/has no label/);
    expect(errorsFor("HOMBA_12261.transmitter~DA", "VTA")).toMatch(/has 0 parenthesized item\(s\) but the Circuit ID has 1 facet value/);
    expect(errorsFor("HOMBA_12261.transmitter~DA", "NC(DA)")).toMatch(/must start with `VTA`/);
    expect(errorsFor("BNA_57_58.side~left", "A4ul(right)")).toMatch(/must end with the item `left`/);
    expect(errorsFor("HOMBA_12261", "VTA@L")).toMatch(/does not match <SABRA abbreviation>/);
    expect(errorsFor("HOMBA_AA30423.celltype~purkinje", "CH10(purkinje)")).toMatch(/no DHBA name.*HOMBA_12852 \(FNCb\); add part~HOMBA_AA30423/);
    expect(errorsFor("HOMBA_10339", "NAC")).toMatch(/BNA territory/);
    const twins = checkUcNaming([
      { id: "HOMBA_12261", descriptor: "HOMBA_12261", label: "VTA" },
      { id: "HOMBA_12261.transmitter~DA", descriptor: "HOMBA_12261.transmitter~DA", label: "VTA" },
    ]);
    expect(twins.join("\n")).toMatch(/have the same label `VTA`/);
  });

  it("enforces the neocortex boundary in the current syntax", () => {
    const e = checkUcNaming([{ id: "BNA_223_224", descriptor: "BNA_223_224", label: "NAC" }], undefined, { boundary: "neocortex" }).join("\n");
    expect(e).toMatch(/`BNA_223_224` \(NAC\) is not neocortex.*HOMBA_10339 NAC/);
  });
});

// --- a whole project under the current rules ------------------------------------------------------------------

const j = (v: unknown) => JSON.stringify(v);
const META = j({ roi: "Mesolimbic system", tlf: "Reward learning", description: "HCD/FRG of reward learning.", name: "Reward learning in mesolimbic system" });
const REFS = j({ references: [{ id: "[Schultz, 1997]", doi: "10.1126/science.275.5306.1593", literatureType: "Experimental results" }] });
const PFC = "BNA_15_16.layer~L3.side~left";
const VTA = "HOMBA_12261.transmitter~DA.out~HOMBA_10341";
const NAC = "HOMBA_10341.marker~DRD1_pos";
const ARC = "HOMBA_10492.marker~AGRP_pos";
const fn = (id: string) => ({ requirement: `req of [U.${id}]`, requirementRealization: "real", capability: "cap", mechanism: "mech", implementation: `[U.${id}] = f([U.${id}])` });
const empty = { interface: "", requirement: "", requirementRealization: "", capability: "", mechanism: "", implementation: "" };
const base = { sourceOfId: "[Schultz, 1997]", transmitter: "", modulationType: "", comments: "" };
const UCS = [
  { ...base, ...empty, circuitId: PFC, label: "A9/46d(L3.left)", names: "left dorsal 9/46 layer III", roi: "noROI(input)", outputSemantics: `[${PFC}] context;` },
  { ...base, ...fn(VTA), circuitId: VTA, label: "VTA(DA.out-NACs)", names: "VTA DA neurons", roi: "internal", interface: `([U.${NAC}]) = ${VTA}([U.${NAC}])`, outputSemantics: `[${VTA}] RPE;` },
  {
    ...base,
    ...fn(NAC),
    circuitId: NAC,
    label: "NACs(DRD1+)",
    names: "shell of nucleus accumbens; NAc shell D1",
    roi: "internal",
    interface: `([U.${VTA}], [U.${ARC}]) = ${NAC}([U.${PFC}], [U.${VTA}])`,
    outputSemantics: `[${NAC}] value;`,
  },
  { ...base, ...empty, circuitId: ARC, label: "Arc(AGRP+)", names: "arcuate AgRP", roi: "noROI(output)", outputSemantics: "" },
];
const conn = (sender: string, receiver: string) => ({
  sender,
  senderRelation: "=",
  senderInLiterature: "s",
  receiver,
  receiverRelation: "=",
  receiverInLiterature: "r",
  comment: "c",
  referenceIds: ["[Schultz, 1997]"],
  taxon: "Rat",
  measurementMethod: "Anterograde tracing",
  pointersOnLiterature: "",
  pointersOnFigure: "Fig. 1",
});
const CONNS = [conn(PFC, NAC), conn(VTA, NAC), conn(NAC, VTA), conn(NAC, ARC)];
const BIF = [{ sender: "VTA", receiver: "NAc", comment: "", referenceIds: ["[Schultz, 1997]"] }];
const REPORT = "# Reward\n\n## HCD\n\nx\n\n## FRG\n\nx\n";
const hcdFiles = (ucs: unknown[], conns: unknown[] = CONNS) => ({ meta: META, decisionLog: "log", report: REPORT, references: REFS, uc: j({ ucs }), connections: j({ bif: BIF, connections: conns }) });
const FRG = { report: REPORT, frg: j({ nodes: [{ id: "R.Reward", subnodes: [`U.${VTA}`, `U.${NAC}`], comment: "TLF", interface: `([U.${ARC}]) = R.Reward([U.${PFC}])`, requirement: "r", requirementRealization: "rr", capability: "c", mechanism: "m" }] }) };
const TEMPLATE = "Contributor,Project ID,List of contributors,Description,BRA version\n,,,,CoBRAC-v1-1\n";
const RULES = { sabra: SABRA, circuitIdRules: "descriptor" as const };

describe("a project under the 2026-12-11 rules", () => {
  it("validates, writes the CoBRAC-v1-2 CSVs and draws the graph with the labels", () => {
    const hcd = checkHcd(hcdFiles(UCS), RULES);
    expect(hcd.errors).toEqual([]);
    expect(hcd.model!.ucs.map((u) => [u.id, u.descriptor, u.label])).toContainEqual([NAC, NAC, "NACs(DRD1+)"]);
    const frg = checkFrg(FRG, hcd.model!);
    expect(frg.errors).toEqual([]);

    const { files, errors } = buildCsvs(hcd.model!, frg.model!, { projectId: "RW", contributor: "T", projectTemplate: TEMPLATE });
    expect(errors).toEqual([]);
    expect(files!["Project.csv"]).toContain("CoBRAC-v1-2");
    expect(files!["Circuits.csv"].split("\n")[0]).toBe("Circuit ID,Source of ID,Names,Transmitter,Modulation Type,Comments,Sub-Circuits,Uniform");
    const nac = parseCsvObjects(files!["Circuits.csv"]).find((c) => c["Circuit ID"] === NAC)!;
    expect(nac.Names).toBe("NACs(DRD1+)");
    expect(nac.Comments.split("\n")[0]).toBe("Names: shell of nucleus accumbens; NAc shell D1");
    const connections = parseCsvObjects(files!["Connections.csv"]);
    expect(connections.map((c) => c["Sender Circuit ID (sCID)"])).toContain(VTA);
    const frgRows = parseCsvObjects(files!["FRG.csv"]);
    expect(frgRows.find((r) => r["Node ID"] === "R.Reward")?.Subnodes).toBe(`U.${VTA};U.${NAC}`);
    for (const row of [...parseCsvObjects(files!["Circuits.csv"]), ...connections]) {
      for (const id of [row["Circuit ID"], row["Sender Circuit ID (sCID)"], row["Receiver Circuit ID (rCID)"]].filter(Boolean)) expect(BIF_CIRCUIT_ID_RE.test(id), id).toBe(true);
    }

    const g = buildGraphs("RW", { circuitsCsv: files!["Circuits.csv"], connectionsCsv: files!["Connections.csv"], frgCsv: files!["FRG.csv"] });
    const node = g.hcd.nodes.find((n) => n.id === NAC)!;
    expect(node).toMatchObject({ label: "NACs(DRD1+)", names: "shell of nucleus accumbens; NAc shell D1" });
    expect(node.ucDescriptor).toBeUndefined();
    expect(g.hcd.edges).toHaveLength(4);
  });

  it("rejects the older uc.json form and UCs whose Circuit ID is not a descriptor", () => {
    const old = UCS.map((u, i) => (i === 3 ? { ...u, circuitId: "Arc(AGRP+)", descriptor: "HOMBA:10492/mol:AGRP+" } : u));
    const msg = checkHcd(hcdFiles(old, CONNS.map((c) => (c.receiver === ARC ? { ...c, receiver: "Arc(AGRP+)" } : c))), RULES).errors.join("\n");
    expect(msg).toMatch(/`Arc\(AGRP\+\)` has a descriptor key; the descriptor is now the Circuit ID itself/);
    expect(msg).toMatch(/UC `Arc\(AGRP\+\)`: a UC's Circuit ID is its descriptor/);
  });

  it("names a grouping Collection freely within the BIF characters", () => {
    const collections = [{ circuitId: "Mesolimbic", names: "mesolimbic pathway", sourceOfId: "collection", subCircuits: [VTA, NAC], comments: "VTA and NAc differ [Schultz, 1997]" }];
    const ok = checkHcd({ ...hcdFiles(UCS), uc: j({ ucs: UCS, collections }) }, RULES);
    expect(ok.errors).toEqual([]);
    const bad = checkHcd({ ...hcdFiles(UCS), uc: j({ ucs: UCS, collections: [{ ...collections[0], circuitId: "Meso-limbic" }] }) }, RULES);
    expect(bad.errors.join("\n")).toMatch(/Collection `Meso-limbic`: a Circuit ID uses only A-Z a-z 0-9 \. _ ~/);
  });

  it("shares Canon keys with older projects and gives the agent Circuit IDs and labels", () => {
    const filesOf = (ucs: unknown[]) => ({ uc: j({ ucs }), connections: j({ bif: BIF, connections: CONNS }), references: REFS, meta: META, frg: null });
    const inc = canonFromProject("u7m2q9xa-1", 1, filesOf(UCS));
    const nac = inc.circuits.find((c) => c.descriptor === NAC)!;
    expect(nac).toMatchObject({ key: "homba_10341.marker~drd1_pos", circuitId: "NACs(DRD1+)" });
    expect(inc.connections.find((c) => c.sender === normalizeUcDescriptor(VTA))).toMatchObject({ senderCircuitId: "VTA(DA.out-NACs)" });

    const canon = mergeCanon(emptyCanonSnapshot("u7m2q9xa-c", "t0"), inc, diffCanon(emptyCanonSnapshot("u7m2q9xa-c", "t0"), inc), {}, 1, "t1");
    // an older project with the same population in the older syntax meets the same key
    const older = canonFromProject("u7m2q9xa-2", 1, {
      ...filesOf([{ ...UCS[2], circuitId: "NACs(DRD1+)", descriptor: "HOMBA:10341/mol:DRD1+", label: undefined, interface: "", ...empty }]),
      connections: j({ bif: BIF, connections: [] }),
    });
    expect(older.circuits.map((c) => c.key)).toEqual([nac.key]);
    expect(diffCanon(canon, older).conflicts).toEqual([]);

    const info = { canonId: "u7m2q9xa-c", name: "Reward", policy: "", revision: 1 };
    const out = canonAgentFiles(canon, info, "u7m2q9xa-3", "descriptor");
    const circuits = JSON.parse(out["circuits.json"]).circuits;
    expect(circuits.find((c: { circuitId: string }) => c.circuitId === NAC)).toMatchObject({ label: "NACs(DRD1+)" });
    expect(circuits[0].descriptor).toBeUndefined();
    expect(JSON.parse(out["connections.json"]).connections.map((c: { sender: string }) => c.sender)).toContain(VTA);
    expect(out["README.md"]).toContain("Circuit ID, label, names");
    expect(canonSpecNote(info, "descriptor")).toContain("every Circuit ID has one definition");
    expect(canonAgentFiles(canon, info, "u7m2q9xa-3")["circuits.json"]).toContain('"descriptor"');
  });
});

describe("agent prompts for the Circuit ID rules", () => {
  const phases = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "prompts", "phases");
  const read = (f: string) => readFileSync(join(phases, f), "utf8");

  it("HCD.md takes its naming section from the project's rules", () => {
    expect(read("HCD.md")).toContain("{UC_NAMING}");
    expect(read("HCD_naming.md")).toMatch(/^## UC naming \(SABRA\)/);
    expect(read("HCD_naming_legacy.md")).toMatch(/^## UC naming \(SABRA\)/);
  });

  it("the example table of the current rules passes the naming check", () => {
    const rows = [...read("HCD_naming.md").matchAll(/^\| [^|]+ \| `([^`]+)` \| `([^`]+)` \|$/gm)].map((m) => ({ id: m[1], descriptor: m[1], label: m[2] }));
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const r of rows) expect(UC_DESCRIPTOR_RE.test(r.id), r.id).toBe(true);
    const sabra: SabraLookup = new Map([...SABRA, ["HOMBA:10297", dhba("CA1", "HOMBA:10297")], ["HOMBA:10339", dhba("NAC", "HOMBA:10339")]]);
    expect(checkUcNaming(rows, sabra)).toEqual([]);
  });
});
