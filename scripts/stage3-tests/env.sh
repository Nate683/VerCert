export DATABASE_URL=postgresql://demo:demo@db.demo.invalid/demo
export SESSION_SECRET=demo-session-secret UNSUBSCRIBE_SECRET=demo-unsub TOTP_ENCRYPTION_KEY=
export COA_AI_EXTRACTION_ENABLED= RESEND_API_KEY= RESEND_WEBHOOK_SECRET= ANTHROPIC_API_KEY= ANTHROPIC_MODEL= BLOB_READ_WRITE_TOKEN= VERCEL_OIDC_TOKEN=
export COINBASE_COMMERCE_API_KEY= COINBASE_COMMERCE_WEBHOOK_SECRET= TWILIO_ACCOUNT_SID= TWILIO_AUTH_TOKEN= TWILIO_FROM_NUMBER=
export SMTP_HOST= SMTP_PASSWORD= SMTP_PORT= SMTP_USER= CRON_SECRET=demo-cron EMAIL_FROM= MARKETING_EMAIL_FROM=
export BANK_ACCOUNT_NAME="Demo LLC" BANK_NAME="Demo Bank" BANK_ACCOUNT_NUMBER=000123 BANK_ROUTING_NUMBER=000000000 BANK_SWIFT_BIC= BANK_ACCOUNT_TYPE=Checking
export NEXT_PUBLIC_SITE_URL=http://localhost:3300 NEXT_PUBLIC_CRYPTO_CHECKOUT_ENABLED= NEXT_PUBLIC_COA_LOOKUP_ENABLED=
export NODE_OPTIONS="--require $(cygpath -m "$(dirname "${BASH_SOURCE[0]}")")/guard.cjs"
# Mock-provider opt-in (2026-12-18; t-coa-ai-authority.mjs only). Default: AI stays OFF (empty key above). With
# TEST_AI_MOCK_URL=http://127.0.0.1:<port> the server gets a NON-secret dummy key and that local base URL; any other value
# is refused. The network guard (guard.cjs) blocks every non-local host regardless, so no real provider is reachable.
if [ -n "${TEST_AI_MOCK_URL:-}" ]; then
  case "$TEST_AI_MOCK_URL" in
    http://127.0.0.1:[0-9]*) export ANTHROPIC_API_KEY="mock-key-not-a-secret" ANTHROPIC_BASE_URL="$TEST_AI_MOCK_URL" COA_AI_TIMEOUT_MS=5000
      # Certificate AI also needs its own switch (production deployment safeguard); set only with TEST_AI_ENABLE=1.
      if [ "${TEST_AI_ENABLE:-}" = "1" ]; then export COA_AI_EXTRACTION_ENABLED=true; fi ;;
    *) echo "env.sh: TEST_AI_MOCK_URL must be http://127.0.0.1:<port> — refusing" >&2; exit 1 ;;
  esac
fi
