import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // lucide-react exports icons named like browser built-ins. Importing one under its own
      // name hides the built-in in that file: `x instanceof File` then crashes the page.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ImportDeclaration[source.value='lucide-react'] > ImportSpecifier[imported.name=/^(File|Image|Map|Option|Text|Audio|Notification|Screen)$/][local.name=/^(File|Image|Map|Option|Text|Audio|Notification|Screen)$/]",
          message:
            'This lucide icon shares its name with a browser built-in. Import it with an alias, e.g. `File as FileIcon`.',
        },
      ],
    },
  },
])
