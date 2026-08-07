import { testDatabaseUrl } from "./setup";

// A test file that forgets to mock the application client still connects here, not to the dev database.
process.env.DATABASE_URL = testDatabaseUrl();
