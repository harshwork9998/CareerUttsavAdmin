-- Event-specific stall allocations (Admin-owned, one row per stall identifier).

CREATE TABLE "partner_event_stall_allocations" (
    "id" TEXT NOT NULL,
    "partnership_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "identifier_key" TEXT NOT NULL,
    "stall_size_option" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "partner_event_stall_allocations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "partner_event_stall_allocations_event_id_identifier_key_key"
ON "partner_event_stall_allocations"("event_id", "identifier_key");

CREATE UNIQUE INDEX "partner_event_stall_allocations_partnership_id_identifier_key_key"
ON "partner_event_stall_allocations"("partnership_id", "identifier_key");

CREATE INDEX "partner_event_stall_allocations_partnership_id_idx"
ON "partner_event_stall_allocations"("partnership_id");

ALTER TABLE "partner_event_stall_allocations"
ADD CONSTRAINT "partner_event_stall_allocations_partnership_id_fkey"
FOREIGN KEY ("partnership_id") REFERENCES "partner_event_partnerships"("id")
ON DELETE CASCADE ON UPDATE CASCADE;