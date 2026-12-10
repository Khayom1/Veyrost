-- REVIEW CANDIDATE ONLY. Do not apply to a live database without owner approval.
-- Run the read-only audit below independently first; it returns counts, not identifiers.
-- SELECT COUNT(*) AS collision_groups, COALESCE(SUM(n - 1), 0) AS extra_rows
-- FROM (SELECT COUNT(*) AS n FROM studio_marketplace_events
--       GROUP BY delivery_id COLLATE NOCASE HAVING COUNT(*) > 1);
-- A unique index preserves every existing row, including historical mixed-case UUIDs.
-- If duplicates exist, index creation fails; do not delete or rewrite rows automatically.
CREATE UNIQUE INDEX IF NOT EXISTS studio_marketplace_delivery_nocase
ON studio_marketplace_events(delivery_id COLLATE NOCASE);
