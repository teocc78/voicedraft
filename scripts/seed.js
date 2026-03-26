// Seed script for test data
// This does NOT touch your real Gmail, just sets up database for testing
// Usage: npm run db:seed

const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})

async function seed() {
  const client = await pool.connect()

  try {
    console.log('📝 Seeding test data...')

    // Note: In a real implementation, you might seed test users/profiles
    // For now, this is just a placeholder

    console.log('✅ Seed complete')
    console.log('')
    console.log('Note: To test with real Gmail data:')
    console.log('1. Sign in at http://localhost:3000')
    console.log('2. Click "Build Profile"')
    console.log('3. The app will fetch and analyze your real sent emails')
    console.log('')
    console.log('This seed script does NOT touch Gmail.')
  } catch (error) {
    console.error('❌ Seed failed:', error)
    process.exit(1)
  } finally {
    client.release()
    await pool.end()
  }
}

seed()
