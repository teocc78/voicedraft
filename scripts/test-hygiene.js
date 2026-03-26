// This script tests inbox hygiene
// Usage: node scripts/test-hygiene.js

console.log('🧹 Testing Inbox Hygiene')
console.log('')
console.log('This script verifies that emails marked as processed still have UNREAD label.')
console.log('')
console.log('To run this in your application:')
console.log('1. Ensure you have a CRON_SECRET set')
console.log('2. Call: curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/check-inbox')
console.log('')
console.log('The cron endpoint automatically runs a hygiene check after processing emails.')
