import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { KERO_MODELS, NVIDIA_BASE_URL, type KeroAlias } from "@/lib/kero";

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (!data) throw new Error("Admins only");
}

// Admin: ask NVIDIA which models this key can use, save the list, report per-alias availability.
export const syncKeroModels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const key = process.env["NVIDIA_API_KEY"];
    if (!key) return { configured: false, total: 0, aliases: [] as { alias: string; live: string[] }[], error: null as string | null };
    let ids: string[] = [];
    try {
      const r = await fetch(`${NVIDIA_BASE_URL}/models`, { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) {
        console.error("NVIDIA models", r.status);
        return { configured: true, total: 0, aliases: [], error: "NVIDIA refused the key or is unavailable." };
      }
      const j = (await r.json()) as { data?: { id?: string }[] };
      ids = (j.data ?? []).map((m) => m.id ?? "").filter(Boolean);
    } catch (e) {
      console.error(e);
      return { configured: true, total: 0, aliases: [], error: "Could not reach NVIDIA." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("app_settings").upsert({ key: "kero_models", value: { available: ids, synced_at: new Date().toISOString() }, updated_at: new Date().toISOString() });
    const aliases = (Object.keys(KERO_MODELS) as KeroAlias[]).map((alias) => ({
      alias, live: KERO_MODELS[alias].candidates.filter((c) => ids.includes(c)),
    }));
    return { configured: true, total: ids.length, aliases, error: null };
  });
