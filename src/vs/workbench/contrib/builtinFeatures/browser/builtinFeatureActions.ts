import { localize, localize2 } from '../../../../nls.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { Schemas } from '../../../../base/common/network.js';
import { EditorOption } from '../../../../editor/common/config/editorOptions.js';
import { IModelService } from '../../../../editor/common/services/model.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { EditorContextKeys } from '../../../../editor/common/editorContextKeys.js';
import { ICodeEditorService } from '../../../../editor/browser/services/codeEditorService.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { BuiltinFeature, isBuiltinFeatureEnabled } from './builtinFeatures.js';
import type { MarkdownEdit } from './markdownEditing.js';

const markdownActive = EditorContextKeys.languageId.isEqualTo('markdown');
const markdownCategory = localize2('markdownCategory', 'Markdown');

function registerMarkdownEdit(id: MarkdownEdit, title: ReturnType<typeof localize2>, primary?: number): void {
	const precondition = ContextKeyExpr.and(markdownActive, ContextKeyExpr.equals(`config.${BuiltinFeature.markdown}`, true));
	registerAction2(class extends Action2 {
		constructor() {
			super({
				id: `sidex.markdown.${id}`, title, category: markdownCategory, f1: true, precondition,
				keybinding: primary ? { primary, weight: KeybindingWeight.EditorContrib + 1, when: ContextKeyExpr.and(precondition, EditorContextKeys.editorTextFocus) } : undefined
			});
		}

		async run(accessor: ServicesAccessor): Promise<void> {
			const config = accessor.get(IConfigurationService);
			const editor = accessor.get(ICodeEditorService).getActiveCodeEditor();
			if (!editor || !isBuiltinFeatureEnabled(config, BuiltinFeature.markdown)) {
				return;
			}
			const { editMarkdown } = await import('./markdownEditing.js');
			if (isBuiltinFeatureEnabled(config, BuiltinFeature.markdown)) {
				editMarkdown(editor, id);
			}
		}
	});
}

if ((globalThis as any).__SIDEX_TAURI__ === true) {
	registerMarkdownEdit('bold', localize2('bold', 'Toggle Bold'), KeyMod.CtrlCmd | KeyCode.KeyB);
	registerMarkdownEdit('italic', localize2('italic', 'Toggle Italic'), KeyMod.CtrlCmd | KeyCode.KeyI);
	registerMarkdownEdit('list', localize2('list', 'Toggle List Items'));
	registerMarkdownEdit('task', localize2('task', 'Toggle or Create Task Items'));
	registerMarkdownEdit('toc', localize2('toc', 'Insert or Update Table of Contents'));

	registerAction2(class extends Action2 {
		constructor() {
			super({
				id: 'sidex.markdown.openEnhancedPreview', title: localize2('openEnhanced', 'Open Enhanced Preview to the Side'),
				category: markdownCategory, f1: true,
				precondition: ContextKeyExpr.and(markdownActive, ContextKeyExpr.equals(`config.${BuiltinFeature.preview}`, true))
			});
		}
		async run(accessor: ServicesAccessor): Promise<void> {
			if (isBuiltinFeatureEnabled(accessor.get(IConfigurationService), BuiltinFeature.preview)) {
				await accessor.get(ICommandService).executeCommand('sidex.markdown.showEnhancedPreview');
			}
		}
	});

	registerAction2(class extends Action2 {
		constructor() {
			super({
				id: 'sidex.markdown.pasteImage', title: localize2('pasteImage', 'Paste Clipboard Image'),
				category: markdownCategory, f1: true,
				precondition: ContextKeyExpr.and(markdownActive, ContextKeyExpr.equals(`config.${BuiltinFeature.pasteImage}`, true))
			});
		}
		async run(accessor: ServicesAccessor): Promise<void> {
			const config = accessor.get(IConfigurationService);
			const editor = accessor.get(ICodeEditorService).getActiveCodeEditor();
			const workspace = accessor.get(IWorkspaceContextService);
			const notifications = accessor.get(INotificationService);
			const model = editor?.getModel();
			const selection = editor?.getSelection();
			if (!editor || !model || !selection || model.uri.scheme !== Schemas.file ||
				model.getLanguageId() !== 'markdown' || editor.getOption(EditorOption.readOnly) ||
				!isBuiltinFeatureEnabled(config, BuiltinFeature.pasteImage)) {
				return;
			}
			const folder = workspace.getWorkspaceFolder(model.uri);
			if (!folder || folder.uri.scheme !== Schemas.file) {
				notifications.warn(localize('localFolder', 'Open a local folder and save the Markdown document before pasting an image.'));
				return;
			}
			const version = model.getVersionId();
			let cancelled = false;
			const listener = config.onDidChangeConfiguration(event => {
				if (event.affectsConfiguration(BuiltinFeature.pasteImage) && !isBuiltinFeatureEnabled(config, BuiltinFeature.pasteImage)) {
					cancelled = true;
				}
			});
			try {
				const { invoke } = await import('@tauri-apps/api/core');
				if (cancelled || !isBuiltinFeatureEnabled(config, BuiltinFeature.pasteImage)) {
					return;
				}
				const filename = await invoke<string>('paste_markdown_image', { workspace: folder.uri.fsPath, document: model.uri.fsPath });
				if (!cancelled && editor.getModel() === model && !model.isDisposed() && model.getVersionId() === version &&
					isBuiltinFeatureEnabled(config, BuiltinFeature.pasteImage)) {
					editor.pushUndoStop();
					editor.executeEdits('sidex.pasteImage', [{ range: selection.collapseToEnd(), text: `![${localize('imageAlt', 'Image')}](./${filename})` }]);
					editor.pushUndoStop();
				} else {
					notifications.info(localize('imageSaved', 'Saved {0}. Insert its link manually.', filename));
				}
			} catch {
				if (!cancelled) {
					notifications.error(localize('pasteFailed', 'Could not save a clipboard image beside this document.'));
				}
			} finally {
				listener.dispose();
			}
		}
	});

	for (const action of [
		{ id: 'sidex.ssh.browse', title: localize2('browseSsh', 'Browse Remote SSH') },
		{ id: 'sidex.ssh.save', title: localize2('saveSsh', 'Save Remote SSH File') }
	]) {
		registerAction2(class extends Action2 {
			constructor() {
				super({
					...action, category: localize2('sshCategory', 'Remote SSH'), f1: true,
					precondition: ContextKeyExpr.equals(`config.${BuiltinFeature.ssh}`, true)
				});
			}
			async run(accessor: ServicesAccessor): Promise<void> {
				const config = accessor.get(IConfigurationService);
				if (!isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
					return;
				}
				const notifications = accessor.get(INotificationService);
				const input = accessor.get(IQuickInputService);
				const editors = accessor.get(IEditorService);
				const models = accessor.get(IModelService);
				const codeEditor = accessor.get(ICodeEditorService);
				const { browseRemote, saveRemote } = await import('./remoteSsh.js');
				if (!isBuiltinFeatureEnabled(config, BuiltinFeature.ssh)) {
					return;
				}
				if (action.id === 'sidex.ssh.browse') {
					await browseRemote(config, input, editors, models, notifications);
				} else {
					await saveRemote(config, codeEditor, notifications);
				}
			}
		});
	}
}
