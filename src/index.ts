/**
 * @remembra/client
 *
 * JavaScript/TypeScript client for Remembra — persistent AI memory
 * with hybrid search (vector + keyword), entity resolution, and temporal decay.
 *
 * Zero runtime dependencies — uses native fetch().
 *
 * @example
 * ```ts
 * import { Remembra } from '@remembra/client';
 *
 * const memory = new Remembra({
 *   url: 'http://localhost:8787',
 *   apiKey: 'rem_xxx',
 * });
 *
 * // Store a memory
 * await memory.store('Alice is the CTO of Acme Corp');
 *
 * // Recall memories
 * const result = await memory.recall('Who leads Acme?');
 * console.log(result.context);
 * // → "Alice is the CTO of Acme Corp."
 * ```
 *
 * @packageDocumentation
 */

export {
  RemembraError,
  type CleanupOptions,
  type CleanupResult,
  type DecayInfo,
  type DecayReportResult,
  type EntitiesListResult,
  type EntityDetail,
  type EntityItem,
  type EntityMemoriesResult,
  type ForgetOptions,
  type ForgetResult,
  type HealthResult,
  type IngestChangelogOptions,
  type IngestChangelogResult,
  type MemoryDetail,
  type MemoryItem,
  type RecallOptions,
  type RecallResult,
  type Relationship,
  type RelationshipsResult,
  type RemembraConfig,
  type StoreOptions,
  type StoreResult,
} from "./types.js";

import {
  RemembraError,
  type CleanupOptions,
  type CleanupResult,
  type DecayInfo,
  type DecayReportResult,
  type EntitiesListResult,
  type EntityMemoriesResult,
  type ForgetOptions,
  type ForgetResult,
  type HealthResult,
  type IngestChangelogOptions,
  type IngestChangelogResult,
  type MemoryDetail,
  type RecallOptions,
  type RecallResult,
  type RelationshipsResult,
  type RemembraConfig,
  type StoreOptions,
  type StoreResult,
} from "./types.js";

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

/**
 * Remembra client for persistent AI memory.
 *
 * Provides methods for storing, recalling, and managing memories
 * through the Remembra REST API. Works in Node.js, Deno, Bun,
 * and modern browsers (anywhere `fetch` is available).
 */
export class Remembra {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly userId: string;
  private readonly project: string;
  private readonly timeout: number;

  constructor(config: RemembraConfig) {
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.userId = config.userId ?? "default";
    this.project = config.project ?? "default";
    this.timeout = config.timeout ?? 30_000;
  }

  // -------------------------------------------------------------------------
  // Internal HTTP
  // -------------------------------------------------------------------------

  private async request<T>(
    method: string,
    path: string,
    options?: {
      body?: Record<string, unknown>;
      params?: Record<string, string | number | boolean>;
    },
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    if (options?.params) {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "@remembra/client/0.1.0",
    };
    if (this.apiKey) {
      headers["X-API-Key"] = this.apiKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url.toString(), {
        method,
        headers,
        body: options?.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail: string;
        try {
          const errorBody = await response.json() as { detail?: string };
          detail = errorBody.detail ?? response.statusText;
        } catch {
          detail = response.statusText;
        }
        throw new RemembraError(
          `Request failed: ${detail}`,
          response.status,
          detail,
        );
      }

      return (await response.json()) as T;
    } catch (error: unknown) {
      if (error instanceof RemembraError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new RemembraError(`Request timed out after ${this.timeout}ms`);
      }
      throw new RemembraError(
        `Network error: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  // -------------------------------------------------------------------------
  // Core Memory Operations
  // -------------------------------------------------------------------------

  /**
   * Store a memory.
   *
   * Content is automatically processed to extract facts and entities,
   * then embedded and stored for later recall.
   *
   * @example
   * ```ts
   * // Simple store
   * const result = await memory.store('Alice is the CTO of Acme Corp');
   *
   * // With metadata and TTL
   * const result = await memory.store({
   *   content: 'Meeting notes: decided to use PostgreSQL',
   *   metadata: { source: 'meeting', date: '2024-03-01' },
   *   ttl: '30d',
   * });
   * ```
   */
  async store(contentOrOptions: string | StoreOptions): Promise<StoreResult> {
    const opts: StoreOptions =
      typeof contentOrOptions === "string"
        ? { content: contentOrOptions }
        : contentOrOptions;

    return this.request<StoreResult>("POST", "/api/v1/memories", {
      body: {
        content: opts.content,
        project_id: opts.project ?? this.project,
        metadata: opts.metadata ?? {},
        ...(opts.ttl ? { ttl: opts.ttl } : {}),
      },
    });
  }

  /**
   * Recall memories relevant to a query.
   *
   * Performs hybrid search (semantic + BM25 keyword) and returns
   * matching memories with a synthesized context string.
   *
   * @example
   * ```ts
   * // Simple recall
   * const result = await memory.recall('Who leads Acme?');
   * console.log(result.context);
   *
   * // With options
   * const result = await memory.recall({
   *   query: 'project decisions',
   *   limit: 10,
   *   threshold: 0.6,
   * });
   * ```
   */
  async recall(queryOrOptions: string | RecallOptions): Promise<RecallResult> {
    const opts: RecallOptions =
      typeof queryOrOptions === "string"
        ? { query: queryOrOptions }
        : queryOrOptions;

    const body: Record<string, unknown> = {
      query: opts.query,
      project_id: opts.project ?? this.project,
      limit: opts.limit ?? 5,
      threshold: opts.threshold ?? 0.4,
    };
    if (opts.maxTokens !== undefined) body.max_tokens = opts.maxTokens;
    if (opts.enableHybrid !== undefined) body.enable_hybrid = opts.enableHybrid;
    if (opts.enableRerank !== undefined) body.enable_rerank = opts.enableRerank;
    if (opts.includeDecayScore !== undefined)
      body.include_decay_score = opts.includeDecayScore;
    if (opts.asOf !== undefined) {
      body.as_of =
        opts.asOf instanceof Date ? opts.asOf.toISOString() : opts.asOf;
    }

    return this.request<RecallResult>("POST", "/api/v1/memories/recall", {
      body,
    });
  }

  /**
   * Get a specific memory by ID.
   *
   * @example
   * ```ts
   * const memory = await client.get('01HQ...');
   * console.log(memory.content);
   * ```
   */
  async get(memoryId: string): Promise<MemoryDetail> {
    return this.request<MemoryDetail>("GET", `/api/v1/memories/${memoryId}`);
  }

  /**
   * Forget (delete) memories.
   *
   * GDPR-compliant deletion. Provide exactly one of:
   * `memoryId`, `entity`, or `all: true`.
   *
   * @example
   * ```ts
   * // Delete specific memory
   * await memory.forget({ memoryId: '01HQ...' });
   *
   * // Delete all memories about an entity
   * await memory.forget({ entity: 'Acme Corp' });
   *
   * // Delete ALL memories (careful!)
   * await memory.forget({ all: true });
   * ```
   */
  async forget(options: ForgetOptions): Promise<ForgetResult> {
    const params: Record<string, string | number | boolean> = {};
    if (options.memoryId) params.memory_id = options.memoryId;
    if (options.entity) params.entity = options.entity;
    if (options.all) params.all_memories = true;

    return this.request<ForgetResult>("DELETE", "/api/v1/memories", { params });
  }

  /**
   * Check server health.
   *
   * @example
   * ```ts
   * const health = await memory.health();
   * console.log(health.status); // "ok" | "degraded" | "down"
   * ```
   */
  async health(): Promise<HealthResult> {
    return this.request<HealthResult>("GET", "/health");
  }

  // -------------------------------------------------------------------------
  // Entity Operations
  // -------------------------------------------------------------------------

  /**
   * List all known entities.
   *
   * @example
   * ```ts
   * const result = await memory.listEntities({ type: 'person', limit: 50 });
   * console.log(result.entities);
   * ```
   */
  async listEntities(options?: {
    type?: string;
    limit?: number;
    project?: string;
  }): Promise<EntitiesListResult> {
    const params: Record<string, string | number | boolean> = {
      project_id: options?.project ?? this.project,
    };
    if (options?.type) params.entity_type = options.type;
    if (options?.limit) params.limit = options.limit;

    return this.request<EntitiesListResult>("GET", "/api/v1/entities", {
      params,
    });
  }

  /**
   * Get relationships for an entity.
   *
   * @example
   * ```ts
   * const rels = await memory.getEntityRelationships('entity_id_123');
   * for (const r of rels.relationships) {
   *   console.log(`${r.from_entity_name} → ${r.type} → ${r.to_entity_name}`);
   * }
   * ```
   */
  async getEntityRelationships(
    entityId: string,
  ): Promise<RelationshipsResult> {
    return this.request<RelationshipsResult>(
      "GET",
      `/api/v1/entities/${entityId}/relationships`,
    );
  }

  /**
   * Get memories associated with an entity.
   */
  async getEntityMemories(
    entityId: string,
    options?: { limit?: number },
  ): Promise<EntityMemoriesResult> {
    const params: Record<string, string | number | boolean> = {};
    if (options?.limit) params.limit = options.limit;

    return this.request<EntityMemoriesResult>(
      "GET",
      `/api/v1/entities/${entityId}/memories`,
      { params },
    );
  }

  // -------------------------------------------------------------------------
  // Temporal / Decay
  // -------------------------------------------------------------------------

  /**
   * Get a memory decay report showing relevance scores and prune candidates.
   *
   * @example
   * ```ts
   * const report = await memory.decayReport({ limit: 100 });
   * console.log(`${report.prune_candidates} memories ready to prune`);
   * ```
   */
  async decayReport(options?: {
    project?: string;
    limit?: number;
  }): Promise<DecayReportResult> {
    const params: Record<string, string | number | boolean> = {
      project_id: options?.project ?? this.project,
    };
    if (options?.limit) params.limit = options.limit;

    return this.request<DecayReportResult>(
      "GET",
      "/api/v1/temporal/decay/report",
      { params },
    );
  }

  /**
   * Get decay info for a specific memory.
   */
  async memoryDecay(memoryId: string): Promise<DecayInfo> {
    return this.request<DecayInfo>(
      "GET",
      `/api/v1/temporal/memory/${memoryId}/decay`,
    );
  }

  /**
   * Run cleanup of expired and optionally decayed memories.
   *
   * @example
   * ```ts
   * // Dry run (see what would be cleaned)
   * const preview = await memory.cleanup({ dryRun: true });
   *
   * // Actually clean up
   * const result = await memory.cleanup({ dryRun: false, includeDecayed: true });
   * ```
   */
  async cleanup(options?: CleanupOptions): Promise<CleanupResult> {
    const params: Record<string, string | number | boolean> = {
      project_id: options?.project ?? this.project,
    };
    if (options?.dryRun !== undefined) params.dry_run = options.dryRun;
    if (options?.includeDecayed !== undefined)
      params.include_decayed = options.includeDecayed;

    return this.request<CleanupResult>("POST", "/api/v1/temporal/cleanup", {
      params,
    });
  }

  // -------------------------------------------------------------------------
  // Ingest
  // -------------------------------------------------------------------------

  /**
   * Ingest a CHANGELOG.md into searchable memories.
   *
   * Each release is stored as a separate memory with version/date metadata.
   *
   * @example
   * ```ts
   * import { readFileSync } from 'fs';
   *
   * const changelog = readFileSync('CHANGELOG.md', 'utf-8');
   * const result = await memory.ingestChangelog({
   *   content: changelog,
   *   projectName: 'MyProject',
   * });
   * console.log(`Stored ${result.memories_stored} releases`);
   * ```
   */
  async ingestChangelog(
    options: IngestChangelogOptions,
  ): Promise<IngestChangelogResult> {
    const body: Record<string, unknown> = {
      project_id: options.project ?? this.project,
      max_releases: options.maxReleases ?? 20,
      skip_unreleased: options.skipUnreleased ?? true,
    };
    if (options.content) body.content = options.content;
    if (options.filePath) body.file_path = options.filePath;
    if (options.projectName) body.project_name = options.projectName;

    return this.request<IngestChangelogResult>(
      "POST",
      "/api/v1/ingest/changelog",
      { body },
    );
  }

  // -------------------------------------------------------------------------
  // Cleanup expired
  // -------------------------------------------------------------------------

  /**
   * Remove all TTL-expired memories.
   */
  async cleanupExpired(): Promise<{ deleted_count: number }> {
    return this.request<{ deleted_count: number }>(
      "POST",
      "/api/v1/memories/cleanup-expired",
    );
  }

  // -------------------------------------------------------------------------
  // String representation
  // -------------------------------------------------------------------------

  toString(): string {
    return `Remembra(url='${this.baseUrl}', userId='${this.userId}', project='${this.project}')`;
  }
}
