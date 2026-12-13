import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type GlobalDbCache = typeof globalThis & {
  __pgClient?: ReturnType<typeof postgres>;
  __drizzleDb?: PostgresJsDatabase<typeof schema>;
  __supabaseAdmin?: SupabaseClient;
};

const globalCache = globalThis as GlobalDbCache;

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function isStorageConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL.trim().length > 0 &&
      process.env.SUPABASE_SERVICE_ROLE_KEY.trim().length > 0
  );
}

export function getDb(): PostgresJsDatabase<typeof schema> | null {
  if (!isDatabaseConfigured()) return null;

  if (!globalCache.__drizzleDb) {
    const client = postgres(process.env.DATABASE_URL!, {
      prepare: false, // Required for Supabase Transaction Pooler (port 6543)
      fetch_types: false,
      max: 5,
      idle_timeout: 20,
      max_lifetime: 60 * 5,
      connect_timeout: 15,
    });
    globalCache.__pgClient = client;
    globalCache.__drizzleDb = drizzle(client, { schema });
  }

  return globalCache.__drizzleDb;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isStorageConfigured()) return null;

  if (!globalCache.__supabaseAdmin) {
    globalCache.__supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }

  return globalCache.__supabaseAdmin;
}
