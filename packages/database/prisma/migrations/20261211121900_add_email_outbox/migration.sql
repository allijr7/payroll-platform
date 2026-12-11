-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "email_outbox" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "sentTo" TEXT,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_outbox_notificationId_key" ON "email_outbox"("notificationId");

-- CreateIndex
CREATE INDEX "email_outbox_status_nextAttemptAt_idx" ON "email_outbox"("status", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "notifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Rules for the email outbox, kept in the database so they hold however a row is changed.

-- An email recorded as sent must say when and to whom.
ALTER TABLE "email_outbox"
  ADD CONSTRAINT email_outbox_sent_has_details
  CHECK (status <> 'SENT' OR ("sentAt" IS NOT NULL AND "sentTo" IS NOT NULL));

ALTER TABLE "email_outbox"
  ADD CONSTRAINT email_outbox_attempts_not_negative CHECK (attempts >= 0);

-- Which notification an email belongs to never changes, and an email that has been SENT is final: it cannot be
-- put back in the queue (which would send it twice), changed to something else, or be given a different recipient.
CREATE FUNCTION email_outbox_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."notificationId" IS DISTINCT FROM OLD."notificationId" OR NEW."organizationId" IS DISTINCT FROM OLD."organizationId" THEN
    RAISE EXCEPTION 'email_outbox_immutable: an email cannot be moved to another notification'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'email_outbox_immutable';
  END IF;
  IF OLD.status = 'SENT' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW."sentTo" IS DISTINCT FROM OLD."sentTo" OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt") THEN
    RAISE EXCEPTION 'email_outbox_already_sent: an email that has been sent cannot be changed'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'email_outbox_already_sent';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER email_outbox_guard BEFORE UPDATE ON "email_outbox"
  FOR EACH ROW EXECUTE FUNCTION email_outbox_guard();