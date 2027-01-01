// The container must be built only from the committed lockfile, with every server package tracked in package.json.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { builtinModules } from "module";

const dockerfile = readFileSync("Dockerfile", "utf8");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

describe("reproducible container build", () => {
  it("installs only from the frozen lockfile", () => {
    expect(dockerfile).toContain("COPY package.json bun.lock ./");
    expect(dockerfile).toContain("bun install --frozen-lockfile");
    expect(dockerfile).not.toMatch(/\b(npm|yarn|pnpm) (install|add|i)\b/);
    expect(dockerfile.match(/bun (install|add)/g)).toHaveLength(1);
  });

  it("pins every base image to an exact version", () => {
    const images = dockerfile.split("\n").filter((line) => line.startsWith("FROM ")).map((line) => line.split(" ")[1]);
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) expect(image).toMatch(/:\d+\.\d+\.\d+(-[a-z0-9.]+)?$/);
  });

  it("tracks every package the server loads in package.json", () => {
    const loaded = new Set<string>();
    for (const file of ["server.js", "mcp-server.cjs", "access.cjs"]) {
      for (const match of readFileSync(file, "utf8").matchAll(/require\("([^"]+)"\)/g)) {
        const name = match[1];
        if (name.startsWith(".") || builtinModules.includes(name.replace(/^node:/, ""))) continue;
        loaded.add(name.startsWith("@") ? name.split("/").slice(0, 2).join("/") : name.split("/")[0]);
      }
    }
    expect([...loaded].sort()).toEqual(["@modelcontextprotocol/sdk", "express", "web-push", "ws", "zod"]);
    for (const name of loaded) expect(pkg.dependencies[name], name).toBeTruthy();
  });
});
