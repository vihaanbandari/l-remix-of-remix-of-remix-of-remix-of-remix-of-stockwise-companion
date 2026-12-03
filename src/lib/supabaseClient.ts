import { createClient } from "@supabase/supabase-js";

// User's own Supabase project (not Lovable Cloud). The anon key is publishable.
export const SUPABASE_URL = "https://qrvxnbbxvtxmgvidwetg.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFydnhuYmJ4dnR4bWd2aWR3ZXRnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNzA5NzUsImV4cCI6MjExMTc0Njk3NX0.ksVTs1k1wdyEcg-_z0ixAUZRTQh5-d2LSxArd_YQ5bI";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});
