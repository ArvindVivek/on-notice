// What every test gets for `@forge/llm` (vitest.config.ts aliases it here). The real module throws
// "Forge runtime not found" at import, and the kit barrel (src/kit/index.ts) imports it, so anything
// that loads src/runtime.ts or src/index.ts would crash without this. Calls go to the kit's fakeLlm
// (./llm). Not part of the kit's fakes: written for this app, as StillTrue did.
import { llmModule } from './llm';

const m = llmModule();

export const chat = m.chat;
export const list = m.list;
export const stream = m.stream;
