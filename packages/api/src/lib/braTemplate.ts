import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { BRA_TEMPLATE_FILE } from "@cobrac/shared";
import { env } from "../env.js";

let cached: Promise<Uint8Array> | null = null;

/** Template-v2-3.bra.xlsx: BRA_TEMPLATE_PATH, else next to the Lambda handler (copied there by the CDK bundling). */
export function loadBraTemplate(): Promise<Uint8Array> {
  cached ??= readFile(env.braTemplatePath || join(process.env.LAMBDA_TASK_ROOT ?? process.cwd(), BRA_TEMPLATE_FILE)).catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}

/** Style files of WBAI's BRA data paper template, kept unchanged next to the paper (`data-paper/` beside the handler). */
export const DATA_PAPER_ASSETS = ["iswba.sty", "iswba.bst"] as const;

let paperAssets: Promise<Record<string, Uint8Array>> | null = null;

export function loadDataPaperAssets(): Promise<Record<string, Uint8Array>> {
  const dir = env.dataPaperDir || join(process.env.LAMBDA_TASK_ROOT ?? process.cwd(), "data-paper");
  paperAssets ??= Promise.all(DATA_PAPER_ASSETS.map(async (f) => [f, new Uint8Array(await readFile(join(dir, f)))] as const))
    .then(Object.fromEntries)
    .catch((e) => {
      paperAssets = null;
      throw e;
    });
  return paperAssets;
}
