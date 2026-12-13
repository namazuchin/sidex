import type { Plugin } from 'vite';
import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';

export interface NlsEntry {
	module: string;
	key: string;
	msg: string;
}

export function findNlsCalls(code: string, file: string, srcDir: string) {
	const module = path.relative(srcDir, file).split(path.sep).join('/').slice(0, -3);
	const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
	const imports = new Set<string>();
	const namespaces = new Set<string>();

	for (const statement of source.statements) {
		if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
			continue;
		}
		const specifier = statement.moduleSpecifier.text;
		if (path.resolve(path.dirname(file), specifier) !== path.join(srcDir, 'vs/nls.js')) {
			continue;
		}
		const bindings = statement.importClause?.namedBindings;
		if (bindings && ts.isNamespaceImport(bindings)) {
			namespaces.add(bindings.name.text);
		} else if (bindings) {
			for (const binding of bindings.elements) {
				if (['localize', 'localize2'].includes((binding.propertyName ?? binding.name).text)) {
					imports.add(binding.name.text);
				}
			}
		}
	}

	const calls: { entry: NlsEntry; start: number; end: number }[] = [];
	function visit(node: ts.Node): void {
		if (ts.isCallExpression(node)) {
			const callee = node.expression;
			const [info, message] = node.arguments;
			const isNlsCall = ts.isIdentifier(callee) && imports.has(callee.text) ||
				ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) &&
				namespaces.has(callee.expression.text) && ['localize', 'localize2'].includes(callee.name.text);
			if (isNlsCall && info && message && ts.isStringLiteralLike(message)) {
				const property = ts.isObjectLiteralExpression(info) && info.properties.find(p =>
					ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === 'key'
				);
				const key = property && ts.isPropertyAssignment(property) ? property.initializer : info;
				if (ts.isStringLiteralLike(key)) {
					calls.push({ entry: { module, key: key.text, msg: message.text }, start: info.getStart(source), end: info.end });
				}
			}
		}
		ts.forEachChild(node, visit);
	}
	if (imports.size || namespaces.size) {
		visit(source);
	}
	return calls;
}

export function nlsPlugin(): Plugin {
	const entries: NlsEntry[] = [];
	const indexes = new Map<string, number>();
	let isBuild = false;
	let srcDir = path.resolve('src');

	function index(entry: NlsEntry): number {
		const key = JSON.stringify([entry.module, entry.key, entry.msg]);
		const existing = indexes.get(key);
		if (existing !== undefined) {
			return existing;
		}
		const next = entries.push(entry) - 1;
		indexes.set(key, next);
		return next;
	}

	function scan(dir: string): void {
		for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
			const file = path.join(dir, item.name);
			if (item.isDirectory()) {
				scan(file);
			} else if (file.endsWith('.ts')) {
				const code = fs.readFileSync(file, 'utf8');
				if (code.includes('localize')) {
					for (const call of findNlsCalls(code, file, srcDir)) {
						index(call.entry);
					}
				}
			}
		}
	}

	return {
		name: 'vite-plugin-nls',
		enforce: 'pre',
		configResolved(config) {
			isBuild = config.command === 'build';
			srcDir = path.resolve(config.root, 'src');
		},
		configureServer(server) {
			server.middlewares.use('/nls.messages.json', (_req, res) => {
				res.setHeader('Content-Type', 'application/json');
				res.end(JSON.stringify(entries));
			});
		},
		buildStart() {
			if (!isBuild && entries.length === 0) {
				scan(path.join(srcDir, 'vs'));
			}
		},
		transform(code, id) {
			if (!id.startsWith(path.join(srcDir, 'vs') + path.sep) || !id.endsWith('.ts') || !code.includes('localize')) {
				return null;
			}
			const calls = findNlsCalls(code, id, srcDir);
			if (!calls.length) {
				return null;
			}
			let result = '';
			let pos = 0;
			for (const call of calls) {
				result += code.slice(pos, call.start) + index(call.entry);
				pos = call.end;
			}
			return { code: result + code.slice(pos) };
		},
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'nls.messages.json',
				source: JSON.stringify(entries)
			});
		}
	};
}
