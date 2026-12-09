-- Optional forensic check for hosted runs made before JSONL reporting existed.
-- Run only as an authorized database operator. Returns test fixture counts by
-- run marker, not account identifiers, emails, message bodies, or credentials.
-- Presence is evidence of a server write, not of a second user's visibility or
-- of a test passing. The test removes its own reactions/bookmarks, so their
-- absence does not say whether those checks ran.
BEGIN TRANSACTION READ ONLY;

WITH patterns AS (
  SELECT '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' AS tag
), fixtures AS (
  SELECT 'public_post' AS kind, right(p.text, 36) AS tag, p.created_at
  FROM public.posts p CROSS JOIN patterns x
  WHERE p.visibility = 'public' AND p.text ~ ('^PasiHai feed verification ' || x.tag || '$')
  UNION ALL
  SELECT 'private_post', right(p.text, 36), p.created_at
  FROM public.posts p CROSS JOIN patterns x
  WHERE p.visibility = 'private' AND p.text ~ ('^PasiHai private verification ' || x.tag || '$')
  UNION ALL
  SELECT 'comment', right(c.text, 36), c.created_at
  FROM public.comments c CROSS JOIN patterns x
  WHERE c.text ~ ('^PasiHai comment verification ' || x.tag || '$')
  UNION ALL
  SELECT CASE WHEN m.text LIKE 'PasiHai direct message verification A %' THEN 'message_a' ELSE 'message_b' END,
         right(m.text, 36), m.created_at
  FROM public.chat_messages m CROSS JOIN patterns x
  WHERE m.text ~ ('^PasiHai direct message verification [AB] ' || x.tag || '$')
)
SELECT tag AS run_marker, min(created_at) AS first_write, max(created_at) AS last_write,
       count(*) FILTER (WHERE kind = 'public_post') AS public_posts,
       count(*) FILTER (WHERE kind = 'private_post') AS private_posts,
       count(*) FILTER (WHERE kind = 'comment') AS comments,
       count(*) FILTER (WHERE kind = 'message_a') AS messages_a,
       count(*) FILTER (WHERE kind = 'message_b') AS messages_b
FROM fixtures
GROUP BY tag
ORDER BY last_write DESC
LIMIT 30;

ROLLBACK;
