const database = require("../config/database");

const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validationProblem(error) {
  return {
    type: "https://tools.ietf.org/html/rfc9110#section-15.5.1",
    title: "One or more validation errors occurred.",
    status: 400,
    errors: { take: [error] },
  };
}

function problemNotFound(path) {
  return {
    type: "about:blank",
    title: "Notification not found.",
    status: 404,
    instance: path,
  };
}

function createNotificationsController(db = database) {
  return {
    async getRecent(req, res, next) {
      const rawTake = req.query.take;
      const take = rawTake === undefined ? 10 : Number(rawTake);
      if (!Number.isInteger(take)) {
        return res.status(400).json(validationProblem(`The value '${rawTake}' is not valid for take.`));
      }
      if (take < 1 || take > 50) {
        return res.status(400).json(validationProblem("The field take must be between 1 and 50."));
      }

      const userId = req.user?.sub;
      if (typeof userId !== "string" || !guidPattern.test(userId)) {
        return res.status(401).send();
      }

      try {
        const [rows] = await db.query(
          `SELECT \`Id\` AS \`id\`, \`Type\` AS \`type\`, \`Title\` AS \`title\`, \`Message\` AS \`message\`,
             \`TargetUrl\` AS \`targetUrl\`, \`CreatedAt\` AS \`createdAt\`, \`ReadAt\` AS \`readAt\`
           FROM \`Notifications\`
           WHERE \`UserId\` = ?
           ORDER BY \`CreatedAt\` DESC
           LIMIT ?`,
          [userId, take],
        );
        res.json(rows);
      } catch (error) {
        next(error);
      }
    },

    async markAsRead(req, res, next) {
      const userId = req.user?.sub;
      const notificationId = req.params.notificationId;
      if (typeof userId !== "string" || !guidPattern.test(userId)) {
        return res.status(401).send();
      }
      if (typeof notificationId !== "string" || !guidPattern.test(notificationId)) {
        return res.status(404).json(problemNotFound(req.originalUrl));
      }

      try {
        const [result] = await db.query(
          `UPDATE \`Notifications\`
           SET \`ReadAt\` = COALESCE(\`ReadAt\`, UTC_TIMESTAMP(6))
           WHERE \`Id\` = ? AND \`UserId\` = ?`,
          [notificationId, userId],
        );
        if (!result.affectedRows) {
          const [rows] = await db.query(
            `SELECT 1 FROM \`Notifications\` WHERE \`Id\` = ? AND \`UserId\` = ? LIMIT 1`,
            [notificationId, userId],
          );
          if (!rows.length) return res.status(404).json(problemNotFound(req.originalUrl));
        }
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  };
}

module.exports = createNotificationsController();
module.exports.createNotificationsController = createNotificationsController;
