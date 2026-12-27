import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// ESLint alone does not see that <motion.div> or <Icon /> uses `motion` or
// `Icon`. This marks them as used, so really unused names are still reported
// and no name needs an exception.
const jsxUsesVars = {
  create: (context) => ({
    JSXOpeningElement(node) {
      let name = node.name
      while (name.type === 'JSXMemberExpression') name = name.object
      if (name.type === 'JSXIdentifier') context.sourceCode.markVariableAsUsed(name.name, node)
    },
  }),
}

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: { dinexis: { rules: { 'jsx-uses-vars': jsxUsesVars } } },
    rules: {
      'dinexis/jsx-uses-vars': 'error',
      'no-unused-vars': 'error',
    },
  },
])
