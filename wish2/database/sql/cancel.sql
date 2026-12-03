UPDATE gifts g
SET reserved_by = NULL, reservation_id = NULL
FROM wishlists w
WHERE w.share_token = $1 AND g.wishlist_id = w.id AND g.id = $2
  AND g.reserved_by = $3 AND g.reservation_id = $4
