import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import config from "../src/config.js";
import { closeDatabase, get, openDatabase, run } from "../src/db/index.js";
import { mailTransport } from "../src/lib/mail.js";

// Forgot password, and the limits on signing in.

let server;
let base;
const sent = [];
const realSend = mailTransport.send;

before(async () => {
  // Every request here comes from one address: the per-address limits start
  // high, and the tests about them lower them.
  Object.assign(config.limits, {
    authPerMinute: 1000,
    resetRequestsPer15Min: 1000,
    resetAttemptsPer15Min: 1000,
  });
  mailTransport.send = async (message) => {
    sent.push(message);
  };
  openDatabase(":memory:");
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => {
  mailTransport.send = realSend;
  server.close();
  closeDatabase();
});

const api = async (method, path, { token, body } = {}) => {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
};

// The forgot-password email goes out just after the answer.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const lastCode = () => sent.at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
// A minute passes: the next request sends a new code.
const ageResetRequest = (email) =>
  run(
    "UPDATE password_resets SET created_at = created_at - 120000 WHERE user_id = (SELECT id FROM users WHERE email = ?)",
    [email],
  );

describe("forgot password", () => {
  test("a code by email, then a new password — and the old sessions end", async () => {
    const signedUp = await api("POST", "/auth/register", {
      body: { email: "forgetful@example.com", password: "old-password", displayName: "Forgetful" },
    });
    assert.equal(signedUp.status, 201);
    const oldToken = signedUp.body.token;

    // No account: the same answer, and nothing sent.
    const unknown = await api("POST", "/auth/forgot-password", { body: { email: "nobody@example.com" } });
    assert.deepEqual([unknown.status, unknown.body], [200, { ok: true }]);
    await settle();
    assert.equal(sent.length, 0);

    const asked = await api("POST", "/auth/forgot-password", { body: { email: "Forgetful@Example.com" } });
    assert.deepEqual([asked.status, asked.body], [200, { ok: true }]);
    await settle();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "forgetful@example.com");
    const code = lastCode();
    assert.match(code, /^\d{6}$/);

    // Asked again within a minute: the code already sent stands.
    await api("POST", "/auth/forgot-password", { body: { email: "forgetful@example.com" } });
    await settle();
    assert.equal(sent.length, 1);

    const wrong = code === "000000" ? "111111" : "000000";
    const bad = await api("POST", "/auth/reset-password", {
      body: { email: "forgetful@example.com", code: wrong, password: "new-password" },
    });
    assert.equal(bad.status, 400);
    assert.equal((await api("POST", "/auth/reset-password", {
      body: { email: "forgetful@example.com", code: "12ab", password: "new-password" },
    })).status, 400);

    const reset = await api("POST", "/auth/reset-password", {
      body: { email: "forgetful@example.com", code, password: "new-password" },
    });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.ok(reset.body.token);
    assert.equal(reset.body.user.email, "forgetful@example.com");

    // The code works once.
    assert.equal((await api("POST", "/auth/reset-password", {
      body: { email: "forgetful@example.com", code, password: "another-one" },
    })).status, 400);

    // The phone that reset it is signed in; every older session isn't.
    assert.equal((await api("GET", "/me/profile", { token: reset.body.token })).status, 200);
    const old = await api("GET", "/me/profile", { token: oldToken });
    assert.equal(old.status, 401);
    assert.match(old.body.error.message, /password was changed/);

    assert.equal((await api("POST", "/auth/login", {
      body: { email: "forgetful@example.com", password: "old-password" },
    })).status, 401);
    assert.equal((await api("POST", "/auth/login", {
      body: { email: "forgetful@example.com", password: "new-password" },
    })).status, 200);
  });

  test("five wrong codes and that code is gone; codes expire", async () => {
    await api("POST", "/auth/register", {
      body: { email: "guesser@example.com", password: "password123", displayName: "Guess" },
    });
    await api("POST", "/auth/forgot-password", { body: { email: "guesser@example.com" } });
    await settle();
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      const attempt = await api("POST", "/auth/reset-password", {
        body: { email: "guesser@example.com", code: wrong, password: "new-password" },
      });
      assert.equal(attempt.status, 400);
    }
    const tooLate = await api("POST", "/auth/reset-password", {
      body: { email: "guesser@example.com", code, password: "new-password" },
    });
    assert.equal(tooLate.status, 400, "the right code no longer works");

    ageResetRequest("guesser@example.com");
    await api("POST", "/auth/forgot-password", { body: { email: "guesser@example.com" } });
    await settle();
    const fresh = lastCode();
    run(
      "UPDATE password_resets SET expires_at = 1 WHERE user_id = (SELECT id FROM users WHERE email = ?)",
      ["guesser@example.com"],
    );
    assert.equal((await api("POST", "/auth/reset-password", {
      body: { email: "guesser@example.com", code: fresh, password: "new-password" },
    })).status, 400, "an expired code doesn't work");
  });

  test("an account made with Google or Apple is told to use that button", async () => {
    run(
      `INSERT INTO users (id, email, password_hash, has_password, handle, display_name, color, created_at)
       VALUES ('u_social', 'social@example.com', 'x', 0, 'social', 'Social', '#888888', 0)`,
    );
    run("INSERT INTO user_state (user_id, preferences) VALUES ('u_social', '{}')");
    const before = sent.length;
    const asked = await api("POST", "/auth/forgot-password", { body: { email: "social@example.com" } });
    assert.equal(asked.status, 200);
    await settle();
    assert.equal(sent.length, before + 1);
    assert.match(sent.at(-1).text, /Google or Apple/);
    assert.equal(lastCode(), undefined, "no code");
    assert.equal(get("SELECT 1 FROM password_resets WHERE user_id = 'u_social'"), null);
  });

  test("the email is in the account's language", async () => {
    await api("POST", "/auth/register", {
      body: { email: "arabic@example.com", password: "password123", displayName: "Arabic" },
    });
    run(
      "UPDATE user_state SET language = 'ar' WHERE user_id = (SELECT id FROM users WHERE email = ?)",
      ["arabic@example.com"],
    );
    await api("POST", "/auth/forgot-password", { body: { email: "arabic@example.com" } });
    await settle();
    assert.match(sent.at(-1).text, /رمز/);
    assert.match(lastCode(), /^\d{6}$/);
  });
});

describe("sign-in limits", () => {
  test("too many wrong passwords for one email: it has to wait", async () => {
    await api("POST", "/auth/register", {
      body: { email: "target@example.com", password: "password123", displayName: "Target" },
    });
    for (let i = 0; i < config.limits.failedLoginsPerEmail; i += 1) {
      const attempt = await api("POST", "/auth/login", {
        body: { email: "target@example.com", password: "wrong-guess" },
      });
      assert.equal(attempt.status, 401);
    }
    const locked = await api("POST", "/auth/login", {
      body: { email: "target@example.com", password: "password123" },
    });
    assert.equal(locked.status, 429, "even the right password waits");
    assert.match(locked.body.error.message, /reset your password/);
  });

  test("too many sign-in requests from one address in a minute", async () => {
    config.limits.authPerMinute = 3;
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await api("POST", "/auth/login", {
        body: { email: "nobody@example.com", password: "whatever1" },
      })).status);
    }
    assert.equal(statuses.at(-1), 429);
    const limited = await api("POST", "/auth/login", {
      body: { email: "nobody@example.com", password: "whatever1" },
    });
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
  });

  test("too many reset codes asked for from one address", async () => {
    config.limits.resetRequestsPer15Min = 2;
    const statuses = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push((await api("POST", "/auth/forgot-password", {
        body: { email: `someone${i}@example.com` },
      })).status);
    }
    assert.equal(statuses.at(-1), 429);
  });
});
