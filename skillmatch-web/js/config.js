/* =====================================================================
   SkillMatch v2 · SETTINGS  (the only file you must edit to go live)
   ---------------------------------------------------------------------
   DEMO MODE  : leave both Supabase values empty. The site runs with
                sample data saved inside your browser. No account needed.
   LIVE MODE  : paste your two Supabase values below (see README.md, Step 2).

   The "anon" key is SAFE to put here: it is designed to be public.
   Your data is protected by the rules in supabase/schema.sql.
   NEVER paste the "service_role" key anywhere in this project.
   ===================================================================== */
window.SM = window.SM || {};

SM.config = {
  SUPABASE_URL: "https://ycgraohmynxlmjgmxmgk.supabase.co",        // example: "https://abcdefghijkl.supabase.co"
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InljZ3Jhb2hteW54bG1qZ214bWdrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg2ODMwNzQsImV4cCI6MjExNDI1OTA3NH0.LaB5iSDhABChzOdtD2XbM2_6z_eyJFFLuDocp8NnWUE",   // example: "eyJhbGciOi..."  (the long "anon public" key)

  // Demo mode only: the code needed to register as Faculty.
  // (In live mode the code is stored in the database, see supabase/schema.sql.)
  DEMO_FACULTY_CODE: "FACULTY2026"
};
