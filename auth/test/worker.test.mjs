import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../worker/index.js";

const origin = "https://emptypizza.github.io";
function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../drizzle/0000_pin_attempts.sql", import.meta.url), "utf8"));
  const pin = String(randomInt(100000)).padStart(5, "0");
  const wrong = String((Number(pin) + 1) % 100000).padStart(5, "0");
  const seed = randomBytes(32).toString("base64url");
  const env = {
    ACCESS_PIN: pin, NOTEBOOK_SEED: seed,
    DB: {
      prepare(sql) {
        return { bind(bucket, now, failure) {
          return { async all() {
            return { results: db.prepare(sql).all({ 1: bucket, 2: now, 3: failure }) };
          } };
        } };
      }
    }
  };
  async function post(input, ip = "192.0.2.1", options = {}) {
    const request = new Request("https://example.test/unlock", {
      method: "POST", body: input, headers: {
        Origin: origin, "Content-Type": "text/plain", "CF-Connecting-IP": ip, ...options
      }
    });
    return worker.fetch(request, env);
  }
  return { db, env, pin, wrong, seed, post };
}

test("correct PIN returns only the expected seed and successful visits do not use the budget", async t => {
  const {post, pin, seed, db} = setup(t);
  for (let i = 0; i < 50; i++) {
    const response = await post(pin);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { seed });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  }
  assert.equal(db.prepare("SELECT SUM(failures) AS total FROM pin_attempts").get().total, 0);
});

test("race-safe client cap, separate clients, collective cap, and expiry", async t => {
  const {post, wrong, pin, db} = setup(t);
  const burst = await Promise.all(Array.from({length:18}, () => post(wrong)));
  assert.equal(burst.filter(r => r.status === 401).length, 5);
  assert.equal(burst.filter(r => r.status === 429).length, 13);
  assert.equal((await post(pin)).status, 429);
  assert.equal((await post(pin, "192.0.2.2")).status, 200);
  assert.equal(db.prepare("SELECT failures FROM pin_attempts WHERE bucket='all'").get().failures, 5);
  db.exec("UPDATE pin_attempts SET expires_at=0 WHERE bucket!='all'");
  assert.equal((await post(pin)).status, 200);
  const distributed = await Promise.all(Array.from({length:50}, (_, i) => post(wrong, "198.51.100." + i)));
  assert.equal(distributed.filter(r => r.status === 401).length, 35);
  assert.equal(distributed.filter(r => r.status === 429).length, 15);
  assert.equal((await post(pin, "203.0.113.1")).status, 429);
  db.exec("UPDATE pin_attempts SET expires_at=0");
  assert.equal((await post(pin)).status, 200);
});

test("invalid origin, wrong path or method, malformed input, and missing configuration fail closed", async t => {
  const {post, pin, env} = setup(t);
  assert.equal((await post(pin, undefined, {Origin:"https://example.net"})).status, 403);
  assert.equal((await post(pin, undefined, {"Content-Type":"application/json"})).status, 415);
  assert.equal((await post(pin + "1")).status, 400);
  assert.equal((await post(" " + pin.slice(1))).status, 400);
  const req = (path, method) => new Request("https://example.test/" + path, {method, headers:{Origin:origin}});
  assert.equal((await worker.fetch(req("unlock", "OPTIONS"), env)).status, 204);
  assert.equal((await worker.fetch(req("", "GET"), env)).status, 404);
  assert.equal((await worker.fetch(req("unlock","GET"), env)).status, 405);
  env.NOTEBOOK_SEED = "";
  const unavailable = await post(pin);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), {error:"unavailable"});
});
