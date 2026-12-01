import { test } from "node:test";
import assert from "node:assert/strict";
import { assertLocalU01Environment } from "../seed-u01-pair.mjs";

const makeJwt = (payload) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
};

const localServiceJwt = makeJwt({ iss: "supabase-demo", role: "service_role" });
const localAnonJwt = makeJwt({ iss: "supabase-demo", role: "anon" });

const validEnv = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SERVICE_ROLE_KEY: localServiceJwt,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: localAnonJwt,
  FITSYNC_U01_LOCAL_CONFIRM: "local-only",
};

test("accepts strict local Supabase target with explicit confirmation", () => {
  const resolved = assertLocalU01Environment(validEnv);
  assert.equal(resolved.supabaseUrl, "http://127.0.0.1:54321");
  assert.equal(resolved.serviceRoleKey, localServiceJwt);
});

test("rejects cloud, non-54321, proxy path, and SUPABASE_CLOUD_URL", () => {
  for (const url of [
    "https://example.supabase.co",
    "http://127.0.0.1:3000",
    "http://127.0.0.1.example.com:54321",
    "http://127.0.0.1:54321/proxy",
  ]) {
    assert.throws(() => assertLocalU01Environment({ ...validEnv, NEXT_PUBLIC_SUPABASE_URL: url }));
  }
  assert.throws(() => assertLocalU01Environment({ ...validEnv, SUPABASE_CLOUD_URL: "https://example.supabase.co" }));
});

test("rejects missing confirmation flag or cloud JWTs behind a loopback proxy", () => {
  assert.throws(() => assertLocalU01Environment({ ...validEnv, FITSYNC_U01_LOCAL_CONFIRM: undefined }));

  const cloudServiceJwt = makeJwt({ iss: "supabase", ref: "abcdefghijklmnopqrst", role: "service_role" });
  assert.throws(() => assertLocalU01Environment({ ...validEnv, SUPABASE_SERVICE_ROLE_KEY: cloudServiceJwt }));
});
