const SUPABASE_URL = 'https://nqjjnirfgnjrvrkswwqh.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5xampuaXJmZ25qcnZya3N3d3FoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwMDMwNDIsImV4cCI6MjExMTU3OTA0Mn0.2OMbxsJPW8UFXaXnm0jolMlsdnH5kpcYho9QNXlhCUQ';

export const PROXY_URL = 'https://nqjjnirfgnjrvrkswwqh.supabase.co/functions/v1/evolution-proxy';
export const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);