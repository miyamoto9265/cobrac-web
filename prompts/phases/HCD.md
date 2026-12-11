# Phase HCD - Hypothetical Component Diagram

Build the HCD for the given ROI and TLF in `{P}/{P}_HCD/`. The HCD is a graph that describes the information processing of the ROI, grounded in neuroscience evidence, at the mesoscopic level of neural tissue.

## Concepts

- **TLF** (Top Level Function): the computational function the HCD explains. **ROI** (Region of Interest): the neural tissue that realizes it.
- **UC** (Uniform Circuit): the node of the HCD; the smallest mesoscopic neural population that plausibly encodes homogeneous information. "Circuit" here just means *neural population* (not synaptic wiring). Each ROI-internal UC has an Interface, Output Semantics and function items.
- **Collection**: a circuit this HCD decomposes into finer circuits (its Sub-Circuits). Uniform or Collection is a choice of this HCD, not a property of the tissue: the same SABRA unit may be a UC in a coarse HCD and a Collection in a finer one. A Collection has no Interface, Output Semantics or function items; it is never a sender or receiver of a connection and never an FRG leaf. It records what the UCs belong to and why the HCD splits it.
- **BIF** (Brain Information Flow): literature evidence of anatomical projections. **Connection**: a directed UC-to-UC edge justified by BIF; connections determine interfaces.

## Steps and files

Files are in `{P}/` (`meta.json`, `decision_log.md`, `report.md`) and `{P}/{P}_HCD/` (`references.json`, `uc.json`, `connections.json`); formats at the end.

1. **ROI/TLF validation -> `decision_log.md`, `meta.json`.** Check with literature that the ROI can realize the TLF. If ROI or TLF is missing, determine a plausible one by research. If the ROI looks inappropriate, or there are several candidates the user must choose from, ask (turn protocol) with evidence and alternatives. Identify ROI_Input (information that must enter the ROI) and ROI_Output (information it must emit). Record the conclusion, ROI_Input / ROI_Output and their evidence in `decision_log.md`; write `meta.json` including `name` (see AGENTS.md).

2. **BIF -> `references.json`, `connections.json` `bif`.** Survey projections relevant to the ROI thoroughly. List each projection between tissues (tissue names; note tissue outside the ROI, strength and excitatory/inhibitory nature in `comment`; prefer connections confirmed by several papers) and add every cited paper to `references.json` with its `literatureType`. Keep projections you decide not to model in the BIF too: set `modelled` on every entry (`true` when UC connections model it, `false` with a `reason` when the HCD leaves it out), so a reader sees what was found and why it is missing.

3. **UCs -> `uc.json`.** Define UCs from the BIF. Criteria: involved in the TLF; encodes homogeneous information; appropriate mesoscopic granularity; **distinguish ROI-internal from external UCs (most important)**: set `roi` to `internal`, or to `noROI(input)` / `noROI(output)` / `noROI(input,output)` for every external UC. Name every UC (internal and external) by the UC naming rules below, using the `rcs` MCP tools. Start `names` with the SABRA official name of the anchor (the BNA area name from `search_bna_candidates`, or `sabra.dhba_name` from RCS; for a faceted UC, that name followed by the finer population), then synonyms separated by `;` (e.g. `dorsal area 44; Broca's area pars opercularis`). Set `sourceOfId` to one value (see File formats).
   - **Uniform senders and Collections -> `uc.json` `collections`.** Every sender must be uniform at the granularity this HCD chooses (BRA 203): one population whose parts play the same role. Check each candidate UC: if the region is anatomically or functionally heterogeneous at that granularity — a whole gyrus or group that contains several distinct areas (e.g. the inferior frontal gyrus with areas 44 and 45), parts that are reported as different projection sources or targets, or parts with different functions in the TLF literature — split it into UCs for the parts the HCD distinguishes and connect those UCs. This needs no layer or cell-type evidence: areas (from `search_bna_candidates` or RCS) or other named parts are enough, as long as each part is named by the UC naming rules and the split is justified with citations. A paper that reports only the whole region still supports each part's connection with relation `<` and the paper's name for the region. Record the split region in `collections` (its Circuit ID and label, the parts as `subCircuits`, and in `comments` what distinguishes them) when it helps the reader; a parent Collection is recommended, not required. Keep a region whole only when the HCD really treats it as one population (e.g. the literature reports it only as a whole and gives its parts no different roles); a sender that spans several SABRA units (a BNA group or several anchors) then needs `uniformityNote` saying why, otherwise the validator asks you to split it. A UC and a finer UC inside it cannot both be UCs (the validator asks you to move the coarser one to `collections`). Uniform or Collection is decided per HCD. Collections are bookkeeping: never a Collection per UC or per connection, and a higher grouping (e.g. a named network) only when useful.

4. **Connections -> `connections.json` `connections`; interfaces in `uc.json`.** Map BIF projections onto UC-to-UC connections (one BIF entry may yield several connections and vice versa). Each connection record cites exactly one paper: when several papers support the same sender -> receiver, repeat the connection once per paper, each with that paper's taxon, measurement method and pointers. For every ROI-internal UC, fill `interface` as `([Out1], [Out2]) = <Circuit ID>([In1], [In2])`, where outputs are the receivers and inputs the senders of its connections (e.g. `([U.PC]) = GC([U.VN])`). External UCs: `interface` is `""`.

5. **Output Semantics in `uc.json`.** For every UC (internal or external, except external sinks without output) describe in `outputSemantics` what information it encodes, as exactly one item `[<its own Circuit ID>] content;` (no other `[ ]` or `;` in the content, except `[Author, Year]` citations at the end). The worker derives each GN's Output Semantics in the FRG from these items. Use computational terms (reward prediction, action selection, sensory feature, internal state), prefer experimentally identified representations, and consider what downstream UCs need.

6. **Function items in `uc.json`** (ROI-internal UCs only; external: `""`). Every ROI-internal UC has all six items filled, including `implementation`; when you add a UC or make an external UC ROI-internal later (also from the FRG phase), write its six items in the same edit. Inside these five items (and in `comments`) refer to tissue as `[U.<Circuit ID>]` with an existing Circuit ID, never by a colloquial or atlas-specific name alone (not "Broca's area", "IFG", "BA44"), and state inputs/outputs explicitly as "input: [U.X]", "output: [U.Y]" (except `implementation`). This demands careful academic interpretation.
   - `requirement`: the computational function this UC must perform for the TLF (a decomposition of the TLF); describe the input-to-output transformation and name the involved UCs together with their Output Semantics.
   - `requirementRealization` (Requirement realization by interface): how the Requirement is realized by the Interface; verify the two do not contradict.
   - `capability`: the Requirement generalized by removing Output Semantics (task-independent); cite the prior work, biology or computational models it is based on.
   - `mechanism`: how the Capability is carried out as a mechanism.
   - `implementation`: only equations that give this UC's own output from its inputs, necessary and sufficient for the Mechanism. The left side is always the UC itself (`[U.<its Circuit ID>]`), never a receiver; the right side uses only the inputs of its `interface` (and the UC itself for recurrence). E.g. for `([U.D]) = A([U.B], [U.C])`: `[U.A] = [U.B]/[U.C]` or `[U.A] = P([U.B]|[U.C])`. No prose, no code.

7. **Verification.** The worker checks the schemas, IDs, references and interface/connection consistency itself. The worker also requires at least one connection from an external input UC (`noROI(input)` or `noROI(input,output)`) into the ROI, since the FRG's Input Circuits come from them. The HCD must also be one connected circuit: every UC is linked to the ROI-internal UCs by a chain of connections (either direction). Connect a UC that is cut off with connections the literature supports, or remove it if the TLF does not need it. Check what it cannot and fix the files: a processing path from ROI_Input to ROI_Output; no duplicated/missing UCs and suitable granularity; the HCD can realize the TLF. Note what remains uncertain for the report's limitations.

8. **Report -> `report.md`.** A paper-style report the user reads in the app. Write it with these sections (the FRG phase adds `## FRG` later):
   - `# <title naming TLF and ROI>`, then `## Overview` (TLF/ROI, ROI_Input and ROI_Output);
   - `## HCD`: each UC's role and evidence, the processing flow from ROI_Input to ROI_Output, key findings. Name each tissue by its Circuit ID in backticks and its SABRA official name, not by other names;
   - `## Limitations`: open questions from step 7 and future work;
   - `## References`: full bibliography of the cited Reference IDs.

{UC_NAMING}

## File formats

Every key is required (use `""` for an empty value); schemas: `schemas/references.schema.json`, `schemas/uc.schema.json`, `schemas/connections.schema.json`.

`references.json` - every reference cited anywhere in the project, each once. `id` is `[<first author's surname>, <year>]`; `title` is the paper's title as published; `pmid` is the PubMed ID or `""`; `journal` the journal name; `literatureType` one of `Experimental results`, `Meta review`, `Textbook`, `Systematic review`, `Review`, `Modeling`, `Simulation`, `Hypothesis`, `Data description`, `Insight`, `Opinion`; `alternativeUrl` the document's URL (publisher, PubMed or book page) when it has no DOI, else `""` (with a PMID the worker adds the PubMed URL itself). Take DOI, PMID and title from the publisher page or PubMed, never from memory:

```json
{ "references": [ { "id": "[Ito, 1982]", "doi": "10.1146/annurev.ne.05.030182.001423", "pmid": "6803651", "title": "Cerebellar control of the vestibulo-ocular reflex--around the flocculus hypothesis", "journal": "Annual Review of Neuroscience", "literatureType": "Review", "alternativeUrl": "" } ] }
```

The worker looks up every DOI in Crossref / doi.org and every PMID in PubMed and checks that the record has the same first author, year (±1) and title; it also checks that every `[Author, Year]` in the JSON files and `report.md` is in `references.json` and that every reference is cited outside the report's bibliography. A DOI or PMID that does not exist, or that belongs to another paper, comes back as a problem to fix.

`uc.json` - `ucs`: one entry per UC (fill progressively through steps 3-6); `collections` (optional, omit or `[]` when the HCD decomposes nothing): one entry per Collection (step 3).

- `sourceOfId`: one value (BRA Source of ID), never a list. A UC that is a whole DHBA term (HOMBA anchor, no facets): `DHBA`. A whole BNA area or group (BNA anchors only, no facets): `BNA` (a CoBRAC extension of the BRA list). A UC finer than its SABRA unit (facets) or spanning several units: the one Reference ID that defines that population, or `makeshift` when no paper does. Other supporting papers go into `comments` as `[Author, Year]` citations.
- `names`: SABRA official name first, then synonyms separated by `;` (step 3).
- `transmitter`: one of `Acetylcholine`, `Dopamine`, `GABA`, `Glutamate`, `Glycine`, `Serotonin`, or `""` when unknown or not in the list (write e.g. noradrenaline or a co-transmitter in `comments`); `modulationType` (`Excitatory` / `Inhibitory` / `Modulatory`): `""` when unknown.
- `comments`: role and corresponding tissue (the worker adds the `noROI(...)` tag to the CSV from `roi`).
- `uniformityNote` (optional key, omit it otherwise): only for a sender that spans several SABRA units and is kept whole: why this HCD treats it as one uniform population (step 3). The worker adds it to the Circuits comments.

```json
{ "ucs": [ {
  "circuitId": "HOMBA_12261.transmitter~DA.out~HOMBA_10339", "label": "VTA(DA.out-NAC)",
  "names": "ventral tegmental area, dopamine neurons projecting to the nucleus accumbens; VTA DA neurons", "roi": "internal",
  "sourceOfId": "[Schultz, 1997]", "transmitter": "Dopamine", "modulationType": "Modulatory", "comments": "...",
  "interface": "([U.HOMBA_10341.marker~DRD1_pos]) = HOMBA_12261.transmitter~DA.out~HOMBA_10339([U.HOMBA_10341.marker~DRD1_pos])",
  "outputSemantics": "[HOMBA_12261.transmitter~DA.out~HOMBA_10339] reward prediction error;",
  "requirement": "...", "requirementRealization": "...", "capability": "...", "mechanism": "...", "implementation": "..."
} ] }
```

Collections: `circuitId`, `label` (only for a SABRA unit or a faceted population; omit it for a grouping of several units), `names` (SABRA official name first for a SABRA unit), `sourceOfId` (always `collection`), `subCircuits` (Circuit IDs of UCs or other Collections in this file, at least one, no cycles, not all `makeshift`), `comments` (required: why the region is heterogeneous at this granularity — what distinguishes the sub-circuits — with `[Author, Year]` citations):

```json
"collections": [ {
  "circuitId": "BNAG_IFG.side~left", "label": "IFG(left)", "names": "left inferior frontal gyrus; Broca's region", "sourceOfId": "collection",
  "subCircuits": ["BNA_29_30.side~left", "BNA_33_34.side~left"], "comments": "Area 44 and area 45 receive different temporal and parietal inputs and support phonological vs. semantic processing [Author, Year]"
} ]
```

`connections.json` - `bif`: tissue-level projections from step 2, each with `modelled` (`true`: at least one connection cites one of its papers; `false`: give `reason`) and, in research mode, `candidateIds` (the research.json candidates it comes from); `connections`: UC-to-UC edges from step 4, whose `sender` / `receiver` are Circuit IDs from `uc.json` (not tissue names). One record per paper: `referenceIds` holds exactly one Reference ID, and `taxon`, `measurementMethod`, the pointers and the literature notations describe that paper. `comment`: property and information carried (add species or method details there).

- `senderInLiterature` / `receiverInLiterature`: the name that paper uses for the sending / receiving circuit (e.g. `ventral striatum`, `midbrain dopamine neurons`), not the Circuit ID.
- `senderRelation` / `receiverRelation`: how the UC relates to that circuit, read as `<UC> <relation> <circuit in the paper>`: `<` the UC is part of the paper's circuit (the paper reports a coarser unit, e.g. UC `HOMBA_10341.marker~DRD1_pos` < `ventral striatum`), `>` the UC contains it (the paper reports a finer unit), `=` the same circuit. Evidence at a coarser granularity is acceptable when marked with `<`.

- `taxon`: one of `Mouse`, `Rat`, `Cat`, `Marmoset`, `Macaque`, `Human`, `(Mixed)`, `Rodent`, `Rabbit`, `(No description)`: the species of that paper's experiment. The worker compares it with the species PubMed indexes the paper with (MeSH). Use `(No description)` only when the paper names no species of the list; for a species the list lacks (ferret, gerbil, bat …), keep `(No description)` and name the species in `comment`.
- `measurementMethod`: one of `Anterograde tracing`, `Retrograde tracing`, `Axonal tracing`, `Neuronal Tract Tracing`, `Various tracing`, `Single cell tracing`, `Anterograde Trans-synaptic tracing`, `Retrograde Trans-synaptic tracing`, `Immunohistochemistry(neurobiotin)`, `CRACM`, `Optogenetic`, `Electro physiology`, `DW-MRI`, `fMRI`, `SILPP estimation`, `Anatomical connection in a secondary source`, `Functional connection in a secondary source`, `Unsurveyed secondary source`, `Hypothetical`, `Mixed`, `(No description)`.
- `pointersOnLiterature`: the sentence(s) of that paper that state this projection, copied verbatim (at least {MIN_QUOTE_WORDS} words; not a page, section or summary). Quote only text you actually retrieved in this run (the abstract or the full text, e.g. from PubMed, Europe PMC / PMC or the publisher page) and copy it character for character; never write, merge or paraphrase a quote from memory. The worker looks the quote up in the paper's open-access full text (Europe PMC / PMC) or, without one, its abstract, and sends back a quote that is not in the full text, with the closest passage; prefer sentences from open-access full text or the abstract so that they can be checked. If you cannot read a sentence that states the projection, leave it `""` and give the figure, or cite another paper.
- `pointersOnFigure`: the figure of that paper that shows the projection, like `Fig. 3B` (optionally more panels or a short note), or `""`. At least one of the two pointers is required.

```json
{
  "bif": [ { "sender": "ventral tegmental area", "receiver": "nucleus accumbens shell", "comment": "dopaminergic, strong", "referenceIds": ["[Schultz, 1997]"], "modelled": true, "candidateIds": ["C1"] },
           { "sender": "dorsal raphe", "receiver": "nucleus accumbens shell", "comment": "serotonergic", "referenceIds": ["[Author, 2001]"], "modelled": false, "reason": "single study; not needed for the TLF" } ],
  "connections": [ {
    "sender": "HOMBA_12261.transmitter~DA.out~HOMBA_10339", "senderRelation": "<", "senderInLiterature": "midbrain dopamine neurons",
    "receiver": "HOMBA_10341.marker~DRD1_pos", "receiverRelation": "<", "receiverInLiterature": "ventral striatum", "comment": "reward prediction error",
    "referenceIds": ["[Schultz, 1997]"], "taxon": "Macaque", "measurementMethod": "Electro physiology",
    "pointersOnLiterature": "<the sentence of [Schultz, 1997] that states this projection, copied verbatim>", "pointersOnFigure": "Fig. 1"
  } ]
}
```

Finish the turn with `status: "done"` once all eight steps are complete.
