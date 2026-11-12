const ApiError = require("../utils/api-error");
const searchService = require("../services/search.service");

const configuredMinLength = Number.parseInt(process.env.SEARCH_MIN_QUERY_LENGTH, 10);
const MIN_QUERY_LENGTH = Number.isFinite(configuredMinLength) ? Math.max(1, Math.min(configuredMinLength, 5)) : 2;
const MAX_QUERY_LENGTH = 100;
exports.suggestions = async (req, res) => {
  if (typeof req.query.q !== "string") throw new ApiError(400, "Search query must be text.", "INVALID_SEARCH_QUERY");
  const query = req.query.q.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (query.length > MAX_QUERY_LENGTH) throw new ApiError(400, `Search query cannot exceed ${MAX_QUERY_LENGTH} characters.`, "SEARCH_QUERY_TOO_LONG");
  if (query.length < MIN_QUERY_LENGTH) return res.json({ query, suggestions: [], minQueryLength: MIN_QUERY_LENGTH });

  const requestedLimit = req.query.limit === undefined ? undefined : Number(req.query.limit);
  if (requestedLimit !== undefined && (!Number.isInteger(requestedLimit) || requestedLimit < 1)) {
    throw new ApiError(400, "Search result limit must be a positive integer.", "INVALID_SEARCH_LIMIT");
  }
  const results = await searchService.suggestions(query, requestedLimit);
  res.json({ query, suggestions: results, minQueryLength: MIN_QUERY_LENGTH });
};
