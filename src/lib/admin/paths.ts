import path from "node:path";
import { appRoot } from "../../../db/env.mjs";

export const APP_ROOT = appRoot();
export const DATA_DIR = path.join(APP_ROOT, ".admin-data");
