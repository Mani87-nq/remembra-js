/**
 * @remembra/client — Type definitions
 *
 * All interfaces mirror the Remembra REST API response shapes.
 * Zero runtime dependencies — types only.
 */

// ---------------------------------------------------------------------------
// Client configuration
// ---------------------------------------------------------------------------

export interface RemembraConfig {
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

// ---------------------------------------------------------------------------
// Common types
// ---------------------------------------------------------------------------

export interface EntityItem {
  id: string;
  canonical_name: string;
  type: "person" | "company" | "location" | "concept" | string;
  confidence: number;
}

export interface MemoryItem {
  id: string;
  content: string;
  relevance: number;
  created_at: string;
}

export interface MemoryDetail {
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

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export interface StoreOptions {
  /** Text content to memorize */
  content: string;
  /** Optional key-value metadata */
  metadata?: Record<string, unknown>;
  /** Optional TTL: "24h", "7d", "30d", "1y", etc. */
  ttl?: string;
  /** Project namespace (overrides client default) */
  project?: string;
}

export interface StoreResult {
  id: string;
  extracted_facts: string[];
  entities: EntityItem[];
}

// ---------------------------------------------------------------------------
// Recall
// ---------------------------------------------------------------------------

export interface RecallOptions {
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

export interface RecallResult {
  context: string;
  memories: MemoryItem[];
  entities: EntityItem[];
}

// ---------------------------------------------------------------------------
// Forget
// ---------------------------------------------------------------------------

export interface ForgetOptions {
  /** Delete a specific memory by ID */
  memoryId?: string;
  /** Delete all memories about an entity */
  entity?: string;
  /** Delete ALL memories (use with caution) */
  all?: boolean;
}

export interface ForgetResult {
  deleted_memories: number;
  deleted_entities: number;
  deleted_relationships: number;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export interface HealthResult {
  status: "ok" | "degraded" | "down";
  version: string;
  qdrant: string;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

export interface EntityDetail {
  id: string;
  canonical_name: string;
  type: string;
  aliases: string[];
  attributes: Record<string, unknown>;
  confidence: number;
  memory_count: number;
}

export interface EntitiesListResult {
  entities: EntityDetail[];
  total: number;
  by_type: Record<string, number>;
}

export interface Relationship {
  id: string;
  from_entity_id: string;
  from_entity_name: string;
  to_entity_id: string;
  to_entity_name: string;
  type: string;
  confidence: number;
}

export interface RelationshipsResult {
  relationships: Relationship[];
  total: number;
}

export interface EntityMemoriesResult {
  entity_id: string;
  entity_name: string;
  memories: Array<{
    id: string;
    content: string;
    created_at: string;
  }>;
  total: number;
}

// ---------------------------------------------------------------------------
// Temporal / Decay
// ---------------------------------------------------------------------------

export interface DecayInfo {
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

export interface DecayReportResult {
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

export interface CleanupOptions {
  /** Project namespace */
  project?: string;
  /** Dry run — don't actually delete (default: true) */
  dryRun?: boolean;
  /** Also clean up decayed (not just expired) memories */
  includeDecayed?: boolean;
}

export interface CleanupResult {
  dry_run: boolean;
  expired_found: number;
  expired_deleted: number;
  decayed_found: number;
  decayed_pruned: number;
  decayed_archived: number;
  duration_ms: number;
  errors: string[];
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------

export interface IngestChangelogOptions {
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

export interface IngestChangelogResult {
  releases_parsed: number;
  memories_stored: number;
  memory_ids: string[];
  errors: string[];
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class RemembraError extends Error {
  statusCode?: number;
  detail?: string;

  constructor(message: string, statusCode?: number, detail?: string) {
    super(message);
    this.name = "RemembraError";
    this.statusCode = statusCode;
    this.detail = detail;
  }
}
