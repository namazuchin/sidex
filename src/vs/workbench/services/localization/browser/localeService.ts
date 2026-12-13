/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { DISPLAY_LANGUAGE_KEY } from '../../../../../nls-loader.js';
import { localize } from '../../../../nls.js';
import { Language } from '../../../../base/common/platform.js';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { ILanguagePackItem } from '../../../../platform/languagePacks/common/languagePacks.js';
import { IActiveLanguagePackService, ILocaleService } from '../common/locale.js';
import { IHostService } from '../../host/browser/host.js';
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js';

export class WebLocaleService implements ILocaleService {
	declare readonly _serviceBrand: undefined;

	constructor(
		@IDialogService private readonly dialogService: IDialogService,
		@IHostService private readonly hostService: IHostService
	) {}

	async setLocale(language: ILanguagePackItem, skipDialog = false): Promise<void> {
		const locale = language.id;
		if (locale !== 'en' && locale !== 'ja') {
			return;
		}
		const reload = locale !== Language.value();
		if (reload && !skipDialog) {
			const result = await this.dialogService.confirm({
				type: 'info',
				message: localize('reloadForLanguage', 'Reload SideX to use {0} as the display language?', language.label),
				primaryButton: localize({ key: 'reload', comment: ['&& denotes a mnemonic character'] }, '&&Reload')
			});
			if (!result.confirmed) {
				return;
			}
		}

		localStorage.setItem(DISPLAY_LANGUAGE_KEY, locale);
		localStorage.removeItem('vscode.nls.languagePackExtensionId');
		if (reload) {
			await this.hostService.restart();
		}
	}

	async clearLocalePreference(): Promise<void> {
		await this.setLocale({ id: 'en', label: 'English' });
	}
}

class WebActiveLanguagePackService implements IActiveLanguagePackService {
	declare readonly _serviceBrand: undefined;

	async getExtensionIdProvidingCurrentLocale(): Promise<undefined> {
		return undefined;
	}
}

registerSingleton(ILocaleService, WebLocaleService, InstantiationType.Delayed);
registerSingleton(IActiveLanguagePackService, WebActiveLanguagePackService, InstantiationType.Delayed);
