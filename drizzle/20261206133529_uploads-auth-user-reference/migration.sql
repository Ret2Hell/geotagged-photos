-- Pending uploads are transient, so deleting a user removes them instead of blocking.
ALTER TABLE "public"."uploads"
    ADD CONSTRAINT "uploads_owner_auth_user_fk"
    FOREIGN KEY ("owner_id") REFERENCES "neon_auth"."user" ("id") ON DELETE CASCADE;
