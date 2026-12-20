// ---------------------------------------------------------------------------
// BRA data paper: a first draft of the data paper that goes with a BRAES submission, in the LaTeX format of WBAI's
// "BRA data paper template" (main.tex + iswba.sty / iswba.bst, BRA Data Paper Preparation Manual v2.0).
//
// Everything CoBRAC knows is written in: title, abstract, keywords, the ROI / TLF, how the data were made (CoBRAC,
// models, atlases, species, hypotheses, automated checks), the dataset tables, creation dates, caveats and the
// bibliography of the references in the data. What only the authors know (affiliation, e-mail, the review tool
// result, publication date, acknowledgements, funding) is left as red \fillin{...} marks to replace before compiling
// the PDF. Pure: the caller adds iswba.sty / iswba.bst next to the files.
// ---------------------------------------------------------------------------

import type { TemplateBibEntry } from "./braTemplate.js";
import { modelDisplayName, providerOf } from "./provider.js";
import type { FrgGraph, HcdGraph } from "./types.js";

export interface DataPaperInput {
  braesProjectId: string;
  contributor: string;
  /** From the downloading user's settings (absent / empty: left as marks to fill in) */
  affiliation?: string;
  email?: string;
  /** meta.json of the project (English, written by the agent) */
  meta: { roi: string; tlf: string; description: string; name?: string };
  hcd: HcdGraph;
  frg: FrgGraph;
  /** Records per sheet of the BRA data */
  rows: { References: number; Circuits: number; Connections: number; FRG: number };
  /** BibTeX of the references in the data */
  bibtex: TemplateBibEntry[];
  /** Project creation and the date of the current BRA data version (ISO) */
  createdAt: string;
  updatedAt?: string | null;
  /** CoBRAC Project ID and BRA data version */
  cobrac: { projectId: string; version?: number; appVersion: string };
  /** Models that ran the project's jobs */
  models: string[];
  researchMode?: boolean;
  hypothesisMode?: boolean;
  files: { bra: string; bif: string; hcd: string; frg: string; paper: string };
}

export interface DataPaperFiles {
  /** `{ID}.tex` */
  tex: string;
  /** `references.bib` */
  bib: string;
  /** What the authors still have to fill in (for the form memo) */
  todo: string[];
}

export const DATA_PAPER_BIB = "references.bib";

/** LaTeX text: special characters escaped; line breaks become spaces. */
export function texEscape(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[\\{}&%$#_^~]/g, (c) =>
      c === "\\"
        ? "\\textbackslash{}"
        : c === "^"
          ? "\\textasciicircum{}"
          : c === "~"
            ? "\\textasciitilde{}"
            : `\\${c}`,
    )
    .trim();
}

/** True when pdfLaTeX with inputenc utf8 can typeset the text (ASCII and Latin letters). */
export const isLatinText = (s: string) => /^[\u0000-\u024f\u2010-\u201f\u2026]*$/.test(s);

/** An ASCII BibTeX key (`Müller_2011` → `Muller_2011`); `ref<n>` when nothing is left. */
function asciiKey(key: string, n: number): string {
  const k = key
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_:-]/g, "");
  return /^[A-Za-z]/.test(k) ? k : `ref${n}${k ? `_${k}` : ""}`;
}

/** BibTeX values are written for apacite: `&`, `%`, `#` and `_` escaped outside url fields. */
function bibForLatex(entry: string, key: string): string {
  const [head, ...rest] = entry.split("\n");
  // an article without a journal (no Crossref / PubMed record) is a misc entry, which apacite can typeset
  const noJournal = /^@article\{/.test(head) && !rest.some((l) => /^\s*journal\s*=/.test(l));
  const fixedHead = head.replace(/^@(\w+)\{[^,]*,/, (_, t: string) => `@${noJournal ? "misc" : t}{${key},`);
  const body = rest.map((line) => {
    const m = /^(\s*)(\w+)(\s*=\s*\{)(.*)(\},?)$/.exec(line);
    if (!m || m[2] === "url") return line;
    const v = m[4].replace(/\\?([&%#_])/g, "\\$1");
    return `${m[1]}${m[2]}${m[3]}${v}${m[5]}`;
  });
  // apacite leaves BibTeX's stack dirty for an entry without a title: ask the authors for it
  if (!rest.some((l) => /^\s*title\s*=/.test(l))) body.splice(0, 0, "\ttitle = {\\fillin{title}},");
  return [fixedHead, ...body].join("\n");
}

const FIXED_BIB = `@article{yamakawa2021,
\tauthor = {Hiroshi Yamakawa},
\tyear = {2021},
\ttitle = {The whole brain architecture approach: Accelerating the development of artificial general intelligence by referring to the brain},
\tvolume = {144},
\tpages = {478--495},
\tdoi = {10.1016/j.neunet.2021.09.004},
\tjournal = {Neural Networks}
}

@inproceedings{yamakawa2023,
\tauthor = {Hiroshi Yamakawa and Naoya Arakawa and Yoshimasa Tawatsuji and Ayako Fukawa and Yuta Ashihara and Yutaka Matsuo},
\ttitle = {Proposal of an function-oriented {SCID} method for reverse engineering a wide range of brain regions},
\tyear = {2023},
\tbooktitle = {32nd Annual Computational Neuroscience Meeting},
\tpages = {127}
}

@inproceedings{tawatsuji2023,
\tauthor = {Yoshimasa Tawatsuji and Yuta Ashihara and Naoya Arakawa and Hiroshi Yamakawa},
\ttitle = {{BRAES}: Developing a brain reference architecture editorial system for accumulating hypotheses on neural functionality},
\tyear = {2023},
\tbooktitle = {Proceedings of INCF Neuroinformatics Assembly}
}

@article{wilkinson2016,
\tauthor = {Mark D. Wilkinson and Michel Dumontier and IJsbrand Jan Aalbersberg and Gabrielle Appleton and Myles Axton and others},
\ttitle = {The {FAIR} Guiding Principles for scientific data management and stewardship},
\tjournal = {Scientific Data},
\tvolume = {3},
\tpages = {160018},
\tyear = {2016},
\tdoi = {10.1038/sdata.2016.18}
}
`;

const ATLAS_BIB = {
  homba: `@article{ding2026homba,
\tauthor = {Song-Lin Ding and Alok A. Bhandiwad and Benjamin Q. Rosen and Stephanie C. Seeman and others},
\ttitle = {Harmonized brain ontology and {3D} atlases for human, macaque, and marmoset basal ganglia},
\tjournal = {Cell},
\tvolume = {189},
\tnumber = {23},
\tyear = {2026},
\tdoi = {10.1016/j.cell.2026.10.033}
}
`,
  bna: `@article{fan2016bna,
\tauthor = {Lingzhong Fan and Hai Li and Junjie Zhuo and Yu Zhang and Jiaojian Wang and Liangfu Chen and Zhengyi Yang and Congying Chu and Sangma Xie and Angela R. Laird and Peter T. Fox and Simon B. Eickhoff and Chunshui Yu and Tianzi Jiang},
\ttitle = {The Human Brainnetome Atlas: A new brain atlas based on connectional architecture},
\tjournal = {Cerebral Cortex},
\tvolume = {26},
\tnumber = {8},
\tpages = {3508--3526},
\tyear = {2016},
\tdoi = {10.1093/cercor/bhw157}
}
`,
};

/** `claude-sonnet-5-5` → `Claude Sonnet 5.5 (Anthropic)`; others keep their name, with the developer. */
function modelCitation(model: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(model);
  const name = m ? `Claude ${m[1].charAt(0).toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : modelDisplayName(model);
  const dev = { anthropic: "Anthropic", openai: "OpenAI", deepseek: "DeepSeek" }[providerOf(model)];
  return `${name} (${dev})`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "");

/** "a, b and c" */
const listing = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Species of the connection records, most frequent first: [name, records]. */
function taxa(hcd: HcdGraph): [string, number][] {
  const n = new Map<string, number>();
  for (const e of hcd.edges)
    for (const t of new Set(
      e.taxon
        .split(/[;,/]|\band\b/)
        .map((x) => x.trim())
        .filter((x) => x && !/^(n\/?a|-|unknown)$/i.test(x)),
    )) {
      const k = t.charAt(0).toUpperCase() + t.slice(1);
      n.set(k, (n.get(k) ?? 0) + 1);
    }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function buildDataPaper(input: DataPaperInput): DataPaperFiles {
  const id = input.braesProjectId;
  const e = texEscape;
  const todo: string[] = [];
  /** LaTeX opening double quote (a backtick pair cannot sit in a template literal) */
  const Q = "\x60\x60";
  const fill = (what: string) => {
    todo.push(what);
    return `\\fillin{${e(what)}}`;
  };
  const { meta, hcd, frg, rows } = input;
  const roi = meta.roi.trim();
  const tlf = meta.tlf.trim();
  const english = (s: string) => !!s && isLatinText(s);
  const roiText = english(roi) ? e(roi) : fill("ROI in English");
  const tlfText = english(tlf) ? e(tlf) : fill("TLF in English");

  // --- figures of the data ---------------------------------------------------------------------------------------------
  const roiNodes = hcd.nodes.filter((n) => n.roiClass === "roi");
  const pairs = new Map<string, (typeof hcd.edges)[number][]>();
  for (const x of hcd.edges) {
    const k = `${x.source}\u0000${x.target}`;
    (pairs.get(k) ?? pairs.set(k, []).get(k)!).push(x);
  }
  const unknownSign = [...pairs.values()].filter((es) => es.every((x) => (x.sign ?? "unknown") === "unknown")).length;
  const hypoPairs = [...pairs.values()].filter((es) => es.some((x) => x.hypothesis?.only)).length;
  const hypoUcs = hcd.nodes.filter((n) => n.hypothesis).length;
  const species = taxa(hcd);
  const sources = hcd.nodes.map((n) => n.sourceOfId.trim());
  const usesDhba = sources.some((s) => /^DHBA$/i.test(s));
  const usesBna = sources.some((s) => /^BNA$/i.test(s));
  const makeshift = sources.filter((s) => /^makeshift$/i.test(s)).length;
  const fromPaper = sources.filter((s) => s.startsWith("[")).length;
  const gns = frg.nodes.filter((n) => n.kind !== "uc");
  const hasFrg = frg.nodes.length > 0;
  const models = [...new Set(input.models)].filter(Boolean).map(modelCitation);

  // --- bibliography ----------------------------------------------------------------------------------------------------
  const seen = new Set<string>();
  const dataRefs = input.bibtex.map((b, i) => {
    let key = asciiKey(b.key, i + 1);
    while (seen.has(key.toLowerCase())) key = `${key}x`;
    seen.add(key.toLowerCase());
    return { key, bib: bibForLatex(b.bibtex, key) };
  });
  const untitled = dataRefs.filter((r) => r.bib.includes("\\fillin{title}")).length;
  if (untitled) todo.push(`titles of ${plural(untitled, "reference")} in ${DATA_PAPER_BIB}`);
  const bib = [
    FIXED_BIB,
    ...(usesDhba ? [ATLAS_BIB.homba] : []),
    ...(usesBna ? [ATLAS_BIB.bna] : []),
    ...dataRefs.map((r) => `${r.bib}\n`),
  ].join("\n");

  // --- text --------------------------------------------------------------------------------------------------------------
  const author = english(input.contributor) ? e(input.contributor) : fill("Author name in English (First name Last name)");
  const affiliation = input.affiliation?.trim() && english(input.affiliation.trim()) ? e(input.affiliation.trim()) : fill("Department, Institution, State, Country");
  const email = input.email?.trim() ? `\\texttt{${e(input.email.trim())}}` : fill("e-mail address");
  const subtitle = (meta.name && english(meta.name) ? meta.name : `${tlf} in the ${roi}`).slice(0, 100);
  const description = english(meta.description) ? e(meta.description) : "";
  const created = day(input.createdAt);
  const updated = day(input.updatedAt) || created;
  const speciesText = species.length
    ? listing(species.map(([t, n]) => `${e(t)} (${plural(n, "record")})`))
    : "";

  const abstract = [
    `This data paper describes the Brain Reference Architecture (BRA) data \\textit{${e(id)}}, which covers ${tlfText} in the ${roiText}.`,
    description,
    `Its Brain Information Flow (BIF) registers ${plural(hcd.nodes.length, "uniform circuit")} (${roiNodes.length} of them in the region of interest) and ${plural(pairs.size, "connection")} between them, recorded in ${plural(rows.Connections, "connection record")} that cite ${plural(rows.References, "reference")}.`,
    hasFrg
      ? `Its Hypothetical Component Diagram (HCD) assigns a component to each uniform circuit of the region of interest, and its Function Realization Graph (FRG) decomposes the top-level function into ${plural(gns.length, "requirement node")} realized by these circuits.`
      : "",
    `The data were drafted with CoBRAC, a system of large language model agents that survey the literature and write BRA data, and were checked automatically for format, references and quotations before the authors' review.`,
    `The data are published through the Brain Reference Architecture Editorial System (BRAES) as a Template-v2-3 spreadsheet with draw.io images under the CC BY 4.0 license.`,
    `They can be reused as design information for brain-inspired AI software and as a starting point for further curation of the circuits of the ${roiText}.`,
  ]
    .filter(Boolean)
    .join(" ");

  const keywords = ["Brain Reference Architecture", english(roi) ? e(roi) : "", english(tlf) ? e(tlf) : "", "Brain Information Flow", "CoBRAC"]
    .filter(Boolean)
    .slice(0, 5)
    .join("; ");

  const roiTable = roiNodes.length
    ? [
        "\\begin{table}[htbp]",
        "\\centering",
        `\\caption{Uniform circuits in the region of interest (${roiNodes.length}). The full list, with the sources of the IDs, is on the ${Q}Circuits'' sheet of the BRA data.}`,
        "\\label{tab:roi}",
        "\\small",
        "\\begin{tabular}{p{0.38\\textwidth}p{0.36\\textwidth}p{0.16\\textwidth}} \\hline",
        "Circuit ID & Names & Transmitter \\\\ \\hline \\hline",
        ...roiNodes
          .slice(0, 40)
          .map((n) => `\\nolinkurl{${n.id.replace(/[{}\\%#]/g, "")}} & ${e(n.names || n.label)} & ${e(n.transmitter) || "-"} \\\\`),
        ...(roiNodes.length > 40 ? [`\\multicolumn{3}{l}{\\ldots{} and ${roiNodes.length - 40} more} \\\\`] : []),
        "\\hline",
        "\\end{tabular}",
        "\\end{table}",
      ].join("\n")
    : "";

  const atlases = [
    usesDhba
      ? `circuits that are a whole region of the Allen Developing Human Brain Atlas (DHBA) take their names from the Harmonized Ontology of Mammalian Brain Anatomy (HOMBA, version 1; \\citealp{ding2026homba}; RRID:SCR\\_027628), read through ROSETTA Candidate Search (\\url{https://github.com/miyamoto9265/rosetta-candidate-search})`
      : "",
    usesBna ? `circuits that are a whole area of the Human Brainnetome Atlas (BNA) take the area's name and label \\citep{fan2016bna}` : "",
    fromPaper ? `${plural(fromPaper, "circuit")} finer than an atlas region ${fromPaper === 1 ? "is" : "are"} defined by the paper given in its ${Q}Source of ID''` : "",
    makeshift ? `${plural(makeshift, "circuit")} ${makeshift === 1 ? "is" : "are"} marked ${Q}makeshift'' because no atlas region or defining paper was found` : "",
  ].filter(Boolean);

  const dataCites = dataRefs.length ? `\\citep{${dataRefs.map((r) => r.key).join(",")}}` : "";

  const tex = String.raw`%% Data paper for the BRA data ${id}
%% Drafted by CoBRAC ${input.cobrac.appVersion} (project ${input.cobrac.projectId}) in the format of WBAI's BRA data paper template
%% (BRA Data Paper Preparation Manual v2.0). Replace every red \fillin{...} and check the text before compiling the PDF.
%% Compile with pdfLaTeX + BibTeX (e.g. upload this folder to Overleaf). Keep iswba.sty and iswba.bst unchanged next to this file.

\documentclass{article}
\usepackage[english]{babel}
\usepackage[utf8]{inputenc}
\usepackage{iswba}
\newcommand{\fillin}[1]{\textcolor{red}{[#1]}}

\title{%
    Data for Brain Reference Architecture of ${e(id)}\footnote{This string indicates the \textit{Project ID} of the data described in this paper.}\\
    \large ${e(subtitle)}}

\author{${author}$^{a}$$^{*}$ \\
        \small $^{a}$${affiliation} \\\\
        \small $^{*}$Corresponding author: ${author}; ${email} \\
}
\date{}

\begin{document}
\maketitle
\begin{abstract}
\noindent ${abstract}
\end{abstract}

\noindent\keywords{${keywords}}\\

\noindent\authorroles{
% Contributor Role Taxonomy (CRediT): https://credit.niso.org/
\begin{description}
    \item[${author}] Conceptualization, Data curation, Validation, Writing-review \& editing ${fill("check the roles; add co-authors")}
\end{description}
}

\section{Context}
Brain Reference Architecture (BRA) is the reference architecture for software that realizes cognitive and behavioral functions in a brain-like manner. The architecture primarily consists of the mesoscopic-level anatomical data of the brain and the data of one or more functional mechanisms that are consistent with that knowledge\citep{yamakawa2021}.
BRA consists of Brain Information Flow (BIF), which represents structural knowledge of the brain, and Hypothetical Component Diagram (HCD)/Funciton Realization Graph (FRG), which represent brain functionality.

The BRA data described here take the ${roiText} as the region of interest (ROI) and ${tlfText} as the top-level function (TLF).${description ? ` ${description}` : ""}
The data were drafted with CoBRAC, in which large language model agents survey the literature and write BRA data in the format of the BRA data template, and were then reviewed by the authors.
${roiTable ? "Table~\\ref{tab:roi} lists the uniform circuits of the ROI." : ""}

${fill("Relation to existing data: describe related BRA data already published in BRAES and the differences, or state that there are none")}

${roiTable}

\section{Method}
\paragraph{SCID method/Function-oriented SCID method} The data follow Step 1 of the structure-constrained interface decomposition (SCID) method \citep{yamakawa2021}: (a) surveying anatomical knowledge of the ROI, (b) determining the ROI and the TLF consistently and (c) creating a provisional component diagram (HCD) whose components are the uniform circuits of the ROI.${hasFrg ? " The FRG decomposes the TLF into requirements and assigns them to the uniform circuits, following the function decomposition and brain region mapping steps of the function-oriented SCID method \\citep{yamakawa2023}." : ""} Steps 2 and 3 of the SCID method (enumerating candidate diagrams and rejecting those inconsistent with scientific knowledge) were not performed; the HCD is one candidate.

\paragraph{Data generation} The data were generated with CoBRAC Agents (version ${e(input.cobrac.appVersion)}, Whole Brain Architecture Initiative, \url{https://cobrac.site/}; CoBRAC project ${e(input.cobrac.projectId)}, BRA data version ${input.cobrac.version ?? 1})${models.length ? `, using the large language model${models.length > 1 ? "s" : ""} ${listing(models.map((m) => e(m)))}` : ""}. ${input.researchMode ? "The agent first surveyed the literature on the ROI and the TLF with web search and recorded the papers it read. " : ""}It then registered the uniform circuits of the ROI and the circuits that send input to it or receive its output, and the connections between them, each connection record with the supporting reference, the species (Taxon), the measurement method and pointers to the text and the figure of the paper. ${atlases.length ? `For the Circuit IDs, ${listing(atlases)}.` : ""}

\paragraph{Integration across species} ${species.length ? `The connection records come from studies in ${speciesText} (a record can name more than one species). Records from non-human species are registered on the corresponding human circuits; the Taxon column of each record gives the species of the supporting study.` : fill("species of the supporting studies and how they were integrated")}

${input.hypothesisMode ? `\\paragraph{Hypotheses} The project allowed hypotheses inside the scopes set by the user: ${plural(hypoPairs, "connection")} and ${plural(hypoUcs, "uniform circuit")} are hypotheses without direct experimental evidence. They are marked as hypotheses in the Comments of the records, with their premises and rationale.\n` : ""}
\paragraph{Sampling strategy} References were collected by the agent with web search and from the materials given at the start of the project. The ${plural(rows.References, "reference")} cited in the data are ${dataCites || "listed on the References sheet"}.

\paragraph{Quality control} CoBRAC checked the data automatically after each step: the record format and IDs against the BRA rules, every DOI and PMID against Crossref and PubMed, and every pointer on literature against the text of the cited paper. The authors then checked the data ${fill("describe the manual inspection")}.
This BRA data has passed the format review using the BRA data review tool (${fill("review tool version")}). Therefore, there are no missing input data. ${fill("If there are Warnings: state the sheet, the number of Warnings and why they do not affect the quality of the data; otherwise delete this mark")}

\section{Dataset Description}
\paragraph{Repository location} BRA Editorial System (BRAES) \url{https://sites.google.com/wba-initiative.org/braes/data}
\paragraph{Object name and versions} Please refer to the ${Q}Project'' sheet in the BRA data for the more detail of data summary.

\begin{table}[htbp]
    \centering
    \caption{BRA DATA SUMMARY}
    \label{tab:bradata}
    \begin{tabular}{llcc} \hline
        \multicolumn{4}{l}{BRA Data} \\ \hline
        Object Name & Template & \multicolumn{2}{l}{Including Content(s)} \\ \cline{3-4}
         & & BIF & HCD/FRG \\ \hline \hline
         ${e(input.files.bra)} & {\it version 2.3} & $\surd$ & ${hasFrg ? "$\\surd$" : "-"} \\ \hline
    \end{tabular}
\end{table}

\begin{table}[htbp]
    \centering
    \caption{BRA IMAGE SUMMARY}
    \label{tab:braimages}
    \begin{tabular}{ll} \hline
        \multicolumn{2}{l}{Graphic Files: BIF Image, HCD Image, FRG Image} \\ \hline
        File Type & Object Name \\ \hline \hline
        BIF Image & ${e(input.files.bif)} \\
        HCD Image & ${hasFrg ? e(input.files.hcd) : "-"} \\
        FRG Image & ${hasFrg ? e(input.files.frg) : "-"} \\ \hline
    \end{tabular}
\end{table}

\begin{table}[htbp]
    \centering
    \caption{Records in the BRA data}
    \label{tab:records}
    \begin{tabular}{lr} \hline
        Sheet & Records \\ \hline \hline
        References & ${rows.References} \\
        Circuits & ${rows.Circuits} \\
        Connections & ${rows.Connections} \\
        FRG & ${rows.FRG} \\ \hline
    \end{tabular}
\end{table}

\paragraph{Data paper} ${e(input.files.paper)} (this paper).
\paragraph{Creation dates} ${created && updated ? `${created} to ${updated}` : fill("YYYY-MM-DD to YYYY-MM-DD")}.
\paragraph{Language} English.
\paragraph{License} CC-BY 4.0.
\paragraph{Publication date} ${fill("YYYY-MM-DD")}.
\paragraph{Data format and structure} One folder in BRAES: the BRA data (spreadsheet, Template-v2-3), the BIF Image${hasFrg ? ", the HCD Image and the FRG Image" : ""} (draw.io XML) and this data paper (PDF).
\paragraph{Access link} ${fill("URL or DOI of the data in BRAES")}
\paragraph{Access type} Public (Under CC-BY 4.0 License).
\paragraph{Version control} ${fill("first publication, or which published BRA data this version updates")}

\section{Caveats for Data Usage}
\begin{itemize}
    \item The data were drafted by large language model agents from the literature. Automated checks confirm the format, the references and the quoted text, but not that every interpretation of a paper is right; read the cited papers before relying on a connection.
${species.length > 1 || species.some(([t]) => !/^human|homo sapiens/i.test(t)) ? `    \\item Connections combine evidence from several species and are registered on human circuits (species of the records: ${speciesText}); a connection shown in one species may differ or be absent in humans.\n` : ""}${unknownSign ? `    \\item For ${plural(unknownSign, "connection")} the sign (excitatory, inhibitory or modulatory) could not be read from the records; they are drawn as grey arrows in the BIF Image.\n` : ""}${input.hypothesisMode && hypoPairs + hypoUcs ? `    \\item ${plural(hypoPairs, "connection")} and ${plural(hypoUcs, "uniform circuit")} are hypotheses without direct experimental evidence (see Method).\n` : ""}${hasFrg ? "    \\item The HCD and the FRG are one hypothesis of how the ROI realizes the TLF; other decompositions consistent with the BIF are possible.\n" : ""}\end{itemize}

\section*{Acknowledgements}
${fill("acknowledgements, or delete this section")}

\section*{Funding Statement}
${fill("funder and grant number, or Not applicable")}

\section*{Competing interests}
The author(s) has/have no competing interests to declare. ${fill("check")}

\bibliographystyle{iswba}
\bibliography{${DATA_PAPER_BIB.replace(/\.bib$/, "")}}

\end{document}
`;
  return { tex, bib, todo: [...new Set(todo)] };
}
