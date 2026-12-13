import { localize, localize2 } from '../../../../nls.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ConfigurationScope, Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { Extensions, IViewContainersRegistry, IViewDescriptorService, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { VIEWLET_ID } from '../../extensions/common/extensions.js';
import { BuiltinFeature, isBuiltinFeatureEnabled } from './builtinFeatures.js';
import './builtinFeatures.css';

const features = [
	{ key: BuiltinFeature.markdown, name: localize('markdownEditing', 'Markdown editing'), detail: localize('markdownEditingDetail', 'Format Markdown, edit lists and tasks, and insert or update a table of contents.') },
	{ key: BuiltinFeature.preview, name: localize('markdownPreview', 'Enhanced Markdown preview'), detail: localize('markdownPreviewDetail', 'Open a split preview that follows the active Markdown document and blocks external resources.') },
	{ key: BuiltinFeature.pasteImage, name: localize('pasteImage', 'Paste image'), detail: localize('pasteImageDetail', 'Save a clipboard image beside the Markdown document and insert a relative link.') },
	{ key: BuiltinFeature.ssh, name: localize('remoteSsh', 'Remote SSH'), detail: localize('remoteSshDetail', 'Browse and edit remote text files with macOS OpenSSH and an existing host alias.') }
];

const title = localize2('builtinFeatures', 'Built-in Features');

export function registerBuiltinFeaturesView(): void {
	Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
		id: 'sidex.features',
		title: title.value,
		properties: Object.fromEntries(features.map(({ key, detail }) => [key, {
			type: 'boolean', default: false, description: detail, scope: ConfigurationScope.APPLICATION
		}]))
	});

	const container = Registry.as<IViewContainersRegistry>(Extensions.ViewContainersRegistry).registerViewContainer({
		id: VIEWLET_ID,
		title,
		icon: Codicon.tools,
		order: 4,
		alwaysUseContainerInfo: true,
		rejectAddedViews: true,
		ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [VIEWLET_ID, { mergeViewWithContainerWhenSingleView: true }]),
		openCommandActionDescriptor: {
			id: VIEWLET_ID, mnemonicTitle: title.value, order: 4,
			keybindings: { primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyX }
		}
	}, ViewContainerLocation.Sidebar);

	Registry.as<IViewsRegistry>(Extensions.ViewsRegistry).registerViews([{
		id: 'sidex.builtinFeatures',
		name: title,
		canToggleVisibility: false,
		canMoveView: false,
		ctorDescriptor: new SyncDescriptor(BuiltinFeaturesView)
	}], container);
}

class BuiltinFeaturesView extends ViewPane {
	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindings: IKeybindingService,
		@IContextMenuService menus: IContextMenuService,
		@IConfigurationService private readonly config: IConfigurationService,
		@IContextKeyService contextKeys: IContextKeyService,
		@IViewDescriptorService views: IViewDescriptorService,
		@IInstantiationService instantiation: IInstantiationService,
		@IOpenerService opener: IOpenerService,
		@IThemeService theme: IThemeService,
		@IHoverService hover: IHoverService,
		@INotificationService private readonly notifications: INotificationService
	) {
		super(options, keybindings, menus, config, contextKeys, views, instantiation, opener, theme, hover);
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);
		const doc = container.ownerDocument;
		container.classList.add('sidex-builtin-features');

		for (const feature of features) {
			const row = doc.createElement('label');
			const checkbox = doc.createElement('input');
			checkbox.type = 'checkbox';
			const text = doc.createElement('span');
			const name = doc.createElement('strong');
			name.textContent = feature.name;
			const detail = doc.createElement('span');
			detail.textContent = feature.detail;
			const status = doc.createElement('span');
			status.className = 'sidex-feature-status';
			status.setAttribute('aria-live', 'polite');
			text.append(name, detail, status);
			row.append(checkbox, text);
			container.append(row);

			const refresh = () => {
				checkbox.checked = isBuiltinFeatureEnabled(this.config, feature.key);
				status.textContent = checkbox.checked ? localize('enabled', 'On') : localize('disabled', 'Off');
			};
			checkbox.addEventListener('change', async () => {
				const value = checkbox.checked;
				checkbox.disabled = true;
				try {
					await this.config.updateValue(feature.key, value, ConfigurationTarget.USER_LOCAL);
				} catch {
					this.notifications.error(localize('saveFailed', 'Could not save the setting for {0}.', feature.name));
				} finally {
					checkbox.disabled = false;
					refresh();
				}
			});
			this._register(this.config.onDidChangeConfiguration(e => {
				if (e.affectsConfiguration(feature.key)) {
					refresh();
				}
			}));
			refresh();
		}
	}
}
