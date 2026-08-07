import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside Next, so it does not get .env.local loading for
// free -- `npm run db:generate` passes the file explicitly.
export default defineConfig({
  schema: "./nextpress/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  verbose: true,
  strict: true,
});
