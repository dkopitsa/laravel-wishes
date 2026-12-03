UPDATE gifts g
SET reserved_by = $3, reservation_id = COALESCE(g.reservation_id, gen_random_uuid())
FROM wishlists w
WHERE w.share_token = $1 AND g.wishlist_id = w.id AND g.id = $2
  AND w.owner_id <> $3 AND (g.reserved_by IS NULL OR g.reserved_by = $3)
