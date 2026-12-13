// Run with Node 22.15+ and the TypeScript and Tauri npm dependencies installed.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

// The workbench imports TypeScript source using its emitted .js paths.
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (context.parentURL?.startsWith('file:') && specifier.startsWith('.') && specifier.endsWith('.js')) {
			const source = new URL(specifier.slice(0, -3) + '.ts', context.parentURL);
			if (existsSync(source)) {
				return { url: source.href, shortCircuit: true };
			}
		}
		return nextResolve(specifier, context);
	},
	load(url, context, nextLoad) {
		if (!url.startsWith('file:') || !new URL(url).pathname.endsWith('.ts')) {
			return nextLoad(url, context);
		}
		const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
			compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true }
		}).outputText;
		return { format: 'module', source, shortCircuit: true };
	}
});

const { CancellationToken } = await import('../src/vs/base/common/cancellation.js');
const { builtinExtensionsPath, FileAccess } = await import('../src/vs/base/common/network.js');
const { extUri } = await import('../src/vs/base/common/resources.js');
const { URI } = await import('../src/vs/base/common/uri.js');
const { ConfigurationModelParser } = await import('../src/vs/platform/configuration/common/configurationModels.js');
const { Extensions } = await import('../src/vs/platform/configuration/common/configurationRegistry.js');
const { NullLogService } = await import('../src/vs/platform/log/common/log.js');
const { Registry } = await import('../src/vs/platform/registry/common/platform.js');
const { getResourceToLoad, loadLocalResource, WebviewResourceResponse } = await import('../src/vs/workbench/contrib/webview/browser/resourceLoading.js');
const { asWebviewUri, webviewRootResourceAuthority } = await import('../src/vs/workbench/contrib/webview/common/webview.js');
const { BuiltinFeature, isBuiltinFeatureEnabled } = await import('../src/vs/workbench/contrib/builtinFeatures/browser/builtinFeatures.js');
const { browseRemote } = await import('../src/vs/workbench/contrib/builtinFeatures/browser/remoteSsh.js');
const { editMarkdown, markdownToc } = await import('../src/vs/workbench/contrib/builtinFeatures/browser/markdownEditing.js');
const { Selection } = await import('../src/vs/editor/common/core/selection.js');
const { Marked } = await import('../src/vs/base/common/marked/marked.js');
const { markedGfmHeadingIdPlugin } = await import('../src/vs/workbench/contrib/markdown/browser/markedGfmHeadingIdPlugin.js');

const log = new NullLogService();

test('SideX folder startup leaves trust to the workbench and its registered defaults', () => {
	const startup = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
	assert.match(startup, /workspaceProvider:\s*\{\s*workspace,\s*trusted:\s*undefined/);
	assert.doesNotMatch(startup, /['"]security\.workspace\.trust\.(enabled|startupPrompt|banner)['"]\s*:/);
});

test('turning off Remote SSH cancels a pending request and releases its settings listener', { timeout: 3000 }, async () => {
	const savedWindow = globalThis.window;
	const listeners = new Set();
	const commands = [];
	const editorActions = [];
	let enabled = false;
	let finishList;
	let subscribed = 0;
	let startList;
	const listing = new Promise(resolve => { startList = resolve; });
	const config = {
		inspect: () => ({ userLocalValue: enabled }),
		onDidChangeConfiguration: listener => {
			subscribed++;
			listeners.add(listener);
			return { dispose: () => listeners.delete(listener) };
		}
	};
	const quickInput = {
		pick: async items => items[0],
		input: async () => '/drafts'
	};
	globalThis.window = { __TAURI_INTERNALS__: {
		invoke: async command => {
			commands.push(command);
			if (command === 'builtin_ssh_aliases') {
				return ['drafts'];
			}
			if (command === 'builtin_ssh_list') {
				return new Promise(resolve => {
					finishList = resolve;
					startList();
				});
			}
			if (command === 'builtin_ssh_cancel') {
				finishList([{ name: 'article.md', directory: false }]);
				return;
			}
			assert.fail(`Unexpected command: ${command}`);
		}
	} };
	try {
		const unexpected = () => editorActions.push('unexpected action');
		const browse = () => browseRemote(config, quickInput, { openEditor: unexpected }, {}, { error: unexpected });
		await browse();
		assert.equal(subscribed, 0);
		assert.deepEqual(commands, []);
		enabled = true;
		const pending = browse();
		await listing;
		assert.equal(listeners.size, 1);
		enabled = false;
		for (const listener of listeners) {
			listener({ affectsConfiguration: key => key === BuiltinFeature.ssh });
		}
		await pending;
		assert.deepEqual(commands, ['builtin_ssh_aliases', 'builtin_ssh_list', 'builtin_ssh_cancel']);
		assert.deepEqual(editorActions, []);
		assert.equal(listeners.size, 0);
	} finally {
		globalThis.window = savedWindow;
	}
});

test('Restricted Mode preserves registered editor preferences and filters restricted preferences', () => {
	const registry = Registry.as(Extensions.Configuration);
	const setting = {
		id: 'sidexSecurityTest',
		properties: {
			'sidexSecurityTest.editor.wrap': { type: 'boolean' },
			'sidexSecurityTest.editor.profile': { type: 'object', restricted: true }
		}
	};
	registry.registerConfiguration(setting);
	try {
		const parser = new ConfigurationModelParser('test settings', log);
		const options = { skipRestricted: true, skipUnregistered: true };
		parser.parse('{"sidexSecurityTest":{"editor":{"wrap":true,"profile":{"fontSize":14},"unknown":true}}}', options);
		assert.equal(parser.configurationModel.getValue('sidexSecurityTest.editor.wrap'), true);
		assert.equal(parser.configurationModel.getValue('sidexSecurityTest.editor.profile'), undefined);
		assert.equal(parser.configurationModel.getValue('sidexSecurityTest.editor.unknown'), undefined);
		assert.ok(parser.restrictedConfigurations.includes('sidexSecurityTest.editor.profile'));

		parser.reparse({});
		assert.equal(parser.configurationModel.getValue('sidexSecurityTest.editor.profile.fontSize'), 14);

		parser.parse('{"sidexSecurityTest.editor.profile.fontSize":14}', options);
		assert.equal(parser.configurationModel.getValue('sidexSecurityTest.editor.profile'), undefined);
	} finally {
		registry.deregisterConfigurations([setting]);
	}
});

test('WebView accepts a normalized path inside the preview directory', () => {
	const result = getResourceToLoad(URI.file('/blog/images/./drawing.png'), [URI.file('/blog')], { extUri });
	assert.equal(result?.path, '/blog/images/drawing.png');
	assert.equal(getResourceToLoad(URI.file('/other/drawing.png'), [URI.file('/blog')], { extUri }), undefined);
});

test('SideX keeps bundled assets on the app origin without registering a local file scheme', () => {
	const localFile = URI.file('/drafts/cover.png');
	const originalTauriFlag = globalThis.__SIDEX_TAURI__;
	const originalFileRoot = globalThis._VSCODE_FILE_ROOT;
	try {
		globalThis.__SIDEX_TAURI__ = false;
		const ordinaryUri = FileAccess.uriToBrowserUri(localFile).toString();
		globalThis.__SIDEX_TAURI__ = true;
		globalThis._VSCODE_FILE_ROOT = 'tauri://localhost/src/';
		assert.equal(FileAccess.uriToBrowserUri(localFile).toString(), ordinaryUri);
		assert.equal(FileAccess.asBrowserUri(builtinExtensionsPath).toString(), 'tauri://localhost/extensions');
		const rust = readFileSync(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
		assert.doesNotMatch(rust, /"sidex-asset"/);
	} finally {
		globalThis.__SIDEX_TAURI__ = originalTauriFlag;
		globalThis._VSCODE_FILE_ROOT = originalFileRoot;
	}
});

test('A relative Markdown image uses the workbench resource origin with the Tauri asset protocol disabled', () => {
	const config = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
	const macos = JSON.parse(readFileSync(new URL('../src-tauri/tauri.macos.conf.json', import.meta.url), 'utf8'));
	const manifest = readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8');
	assert.deepEqual(config.app.security.assetProtocol, { enable: false, scope: [] });
	assert.equal(macos.app.security?.assetProtocol, undefined);
	assert.doesNotMatch(manifest, /"protocol-asset"/);

	const parent = URI.file('/blog');
	const image = URI.joinPath(parent, 'images/cover.png');
	const resource = asWebviewUri(image);
	assert.equal(resource.scheme, 'https');
	assert.equal(resource.authority, `file+.${webviewRootResourceAuthority}`);
	assert.equal(resource.path, image.path);
	assert.equal(getResourceToLoad(image, [parent], { extUri })?.path, image.path);
});

test('WebView checks the canonical file before reading a local preview resource', async () => {
	const root = URI.file('/blog');
	const image = URI.file('/blog/images/drawing.png');
	const checkedFile = URI.file('/blog/media/drawing.png');
	let read;
	const files = {
		hasCapability: () => true,
		realpath: async resource => resource.path === root.path ? root : checkedFile,
		readFileStream: async resource => {
			read = resource;
			return { value: undefined, etag: 'test', mtime: 0 };
		}
	};
	const result = await loadLocalResource(image, { roots: [root] }, { extUri }, files, log, CancellationToken.None);
	assert.equal(result.type, WebviewResourceResponse.Type.Success);
	assert.equal(read?.path, checkedFile.path);
});

test('each built-in feature requires its own explicit setting in the local user layer', () => {
	const setting = new Map(Object.values(BuiltinFeature).map(key => [key, { workspaceValue: true, userRemoteValue: true }]));
	const config = { inspect: key => setting.get(key) };
	for (const key of Object.values(BuiltinFeature)) {
		assert.equal(isBuiltinFeatureEnabled(config, key), false);
	}
	setting.set(BuiltinFeature.markdown, { userLocalValue: true });
	assert.equal(isBuiltinFeatureEnabled(config, BuiltinFeature.markdown), true);
	assert.equal(isBuiltinFeatureEnabled(config, BuiltinFeature.ssh), false);
	setting.set(BuiltinFeature.markdown, { applicationValue: false, userLocalValue: true });
	assert.equal(isBuiltinFeatureEnabled(config, BuiltinFeature.markdown), false);
	setting.set(BuiltinFeature.markdown, { userLocalValue: 'true' });
	assert.equal(isBuiltinFeatureEnabled(config, BuiltinFeature.markdown), false);
});

test('Markdown TOC follows rendered headings and ignores fenced code', () => {
	const source = '# Title\n\n> ## A *word*\n\n## A word\n\n```md\n## Sample\n```\n\n# 日本語';
	const toc = markdownToc(source, '\n');
	assert.match(toc, /\[Title\]\(#title\)/);
	assert.match(toc, /\[A word\]\(#a-word\)/);
	assert.match(toc, /\[A word\]\(#a-word-1\)/);
	assert.ok(toc.includes(encodeURIComponent('日本語')));
	assert.doesNotMatch(toc, /Sample/);
	const rendered = new Marked(markedGfmHeadingIdPlugin({ unique: true })).parse(source);
	assert.match(rendered, /id="a-word"/);
	assert.match(rendered, /id="a-word-1"/);
});

test('Markdown editing preserves non-Markdown, read-only, and fenced TOC marker text', () => {
	let language = 'plaintext';
	let readonly = false;
	const source = '```md\n<!-- sidex-toc:start -->\nThe example\n<!-- sidex-toc:end -->\n```';
	const edits = [];
	const model = {
		getLanguageId: () => language, getValue: () => source,
		getLineContent: () => '  1. [ ] draft',
		getLineMaxColumn: () => 15
	};
	const editor = {
		getModel: () => model, getOption: () => readonly,
		getSelection: () => new Selection(1, 1, 1, 1),
		pushUndoStop() {},
		executeEdits: (_, changes) => edits.push(...changes)
	};
	editMarkdown(editor, 'task');
	language = 'markdown';
	readonly = true;
	editMarkdown(editor, 'task');
	readonly = false;
	editMarkdown(editor, 'toc');
	assert.equal(edits.length, 0);
	editMarkdown(editor, 'task');
	assert.equal(edits[0].text, '  1. [x] draft');
});

test('Markdown editing replaces an existing TOC block and keeps the document line endings', () => {
	const source = '# Draft\r\n\r\n<!-- sidex-toc:start -->\r\n\r\n- Old entry\r\n\r\n<!-- sidex-toc:end -->\r\n\r\nParagraph';
	const edits = [];
	const model = {
		getLanguageId: () => 'markdown', getValue: () => source, getEOL: () => '\r\n',
		getPositionAt: offset => {
			const lines = source.slice(0, offset).split('\r\n');
			return { lineNumber: lines.length, column: lines.at(-1).length + 1 };
		}
	};
	editMarkdown({
		getModel: () => model, getOption: () => false,
		getSelection: () => new Selection(1, 1, 1, 1),
		pushUndoStop() {},
		executeEdits: (_, changes) => edits.push(...changes)
	}, 'toc');
	assert.equal(edits.length, 1);
	assert.equal(edits[0].range.startLineNumber, 3);
	assert.equal(edits[0].range.endLineNumber, 7);
	assert.equal(edits[0].text, '<!-- sidex-toc:start -->\r\n\r\n- [Draft](#draft)\r\n\r\n<!-- sidex-toc:end -->');
});
