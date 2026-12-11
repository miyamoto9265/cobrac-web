/**
 * Phase driver of the CoBRAC harness, free of AWS / Codex so it can be tested with a mock agent:
 * each phase is an agent turn followed by deterministic checks and fix turns; CSV has no agent turn of its own
 * (the CSVs are generated from the JSON files, and problems are sent back as fixes to those files).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { AutoFix, AutoFixFiles, BuildCsvOptions, JsonSchema, ReasoningEffort, CanonRunInfo, CanonSnapshot, CheckResult, CrossCheck, CrossFinding, EvidenceSettings, FrgModel, HcdModel, ProjectMeta, QuoteCheck, QuoteRequest, QuoteStatus, RefCheck, RefRow, RefStatus, ResearchCheck, ResearchOutcome, ResearchStepMetrics, ResearchSummary, RevisionCounts, SabraBoundary, SabraLookup, CheckHcdOptions, CircuitIdRules } from "@cobrac/shared";
import {
  ADJUSTMENT_CODES,
  AUTO_FIX_CODES,
  autoFixFiles,
  nonEnglishStrings,
  replaceStrings,
  CROSS_RULES,
  canonCheckedQuotes,
  canonDescriptorKeys,
  canonCheckedReferences,
  canonGenerationProblems,
  DEFAULT_BRA_RULES,
  FRG_FILES,
  HARNESS_SCHEMAS,
  HCD_FILES,
  HYPOTHESES_SCHEMA,
  PROJECT_FILES,
  REVISIONS_HEADING,
  SCHEMA_DIR,
  buildCsvs,
  buildGraphs,
  buildHypothesesFile,
  checkCitations,
  checkCross,
  checkFrg,
  checkHcd,
  checkResearch,
  countRevisions,
  frgCandidatesFromHcd,
  frgCitedIds,
  frgGnUcsFromJson,
  hombaAnchorIds,
  hypothesisProblems,
  isHypothesisMode,
  isFrgProblem,
  pointerProblems,
  quoteCheckMessage,
  refCheckMessage,
  researchCandidateStatuses,
  schemaFileName,
  summarizeQuoteChecks,
  summarizeRefChecks,
  taxonProblems,
  validateJsonSchema,
} from "@cobrac/shared";
import { existsSync, readFileSync } from "node:fs";
import { loadFrgFiles, loadHcdFiles, type ProjectPaths } from "./steps.js";

export type Phase = "HCD" | "FRG" | "CSV";
export const PHASES: Phase[] = ["HCD", "FRG", "CSV"];

export interface Prompt {
  /** What the chat shows */
  shown: string;
  /** Appended for the agent only (phase specs) */
  hidden?: string;
  /** Local image files sent with the text (user-provided reference images) */
  images?: string[];
  /** Reasoning effort of this turn only (fix turns); unset: the run's effort */
  effort?: ReasoningEffort;
}

/** Text sent to the agent for one turn: shown part, hidden part and the reply-language line, separated by rules. */
export function turnInput(p: Prompt, replyLanguage: string | null): string {
  return [p.shown, p.hidden, replyLanguage].filter((s): s is string => !!s).join("\n\n---\n\n");
}

/** The first line of a resumed turn: the owner's answer, or the one the Orchestrator's AI gave for the owner (自律実行). */
export function answerPreamble(job: { pendingAnswer: string | null; pendingAnswerSource?: "user" | "auto" | null }): string {
  const label = job.pendingAnswerSource === "auto" ? "Answer from the CoBRAC Orchestrator (it decides for the user in this autonomous run)" : "User's answer";
  return `${label}:\n${job.pendingAnswer ?? "(no answer)"}\n\nContinue the work from where you stopped.`;
}

export interface PhaseCheck {
  errors: string[];
  fatal: boolean;
}

export interface PhaseContext {
  hcd: HcdModel | null;
  frg: FrgModel | null;
  /** Latest reference check (also written to reference_check.json) */
  references?: ReferenceReport | null;
  /** Latest quote check (also written to quote_check.json) */
  quotes?: QuoteReport | null;
  /** Latest HCD ↔ FRG consistency check (also written to cross_check.json) */
  cross?: CrossReport | null;
  /** phase_baseline.json, read on first use */
  baselines?: PhaseBaselines;
  /** The adjustment turn of this run, once requested */
  adjustment?: AdjustmentRecord;
}

/** Contents of `{P}/cross_check.json`, rewritten by every FRG / CSV check. Record-only: nothing goes back to the agent. */
export interface CrossReport extends CrossCheck {
  checkedAt: string;
  phase: Phase;
  mode: "record-only";
  rules: typeof CROSS_RULES;
  /** Tagged lines under `## HCD-FRG revisions` in decision_log.md */
  revisions: RevisionCounts;
  /** Set once the adjustment turn of this run was requested */
  adjustment?: AdjustmentRecord;
}

/** The one HCD ↔ FRG adjustment turn of a run: the findings that triggered it */
export interface AdjustmentRecord {
  requestedAt: string;
  before: CrossCheck["summary"];
  findings: CrossFinding[];
  revisionsBefore: RevisionCounts;
}

/**
 * The HCD / FRG files as their own phase last checked them: a hash of the data files and the problems left then
 * (accepted with warnings after the fix turns). A later phase re-validates a phase whose files changed since.
 */
export interface PhaseBaseline {
  checkedAt: string;
  hash: string;
  problems: string[];
}
export type PhaseBaselines = Partial<Record<"HCD" | "FRG", PhaseBaseline>>;

/** Contents of `{P}/quote_check.json`, rewritten by every HCD check. */
export interface QuoteReport {
  checkedAt: string;
  /** Whether the papers' texts were fetched (off: nothing was checked) */
  lookup: "on" | "off";
  /** Minimum similarity for a quote to count as found */
  threshold: number | null;
  summary: Record<QuoteStatus, number> | null;
  /** One entry per connection with a well-formed Pointers on literature */
  quotes: QuoteCheck[];
  /** Quotes sent back to the agent */
  problems: string[];
  /** One quote supporting several connections (harness rules 1); shown to the user, not sent back */
  reused?: string[];
}

/** Contents of `{P}/reference_check.json`, rewritten by every HCD / FRG check. */
export interface ReferenceReport {
  checkedAt: string;
  phase: Phase;
  /** Whether the DOIs / PMIDs were looked up (off: only the citations were checked) */
  lookup: "on" | "off";
  summary: Record<RefStatus, number> | null;
  references: RefCheck[];
  /** Reference ID → where it is cited */
  citedAt: Record<string, string[]>;
  /** Every reference problem found, including those of the other phase */
  problems: string[];
}

export interface CheckDeps {
  /** RCS facts for the HOMBA anchors of the UC Descriptors (omitted when RCS is unavailable) */
  lookupSabra?: (hombaIds: string[]) => Promise<SabraLookup>;
  /** Looks up each reference's DOI / PMID (omitted: only the citations are checked) */
  verifyReferences?: (refs: RefRow[]) => Promise<RefCheck[]>;
  /** Compares each connection's Pointers on literature with the cited paper's text (omitted: not checked) */
  quoteChecker?: { threshold: number; verify: (reqs: QuoteRequest[]) => Promise<QuoteCheck[]> };
  /** The pinned Canon revision the project follows (omitted: not in a Canon) */
  canon?: {
    snapshot: CanonSnapshot;
    info: CanonRunInfo;
    /** Smaller differences from the Canon; shown to the user, not sent back as errors */
    onNotes?: (notes: string[]) => Promise<void>;
  };
  /** BNA/DHBA boundary the HCD check enforces (the project's `sabraBoundary`; absent for projects created before it) */
  sabraBoundary?: SabraBoundary;
  /** The project's harness rule set (`harnessRules`; absent for projects created before it) */
  harnessRules?: number;
  /** The project's Circuit ID rules (`circuitIdRules`; absent: the older short Circuit IDs with UC Descriptors) */
  circuitIdRules?: CircuitIdRules;
  /**
   * The project's evidence mode, hypothesis scopes and share limit (`evidenceSettingsOf`). Absent or strict: the checks
   * reject hypotheses and nothing else changes; hypothesis: hypotheses are checked and recorded in hypotheses.json.
   */
  evidence?: EvidenceSettings & { researchMode?: boolean };
  /** Called with meta.json once the HCD passes every check */
  onMetaAccepted?: (meta: ProjectMeta) => Promise<void>;
  /** Options for Project.csv, resolved when the CSV phase runs (the user may have renamed the project) */
  csvOptions: () => Promise<BuildCsvOptions>;
  /**
   * Translates non-English values of the data files into English (QC-03-03 / QC-08-01): each text → its translation.
   * Omitted (or failing): the values are sent back to the agent as before.
   */
  translate?: (texts: string[]) => Promise<Map<string, string>>;
  /** Called with the automatic fixes made before a check is repeated (also appended to autofix_log.json) */
  onAutoFix?: (phase: Phase, fixes: AutoFix[]) => Promise<void>;
}

/**
 * Writes the JSON Schemas of the data files where the agent can read them (`<workDir>/schemas/`). The worker passes
 * `agentHarnessSchemas(mode)`: projects that do not allow hypotheses are not shown the `hypothesis` key.
 */
export async function writeSchemas(workDir: string, schemas: Record<string, JsonSchema> = HARNESS_SCHEMAS): Promise<void> {
  const dir = join(workDir, SCHEMA_DIR);
  await mkdir(dir, { recursive: true });
  for (const [file, schema] of Object.entries(schemas)) {
    await writeFile(join(dir, schemaFileName(file)), JSON.stringify(schema, null, 2) + "\n", "utf8");
  }
}

async function checkHcdWithRcs(paths: ProjectPaths, deps: CheckDeps) {
  const files = loadHcdFiles(paths);
  const boundary: CheckHcdOptions = {
    ...(deps.sabraBoundary ? { sabraBoundary: deps.sabraBoundary, boundaryExempt: deps.canon ? canonDescriptorKeys(deps.canon.snapshot) : undefined } : {}),
    ...(deps.harnessRules ? { harnessRules: deps.harnessRules } : {}),
    ...(deps.circuitIdRules ? { circuitIdRules: deps.circuitIdRules } : {}),
    ...(isHypothesisMode(deps.evidence) ? { evidence: hypothesisCheckOptions(paths, deps.evidence!) } : {}),
    ...(deps.evidence?.researchMode ? { researchCandidates: researchCandidateStatuses(readText(paths.research)) } : {}),
  };
  const first = checkHcd(files, boundary);
  const ids = first.model ? hombaAnchorIds([...first.model.ucs, ...first.model.collections].map((u) => u.descriptor).filter(Boolean)) : [];
  if (!deps.lookupSabra || !ids.length) return first;
  return checkHcd(files, { ...boundary, sabra: await deps.lookupSabra(ids) });
}

/**
 * Validate a phase (and the phases before it). The CSV phase also writes the five CSVs. HCD / FRG files that changed
 * after their own phase checked them are validated again, and their new problems are sent back with this phase's.
 */
export async function checkPhase(phase: Phase, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<PhaseCheck> {
  const first = await checkPhaseOnce(phase, paths, deps, ctx);
  if (!first.errors.length) return first;
  // problems the worker can fix itself are fixed here, and the files are checked once more; the rest goes to the agent
  const fixes = await applyAutoFixes(phase, paths, deps, ctx);
  if (!fixes.length) return first;
  await deps.onAutoFix?.(phase, fixes);
  return checkPhaseOnce(phase, paths, deps, ctx);
}

/** Paths of the files the automatic fixes may rewrite. */
function autoFixPaths(paths: ProjectPaths): Record<keyof AutoFixFiles, string> {
  return {
    references: join(paths.hcd, HCD_FILES.references),
    uc: join(paths.hcd, HCD_FILES.uc),
    connections: join(paths.hcd, HCD_FILES.connections),
    frg: join(paths.frg, FRG_FILES.frg),
    report: paths.report,
  };
}

/**
 * The automatic fixes (autofix.ts) of the current files, from the latest reference, quote and Canon checks, then the
 * translation of non-English values. Changed files are written back and every fix is appended to autofix_log.json.
 */
export async function applyAutoFixes(phase: Phase, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<AutoFix[]> {
  const where = autoFixPaths(paths);
  const files: AutoFixFiles = Object.fromEntries(Object.entries(where).map(([k, f]) => [k, readText(f)]));
  const ids = ctx.hcd ? hombaAnchorIds([...ctx.hcd.ucs, ...ctx.hcd.collections].map((u) => u.descriptor).filter(Boolean)) : [];
  let sabra: SabraLookup | undefined;
  try {
    sabra = deps.lookupSabra && ids.length ? await deps.lookupSabra(ids) : undefined;
  } catch {
    sabra = undefined;
  }
  const code = autoFixFiles(files, {
    refChecks: ctx.references?.references,
    quoteChecks: ctx.quotes?.quotes,
    sabra,
    canon: deps.canon?.snapshot,
  });
  const fixes = [...code.fixes];
  Object.assign(files, code.files);
  if (deps.translate) {
    const texts = nonEnglishStrings(files);
    if (texts.length) {
      try {
        const t = replaceStrings(files, await deps.translate(texts), phase === "CSV" ? AUTO_FIX_CODES.csvEnglish : AUTO_FIX_CODES.english);
        Object.assign(files, t.files);
        Object.assign(code.files, t.files);
        fixes.push(...t.fixes);
      } catch (e) {
        console.warn(`[autofix] translation failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  if (!fixes.length) return [];
  for (const [k, text] of Object.entries(code.files) as [keyof AutoFixFiles, string | null | undefined][]) {
    if (typeof text === "string") await writeFile(where[k], text, "utf8");
  }
  try {
    const log = JSON.parse(readText(paths.autoFixLog) ?? "[]") as unknown;
    const entries = Array.isArray(log) ? log : [];
    entries.push({ fixedAt: new Date().toISOString(), phase, fixes });
    await writeFile(paths.autoFixLog, JSON.stringify(entries, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[autofix] ${paths.autoFixLog} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  return fixes;
}

async function checkPhaseOnce(phase: Phase, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<PhaseCheck> {
  const hcd = await checkHcdWithRcs(paths, deps);
  ctx.hcd = hcd.model;
  if (hcd.model) await writeFrgCandidates(hcd.model, paths);
  if (phase === "HCD") {
    if (hcd.model) await writeHypotheses(hcd.model, null, paths, deps);
    if (hcd.model?.meta && hcd.errors.length === 0) await deps.onMetaAccepted?.(hcd.model.meta);
    const errors = await hcdProblems(hcd, paths, deps, ctx);
    await saveBaseline("HCD", errors, paths, ctx);
    return { errors, fatal: hcd.fatal };
  }
  if (!hcd.model) return { errors: ["The HCD files cannot be used:", ...hcd.errors], fatal: true };
  const hcdErrors = [
    ...(await changedSinceChecked("HCD", paths, ctx, () => hcdProblems(hcd, paths, deps, ctx))),
    ...hypothesisRecheck(hcd.model, paths, deps, ctx),
  ];

  const frg = checkFrg(loadFrgFiles(paths), hcd.model, { harnessRules: deps.harnessRules });
  ctx.frg = frg.model;
  await writeHypotheses(hcd.model, frg.model, paths, deps);
  if (frg.model) await writeCrossCheck(phase, hcd.model, frg.model, paths, deps, ctx);
  if (phase === "FRG") {
    const errors = await frgProblems(frg, paths, deps, ctx);
    if (ctx.adjustment && !countRevisions(readText(paths.decisionLog)).section)
      errors.push(`${PROJECT_FILES.decisionLog}: add the \`${REVISIONS_HEADING}\` section with one tagged line per HCD / FRG change of the adjustment turn, or a [kept] line with the reason for each mismatch you left (see AGENTS.md).`);
    await saveBaseline("FRG", errors, paths, ctx);
    return { errors: [...hcdErrors, ...errors], fatal: frg.fatal };
  }
  if (!frg.model) return { errors: ["The FRG file cannot be used:", ...frg.errors], fatal: true };
  const frgErrors = await changedSinceChecked("FRG", paths, ctx, () => frgProblems(frg, paths, deps, ctx));

  const built = buildCsvs(hcd.model, frg.model, await deps.csvOptions());
  if (!built.files) return { errors: [...hcdErrors, ...frgErrors, ...built.errors], fatal: true };
  await mkdir(paths.csv, { recursive: true });
  for (const [name, text] of Object.entries(built.files)) await writeFile(join(paths.csv, name), text, "utf8");
  const graphError = await graphParseError(paths);
  // the CSVs are written even with re-validation problems, so that a run that ends with warnings still has them
  return { errors: [...hcdErrors, ...frgErrors, ...(graphError ? [graphError] : [])], fatal: !!graphError };
}

async function hcdProblems(hcd: CheckResult<HcdModel>, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<string[]> {
  const refErrors = await checkReferences("HCD", paths, deps, ctx);
  const quoteErrors = await checkQuotes(paths, deps, ctx, hcd.warnings ?? []);
  const canonErrors = hcd.model ? await checkCanon(paths, deps) : [];
  return [...new Set([...hcd.errors, ...refErrors, ...quoteErrors, ...canonErrors])];
}

async function frgProblems(frg: CheckResult<FrgModel>, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<string[]> {
  return [...new Set([...frg.errors, ...(await checkReferences("FRG", paths, deps, ctx))])];
}

/** Hash of the data files a phase answers for (the report and the decision log change in every phase). */
export function phaseDataHash(phase: "HCD" | "FRG", paths: ProjectPaths): string {
  const files = phase === "HCD" ? [paths.meta, ...Object.values(HCD_FILES).map((f) => join(paths.hcd, f))] : Object.values(FRG_FILES).map((f) => join(paths.frg, f));
  const h = createHash("sha256");
  for (const f of files) h.update(f).update("\0").update(readText(f) ?? "\u0001").update("\0");
  return h.digest("hex");
}

function loadBaselines(paths: ProjectPaths, ctx: PhaseContext): PhaseBaselines {
  if (!ctx.baselines) {
    try {
      ctx.baselines = JSON.parse(readText(paths.phaseBaseline) ?? "{}") as PhaseBaselines;
    } catch {
      ctx.baselines = {};
    }
  }
  return ctx.baselines;
}

async function saveBaseline(phase: "HCD" | "FRG", problems: string[], paths: ProjectPaths, ctx: PhaseContext): Promise<void> {
  const baselines = loadBaselines(paths, ctx);
  baselines[phase] = { checkedAt: new Date().toISOString(), hash: phaseDataHash(phase, paths), problems };
  try {
    await writeFile(paths.phaseBaseline, JSON.stringify(baselines, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[baseline] ${paths.phaseBaseline} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Re-validation of an earlier phase's files from a later phase. Unchanged files are not checked again. Changed files
 * get the full check of their phase; problems that were already left when that phase was accepted are not sent
 * again. Without a baseline (a workspace from before this check), the current state becomes the baseline.
 */
async function changedSinceChecked(phase: "HCD" | "FRG", paths: ProjectPaths, ctx: PhaseContext, full: () => Promise<string[]>): Promise<string[]> {
  const base = loadBaselines(paths, ctx)[phase];
  if (base?.hash === phaseDataHash(phase, paths)) return [];
  const problems = await full();
  const known = new Set(base?.problems ?? problems);
  const fresh = problems.filter((p) => !known.has(p));
  if (!fresh.length) await saveBaseline(phase, base ? base.problems.filter((p) => problems.includes(p)) : problems, paths, ctx);
  return fresh.map((p) => `${phase} (changed after the ${phase} phase was checked): ${p}`);
}

/** The bottom-up candidates the FRG phase matches against its top-down decomposition, kept current with the HCD. */
async function writeFrgCandidates(hcd: HcdModel, paths: ProjectPaths): Promise<void> {
  try {
    await writeFile(paths.frgCandidates, JSON.stringify(frgCandidatesFromHcd(hcd), null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[motifs] ${paths.frgCandidates} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function writeCrossCheck(phase: Phase, hcd: HcdModel, frg: FrgModel, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<void> {
  const report: CrossReport = {
    checkedAt: new Date().toISOString(),
    phase,
    mode: "record-only",
    ...checkCross(hcd, frg, { harnessRules: deps.harnessRules, ...(isHypothesisMode(deps.evidence) ? { evidence: deps.evidence } : {}) }),
    rules: CROSS_RULES,
    revisions: countRevisions(readText(paths.decisionLog)),
    ...(ctx.adjustment ? { adjustment: ctx.adjustment } : {}),
  };
  ctx.cross = report;
  try {
    await writeFile(paths.crossCheck, JSON.stringify(report, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[cross] ${paths.crossCheck} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Options of the hypothesis checks: the project's settings, the research candidates (research mode) and the UCs under
 * each GN of frg.json (for scopes that target GNs; read leniently, since the FRG may not be checked yet).
 */
function hypothesisCheckOptions(paths: ProjectPaths, evidence: NonNullable<CheckDeps["evidence"]>): NonNullable<CheckHcdOptions["evidence"]> {
  return {
    ...evidence,
    researchMode: !!evidence.researchMode,
    researchCandidates: evidence.researchMode ? researchCandidateStatuses(readText(paths.research)) : null,
    gnUcs: frgGnUcsFromJson(loadFrgFiles(paths).frg),
  };
}

/**
 * Hypothesis mode: the hypothesis checks depend on more than the HCD data files (GN targets on frg.json, research
 * candidates on research.json, the report's hypotheses section), so the FRG and CSV checks run them again even when
 * the HCD files did not change. Problems already left when the HCD was accepted are not sent again; a changed HCD
 * gets its full check (with these) from `changedSinceChecked`.
 */
function hypothesisRecheck(hcd: HcdModel, paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): string[] {
  if (!isHypothesisMode(deps.evidence)) return [];
  const base = loadBaselines(paths, ctx).HCD;
  if (base && base.hash !== phaseDataHash("HCD", paths)) return [];
  const known = new Set(base?.problems ?? []);
  return hypothesisProblems({ ...hcd, report: readText(paths.report) }, hypothesisCheckOptions(paths, deps.evidence!))
    .filter((p) => !known.has(p))
    .map((p) => `HCD (hypotheses checked again against the current files): ${p}`);
}

/**
 * hypotheses.json (hypothesis mode only): the hypotheses with their IDs, the share against the limit, whether the ROI
 * inputs reach the outputs without hypothesis connections and, once the FRG is checked, the GNs that depend on
 * hypotheses. Rewritten by every check; other projects never get the file.
 */
async function writeHypotheses(hcd: HcdModel, frg: FrgModel | null, paths: ProjectPaths, deps: CheckDeps): Promise<void> {
  if (!isHypothesisMode(deps.evidence)) return;
  const file = buildHypothesesFile(hcd, frg, deps.evidence!, new Date().toISOString());
  const problems = validateJsonSchema(HYPOTHESES_SCHEMA, file);
  if (problems.length) console.warn(`[hypotheses] ${PROJECT_FILES.hypotheses} does not match its schema: ${problems.slice(0, 5).join("; ")}`);
  try {
    await writeFile(paths.hypotheses, JSON.stringify(file, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[hypotheses] ${paths.hypotheses} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Conflicts with the pinned Canon revision: rule violations are errors, smaller differences notes. */
async function checkCanon(paths: ProjectPaths, deps: CheckDeps): Promise<string[]> {
  if (!deps.canon) return [];
  const f = loadHcdFiles(paths);
  const r = canonGenerationProblems(deps.canon.snapshot, deps.canon.info, basename(paths.root), { uc: f.uc ?? null, connections: f.connections ?? null, references: f.references ?? null, meta: f.meta ?? null });
  if (r.notes.length) await deps.canon.onNotes?.(r.notes);
  return r.errors;
}

/**
 * Citations and (with `verifyReferences`) the DOIs / PMIDs of references.json. Every check writes the full result to
 * reference_check.json; the returned problems are those of `phase`: the FRG phase answers for frg.json, the report's
 * FRG section and the references cited only there, the HCD phase for everything else.
 */
async function checkReferences(phase: "HCD" | "FRG", paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext): Promise<string[]> {
  const hcdFiles = loadHcdFiles(paths);
  const citations = checkCitations({ ...hcdFiles, frg: loadFrgFiles(paths).frg });
  const frgOnly = frgCitedIds(citations);
  const inPhase = (frg: boolean) => frg === (phase === "FRG");
  const errors = citations.problems.filter((p) => inPhase(isFrgProblem(p))).map((p) => p.message);

  const refs = ctx.hcd?.refs ?? [];
  // references the Canon already checked (same ID and identifiers) are not looked up again
  const known = deps.canon ? canonCheckedReferences(deps.canon.snapshot) : new Map<string, { doi: string; pmid: string }>();
  const same = (r: RefRow) => {
    const k = known.get(r.id);
    return !!k && (k.doi || "").toLowerCase() === (r.doi || "").toLowerCase() && (k.pmid || "") === (r.pmid || "");
  };
  const fromCanon: RefCheck[] = refs.filter(same).map((r) => ({ id: r.id, doi: r.doi, pmid: r.pmid ?? "", status: "verified", problems: [], notes: [`checked in Canon ${deps.canon!.info.canonId} rev ${deps.canon!.info.revision}`] }));
  const toCheck = refs.filter((r) => !same(r));
  const checks = [...fromCanon, ...(deps.verifyReferences && toCheck.length ? await deps.verifyReferences(toCheck) : [])];
  for (const c of checks) {
    const msg = refCheckMessage(c);
    if (msg && inPhase(frgOnly.has(c.id))) errors.push(msg);
  }
  // QC-02-12: connections are HCD data, so their Taxon is answered in the HCD phase
  const taxa = (deps.harnessRules ?? 0) >= 3 && ctx.hcd ? taxonProblems(ctx.hcd.connections, checks) : [];
  if (phase === "HCD") errors.push(...taxa);

  const report: ReferenceReport = {
    checkedAt: new Date().toISOString(),
    phase,
    lookup: deps.verifyReferences ? "on" : "off",
    summary: checks.length ? summarizeRefChecks(checks) : null,
    references: checks,
    citedAt: Object.fromEntries(citations.citedAt),
    problems: [...citations.problems.map((p) => p.message), ...checks.map(refCheckMessage).filter((m): m is string => !!m), ...taxa],
  };
  ctx.references = report;
  try {
    await writeFile(paths.referenceCheck, JSON.stringify(report, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[references] ${paths.referenceCheck} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  return errors;
}

/**
 * Pointers on literature against the text of the cited paper (HCD phase only: connections are HCD data). Quotes
 * that already fail the format rules (too short, a locator) are left to those messages. Writes quote_check.json, with
 * the HCD check's warnings about quotes reused for several connections.
 */
async function checkQuotes(paths: ProjectPaths, deps: CheckDeps, ctx: PhaseContext, reused: string[]): Promise<string[]> {
  const hcd = ctx.hcd;
  if (!hcd) return [];
  const refs = new Map(hcd.refs.map((r) => [r.id, r]));
  const reqs: QuoteRequest[] = [];
  for (const c of hcd.connections) {
    const quote = c.pointersOnLiterature;
    if (!quote || pointerProblems("", quote, "", DEFAULT_BRA_RULES).length) continue;
    const cited = c.referenceIds.flatMap((id) => refs.get(id) ?? []);
    if (cited.length) reqs.push({ sender: c.sender, receiver: c.receiver, referenceIds: c.referenceIds, quote, refs: cited });
  }
  // quotes the Canon already found in the paper (same connection, paper and text) are not fetched again
  const known = deps.canon ? canonCheckedQuotes(deps.canon.snapshot) : new Map<string, { quote: string; status: string }>();
  const knownOf = (r: QuoteRequest) => (r.referenceIds.length === 1 ? known.get(`${r.sender}|${r.receiver}|${r.referenceIds[0]}`) : undefined);
  const fromCanon: QuoteCheck[] = [];
  const toCheck: QuoteRequest[] = [];
  for (const r of reqs) {
    const k = knownOf(r);
    if (k && k.quote === r.quote) {
      fromCanon.push({ sender: r.sender, receiver: r.receiver, referenceIds: r.referenceIds, quote: r.quote, status: k.status as QuoteCheck["status"], checkedIn: [], score: null, notes: [`checked in Canon ${deps.canon!.info.canonId} rev ${deps.canon!.info.revision}`] });
    } else toCheck.push(r);
  }
  const checks = [...fromCanon, ...(deps.quoteChecker && toCheck.length ? await deps.quoteChecker.verify(toCheck) : [])];
  const problems = checks.map(quoteCheckMessage).filter((m): m is string => !!m);
  const report: QuoteReport = {
    checkedAt: new Date().toISOString(),
    lookup: deps.quoteChecker ? "on" : "off",
    threshold: deps.quoteChecker?.threshold ?? null,
    summary: checks.length ? summarizeQuoteChecks(checks) : null,
    quotes: checks,
    problems,
    ...(reused.length ? { reused } : {}),
  };
  ctx.quotes = report;
  try {
    await writeFile(paths.quoteCheck, JSON.stringify(report, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[quotes] ${paths.quoteCheck} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  return problems;
}

export async function graphParseError(paths: ProjectPaths): Promise<string | null> {
  try {
    const read = (f: string) => readFile(join(paths.csv, f), "utf8");
    const { hcd, frg } = buildGraphs("check", {
      circuitsCsv: await read("Circuits.csv"),
      connectionsCsv: await read("Connections.csv"),
      frgCsv: await read("FRG.csv"),
      referencesCsv: await read("References.csv"),
    });
    if (!hcd.nodes.length || !frg.nodes.length) return "The CSVs produce an empty HCD or FRG graph.";
    return null;
  } catch (e) {
    return `The CSVs cannot be parsed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/**
 * The one adjustment turn after the FRG phase, when the consistency record has findings of `ADJUSTMENT_CODES`
 * (interfaces that disagree with the connections, ROI tags, a collapsed FRG). Marks the run as adjusted in `ctx`.
 */
export function adjustmentPrompt(ctx: PhaseContext, decisionLog: string | null): Prompt | null {
  const cross = ctx.cross;
  if (!cross || ctx.adjustment) return null;
  const findings = cross.findings.filter((f) => ADJUSTMENT_CODES.includes(f.code));
  if (!findings.length) return null;
  ctx.adjustment = { requestedAt: new Date().toISOString(), before: cross.summary, findings, revisionsBefore: countRevisions(decisionLog) };
  const codes = [...new Set(findings.map((f) => f.code))];
  return {
    shown:
      `The HCD and the FRG do not fit together yet (${findings.length} finding(s) of the worker's HCD <-> FRG consistency check):\n` +
      findings.map((f) => `- ${f.code} ${f.message}`).join("\n") +
      `\n\nWhat the checks mean:\n${codes.map((c) => `- ${c}: ${CROSS_RULES[c].description}`).join("\n")}\n\n` +
      `Adjust the two once. For each finding decide from the evidence which side must change (FRG phase step 5): split or add HCD UCs ` +
      `when the literature supports a finer or missing population or connection, or change the FRG decomposition and interfaces when the HCD is right. ` +
      `Keep all files consistent (Circuit IDs, connections, interfaces, Output Semantics, function items, FRG subnodes and interfaces, the report). ` +
      `Record each change, or each mismatch you keep with its reason, under \`${REVISIONS_HEADING}\` in ${PROJECT_FILES.decisionLog} (see AGENTS.md), ` +
      `then finish with status "done".`,
  };
}

export interface PhaseDriver {
  maxNudges: number;
  /** One agent turn; false when the run must stop (question, failure, cancel). */
  turn: (p: Prompt) => Promise<boolean>;
  check: (phase: Phase) => Promise<PhaseCheck>;
  hasFiles: (phase: Phase) => boolean;
  phasePrompt: (phase: Phase) => Promise<Prompt>;
  /** `withSpec`: the phase spec must be attached (the agent has not been given this phase in this run) */
  fixPrompt: (phase: Phase, errors: string[], attempt: number, withSpec: boolean) => Promise<Prompt>;
  onWarn: (phase: Phase, errors: string[]) => Promise<void>;
  onAccepted: (phase: Phase) => Promise<void>;
  /** Asked once per phase after its checks pass or end with warnings: a prompt for one more turn (the HCD ↔ FRG adjustment), or null */
  adjustPrompt?: (phase: Phase) => Promise<Prompt | null>;
}

export type PhaseRunResult = { result: "completed" } | { result: "stopped" } | { result: "failed"; phase: Phase; errors: string[] };

/** Run the phases from `startIdx`; `first` is the prompt that opens the run (null: validate what is there first). */
export async function runPhases(d: PhaseDriver, startIdx: number, first: Prompt | null): Promise<PhaseRunResult> {
  let pending = first;
  for (let i = startIdx; i < PHASES.length; i++) {
    const phase = PHASES[i];
    let attempts = 0;
    if (i > startIdx && phase !== "CSV") {
      // existing files (follow-ups, resumed runs) are only fixed, never rebuilt
      const pre = await d.check(phase);
      if (pre.errors.length) pending = d.hasFiles(phase) ? await d.fixPrompt(phase, pre.errors, ++attempts, true) : await d.phasePrompt(phase);
    }
    let adjusted = false;
    for (;;) {
      if (pending) {
        const p = pending;
        pending = null;
        if (!(await d.turn(p))) return { result: "stopped" };
      }
      const r = await d.check(phase);
      let done = r.errors.length === 0;
      if (!done && attempts >= d.maxNudges) {
        if (r.fatal) return { result: "failed", phase, errors: r.errors };
        await d.onWarn(phase, r.errors);
        done = true;
      }
      if (!done) {
        pending = await d.fixPrompt(phase, r.errors, ++attempts, false);
        continue;
      }
      const adjust = adjusted ? null : await d.adjustPrompt?.(phase);
      if (!adjust) break;
      // the adjustment turn gets its own fix turns
      adjusted = true;
      attempts = 0;
      pending = adjust;
    }
    await d.onAccepted(phase);
  }
  return { result: "completed" };
}

// --- research step (research mode) ---------------------------------------------------------------------------------

/** Contents of `{P}/research_check.json`, rewritten by every research check. */
export interface ResearchReport {
  checkedAt: string;
  /** Set once the research step is over (passed, out of fix turns or out of time); the HCD phase follows */
  done: boolean;
  /** How the step ended: passed = no coverage gaps; budget = cut off by the time budget */
  outcome: ResearchOutcome | null;
  litTools: boolean;
  summary: ResearchSummary | null;
  problems: string[];
  /** Time, spend and searches of the step (written when it ends) */
  metrics?: ResearchStepMetrics;
}

const readText = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);

/** Whether this workspace has finished its research step (a later run goes straight to the HCD). */
export function researchDone(paths: ProjectPaths): boolean {
  try {
    return (JSON.parse(readText(paths.researchCheck) ?? "{}") as Partial<ResearchReport>).done === true;
  } catch {
    return false;
  }
}

/** Coverage check of research.json against the search log; writes research_check.json. */
export async function checkResearchStep(paths: ProjectPaths, litTools: boolean, end: ResearchReport["outcome"] = null, metrics?: ResearchStepMetrics): Promise<ResearchCheck> {
  const r = checkResearch(readText(paths.research), readText(paths.researchLog), { litTools });
  const report: ResearchReport = { checkedAt: new Date().toISOString(), done: end !== null, outcome: end, litTools, summary: r.summary, problems: r.errors, ...(metrics ? { metrics } : {}) };
  try {
    await writeFile(paths.researchCheck, JSON.stringify(report, null, 2) + "\n", "utf8");
  } catch (e) {
    console.warn(`[research] ${paths.researchCheck} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  return r;
}

export type ResearchTurn = "ok" | "stop" | "budget";

export interface ResearchDriver {
  maxFixTurns: number;
  /** One research turn; `budget` when it was cut off by the time budget */
  turn: (p: Prompt) => Promise<ResearchTurn>;
  /** Coverage check; `end` marks the step as over */
  check: (end?: ResearchReport["outcome"]) => Promise<ResearchCheck>;
  prompt: () => Promise<Prompt>;
  fixPrompt: (errors: string[], attempt: number) => Prompt;
  /** Whether enough of the time budget is left for another fix turn */
  timeForFix: () => boolean;
  onFix: (errors: string[], attempt: number) => Promise<void>;
  onEnd: (outcome: NonNullable<ResearchReport["outcome"]>, check: ResearchCheck) => Promise<void>;
}

/**
 * The research step before the HCD: a survey turn, then coverage fix turns while problems remain, fix turns are left
 * and the time budget allows. Gaps never block the run: the HCD phase follows with what was found.
 */
export async function runResearch(d: ResearchDriver, first: Prompt | null): Promise<"done" | "stopped"> {
  let p: Prompt = first ?? (await d.prompt());
  let attempts = 0;
  for (;;) {
    const t = await d.turn(p);
    if (t === "stop") return "stopped";
    if (t === "budget") {
      await d.onEnd("budget", await d.check("budget"));
      return "done";
    }
    const c = await d.check();
    if (c.errors.length === 0) {
      await d.onEnd("passed", await d.check("passed"));
      return "done";
    }
    if (attempts >= d.maxFixTurns || !d.timeForFix()) {
      await d.onEnd("gaps", await d.check("gaps"));
      return "done";
    }
    attempts++;
    await d.onFix(c.errors, attempts);
    p = d.fixPrompt(c.errors, attempts);
  }
}
