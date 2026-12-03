SELECT jsonb_build_object(
    'token', w.share_token,
    'title', w.title,
    'description', w.description,
    'owner_name', u.name,
    'owned', COALESCE(w.owner_id = $2, false),
    'gifts', COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', g.id,
            'title', g.title,
            'description', g.description,
            'price_kopecks', g.price_kopecks,
            'product_url', g.product_url,
            'image_url', g.image_url
        ) || CASE
            WHEN $2 IS NULL OR w.owner_id = $2 THEN '{}'::jsonb
            WHEN g.reserved_by IS NULL THEN jsonb_build_object('availability', 'free')
            WHEN g.reserved_by = $2 THEN jsonb_build_object('availability', 'mine', 'reservation_id', g.reservation_id)
            ELSE jsonb_build_object('availability', 'taken')
        END ORDER BY g.created_at, g.id
    ) FILTER (WHERE g.id IS NOT NULL), '[]'::jsonb)
) AS wishlist
FROM wishlists w
JOIN users u ON u.id = w.owner_id
LEFT JOIN gifts g ON g.wishlist_id = w.id
WHERE w.share_token = $1
GROUP BY w.id, u.id
