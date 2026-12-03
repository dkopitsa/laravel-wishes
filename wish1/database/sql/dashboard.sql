SELECT jsonb_build_object('lists', COALESCE(jsonb_agg(
    jsonb_build_object(
        'id', l.id,
        'title', l.title,
        'description', l.description,
        'gift_count', g.gift_count
    ) ORDER BY l.created_at DESC, l.id
), '[]'::jsonb))
FROM wishlists l
CROSS JOIN LATERAL (
    SELECT count(*) AS gift_count FROM gifts WHERE wishlist_id = l.id
) g
WHERE l.owner_id = $1
