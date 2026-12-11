import { CLAUDE_MODELS, DEEPSEEK_MODELS } from "./provider.js";
import type { ClonedFrom, Visibility } from "./publish.js";
import type { BraVersionSummary } from "./braVersion.js";
import type { PlanPolicy } from "./planPolicy.js";
// ---------------------------------------------------------------------------
// Domain types shared by API, worker and web
// ---------------------------------------------------------------------------

import type { ArticleJobState, ArticleMeta } from "./article.js";
import type { ProjectAttachment } from "./attachments.js";
import type { EvidenceMode, HypothesisScope } from "./hypothesis.js";
import type { UiLocale } from "./locale.js";
import type { TokenUsage } from "./pricing.js";
import type { ResearchStepMetrics } from "./research.js";
import type { ProjectNameSource } from "./projectId.js";
import type { KeySource, OrgAccess } from "./orgKey.js";

export type UserRole = "user" | "admin";

export interface UserRecord {
  userId: string;
  email: string;
  displayName: string;
  contributorName: string;
  role: UserRole;
  disabled: boolean;
  /** Pseudonymous key issued once (`u` + 7 base32 chars); shown as the owner of public items, prefix of the earlier `<userKey>-<seq>` IDs */
  userKey?: string;
  /** Last seq of the `<userKey>-<seq>` Project IDs issued before random IDs (no longer advanced) */
  projectSeq?: number;
  /** Last seq of the `<userKey>-c<seq>` Canon IDs issued before random IDs (no longer advanced) */
  canonSeq?: number;
  /** Canon new projects join unless the create screen says otherwise (absent / null: none) */
  defaultCanonId?: string | null;
  /** KMS-encrypted OpenAI API key (base64). Never returned to clients. */
  encryptedApiKey?: string;
  apiKeyRegistered: boolean;
  apiKeyLast4?: string;
  /** Model IDs usable with the registered API key (snapshot taken at registration) */
  availableModels?: string[];
  /** KMS-encrypted Anthropic API key (base64), for the Claude models. Never returned to clients. */
  encryptedAnthropicKey?: string;
  anthropicKeyRegistered?: boolean;
  anthropicKeyLast4?: string;
  /** KMS-encrypted DeepSeek API key (base64), for the DeepSeek models. Never returned to clients. */
  encryptedDeepseekKey?: string;
  deepseekKeyRegistered?: boolean;
  deepseekKeyLast4?: string;
  /** Defaults applied to new projects (null/undefined = Codex default) */
  defaultModel?: string | null;
  defaultReasoningEffort?: ReasoningEffort | null;
  /** The Orchestrator's model for new missions (null/undefined = the app default, Opus 5.5). Like `defaultModel`, it is the user's last pick. */
  defaultOrchestratorModel?: string | null;
  /** Approval to run jobs with the default API key when the user has no key of their own (absent / null: not approved) */
  orgAccess?: OrgAccess | null;
  /** Canons of other users where this user is a co-editor (kept in step with their `EDITOR#` items) */
  editorCanons?: string[];
  /** Teams the user belongs to (kept in step with the teams' member lists) */
  teamIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export type UserPublic = Omit<UserRecord, "encryptedApiKey" | "encryptedAnthropicKey" | "encryptedDeepseekKey">;

/** GET /users/me: the key new jobs would run with (null: none, so jobs cannot start) */
export interface MeResponse extends UserPublic {
  /** Key of the OpenAI models */
  keySource: KeySource | null;
  /** Key of the Claude models */
  claudeKeySource: KeySource | null;
  /** Key of the DeepSeek models */
  deepseekKeySource: KeySource | null;
}

/** PUT /admin/users/:id (orgApproved: approve, or revoke, the use of the default API key) */
export interface AdminUpdateUserRequest {
  disabled?: boolean;
  role?: UserRole;
  orgApproved?: boolean;
}

/** GET /users/me/models */
export interface ModelsResponse {
  /** Models the user may choose: the OpenAI ones, then Claude and DeepSeek; deprecated models (`isDeprecatedModel`) last */
  models: string[];
  efforts: ReasoningEffort[];
  /** Model a job runs when the user picks "default" */
  envDefaultModel: string;
  /** Model the Orchestrator's jobs run when the owner picks "default" (for this user's keys) */
  orchestratorDefaultModel?: string;
  keySource: KeySource | null;
  claudeKeySource: KeySource | null;
  deepseekKeySource: KeySource | null;
  /** Only `models` may be chosen (no custom model ID) */
  restricted: boolean;
  pricedModels: string[];
}

/** Mirrors ModelReasoningEffort of @openai/codex-sdk */
export type ReasoningEffort = "minimal" | "low" | "medium" | "high" | "xhigh" | "max" | "ultra" | "persistent";

export const REASONING_EFFORTS: ReasoningEffort[] = ["minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"];

/** Highest reasoning effort of a fix turn (validator, research coverage and CSV problems sent back to the agent). */
export const FIX_TURN_EFFORT: ReasoningEffort = "medium";

/** Reasoning effort of a fix turn: the run's effort, capped at `FIX_TURN_EFFORT` (unset: the cap). */
export function fixTurnEffort(effort: ReasoningEffort | null | undefined): ReasoningEffort {
  if (!effort) return FIX_TURN_EFFORT;
  return REASONING_EFFORTS.indexOf(effort) <= REASONING_EFFORTS.indexOf(FIX_TURN_EFFORT) ? effort : FIX_TURN_EFFORT;
}

export const REASONING_EFFORT_LABEL: Record<ReasoningEffort, string> = {
  minimal: "minimal（最速・最小）",
  low: "low",
  medium: "medium",
  high: "high（推奨）",
  xhigh: "xhigh",
  max: "max",
  ultra: "ultra",
  persistent: "persistent",
};

/** GPT-5.6 and GPT-6 text models only. Dated snapshots and non-text variants are dropped. */
export function filterCodexModels(ids: string[]): string[] {
  return ids
    .filter((id) => /^gpt-(?:5\.6|6)(?:-|$)/.test(id))
    .filter((id) => !/-\d{4}-\d{2}-\d{2}$/.test(id))
    .filter((id) => !/cyber|audio|realtime|tts|transcribe|image|search|embedding|chat-latest|instruct|deep-research/.test(id))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

/** A model the app can run: an offered Claude or DeepSeek model, or an OpenAI model `filterCodexModels` keeps. */
export const isOfferedModel = (id: string): boolean => CLAUDE_MODELS.includes(id) || DEEPSEEK_MODELS.includes(id) || filterCodexModels([id]).length > 0;

export type ProjectStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_USER_INPUT"
  | "FINALIZING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type WorkflowStep = "HCD" | "FRG" | "CSV" | "XLSX";

export const WORKFLOW_STEPS: WorkflowStep[] = ["HCD", "FRG", "CSV", "XLSX"];

export type StepState = "pending" | "running" | "done";

/** What the running job is doing: the research step, a workflow step, or the HCD ↔ FRG adjustment turn */
export type PipelineStage = "RESEARCH" | WorkflowStep | "ADJUST";

/** A project's 「BRAES採録済み」 mark (ProjectRecord.braesAccepted). */
export interface BraesAcceptance {
  acceptedAt: string;
  /** userId of the admin who set it */
  acceptedBy: string;
  /** Version (ProjectRecord.revision) current when the mark was set; 0 when the project had none */
  revision: number;
}

/** Body of `PUT /admin/projects/{userId}/{id}/braes`. */
export interface SetBraesAcceptedRequest {
  accepted: boolean;
}

export interface ProjectRecord {
  userId: string;
  /**
   * Globally unique, never changed or reused: random `p` + 7 base32 (issued now) or `<userKey>-<seq>` (issued earlier, from v0.7.0);
   * not-yet-migrated projects keep their legacy slug. The owner is `userId`, not anything in the ID.
   */
  projectId: string;
  /** Display name; any language, may repeat. Absent on projects created before v0.7 (use projectId) */
  name?: string;
  /** "provisional" / "auto" may be replaced from meta.json by the agent; "user" (typed or edited by the user) never is */
  nameSource?: ProjectNameSource;
  /** Number of COMPLETED jobs (artifact revisions); also the number of the current BRA data version */
  revision?: number;
  /** Latest frozen version (`revisions/{n}/`); absent on projects that have none yet */
  latestVersion?: BraVersionSummary | null;
  /** The version BRA-DB holds (last successful registration from CoBRAC); absent when never registered */
  bradb?: { versionId: string; version: number; contentSha256: string; registeredAt: string; registrationId: number } | null;
  /**
   * Mark set by a site admin once the project's BRA data has been accepted (採録) in BRAES: who, when, and the
   * version that was current then (the mark stays when the project is revised later). Absent / null = not marked.
   * Only admins set or clear it (`PUT /admin/projects/{userId}/{id}/braes`); clones and copies never carry it.
   */
  braesAccepted?: BraesAcceptance | null;
  /** Project ID before the migration to `<userKey>-<seq>` */
  legacyId?: string;
  /** Project ID for BRAES (`initial + year + RunningTitle`, braes.ts), set at the first download of the BRAES submission set */
  braesProjectId?: string;
  roi: string;
  tlf: string;
  /** From the creator's account (Settings → contributor name) */
  contributor: string;
  /** Reference materials given at creation (files and URLs); absent on projects without any */
  attachments?: ProjectAttachment[];
  /** Codex model / reasoning effort for this project (null = Codex default / env default) */
  model?: string | null;
  reasoningEffort?: ReasoningEffort | null;
  /** Research mode: literature survey before the HCD (new projects default on; absent on older projects = off) */
  researchMode?: boolean;
  /** BNA/DHBA boundary the HCD validator enforces: `neocortex` on projects created from v0.24.0; absent on older ones (their BNA anchors stay valid) */
  sabraBoundary?: "neocortex";
  /** Harness rule set the checks follow (`HARNESS_RULES`: ROI elements and side, reused-quote warnings): set on projects created from v0.25.0; absent on older ones, which are checked as before */
  harnessRules?: number;
  /** Circuit ID rules: `descriptor` (the Circuit ID is the anchor + facets, the short name is the label) on projects created from 2026-12-11; absent on older ones (short Circuit IDs with UC Descriptors) */
  circuitIdRules?: "descriptor";
  /**
   * How the project treats evidence (hypothesis.ts): absent or `strict` = literature-supported evidence only;
   * `hypothesis` = hypotheses marked as such are allowed inside `hypothesisScopes`. Read by the worker; separate from
   * `harnessRules` (the rule-set generation), so any rule set can use hypothesis mode
   */
  evidenceMode?: EvidenceMode;
  /** Where hypotheses are allowed (S1, S2, …), in the order they were added */
  hypothesisScopes?: HypothesisScope[];
  /** Largest share of hypothesis connections and of hypothesis UCs (`HYPOTHESIS_MAX_SHARES`; absent = 0.2) */
  hypothesisMaxShare?: number;
  status: ProjectStatus;
  /** Step that is currently running or the last one completed */
  currentStep: WorkflowStep | null;
  stepStates: Record<WorkflowStep, StepState>;
  /** Live stage of the active job (null between stages and after the job; absent on projects last run by an older worker) */
  activeStage?: PipelineStage | null;
  activeJobId: string | null;
  codexThreadId: string | null;
  /** Pending question text when status === WAITING_USER_INPUT */
  pendingQuestion: string | null;
  /** True once at least one COMPLETED job has produced artifacts */
  hasArtifacts: boolean;
  errorMessage: string | null;
  /** Token usage summed over all jobs of this project */
  usage?: TokenUsage;
  /** Estimated OpenAI cost (USD) summed over all jobs; null when some job used an unpriced model */
  costUsd?: number | null;
  /** Models that have actually been used by jobs of this project */
  usedModels?: string[];
  /** Last explanatory-article request (the articles themselves are `article/<locale>.md`) */
  articleJob?: ArticleJobState | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  /** Soft delete: set once by the owner. The item, jobs, messages and S3 objects are kept; the owner's API treats it as not found */
  deletedAt?: string | null;
  /** userId of whoever deleted the project */
  deletedBy?: string | null;
  /** Archived by the owner: hidden from the sidebar history (still listed, runs on, restorable); absent / null = not archived */
  archivedAt?: string | null;
  /** Team whose workspace holds the project (absent / null: the owner's personal workspace); its jobs run with the team's key */
  teamId?: string | null;
  /** Canon this project follows (at most one); absent = not in a Canon */
  canonId?: string | null;
  /** Absent = private. Public projects are listed in the Catalog and can be read and cloned by any signed-in user */
  visibility?: Visibility;
  publishedAt?: string | null;
  /** Set on a clone: the public project and revision it was copied from */
  clonedFrom?: ClonedFrom | null;
  /** Canon revision the project is pinned to (its generation uses that revision's definitions) */
  canonRevision?: number | null;
  /** BRA Planner plan that created this project (absent on projects made otherwise) */
  planId?: string | null;
  /** The plan's policy when the row started (its agent follows scope, granularity and evidence; see planPolicy.ts) */
  planPolicy?: PlanPolicy | null;
}

/** Statuses with a job in flight; a project in one of these cannot be deleted until it is stopped. */
export const ACTIVE_PROJECT_STATUSES: readonly ProjectStatus[] = ["QUEUED", "RUNNING", "WAITING_USER_INPUT", "FINALIZING"];

export const isProjectDeleted = (p: Pick<ProjectRecord, "deletedAt">): boolean => !!p.deletedAt;

export const canDeleteProject = (p: Pick<ProjectRecord, "status" | "deletedAt">): boolean =>
  !isProjectDeleted(p) && !ACTIVE_PROJECT_STATUSES.includes(p.status);

/**
 * `article`: writes an explanatory article from the finished outputs; leaves the BRA data and the project thread alone.
 * `canon-review`: AI assistance for a Canon pull request; `projectId` holds the Canon ID and no project is touched.
 * `plan`: a BRA Planner draft or re-plan (`planJobKind`); `projectId` holds the plan ID and no project is touched.
 */
export type JobType = "initial" | "followup" | "article" | "canon-review" | "plan";

export type JobStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_USER_INPUT"
  | "FINALIZING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface JobRecord {
  projectId: string;
  jobId: string;
  userId: string;
  type: JobType;
  status: JobStatus;
  /** Follow-up instruction (type === followup) */
  instruction: string | null;
  /** Pending user answer to be delivered on resume */
  pendingAnswer: string | null;
  /** Web UI language of the latest request for this job; the agent replies in it (absent = language the user wrote in) */
  locale?: UiLocale | null;
  /** Language of the article (type === article) */
  articleLocale?: UiLocale;
  /** Pull request number of the Canon in `projectId` (type === canon-review) */
  reviewPrNo?: number;
  /** Language the AI review is written in (type === canon-review) */
  reviewLocale?: UiLocale;
  ecsTaskArn: string | null;
  retryCount: number;
  lastHeartbeat: string | null;
  startedAt: string | null;
  endedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  /** Key the job runs with: own, the default API key, or the team key (absent on jobs before v0.19: the user's own key) */
  keySource?: KeySource;
  /** Team whose key ran the job (keySource === "team") */
  teamId?: string | null;
  /** Model actually passed to Codex for this job */
  model?: string | null;
  reasoningEffort?: ReasoningEffort | null;
  /** Research mode of the project when this job ran */
  researchMode?: boolean;
  /** Literature searches of this job by tool (`search_pubmed`, `web_search`, …): calls that returned / failed */
  searches?: Record<string, { ok: number; failed: number }>;
  /** Research step of this job, when it ran one */
  researchStep?: ResearchStepMetrics;
  /** Accumulated token usage */
  usage?: TokenUsage;
  /** Estimated OpenAI cost (USD) for this job; null if the model has no price entry */
  costUsd?: number | null;
  /** usage / costUsd of this pre-0.17.1 job were rewritten with their corrected values (`scripts/migrate-usage-0171.mjs`) */
  usageCorrected?: boolean;
  /** BRA data version this job froze when it completed (a follow-up's first run may also freeze the baseline on the job before it) */
  braVersion?: BraVersionSummary;
  /** BRA Planner plan whose row started this job (absent on jobs started otherwise); for a `plan` job, the plan itself */
  planId?: string | null;
  /** Hypothesis mode: the scope (S1, S2, …) this job added to the project (absent when it added none) */
  hypothesisScopeId?: string;
  /**
   * draft / replan (type === plan); answer / resolve: the Orchestrator's AI job for one row of an autonomous plan
   * (`planRowId`)
   */
  planJobKind?: "draft" | "replan" | "answer" | "resolve" | "chat";
  /** answer / resolve: the plan row the job is for */
  planRowId?: string;
  /**
   * canon-review: assist (absent) = findings for a human reviewer; decide = the reviewer's decision for an autonomous
   * plan (自律実行), which the plan runner applies to the pull request
   */
  reviewKind?: "assist" | "decide";
  /** Who wrote `pendingAnswer`: the user, or the Orchestrator's AI of an autonomous plan (auto) */
  pendingAnswerSource?: "user" | "auto" | null;
}

export type MessageRole = "user" | "agent" | "system";

export type MessageType =
  | "prompt" // user prompt (initial / followup / answer)
  | "agent_message"
  | "reasoning"
  | "command"
  | "file_change"
  | "web_search"
  | "todo"
  | "question"
  | "status"
  | "error"
  | "artifact";

export interface MessageRecord {
  projectId: string;
  /** Owner of the project (set since v0.7; older messages are attributed through their job) */
  userId?: string;
  /** Sort key: `${isoTimestamp}#${seq}` */
  sk: string;
  messageId: string;
  jobId: string;
  role: MessageRole;
  type: MessageType;
  content: string;
  step: WorkflowStep | null;
  /** Arbitrary structured payload (e.g. file paths, exit code, artifacts) */
  meta?: Record<string, unknown>;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Job queue message (SQS)
// ---------------------------------------------------------------------------

export type RunMode = "initial" | "resume" | "followup" | "retry" | "article" | "canon-review" | "plan";

/** Run modes whose job belongs to no project (`projectId` is a Canon or plan ID): no chat messages, no project status. */
export const isProjectlessMode = (mode: RunMode | JobType): boolean => mode === "canon-review" || mode === "plan";

export interface RunJobMessage {
  version: 1;
  userId: string;
  projectId: string;
  jobId: string;
  mode: RunMode;
}

// ---------------------------------------------------------------------------
// Graph JSON (HCD / FRG)
// ---------------------------------------------------------------------------

export type RoiClass = "roi" | "noROI_input" | "noROI_output" | "noROI_both" | "unknown";
export type EdgeSign = "excitatory" | "inhibitory" | "modulatory" | "unknown";

export interface HcdNode {
  id: string; // Circuit ID without prefix
  /** Short name drawn in the graph: the label from Names (CoBRAC-v1-2, 2026-12-11), else the Circuit ID */
  label: string;
  /** UC Descriptor of an older project (CoBRAC-v1-1; none before the naming convention, none from 2026-12-11 when the Circuit ID is the descriptor) */
  ucDescriptor?: string;
  names: string;
  sourceOfId: string;
  transmitter: string;
  modulationType: string;
  comments: string;
  roiClass: RoiClass;
  // function-related (from FRG.csv U.* rows)
  interfaceText: string;
  outputSemantics: string;
  requirement: string;
  requirementRealization: string;
  capability: string;
  mechanism: string;
  implementation: string;
  projectedCircuits: string[];
  /** Hypothesis mode: the UC's hypothesis (graphHypothesis.ts); absent on evidence and on graphs of other projects */
  hypothesis?: import("./graphHypothesis.js").GraphHypothesis;
}

export interface HcdEdge {
  id: string;
  source: string;
  target: string;
  comments: string;
  referenceId: string;
  taxon: string;
  measurementMethod: string;
  pointersOnLiterature: string;
  pointersOnFigure: string;
  /** Output semantics of the sender circuit (edge label) */
  outputSemantics: string;
  /** Physiological sign, filled by buildGraphs() from comments + sender transmitter */
  sign?: EdgeSign;
  /** Hypothesis mode: the hypotheses among the connection's records (graphHypothesis.ts) */
  hypothesis?: import("./graphHypothesis.js").GraphHypothesis;
}

/** Collection Circuit (Circuits.csv row with Uniform = FALSE other than the ROI row); not a node of the graph */
export interface HcdCollection {
  id: string;
  /** Short name for people (see HcdNode.label) */
  label: string;
  names: string;
  ucDescriptor?: string;
  sourceOfId: string;
  comments: string;
  /** Direct members as written (UCs and Collections) */
  subCircuits: string[];
  /** Node IDs under it, nested Collections expanded */
  members: string[];
}

/**
 * A motif of 3-4 ROI-internal UCs that pairs cannot express (motifs.ts), for highlighting on the HCD graph. Its edges
 * are every connection among `ucs`.
 */
export interface HcdMotif {
  /** `M1`, `M2`, … as in the candidates the FRG phase was given */
  id: string;
  kind: "loop" | "feedforward";
  /** Cycle order for a loop, source → middle → sink for a feedforward triangle */
  ucs: string[];
  /** FRG GNs whose UC subnodes are exactly these UCs */
  gns: string[];
}

export interface HcdGraph {
  kind: "hcd";
  projectId: string;
  generatedAt: string;
  nodes: HcdNode[];
  edges: HcdEdge[];
  /** Absent in graphs built before Collections existed */
  collections?: HcdCollection[];
  /** Absent in graphs built before motifs were computed */
  motifs?: HcdMotif[];
  references: { referenceId: string; doi: string }[];
}

export type FrgNodeKind = "tlf" | "gn" | "uc";

export interface FrgNode {
  id: string; // full ID incl. prefix (R.xxx / U.xxx)
  label: string;
  kind: FrgNodeKind;
  level: number;
  subnodes: string[];
  parents: string[];
  comments: string;
  requirement: string;
  requirementRealization: string;
  capability: string;
  mechanism: string;
  implementation: string;
  outputSemantics: string;
  /** Circuit ID for UC nodes */
  circuitId: string | null;
  /** Hypothesis mode: IDs of the hypotheses a GN depends on (`H2`, `H5`); absent when it depends on none */
  hypotheses?: string[];
}

export interface FrgEdge {
  id: string;
  source: string;
  target: string;
}

export interface FrgGraph {
  kind: "frg";
  projectId: string;
  generatedAt: string;
  nodes: FrgNode[];
  edges: FrgEdge[];
}

// ---------------------------------------------------------------------------
// API DTOs
// ---------------------------------------------------------------------------

/**
 * The name starts as the provisional proposal from ROI/TLF and is replaced by the agent's name; the contributor is the
 * account's contributor name. Both can be changed later (rename on the project page, Settings).
 */
export interface CreateProjectRequest {
  /** Team workspace of the new project (absent / null: personal) */
  teamId?: string | null;
  /** Canon of the new project (absent: the user's default Canon, or none) */
  canon?: import("./canon.js").CreateProjectCanon;
  roi: string;
  tlf: string;
  /** Files uploaded beforehand with POST /uploads, in display order */
  attachments?: { uploadId: string; name: string }[];
  /** Reference URLs (http/https) */
  urls?: string[];
  model?: string | null;
  reasoningEffort?: ReasoningEffort | null;
  /** Research mode (default true); follow-ups and retries of the project inherit it */
  researchMode?: boolean;
  /** Web UI language; the agent's chat replies use it */
  locale?: UiLocale | null;
  /** "Allow hypotheses": hypothesis mode with scope S1 on the whole HCD (absent / null: literature-supported only) */
  hypothesis?: import("./hypothesisInput.js").HypothesisCreateRequest | null;
}

export interface CreateUploadRequest {
  name: string;
  size: number;
}

/** Presigned POST: send `fields` plus the file (last) as multipart/form-data to `url`. */
export interface CreateUploadResponse {
  uploadId: string;
  url: string;
  fields: Record<string, string>;
  contentType: string;
  maxBytes: number;
  expiresIn: number;
}

export interface UpdateProjectRequest {
  name?: string;
}

/** PUT /projects/:id/archive and PUT /plans/:id/archive */
export interface ArchiveRequest {
  archived: boolean;
}

export interface UpdateProjectResponse {
  project: ProjectRecord;
  /** Other projects of the same user with the same name (case-insensitive) */
  duplicates: { projectId: string; name: string }[];
}

export interface DeleteProjectResponse {
  projectId: string;
  deletedAt: string;
}

export interface AnswerRequest {
  answer: string;
  locale?: UiLocale | null;
}

export interface FollowupRequest {
  instruction: string;
  locale?: UiLocale | null;
  /** "Allow hypotheses with this instruction": a new hypothesis scope for this follow-up (absent / null: none) */
  hypothesis?: import("./hypothesisInput.js").HypothesisFollowupRequest | null;
}

export interface RetryRequest {
  locale?: UiLocale | null;
}

export interface ArtifactInfo {
  key: string; // relative path under project prefix, e.g. output/X.bra.xlsx
  name: string;
  size: number;
  lastModified: string;
  /** `doc` = the free-text markdown at the workspace root (report.md, decision_log.md) */
  category: "output" | "csv" | "hcd" | "frg" | "graph" | "doc" | "article" | "attachment" | "other";
}

export interface CreateArticleRequest {
  locale: UiLocale;
  /** Model for the article (absent / null: the project's model) */
  model?: string | null;
}

export interface ListArticlesResponse {
  items: (ArticleMeta & { key: string; size: number; lastModified: string; stale: boolean })[];
}

export interface ListProjectsResponse {
  items: ProjectRecord[];
  nextCursor: string | null;
}

export interface ListMessagesResponse {
  items: MessageRecord[];
  nextCursor: string | null;
}

// ---------------------------------------------------------------------------
// Graph view customisation (stored as graph/{kind}.layout.json)
// ---------------------------------------------------------------------------

export type EdgeLineType = "bezier" | "straight" | "smoothstep" | "orthogonal" | "polyline";
export const EDGE_LINE_TYPES: EdgeLineType[] = ["bezier", "straight", "smoothstep", "orthogonal", "polyline"];
export const EDGE_LINE_TYPE_LABEL: Record<EdgeLineType, string> = {
  bezier: "曲線",
  straight: "直線",
  smoothstep: "直角（自動）",
  orthogonal: "直角（折れ点を編集）",
  polyline: "折れ線（折れ点を編集）",
};

export type ArrowHead = "none" | "arrow" | "arrowOpen" | "square" | "circle" | "diamond" | "bar";
export const ARROW_HEADS: ArrowHead[] = ["none", "arrow", "arrowOpen", "square", "circle", "diamond", "bar"];
export const ARROW_HEAD_LABEL: Record<ArrowHead, string> = {
  none: "なし",
  arrow: "矢印",
  arrowOpen: "矢印（開）",
  square: "四角",
  circle: "丸",
  diamond: "ひし形",
  bar: "バー",
};

/** Per-edge visual overrides. Every field is optional; missing fields fall back to the default for the edge kind. */
export interface EdgeStyle {
  lineType?: EdgeLineType;
  color?: string;
  /** stroke width in px (1–8) */
  width?: number;
  dashed?: boolean;
  markerStart?: ArrowHead;
  markerEnd?: ArrowHead;
  /** Bend points in flow coordinates (used by orthogonal / polyline) */
  waypoints?: { x: number; y: number }[];
  /** Handle ids ("top-0.5", "right-0.2", …) the edge is attached to; null/undefined = automatic */
  sourceHandle?: string | null;
  targetHandle?: string | null;
  showLabel?: boolean;
  /** rounded corners for orthogonal/polyline */
  rounded?: boolean;
}

/** Per-node visual overrides */
export interface NodeStyle {
  width?: number;
  height?: number;
  color?: string;
  border?: string;
}

/** User arrangement of a graph view: positions, sizes/colours and edge styles, keyed by node / edge id. */
/** POST /projects/:id/artifacts/braes */
export interface BraesBundleRequest {
  braesProjectId: string;
  locale?: string;
}

export interface BraesBundleResponse {
  url: string;
  expiresIn: number;
  braesProjectId: string;
}

export interface GraphLayout {
  positions: Record<string, { x: number; y: number }>;
  nodes?: Record<string, NodeStyle>;
  edges?: Record<string, EdgeStyle>;
  updatedAt: string | null;
}

export interface UsageSummary {
  totals: TokenUsage;
  /** Sum of priced projects; null when nothing is priced */
  costUsd: number | null;
  byModel: { model: string; usage: TokenUsage; costUsd: number | null; jobs: number }[];
  /** Deleted projects stay in the totals (their cost was spent) and are flagged here */
  byProject: { projectId: string; name?: string; usage: TokenUsage; costUsd: number | null; models: string[]; deleted?: boolean }[];
}

// WebSocket payloads -----------------------------------------------------------

export type WsServerEvent =
  | { type: "message"; projectId: string; message: MessageRecord }
  | { type: "project"; projectId: string; project: ProjectRecord }
  | { type: "subscribed"; projectId: string }
  | { type: "error"; message: string };

export type WsClientEvent =
  | { action: "subscribe"; projectId: string }
  | { action: "unsubscribe"; projectId: string }
  | { action: "ping" };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Legacy free-text question marker; kept for threads started before structured turn output. */
export const QUESTION_REGEX = /\[QUESTION\]([\s\S]*?)\[\/QUESTION\]/;

export const WORKFLOW_TIMEOUT_MS = 6 * 60 * 60 * 1000; // 6 hours
export const WAITING_INPUT_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const HEARTBEAT_STALE_MS = 15 * 60 * 1000; // 15 minutes
