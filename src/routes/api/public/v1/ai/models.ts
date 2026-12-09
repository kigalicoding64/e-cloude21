// OpenAI-compatible model discovery: lists only branded Kero ids, never upstream models.
import { createFileRoute } from "@tanstack/react-router";
import { authorize } from "@/lib/api-auth.server";
import { corsPreflight, withCors } from "@/lib/cors";
import { KERO_PUBLIC_IDS } from "@/lib/kero";

export const Route = createFileRoute("/api/public/v1/ai/models")({
  server: {
    handlers: {
      OPTIONS: async () => corsPreflight(),
      GET: async ({ request }) => {
        const auth = await authorize(request, "read");
        if (auth.error) return auth.error;
        const data = KERO_PUBLIC_IDS.map((id) => ({ id, object: "model", created: 1765238400, owned_by: "egreed" }));
        return withCors(Response.json({ object: "list", data }));
      },
    },
  },
});
