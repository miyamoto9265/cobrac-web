import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  BRA_TEMPLATE_FILE,
  buildBraesBundle,
  buildConverterCsvs,
  buildDataPaper,
  buildGraphs,
  braesBundleFileNames,
  isLatinText,
  templateInputFromFiles,
  texEscape,
  toCsv,
  type DataPaperInput,
} from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const fx = (name: string) => readFileSync(join(here, "fixtures", name), "utf8");
const TEMPLATE = readFileSync(join(here, "../../../prompts/templates", BRA_TEMPLATE_FILE));
const ID = "TM26VorGainAdaptation";

function source() {
  const { hcd, frg } = buildGraphs("VOR", {
    circuitsCsv: fx("Circuits.csv"),
    connectionsCsv: fx("Connections.csv"),
    frgCsv: fx("FRG.csv"),
  });
  const input = templateInputFromFiles(
    {
      csv: {
        "Project.csv": toCsv([
          ["Contributor", "Project ID", "List of contributors", "Description", "BRA version"],
          ["Tatsuya Miyamoto", "VOR", "Tatsuya Miyamoto", "VOR gain adaptation in the cerebellar flocculus.", "CoBRAC-v1-1"],
        ]),
        "References.csv": fx("References.csv"),
        "Circuits.csv": fx("Circuits.csv"),
        "Connections.csv": fx("Connections.csv"),
        "FRG.csv": fx("FRG.csv"),
      },
    },
    { projectId: ID, contributor: "Tatsuya Miyamoto", roi: "cerebellar flocculus" },
  )!;
  const csvs = buildConverterCsvs(TEMPLATE, input);
  const paper: DataPaperInput = {
    braesProjectId: ID,
    contributor: "Tatsuya Miyamoto",
    meta: { roi: "cerebellar flocculus", tlf: "VOR gain adaptation", description: "VOR gain adaptation in the cerebellar flocculus & its inputs.", name: "VOR gain adaptation in cerebellar flocculus" },
    hcd,
    frg,
    rows: csvs.rows,
    bibtex: csvs.bibtex,
    createdAt: "2026-11-20T01:00:00Z",
    updatedAt: "2026-11-21T02:00:00Z",
    cobrac: { projectId: "p7m2q9xa", version: 3, appVersion: "0.61.0" },
    models: ["claude-sonnet-5-5"],
    researchMode: true,
    files: braesBundleFileNames(ID),
  };
  return { hcd, frg, csvs, paper };
}

describe("BRA data paper", () => {
  it("escapes LaTeX special characters", () => {
    expect(texEscape("a & b_c 50% #1 {x} ~ ^ \\")).toBe(
      "a \\& b\\_c 50\\% \\#1 \\{x\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{}",
    );
    expect(isLatinText("Müller")).toBe(true);
    expect(isLatinText("宮本")).toBe(false);
  });

  it("follows the template's structure and fills in what CoBRAC knows", () => {
    const { tex, bib, todo } = buildDataPaper(source().paper);
    expect(tex).toContain(`Data for Brain Reference Architecture of ${ID}`);
    for (const s of ["Context", "Method", "Dataset Description", "Caveats for Data Usage"]) expect(tex).toContain(`\\section{${s}}`);
    for (const s of ["Acknowledgements", "Funding Statement", "Competing interests"]) expect(tex).toContain(`\\section*{${s}}`);
    expect(tex).toContain("\\usepackage{iswba}");
    expect(tex).toContain("\\bibliographystyle{iswba}");
    expect(tex).toContain("\\bibliography{references}");
    expect(tex).toContain("\\keywords{Brain Reference Architecture; cerebellar flocculus; VOR gain adaptation");
    expect(tex).toContain("cerebellar flocculus \\& its inputs");
    expect(tex).toContain("2026-11-20 to 2026-11-21");
    expect(tex).toContain(`${ID}.bra`);
    expect(tex).toContain(`${ID}BIF.xml`);
    expect(tex).toContain("Claude Sonnet 5.5 (Anthropic)");
    // the template's guide text is not carried over
    expect(tex).not.toContain("Preparation guide");
    expect(tex).not.toContain("isWBA's logo");
    // every data reference is cited and in the .bib with the same key
    const cited = /\\citep\{([^}]+)\}\./.exec(tex.slice(tex.indexOf("Sampling strategy")))![1].split(",");
    expect(cited.length).toBe(source().csvs.bibtex.length);
    for (const k of cited) expect(bib).toMatch(new RegExp(`@\\w+\\{${k},`));
    expect(bib).toContain("@article{yamakawa2021,");
    expect(todo).toContain("review tool version");
    expect(todo).toContain("e-mail address");
  });

  it("takes the affiliation and e-mail from the profile", () => {
    const { tex, todo } = buildDataPaper({ ...source().paper, affiliation: "Dept. of X, Univ. Y, Tokyo, Japan", email: "a_b@example.org" });
    expect(tex).toContain("Dept. of X, Univ. Y, Tokyo, Japan");
    expect(tex).toContain("\\texttt{a\\_b@example.org}");
    expect(todo).not.toContain("e-mail address");
    expect(todo).not.toContain("Department, Institution, State, Country");
  });

  it("asks for an English name when the contributor's is not in Latin letters", () => {
    const { tex, todo } = buildDataPaper({ ...source().paper, contributor: "宮本竜也" });
    expect(tex).not.toContain("宮本");
    expect(todo.some((t) => /Author name in English/.test(t))).toBe(true);
  });

  it("goes into the BRAES set as its own folder", () => {
    const s = source();
    const paper = buildDataPaper(s.paper);
    const zip = unzipSync(
      buildBraesBundle({
        braesProjectId: ID,
        csvs: s.csvs.files,
        hcd: s.hcd,
        frg: s.frg,
        form: { contributor: "Tatsuya Miyamoto", description: "", cobrac: { projectId: "p7m2q9xa", name: "VOR" } },
        paper: { ...paper, assets: { "iswba.sty": new Uint8Array([37]), "iswba.bst": new Uint8Array([37]) } },
        locale: "ja",
      }),
    );
    const dir = `${ID}_BRAES/${ID}_paper/`;
    expect(Object.keys(zip).filter((k) => k.startsWith(dir)).sort()).toEqual(
      ["iswba.bst", "iswba.sty", `${ID}.tex`, "references.bib"].map((f) => dir + f).sort(),
    );
    const form = strFromU8(zip[`${ID}_BRAES/submission-form.txt`]);
    expect(form).toContain(`${ID}_paper`);
    expect(form).toContain(`${ID}.pdf`);
  });
});
