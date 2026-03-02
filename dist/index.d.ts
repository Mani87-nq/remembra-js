/**
 * @remembra/client — Type definitions
 *
 * All interfaces mirror the Remembra REST API response shapes.
 * Zero runtime dependencies — types only.
 */
interface RemembraConfig {
    /** Remembra server URL (e.g., "http://localhost:8787") */
    url: string;
    /** API key for authentication */
    apiKey?: string;
    /** Default user ID (overridden by API key on authenticated servers) */
    userId?: string;
    /** Default project namespace */
    project?: string;
    /** Request timeout in milliseconds (default: 30000) */
    timeout?: number;
}
interface EntityItem {
    id: string;
    canonical_name: string;
    type: "person" | "company" | "location" | "concept" | string;
    confidence: number;
}
interface MemoryItem {
    id: string;
    content: string;
    relevance: number;
    created_at: string;
}
interface MemoryDetail {
    id: string;
    user_id: string;
    project_id: string;
    content: string;
    extracted_facts: string[];
    entities: EntityItem[];
    metadata: Record<string, unknown>;
    created_at: string;
    updated_at: string;
    expires_at?: string;
    access_count: number;
    last_accessed?: string;
}
interface StoreOptions {
    /** Text content to memorize */
    content: string;
    /** Optional key-value metadata */
    metadata?: Record<string, unknown>;
    /** Optional TTL: "24h", "7d", "30d", "1y", etc. */
    ttl?: string;
    /** Project namespace (overrides client default) */
    project?: string;
}
interface StoreResult {
    id: string;
    extracted_facts: string[];
    entities: EntityItem[];
}
interface RecallOptions {
    /** Natural language search query */
    query: string;
    /** Max results (1-50, default: 5) */
    limit?: number;
    /** Min relevance score 0.0-1.0 (default: 0.4) */
    threshold?: number;
    /** Max tokens for context window */
    maxTokens?: number;
    /** Enable hybrid search (semantic + BM25) */
    enableHybrid?: boolean;
    /** Enable reranking */
    enableRerank?: boolean;
    /** Time-travel query: recall as of this date */
    asOf?: string | Date;
    /** Include decay score in results (debugging) */
    includeDecayScore?: boolean;
    /** Project namespace (overrides client default) */
    project?: string;
}
interface RecallResult {
    context: string;
    memories: MemoryItem[];
    entities: EntityItem[];
}
interface ForgetOptions {
    /** Delete a specific memory by ID */
    memoryId?: string;
    /** Delete all memories about an entity */
    entity?: string;
    /** Delete ALL memories (use with caution) */
    all?: boolean;
}
interface ForgetResult {
    deleted_memories: number;
    deleted_entities: number;
    deleted_relationships: number;
}
interface HealthResult {
    status: "ok" | "degraded" | "down";
    version: string;
    qdrant: string;
    [key: string]: unknown;
}
interface EntityDetail {
    id: string;
    canonical_name: string;
    type: string;
    aliases: string[];
    attributes: Record<string, unknown>;
    confidence: number;
    memory_count: number;
}
interface EntitiesListResult {
    entities: EntityDetail[];
    total: number;
    by_type: Record<string, number>;
}
interface Relationship {
    id: string;
    from_entity_id: string;
    from_entity_name: string;
    to_entity_id: string;
    to_entity_name: string;
    type: string;
    confidence: number;
}
interface RelationshipsResult {
    relationships: Relationship[];
    total: number;
}
interface EntityMemoriesResult {
    entity_id: string;
    entity_name: string;
    memories: Array<{
        id: string;
        content: string;
        created_at: string;
    }>;
    total: number;
}
interface DecayInfo {
    id: string;
    content_preview: string;
    relevance_score: number;
    stability: number;
    days_since_access: number;
    access_count: number;
    should_prune: boolean;
    ttl_remaining_seconds?: number;
    is_expired: boolean;
}
interface DecayReportResult {
    user_id: string;
    project_id: string;
    total_memories: number;
    prune_candidates: number;
    average_relevance: number;
    config: {
        prune_threshold: number;
        base_decay_rate: number;
        newness_grace_days: number;
    };
    memories: DecayInfo[];
}
interface CleanupOptions {
    /** Project namespace */
    project?: string;
    /** Dry run — don't actually delete (default: true) */
    dryRun?: boolean;
    /** Also clean up decayed (not just expired) memories */
    includeDecayed?: boolean;
}
interface CleanupResult {
    dry_run: boolean;
    expired_found: number;
    expired_deleted: number;
    decayed_found: number;
    decayed_pruned: number;
    decayed_archived: number;
    duration_ms: number;
    errors: string[];
}
interface IngestChangelogOptions {
    /** Raw markdown content */
    content?: string;
    /** Server-side file path */
    filePath?: string;
    /** Human-readable project name */
    projectName?: string;
    /** Max releases to ingest (default: 20) */
    maxReleases?: number;
    /** Skip [Unreleased] section (default: true) */
    skipUnreleased?: boolean;
    /** Project namespace (overrides client default) */
    project?: string;
}
interface IngestChangelogResult {
    releases_parsed: number;
    memories_stored: number;
    memory_ids: string[];
    errors: string[];
}
declare class RemembraError extends Error {
    statusCode?: number;
    detail?: string;
    constructor(message: string, statusCode?: number, detail?: string);
}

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

/**
 * Remembra client for persistent AI memory.
 *
 * Provides methods for storing, recalling, and managing memories
 * through the Remembra REST API. Works in Node.js, Deno, Bun,
 * and modern browsers (anywhere `fetch` is available).
 */
declare class Remembra {
    private readonly baseUrl;
    private readonly apiKey?;
    private readonly userId;
    private readonly project;
    private readonly timeout;
    constructor(config: RemembraConfig);
    private request;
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
    store(contentOrOptions: string | StoreOptions): Promise<StoreResult>;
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
    recall(queryOrOptions: string | RecallOptions): Promise<RecallResult>;
    /**
     * Get a specific memory by ID.
     *
     * @example
     * ```ts
     * const memory = await client.get('01HQ...');
     * console.log(memory.content);
     * ```
     */
    get(memoryId: string): Promise<MemoryDetail>;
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
    forget(options: ForgetOptions): Promise<ForgetResult>;
    /**
     * Check server health.
     *
     * @example
     * ```ts
     * const health = await memory.health();
     * console.log(health.status); // "ok" | "degraded" | "down"
     * ```
     */
    health(): Promise<HealthResult>;
    /**
     * List all known entities.
     *
     * @example
     * ```ts
     * const result = await memory.listEntities({ type: 'person', limit: 50 });
     * console.log(result.entities);
     * ```
     */
    listEntities(options?: {
        type?: string;
        limit?: number;
        project?: string;
    }): Promise<EntitiesListResult>;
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
    getEntityRelationships(entityId: string): Promise<RelationshipsResult>;
    /**
     * Get memories associated with an entity.
     */
    getEntityMemories(entityId: string, options?: {
        limit?: number;
    }): Promise<EntityMemoriesResult>;
    /**
     * Get a memory decay report showing relevance scores and prune candidates.
     *
     * @example
     * ```ts
     * const report = await memory.decayReport({ limit: 100 });
     * console.log(`${report.prune_candidates} memories ready to prune`);
     * ```
     */
    decayReport(options?: {
        project?: string;
        limit?: number;
    }): Promise<DecayReportResult>;
    /**
     * Get decay info for a specific memory.
     */
    memoryDecay(memoryId: string): Promise<DecayInfo>;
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
    cleanup(options?: CleanupOptions): Promise<CleanupResult>;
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
    ingestChangelog(options: IngestChangelogOptions): Promise<IngestChangelogResult>;
    /**
     * Remove all TTL-expired memories.
     */
    cleanupExpired(): Promise<{
        deleted_count: number;
    }>;
    toString(): string;
}

export { type CleanupOptions, type CleanupResult, type DecayInfo, type DecayReportResult, type EntitiesListResult, type EntityDetail, type EntityItem, type EntityMemoriesResult, type ForgetOptions, type ForgetResult, type HealthResult, type IngestChangelogOptions, type IngestChangelogResult, type MemoryDetail, type MemoryItem, type RecallOptions, type RecallResult, type Relationship, type RelationshipsResult, Remembra, type RemembraConfig, RemembraError, type StoreOptions, type StoreResult };
