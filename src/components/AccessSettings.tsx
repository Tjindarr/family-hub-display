import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SignOutButton } from "@/components/AccessGate";
import { accessApi, OVERVIEW_KEY, useSession, type AccessOverview } from "@/lib/access";
import { choresApi } from "@/lib/chores-api";

interface KidOption { id: string; name: string }

const when = (time: number) => new Date(time).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });

function Section({ icon, title, hint, children }: { icon: string; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-muted/10 p-3 sm:p-4 min-w-0">
      <div className="flex items-start gap-3">
        <Icon icon={icon} aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** A secret the container shows exactly once: a starting password or a link code. */
function OneTime({ title, value, note, onDismiss }: { title: string; value: string; note: string; onDismiss: () => void }) {
  return (
    <div role="status" className="rounded-lg border border-primary/50 bg-primary/10 p-3 space-y-2">
      <p className="text-xs font-medium text-foreground">{title}</p>
      <p className="font-mono text-xl tracking-widest text-foreground break-all select-all">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
      <Button size="sm" variant="outline" onClick={onDismiss}>Done</Button>
    </div>
  );
}

function useOverview() {
  const queryClient = useQueryClient();
  const overview = useQuery<AccessOverview>({ queryKey: OVERVIEW_KEY, queryFn: accessApi.overview, retry: false });
  const [error, setError] = useState("");
  const run = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onMutate: () => setError(""),
    onError: (e: Error) => setError(e.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY }),
  });
  return { overview, error, run };
}

/** Linked devices and the one-time code that links a new one. Parents manage kid devices; the owner also wall displays. */
export function DeviceManager({ kids, allowDisplay }: { kids: KidOption[]; allowDisplay: boolean }) {
  const { overview, error, run } = useOverview();
  const [type, setType] = useState<"kid" | "display">("kid");
  const [kidId, setKidId] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const kidName = (id?: string) => kids.find((k) => k.id === id)?.name || "Removed child";
  const devices = overview.data?.devices || [];
  const create = () => run.mutate(async () => {
    setCode(await accessApi.createCode(type, name.trim() || (type === "kid" ? `${kidName(kidId)}'s device` : "Wall display"), type === "kid" ? kidId : undefined));
    setName("");
  });
  return (
    <div className="space-y-3 min-w-0">
      {overview.error && <p role="alert" className="text-xs text-destructive">{overview.error.message}</p>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {devices.length === 0 && !overview.isLoading && <p className="text-xs text-muted-foreground">No devices are linked yet.</p>}
      <ul className="space-y-2">
        {devices.map((device) => (
          <li key={device.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/20 p-2">
            <Icon icon={device.type === "kid" ? "mdi:cellphone" : "mdi:monitor"} aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1 basis-40">
              <Input aria-label={`Name of ${device.name}`} defaultValue={device.name} maxLength={60} className="h-8 bg-transparent"
                onBlur={(e) => { const next = e.target.value.trim(); if (next && next !== device.name) run.mutate(() => accessApi.renameDevice(device.id, next)); }} />
              <p className="mt-1 text-xs text-muted-foreground break-words">
                {device.type === "kid" ? `Kid device · ${kidName(device.kidId)}` : "Wall display"} · last used {when(device.lastUsedAt)}
              </p>
            </div>
            <Button size="sm" variant="outline" className="text-destructive" onClick={() => run.mutate(() => accessApi.revoke(device.id))}>Remove</Button>
          </li>
        ))}
      </ul>
      {code ? (
        <OneTime title="Enter this code on the device" value={code.code} onDismiss={() => setCode(null)}
          note={`Open HomeDash on the device, choose “Link this device” and type the code. It works once and expires at ${new Date(code.expiresAt).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}.`} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {allowDisplay && (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Device type</Label>
              <Select value={type} onValueChange={(v) => setType(v as "kid" | "display")}>
                <SelectTrigger aria-label="Device type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="kid">Kid device</SelectItem>
                  <SelectItem value="display">Wall display</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {type === "kid" && (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Child</Label>
              <Select value={kidId} onValueChange={setKidId}>
                <SelectTrigger aria-label="Child"><SelectValue placeholder={kids.length ? "Choose a child" : "Add a child first"} /></SelectTrigger>
                <SelectContent>{kids.map((k) => <SelectItem key={k.id} value={k.id}>{k.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="device-name" className="text-xs text-muted-foreground">Device name (optional)</Label>
            <Input id="device-name" value={name} maxLength={60} placeholder={type === "kid" ? "Alex's phone" : "Hallway display"} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button className="w-full" disabled={run.isPending || (type === "kid" && !kidId)} onClick={create}>
              <Icon icon="mdi:link-variant-plus" className="mr-2 h-4 w-4" />Create link code
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function People() {
  const { overview, error, run } = useOverview();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [issued, setIssued] = useState<{ name: string; username: string; password: string } | null>(null);
  const issue = (action: () => Promise<{ parent: { name: string; username: string }; password: string }>) => run.mutate(async () => {
    const result = await action();
    setIssued({ ...result.parent, password: result.password });
    setName(""); setUsername("");
  });
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <ul className="space-y-2">
        {(overview.data?.parents || []).map((parent) => (
          <li key={parent.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/20 p-2">
            <Icon icon="mdi:account-outline" aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm text-foreground break-words">{parent.name}</p>
              <p className="text-xs text-muted-foreground break-words">Signs in as “{parent.username}”{parent.mustChangePassword ? " · has not chosen a password yet" : ""}</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => issue(() => accessApi.resetParent(parent.id))}>Reset password</Button>
            <Button size="sm" variant="outline" className="text-destructive" onClick={() => run.mutate(() => accessApi.removeParent(parent.id))}>Remove</Button>
          </li>
        ))}
      </ul>
      {issued ? (
        <OneTime title={`Starting password for ${issued.name} (signs in as “${issued.username}”)`} value={issued.password} onDismiss={() => setIssued(null)}
          note="Shown only once. They must replace it with their own password the first time they sign in." />
      ) : (
        <form className="grid grid-cols-1 sm:grid-cols-3 gap-2" onSubmit={(e) => { e.preventDefault(); issue(() => accessApi.addParent(name, username)); }}>
          <div className="space-y-1">
            <Label htmlFor="parent-name" className="text-xs text-muted-foreground">Name</Label>
            <Input id="parent-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="parent-username" className="text-xs text-muted-foreground">Sign-in name</Label>
            <Input id="parent-username" value={username} autoCapitalize="none" maxLength={32} placeholder="anna" onChange={(e) => setUsername(e.target.value)} required />
          </div>
          <div className="flex items-end"><Button type="submit" className="w-full" disabled={run.isPending}>Add parent</Button></div>
        </form>
      )}
    </div>
  );
}

function Sessions() {
  const { overview, error, run } = useOverview();
  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <ul className="space-y-2">
        {(overview.data?.sessions || []).map((session) => (
          <li key={session.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/20 p-2">
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm text-foreground break-words">{session.name}{session.current ? " (this browser)" : ""}</p>
              <p className="text-xs text-muted-foreground break-words [overflow-wrap:anywhere]">Last used {when(session.lastUsedAt)} · {session.label || "Unknown browser"}</p>
            </div>
            {!session.current && <Button size="sm" variant="outline" onClick={() => run.mutate(() => accessApi.revoke(session.id))}>Sign out</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Settings → Access: who may open HomeDash and which devices are linked. Owner only. */
export default function AccessSettings() {
  const session = useSession();
  const kids = useQuery({ queryKey: ["access-kids"], queryFn: choresApi.getData, retry: false });
  if (!session.data?.enabled) return (
    <Section icon="mdi:shield-off-outline" title="Access protection is off" hint="Anyone who can reach this address can see and change everything.">
      <ol className="list-decimal pl-5 text-sm text-muted-foreground space-y-1">
        <li>In Unraid, edit the HomeDash container and add the variable <code className="text-foreground">HOMEDASH_OWNER_PASSWORD</code> with a password of at least 12 characters.</li>
        <li>Apply, then reload this page and sign in as <span className="text-foreground">owner</span>.</li>
        <li>Come back here to add parents and link kid devices and wall displays.</li>
      </ol>
      <p className="text-xs text-muted-foreground">Your chores, settings, photos and layouts stay as they are.</p>
    </Section>
  );
  return (
    <div className="space-y-4 min-w-0">
      <div>
        <h3 className="text-base font-semibold text-foreground">Access &amp; Security</h3>
        <p className="text-xs text-muted-foreground mt-1">Access protection is on. Changes here apply immediately.</p>
      </div>
      <Section icon="mdi:account-multiple-outline" title="Parents" hint="Parents manage chores and use the dashboards, without access to settings or connections.">
        <People />
      </Section>
      <Section icon="mdi:devices" title="Linked devices" hint="A kid device only acts as its own child. A wall display only shows the dashboard.">
        <DeviceManager kids={kids.data?.kids || []} allowDisplay />
      </Section>
      <Section icon="mdi:account-clock-outline" title="Signed-in browsers" hint="Sign out a phone or computer you no longer use.">
        <Sessions />
      </Section>
      <Section icon="mdi:key-outline" title="Owner password" hint="Change it by editing HOMEDASH_OWNER_PASSWORD on the container; every owner browser is then signed out.">
        <SignOutButton />
      </Section>
    </div>
  );
}
