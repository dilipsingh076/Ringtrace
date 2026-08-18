/**
 * Loads `.env.local` / `.env` into `process.env`.
 *
 * Next.js does this automatically for the app, but a standalone `tsx` script
 * does not. This lives in its own module and is imported *first* by the scripts
 * that need it: ES modules hoist all `import` statements above body code, so
 * calling `dotenv.config()` inline between imports would run too late to be
 * reliable. Import order between sibling modules *is* guaranteed, so a
 * side-effect module is the correct tool here.
 */

import path from "node:path";
import process from "node:process";

import { config as loadDotenv } from "dotenv";

// `.env.local` first — it wins on conflict, matching Next.js's precedence.
loadDotenv({ path: path.resolve(process.cwd(), ".env.local") });
loadDotenv({ path: path.resolve(process.cwd(), ".env") });
