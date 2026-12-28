// Claude, by Anthropic, through its official SDK. It receives totals only and
// returns text: it has no tools, so it cannot change anything here.
const { ProviderError, clean } = require('../providerCall');

const MODEL = 'claude-opus-5-6';
const OPTIONS = {}; // tests point this at a server on their own computer

const clientOf = ({ secrets }) => {
  const Anthropic = require('@anthropic-ai/sdk');
  return new Anthropic({ apiKey: secrets.apiKey, authToken: null, maxRetries: 0, timeout: 55000, ...OPTIONS });
};
const translate = (error, secrets) => {
  const Anthropic = require('@anthropic-ai/sdk');
  if (error instanceof Anthropic.AuthenticationError) return new ProviderError('final', 'Claude did not accept the API key');
  if (error instanceof Anthropic.RateLimitError) return new ProviderError('temporary', 'Claude is busy or your limit is reached. Try again later.');
  if (error instanceof Anthropic.APIConnectionError) return new ProviderError('temporary', 'Claude could not be reached in time. Try again.');
  if (error instanceof Anthropic.APIError) return new ProviderError(error.status >= 500 ? 'temporary' : 'final', `Claude answered ${error.status}: ${clean(error.error?.error?.message || '', [secrets.apiKey])}`);
  if (error instanceof SyntaxError) return new ProviderError('temporary', 'Claude did not finish its answer. Try again.');
  return error;
};

/** One question, one answer in the shape of `schema`. */
const ask = async (context, { system, question, schema }) => {
  try {
    const answer = await clientOf(context).beta.messages.create({
      model: MODEL, max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system, messages: [{ role: 'user', content: question }],
    });
    if (answer.stop_reason === 'refusal') throw new ProviderError('final', 'Claude declined to answer this');
    if (answer.stop_reason !== 'end_turn') throw new ProviderError('temporary', 'Claude did not finish its answer. Try again.');
    const text = answer.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
    return { answer: JSON.parse(text), model: answer.model, tokens: { in: answer.usage?.input_tokens, out: answer.usage?.output_tokens } };
  } catch (error) {
    throw translate(error, context.secrets);
  }
};

module.exports = {
  key: 'claude', kind: 'ai', name: 'Claude', environments: ['production'],
  about: 'Explains your Insights figures in plain words and suggests what to look at. It never changes anything.',
  docs: 'https://platform.claude.com/docs',
  secrets: [{ key: 'apiKey', label: 'API key', help: 'From the Claude Console. Anthropic charges your account for each answer.' }],
  settings: [
    { key: 'agreed', label: 'I agree that sales, stock and service totals are sent to Anthropic', type: 'yes', required: true, help: 'No names, phone numbers, addresses or comments of guests or staff are sent. Anthropic keeps requests to this model for 30 days.' },
    { key: 'monthly', label: 'Most answers in a month', type: 'number', min: 1, max: 1000, help: '50 if left empty.' },
  ],
  test: async (context) => {
    if (!context.secrets.apiKey) throw new ProviderError('final', 'Enter the API key first');
    try {
      const model = await clientOf(context).models.retrieve(MODEL);
      return { message: `Claude accepted the key. ${model.display_name} will answer.` };
    } catch (error) { throw translate(error, context.secrets); }
  },
  ai: { ask },
  OPTIONS,
};
