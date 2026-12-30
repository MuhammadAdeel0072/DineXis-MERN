const errorHandler = (err, req, res, next) => {
  // Determine status code. Malformed ids / schema validation failures are
  // client errors, not server errors.
  const isClientDataError = err.name === 'CastError' || err.name === 'ValidationError';
  const statusCode = err.status
    || (isClientDataError ? 400 : (res.statusCode === 200 ? 500 : res.statusCode));

  // A refusal is normal; a failure of ours needs the place it happened.
  if (statusCode >= 500) console.error('Request failed:', req.method, req.path, err);
  else if (process.env.NODE_ENV === 'development') console.warn('Refused:', statusCode, req.method, req.path, err.message);

  // Safe response: client errors keep their message; server errors are
  // generic outside development so internals (DB/driver messages) don't leak.
  const isDev = process.env.NODE_ENV === 'development';
  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && !isDev
      ? 'Server Error'
      : (isClientDataError && !isDev ? 'Invalid request data' : (err.message || 'Server Error')),
    ...(err.reason && { reason: err.reason }),
    ...(isDev && { stack: err.stack })
  });
};

module.exports = { errorHandler };
