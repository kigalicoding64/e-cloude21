import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Film } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { getStreamtapeAdmin, setStreamtapeEnabled } from "@/lib/streamtape.functions";

export function StreamtapeCard() {
  const qc = useQueryClient();
  const getFn = useServerFn(getStreamtapeAdmin);
  const setFn = useServerFn(setStreamtapeEnabled);
  const q = useQuery({ queryKey: ["streamtape-admin"], queryFn: () => getFn() });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setFn({ data: { enabled } }),
    onSuccess: (_r, enabled) => {
      toast.success(enabled ? "Videos will now go to Streamtape" : "Videos will stay in main storage");
      qc.invalidateQueries({ queryKey: ["streamtape-admin"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const d = q.data;
  const active = !!d?.configured && !!d?.enabled;

  return (
    <Card className="mt-6 p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <div className="flex min-w-0 gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Film className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">Video storage (Streamtape)</h2>
            <p className="text-sm text-muted-foreground">
              When on, new video uploads (.mp4, .mkv, .mov, .webm…) are stored on Streamtape. Other files stay in main storage. Users still see and open everything here.
            </p>
          </div>
        </div>
        <Switch
          aria-label="Use Streamtape for videos"
          checked={!!d?.enabled}
          disabled={!d?.configured || toggle.isPending || q.isLoading}
          onCheckedChange={(v) => toggle.mutate(v)}
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        {q.isLoading ? (
          <span className="text-muted-foreground">Checking…</span>
        ) : q.isError ? (
          <span className="text-destructive">{(q.error as Error).message}</span>
        ) : (
          <>
            <Badge variant={active ? "default" : "secondary"}>{active ? "Active" : "Off"}</Badge>
            <Badge variant={d?.configured ? "default" : "outline"}>{d?.configured ? "Credentials set" : "Credentials missing"}</Badge>
            {d?.check && (
              <span className={d.check.ok ? "text-primary" : "text-destructive"}>{d.check.message}</span>
            )}
          </>
        )}
      </div>
      {!!d && !d.configured && (
        <p className="mt-3 text-sm text-muted-foreground">
          Add the secrets {d.missing.join(" and ")} (from your Streamtape account → API settings) in the project's secret settings, then return here to switch it on.
        </p>
      )}
    </Card>
  );
}
