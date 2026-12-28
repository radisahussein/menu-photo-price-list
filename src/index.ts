import type { Env } from "./env";
import { createHandler } from "./handler";

const handle = createHandler();

export default {
  fetch: (req: Request, env: Env) => handle(req, env),
} satisfies ExportedHandler<Env>;
