// This script triggers a manual test cron run
// Usage: TEST_MODE=true node scripts/test-live.js

console.log('🧪 TEST MODE - Manual Cron Run')
console.log('This would run GET /api/cron/check-inbox with TEST_MODE=true')
console.log('')
console.log('Note: In a real application, you would:')
console.log('1. Start the dev server: npm run dev')
console.log('2. Call the endpoint: curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/check-inbox')
console.log('')
console.log('Or use the built-in feature in your Next.js app to test.')
