import { useQuery } from "@tanstack/react-query";

export type Role = "owner" | "parent" | "kid" | "display";
export interface Actor { role: Role; id: string; name: string; kidId?: string; mustChangePassword?: boolean }
export interface SessionInfo { enabled: boolean; misconfigured: boolean; actor: Actor | null }
export interface AccessParent { id: string; name: string; username: string; mustChangePassword: boolean }
export interface AccessEntry { id: string; name: string; label?: string; createdAt: number; lastUsedAt: number; current: boolean }
export interface AccessDevice extends AccessEntry { type: "kid" | "display"; kidId?: string }
export interface AccessSession extends AccessEntry { role: Role }
export interface AccessOverview { devices: AccessDevice[]; parents?: AccessParent[]; sessions?: AccessSession[] }

export const SESSION_KEY = ["access-session"];
export const OVERVIEW_KEY = ["access-overview"];
const OPEN: SessionInfo = { enabled: false, misconfigured: false, actor: null };

/** Who this browser is, according to the container. A server without access protection answers "open". */
export async function fetchSession(): Promise<SessionInfo> {
  const res = await fetch("/api/auth/session");
  if (!res.ok || !(res.headers.get("content-type") || "").includes("application/json")) return OPEN;
  const body = await res.json();
  return { enabled: !!body.enabled, misconfigured: !!body.misconfigured, actor: body.actor || null };
}

export function useSession() {
  return useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 60_000, retry: 1 });
}

/** Settings and layout editing belong to the owner once access protection is on. */
export function canManageSettings(session: SessionInfo | undefined): boolean {
  return !session || !session.enabled || session.actor?.role === "owner";
}

/** Which roles may open a page; the container enforces the same split on every request. */
export function canOpen(session: SessionInfo, roles: Role[]): boolean {
  return !session.enabled || (!!session.actor && roles.includes(session.actor.role));
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/auth${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

export const accessApi = {
  login: (username: string, password: string) => call<{ actor: Actor }>("POST", "/login", { username, password }),
  link: (code: string) => call<{ actor: Actor }>("POST", "/link", { code }),
  logout: () => call<unknown>("POST", "/logout", {}),
  changePassword: (current: string, next: string) => call<unknown>("POST", "/password", { current, next }),
  overview: () => call<AccessOverview>("GET", "/access"),
  addParent: (name: string, username: string) => call<{ parent: AccessParent; password: string }>("POST", "/parents", { name, username }),
  resetParent: (id: string) => call<{ parent: AccessParent; password: string }>("POST", `/parents/${id}/reset`, {}),
  removeParent: (id: string) => call<unknown>("DELETE", `/parents/${id}`),
  createCode: (type: "kid" | "display", name: string, kidId?: string) => call<{ code: string; expiresAt: number }>("POST", "/codes", { type, name, kidId }),
  renameDevice: (id: string, name: string) => call<unknown>("PUT", `/sessions/${id}`, { name }),
  revoke: (id: string) => call<unknown>("DELETE", `/sessions/${id}`),
};
