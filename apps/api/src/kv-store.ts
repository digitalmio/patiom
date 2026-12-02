import type { ProjectRecord, Store } from "./types";

/**
 * Minimal KV shape so this file stays portable and testable without importing
 * Cloudflare types. Bind a Workers KV namespace named PROJECTS.
 */
export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  list(options?: { prefix?: string }): Promise<{ keys: Array<{ name: string }> }>;
}

export class KvStore implements Store {
  constructor(
    private readonly kv: KvNamespaceLike,
    private readonly prefix = "project:",
  ) {}

  async getProject(ref: string): Promise<ProjectRecord | null> {
    const raw = await this.kv.get(`${this.prefix}${ref}`);
    return raw ? (JSON.parse(raw) as ProjectRecord) : null;
  }

  async putProject(project: ProjectRecord): Promise<void> {
    await this.kv.put(`${this.prefix}${project.ref}`, JSON.stringify(project));
  }

  async listProjects(): Promise<ProjectRecord[]> {
    const result = await this.kv.list({ prefix: this.prefix });
    const projects = await Promise.all(
      result.keys.map(async (key) => {
        const raw = await this.kv.get(key.name);
        return raw ? (JSON.parse(raw) as ProjectRecord) : null;
      }),
    );
    return projects.filter((project): project is ProjectRecord => project !== null);
  }
}
