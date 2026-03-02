'use strict';

// src/types.ts
var RemembraError = class extends Error {
  statusCode;
  detail;
  constructor(message, statusCode, detail) {
    super(message);
    this.name = "RemembraError";
    this.statusCode = statusCode;
    this.detail = detail;
  }
};

// src/index.ts
var Remembra = class {
  baseUrl;
  apiKey;
  userId;
  project;
  timeout;
  constructor(config) {
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.userId = config.userId ?? "default";
    this.project = config.project ?? "default";
    this.timeout = config.timeout ?? 3e4;
  }
  // -------------------------------------------------------------------------
  // Internal HTTP
  // -------------------------------------------------------------------------
  async request(method, path, options) {
    const url = new URL(`${this.baseUrl}${path}`);
    if (options?.params) {
      for (const [key, value] of Object.entries(options.params)) {
        if (value !== void 0 && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }
    const headers = {
      "Content-Type": "application/json",
      "User-Agent": "@remembra/client/0.1.0"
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
        body: options?.body ? JSON.stringify(options.body) : void 0,
        signal: controller.signal
      });
      if (!response.ok) {
        let detail;
        try {
          const errorBody = await response.json();
          detail = errorBody.detail ?? response.statusText;
        } catch {
          detail = response.statusText;
        }
        throw new RemembraError(
          `Request failed: ${detail}`,
          response.status,
          detail
        );
      }
      return await response.json();
    } catch (error) {
      if (error instanceof RemembraError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new RemembraError(`Request timed out after ${this.timeout}ms`);
      }
      throw new RemembraError(
        `Network error: ${error instanceof Error ? error.message : String(error)}`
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
  async store(contentOrOptions) {
    const opts = typeof contentOrOptions === "string" ? { content: contentOrOptions } : contentOrOptions;
    return this.request("POST", "/api/v1/memories", {
      body: {
        content: opts.content,
        project_id: opts.project ?? this.project,
        metadata: opts.metadata ?? {},
        ...opts.ttl ? { ttl: opts.ttl } : {}
      }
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
  async recall(queryOrOptions) {
    const opts = typeof queryOrOptions === "string" ? { query: queryOrOptions } : queryOrOptions;
    const body = {
      query: opts.query,
      project_id: opts.project ?? this.project,
      limit: opts.limit ?? 5,
      threshold: opts.threshold ?? 0.4
    };
    if (opts.maxTokens !== void 0) body.max_tokens = opts.maxTokens;
    if (opts.enableHybrid !== void 0) body.enable_hybrid = opts.enableHybrid;
    if (opts.enableRerank !== void 0) body.enable_rerank = opts.enableRerank;
    if (opts.includeDecayScore !== void 0)
      body.include_decay_score = opts.includeDecayScore;
    if (opts.asOf !== void 0) {
      body.as_of = opts.asOf instanceof Date ? opts.asOf.toISOString() : opts.asOf;
    }
    return this.request("POST", "/api/v1/memories/recall", {
      body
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
  async get(memoryId) {
    return this.request("GET", `/api/v1/memories/${memoryId}`);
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
  async forget(options) {
    const params = {};
    if (options.memoryId) params.memory_id = options.memoryId;
    if (options.entity) params.entity = options.entity;
    if (options.all) params.all_memories = true;
    return this.request("DELETE", "/api/v1/memories", { params });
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
  async health() {
    return this.request("GET", "/health");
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
  async listEntities(options) {
    const params = {
      project_id: options?.project ?? this.project
    };
    if (options?.type) params.entity_type = options.type;
    if (options?.limit) params.limit = options.limit;
    return this.request("GET", "/api/v1/entities", {
      params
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
  async getEntityRelationships(entityId) {
    return this.request(
      "GET",
      `/api/v1/entities/${entityId}/relationships`
    );
  }
  /**
   * Get memories associated with an entity.
   */
  async getEntityMemories(entityId, options) {
    const params = {};
    if (options?.limit) params.limit = options.limit;
    return this.request(
      "GET",
      `/api/v1/entities/${entityId}/memories`,
      { params }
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
  async decayReport(options) {
    const params = {
      project_id: options?.project ?? this.project
    };
    if (options?.limit) params.limit = options.limit;
    return this.request(
      "GET",
      "/api/v1/temporal/decay/report",
      { params }
    );
  }
  /**
   * Get decay info for a specific memory.
   */
  async memoryDecay(memoryId) {
    return this.request(
      "GET",
      `/api/v1/temporal/memory/${memoryId}/decay`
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
  async cleanup(options) {
    const params = {
      project_id: options?.project ?? this.project
    };
    if (options?.dryRun !== void 0) params.dry_run = options.dryRun;
    if (options?.includeDecayed !== void 0)
      params.include_decayed = options.includeDecayed;
    return this.request("POST", "/api/v1/temporal/cleanup", {
      params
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
  async ingestChangelog(options) {
    const body = {
      project_id: options.project ?? this.project,
      max_releases: options.maxReleases ?? 20,
      skip_unreleased: options.skipUnreleased ?? true
    };
    if (options.content) body.content = options.content;
    if (options.filePath) body.file_path = options.filePath;
    if (options.projectName) body.project_name = options.projectName;
    return this.request(
      "POST",
      "/api/v1/ingest/changelog",
      { body }
    );
  }
  // -------------------------------------------------------------------------
  // Cleanup expired
  // -------------------------------------------------------------------------
  /**
   * Remove all TTL-expired memories.
   */
  async cleanupExpired() {
    return this.request(
      "POST",
      "/api/v1/memories/cleanup-expired"
    );
  }
  // -------------------------------------------------------------------------
  // String representation
  // -------------------------------------------------------------------------
  toString() {
    return `Remembra(url='${this.baseUrl}', userId='${this.userId}', project='${this.project}')`;
  }
};

exports.Remembra = Remembra;
exports.RemembraError = RemembraError;
//# sourceMappingURL=index.cjs.map
//# sourceMappingURL=index.cjs.map