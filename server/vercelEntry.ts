// SPDX-License-Identifier: AGPL-3.0-only
// Entry of the Vercel Function, bundled by scripts/vercel-build.mjs into .vercel/output/functions/api/index.func.
import { createVercelHandler } from './vercelApp';

export default createVercelHandler(process.env);
