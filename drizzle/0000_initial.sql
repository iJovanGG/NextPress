CREATE EXTENSION IF NOT EXISTS ltree;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."addon_status" AS ENUM('active', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."addon_type" AS ENUM('plugin', 'theme');--> statement-breakpoint
CREATE TYPE "public"."file_upload_status" AS ENUM('pending', 'ready', 'failed', 'committed', 'to_be_deleted', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."file_upload_visibility" AS ENUM('public', 'private');--> statement-breakpoint
CREATE TYPE "public"."media_status" AS ENUM('pending', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."menu_item_type" AS ENUM('customUrl', 'route', 'functional');--> statement-breakpoint
CREATE TYPE "public"."page_status" AS ENUM('draft', 'published', 'trash');--> statement-breakpoint
CREATE TYPE "public"."route_type" AS ENUM('canonical', 'fallback', 'redirect');--> statement-breakpoint
CREATE TABLE "addons" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" "addon_type" DEFAULT 'plugin' NOT NULL,
	"name_label" text,
	"description" text,
	"version" text,
	"sha" text,
	"download_location" text,
	"status" "addon_status" DEFAULT 'inactive' NOT NULL,
	"added_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "addons_type_name_version_unique" UNIQUE("type","name","version")
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role_name" text NOT NULL,
	"profile_image_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "file_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_id" integer,
	"key" text NOT NULL,
	"status" "file_upload_status" DEFAULT 'pending' NOT NULL,
	"visibility" "file_upload_visibility" DEFAULT 'public' NOT NULL,
	"upload_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_until" timestamp with time zone,
	"scope" text,
	"file_data" jsonb,
	CONSTRAINT "file_uploads_owner_or_deadline" CHECK ("file_uploads"."media_id" IS NOT NULL OR "file_uploads"."valid_until" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "forms" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"name" text NOT NULL,
	"submit_label" text NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"options" jsonb DEFAULT '{"type":"contact","sendTo":"","sendConfirmation":false,"confirmationField":"","targetUrl":"","successText":[],"sendAgain":false,"sendAgainLabel":"Send again","botDetection":true,"rateLimit":{"enabled":true,"count":5,"minutes":10}}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forms_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "form_submission_uploads" (
	"submission_id" integer NOT NULL,
	"upload_id" uuid NOT NULL,
	CONSTRAINT "form_submission_uploads_submission_id_upload_id_pk" PRIMARY KEY("submission_id","upload_id")
);
--> statement-breakpoint
CREATE TABLE "form_submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"form_id" integer NOT NULL,
	"user_id" text,
	"fields" jsonb NOT NULL,
	"submitted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_by" text,
	"read_by_date" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "mail_templates" (
	"name" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"description" text NOT NULL,
	"subject" text NOT NULL,
	"html_content" text NOT NULL,
	"text_content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"width" integer,
	"height" integer,
	"alt" text,
	"user_id" text,
	"status" "media_status" DEFAULT 'pending' NOT NULL,
	"variants" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"menu_name" text NOT NULL,
	"parent_id" integer,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"menu_item_type" "menu_item_type" NOT NULL,
	"route_id" integer,
	"custom_url" text,
	"functional_menu_item_name" text,
	"open_in_new_tab" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"instance_id" text NOT NULL,
	"channel" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_element_role_permissions" (
	"element_id" text PRIMARY KEY NOT NULL,
	"allowed_roles" text[] DEFAULT '{}' NOT NULL,
	"blocked_roles" text[] DEFAULT '{}' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_terms" (
	"id" serial PRIMARY KEY NOT NULL,
	"page_id" integer NOT NULL,
	"term_id" integer NOT NULL,
	"sort_order" numeric NOT NULL,
	CONSTRAINT "page_terms_page_term_unique" UNIQUE("page_id","term_id")
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(255) NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"status" "page_status" DEFAULT 'draft' NOT NULL,
	"page_type" text DEFAULT 'page' NOT NULL,
	"content" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"elements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"style_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"special_type" text,
	"route_id" integer,
	"author_id" text NOT NULL,
	"published_at" timestamp (3) with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" serial PRIMARY KEY NOT NULL,
	"ref_id" integer,
	"slug" varchar(255) NOT NULL,
	"route_type" "route_type" DEFAULT 'canonical' NOT NULL,
	"target_type" text NOT NULL,
	"target_id" integer,
	"url_path" text DEFAULT '' NOT NULL,
	"fallback_id" integer,
	"label" text,
	"tree_path" "ltree" DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "routes_url_target_unique" UNIQUE NULLS NOT DISTINCT("url_path","target_type","target_id"),
	CONSTRAINT "routes_redirect_ref_check" CHECK ("routes"."route_type" <> 'redirect' or "routes"."ref_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "site_options" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"target" text NOT NULL,
	"type" text NOT NULL,
	"source" text DEFAULT 'core' NOT NULL,
	"content" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"style_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"template_options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"elements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "templates_target_type_pk" PRIMARY KEY("target","type")
);
--> statement-breakpoint
CREATE TABLE "terms" (
	"id" serial PRIMARY KEY NOT NULL,
	"taxonomy" text NOT NULL,
	"parent_id" integer,
	"tree_path" "ltree" DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"slug" varchar(255) NOT NULL,
	"route_id" integer,
	"term_options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "terms_taxonomy_slug_unique" UNIQUE("taxonomy","slug")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_profile_image_id_media_id_fk" FOREIGN KEY ("profile_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_uploads" ADD CONSTRAINT "file_uploads_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submission_uploads" ADD CONSTRAINT "form_submission_uploads_submission_id_form_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."form_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submission_uploads" ADD CONSTRAINT "form_submission_uploads_upload_id_file_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."file_uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_read_by_user_id_fk" FOREIGN KEY ("read_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_parent_id_menu_items_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_terms" ADD CONSTRAINT "page_terms_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_terms" ADD CONSTRAINT "page_terms_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_ref_id_routes_id_fk" FOREIGN KEY ("ref_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_fallback_id_routes_id_fk" FOREIGN KEY ("fallback_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms" ADD CONSTRAINT "terms_parent_id_terms_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."terms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms" ADD CONSTRAINT "terms_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "addons_one_active_per_name" ON "addons" USING btree ("type","name") WHERE "addons"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "addons_one_shipped_per_name" ON "addons" USING btree ("type","name") WHERE "addons"."download_location" is null;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "file_uploads_pending_created_at_idx" ON "file_uploads" USING btree ("created_at") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "file_uploads_media_id_idx" ON "file_uploads" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "file_uploads_ready_valid_until_idx" ON "file_uploads" USING btree ("valid_until") WHERE status = 'ready';--> statement-breakpoint
CREATE INDEX "file_uploads_to_be_deleted_created_at_idx" ON "file_uploads" USING btree ("created_at") WHERE status = 'to_be_deleted';--> statement-breakpoint
CREATE INDEX "form_submissions_form_created_idx" ON "form_submissions" USING btree ("form_id","created_at","id");--> statement-breakpoint
CREATE INDEX "media_status_created_mime_idx" ON "media" USING btree ("status","created_at" DESC NULLS FIRST,"mime_type");--> statement-breakpoint
CREATE INDEX "media_user_id_idx" ON "media" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "media_filename_trgm_idx" ON "media" USING gin ("filename" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "menu_items_menu_name_idx" ON "menu_items" USING btree ("menu_name");--> statement-breakpoint
CREATE INDEX "menu_items_parent_id_idx" ON "menu_items" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "page_terms_term_order_idx" ON "page_terms" USING btree ("term_id","sort_order","page_id");--> statement-breakpoint
CREATE INDEX "pages_status_idx" ON "pages" USING btree ("status");--> statement-breakpoint
CREATE INDEX "pages_published_idx" ON "pages" USING btree ("published_at","id") WHERE "pages"."status" = 'published';--> statement-breakpoint
CREATE INDEX "pages_type_published_idx" ON "pages" USING btree ("page_type","published_at","id") WHERE "pages"."status" = 'published';--> statement-breakpoint
CREATE INDEX "pages_title_trgm_idx" ON "pages" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "pages_type_updated_idx" ON "pages" USING btree ("page_type","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pages_type_slug_idx" ON "pages" USING btree ("page_type","slug") WHERE "pages"."status" <> 'trash';--> statement-breakpoint
CREATE UNIQUE INDEX "pages_special_type_idx" ON "pages" USING btree ("special_type") WHERE "pages"."special_type" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "routes_canonical_target_idx" ON "routes" USING btree ("target_type","target_id") WHERE "routes"."route_type" <> 'redirect';--> statement-breakpoint
CREATE UNIQUE INDEX "routes_canonical_url_idx" ON "routes" USING btree ("url_path","target_type") WHERE "routes"."route_type" <> 'redirect';--> statement-breakpoint
CREATE INDEX "routes_ref_id_idx" ON "routes" USING btree ("ref_id");--> statement-breakpoint
CREATE INDEX "routes_tree_path_idx" ON "routes" USING gist ("tree_path");--> statement-breakpoint
CREATE INDEX "templates_source_idx" ON "templates" USING btree ("source");--> statement-breakpoint
CREATE INDEX "terms_parent_id_idx" ON "terms" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "terms_taxonomy_tree_idx" ON "terms" USING btree ("taxonomy","tree_path");--> statement-breakpoint
CREATE INDEX "terms_tree_path_idx" ON "terms" USING gist ("tree_path");--> statement-breakpoint
CREATE INDEX "terms_term_options_idx" ON "terms" USING gin ("term_options");--> statement-breakpoint
-- Sets a canonical or fallback row's paths from its parent on insert. moveRoute and deleteRoute rewrite them later.
CREATE FUNCTION routes_set_path() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_path ltree;
  parent_url text;
BEGIN
  IF NEW.route_type = 'redirect' THEN
    RETURN NEW;
  END IF;

  IF NEW.ref_id IS NULL THEN
    NEW.tree_path := NEW.id::text::ltree;
    NEW.url_path := NEW.slug;
    RETURN NEW;
  END IF;

  SELECT tree_path, url_path INTO parent_path, parent_url
    FROM routes WHERE id = NEW.ref_id AND route_type = 'canonical';
  IF parent_path IS NULL THEN
    RAISE EXCEPTION 'route parent % does not exist', NEW.ref_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  NEW.tree_path := parent_path || NEW.id::text;
  NEW.url_path := parent_url || '/' || NEW.slug;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER routes_set_path BEFORE INSERT ON routes
  FOR EACH ROW EXECUTE FUNCTION routes_set_path();--> statement-breakpoint
CREATE FUNCTION routes_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER routes_touch_updated_at BEFORE UPDATE ON routes
  FOR EACH ROW EXECUTE FUNCTION routes_touch_updated_at();--> statement-breakpoint
-- Sets tree_path from the parent's on insert. updateTerm and deleteTerm rewrite it on a move.
CREATE FUNCTION terms_set_path() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_path ltree;
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.tree_path := NEW.id::text::ltree;
    RETURN NEW;
  END IF;

  SELECT tree_path INTO parent_path
    FROM terms WHERE id = NEW.parent_id AND taxonomy = NEW.taxonomy;
  IF parent_path IS NULL THEN
    RAISE EXCEPTION 'term parent % does not exist in taxonomy %', NEW.parent_id, NEW.taxonomy;
  END IF;

  NEW.tree_path := parent_path || NEW.id::text;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER terms_set_path BEFORE INSERT ON terms
  FOR EACH ROW EXECUTE FUNCTION terms_set_path();--> statement-breakpoint
-- Every delete path removes the links by cascade, so the uploads are marked in the transaction of the delete.
CREATE FUNCTION form_submission_uploads_mark_deleted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE file_uploads
    SET status = 'to_be_deleted'
    WHERE status = 'committed' AND id IN (SELECT upload_id FROM deleted_links);
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER form_submission_uploads_mark_deleted AFTER DELETE ON form_submission_uploads
  REFERENCING OLD TABLE AS deleted_links
  FOR EACH STATEMENT EXECUTE FUNCTION form_submission_uploads_mark_deleted();