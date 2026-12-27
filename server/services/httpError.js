// An error with a message that is safe to show to the person using the app.
const httpError = (status, message) => Object.assign(new Error(message), { status });

module.exports = { httpError };
