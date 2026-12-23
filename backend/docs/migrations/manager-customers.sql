ALTER TABLE `user`
    ADD COLUMN contact_only BIT NULL,
    ADD COLUMN contact_email VARCHAR(100) NULL,
    ADD COLUMN customer_creation_key VARCHAR(80) NULL,
    ADD COLUMN customer_creation_fingerprint VARCHAR(64) NULL,
    ADD COLUMN archived_at DATETIME(6) NULL,
    ADD COLUMN archived_by INT NULL,
    ADD COLUMN customer_projection_pending BIT NULL,
    ADD UNIQUE KEY uk_user_contact_email (contact_email),
    ADD UNIQUE KEY uk_user_customer_creation_key (customer_creation_key);
