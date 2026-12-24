const errorHandler = (err, req, res, next) => {
  // Log the error for debugging
  console.error('🔥 ERROR:', {
    message: err.message,
    status: err.status || 500,
    path: req.path,
    method: req.method,
    timestamp: new Date().toISOString()
  });

  // Determine status code. Malformed ids / schema validation failures are
  // client errors, not server errors.
  const isClientDataError = err.name === 'CastError' || err.name === 'ValidationError';
  const statusCode = err.status
    || (isClientDataError ? 400 : (res.statusCode === 200 ? 500 : res.statusCode));

  // Safe response: client errors keep their message; server errors are
  // generic outside development so internals (DB/driver messages) don't leak.
  const isDev = process.env.NODE_ENV === 'development';
  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && !isDev
      ? 'Server Error'
      : (isClientDataError && !isDev ? 'Invalid request data' : (err.message || 'Server Error')),
    ...(isDev && { stack: err.stack })
  });
};

module.exports = { errorHandler };
