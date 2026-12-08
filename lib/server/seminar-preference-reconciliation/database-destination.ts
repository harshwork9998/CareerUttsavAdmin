export type ParsedDatabaseUrl = {
  hostname: string;
  port: string;
  database: string;
  supabaseProjectRef: string | null;
};

export type DatabaseDestinationExpectation = {
  hostname?: string;
  port?: string;
  database?: string;
  supabaseProjectRef?: string;
};

/** Parse DATABASE_URL without exposing credentials. */
export function parseDatabaseUrlSafe(connectionString: string): ParsedDatabaseUrl {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL");
  }
  const database = url.pathname.replace(/^\//, "");
  if (!database) {
    throw new Error("DATABASE_URL is missing a database name");
  }
  const port = url.port || (url.protocol === "postgresql:" ? "5432" : "");
  return {
    hostname: url.hostname,
    port,
    database,
    supabaseProjectRef: extractSupabaseProjectRef(url),
  };
}

const SUPABASE_DIRECT_DB_HOST = /^db\.([a-z0-9]+)\.supabase\.co$/i;
/** Session / transaction pooler hosts only (not other *.supabase.com services). */
const SUPABASE_POOLER_HOST = /\.pooler\.supabase\.com$/i;

/** Supabase project refs on pooler usernames are exactly 20 lowercase alphanumerics. */
const SUPABASE_POOLER_PROJECT_REF = /^[a-z0-9]{20}$/;

/**
 * Pooler user: <database_role>.<project_ref> (two dot-separated segments).
 * Supports the default postgres role and custom database roles.
 */
const SUPABASE_POOLER_USERNAME = /^([a-zA-Z0-9_]+)\.([a-z0-9]{20})$/;

function isSupabasePoolerHostname(hostname: string): boolean {
  return SUPABASE_POOLER_HOST.test(hostname);
}

export function extractSupabaseProjectRef(url: URL): string | null {
  const { hostname } = url;

  const fromHost = hostname.match(SUPABASE_DIRECT_DB_HOST);
  if (fromHost) return fromHost[1]!;

  if (!isSupabasePoolerHostname(hostname)) {
    return null;
  }

  const user = decodeURIComponent(url.username);
  const fromUser = user.match(SUPABASE_POOLER_USERNAME);
  if (!fromUser) return null;

  const projectRef = fromUser[2]!;
  if (!SUPABASE_POOLER_PROJECT_REF.test(projectRef)) return null;
  return projectRef;
}

export type VerifiedDatabaseDestination = ParsedDatabaseUrl & {
  serverPort: number | null;
};

export function assertExpectedDatabaseDestination(
  actual: ParsedDatabaseUrl,
  expected: DatabaseDestinationExpectation
): void {
  if (expected.hostname && actual.hostname !== expected.hostname) {
    throw new Error(
      `Database hostname mismatch: expected ${expected.hostname}, connected via ${actual.hostname}`
    );
  }
  if (expected.port && actual.port !== expected.port) {
    throw new Error(
      `Database port mismatch: expected ${expected.port}, connection string uses ${actual.port}`
    );
  }
  if (expected.database && actual.database !== expected.database) {
    throw new Error(
      `Database name mismatch: expected ${expected.database}, connection targets ${actual.database}`
    );
  }
  if (expected.supabaseProjectRef) {
    if (!actual.supabaseProjectRef) {
      throw new Error(
        "Expected a Supabase project identity in DATABASE_URL but none was detected"
      );
    }
    if (actual.supabaseProjectRef !== expected.supabaseProjectRef) {
      throw new Error(
        `Supabase project mismatch: expected ${expected.supabaseProjectRef}, detected ${actual.supabaseProjectRef}`
      );
    }
  }
}

export async function verifyDatabaseDestination(
  queryCurrentDatabase: () => Promise<string>,
  queryServerPort: () => Promise<number | null>,
  connectionString: string,
  expected: DatabaseDestinationExpectation
): Promise<VerifiedDatabaseDestination> {
  const parsed = parseDatabaseUrlSafe(connectionString);
  const [currentDatabase, serverPort] = await Promise.all([
    queryCurrentDatabase(),
    queryServerPort(),
  ]);
  if (currentDatabase !== parsed.database) {
    throw new Error(
      `Database name mismatch: URL targets ${parsed.database}, session is ${currentDatabase}`
    );
  }
  assertExpectedDatabaseDestination(parsed, expected);
  return { ...parsed, serverPort };
}