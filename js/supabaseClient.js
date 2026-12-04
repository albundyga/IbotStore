import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://nqjjnirfgnjrvrkswwqh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5xampuaXJmZ25qcnZya3N3d3FoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDEyMzg3MTAsImV4cCI6MjA1NjgxNDcxMH0.GZ_Z3_TUa9V48b1sXf2Lp2M7eQ0w2_sZ09N8v2K1a0c'; // Asegúrate de colocar aquí tu llave anon completa y real de Supabase

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);