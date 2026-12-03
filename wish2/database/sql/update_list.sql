UPDATE wishlists
SET title = $3::text,
    description = $4::text,
    content_version = CASE
        WHEN (title, description) IS DISTINCT FROM ($3::text, $4::text) THEN gen_random_uuid()
        ELSE content_version
    END
WHERE share_token = $1 AND owner_id = $2
