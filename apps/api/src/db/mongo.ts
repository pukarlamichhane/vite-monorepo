import { MongoClient, type Db } from "mongodb"

import { config } from "../config.js"

let client: MongoClient | null = null
let database: Db | null = null

export async function getDb(): Promise<Db> {
  if (database) return database
  client = new MongoClient(config.mongo.url, { maxPoolSize: 20 })
  await client.connect()
  database = client.db(config.mongo.dbName)
  return database
}

export async function ensureMongoIndexes(): Promise<void> {
  const db = await getDb()
  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("users").createIndex({ tenant_id: 1, role_id: 1 }),
    db.collection("roles").createIndex({ tenant_id: 1, key: 1 }, { unique: true }),
    db.collection("groups").createIndex({ tenant_id: 1, name: 1 }),
    db.collection("groups").createIndex({ tenant_id: 1, member_ids: 1 }),
    db.collection("dashboards").createIndex({ tenant_id: 1, owner_id: 1 }),
    db.collection("visualizations").createIndex({ tenant_id: 1, owner_id: 1 }),
    db.collection("saved_searches").createIndex({ tenant_id: 1, owner_id: 1 }),
    db.collection("streams").createIndex({ tenant_id: 1, owner_id: 1 }),
    db.collection("resource_permissions").createIndex(
      { tenant_id: 1, resource_type: 1, resource_id: 1, subject_type: 1, subject_id: 1 },
      { unique: true }
    ),
    db.collection("audit_logs").createIndex({ tenant_id: 1, created_at: -1 }),
    db.collection("audit_logs").createIndex({ tenant_id: 1, action: 1 }),
    db.collection("api_keys").createIndex({ key_hash: 1 }, { unique: true }),
    db.collection("data_sources").createIndex({ tenant_id: 1 }),
    db.collection("retention_policies").createIndex({ tenant_id: 1 }),
  ])
}

export async function closeMongo(): Promise<void> {
  if (client) {
    await client.close()
    client = null
    database = null
  }
}
