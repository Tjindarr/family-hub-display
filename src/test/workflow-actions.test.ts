// GitHub prints a deprecation annotation on every run when an action is pinned to a
// major that still declares the Node 20 runtime, so every action here must be on a
// major that runs on Node 24.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

const workflow = readFileSync(".github/workflows/docker-publish.yml", "utf8");

const NODE20_MAJORS: Record<string, string[]> = {
  "actions/checkout": ["v1", "v2", "v3", "v4"],
  "docker/build-push-action": ["v1", "v2", "v3", "v4", "v5", "v6"],
  "docker/metadata-action": ["v1", "v2", "v3", "v4", "v5"],
  "docker/setup-buildx-action": ["v1", "v2", "v3"],
  "docker/login-action": ["v1", "v2", "v3"],
  "oven-sh/setup-bun": ["v1"],
};

describe("GitHub Actions runtimes", () => {
  const used = [...workflow.matchAll(/uses:\s*([^\s@]+)@([^\s#]+)/g)].map((m) => ({ repo: m[1], ref: m[2] }));

  it("pins every action to a major that runs on Node 24", () => {
    expect(used.length).toBeGreaterThan(0);
    for (const { repo, ref } of used) {
      const stale = NODE20_MAJORS[repo];
      if (!stale) continue;
      expect(stale, `${repo}@${ref} still targets Node 20`).not.toContain(ref);
    }
  });
});
