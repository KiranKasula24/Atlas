import { isBuiltin } from 'node:module';
import { posix as path } from 'node:path';
import ts from 'typescript';

const root = '/repo';
export const sourceExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const resolutionDefaults: ts.CompilerOptions = {
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  resolvePackageJsonExports: false,
  resolvePackageJsonImports: false,
};

export type Reference = {
  kind: 'import' | 're-export' | 'dynamic' | 'require';
  specifier: string | null;
  typeOnly: boolean;
  line: number;
  column: number;
};
type ResolvedReference = Reference & {
  target: string | null;
  status:
    | 'internal'
    | 'computed'
    | 'unresolved'
    | 'external'
    | 'external-or-unresolved';
};

export function* analyzeSources(entries: ReadonlyMap<string, string>) {
  // Input keys are canonical archive-relative paths from the ZIP validator.
  const files = new Map(
    [...entries].map(([name, text]) => [`${root}/${name}`, text]),
  );
  const names = [...files.keys()].sort();

  function containsDirectory(directory: string) {
    const prefix = directory + '/';
    let low = 0;
    let high = names.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((names[middle] ?? '') < prefix) low = middle + 1;
      else high = middle;
    }
    return directory === root || Boolean(names[low]?.startsWith(prefix));
  }

  function virtualPath(name: string) {
    if (!name.startsWith('/') || /[\\:\0]/.test(name)) return undefined;
    const normalized = path.normalize(name);
    return normalized === root || normalized.startsWith(`${root}/`)
      ? normalized
      : undefined;
  }

  const host = {
    getCurrentDirectory: () => root,
    fileExists: (name: string) => files.has(virtualPath(name) ?? ''),
    readFile: (name: string) => files.get(virtualPath(name) ?? ''),
    directoryExists: (name: string) =>
      containsDirectory(virtualPath(name) ?? ''),
    useCaseSensitiveFileNames: () => true,
  } satisfies ts.ModuleResolutionHost;

  const configurations = new Map<string, Config>();
  type Config = {
    name: string | null;
    options: ts.CompilerOptions;
    warning: string | null;
  };
  function nearestConfig(dir: string): Config {
    const cached = configurations.get(dir);
    if (cached) return cached;
    const config = readConfig(dir);
    configurations.set(dir, config);
    return config;
  }
  function readConfig(dir: string): Config {
    for (const basename of ['tsconfig.json', 'jsconfig.json']) {
      const name = path.join(dir, basename);
      const text = host.readFile(name);
      if (text !== undefined) {
        const { config, error } = ts.parseConfigFileTextToJson(name, text);
        if (
          error ||
          !config ||
          typeof config !== 'object' ||
          Array.isArray(config)
        ) {
          return {
            name,
            options: resolutionDefaults,
            warning: 'invalid-config',
          };
        }
        if (Object.hasOwn(config, 'extends')) {
          return {
            name,
            options: resolutionDefaults,
            warning: 'unsupported-extends',
          };
        }
        const compilerOptions: unknown = config.compilerOptions;
        if (compilerOptions !== undefined && !isObject(compilerOptions)) {
          return {
            name,
            options: resolutionDefaults,
            warning: 'invalid-config',
          };
        }
        const { baseUrl, paths } = compilerOptions ?? {};
        if (
          paths !== undefined &&
          (!isObject(paths) ||
            Object.values(paths).some(
              (targets) =>
                !Array.isArray(targets) ||
                targets.some((target) => typeof target !== 'string'),
            ))
        ) {
          return {
            name,
            options: resolutionDefaults,
            warning: 'invalid-config',
          };
        }
        const overrides = {
          ...(baseUrl === undefined ? {} : { baseUrl }),
          ...(paths === undefined ? {} : { paths }),
        };
        // Parse only the allowlisted options. The config parser attaches the
        // config directory for paths mappings that omit baseUrl.
        const { options, errors } = ts.parseJsonConfigFileContent(
          {
            compilerOptions: overrides,
            files: [path.join(dir, '__atlas_input__.ts')],
          },
          { ...host, useCaseSensitiveFileNames: true, readDirectory: () => [] },
          dir,
          undefined,
          name,
        );
        return errors.length
          ? { name, options: resolutionDefaults, warning: 'invalid-config' }
          : {
              name,
              options: { ...resolutionDefaults, ...options },
              warning: null,
            };
      }
    }
    return dir === root
      ? { name: null, options: resolutionDefaults, warning: null }
      : nearestConfig(path.dirname(dir));
  }

  const compilerHost: ts.CompilerHost = {
    ...host,
    getSourceFile(name, target) {
      const text = host.readFile(name);
      return text === undefined
        ? undefined
        : ts.createSourceFile(name, text, target, true);
    },
    getDefaultLibFileName: () => '/repo/__unused_lib__.d.ts',
    getCanonicalFileName: (name) => name,
    getNewLine: () => '\n',
    writeFile: () => {
      throw new Error('The fixture compiler must never emit');
    },
  };
  const packageNames = new Map<string, Set<string>>();
  function knownPackage(specifier: string, dir: string): boolean {
    if (isBuiltin(specifier)) return true;
    const name = specifier
      .split('/')
      .slice(0, specifier.startsWith('@') ? 2 : 1)
      .join('/');
    let packages = packageNames.get(dir);
    if (!packages) {
      packages = new Set();
      const text = host.readFile(path.join(dir, 'package.json'));
      if (text !== undefined) {
        const manifest: unknown = ts.parseConfigFileTextToJson(
          'package.json',
          text,
        ).config;
        if (isObject(manifest)) {
          for (const key of [
            'dependencies',
            'devDependencies',
            'peerDependencies',
            'optionalDependencies',
          ]) {
            const dependencies = manifest[key];
            if (isObject(dependencies))
              for (const entry of Object.keys(dependencies))
                packages.add(entry);
          }
        }
      }
      packageNames.set(dir, packages);
    }
    return (
      packages.has(name) ||
      (dir !== root && knownPackage(specifier, path.dirname(dir)))
    );
  }

  const compilerOptions: ts.CompilerOptions = {
    noLib: true,
    noResolve: true,
    noEmit: true,
    allowJs: true,
    types: [],
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.ESNext,
  };

  for (const file of files.keys()) {
    if (!sourceExtension.test(file)) continue;
    // Retain one syntax program at a time. Repository assets and other files stay virtual.
    const program = ts.createProgram([file], compilerOptions, compilerHost);
    const source = program.getSourceFile(file);
    if (!source) throw new Error(`Missing virtual source: ${file}`);
    const directory = path.dirname(file);
    const config = nearestConfig(directory);
    const { symbols, references } = extract(source);
    yield {
      file,
      config: config.name,
      warning: config.warning,
      symbols,
      syntax: program
        .getSyntacticDiagnostics(source)
        .map(({ code, start }) => ({
          code,
          ...location(source, start ?? 0),
        })),
      references: references.map((reference): ResolvedReference => {
        const { specifier } = reference;
        if (specifier === null)
          return { ...reference, target: null, status: 'computed' };
        const relative = /^\.\.?\//.test(specifier);
        const exactPath = relative
          ? path.join(path.dirname(file), specifier)
          : '';
        const exact =
          relative &&
          !sourceExtension.test(exactPath) &&
          host.fileExists(exactPath);
        const absolute = /^(?:[\\/]|[a-z]:)/i.test(specifier);
        const resolved = absolute
          ? undefined
          : exact
            ? exactPath
            : ts.resolveModuleName(specifier, file, config.options, host)
                .resolvedModule?.resolvedFileName;
        const target = resolved && host.fileExists(resolved) ? resolved : null;
        const aliases = Object.keys(config.options.paths ?? {});
        const alias = aliases.some((pattern) => {
          const wildcard = pattern.indexOf('*');
          if (wildcard === -1) return specifier === pattern;
          const prefix = pattern.slice(0, wildcard);
          const suffix = pattern.slice(wildcard + 1);
          return (
            specifier.length >= prefix.length + suffix.length &&
            specifier.startsWith(prefix) &&
            specifier.endsWith(suffix)
          );
        });
        const local = relative || alias || absolute;
        const status = target
          ? 'internal'
          : local
            ? 'unresolved'
            : knownPackage(specifier, directory)
              ? 'external'
              : 'external-or-unresolved';
        return { ...reference, target, status };
      }),
    };
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function location(source: ts.SourceFile, offset: number) {
  const { line, character } = source.getLineAndCharacterOfPosition(offset);
  return { line: line + 1, column: character + 1 };
}

function extract(source: ts.SourceFile) {
  const symbols: {
    name: string;
    kind: string;
    line: number;
    column: number;
  }[] = [];
  const references: Reference[] = [];
  const addSymbol = (name: string, kind: string, node: ts.Node) =>
    symbols.push({ name, kind, ...location(source, node.getStart(source)) });
  const addReference = (
    kind: Reference['kind'],
    node: ts.Node,
    typeOnly = false,
  ) =>
    references.push({
      kind,
      specifier: ts.isStringLiteralLike(node) ? node.text : null,
      typeOnly,
      ...location(source, node.getStart(source)),
    });

  for (const statement of source.statements) {
    if (
      ts.isFunctionDeclaration(statement) ||
      ts.isClassDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      ts.isEnumDeclaration(statement)
    ) {
      const name = statement.name;
      if (name) addSymbol(name.text, ts.SyntaxKind[statement.kind], name);
    }
    if (ts.isVariableStatement(statement)) {
      for (const { name } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name))
          addSymbol(name.text, 'VariableDeclaration', name);
      }
    }
    const modifiers = ts.canHaveModifiers(statement)
      ? ts.getModifiers(statement)
      : undefined;
    for (const modifier of modifiers ?? []) {
      if (modifier.kind === ts.SyntaxKind.ExportKeyword)
        addSymbol('export', 'ExportModifier', modifier);
      if (modifier.kind === ts.SyntaxKind.DefaultKeyword)
        addSymbol('default', 'DefaultExport', modifier);
    }
    if (ts.isExportAssignment(statement))
      addSymbol('default', 'DefaultExport', statement);
    if (ts.isExportDeclaration(statement) && statement.exportClause) {
      const clause = statement.exportClause;
      for (const { name } of ts.isNamedExports(clause)
        ? clause.elements
        : [clause]) {
        addSymbol(name.text, 'NamedExport', name);
      }
    }
    if (
      ts.isExpressionStatement(statement) &&
      ts.isBinaryExpression(statement.expression)
    ) {
      const { left, operatorToken } = statement.expression;
      if (
        operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(left)
      ) {
        if (
          left.expression.getText(source) === 'exports' ||
          left.getText(source) === 'module.exports'
        ) {
          addSymbol(left.name.text, 'CommonJSExport', left.name);
        }
      }
    }
  }

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      const allTypeOnly =
        !clause?.name &&
        bindings &&
        ts.isNamedImports(bindings) &&
        bindings.elements.length > 0 &&
        bindings.elements.every((element) => element.isTypeOnly);
      addReference(
        'import',
        node.moduleSpecifier,
        Boolean(clause?.isTypeOnly || allTypeOnly),
      );
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const clause = node.exportClause;
      const allTypeOnly =
        clause &&
        ts.isNamedExports(clause) &&
        clause.elements.length > 0 &&
        clause.elements.every((element) => element.isTypeOnly);
      addReference(
        're-export',
        node.moduleSpecifier,
        Boolean(node.isTypeOnly || allTypeOnly),
      );
    }
    if (ts.isCallExpression(node) && node.arguments[0]) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        addReference('dynamic', node.arguments[0]);
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'require'
      ) {
        addReference('require', node.arguments[0]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { symbols, references };
}
