import js from '@eslint/js';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import boundaries from 'eslint-plugin-boundaries';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const MODULE_ROOTS = ['src/modules/*', 'test/fixtures/boundaries/modules/*'];

const TABLE_OWNERS = {
  auth: ['AuthTables', 'UsersTable'],
  organization: ['OrganizationTables', 'TeamsTable', 'EmployeesTable'],
  bonus: ['BonusTables', 'CyclesTable', 'TeamBudgetsTable', 'AllocationsTable', 'AllocationHistoryTable'],
  payroll: ['PayrollTables', 'ExportLogTable'],
  health: [],
};
const DATABASE_WIDE_TYPES = ['DB', 'TABLES_IN_FK_ORDER'];
const ALL_TABLE_TYPES = [...Object.values(TABLE_OWNERS).flat(), ...DATABASE_WIDE_TYPES];

const MODULE_IMPORT_PATHS = [
  ...['pg', 'mysql2', 'mysql2/promise'].map((name) => ({
    name,
    message: 'Modules use Kysely executors from src/db, never database drivers.',
  })),
  {
    name: 'kysely',
    importNames: ['CompiledQuery'],
    message: 'CompiledQuery.raw builds SQL from strings; use Kysely builders or the sql tag (S2).',
  },
];

const tableOwnership = Object.entries(TABLE_OWNERS).map(([moduleName, owned]) => ({
  files: [`src/modules/${moduleName}/**/*.ts`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: MODULE_IMPORT_PATHS,
        patterns: [
          {
            group: ['**/db/types.js', '**/db/types'],
            importNames: ALL_TABLE_TYPES.filter((name) => !owned.includes(name)),
            message: `The ${moduleName} module may type queries only against its own tables (ADR-0001). Use another module's public API instead.`,
          },
        ],
      },
    ],
  },
}));
const LAYERS = ['model', 'ports', 'repositories', 'services', 'controllers'];

const elements = [
  ...MODULE_ROOTS.map((root) => ({
    type: 'layer',
    pattern: `${root}/{${LAYERS.join(',')}}`,
    capture: ['moduleName', 'layer'],
    partialMatch: false,
  })),
  ...MODULE_ROOTS.map((root) => ({
    type: 'module',
    pattern: root,
    capture: ['moduleName'],
    partialMatch: false,
  })),
  { type: 'shared', pattern: 'src/shared', partialMatch: false },
  { type: 'shared', pattern: 'test/fixtures/boundaries/shared', partialMatch: false },
  { type: 'config', pattern: 'src/config', partialMatch: false },
  { type: 'db', pattern: 'src/db', partialMatch: false },
  { type: 'middlewares', pattern: 'src/middlewares', partialMatch: false },
  { type: 'cli', pattern: 'src/cli', partialMatch: false },
  { type: 'app', pattern: 'src', partialMatch: false },
];

const SAME_MODULE = '{{ from.element.captured.moduleName }}';

const to = {
  platform: (types) => ({ to: { element: { types } } }),
  moduleIndex: { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
  ownLayers: (layers) => ({
    to: { element: { type: 'layer', captured: { moduleName: SAME_MODULE, layer: layers } } },
  }),
};

const fromLayer = (layer, allow) => ({ from: { element: { type: 'layer', captured: { layer } } }, allow });
const fromType = (type, allow) => ({ from: { element: { type } }, allow });

const policies = [
  fromLayer('model', [to.platform(['shared']), to.ownLayers(['model'])]),
  fromLayer('ports', [to.platform(['shared']), to.ownLayers(['model']), to.moduleIndex]),
  fromLayer('repositories', [to.platform(['shared', 'config', 'db']), to.ownLayers(['model'])]),
  fromLayer('services', [
    to.platform(['shared', 'config', 'db']),
    to.ownLayers(['model', 'repositories', 'ports']),
  ]),
  fromLayer('controllers', [
    to.platform(['shared', 'config', 'middlewares']),
    to.ownLayers(['model', 'services']),
  ]),
  fromType('module', [
    to.platform(['shared', 'config', 'db', 'middlewares']),
    to.ownLayers(LAYERS),
    to.moduleIndex,
  ]),
  fromType('shared', []),
  fromType('config', [to.platform(['shared'])]),
  fromType('db', [to.platform(['shared', 'config'])]),
  fromType('middlewares', [to.platform(['shared', 'config']), to.moduleIndex]),
  fromType('cli', [to.platform(['shared', 'config', 'db']), to.moduleIndex]),
  fromType('app', [to.platform(['shared', 'config', 'db', 'middlewares', 'cli']), to.moduleIndex]),
];

export default defineConfig(
  {
    ignores: ['dist/**', 'coverage/**', 'legacy/**', 'node_modules/**', 'test/fixtures/**'],
  },

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/config/**'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'process', property: 'env', message: 'Read configuration through AppConfig (src/config).' },
      ],
    },
  },
  {
    files: ['src/modules/**/*.ts', 'test/fixtures/boundaries/modules/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='sql'][property.name=/^(raw|lit|id|join)$/]",
          message: 'String-built SQL is not allowed in modules. Use Kysely builders or the sql tag (S2).',
        },
        {
          selector: "MemberExpression[object.name='sql'][computed=true]",
          message: 'Computed access on `sql` is not allowed in modules (S2).',
        },
        {
          selector: "ImportSpecifier[imported.name='sql'][local.name!='sql']",
          message: 'Import `sql` under its own name so the SQL-safety rules can see it (S2).',
        },
        {
          selector:
            "TSTypeReference[typeName.name='ReturnType'] > TSTypeParameterInstantiation > TSTypeQuery:matches([exprName.name=/^create[A-Z]/], [exprName.right.name=/^create[A-Z]/])",
          message:
            'Use the named interface that the factory declares as its return type, not ReturnType<typeof create…> (SPEC-018, ADR-0008).',
        },
      ],
      'no-restricted-imports': ['error', { paths: MODULE_IMPORT_PATHS }],
    },
  },
  {
    files: [
      'src/modules/*/{services,controllers}/**/*.ts',
      'test/fixtures/boundaries/modules/*/{services,controllers}/**/*.ts',
    ],
    rules: { '@typescript-eslint/explicit-module-boundary-types': 'error' },
  },
  ...tableOwnership,
  {
    files: ['public/**/*.js', 'test/unit/ui/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['public/**/*.js'],
    rules: {
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use textContent or DOM nodes (S4, SPEC-015).' },
        { property: 'outerHTML', message: 'Use DOM nodes (S4, SPEC-015).' },
        { property: 'insertAdjacentHTML', message: 'Use DOM nodes (S4, SPEC-015).' },
        { object: 'document', property: 'write', message: 'Use DOM nodes (S4, SPEC-015).' },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['src/cli/**', '.claude/hooks/**', 'scripts/**'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['.claude/hooks/**'],
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] },
  },

  {
    files: ['src/**/*.ts', 'test/fixtures/boundaries/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': elements,
      'import/resolver': { typescript: { alwaysTryTypes: true, project: './tsconfig.json' } },
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          message:
            'Disallowed dependency (ADR-0001): reach other modules only through index.ts (services via ports), ' +
            'and follow the layer direction in docs/architecture.md.',
          policies,
        },
      ],
    },
  },

  comments.recommended,
  {
    rules: {
      '@eslint-community/eslint-comments/no-restricted-disable': ['error', 'boundaries/*'],
      '@eslint-community/eslint-comments/no-unused-disable': 'error',
    },
  },

  prettier,
  {
    rules: { curly: ['error', 'all'] },
  },
);
