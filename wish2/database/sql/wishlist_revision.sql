SELECT md5(w.content_version::text || COALESCE(string_agg(
    g.id::text || g.content_version::text ||
    CASE WHEN $2 IS NOT NULL AND w.owner_id <> $2 THEN COALESCE(g.reservation_id::text, '-') ELSE '' END,
    ',' ORDER BY g.id
), '')) AS revision
FROM wishlists w
LEFT JOIN gifts g ON g.wishlist_id = w.id
WHERE w.share_token = $1
GROUP BY w.id
