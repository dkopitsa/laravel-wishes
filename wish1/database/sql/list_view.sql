SELECT jsonb_build_object(
    'title', l.title,
    'description', l.description,
    'owner_name', u.name,
    'is_owner', COALESCE(l.owner_id = $2, false),
    'gifts', g.items
) || CASE WHEN l.owner_id = $2 THEN
    jsonb_build_object('id', l.id, 'share_token', l.share_token)
ELSE '{}'::jsonb END
FROM wishlists l
JOIN users u ON u.id = l.owner_id
CROSS JOIN LATERAL (
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', gift.id,
            'title', gift.title,
            'description', gift.description,
            'price_kopecks', gift.price_kopecks,
            'product_url', gift.product_url,
            'image_url', gift.image_url
        ) || CASE WHEN $2 IS NOT NULL AND l.owner_id <> $2 THEN
            jsonb_build_object('reservation', CASE
                WHEN r.booked_by = $2 THEN 'mine'
                WHEN r.booked_by IS NOT NULL THEN 'taken'
                ELSE 'available'
            END)
        ELSE '{}'::jsonb END
        ORDER BY gift.created_at, gift.id
    ), '[]'::jsonb) AS items
    FROM gifts gift
    LEFT JOIN reservations r ON r.gift_id = gift.id AND $2 IS NOT NULL AND l.owner_id <> $2
    WHERE gift.wishlist_id = l.id
) g
WHERE ($3 AND l.share_token = $1) OR (NOT $3 AND l.id = $1 AND l.owner_id = $2)
