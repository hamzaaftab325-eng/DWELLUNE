# Phase 14 — QA email and recovery operations

Production notifications remain disabled. The Gmail adapter is explicitly restricted to a QA mode and the configured test recipient. Do not copy production accounts, customer data, or secrets into QA.

## Gmail delivery (QA only)

Configure these server-side values in the isolated QA environment, never in Production or NEXT_PUBLIC variables:

- DWELLUNE_GMAIL_USER — the owner's confirmed Dwellune Gmail address.
- DWELLUNE_GMAIL_APP_PASSWORD — the Google-generated 16-character App Password. Store as a secret, not in source or logs.
- DWELLUNE_EMAIL_TEST_TO — the designated QA inbox.
- DWELLUNE_EMAIL_MODE=qa.
- DWELLUNE_QA_SUPABASE_ORIGIN — exactly the origin of the isolated Supabase API used by SUPABASE_URL.
- DWELLUNE_EMAIL_TEST_ENABLED=true enables the owner preview-send path in QA.
- DWELLUNE_EMAIL_ENABLED=true enables the queued worker in QA.
- CRON_SECRET — independent random server-only worker authorization secret.

The saved notification sender address must match the authenticated Gmail account. Enable the confirmation event in QA, create an isolated COD order with the designated recipient, then run the authorized internal worker. Confirm the actual inbox message, subject, reference, amount, sender and one-message count after retrying the same request. An SMTP acceptance response is not delivery evidence.

SMTP: smtp.gmail.com:587, STARTTLS required, certificate verification enabled. The worker uses a durable unique order/event row, short lease and deterministic Message-ID. SMTP has no provider idempotency key: a known temporary rejection or definite pre-DATA connection failure is retryable, but an expired lease or ambiguous post-DATA result is terminal for manual review. The preview-send path has a durable reservation per revision/event/day/inbox. Do not manually resend until the inbox has been checked.

The Gmail QA-only adapter intentionally does not enable production sending. A future production delivery provider/configuration must be approved separately.

## Backup and restore runbook

Tool: scripts/backup_recovery.py. Requirements: Python 3 with tarfile extraction filters, PostgreSQL 17 client tools, OpenSSL 3, an authorized database connection, provider credentials for the Storage and Cloudinary originals, an owner-generated recipient encryption certificate, and an approved private destination. Use a compatible local PostgreSQL target with required roles/extensions already prepared. The backup includes the database (including Auth/Storage metadata where accessible), object bytes for every row in storage.objects, and original Cloudinary catalog assets by immutable asset ID and recorded version. A missing original or changed inventory fails capture; provider settings and external accounts themselves are not recreated by database restoration.

Set PGHOST, PGPORT, PGUSER, PGDATABASE and the appropriate protected PGPASSFILE/PGSSLMODE. Set DWELLUNE_BACKUP_SUPABASE_ORIGIN, DWELLUNE_BACKUP_STORAGE_KEY, DWELLUNE_BACKUP_CLOUDINARY_CLOUD, DWELLUNE_BACKUP_CLOUDINARY_KEY, DWELLUNE_BACKUP_CLOUDINARY_SECRET in the backup runner secret store. Do not pass secret values on the command line. Production capture requires DWELLUNE_BACKUP_APPROVED=true after destination approval. The tool writes a CMS AES-256-GCM encrypted archive to an existing destination; it does not upload or schedule anything automatically. Keep the private decryption key offline and separate from the destination. Capture uses a PostgreSQL dump snapshot and checks media inventory before/after; coordinate media-changing writes during the backup window because cross-provider atomicity cannot be guaranteed.

Example commands (paths are placeholders, not live credentials):

    python3 scripts/backup_recovery.py capture --destination /approved/private/staging --certificate /secure/recipient-cert.pem

    PGHOST=127.0.0.1 PGDATABASE=dwellune_qa_restore_example python3 scripts/backup_recovery.py restore --archive /approved/private/staging/archive.cms --destination /new/private/restore-directory --certificate /secure/recipient-cert.pem --private-key /offline/private-key.pem

Restore refuses non-loopback or non-QA database names, alternate host configuration and non-empty targets. It authenticates encrypted data, validates file hashes, restores SQL transactionally and reconstructs verified originals and inventory in a private directory. Re-upload recovered media only into an authorized isolated provider environment, using the manifest mapping. Do not restore over production. A database dump does not recreate managed-provider configuration, global roles/passwords or external identity/email settings.

Proposed destination (awaiting owner approval): dedicated private Cloudflare R2 Standard bucket dwellune-backups, encrypted archives only, daily at 02:00 Asia/Karachi, retain seven daily and four weekly copies. Run a monthly isolated restore and record archive date, file counts, checksums, restore duration, success/failure. Confirm storage/operation quota before scheduling; do not enable a paid plan or transfer production data without approval.

## QA evidence

Local native Supabase Auth v2.199.0 and PostgreSQL 17.12: disposable owner signup and initial sign-in, actual local recovery email and PKCE link exchange, password reset and old-password rejection, TOTP enrollment, invalid TOTP rejection, real AAL1 denial, AAL2 authorization, backup authenticator recovery and primary factor removal passed. Hosted Auth and hosted email delivery remain separate required gates. The full browser account automation was blocked by the execution tool; do not treat direct native Auth tests as the full application browser result.

Local SMTP: real STARTTLS authentication against an isolated SMTP server, actual COD order confirmed event, disabled placed event, parsed inbox delivery and duplicate order/claim prevention passed. This is not a real Gmail delivery.

Isolated backup: actual PostgreSQL dump/restore of the migrated schema, one synthetic Storage object, one synthetic Cloudinary original, four manifest checksums, byte equality, tampered encrypted archive rejection, non-QA restore denial and unapproved production capture denial passed. No production data transferred; production schedule, retention and coverage remain unverified.

Release remains HOLD until real hosted/QA delivery and backup evidence, outstanding browser Auth acceptance, and final applicable verification pass.
