import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getRecoveryEmail, setRecoveryEmail } from "@/lib/recovery.functions";

export function RecoveryEmailPanel() {
  const qc = useQueryClient();
  const getFn = useServerFn(getRecoveryEmail);
  const setFn = useServerFn(setRecoveryEmail);
  const q = useQuery({ queryKey: ["recovery-email"], queryFn: () => getFn() });
  const [email, setEmail] = useState("");
  useEffect(() => { setEmail(q.data?.recovery_email ?? ""); }, [q.data?.recovery_email]);

  const save = useMutation({
    mutationFn: (value: string | null) => setFn({ data: { email: value } }),
    onSuccess: (_r, value) => {
      toast.success(value ? "Recovery email saved" : "Recovery email removed");
      qc.invalidateQueries({ queryKey: ["recovery-email"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const current = q.data?.recovery_email ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recovery email</CardTitle>
        <CardDescription>
          A second email you control, used to help you get back in if you lose access. It must differ from your sign-in email.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          Current: <span className="font-medium">{q.isLoading ? "Loading…" : current ?? "Not set"}</span>
        </p>
        <form
          className="space-y-2"
          onSubmit={(e) => { e.preventDefault(); save.mutate(email.trim() || null); }}
        >
          <Label htmlFor="recovery-email">Recovery email address</Label>
          <Input id="recovery-email" type="email" maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="backup@example.com" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending || !email.trim()}>Save</Button>
            {current && (
              <Button type="button" variant="outline" disabled={save.isPending} onClick={() => save.mutate(null)}>Remove</Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
