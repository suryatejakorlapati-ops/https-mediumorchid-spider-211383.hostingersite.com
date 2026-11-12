const notFound = (_req, _res, next) => { const error = new Error("Route not found."); error.status = 404; error.code = "NOT_FOUND"; next(error); };
const errorHandler = (error, _req, res, _next) => {
  if (process.env.NODE_ENV !== "production" && error.status >= 500) console.error(error);
  const status = error.status || 500;
  const code = status === 404 ? "NOT_FOUND" : error.code || (status < 500 ? "REQUEST_FAILED" : "SERVER_ERROR");
  res.status(status).json({ message: status < 500 ? (error.message || "The requested resource was not found.") : "An unexpected error occurred.", code });
};
module.exports = { notFound, errorHandler };
