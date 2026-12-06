# LOCAL TEST ONLY — this secret signs tokens for the throwaway local stack. Never use it for a hosted project.
export STACK_DIR=${STACK_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}
export JWT_SECRET='local-dev-jwt-secret-for-pasihai-tests-only-0123456789'
export GOTRUE_DB_DRIVER=postgres
export DATABASE_URL='postgres://supabase_auth_admin@127.0.0.1:54329/pasihai_live?sslmode=disable&search_path=auth'
export GOTRUE_DB_DATABASE_URL="$DATABASE_URL"
export GOTRUE_DB_NAMESPACE=auth
export GOTRUE_DB_MIGRATIONS_PATH=${STACK_DIR}/gotrue-migrations
export GOTRUE_JWT_SECRET="$JWT_SECRET"
export GOTRUE_JWT_EXP=3600
export GOTRUE_JWT_AUD=authenticated
export GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated
export GOTRUE_JWT_ADMIN_ROLES=service_role
export GOTRUE_SITE_URL=http://127.0.0.1:5173
export API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1
export GOTRUE_API_HOST=127.0.0.1
export PORT=9999
export GOTRUE_MAILER_AUTOCONFIRM=true
export GOTRUE_EXTERNAL_EMAIL_ENABLED=true
export GOTRUE_DISABLE_SIGNUP=false
export GOTRUE_LOG_LEVEL=warn
export GOTRUE_RATE_LIMIT_EMAIL_SENT=1000
