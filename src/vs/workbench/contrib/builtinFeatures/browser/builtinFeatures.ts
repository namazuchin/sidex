import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';

export const BuiltinFeature = {
	markdown: 'sidex.features.markdownEditing',
	preview: 'sidex.features.markdownPreview',
	pasteImage: 'sidex.features.pasteImage',
	ssh: 'sidex.features.remoteSsh'
} as const;

export type BuiltinFeature = typeof BuiltinFeature[keyof typeof BuiltinFeature];

export function isBuiltinFeatureEnabled(config: IConfigurationService, key: BuiltinFeature): boolean {
	const value = config.inspect<boolean>(key);
	return (value.applicationValue ?? value.userLocalValue) === true;
}
