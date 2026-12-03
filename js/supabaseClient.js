const SUPABASE_URL = 'https://nqjjnirfgnjrvrkswwqh.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'; // (Tu llave anon actual)
export const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
