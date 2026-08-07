import { createInterface } from "node:readline/promises";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "better-auth/crypto";

// Creates the first admin, because a fresh install has an empty user table and
// no way to pass the login form. Talks to Postgres directly rather than through
// better-auth: its endpoints expect a request context this process has none of,
// and mounting a sign-up route just for setup would leave one in production.

const [, , email] = process.argv;

if (!email || !email.includes("@")) {
  console.error("Usage: nextpress create-user <email>");
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[nextpress] DATABASE_URL is not set -- see .env.example");
  process.exit(1);
}

// A piped password skips the prompt, so the command is scriptable and
// testable; a terminal gets asked twice.
async function readPassword() {
  if (!process.stdin.isTTY) {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return chunks.join("").trim();
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const first = await rl.question(`Password for ${email}: `);
  const second = await rl.question("Confirm password: ");
  rl.close();

  if (first !== second) {
    console.error("[nextpress] passwords do not match");
    process.exit(1);
  }
  return first;
}

const password = await readPassword();

// better-auth's own minimum, enforced here too so the CLI cannot create an
// account its login endpoint would reject.
if (password.length < 8) {
  console.error("[nextpress] password must be at least 8 characters");
  process.exit(1);
}

const sql = postgres(url, { max: 1 });

try {
  const [existing] = await sql`select id from "user" where email = ${email}`;
  if (existing) {
    console.error(`[nextpress] ${email} already exists`);
    process.exit(1);
  }

  const userId = randomUUID();
  const now = new Date();

  // One transaction: an account row without its user would be a login that
  // half-works.
  await sql.begin(async (tx) => {
    await tx`
      insert into "user" (id, name, email, email_verified, role_name, created_at, updated_at)
      values (${userId}, ${email.split("@")[0]}, ${email}, true, 'admin', ${now}, ${now})
    `;
    await tx`
      insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at)
      values (${randomUUID()}, ${userId}, 'credential', ${userId}, ${await hashPassword(password)}, ${now}, ${now})
    `;
  });

  console.log(`created ${email} -- sign in at /login`);
} finally {
  await sql.end();
}
