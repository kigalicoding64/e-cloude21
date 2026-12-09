import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { KERO_MODELS, NVIDIA_BASE_URL, modelCapability, keroBranding, type KeroAlias } from "@/lib/kero";

type InventoryRow = { id: string; provider: string; capability: string; branding: { alias: string; rank: number }[] };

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
    if (!key) return { configured: false, total: 0, aliases: [] as { alias: string; live: string[] }[], models: [] as InventoryRow[], error: null as string | null };
    let ids: string[] = [];
    const owners: Record<string, string> = {};
    try {
      const r = await fetch(`${NVIDIA_BASE_URL}/models`, { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) {
        console.error("NVIDIA models", r.status);
        return { configured: true, total: 0, aliases: [], models: [], error: "NVIDIA refused the key or is unavailable." };
      }
      const j = (await r.json()) as { data?: { id?: string; owned_by?: string }[] };
      for (const m of j.data ?? []) if (m.id) { ids.push(m.id); owners[m.id] = m.owned_by ?? m.id.split("/")[0]; }
      ids.sort();
    } catch (e) {
      console.error(e);
      return { configured: true, total: 0, aliases: [], models: [], error: "Could not reach NVIDIA." };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("app_settings").upsert({ key: "kero_models", value: { available: ids, synced_at: new Date().toISOString() }, updated_at: new Date().toISOString() });
    const aliases = (Object.keys(KERO_MODELS) as KeroAlias[]).map((alias) => ({
      alias, live: KERO_MODELS[alias].candidates.filter((c) => ids.includes(c)),
    }));
    const models: InventoryRow[] = ids.map((id) => ({ id, provider: owners[id] ?? "", capability: modelCapability(id), branding: keroBranding(id) }));
    return { configured: true, total: ids.length, aliases, models, error: null };
  });
