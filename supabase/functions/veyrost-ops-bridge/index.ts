import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createOpsBridgeHandler } from "./ops-core.ts";

Deno.serve(createOpsBridgeHandler({
  env: { get: (name: string) => Deno.env.get(name) },
}));
