import { z } from "zod";

// Same setup as packages/radar/src/zod.ts: no JIT probe, so a strict CSP stays quiet. Import `z` from here only.
z.config({ jitless: true });

export { z };
