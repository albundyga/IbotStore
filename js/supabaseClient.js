import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://nqjjnirfgnjrvrkswwqh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5xampuaXJmZ25qcnZya3N3d3FoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwMDMwNDIsImV4cCI6MjExMTU3OTA0Mn0.2OMbxsJPW8UFXaXnm0jolMlsdnH5kpcYho9QNXlhCUQ'; // Asegúrate de colocar aquí tu llave anon completa y real de Supabase

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);