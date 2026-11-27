import { mkdirSync } from "node:fs";
import { join } from "node:path";

// Workaround for Hutch 0.30.0 on Windows:
// Compress-Archive requires the destination `artifacts/` directory to exist before
// packaging the self-extracting installer zip.
mkdirSync(join(process.cwd(), "artifacts"), { recursive: true });

