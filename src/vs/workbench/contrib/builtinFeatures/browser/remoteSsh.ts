import { localize } from '../../../../nls.js';
import { CancellationTokenSource } from '../../../../base/common/cancellation.js';
import { URI } from '../../../../base/common/uri.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { ICodeEditorService } from '../../../../editor/browser/services/codeEditorService.js';
import { ITextModel } from '../../../../editor/common/model.js';
import { IModelService } from '../../../../editor/common/services/model.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { BuiltinFeature, isBuiltinFeatureEnabled } from './builtinFeatures.js';

type RemoteDraft = { alias: string; path: string; original: string };
type RemoteEntry = { name: string; directory: boolean };
const drafts = new WeakMap<ITextModel, RemoteDraft>();

function remoteOperation(config: IConfigurationService, invoke: typeof import('@tauri-apps/api/core').invoke) {
	const cancellation = new CancellationTokenSource();
	const listener = config.onDidChangeConfiguration(event => {
		if (!cancellation.token.isCancellationRequested &&
			event.affectsConfiguration(BuiltinFeature.ssh) && !isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
			cancellation.cancel();
			void invoke('builtin_ssh_cancel').catch(() => {});
		}
	});
	return {
		token: cancellation.token,
		active: () => !cancellation.token.isCancellationRequested && isBuiltinFeatureEnabled(config, BuiltinFeature.ssh),
		dispose: () => {
			listener.dispose();
			cancellation.dispose();
		}
	};
}

// The quick picks and native requests are created only by an explicit command.
export async function browseRemote(
	config: IConfigurationService,
	input: IQuickInputService,
	editors: IEditorService,
	models: IModelService,
	notifications: INotificationService
): Promise<void> {
	if (!isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
		return;
	}
	const { invoke } = await import('@tauri-apps/api/core');
	if (!isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
		return;
	}
	const operation = remoteOperation(config, invoke);
	try {
		if (!operation.active()) {
			return;
		}
		const aliases = await invoke<string[]>('builtin_ssh_aliases');
		if (!operation.active()) {
			return;
		}
		const host = await input.pick(aliases.map(label => ({ label })), {
			placeHolder: localize('pickAlias', 'Select an SSH host alias from your user SSH configuration')
		}, operation.token);
		if (!host || !operation.active()) {
			return;
		}
		let folder = await input.input({ prompt: localize('remoteFolder', 'Absolute path to the remote folder'), value: '/' }, operation.token);
		while (folder && operation.active()) {
			const entries = await invoke<RemoteEntry[]>('builtin_ssh_list', { alias: host.label, folder });
			if (!operation.active()) {
				return;
			}
			const item = await input.pick(entries.map(entry => ({ label: entry.name, directory: entry.directory })), { placeHolder: folder }, operation.token);
			if (!item || !operation.active()) {
				return;
			}
			const path = folder.replace(/\/+$/, '') + '/' + item.label;
			if (item.directory) {
				folder = path;
				continue;
			}
			const contents = await invoke<string>('builtin_ssh_read', { alias: host.label, path });
			if (!operation.active()) {
				return;
			}
			const resource = URI.from({ scheme: 'untitled', path: `/SideX-SSH/${generateUuid()}/${item.label}` });
			await editors.openEditor({ resource, contents, options: { pinned: true } });
			const model = models.getModel(resource);
			if (model) {
				drafts.set(model, { alias: host.label, path, original: contents });
				notifications.info(localize('remoteDraft', 'Opened a remote draft. Use “Save Remote SSH File” to write it back.'));
			}
			return;
		}
	} catch {
		if (operation.active()) {
			notifications.error(localize('sshOpenFailed', 'Could not open the SSH folder or file. Check the host key, permissions, and the UTF-8 file size limit.'));
		}
	} finally {
		operation.dispose();
	}
}

export async function saveRemote(
	config: IConfigurationService,
	editor: ICodeEditorService,
	notifications: INotificationService
): Promise<void> {
	if (!isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
		return;
	}
	const model = editor.getActiveCodeEditor()?.getModel();
	const draft = model && drafts.get(model);
	if (!model || !draft) {
		notifications.warn(localize('noDraft', 'Open a remote file with “Browse Remote SSH” first.'));
		return;
	}
	const { invoke } = await import('@tauri-apps/api/core');
	if (!isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
		return;
	}
	const operation = remoteOperation(config, invoke);
	try {
		if (!operation.active() || model.isDisposed()) {
			return;
		}
		const contents = model.getValue();
		await invoke('builtin_ssh_save', { ...draft, contents });
		draft.original = contents;
		if (operation.active()) {
			notifications.info(localize('savedRemote', 'Saved the remote file.'));
		}
	} catch {
		if (operation.active()) {
			notifications.error(localize('sshSaveFailed', 'Could not save the remote file. The host may have changed the file or rejected the write.'));
		}
	} finally {
		operation.dispose();
	}
}
