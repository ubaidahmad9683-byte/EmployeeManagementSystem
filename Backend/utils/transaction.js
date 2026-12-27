async function rollbackAfterFailure(connection, cause, operation) {
  try {
    await connection.rollback();
    return null;
  } catch (rollbackError) {
    const code = rollbackError.code || rollbackError.name || "UNKNOWN";
    console.error(`${operation} rollback failed (${code}).`);
    return new AggregateError(
      [cause, rollbackError],
      `${operation} failed and its transaction could not be rolled back.`,
      { cause },
    );
  }
}

async function withTransaction(pool, work, operation = "MySQL transaction") {
  const connection = await pool.getConnection();
  let transactionOpen = false;
  try {
    await connection.beginTransaction();
    transactionOpen = true;
    const result = await work(connection);
    await connection.commit();
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) {
      const rollbackError = await rollbackAfterFailure(connection, error, operation);
      if (rollbackError) throw rollbackError;
    }
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { rollbackAfterFailure, withTransaction };
