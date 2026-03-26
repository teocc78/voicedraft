const fs = require('fs')
const path = require('path')
const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})

async function migrate() {
  const client = await pool.connect()

  try {
    const migrationFile = path.join(
      __dirname,
      '../migrations/001_init.sql'
    )
    const sql = fs.readFileSync(migrationFile, 'utf-8')

    console.log('Running migrations...')
    await client.query(sql)
    console.log('✅ Migrations complete')
  } catch (error) {
    console.error('❌ Migration failed:', error)
    process.exit(1)
  } finally {
    client.release()
    await pool.end()
  }
}

migrate()
