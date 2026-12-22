const { spawnSync } = require("child_process");
const path = require("path");
const mysql = require(path.resolve(__dirname, "../Backend/node_modules/mysql2/promise"));
require(path.resolve(__dirname, "../Backend/node_modules/dotenv")).config({
  path: path.resolve(__dirname, "../Backend/.env"),
});

const sqlServer = process.env.SQL_SERVER || "DESKTOP-8T86VC6";
const sqlDatabase = process.env.SQL_DATABASE || "ERPDelivery";
const sqlcmd = "C:\\Program Files\\Microsoft SQL Server\\Client SDK\\ODBC\\170\\Tools\\Binn\\SQLCMD.EXE";

const q = (value) => `\`${String(value).replace(/`/g, "``")}\``;

function sqlJson(query) {
  const result = spawnSync(sqlcmd, [
    "-S", sqlServer,
    "-E",
    "-d", sqlDatabase,
    "-y", "0",
    "-Y", "0",
    "-w", "65535",
    "-Q", `SET NOCOUNT ON; ${query}`,
  ], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  const output = (result.stdout || "").replace(/\r?\n/g, "");
  const start = output.indexOf("[");
  if (start < 0) return [];
  return JSON.parse(output.slice(start));
}

function mysqlType(column) {
  const type = String(column.DATA_TYPE).toLowerCase();
  const length = Number(column.CHARACTER_MAXIMUM_LENGTH || 0);
  if (type === "uniqueidentifier") return "CHAR(36)";
  if (["nvarchar", "nchar", "varchar", "char"].includes(type)) {
    if (length === -1) return type.includes("var") || type === "nvarchar" ? "LONGTEXT" : "TEXT";
    const kind = type === "nchar" || type === "char" ? "CHAR" : "VARCHAR";
    return `${kind}(${length})`;
  }
  if (["ntext", "text", "xml"].includes(type)) return "LONGTEXT";
  if (["varbinary", "binary", "image"].includes(type)) {
    return length === -1 ? "LONGBLOB" : length ? `VARBINARY(${length})` : "LONGBLOB";
  }
  if (type === "timestamp") return "BINARY(8)";
  if (["decimal", "numeric"].includes(type)) return `DECIMAL(${column.NUMERIC_PRECISION},${column.NUMERIC_SCALE || 0})`;
  if (type === "tinyint") return "TINYINT UNSIGNED";
  if (type === "smallint") return "SMALLINT";
  if (type === "int") return "INT";
  if (type === "bigint") return "BIGINT";
  if (type === "bit") return "TINYINT(1)";
  if (type === "float") return "DOUBLE";
  if (type === "real") return "FLOAT";
  if (["datetime", "datetime2", "smalldatetime", "datetimeoffset"].includes(type)) return "DATETIME(6)";
  if (type === "date") return "DATE";
  if (type === "time") return "TIME(6)";
  if (type === "money") return "DECIMAL(19,4)";
  if (type === "smallmoney") return "DECIMAL(10,4)";
  throw new Error(`Unsupported SQL Server type ${type}`);
}

async function main() {
  const target = await mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: "utf8mb4",
    waitForConnections: true,
  });
  const [targetTables] = await target.query(
    "SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema=?",
    [process.env.DB_NAME],
  );
  if (targetTables[0].count !== 0) throw new Error("Target database is not empty");

  const tables = sqlJson(
    "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE='BASE TABLE' AND TABLE_SCHEMA='dbo' ORDER BY TABLE_NAME FOR JSON PATH;",
  ).map((row) => row.TABLE_NAME);

  await target.query("SET FOREIGN_KEY_CHECKS=0");
  for (const table of tables) {
    const escaped = table.replace(/'/g, "''");
    const columns = sqlJson(`
      SELECT c.COLUMN_NAME,c.DATA_TYPE,c.IS_NULLABLE,c.CHARACTER_MAXIMUM_LENGTH,
             c.NUMERIC_PRECISION,c.NUMERIC_SCALE,
             COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA)+'.'+QUOTENAME(c.TABLE_NAME)),c.COLUMN_NAME,'IsIdentity') AS IS_IDENTITY
      FROM INFORMATION_SCHEMA.COLUMNS c
      WHERE c.TABLE_SCHEMA='dbo' AND c.TABLE_NAME='${escaped}'
      ORDER BY c.ORDINAL_POSITION FOR JSON PATH;
    `);
    const definitions = columns.map((column) => {
      let definition = `${q(column.COLUMN_NAME)} ${mysqlType(column)}`;
      if (column.IS_IDENTITY) definition += " AUTO_INCREMENT";
      if (column.IS_NULLABLE === "NO") definition += " NOT NULL";
      return definition;
    });
    await target.query(
      `CREATE TABLE ${q(table)} (${definitions.join(",")}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    );
  }

  for (const table of tables) {
    const pk = sqlJson(`
      SELECT kcu.COLUMN_NAME
      FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
      JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
        ON tc.CONSTRAINT_NAME=kcu.CONSTRAINT_NAME AND tc.TABLE_SCHEMA=kcu.TABLE_SCHEMA
      WHERE tc.TABLE_SCHEMA='dbo' AND tc.TABLE_NAME='${table.replace(/'/g, "''")}'
        AND tc.CONSTRAINT_TYPE='PRIMARY KEY'
      ORDER BY kcu.ORDINAL_POSITION FOR JSON PATH;
    `);
    if (pk.length) {
      await target.query(`ALTER TABLE ${q(table)} ADD PRIMARY KEY (${pk.map((row) => q(row.COLUMN_NAME)).join(",")})`);
    }
  }

  for (const table of tables) {
    const escaped = table.replace(/'/g, "''");
    const rows = sqlJson(`
      SELECT t.name AS TABLE_NAME, i.name AS INDEX_NAME, c.name AS COLUMN_NAME
      FROM sys.indexes i
      JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
      JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
      JOIN sys.tables t ON t.object_id=i.object_id
      WHERE i.is_unique=1 AND i.is_primary_key=0 AND ic.key_ordinal>0 AND t.name='${escaped}'
      ORDER BY i.name,ic.key_ordinal FOR JSON PATH;
    `);
    const grouped = new Map();
    for (const row of rows) {
      if (!grouped.has(row.INDEX_NAME)) grouped.set(row.INDEX_NAME, []);
      grouped.get(row.INDEX_NAME).push(row.COLUMN_NAME);
    }
    for (const [name, columns] of grouped) {
      await target.query(`ALTER TABLE ${q(table)} ADD UNIQUE INDEX ${q(name)} (${columns.map(q).join(",")})`);
    }
  }

  const foreignKeys = sqlJson(`
    SELECT s.name AS TableSchema,t.name AS TableName,c.name AS ColumnName,
           rs.name AS RefSchema,rt.name AS RefTable,rc.name AS RefColumn,
           fk.name AS ConstraintName,fk.delete_referential_action_desc AS DeleteAction
    FROM sys.foreign_keys fk
    JOIN sys.tables t ON t.object_id=fk.parent_object_id
    JOIN sys.schemas s ON s.schema_id=t.schema_id
    JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id=fk.object_id
    JOIN sys.tables rt ON rt.object_id=fk.referenced_object_id
    JOIN sys.schemas rs ON rs.schema_id=rt.schema_id
    JOIN sys.columns c ON c.object_id=fkc.parent_object_id AND c.column_id=fkc.parent_column_id
    JOIN sys.columns rc ON rc.object_id=fkc.referenced_object_id AND rc.column_id=fkc.referenced_column_id
    WHERE s.name='dbo' ORDER BY t.name,fk.name,fkc.constraint_column_id FOR JSON PATH;
  `);
  const fkGroups = new Map();
  for (const row of foreignKeys) {
    if (!fkGroups.has(row.ConstraintName)) fkGroups.set(row.ConstraintName, []);
    fkGroups.get(row.ConstraintName).push(row);
  }
  for (const [name, rows] of fkGroups) {
    const row = rows[0];
    const action = row.DeleteAction === "CASCADE" ? "CASCADE" : "NO ACTION";
    await target.query(
      `ALTER TABLE ${q(row.TableName)} ADD CONSTRAINT ${q(name)} FOREIGN KEY (${rows.map((item) => q(item.ColumnName)).join(",")}) ` +
      `REFERENCES ${q(row.RefTable)} (${rows.map((item) => q(item.RefColumn)).join(",")}) ON DELETE ${action}`,
    );
  }

  const counts = {};
  for (const table of tables) {
    const escaped = table.replace(/]/g, "]]");
    const rows = sqlJson(`SELECT * FROM [dbo].[${escaped}] FOR JSON PATH,INCLUDE_NULL_VALUES;`);
    if (!rows.length) {
      counts[table] = 0;
      continue;
    }
    const typeRows = sqlJson(`
      SELECT COLUMN_NAME,DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA='dbo' AND TABLE_NAME='${table.replace(/'/g, "''")}' FOR JSON PATH;
    `);
    const types = new Map(typeRows.map((row) => [row.COLUMN_NAME, String(row.DATA_TYPE).toLowerCase()]));
    const columns = Object.keys(rows[0]);
    const sql = `INSERT INTO ${q(table)} (${columns.map(q).join(",")}) VALUES (${columns.map(() => "?").join(",")})`;
    const connection = await target.getConnection();
    await connection.beginTransaction();
    try {
      for (const row of rows) {
        const values = columns.map((column) => {
          const value = row[column];
          if (value == null) return null;
          const type = types.get(column);
          if (["datetime", "datetime2", "smalldatetime", "datetimeoffset"].includes(type)) {
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) throw new Error(`Invalid ${type} value for ${table}.${column}: ${value}`);
            return date.toISOString().slice(0, 23).replace("T", " ");
          }
          if (type === "date") return String(value).slice(0, 10);
          if (type === "time") return String(value).slice(0, 15);
          if (["varbinary", "binary", "image", "timestamp"].includes(type) && typeof value === "string") {
            return Buffer.from(value, "base64");
          }
          return value;
        });
        await connection.execute(sql, values);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    counts[table] = rows.length;
  }

  await target.query("SET FOREIGN_KEY_CHECKS=1");
  await target.end();
  console.log(JSON.stringify({ source: `${sqlServer}/${sqlDatabase}`, target: process.env.DB_NAME, counts }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
