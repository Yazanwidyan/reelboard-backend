import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import config from "../config.js";
import { get, run, toJSON, transaction } from "../db/index.js";
import { HttpError, badRequest, conflict, forbidden, unauthorized } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { sendMail } from "../lib/mail.js";
import { DEFAULT_PREFERENCES, handle } from "../lib/schemas.js";
import { verifiers } from "../lib/social.js";
import { getUserRow, isSuspended, pickColor, SUSPENDED_MESSAGE, toProfile } from "../lib/users.js";
import { requireAuth, signToken } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate } from "../middleware/validate.js";

const router = Router();

// ---- Limits --------------------------------------------------------------
//
// So nobody can guess passwords or reset codes (config.limits): sign-in,
// sign-up and Google / Apple per address per minute; reset codes asked for
// and tried, per address per 15 minutes; and wrong passwords per email, so
// one account can't be hammered from many addresses.
const MINUTE = 60 * 1000;
const QUARTER_HOUR = 15 * MINUTE;
const authLimit = rateLimit({ windowMs: MINUTE, max: () => config.limits.authPerMinute });
const resetRequestLimit = rateLimit({
  windowMs: QUARTER_HOUR,
  max: () => config.limits.resetRequestsPer15Min,
});
const resetAttemptLimit = rateLimit({
  windowMs: QUARTER_HOUR,
  max: () => config.limits.resetAttemptsPer15Min,
});

const failedLogins = new Map(); // email → { count, resetAt }
const tooManyFailures = (emailAddress) => {
  const entry = failedLogins.get(emailAddress);
  if (!entry || entry.resetAt <= Date.now()) return false;
  return entry.count >= config.limits.failedLoginsPerEmail;
};
const countFailure = (emailAddress) => {
  const now = Date.now();
  let entry = failedLogins.get(emailAddress);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + QUARTER_HOUR };
    failedLogins.set(emailAddress, entry);
    if (failedLogins.size > 10_000) {
      for (const [key, value] of failedLogins) if (value.resetAt <= now) failedLogins.delete(key);
    }
  }
  entry.count += 1;
};

const email = z.string().trim().toLowerCase().pipe(z.email());
const password = z.string().min(8, "At least 8 characters").max(200);

const registerSchema = z.object({
  email,
  password,
  displayName: z.string().trim().min(1).max(50),
  handle: handle.optional(),
});

const loginSchema = z.object({ email, password: z.string().min(1) });

// "Sam.Rivera+films@x.com" → "sam.rivera", then sam.rivera2, sam.rivera3…
// until one is free.
const availableHandle = (wanted, emailAddress) => {
  const base =
    (wanted ?? emailAddress.split("@")[0].replace(/[^a-zA-Z0-9_.]/g, ""))
      .slice(0, 17)
      .padEnd(3, "_");
  const taken = (candidate) => get("SELECT 1 FROM users WHERE handle = ?", [candidate]);
  if (!taken(base)) return base;
  if (wanted) throw conflict(`@${wanted} is taken`);
  for (let n = 2; ; n += 1) {
    if (!taken(`${base}${n}`)) return `${base}${n}`;
  }
};

// Compared against when the email is unknown, so a login takes the same time
// either way and doesn't reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync("reelboard-dummy-password", 10);

const session = (userId) => ({ token: signToken(userId), user: toProfile(getUserRow(userId)) });

// Inserts a new account and its settings row; returns its id. Runs inside
// the caller's transaction when there is one.
const createUser = ({ emailAddress, passwordHash, hasPassword = true, displayName, wanted }) => {
  const id = newId("u");
  transaction(() => {
    run(
      `INSERT INTO users (id, email, password_hash, has_password, handle, display_name, color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        emailAddress,
        passwordHash,
        hasPassword ? 1 : 0,
        availableHandle(wanted, emailAddress),
        displayName,
        pickColor(id),
        Date.now(),
      ],
    );
    run("INSERT INTO user_state (user_id, preferences) VALUES (?, ?)", [
      id,
      toJSON(DEFAULT_PREFERENCES),
    ]);
  });
  return id;
};

// A suspended account gets no session (its old tokens stop working too:
// middleware/auth).
const refuseSuspended = (userId) => {
  if (isSuspended(getUserRow(userId))) throw forbidden(SUSPENDED_MESSAGE);
};

router.post("/register", authLimit, validate(registerSchema), async (req, res) => {
  const { email: emailAddress, password: plain, displayName, handle: wanted } = req.body;
  if (get("SELECT 1 FROM users WHERE email = ?", [emailAddress])) {
    throw conflict("An account with this email already exists");
  }
  const passwordHash = await bcrypt.hash(plain, 10);
  const id = createUser({ emailAddress, passwordHash, displayName, wanted });
  res.status(201).json(session(id));
});

router.post("/login", authLimit, validate(loginSchema), async (req, res) => {
  if (tooManyFailures(req.body.email)) {
    throw new HttpError(
      429,
      "Too many wrong passwords — wait a few minutes, or reset your password",
    );
  }
  const user = get("SELECT id, password_hash, has_password FROM users WHERE email = ?", [
    req.body.email,
  ]);
  const ok = await bcrypt.compare(req.body.password, user?.password_hash ?? DUMMY_HASH);
  if (user && !user.has_password) {
    throw unauthorized("This account signs in with Google or Apple — use that button instead");
  }
  if (!user || !ok) {
    countFailure(req.body.email);
    throw unauthorized("Wrong email or password");
  }
  failedLogins.delete(req.body.email);
  refuseSuspended(user.id);
  res.json(session(user.id));
});

// ---- Forgot password -------------------------------------------------------
//
// 1. POST /forgot-password { email }: emails a 6-digit code, good for 15
//    minutes. The answer is the same whether or not the email has an
//    account, so nobody can find out which do. An account made with Google
//    or Apple gets an email saying to use that button instead.
// 2. POST /reset-password { email, code, password }: sets the new password
//    and signs in (same answer as login). Five wrong codes and that code is
//    gone. Every other session of the account ends (middleware/auth).

const RESET_CODE_MS = QUARTER_HOUR;
// Asked again within a minute: the code already sent still stands.
const RESET_RESEND_MS = MINUTE;
const RESET_MAX_ATTEMPTS = 5;

const hashCode = (userId, code) =>
  crypto.createHash("sha256").update(`${userId}:${code}`).digest("hex");

const RESET_EMAIL = {
  en: {
    codeSubject: "Your ReelBoard code",
    code: (code) =>
      `Your code to reset your ReelBoard password is ${code}\n\n` +
      "It works for 15 minutes. If you didn't ask for it, ignore this email — your password stays as it is.",
    socialSubject: "Signing in to ReelBoard",
    social:
      "Someone asked to reset the password for this email on ReelBoard, but this account " +
      "signs in with Google or Apple — use that button on the sign-in screen. If it wasn't you, ignore this email.",
  },
  ar: {
    codeSubject: "رمزك في ReelBoard",
    code: (code) =>
      `رمز إعادة تعيين كلمة مرور ReelBoard هو ${code}\n\n` +
      "يعمل لمدة 15 دقيقة. إن لم تطلبه فتجاهل هذه الرسالة — تبقى كلمة مرورك كما هي.",
    socialSubject: "تسجيل الدخول إلى ReelBoard",
    social:
      "طلب أحدهم إعادة تعيين كلمة المرور لهذا البريد في ReelBoard، لكن هذا الحساب يسجّل الدخول " +
      "عبر Google أو Apple — استخدم ذلك الزر في شاشة تسجيل الدخول. إن لم تكن أنت فتجاهل هذه الرسالة.",
  },
};

const sendResetEmail = async (user) => {
  const state = get("SELECT language FROM user_state WHERE user_id = ?", [user.id]);
  const words = RESET_EMAIL[state?.language] ?? RESET_EMAIL.en;
  if (!user.has_password) {
    await sendMail({ to: user.email, subject: words.socialSubject, text: words.social });
    return;
  }
  const recent = get("SELECT created_at FROM password_resets WHERE user_id = ?", [user.id]);
  if (recent && Date.now() - recent.created_at < RESET_RESEND_MS) return;
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const now = Date.now();
  run(
    `INSERT INTO password_resets (user_id, code_hash, expires_at, attempts, created_at)
     VALUES (?, ?, ?, 0, ?)
     ON CONFLICT (user_id) DO UPDATE SET
       code_hash = excluded.code_hash, expires_at = excluded.expires_at,
       attempts = 0, created_at = excluded.created_at`,
    [user.id, hashCode(user.id, code), now + RESET_CODE_MS, now],
  );
  await sendMail({ to: user.email, subject: words.codeSubject, text: words.code(code) });
};

router.post(
  "/forgot-password",
  resetRequestLimit,
  validate(z.object({ email })),
  (req, res) => {
    const user = get(
      "SELECT id, email, has_password, suspended_at FROM users WHERE email = ?",
      [req.body.email],
    );
    // Sent after answering, so how long it takes says nothing either.
    if (user && user.suspended_at == null) {
      sendResetEmail(user).catch((error) =>
        console.error(`Password reset email failed: ${error.message}`),
      );
    }
    res.json({ ok: true });
  },
);

router.post(
  "/reset-password",
  resetAttemptLimit,
  validate(
    z.object({
      email,
      code: z.string().trim().regex(/^\d{6}$/, "The code is 6 digits"),
      password,
    }),
  ),
  async (req, res) => {
    const wrongCode = () => badRequest("That code is wrong or has expired — ask for a new one");
    const user = get("SELECT id, has_password FROM users WHERE email = ?", [req.body.email]);
    const reset = user?.has_password
      ? get("SELECT * FROM password_resets WHERE user_id = ?", [user.id])
      : null;
    if (!reset) throw wrongCode();
    if (reset.expires_at < Date.now()) {
      run("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
      throw wrongCode();
    }
    const matches = crypto.timingSafeEqual(
      Buffer.from(reset.code_hash, "hex"),
      Buffer.from(hashCode(user.id, req.body.code), "hex"),
    );
    if (!matches) {
      if (reset.attempts + 1 >= RESET_MAX_ATTEMPTS) {
        run("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
      } else {
        run("UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?", [user.id]);
      }
      throw wrongCode();
    }
    refuseSuspended(user.id);
    const passwordHash = await bcrypt.hash(req.body.password, 10);
    transaction(() => {
      run("UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?", [
        passwordHash,
        Date.now(),
        user.id,
      ]);
      run("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
    });
    failedLogins.delete(req.body.email);
    res.json(session(user.id));
  },
);

// ---- Google / Apple ------------------------------------------------------
//
// The app signs in with the provider's own sheet and sends the token it got
// back. The first time, this finds the account with the same (verified)
// email and links it, or creates a new one; after that the provider's user
// id alone finds it. Responds like login, plus `isNew` for a new account.

const signInWithProvider = async (provider, token, givenName) => {
  const who = await verifiers[provider](token);
  const linked = get("SELECT user_id FROM auth_identities WHERE provider = ? AND subject = ?", [
    provider,
    who.subject,
  ]);
  if (linked) return { userId: linked.user_id, isNew: false };

  const emailAddress = who.email?.toLowerCase() ?? null;
  const existing = emailAddress
    ? get("SELECT id FROM users WHERE email = ?", [emailAddress])
    : null;
  // Only a provider-verified email may be linked to an existing account —
  // otherwise anyone could claim an account by typing its email elsewhere.
  if (existing && !who.emailVerified) {
    throw conflict("An account with this email already exists — sign in with email");
  }

  const passwordHash = existing ? null : await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
  return transaction(() => {
    const userId =
      existing?.id ??
      createUser({
        // Apple can withhold the email entirely; the account still needs one.
        emailAddress: emailAddress ?? `${provider}-${who.subject}@users.reelboard.invalid`,
        passwordHash,
        hasPassword: false,
        displayName: (who.name ?? givenName ?? emailAddress?.split("@")[0] ?? "Movie fan").slice(0, 50),
      });
    run(
      `INSERT INTO auth_identities (provider, subject, user_id, email, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [provider, who.subject, userId, emailAddress, Date.now()],
    );
    return { userId, isNew: !existing };
  });
};

router.post(
  "/google",
  authLimit,
  validate(z.object({ idToken: z.string().min(1).max(5000) })),
  async (req, res) => {
    const { userId, isNew } = await signInWithProvider("google", req.body.idToken);
    refuseSuspended(userId);
    res.status(isNew ? 201 : 200).json({ ...session(userId), isNew });
  },
);

router.post(
  "/apple",
  authLimit,
  validate(
    z.object({
      identityToken: z.string().min(1).max(5000),
      // Apple only gives the app the user's name on the first sign-in.
      fullName: z.string().trim().min(1).max(50).optional(),
    }),
  ),
  async (req, res) => {
    const { userId, isNew } = await signInWithProvider(
      "apple",
      req.body.identityToken,
      req.body.fullName,
    );
    refuseSuspended(userId);
    res.status(isNew ? 201 : 200).json({ ...session(userId), isNew });
  },
);

// Swap a still-valid token for a fresh one (keeps long-lived app sessions alive).
router.post("/refresh", requireAuth, (req, res) => {
  res.json(session(req.userId));
});

export default router;
