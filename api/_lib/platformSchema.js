// Platform (SaaS) tables: plans, businesses (tenants), invoices, settings, admin users...
export const PLATFORM_COLUMN_MIGRATIONS = []

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'

export const PLATFORM_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS admins (
    id             CHAR(36) NOT NULL PRIMARY KEY,
    email          VARCHAR(190) NOT NULL UNIQUE,
    name           VARCHAR(150) NOT NULL,
    password_hash  VARCHAR(100) NOT NULL,
    role           VARCHAR(12) NOT NULL DEFAULT 'staff',
    active         TINYINT(1) NOT NULL DEFAULT 1,
    last_login     DATETIME(3) NULL,
    created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ${T}`,

  // Key/value configuration edited from the admin dashboard (payments, email, notifications, site content...).
  `CREATE TABLE IF NOT EXISTS app_settings (
    k          VARCHAR(60) NOT NULL PRIMARY KEY,
    v          MEDIUMTEXT NOT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS plans (
    id             CHAR(36) NOT NULL PRIMARY KEY,
    slug           VARCHAR(60) NOT NULL UNIQUE,
    name           VARCHAR(100) NOT NULL,
    tagline        VARCHAR(255) NULL,
    price_monthly  DECIMAL(12,2) NOT NULL DEFAULT 0,
    price_yearly   DECIMAL(12,2) NOT NULL DEFAULT 0,
    trial_days     INT NOT NULL DEFAULT 0,
    max_branches   INT NULL,
    max_users      INT NULL,
    max_products   INT NULL,
    features       JSON NOT NULL,
    highlights     JSON NOT NULL,
    popular        TINYINT(1) NOT NULL DEFAULT 0,
    active         TINYINT(1) NOT NULL DEFAULT 1,
    sort_order     INT NOT NULL DEFAULT 0,
    created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ${T}`,

  // A business using the POS. Its data lives in tables named <prefix><table>.
  `CREATE TABLE IF NOT EXISTS tenants (
    id                  CHAR(36) NOT NULL PRIMARY KEY,
    prefix              VARCHAR(20) NOT NULL UNIQUE,
    slug                VARCHAR(40) NOT NULL UNIQUE,
    business_name       VARCHAR(150) NOT NULL,
    owner_name          VARCHAR(150) NOT NULL,
    owner_email         VARCHAR(190) NOT NULL,
    owner_phone         VARCHAR(40) NULL,
    owner_password_hash VARCHAR(100) NULL,
    status              VARCHAR(12) NOT NULL DEFAULT 'pending',
    plan_id             CHAR(36) NULL,
    billing_cycle       VARCHAR(8) NOT NULL DEFAULT 'monthly',
    trial_ends_at       DATETIME(3) NULL,
    current_period_end  DATETIME(3) NULL,
    provisioned         TINYINT(1) NOT NULL DEFAULT 0,
    reminders           JSON NULL,
    notes               VARCHAR(1000) NULL,
    last_login_at       DATETIME(3) NULL,
    created_at          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX tenants_status_idx (status, current_period_end),
    INDEX tenants_email_idx (owner_email)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS invoices (
    id            CHAR(36) NOT NULL PRIMARY KEY,
    seq           BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
    number        VARCHAR(30) NULL,
    tenant_id     CHAR(36) NOT NULL,
    plan_id       CHAR(36) NULL,
    plan_name     VARCHAR(100) NULL,
    cycle         VARCHAR(8) NOT NULL DEFAULT 'monthly',
    description   VARCHAR(255) NOT NULL,
    amount        DECIMAL(12,2) NOT NULL,
    tax           DECIMAL(12,2) NOT NULL DEFAULT 0,
    total         DECIMAL(12,2) NOT NULL,
    currency      VARCHAR(6) NOT NULL DEFAULT 'LKR',
    status        VARCHAR(16) NOT NULL DEFAULT 'pending',
    method        VARCHAR(12) NULL,
    pay_token     CHAR(36) NOT NULL UNIQUE,
    payment_ref   VARCHAR(120) NULL,
    bank_note     VARCHAR(500) NULL,
    bank_slip     MEDIUMTEXT NULL,
    reject_reason VARCHAR(255) NULL,
    paid_at       DATETIME(3) NULL,
    period_start  DATETIME(3) NULL,
    period_end    DATETIME(3) NULL,
    created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX invoices_tenant_idx (tenant_id, created_at),
    INDEX invoices_status_idx (status, created_at)
  ) ${T}`,

  // In-dashboard bell for platform administrators.
  `CREATE TABLE IF NOT EXISTS notifications (
    id          CHAR(36) NOT NULL PRIMARY KEY,
    type        VARCHAR(40) NOT NULL,
    title       VARCHAR(200) NOT NULL,
    body        VARCHAR(500) NULL,
    link        VARCHAR(200) NULL,
    is_read     TINYINT(1) NOT NULL DEFAULT 0,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX notifications_idx (is_read, created_at)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS email_log (
    id          CHAR(36) NOT NULL PRIMARY KEY,
    event       VARCHAR(40) NULL,
    to_email    VARCHAR(190) NOT NULL,
    subject     VARCHAR(255) NOT NULL,
    status      VARCHAR(10) NOT NULL,
    error       VARCHAR(500) NULL,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX email_log_idx (created_at)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS contact_messages (
    id          CHAR(36) NOT NULL PRIMARY KEY,
    name        VARCHAR(150) NOT NULL,
    email       VARCHAR(190) NOT NULL,
    phone       VARCHAR(40) NULL,
    message     VARCHAR(2000) NOT NULL,
    status      VARCHAR(10) NOT NULL DEFAULT 'new',
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX contact_idx (status, created_at)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS admin_audit (
    id          CHAR(36) NOT NULL PRIMARY KEY,
    admin_id    CHAR(36) NULL,
    admin_name  VARCHAR(150) NULL,
    action      VARCHAR(60) NOT NULL,
    summary     VARCHAR(500) NOT NULL,
    ip          VARCHAR(64) NULL,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX admin_audit_idx (created_at)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS terms_acceptances (
    id           CHAR(36) NOT NULL PRIMARY KEY,
    tenant_id    CHAR(36) NOT NULL,
    business     VARCHAR(150) NOT NULL,
    name         VARCHAR(150) NOT NULL,
    email        VARCHAR(190) NOT NULL,
    accepted_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ip           VARCHAR(64) NULL,
    user_agent   VARCHAR(300) NULL,
    terms_hash   CHAR(64) NULL,
    notice       TEXT NULL,
    INDEX terms_acc_tenant (tenant_id)
  ) ${T}`,

  // First-party website analytics (no cookies, no IP stored). One row per page view / click / funnel step.
  `CREATE TABLE IF NOT EXISTS site_events (
    id        BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ts        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    vid       VARCHAR(40) NOT NULL,
    sid       VARCHAR(40) NOT NULL,
    type      VARCHAR(20) NOT NULL,
    path      VARCHAR(120) NULL,
    label     VARCHAR(120) NULL,
    value     DECIMAL(12,2) NULL,
    ref_host  VARCHAR(120) NULL,
    utm_source   VARCHAR(80) NULL,
    utm_medium   VARCHAR(80) NULL,
    utm_campaign VARCHAR(120) NULL,
    utm_content  VARCHAR(120) NULL,
    fbclid    TINYINT(1) NOT NULL DEFAULT 0,
    device    VARCHAR(10) NULL,
    country   VARCHAR(2) NULL,
    INDEX se_ts (ts),
    INDEX se_vid (vid),
    INDEX se_type_ts (type, ts)
  ) ${T}`,
]
