import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HardDrive } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { getObjectStorageAdmin, setObjectStorageEnabled } from "@/lib/object-storage.functions";

export function ObjectStorageCard() {
  const qc = useQueryClient();
  const getFn = useServerFn(getObjectStorageAdmin);
  const setFn = useServerFn(setObjectStorageEnabled);
  const q = useQuery({ queryKey: ["object-storage-admin"], queryFn: () => getFn() });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setFn({ data: { enabled } }),
    onSuccess: (_r, enabled) => {
      toast.success(enabled ? "New non-video uploads now go to your bucket" : "New uploads stay in main storage");
      qc.invalidateQueries({ queryKey: ["object-storage-admin"] });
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
            <HardDrive className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">File storage (Cloudflare R2 / S3)</h2>
            <p className="text-sm text-muted-foreground">
              When on, new uploads from the Files page (except videos sent to Streamtape) are stored in your R2 or S3 bucket. Users still see and open everything here. Existing files stay where they are.
            </p>
          </div>
        </div>
        <Switch
          aria-label="Use R2 or S3 for new uploads"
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
          Add the secrets {d.missing.join(" and ")} (R2: dashboard → R2 → Manage API tokens; endpoint looks like https://ACCOUNT_ID.r2.cloudflarestorage.com) in the project's secret settings, then return here to switch it on.
        </p>
      )}
    </Card>
  );
}
