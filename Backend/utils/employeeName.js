function normalizeEmployeeName(body = {}) {
  const submittedFirstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const submittedLastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const legacyFullName = typeof body.fullName === "string" ? body.fullName.trim() : "";

  let firstName = submittedFirstName;
  let lastName = submittedLastName;
  if (!firstName && legacyFullName) {
    const firstSpace = legacyFullName.search(/\s/);
    firstName = firstSpace < 0 ? legacyFullName : legacyFullName.slice(0, firstSpace);
    if (!lastName && firstSpace >= 0) {
      lastName = legacyFullName.slice(firstSpace).trim();
    }
  }

  return {
    firstName,
    lastName,
    fullName: [firstName, lastName].filter(Boolean).join(" "),
  };
}

module.exports = { normalizeEmployeeName };
