CREATE TABLE "route_cdn_tags" (
	"url_path" text PRIMARY KEY NOT NULL,
	"tags" text[] NOT NULL
);
--> statement-breakpoint
CREATE INDEX "route_cdn_tags_tags_idx" ON "route_cdn_tags" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "route_cdn_tags_path_prefix_idx" ON "route_cdn_tags" USING btree ("url_path" text_pattern_ops);