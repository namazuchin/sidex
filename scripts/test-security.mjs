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
const { extUri } = await import('../src/vs/base/common/resources.js');
const { URI } = await import('../src/vs/base/common/uri.js');
const { ConfigurationModelParser } = await import('../src/vs/platform/configuration/common/configurationModels.js');
const { Extensions } = await import('../src/vs/platform/configuration/common/configurationRegistry.js');
const { NullLogService } = await import('../src/vs/platform/log/common/log.js');
const { Registry } = await import('../src/vs/platform/registry/common/platform.js');
const { getResourceToLoad, loadLocalResource, WebviewResourceResponse } = await import('../src/vs/workbench/contrib/webview/browser/resourceLoading.js');

const log = new NullLogService();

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
