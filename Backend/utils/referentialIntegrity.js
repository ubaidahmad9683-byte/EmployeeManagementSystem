async function hasReferencingRecords(connection, tableName, columnName, recordId) {
  const [references] = await connection.execute(
    `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
     FROM information_schema.KEY_COLUMN_USAGE
     WHERE REFERENCED_TABLE_SCHEMA = DATABASE()
       AND REFERENCED_TABLE_NAME = ?
       AND REFERENCED_COLUMN_NAME = ?`,
    [tableName, columnName],
  );

  for (const reference of references) {
    const table = `\`${String(reference.tableName).replace(/`/g, "``")}\``;
    const column = `\`${String(reference.columnName).replace(/`/g, "``")}\``;
    const [rows] = await connection.execute(
      `SELECT 1 FROM ${table} WHERE ${column} = ? LIMIT 1`,
      [recordId],
    );
    if (rows.length) return true;
  }
  return false;
}

module.exports = { hasReferencingRecords };
