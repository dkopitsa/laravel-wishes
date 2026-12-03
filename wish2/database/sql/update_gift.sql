UPDATE gifts g
SET title = $4::text,
    description = $5::text,
    price_kopecks = $6,
    product_url = $7::text,
    image_url = $8::text,
    content_version = CASE
        WHEN (g.title, g.description, g.price_kopecks, g.product_url, g.image_url)
            IS DISTINCT FROM ($4::text, $5::text, $6, $7::text, $8::text) THEN gen_random_uuid()
        ELSE g.content_version
    END
FROM wishlists w
WHERE w.share_token = $1 AND g.wishlist_id = w.id AND g.owner_id = $2 AND g.id = $3
