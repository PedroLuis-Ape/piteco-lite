//! Dedicated-connection transactions for the local SQLite database.
//!
//! tauri-plugin-sql runs every `execute`/`select` on whichever connection its
//! sqlx pool hands out. A `BEGIN` sent from JavaScript can therefore land on one
//! connection while the following statements and the `COMMIT` land on others:
//! the transaction stays open on the first connection, keeps the write lock, and
//! later writes (study sessions, progress events) fail with "database is locked".
//!
//! These commands acquire one connection from the plugin's own pool, run BEGIN,
//! every statement and COMMIT/ROLLBACK on it, and then return it to the pool.
//!
//! Two failure modes would otherwise leave the write lock held for the rest of
//! the session, so they are closed off here:
//! - a COMMIT or ROLLBACK that fails: the connection is rolled back, and if that
//!   is not certain it is closed instead of going back to the pool mid-transaction;
//! - a transaction the page abandons (reload, crash between BEGIN and COMMIT):
//!   it is rolled back once it has been idle for `ABANDONED_AFTER`.
use serde::Serialize;
use serde_json::Value as JsonValue;
use sqlx::{pool::PoolConnection, Sqlite, SqlitePool};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::State;
use tauri_plugin_sql::{DbInstances, DbPool};
use tokio::sync::Mutex;

const DATABASE_URL: &str = "sqlite:piteco.db";

/// No local operation waits this long between two statements of one transaction,
/// so a transaction idle for longer was abandoned by the page.
pub const ABANDONED_AFTER: Duration = Duration::from_secs(30);

struct OpenTransaction {
    connection: PoolConnection<Sqlite>,
    last_used: Instant,
}

#[derive(Default)]
pub struct LocalTransactions {
    next_id: AtomicU64,
    open: Mutex<HashMap<u64, OpenTransaction>>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteResult {
    rows_affected: u64,
}

fn bind_values<'q>(
    mut query: sqlx::query::Query<'q, Sqlite, sqlx::sqlite::SqliteArguments<'q>>,
    values: Vec<JsonValue>,
) -> sqlx::query::Query<'q, Sqlite, sqlx::sqlite::SqliteArguments<'q>> {
    for value in values {
        query = match value {
            JsonValue::Null => query.bind(None::<String>),
            JsonValue::Bool(flag) => query.bind(flag),
            JsonValue::String(text) => query.bind(text),
            JsonValue::Number(number) => match number.as_i64() {
                Some(integer) => query.bind(integer),
                None => query.bind(number.as_f64().unwrap_or_default()),
            },
            other => query.bind(other.to_string()),
        };
    }
    query
}

/// Ends a transaction that will not be committed. If even ROLLBACK fails, the
/// connection state is unknown, so it is closed rather than reused by the pool.
async fn discard(mut connection: PoolConnection<Sqlite>) {
    if sqlx::query("ROLLBACK")
        .execute(&mut *connection)
        .await
        .is_err()
    {
        connection.close_on_drop();
    }
}

impl LocalTransactions {
    pub async fn begin(&self, pool: &SqlitePool, immediate: bool) -> Result<u64, String> {
        self.reap_abandoned(ABANDONED_AFTER).await;
        let mut connection = pool.acquire().await.map_err(|error| error.to_string())?;
        let begin = if immediate {
            "BEGIN IMMEDIATE"
        } else {
            "BEGIN"
        };
        sqlx::query(begin)
            .execute(&mut *connection)
            .await
            .map_err(|error| error.to_string())?;
        let id = self.next_id.fetch_add(1, Ordering::SeqCst) + 1;
        self.open.lock().await.insert(
            id,
            OpenTransaction {
                connection,
                last_used: Instant::now(),
            },
        );
        Ok(id)
    }

    pub async fn execute(
        &self,
        id: u64,
        query: &str,
        values: Vec<JsonValue>,
    ) -> Result<ExecuteResult, String> {
        let mut open = self.open.lock().await;
        let transaction = open
            .get_mut(&id)
            .ok_or_else(|| format!("transaction {id} is not open"))?;
        transaction.last_used = Instant::now();
        let result = bind_values(sqlx::query(query), values)
            .execute(&mut *transaction.connection)
            .await
            .map_err(|error| error.to_string());
        transaction.last_used = Instant::now();
        Ok(ExecuteResult {
            rows_affected: result?.rows_affected(),
        })
    }

    async fn take(&self, id: u64) -> Result<PoolConnection<Sqlite>, String> {
        self.open
            .lock()
            .await
            .remove(&id)
            .map(|transaction| transaction.connection)
            .ok_or_else(|| format!("transaction {id} is not open"))
    }

    pub async fn commit(&self, id: u64) -> Result<(), String> {
        let mut connection = self.take(id).await?;
        match sqlx::query("COMMIT").execute(&mut *connection).await {
            Ok(_) => Ok(()),
            Err(error) => {
                // A failed COMMIT leaves the transaction open; never hand that back to the pool.
                discard(connection).await;
                Err(error.to_string())
            }
        }
    }

    pub async fn rollback(&self, id: u64) -> Result<(), String> {
        let connection = self.take(id).await?;
        discard(connection).await;
        Ok(())
    }

    /// Rolls back transactions idle for at least `max_idle`. Returns how many.
    pub async fn reap_abandoned(&self, max_idle: Duration) -> usize {
        let stale: Vec<PoolConnection<Sqlite>> = {
            let mut open = self.open.lock().await;
            let ids: Vec<u64> = open
                .iter()
                .filter(|(_, transaction)| transaction.last_used.elapsed() >= max_idle)
                .map(|(id, _)| *id)
                .collect();
            ids.into_iter()
                .filter_map(|id| open.remove(&id).map(|transaction| transaction.connection))
                .collect()
        };
        let count = stale.len();
        for connection in stale {
            discard(connection).await;
        }
        count
    }
}

async fn plugin_pool(instances: &DbInstances) -> Result<SqlitePool, String> {
    match instances.0.read().await.get(DATABASE_URL) {
        Some(DbPool::Sqlite(pool)) => Ok(pool.clone()),
        _ => Err("local database is not loaded".to_string()),
    }
}

#[tauri::command]
pub async fn local_tx_begin(
    instances: State<'_, DbInstances>,
    transactions: State<'_, LocalTransactions>,
    immediate: bool,
) -> Result<u64, String> {
    let pool = plugin_pool(&instances).await?;
    transactions.begin(&pool, immediate).await
}

#[tauri::command]
pub async fn local_tx_execute(
    transactions: State<'_, LocalTransactions>,
    id: u64,
    query: String,
    values: Vec<JsonValue>,
) -> Result<ExecuteResult, String> {
    transactions.execute(id, &query, values).await
}

#[tauri::command]
pub async fn local_tx_commit(
    transactions: State<'_, LocalTransactions>,
    id: u64,
) -> Result<(), String> {
    transactions.commit(id).await
}

#[tauri::command]
pub async fn local_tx_rollback(
    transactions: State<'_, LocalTransactions>,
    id: u64,
) -> Result<(), String> {
    transactions.rollback(id).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use std::str::FromStr;

    async fn pool(dir: &std::path::Path) -> SqlitePool {
        let options =
            SqliteConnectOptions::from_str(&format!("sqlite:{}", dir.join("t.db").display()))
                .unwrap()
                .create_if_missing(true)
                .busy_timeout(Duration::from_millis(200));
        let pool = SqlitePoolOptions::new()
            .max_connections(4)
            .connect_with(options)
            .await
            .unwrap();
        sqlx::query("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)")
            .execute(&pool)
            .await
            .unwrap();
        pool
    }

    async fn count(pool: &SqlitePool) -> i64 {
        sqlx::query_scalar("SELECT COUNT(*) FROM t")
            .fetch_one(pool)
            .await
            .unwrap()
    }

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir =
            std::env::temp_dir().join(format!("piteco-local-tx-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn commit_persists_and_releases_the_write_lock() {
        let dir = temp_dir("commit");
        let pool = pool(&dir).await;
        let tx = LocalTransactions::default();
        let id = tx.begin(&pool, true).await.unwrap();
        tx.execute(
            id,
            "INSERT INTO t (v) VALUES ($1)",
            vec![JsonValue::from("a")],
        )
        .await
        .unwrap();
        tx.commit(id).await.unwrap();
        assert_eq!(count(&pool).await, 1);
        // The lock is free: a plain pool write succeeds.
        sqlx::query("INSERT INTO t (v) VALUES ('b')")
            .execute(&pool)
            .await
            .unwrap();
        assert_eq!(count(&pool).await, 2);
    }

    #[tokio::test]
    async fn rollback_discards_and_releases_the_write_lock() {
        let dir = temp_dir("rollback");
        let pool = pool(&dir).await;
        let tx = LocalTransactions::default();
        let id = tx.begin(&pool, true).await.unwrap();
        tx.execute(id, "INSERT INTO t (v) VALUES ('a')", vec![])
            .await
            .unwrap();
        tx.rollback(id).await.unwrap();
        assert_eq!(count(&pool).await, 0);
        sqlx::query("INSERT INTO t (v) VALUES ('b')")
            .execute(&pool)
            .await
            .unwrap();
        assert!(
            tx.commit(id).await.is_err(),
            "a finished transaction cannot be reused"
        );
    }

    #[tokio::test]
    async fn an_abandoned_transaction_is_rolled_back_and_unblocks_writers() {
        let dir = temp_dir("abandoned");
        let pool = pool(&dir).await;
        let tx = LocalTransactions::default();
        let id = tx.begin(&pool, true).await.unwrap();
        tx.execute(id, "INSERT INTO t (v) VALUES ('lost')", vec![])
            .await
            .unwrap();
        // While it holds the write lock, other writers time out.
        assert!(sqlx::query("INSERT INTO t (v) VALUES ('x')")
            .execute(&pool)
            .await
            .is_err());
        assert_eq!(
            tx.reap_abandoned(Duration::from_secs(3600)).await,
            0,
            "recent transactions are kept"
        );
        assert_eq!(tx.reap_abandoned(Duration::ZERO).await, 1);
        sqlx::query("INSERT INTO t (v) VALUES ('after')")
            .execute(&pool)
            .await
            .unwrap();
        let values: Vec<String> = sqlx::query_scalar("SELECT v FROM t")
            .fetch_all(&pool)
            .await
            .unwrap();
        assert_eq!(values, vec!["after".to_string()]);
        assert!(tx.execute(id, "SELECT 1", vec![]).await.is_err());
    }

    #[tokio::test]
    async fn a_failed_statement_keeps_the_transaction_for_rollback() {
        let dir = temp_dir("failed");
        let pool = pool(&dir).await;
        let tx = LocalTransactions::default();
        let id = tx.begin(&pool, true).await.unwrap();
        tx.execute(id, "INSERT INTO t (v) VALUES ('a')", vec![])
            .await
            .unwrap();
        assert!(tx
            .execute(id, "INSERT INTO missing (v) VALUES ('b')", vec![])
            .await
            .is_err());
        tx.rollback(id).await.unwrap();
        assert_eq!(count(&pool).await, 0);
    }

    #[tokio::test]
    async fn a_failed_commit_never_returns_an_open_transaction_to_the_pool() {
        let dir = temp_dir("commit-fail");
        let pool = pool(&dir).await;
        sqlx::query("CREATE TABLE parent (id INTEGER PRIMARY KEY)")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query("CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED)")
            .execute(&pool)
            .await
            .unwrap();
        let tx = LocalTransactions::default();
        let id = tx.begin(&pool, true).await.unwrap();
        // Deferred foreign key: the violation is only detected at COMMIT.
        tx.execute(
            id,
            "INSERT INTO child (id, parent_id) VALUES (1, 99)",
            vec![],
        )
        .await
        .unwrap();
        assert!(tx.commit(id).await.is_err());
        // The orphan row was rolled back and every pooled connection can write again.
        let orphans: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM child")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(orphans, 0);
        for _ in 0..4 {
            sqlx::query("INSERT INTO t (v) VALUES ('ok')")
                .execute(&pool)
                .await
                .unwrap();
        }
    }
}
