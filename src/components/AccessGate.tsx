import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { accessApi, canOpen, SESSION_KEY, useSession, type Actor, type Role } from "@/lib/access";

const PAGES: { path: string; label: string; roles: Role[] }[] = [
  { path: "/", label: "Dashboard", roles: ["owner", "parent", "display"] },
  { path: "/mobile", label: "Mobile dashboard", roles: ["owner", "parent", "display"] },
  { path: "/parent", label: "Parent page", roles: ["owner", "parent"] },
  { path: "/kids", label: "Kids page", roles: ["owner", "parent", "kid"] },
];

function Shell({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 space-y-5">
        <div className="flex items-center gap-3">
          <Icon icon={icon} aria-hidden="true" className="h-8 w-8 shrink-0 text-primary" />
          <h1 className="text-xl font-semibold leading-tight">{title}</h1>
        </div>
        {children}
      </div>
    </main>
  );
}

function useSubmit(action: () => Promise<unknown>) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function SignIn({ preferCode }: { preferCode: boolean }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const login = useSubmit(() => accessApi.login(username, password));
  const link = useSubmit(() => accessApi.link(code));
  return (
    <Shell icon="mdi:shield-home" title="HomeDash">
      <Tabs defaultValue={preferCode ? "code" : "password"}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="password">Sign in</TabsTrigger>
          <TabsTrigger value="code">Link this device</TabsTrigger>
        </TabsList>
        <TabsContent value="password">
          <form onSubmit={login.submit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="access-name">Name</Label>
              <Input id="access-name" autoComplete="username" autoCapitalize="none" placeholder="owner" value={username} onChange={(e) => setUsername(e.target.value)} required />
              <p className="text-xs text-muted-foreground">The owner signs in as “owner”; parents use the name the owner gave them.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="access-password">Password</Label>
              <Input id="access-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            {login.error && <p role="alert" className="text-sm text-destructive">{login.error}</p>}
            <Button type="submit" className="w-full" disabled={login.busy}>{login.busy ? "Signing in…" : "Sign in"}</Button>
          </form>
        </TabsContent>
        <TabsContent value="code">
          <form onSubmit={link.submit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="access-code">Link code</Label>
              <Input id="access-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD2345" maxLength={12}
                className="font-mono text-lg tracking-widest uppercase" value={code} onChange={(e) => setCode(e.target.value)} required />
              <p className="text-xs text-muted-foreground">Ask a parent for a code. It works once, within 10 minutes, and keeps this device linked until a parent removes it.</p>
            </div>
            {link.error && <p role="alert" className="text-sm text-destructive">{link.error}</p>}
            <Button type="submit" className="w-full" disabled={link.busy}>{link.busy ? "Linking…" : "Link this device"}</Button>
          </form>
        </TabsContent>
      </Tabs>
    </Shell>
  );
}

export function SignOutButton({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  return (
    <Button variant="outline" className={className} onClick={async () => {
      await accessApi.logout().catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    }}>
      <Icon icon="mdi:logout" className="mr-2 h-4 w-4" />Sign out
    </Button>
  );
}

export function ChangePasswordForm({ first = false }: { first?: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const change = useSubmit(async () => {
    await accessApi.changePassword(current, next);
    setCurrent(""); setNext(""); setDone(true);
  });
  return (
    <form onSubmit={(e) => { setDone(false); change.submit(e); }} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="access-current">{first ? "Starting password" : "Current password"}</Label>
        <Input id="access-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="access-next">New password</Label>
        <Input id="access-next" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
        <p className="text-xs text-muted-foreground">At least 8 characters. Your other devices are signed out.</p>
      </div>
      {change.error && <p role="alert" className="text-sm text-destructive">{change.error}</p>}
      {done && <p role="status" className="text-sm text-primary">Password changed.</p>}
      <Button type="submit" className="w-full" disabled={change.busy}>{change.busy ? "Saving…" : "Save password"}</Button>
    </form>
  );
}

function describe(actor: Actor) {
  if (actor.role === "kid") return `This device is linked as a kid device (${actor.name}).`;
  if (actor.role === "display") return `This device is linked as a wall display (${actor.name}).`;
  return `You are signed in as ${actor.name}.`;
}

function NoAccess({ actor }: { actor: Actor }) {
  const pages = PAGES.filter((p) => p.roles.includes(actor.role));
  return (
    <Shell icon="mdi:lock-outline" title="Not available on this device">
      <p className="text-sm text-muted-foreground">{describe(actor)} It can open:</p>
      <div className="flex flex-col gap-2">
        {pages.map((p) => <Button key={p.path} asChild variant="secondary"><Link to={p.path}>{p.label}</Link></Button>)}
      </div>
      {(actor.role === "owner" || actor.role === "parent") && <SignOutButton className="w-full" />}
    </Shell>
  );
}

/** Shows a page only to the roles allowed to open it; the container enforces the same rules on every request. */
export default function AccessGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const session = useSession();
  const location = useLocation();
  if (session.isLoading) return <div className="min-h-screen bg-background" aria-busy="true" />;
  const info = session.data;
  if (!info || !info.enabled) return <>{children}</>;
  if (info.misconfigured) return (
    <Shell icon="mdi:shield-alert-outline" title="Owner password is too short">
      <p className="text-sm text-muted-foreground">Set the container variable <code>HOMEDASH_OWNER_PASSWORD</code> to at least 12 characters and restart HomeDash. Nobody can sign in until then.</p>
    </Shell>
  );
  if (!info.actor) return <SignIn preferCode={location.pathname.startsWith("/kids")} />;
  if (info.actor.mustChangePassword) return (
    <Shell icon="mdi:key-change" title="Choose your own password">
      <p className="text-sm text-muted-foreground">Hi {info.actor.name}. Replace the starting password before you continue.</p>
      <ChangePasswordForm first />
    </Shell>
  );
  if (!canOpen(info, roles)) return <NoAccess actor={info.actor} />;
  return <>{children}</>;
}
