const crypto = require("crypto");
const pool = require("../config/database");

const catalogTables = {
  designations: "Designations",
  departments: "Departments",
  qualifications: "Qualifications",
  companies: "Companies",
};

const problem = (res, status, title, detail) => res.status(status).json({
  type: "about:blank", title, status, ...(detail ? { detail } : {}),
});

const asOption = (row) => ({ id: row.id || row.Id, name: row.name || row.Name });

async function catalogList(table, req, res, next) {
  try {
    const nameColumn = table === "Companies" ? "CompanyName" : "Name";
    const [rows] = await pool.execute(`SELECT Id AS id, ${nameColumn} AS name FROM \`${table}\` ORDER BY ${nameColumn}`);
    res.json(rows);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.json([]);
    next(error);
  }
}

module.exports.catalogCompanies = (req, res, next) => catalogList("Companies", req, res, next);
module.exports.catalogGetAll = (req, res, next) => {
  const table = catalogTables[String(req.params.catalog).toLowerCase()];
  if (!table) return problem(res, 404, "Catalog not found.");
  return catalogList(table, req, res, next);
};
module.exports.positionsList = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      "SELECT PositionId AS id, PositionName AS name FROM `Positions` WHERE IsActive = 1 ORDER BY PositionName",
    );
    res.json(rows);
  } catch (error) { next(error); }
};
module.exports.employeesByPosition = async (req, res, next) => {
  try {
    const [positions] = await pool.execute(
      "SELECT PositionId FROM `Positions` WHERE PositionId = ? LIMIT 1",
      [req.params.positionId],
    );
    if (!positions.length) return problem(res, 404, "Position not found.");
    const [rows] = await pool.execute(
      "SELECT Id AS employeeId, EmployeeCode AS employeeCode, FullName AS employeeName, EmploymentStatus AS employmentStatus FROM `Employees` WHERE PositionId = ? ORDER BY FullName",
      [req.params.positionId],
    );
    res.json(rows);
  } catch (error) { next(error); }
};
module.exports.catalogGetById = async (req, res, next) => {
  const table = catalogTables[String(req.params.catalog).toLowerCase()];
  if (!table) return problem(res, 404, "Catalog not found.");
  try {
    const nameColumn = table === "Companies" ? "CompanyName" : "Name";
    const [rows] = await pool.execute(`SELECT Id AS id, ${nameColumn} AS name FROM \`${table}\` WHERE Id = ? LIMIT 2`, [req.params.id]);
    if (!rows.length) return problem(res, 404, "Catalog option not found.");
    res.json(rows[0]);
  } catch (error) { next(error); }
};
module.exports.catalogCreate = async (req, res, next) => {
  const table = catalogTables[String(req.params.catalog).toLowerCase()];
  if (!table) return problem(res, 404, "Catalog not found.");
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > 200) return res.status(400).json({ errors: { name: ["Enter a non-empty name within the catalog's allowed length."] }, title: "Catalog option is invalid.", status: 400 });
  try {
    const id = crypto.randomUUID();
    const nameColumn = table === "Companies" ? "CompanyName" : "Name";
    await pool.execute(`INSERT INTO \`${table}\` (Id, ${nameColumn}) VALUES (?, ?)`, [id, name]);
    res.status(201).location(`/api/v1/employee-catalogs/${req.params.catalog}/${id}`).json({ id, name });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, "Catalog option already exists.");
    next(error);
  }
};
module.exports.catalogUpdate = async (req, res, next) => {
  const table = catalogTables[String(req.params.catalog).toLowerCase()];
  if (!table) return problem(res, 404, "Catalog not found.");
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > 200) return res.status(400).json({ errors: { name: ["Enter a non-empty name within the catalog's allowed length."] }, title: "Catalog option is invalid.", status: 400 });
  try {
    const nameColumn = table === "Companies" ? "CompanyName" : "Name";
    const [result] = await pool.execute(`UPDATE \`${table}\` SET ${nameColumn} = ? WHERE Id = ?`, [name, req.params.id]);
    if (!result.affectedRows) return problem(res, 404, "Catalog option not found.");
    res.json({ id: req.params.id, name });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, "Catalog option already exists.");
    next(error);
  }
};
module.exports.catalogDelete = async (req, res, next) => {
  const table = catalogTables[String(req.params.catalog).toLowerCase()];
  if (!table) return problem(res, 404, "Catalog not found.");
  try {
    const [result] = await pool.execute(`DELETE FROM \`${table}\` WHERE Id = ?`, [req.params.id]);
    if (!result.affectedRows) return problem(res, 404, "Catalog option not found.");
    res.status(204).send();
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2" || error.code === "ER_NO_REFERENCED_ROW_2") return problem(res, 409, "Catalog option is in use.", "Update the employee records that use this option before deleting it.");
    next(error);
  }
};

module.exports.skillsList = async (req, res, next) => {
  try {
    const [rows] = await pool.execute("SELECT Id AS id, SkillsName AS name FROM `Skills` ORDER BY SkillsName");
    res.json(rows);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.json([]);
    next(error);
  }
};
module.exports.skillsGet = async (req, res, next) => {
  try {
    const [rows] = await pool.execute("SELECT Id AS id, SkillsName AS name FROM `Skills` WHERE Id = ? LIMIT 2", [req.params.id]);
    if (!rows.length) return problem(res, 404, "Skill not found.");
    res.json(rows[0]);
  } catch (error) { next(error); }
};
async function saveSkill(req, res, next, id) {
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > 100) return res.status(400).json({ errors: { name: ["Enter a skill name of 1 to 100 characters."] }, title: "The skill name is invalid.", status: 400 });
  try {
    if (id) {
      const [result] = await pool.execute("UPDATE `Skills` SET SkillsName = ? WHERE Id = ?", [name, id]);
      if (!result.affectedRows) return problem(res, 404, "Skill not found.");
      return res.json({ id, name });
    }
    const skillId = crypto.randomUUID();
    await pool.execute("INSERT INTO `Skills` (Id, SkillsName) VALUES (?, ?)", [skillId, name]);
    res.status(201).location(`/api/v1/skills/${skillId}`).json({ id: skillId, name });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, "Skill already exists.");
    next(error);
  }
}
module.exports.skillsCreate = (req, res, next) => saveSkill(req, res, next);
module.exports.skillsUpdate = (req, res, next) => saveSkill(req, res, next, req.params.id);
module.exports.skillsDelete = async (req, res, next) => {
  try {
    const [result] = await pool.execute("DELETE FROM `Skills` WHERE Id = ?", [req.params.id]);
    if (!result.affectedRows) return problem(res, 404, "Skill not found.");
    res.status(204).send();
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") return problem(res, 409, "Skill is in use.", "Remove this skill from employee records before deleting it.");
    next(error);
  }
};

module.exports.geographyCountries = async (req, res, next) => {
  try { const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `Countries` ORDER BY Name"); res.json(rows); } catch (error) { next(error); }
};
module.exports.geographyCountry = async (req, res, next) => {
  try { const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `Countries` WHERE Id = ? LIMIT 2", [req.params.countryId]); if (!rows.length) return problem(res, 404, "Country not found."); res.json(rows[0]); } catch (error) { next(error); }
};
module.exports.geographyStates = async (req, res, next) => {
  try {
    const [country] = await pool.execute("SELECT Id FROM `Countries` WHERE Id = ? LIMIT 2", [req.params.countryId]);
    if (!country.length) return problem(res, 404, "Country not found.");
    const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `States` WHERE CountryId = ? ORDER BY Name", [req.params.countryId]); res.json(rows);
  } catch (error) { next(error); }
};
module.exports.geographyState = async (req, res, next) => {
  try { const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `States` WHERE Id = ? LIMIT 2", [req.params.stateId]); if (!rows.length) return problem(res, 404, "State not found."); res.json(rows[0]); } catch (error) { next(error); }
};
module.exports.geographyDistricts = async (req, res, next) => {
  try {
    const [state] = await pool.execute("SELECT Id FROM `States` WHERE Id = ? LIMIT 2", [req.params.stateId]);
    if (!state.length) return problem(res, 404, "State not found.");
    const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `Districts` WHERE StateId = ? ORDER BY Name", [req.params.stateId]); res.json(rows);
  } catch (error) { next(error); }
};
module.exports.geographyDistrict = async (req, res, next) => {
  try { const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `Districts` WHERE Id = ? LIMIT 2", [req.params.districtId]); if (!rows.length) return problem(res, 404, "District not found."); res.json(rows[0]); } catch (error) { next(error); }
};
module.exports.geographySubDistricts = async (req, res, next) => {
  try {
    const [district] = await pool.execute("SELECT Id FROM `Districts` WHERE Id = ? LIMIT 2", [req.params.districtId]);
    if (!district.length) return problem(res, 404, "District not found.");
    const [rows] = await pool.execute("SELECT Id AS id, Name AS name FROM `SubDistricts` WHERE DistrictId = ? ORDER BY Name", [req.params.districtId]);
    res.json(rows.map((row) => ({ id: row.id, districtId: req.params.districtId, name: row.name })));
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return res.json([]);
    next(error);
  }
};
module.exports.geographySubDistrict = async (req, res, next) => {
  try {
    const [rows] = await pool.execute("SELECT Id AS id, DistrictId AS districtId, Name AS name FROM `SubDistricts` WHERE Id = ? LIMIT 2", [req.params.subDistrictId]);
    if (!rows.length) return problem(res, 404, "Sub-District not found.");
    res.json(rows[0]);
  } catch (error) { next(error); }
};

async function geographyMutation(req, res, next, table, parentColumn, parentId, idParam, singular) {
  const name = String(req.body?.name ?? "").trim();
  if (!name || name.length > 160) return res.status(400).json({ errors: { name: [`Enter a non-empty ${singular.toLowerCase()} name within 160 characters.`] }, title: `${singular} is invalid.`, status: 400 });
  try {
    if (req.method === "POST") {
      if (parentColumn) {
        const parentTable = parentColumn === "CountryId" ? "Countries" : parentColumn === "StateId" ? "States" : "Districts";
        const parentName = parentColumn === "CountryId" ? "Country" : parentColumn === "StateId" ? "State" : "District";
        const [parent] = await pool.execute(`SELECT Id FROM \`${parentTable}\` WHERE Id = ? LIMIT 2`, [parentId]);
        if (!parent.length) return problem(res, 404, `${parentName} not found.`);
      }
      const id = crypto.randomUUID();
      const sql = parentColumn
        ? `INSERT INTO \`${table}\` (Id, Name, ${parentColumn}) VALUES (?, ?, ?)`
        : `INSERT INTO \`${table}\` (Id, Name) VALUES (?, ?)`;
      await pool.execute(sql, [id, name, ...(parentColumn ? [parentId] : [])]);
      const routeName = table === "Countries" ? "countries" : table === "States" ? "states" : table === "Districts" ? "districts" : "sub-districts";
      return res.status(201).location(`/api/v1/geography/${routeName}/${id}`).json({ id, name, ...(table === "SubDistricts" ? { districtId: parentId } : {}) });
    }
    const [result] = await pool.execute(`UPDATE \`${table}\` SET Name = ? WHERE Id = ?`, [name, req.params[idParam]]);
    if (!result.affectedRows) return problem(res, 404, `${singular} not found.`);
    res.json({ id: req.params[idParam], name });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return problem(res, 409, `${singular} already exists.`);
    next(error);
  }
}
module.exports.geographyCreateCountry = (req, res, next) => geographyMutation(req, res, next, "Countries", null, null, null, "Country");
module.exports.geographyUpdateCountry = (req, res, next) => geographyMutation(req, res, next, "Countries", null, null, "countryId", "Country");
module.exports.geographyCreateState = (req, res, next) => geographyMutation(req, res, next, "States", "CountryId", req.params.countryId, null, "State");
module.exports.geographyUpdateState = (req, res, next) => geographyMutation(req, res, next, "States", null, null, "stateId", "State");
module.exports.geographyCreateDistrict = (req, res, next) => geographyMutation(req, res, next, "Districts", "StateId", req.params.stateId, null, "District");
module.exports.geographyUpdateDistrict = (req, res, next) => geographyMutation(req, res, next, "Districts", null, null, "districtId", "District");
module.exports.geographyCreateSubDistrict = (req, res, next) => geographyMutation(req, res, next, "SubDistricts", "DistrictId", req.params.districtId, null, "Sub-District");
module.exports.geographyUpdateSubDistrict = (req, res, next) => geographyMutation(req, res, next, "SubDistricts", null, null, "subDistrictId", "Sub-District");

async function geographyDelete(req, res, next, table, param, singular) {
  try {
    const [result] = await pool.execute(`DELETE FROM \`${table}\` WHERE Id = ?`, [req.params[param]]);
    if (!result.affectedRows) return problem(res, 404, `${singular} not found.`);
    res.status(204).send();
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") return problem(res, 409, `${singular} is in use.`);
    next(error);
  }
}
module.exports.geographyDeleteCountry = (req, res, next) => geographyDelete(req, res, next, "Countries", "countryId", "Country");
module.exports.geographyDeleteState = (req, res, next) => geographyDelete(req, res, next, "States", "stateId", "State");
module.exports.geographyDeleteDistrict = (req, res, next) => geographyDelete(req, res, next, "Districts", "districtId", "District");
module.exports.geographyDeleteSubDistrict = (req, res, next) => geographyDelete(req, res, next, "SubDistricts", "subDistrictId", "Sub-District");

module.exports.asOption = asOption;
