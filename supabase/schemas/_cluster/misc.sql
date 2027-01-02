SELECT cron.schedule_in_database('recordatorios-cuotas-8am-ve', '0 12 * * *', '
  SELECT net.http_post(
    url := ''https://nqjjnirfgnjrvrkswwqh.supabase.co/functions/v1/recordatorios-cuotas-diarios'',
    headers := jsonb_build_object(
      ''Content-Type'', ''application/json'',
      ''Authorization'',
        ''Bearer
        <REDACTED_SERVICE_ROLE_KEY>''
    ),
    body := ''{}''::jsonb
  );
  ', 'postgres', NULL, true);
